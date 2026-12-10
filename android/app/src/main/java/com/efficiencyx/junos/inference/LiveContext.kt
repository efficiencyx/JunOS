package com.efficiencyx.junos.inference

import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.ExperimentalApi
import com.google.ai.edge.litertlm.InputData
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.Session
import com.google.ai.edge.litertlm.SessionConfig
import com.google.ai.edge.litertlm.ThinkingConfig
import com.google.ai.edge.litertlm.tool
import java.io.Closeable

// base = the clean history (trained shape, live context only on the newest turn).
// each turn runs on base.clone() and is thrown away, settle() feeds the base
// his plain message + her reply. 2 KV caches only while she talks
internal class LiveContext(private val engine: Engine, private val contextTokens: Int) : Closeable {
    private data class Key(val system: String?, val tools: List<String>, val think: Boolean, val temperature: Float)

    class Turn(val session: Session, val prompt: String, val prefilledChars: Int, val cold: Boolean)

    private var session: Session? = null
    private var fork: Session? = null
    private var key: Key? = null
    // the client history the base KV stands for
    private var settled: List<ChatMessage> = emptyList()
    // messages of the turn in flight, tool rounds continue on the fork
    private var inFlight: List<ChatMessage>? = null
    private var heldChars = 0
    private val generationPrompts = HashMap<Boolean, String>()

    @Synchronized
    fun prime(system: String?, tools: List<String>, think: Boolean, temperature: Float) {
        val k = Key(system, tools, think, temperature)
        if (key == k && session != null) return
        rebuild(k, emptyList())
    }

    @Synchronized
    fun open(system: String?, messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float, reply: Int): Turn? {
        val cut = messages.indexOfLast { it.role == "user" }
        if (cut < 0) return null
        val k = Key(system, tools, think, temperature)
        val turn = inFlight
        val live = fork
        if (key == k && turn != null && live != null) toolRound(k, turn, messages)?.let { delta ->
            inFlight = messages.toList()
            return Turn(live, delta, delta.length, cold = false)
        }
        closeFork()
        val history = messages.subList(0, cut)
        val full = render(k, messages)
        val warm = key == k && session != null && extend(k, history)
        if (!warm) rebuild(k, history)
        val base = render(k, history)
        check(full.startsWith(base)) { "template renders the history two different ways" }
        val prompt = full.substring(base.length) + generationPrompt(think)
        if ((heldChars + prompt.length) / CHARS_PER_TOKEN + reply >= contextTokens) return null
        val clone = session!!.clone()
        fork = clone
        inFlight = messages.toList()
        return Turn(clone, prompt, prompt.length + if (warm) 0 else heldChars, cold = !warm)
    }

    @Synchronized
    fun generated(@Suppress("UNUSED_PARAMETER") chars: Int) {}

    // messages = what the client will send as history next time. prefills the base, slow, call it off the UI thread
    @Synchronized
    fun settle(system: String?, messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float) {
        if (inFlight == null || key != Key(system, tools, think, temperature)) return
        inFlight = null
        closeFork()
        runCatching { extend(key!!, messages) }.onFailure { drop() }
    }

    @Synchronized
    fun drop() {
        closeFork()
        session?.let { runCatching { it.close() } }
        session = null
        key = null
        settled = emptyList()
        inFlight = null
    }

    @Synchronized
    override fun close() = drop()

    private fun closeFork() {
        fork?.let { runCatching { it.close() } }
        fork = null
    }

    // prefills whatever messages add on top of the base. false = base isn't a prefix of them
    private fun extend(k: Key, messages: List<ChatMessage>): Boolean {
        if (messages.size < settled.size || messages.subList(0, settled.size) != settled) return false
        if (messages.size == settled.size) return true
        val base = render(k, settled)
        val full = render(k, messages)
        if (!full.startsWith(base)) return false
        val delta = full.substring(base.length)
        prefillPieces(delta).forEach { session!!.runPrefill(listOf(InputData.Text(it))) }
        settled = messages.toList()
        heldChars += delta.length
        return true
    }

    private fun toolRound(k: Key, turn: List<ChatMessage>, messages: List<ChatMessage>): String? {
        if (messages.size <= turn.size || messages.subList(0, turn.size) != turn) return null
        val call = messages[turn.size]
        val responses = messages.subList(turn.size + 1, messages.size)
        if (call.role != "assistant" || call.toolCalls.isEmpty() || responses.isEmpty() || responses.any { it.role != "tool" }) return null
        val before = render(k, messages.subList(0, turn.size + 1))
        val after = render(k, messages)
        // after a tool response gemma keeps talking in the same turn, no generation prompt
        return if (after.startsWith(before)) after.substring(before.length) else null
    }

    private fun rebuild(k: Key, history: List<ChatMessage>) {
        drop()
        val fresh = engine.createSession(SessionConfig(SamplerConfig(64, 0.95, k.temperature.toDouble(), 0)))
        val text = render(k, history)
        try {
            prefillPieces(text).forEach { fresh.runPrefill(listOf(InputData.Text(it))) }
        } catch (error: Throwable) {
            runCatching { fresh.close() }
            throw error
        }
        session = fresh
        key = k
        settled = history.toList()
        heldChars = text.length
    }

    @OptIn(ExperimentalApi::class)
    private fun render(k: Key, messages: List<ChatMessage>): String =
        engine.createConversation(config(k.system, k.tools, k.think, messages)).use { it.renderPrefaceIntoString() }

    @OptIn(ExperimentalApi::class)
    private fun generationPrompt(think: Boolean): String = generationPrompts.getOrPut(think) {
        val probe = ChatMessage("user", "x")
        val withTurn = render(Key(null, emptyList(), think, 0f), listOf(probe))
        val asked = engine.createConversation(config(null, emptyList(), think, emptyList()))
            .use { it.renderMessageIntoString(Message.user(probe.content)) }
        check(asked.startsWith(withTurn)) { "template renders a user turn two different ways" }
        val prompt = asked.substring(withTurn.length)
        // think off was trained as an EMPTY thought first. without it she writes the whole trace + <channel|> into the reply
        if (think || prompt.endsWith(EMPTY_THOUGHT)) prompt else prompt + EMPTY_THOUGHT
    }

    private fun config(system: String?, tools: List<String>, think: Boolean, messages: List<ChatMessage>) = ConversationConfig(
        systemInstruction = system?.let { Contents.of(it) },
        initialMessages = messages.map { it.toLiteRtMessage() },
        tools = tools.map { tool(DeclaredTool(it)) },
        thinkingConfig = ThinkingConfig(think),
    )

    companion object {
        // same guess trimToBudget makes, a raw Session can't count
        const val CHARS_PER_TOKEN = 4
        const val EMPTY_THOUGHT = "${RawTurnParser.THOUGHT_OPEN}thought\n${RawTurnParser.THOUGHT_CLOSE}"
    }
}
