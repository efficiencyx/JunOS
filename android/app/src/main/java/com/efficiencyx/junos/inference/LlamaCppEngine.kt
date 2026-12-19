package com.efficiencyx.junos.inference

import android.util.Log
import com.efficiencyx.junos.setup.ModelSpec
import com.efficiencyx.junos.setup.ModelStore
import com.efficiencyx.junos.setup.Tune
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

private const val TAG = "LlamaCppEngine"

class LlamaCppEngine(
    private val models: ModelStore,
    private val spec: ModelSpec,
) : TunableEngine {
    override val label = "this phone"
    override val contextTokens: Int = spec.context
    private val loadMutex = Mutex()
    // one context, one job: turns, warm, prime and the bench take turns on it
    private val busy = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val _state = MutableStateFlow<EngineState>(EngineState.Idle)
    private val _lastStats = MutableStateFlow<JsonObject?>(null)
    @Volatile private var handle = 0L
    @Volatile private var device = ""
    private var warming: Job? = null
    @Volatile private var retired = false

    override val state: StateFlow<EngineState> = _state.asStateFlow()
    override val lastStats: StateFlow<JsonObject?> = _lastStats.asStateFlow()

    override suspend fun ensureLoaded(): Unit = loadMutex.withLock { load() }

    private fun load() {
        if (handle != 0L) return
        check(!retired) { "${spec.id} was switched out" }
        check(LlamaNative.available) { "llama.cpp is not in this build" }
        check(models.isInstalled(spec)) { "${spec.displayName} is not installed" }
        val tune = models.tune(spec) ?: Tune(spec.sha256, "", Tuning.performanceCores(), measured = false)
        _state.value = EngineState.Loading(0f)
        val started = System.nanoTime()
        try {
            handle = open(tune.device, tune.threads)
            device = tune.device
        } catch (error: Throwable) {
            // a GPU that loaded at tune time can still fail later
            // (driver update, out of memory). CPU always works
            if (tune.device.isEmpty()) {
                _state.value = EngineState.Failed(error.message ?: "llama.cpp init failed")
                throw error
            }
            Log.w(TAG, "${tune.device} failed, back to CPU", error)
            handle = open("", Tuning.performanceCores())
            device = ""
        }
        Log.i(TAG, "loaded ${spec.id} on ${deviceLabel()} x${tune.threads} in ${(System.nanoTime() - started) / 1_000_000} ms")
        _state.value = EngineState.Ready("llama.cpp", deviceLabel())
    }

    private fun open(device: String, threads: Int): Long =
        LlamaNative.open(models.fileFor(spec).absolutePath, device, contextTokens, threads)

    private fun deviceLabel() = device.ifEmpty { "CPU" }

    override fun generate(messages: List<ChatMessage>, maxTokens: Int, temperature: Float): Flow<String> =
        turn(messages, emptyList(), think = false, maxTokens = maxTokens, temperature = temperature, keep = false)
            .mapNotNull { (it as? TurnEvent.Text)?.text }

    override fun turn(
        messages: List<ChatMessage>,
        tools: List<String>,
        think: Boolean,
        maxTokens: Int,
        temperature: Float,
        reasoning: String,
        keep: Boolean,
    ): Flow<TurnEvent> = callbackFlow {
        ensureLoaded()
        warming?.cancel()
        busy.lock()
        try {
            val h = handle
            check(h != 0L) { "llama.cpp engine was closed" }
            _state.value = EngineState.Prefill(messages.sumOf { it.content.length } / 4)
            var emitted = 0
            val sink = LlamaNative.Sink { kind, bytes ->
                val text = String(bytes, Charsets.UTF_8)
                when (kind) {
                    LlamaNative.TEXT -> { emitted++; trySend(TurnEvent.Text(text)) }
                    LlamaNative.THOUGHT -> trySend(TurnEvent.Thought(text))
                    LlamaNative.CALL -> call(text)?.let { trySend(TurnEvent.Call(it)) }
                }
            }
            val raw = LlamaNative.turn(h, wire(messages), tools(tools), think, true, maxTokens, temperature, sink)
            if (raw != null) finishStats(Json.parseToJsonElement(String(raw, Charsets.UTF_8)).jsonObject, emitted)
            else _state.value = EngineState.Ready("llama.cpp", deviceLabel())
            channel.close()
        } catch (error: Throwable) {
            _state.value = EngineState.Ready("llama.cpp", deviceLabel())
            channel.close(error)
        } finally {
            busy.unlock()
        }
        awaitClose { }
    }.flowOn(Dispatchers.Default)

    override fun warm(messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float) {
        if (handle == 0L) return
        warming?.cancel()
        warming = scope.launch { prefill(messages, tools, think) }
    }

    override suspend fun prime(system: String, tools: List<String>, think: Boolean, temperature: Float) {
        ensureLoaded()
        prefill(listOf(ChatMessage("system", system)), tools, think)
    }

    // the user turn is a stand-in and only what's before it gets prefilled.
    // qwen's template refuses a prompt without one, and renders her last
    // reply differently (empty think block) when nothing follows it
    private suspend fun prefill(messages: List<ChatMessage>, tools: List<String>, think: Boolean) = busy.withLock {
        if (handle == 0L) return@withLock
        val started = System.nanoTime()
        val next = messages + ChatMessage("user", ".")
        runCatching { LlamaNative.turn(handle, wire(next), tools(tools), think, true, 0, 0f) { _, _ -> } }
            .onSuccess { Log.i(TAG, "prefilled in ${(System.nanoTime() - started) / 1_000_000} ms") }
            .onFailure { Log.w(TAG, "prefill failed", it) }
    }

    override fun tuned(): Boolean = models.tune(spec) != null

    override fun skipTune() {
        models.saveTune(spec, Tune(spec.sha256, "", Tuning.performanceCores(), measured = false))
    }

    // coarse: every device at its default. fine: only the winner, over thread counts
    override suspend fun tune(onStep: (String) -> Unit): JsonObject = loadMutex.withLock {
        cancel()
        warming?.cancel()
        busy.withLock {
            unload()
            _state.value = EngineState.Loading(0f)
            val runs = mutableListOf<Pair<String, Result<Speed>>>()
            val cores = Tuning.performanceCores()
            val maxThreads = Runtime.getRuntime().availableProcessors()
            fun timed(name: String, h: Long): Double {
                onStep(name)
                val result = runCatching {
                    val raw = Json.parseToJsonElement(String(LlamaNative.bench(h, BENCH_PREFILL, BENCH_DECODE), Charsets.UTF_8)).jsonObject
                    Speed(raw["prefill_tps"]!!.jsonPrimitive.doubleOrNull!!, raw["decode_tps"]!!.jsonPrimitive.doubleOrNull!!)
                }.onFailure { Log.w(TAG, "bench $name failed", it) }
                runs += name to result
                return result.getOrNull()?.turnSeconds ?: Double.MAX_VALUE
            }
            fun coarse(device: String): Double {
                val name = "${device.ifEmpty { "cpu" }}:$cores"
                val h = runCatching { open(device, cores) }
                    .onFailure { runs += name to Result.failure(it); Log.w(TAG, "open $name failed", it) }
                    .getOrNull() ?: return Double.MAX_VALUE
                try { return timed(name, h) } finally { LlamaNative.close(h) }
            }

            val gpus = LlamaNative.listDevices().filter { it.gpu }.map { it.name }
            val scores = (listOf("") + gpus).associateWith { coarse(it) }
            val (winner, winnerScore) = scores.minBy { it.value }
            check(winnerScore < Double.MAX_VALUE) { "every device failed" }

            val h = open(winner, cores)
            val threads = try {
                Tuning.bestThreads(maxThreads, cores) { n ->
                    if (n == cores) winnerScore else {
                        LlamaNative.setThreads(h, n)
                        timed("${winner.ifEmpty { "cpu" }}:$n", h)
                    }
                }
            } finally {
                LlamaNative.close(h)
            }
            val tune = Tune(spec.sha256, winner, threads, measured = true)
            models.saveTune(spec, tune)
            load()
            tuneReport(tune, runs)
        }
    }

    private fun finishStats(raw: JsonObject, emitted: Int) {
        fun d(key: String) = raw[key]?.jsonPrimitive?.doubleOrNull ?: 0.0
        fun i(key: String) = raw[key]?.jsonPrimitive?.intOrNull ?: 0
        val prompt = i("prompt_tokens")
        val cached = i("cached_tokens")
        _lastStats.value = buildJsonObject {
            put("eval_count", i("decode_tokens"))
            put("eval_ms", (d("decode_s") * 1000).toLong())
            put("prompt_eval_count", prompt - cached)
            put("prompt_eval_ms", (d("prefill_s") * 1000).toLong())
            put("prefix_cache", if (cached > 0) "hit:$cached" else "miss")
            put("backend", deviceLabel())
        }
        if (raw["cancelled"]?.jsonPrimitive?.booleanOrNull == true) Log.i(TAG, "turn cancelled")
        Log.i(TAG, "turn on ${deviceLabel()}: $prompt prompt tok ($cached cached), $emitted pieces out")
        _state.value = EngineState.Ready("llama.cpp", deviceLabel())
    }

    override fun cancel() {
        handle.takeIf { it != 0L }?.let { LlamaNative.cancel(it) }
    }

    private fun unload() {
        handle.takeIf { it != 0L }?.let { LlamaNative.close(it) }
        handle = 0L
    }

    override fun close() {
        cancel()
        warming?.cancel()
        // a turn still decoding on handle would use the freed context and crash
        runBlocking { busy.withLock { unload() } }
        _state.value = EngineState.Idle
    }

    override fun retire() {
        retired = true
        close()
    }

    private companion object {
        const val BENCH_PREFILL = 512
        const val BENCH_DECODE = 64

        fun wire(messages: List<ChatMessage>): ByteArray =
            RemoteWire.messages("jun", messages).toString().toByteArray(Charsets.UTF_8)

        fun tools(tools: List<String>): ByteArray =
            if (tools.isEmpty()) ByteArray(0)
            else JsonArray(tools.map { Json.parseToJsonElement(it) }).toString().toByteArray(Charsets.UTF_8)

        fun call(raw: String): ParsedToolCall? = runCatching {
            val obj = Json.parseToJsonElement(raw).jsonObject
            val args = obj["arguments"]?.jsonPrimitive?.content.orEmpty()
            ParsedToolCall(
                obj["name"]!!.jsonPrimitive.content,
                if (args.isBlank()) JsonObject(emptyMap()) else Json.parseToJsonElement(args).jsonObject,
            )
        }.onFailure { Log.w(TAG, "bad tool call: $raw", it) }.getOrNull()
    }
}
