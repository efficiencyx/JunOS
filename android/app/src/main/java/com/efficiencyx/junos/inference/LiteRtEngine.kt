package com.efficiencyx.junos.inference

import android.util.Log
import com.efficiencyx.junos.setup.ModelStore
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.ExperimentalApi
import com.google.ai.edge.litertlm.InputData
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.OpenApiTool
import com.google.ai.edge.litertlm.ResponseCallback
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.ThinkingConfig
import com.google.ai.edge.litertlm.ToolCall
import com.google.ai.edge.litertlm.benchmark
import com.google.ai.edge.litertlm.tool
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.channels.ProducerScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.util.concurrent.atomic.AtomicBoolean

private const val TAG = "LiteRtEngine"

class LiteRtEngine(
    private val models: ModelStore,
    private val forcedBackend: Backend? = null,
    override val contextTokens: Int = 8192,
) : InferenceEngine {
    override val label = "this phone"
    private val loadMutex = Mutex()
    // one GPU, one job: turns, warm, prime and bench take turns on it
    private val busy = Mutex()
    private val settling = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val _state = MutableStateFlow<EngineState>(EngineState.Idle)
    private val _lastStats = MutableStateFlow<JsonObject?>(null)
    @Volatile private var engine: Engine? = null
    @Volatile private var backend: Backend = forcedBackend ?: Backend.GPU()
    @Volatile private var stopActive: (() -> Unit)? = null
    private var live: LiveContext? = null

    override val state: StateFlow<EngineState> = _state.asStateFlow()
    override val lastStats: StateFlow<JsonObject?> = _lastStats.asStateFlow()

    override suspend fun ensureLoaded(): Unit = loadMutex.withLock { load() }

    private fun load() {
        if (engine != null) return
        check(models.litertReady()) { "Jun LiteRT model is not installed" }
        _state.value = EngineState.Loading(0f)
        backend = forcedBackend ?: backendNamed(models.litertBackend)
        val started = System.nanoTime()
        try {
            // initialize() compiles GPU kernels the first time.
            // cacheDir stops later launches redoing all of it.
            val created = Engine(
                EngineConfig(
                    models.litertModelFile.absolutePath,
                    backend,
                    null,
                    null,
                    contextTokens,
                    null,
                    models.litertCacheDir.absolutePath,
                )
            )
            created.initialize()
            engine = created
            Log.i(TAG, "loaded on ${backend.name} in ${(System.nanoTime() - started) / 1_000_000} ms")
        } catch (error: Throwable) {
            _state.value = EngineState.Failed(error.message ?: "LiteRT engine init failed")
            throw error
        }
        _state.value = EngineState.Ready("litert-lm", backend.name)
    }

    override fun generate(messages: List<ChatMessage>, maxTokens: Int, temperature: Float): Flow<String> =
        stream(messages, emptyList(), null, maxTokens, temperature, keep = false)
            .mapNotNull { (it as? TurnEvent.Text)?.text }

    override fun turn(
        messages: List<ChatMessage>,
        tools: List<String>,
        think: Boolean,
        maxTokens: Int,
        temperature: Float,
        reasoning: String,
        keep: Boolean,
    ): Flow<TurnEvent> = stream(messages, tools, ThinkingConfig(think), maxTokens, temperature, keep)

    private fun stream(
        messages: List<ChatMessage>,
        tools: List<String>,
        thinking: ThinkingConfig?,
        maxTokens: Int,
        temperature: Float,
        keep: Boolean,
    ): Flow<TurnEvent> = callbackFlow {
        ensureLoaded()
        busy.lock()
        try {
            val engine = engine ?: error("LiteRT engine is not loaded")
            val system = messages.firstOrNull { it.role == "system" }?.content
            val rest = messages.drop(if (system != null) 1 else 0)
            _state.value = EngineState.Prefill(messages.sumOf { it.content.length } / 4)
            val clock = TurnClock()

            val think = thinking?.enableThinking
            val live = if (keep && think != null && tools.isNotEmpty()) live(engine) else null
            val cached = if (live == null || think == null) null else live.let {
                runCatching { it.open(system, rest, tools, think, temperature, maxTokens) }
                    .onFailure { error -> Log.w(TAG, "live context off for this turn", error); it.drop() }
                    .getOrNull()
            }
            if (live != null && cached != null) sessionTurn(live, cached, maxTokens, clock)
            else conversationTurn(engine, system, rest, tools, thinking, maxTokens, temperature, clock)
        } finally {
            busy.unlock()
        }
    }.flowOn(Dispatchers.Default)

    private suspend fun ProducerScope<TurnEvent>.conversationTurn(
        engine: Engine,
        system: String?,
        rest: List<ChatMessage>,
        tools: List<String>,
        thinking: ThinkingConfig?,
        maxTokens: Int,
        temperature: Float,
        clock: TurnClock,
    ) {
        // ChatEngine rebuilds the transcript every turn and puts the
        // live context in the last message. a long-lived Conversation
        // would carry the history TWICE, so every turn gets a fresh
        // one. the prompt template still comes from .litertlm.
        val last = rest.lastOrNull() ?: error("no message to send")

        // automatic calling OFF. ChatEngine runs the tool itself, it
        // has to stream status events and outfit changes to the page,
        // so the call comes back here as a ToolCall and execute() is
        // never reached
        val conversation = engine.createConversation(
            ConversationConfig(
                systemInstruction = system?.let { Contents.of(it) },
                initialMessages = rest.dropLast(1).map { it.toLiteRtMessage() },
                tools = tools.map { schema -> tool(DeclaredTool(schema)) },
                samplerConfig = SamplerConfig(64, 0.95, temperature.toDouble(), 0),
                automaticToolCalling = false,
                maxOutputToken = maxTokens,
                thinkingConfig = thinking,
            )
        )
        stopActive = { conversation.close() }
        var emitted = 0

        // deliberately NOT litertlm's Flow overload. it was built
        // against coroutines 1.9.0, where SendChannel.close$default
        // has a different ABI from this app's 1.10.1. mix them and
        // you get NoSuchMethodError on the first onDone. the plain
        // callback keeps the channel on our side of that boundary.
        conversation.sendMessageAsync(
            last.toLiteRtMessage(),
            object : MessageCallback {
                override fun onMessage(message: Message) {
                    clock.first()
                    val text = message.text()
                    if (text.isNotEmpty()) {
                        emitted++
                        trySend(TurnEvent.Text(text))
                    }
                    message.toolCalls.forEach { call ->
                        trySend(TurnEvent.Call(ParsedToolCall(call.name, call.arguments.toJsonObject())))
                    }
                }

                override fun onDone() {
                    close()
                }

                override fun onError(error: Throwable) {
                    close(error)
                }
            },
        )

        awaitClose {
            stopActive = null
            // KV holds prompt + reply, so what's left after the reply is the prompt
            val held = runCatching { conversation.getTokenCount() }.getOrDefault(0)
            runCatching { conversation.close() }
            finishStats(clock, emitted, (held - emitted).coerceAtLeast(0), "off")
        }
    }

    private suspend fun ProducerScope<TurnEvent>.sessionTurn(live: LiveContext, turn: LiveContext.Turn, maxTokens: Int, clock: TurnClock) {
        val session = turn.session
        val parser = RawTurnParser()
        var emitted = 0
        var said = 0
        val finished = CompletableDeferred<Unit>()
        val stopping = AtomicBoolean(false)
        fun stop() {
            if (stopping.compareAndSet(false, true)) runCatching { session.cancelProcess() }
        }
        stopActive = ::stop

        val pieces = prefillPieces(turn.prompt)
        try {
            pieces.dropLast(1).forEach { session.runPrefill(listOf(InputData.Text(it))) }
        } catch (error: Throwable) {
            live.drop()
            throw error
        }
        // a raw Session has no maxOutputToken, the cap is ours
        session.generateContentStream(
            listOf(InputData.Text(pieces.last())),
            object : ResponseCallback {
                override fun onNext(response: String) {
                    clock.first()
                    emitted++
                    said += response.length
                    parser.push(response).forEach { trySend(it) }
                    if (parser.stopped || emitted >= maxTokens) stop()
                }

                override fun onDone() {
                    finished.complete(Unit)
                    parser.finish().forEach { trySend(it) }
                    close()
                }

                override fun onError(throwable: Throwable) {
                    finished.complete(Unit)
                    if (!stopping.get()) return run { live.drop(); close(throwable) }
                    parser.finish().forEach { trySend(it) }
                    close()
                }
            },
        )

        try {
            awaitClose {
                stopActive = null
                if (!finished.isCompleted) stop()
            }
        } finally {
            // the session outlives the turn, a page that hung up mid-reply can't leave her decoding while the next turn prefills
            withContext(NonCancellable) {
                if (withTimeoutOrNull(STOP_WAIT_MS) { finished.await() } == null) live.drop()
                live.generated(said)
                finishStats(clock, emitted, turn.prefilledChars / LiveContext.CHARS_PER_TOKEN, if (turn.cold) "cold" else "hit")
            }
        }
    }

    override fun warm(messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float) {
        val system = messages.firstOrNull { it.role == "system" }?.content
        val rest = messages.drop(if (system != null) 1 else 0)
        val live = synchronized(this) { live } ?: return
        settling.launch { busy.withLock { runCatching { live.settle(system, rest, tools, think, temperature) }.onFailure { Log.w(TAG, "settle failed", it) } } }
    }

    // first reply then only prefills history + her last turn
    override suspend fun prime(system: String, tools: List<String>, think: Boolean, temperature: Float) = busy.withLock {
        val engine = engine ?: return@withLock
        val started = System.nanoTime()
        runCatching { live(engine).prime(system, tools, think, temperature) }
            .onSuccess { Log.i(TAG, "primed in ${(System.nanoTime() - started) / 1_000_000} ms") }
            .onFailure { Log.w(TAG, "prime failed", it) }
    }

    // one backend at a time, two engines don't fit in phone RAM. caller loads her again after
    @OptIn(ExperimentalApi::class)
    suspend fun bench(onBackend: (String) -> Unit): JsonObject = loadMutex.withLock {
        cancel()
        busy.withLock { benchUnloaded(onBackend) }
    }

    @OptIn(ExperimentalApi::class)
    private fun benchUnloaded(onBackend: (String) -> Unit): JsonObject {
        unload()
        _state.value = EngineState.Loading(0f)
        val runs = BENCH_RUNS.map { (name, prefill) ->
            onBackend("$name@$prefill")
            "$name@$prefill" to runCatching {
                benchmark(
                    modelPath = models.litertModelFile.absolutePath,
                    backend = backendNamed(name),
                    prefillTokens = prefill,
                    decodeTokens = BENCH_DECODE,
                    cacheDir = models.litertCacheDir.absolutePath,
                    maxNumTokens = contextTokens,
                )
            }.onFailure { Log.w(TAG, "bench $name failed", it) }
        }
        fun turnSeconds(prefillTps: Double, decodeTps: Double) =
            TYPICAL_PREFILL / prefillTps + TYPICAL_REPLY / decodeTps
        val timed = runs.mapNotNull { (name, result) ->
            result.getOrNull()?.takeIf { it.lastPrefillTokensPerSecond > 0 && it.lastDecodeTokensPerSecond > 0 }
                ?.let { name to turnSeconds(it.lastPrefillTokensPerSecond, it.lastDecodeTokensPerSecond) }
        }
        val pick = timed.filter { it.first.endsWith("@$BENCH_PICK_DEPTH") }.minByOrNull { it.second }?.first?.substringBefore('@')
        if (pick != null && forcedBackend == null) models.litertBackend = pick
        load()
        return buildJsonObject {
            put("picked", pick ?: models.litertBackend)
            put("typical_prefill_tokens", TYPICAL_PREFILL)
            put("typical_reply_tokens", TYPICAL_REPLY)
            putJsonArray("runs") {
                runs.forEach { (name, result) ->
                    add(buildJsonObject {
                        put("backend", name)
                        result.onSuccess { info ->
                            put("load_s", info.initTimeInSecond)
                            put("ttft_s", info.timeToFirstTokenInSecond)
                            put("prefill_tokens", info.lastPrefillTokenCount)
                            put("prefill_tps", info.lastPrefillTokensPerSecond)
                            put("decode_tokens", info.lastDecodeTokenCount)
                            put("decode_tps", info.lastDecodeTokensPerSecond)
                            timed.firstOrNull { it.first == name }?.let { put("turn_s", it.second) }
                        }.onFailure { put("error", it.message ?: it.javaClass.simpleName) }
                    })
                }
            }
        }
    }

    @Synchronized
    private fun live(engine: Engine): LiveContext =
        live ?: LiveContext(engine, contextTokens).also { live = it }

    private fun finishStats(clock: TurnClock, emitted: Int, promptTokens: Int, cache: String) {
        val ttft = clock.ttftMs()
        _lastStats.value = buildJsonObject {
            put("eval_count", emitted)
            put("eval_ms", clock.sinceFirstMs())
            put("prompt_eval_count", promptTokens)
            put("prompt_eval_ms", ttft)
            put("prefix_cache", cache)
            put("backend", backend.name)
        }
        Log.i(TAG, "turn on ${backend.name}: cache=$cache prompt~$promptTokens tok, first token ${ttft} ms, $emitted out in ${clock.sinceFirstMs()} ms")
        _state.value = EngineState.Ready("litert-lm", backend.name)
    }

    override fun cancel() {
        stopActive?.let { runCatching { it() } }
        stopActive = null
    }

    private fun unload() {
        live?.close()
        live = null
        engine?.let { runCatching { it.close() } }
        engine = null
    }

    override fun close() {
        cancel()
        unload()
        _state.value = EngineState.Idle
    }

    private class TurnClock {
        private val started = System.nanoTime()
        @Volatile private var firstAt = 0L
        fun first() { if (firstAt == 0L) firstAt = System.nanoTime() }
        fun ttftMs() = ((if (firstAt == 0L) System.nanoTime() else firstAt) - started) / 1_000_000
        fun sinceFirstMs() = (System.nanoTime() - (if (firstAt == 0L) started else firstAt)) / 1_000_000
    }

    companion object {
        // ~ one chat turn's tail on a warm cache, and a short reply of hers
        private const val STOP_WAIT_MS = 10_000L
        private const val TYPICAL_PREFILL = 1024
        private const val TYPICAL_REPLY = 120
        private const val BENCH_PICK_DEPTH = 1024
        private val BENCH_RUNS = listOf("gpu" to BENCH_PICK_DEPTH, "gpu" to 6144, "cpu" to BENCH_PICK_DEPTH)
        private const val BENCH_DECODE = 128

        fun backendNamed(name: String): Backend = if (name == "cpu") Backend.CPU() else Backend.GPU()
    }
}

