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

// ONE raw Session for the whole chat, every extra session is another ~580 MB KV cache in phone RAM
internal class LiveContext(private val engine: Engine, private val contextTokens: Int) : Closeable {
    private data class Key(val system: String?, val tools: List<String>, val think: Boolean, val temperature: Float)

    class Turn(val session: Session, val prompt: String, val prefilledChars: Int, val cold: Boolean)

    private var session: Session? = null
    private var key: Key? = null
    // the client history the KV stands for. his old turns keep their live context
    // in there and her replies keep their tags, the client copy doesn't
    private var settled: List<ChatMessage>? = null
    // messages of the turn in flight, tool rounds continue from these
    private var inFlight: List<ChatMessage>? = null
    // her last reply ended on a stop token, which never goes into the KV
    private var dangling = false
    private var heldChars = 0
    private val generationPrompts = HashMap<Boolean, String>()
    private val closer by lazy { turnCloser() }

    @Synchronized
    fun prime(system: String?, tools: List<String>, think: Boolean, temperature: Float) {
        val k = Key(system, tools, think, temperature)
        if (key == k && session != null) return
        val preface = render(k, emptyList())
        rebuild(k, preface)
        settled = emptyList()
    }

    @Synchronized
    fun open(system: String?, messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float, reply: Int): Turn? {
        val cut = messages.indexOfLast { it.role == "user" }
        if (cut < 0) return null
        val k = Key(system, tools, think, temperature)
        val live = session?.takeIf { key == k }
        val delta = live?.let { continuation(k, messages, cut, think) }
        if (live != null && delta != null && (heldChars + delta.length) / CHARS_PER_TOKEN + reply < contextTokens) {
            inFlight = messages.toList()
            settled = null
            heldChars += delta.length
            dangling = false
            return Turn(live, delta, delta.length, cold = false)
        }
        val prompt = render(k, messages) + generationPrompt(think)
        val fresh = rebuild(k, null)
        inFlight = messages.toList()
        heldChars = prompt.length
        return Turn(fresh, prompt, prompt.length, cold = true)
    }

    // her generation is done (or cut): what she said is in the KV now
    @Synchronized
    fun generated(chars: Int) {
        heldChars += chars
        dangling = true
    }

    // messages = what the client will send as history next time
    @Synchronized
    fun settle(system: String?, messages: List<ChatMessage>, tools: List<String>, think: Boolean, temperature: Float) {
        if (inFlight == null || key != Key(system, tools, think, temperature)) return
        settled = messages.toList()
        inFlight = null
    }

    @Synchronized
    fun drop() {
        session?.let { runCatching { it.close() } }
        session = null
        key = null
        settled = null
        inFlight = null
    }

    @Synchronized
    override fun close() = drop()

    private fun continuation(k: Key, messages: List<ChatMessage>, cut: Int, think: Boolean): String? {
        val turn = inFlight
        if (turn != null && messages.size > turn.size && messages.subList(0, turn.size) == turn) {
            val call = messages[turn.size]
            val responses = messages.subList(turn.size + 1, messages.size)
            if (call.role != "assistant" || call.toolCalls.isEmpty() || responses.isEmpty() || responses.any { it.role != "tool" }) return null
            val before = render(k, messages.subList(0, turn.size + 1))
            val after = render(k, messages)
            // after a tool response gemma keeps talking in the same turn, no generation prompt
            return if (after.startsWith(before)) after.substring(before.length) else null
        }
        val history = settled ?: return null
        if (cut < history.size || messages.subList(0, history.size) != history) return null
        val base = render(k, history)
        val full = render(k, messages)
        if (!full.startsWith(base)) return null
        return (if (dangling) closer else "") + full.substring(base.length) + generationPrompt(think)
    }

    private fun rebuild(k: Key, prefill: String?): Session {
        drop()
        val fresh = engine.createSession(SessionConfig(SamplerConfig(64, 0.95, k.temperature.toDouble(), 0)))
        try {
            prefill?.let { text -> prefillPieces(text).forEach { fresh.runPrefill(listOf(InputData.Text(it))) } }
        } catch (error: Throwable) {
            runCatching { fresh.close() }
            throw error
        }
        session = fresh
        key = k
        dangling = false
        heldChars = prefill?.length ?: 0
        return fresh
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
        asked.substring(withTurn.length)
    }

    // what the template puts after a model turn's text: gemma4 says <turn|>\n
    private fun turnCloser(): String {
        val k = Key(null, emptyList(), false, 0f)
        val open = render(k, listOf(ChatMessage("user", "x"))) + generationPrompt(false) + "y"
        val closed = render(k, listOf(ChatMessage("user", "x"), ChatMessage("assistant", "y")))
        check(closed.startsWith(open)) { "template closes a model turn somewhere odd" }
        return closed.substring(open.length)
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
    }
}