internal class DeclaredTool(private val schema: String) : OpenApiTool {
    override fun getToolDescriptionJsonString(): String = toolDescription(schema)
    override fun execute(paramsJsonString: String): String = "{}"
}

// ToolManager adds the {"type":"function"} wrapper ITSELF. wrap it twice
// and createConversation dies with Failed to parse field "name"
internal fun toolDescription(schema: String): String =
    Json.parseToJsonElement(schema).jsonObject["function"]?.toString() ?: schema

// v8 trained on the real round trip, the model turn carrying the
// call and a tool turn carrying the result, not v7's "(Tool
// result, ...)" user line
internal fun ChatMessage.toLiteRtMessage(): Message = when {
    role == "assistant" && toolCalls.isNotEmpty() -> Message.model(
        if (content.isBlank()) Contents.of(emptyList()) else Contents.of(content),
        toolCalls.map { ToolCall(it.name, it.args.toPlain()) },
        emptyMap(),
    )
    role == "assistant" -> Message.model(content)
    role == "system" -> Message.system(content)
    role == "tool" -> Message.tool(Contents.of(Content.ToolResponse(toolName ?: "unknown", parseResult(content))))
    else -> Message.user(content)
}

private fun parseResult(raw: String): Any =
    runCatching { Json.parseToJsonElement(raw).toPlain() }.getOrNull() ?: raw

private fun JsonObject.toPlain(): Map<String, Any?> = mapValues { (_, value) -> value.toPlain() }

private fun JsonElement.toPlain(): Any? = when (this) {
    is JsonNull -> null
    is JsonObject -> toPlain()
    is JsonArray -> map { it.toPlain() }
    is JsonPrimitive -> if (isString) content else booleanOrNull ?: longOrNull ?: doubleOrNull ?: content
}

private fun Map<String, Any?>.toJsonObject(): JsonObject = JsonObject(mapValues { (_, value) -> value.toJsonElement() })

private fun Any?.toJsonElement(): JsonElement = when (this) {
    null -> JsonNull
    is JsonElement -> this
    is String -> JsonPrimitive(this)
    is Number -> JsonPrimitive(this)
    is Boolean -> JsonPrimitive(this)
    is Map<*, *> -> JsonObject(entries.associate { (k, v) -> k.toString() to v.toJsonElement() })
    is Iterable<*> -> JsonArray(map { it.toJsonElement() })
    else -> JsonPrimitive(toString())
}

private fun Message.text(): String = contents.contents
    .filterIsInstance<Content.Text>()
    .joinToString("") { it.text }
