package com.efficiencyx.junos.inference

import android.content.Context
import android.util.Log
import androidx.core.content.ContextCompat
import com.efficiencyx.junos.achievements.Achievements
import com.efficiencyx.junos.away.AwayNotify
import com.efficiencyx.junos.away.AwayTexts
import com.efficiencyx.junos.data.ConsolidationEntity
import com.efficiencyx.junos.data.JunDatabase
import com.efficiencyx.junos.data.MessageEntity
import com.efficiencyx.junos.data.PlannedMessageEntity
import com.efficiencyx.junos.data.RelationshipEntity
import com.efficiencyx.junos.data.WardrobeStateEntity
import com.efficiencyx.junos.difficulty.DevAccess
import com.efficiencyx.junos.difficulty.Difficulty
import com.efficiencyx.junos.lore.LoreIndex
import com.efficiencyx.junos.memory.MemoryStore
import com.efficiencyx.junos.memory.NoteSource
import com.efficiencyx.junos.retrieval.Recall
import com.efficiencyx.junos.retrieval.Retrieval
import com.efficiencyx.junos.wardrobe.Wardrobe
import com.efficiencyx.junos.wardrobe.WardrobeState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

@Serializable
data class ClientMessage(val role: String, val content: String)

@Serializable
data class ChatRequest(
    val messages: List<ClientMessage>,
    val model: String? = null,
    val reasoning: String = "low",
    val think: Boolean = false,
    @SerialName("outfit_context") val outfitContext: String? = null,
    @SerialName("conversation_id") val conversationId: Long,
    val idle: Boolean = false,
    val ephemeral: Boolean = false,
    @SerialName("client_time") val clientTime: String? = null,
    val audio: String? = null,
    val voice: Boolean = false,
    @SerialName("hear_all") val hearAll: Boolean = false,
    @SerialName("mod_items") val modItems: List<String> = emptyList(),
    val invite: String = "",
    val holiday: String = "",
    val today: String = "",
    val regenerate: Boolean = false,
    val tts: Boolean = false,
)

internal fun ChatRequest.validate() {
    // the webapp sends a base64 WAV when it thinks she can hear it.
    // LiteRT has no audio input here, so refuse before writing
    // anything down and let the client retry through whisper.
    if (audio != null) error("audio_unsupported")
    require(messages.all {
        it.role in setOf("user", "assistant", "system") && it.content.length <= 16 * 1024
    }) { "invalid_request" }
}

class ChatEngine(
    private val context: Context,
    private val database: JunDatabase,
    private val memory: MemoryStore,
    private val lore: LoreIndex,
    private val retrieval: Retrieval,
    private val achievements: Achievements,
    private val engines: () -> InferenceEngine,
) {
    private val engine get() = engines()
    private val dao get() = database.dao()
    private val json = Json { ignoreUnknownKeys = true }

    init {
        runCatching { Holidays.load(context.assets.open("holidays.json").bufferedReader().use { it.readText() }) }
    }

    private val systemPrompt by lazy {
        // the php side cuts the <!--tools--> block out when a provider has no
        // tools. she always has them here, so only the marker lines go.
        context.assets.open("system_prompt.txt").bufferedReader()
            .use { it.readText().trimEnd() }
            .replace(TOOL_MARKER_LINE, "")
    }

    suspend fun stream(incoming: ChatRequest, emit: suspend (JsonElement) -> Unit) {
        val engine = engine
        incoming.validate()
        Difficulty.active(dao, now())?.let { ban ->
            emit(buildJsonObject {
                put("error", "user_fled"); put("until", ban.until); put("blocked", ban.blocked)
                put("seconds_left", maxOf(0, ban.until - now())); put("reason", ban.reason)
            })
            return
        }
        val request = incoming.copy(messages = incoming.messages.drop(blockCut(incoming.messages.size - 160, 40)))
        val modItems = request.modItems.take(60)
            .map { it.replace(CONTROL_CHARS, " ").trim() }
            .filter { it.isNotEmpty() }
            .map { it.take(80) }
        val conversation = dao.conversation(request.conversationId) ?: error("forbidden")
        dao.ensureDefaults(now())
        val lastUser = request.messages.lastOrNull { it.role == "user" }?.content.orEmpty()
        val invite = when {
            request.idle -> ""
            request.invite in Trips.TOOLS.values -> request.invite
            request.ephemeral -> ""
            else -> Trips.guessInvite(lastUser, request.messages.lastOrNull { it.role == "assistant" }?.content.orEmpty())
        }.takeUnless { it == "holiday" && Holidays.outing(request.holiday).isEmpty() }.orEmpty()
        var noteSource = NoteSource("chat", request.conversationId)
        if (!request.idle && !request.ephemeral) {
            val stored = if (request.regenerate) dao.messages(request.conversationId).lastOrNull()?.takeIf { it.role == "user" } else null
            val userRowId = stored?.id ?: dao.insertMessage(MessageEntity(conversationId = request.conversationId, role = "user", content = lastUser, createdAt = now()))
            noteSource = noteSource.copy(msg = userRowId)
            if (!request.regenerate) achievements.onUserMessage(lastUser, request.voice)
            val consolidation = dao.consolidation() ?: ConsolidationEntity()
            dao.putConsolidation(consolidation.copy(lastActivity = now()))
        }

        val relationship = dao.relationship() ?: RelationshipEntity(updatedAt = now())
        val liveContext = buildLiveContext(request, lastUser, relationship, conversation.summary.orEmpty(), invite)
        val system = systemTurn()
        val messages = mutableListOf(ChatMessage("system", system))
        request.messages.filter { it.role != "system" }.forEach { messages += ChatMessage(it.role, it.content) }
        if (request.idle) messages += ChatMessage("user", IDLE_NUDGE)
        // his words FIRST, context after. same as chat.php, and the
        // only shape v8 ever saw (all 2150 rows are user_text +
        // "\n\n# Live context ..."). this used to be context first
        // on the theory that a 2B int4 answers whatever it read
        // last. measured 2026-10-22, 250 eval questions on the v8
        // E2B Q4_K_M, same seed both ways: context first got 146
        // right tool calls vs 162, 16 empty replies vs 10, and a
        // blind read of who answers HIM came out 10 to 9. so no.
        val tail = messages.lastIndex
        if (tail >= 0 && messages[tail].role == "user") {
            messages[tail] = messages[tail].copy(content = messages[tail].content + "\n\n" + liveContext)
        } else messages += ChatMessage("user", liveContext)
        val (reasoning, think) = reasoningFor(request, lastUser)
        // dead last, after the live context. v8 rows end every user
        // turn with "\n\n<think:LEVEL>" and the names are low/med/high
        val last = messages.lastIndex
        messages[last] = messages[last].copy(content = messages[last].content + "\n\n<think:$reasoning>")
        trimToBudget(messages, engine.contextTokens)
        val baseMessages = messages.toList()

        val admin = DevAccess.isAdmin(context)
        if (admin) emit(buildJsonObject {
            put("debug", buildJsonObject {
                put("system_prompt", baseMessages.first().content); put("live_context", liveContext)
                put("user_turn", baseMessages.last().content); put("audio_attached", false)
                put("reasoning", reasoning); put("think", think)
            })
        })
        val statusJob = if (engine.state.value !is EngineState.Ready) {
            emit(statusEvent("loading", 0f))
            CoroutineScope(currentCoroutineContext()).launch {
                var lastStep = -1
                engine.state.collect { state ->
                    if (state !is EngineState.Loading) return@collect
                    val step = (state.progress * 20f).toInt()
                    if (step != lastStep) {
                        lastStep = step
                        emit(statusEvent("loading", step / 20f))
                    }
                }
            }
        } else null
        // loading pins gigabytes and stalls the main looper. it has to
        // finish before the foreground service starts, android kills
        // the process if startForeground() is more than 5s late.
        try {
            withContext(Dispatchers.Default) { engine.ensureLoaded() }
        } finally {
            statusJob?.cancelAndJoin()
        }
        emit(statusEvent("generating", 1f))
        ContextCompat.startForegroundService(context, GenerationService.intent(context, engine.label))
        val started = System.nanoTime()
        var visible = StringBuilder()
        var silenced = false
        var overheard = false
        var fled: JsonObject? = null
        var fleeDecided = false
        var tokenCount = 0
        var nativeEvalCount = 0
        var nativeEvalMs = 0L
        var nativePromptEvalCount = 0
        var nativePromptEvalMs = 0L
        var prefixCache = ""
        var went = ""
        var journaled = false
        val tools = toolSchemas()
        suspend fun goOut(tripWhere: String): String {
            if (request.idle) return json.encodeToString(mapOf("error" to "not_available_on_idle"))
            val where = if (tripWhere == "holiday") Holidays.outing(request.holiday) else tripWhere
            if (where.isEmpty()) return buildJsonObject { put("started", false); put("note", NOTHING_SEASONAL) }.toString()
            if (where == "karaoke") return buildJsonObject { put("started", false); put("note", KARAOKE_CLOSED) }.toString()
            if (where != "cards") Trips.current = Trip(where, now(), request.conversationId)
            else achievements.add("cards")
            emit(buildJsonObject { put("go", where) })
            went = where
            return buildJsonObject {
                put("going", where)
                put("note", if (where == "cards") "Say one short line. The table opens the moment you finish talking."
                    else "Say one short line about heading out together. The trip starts the moment you finish talking.")
            }.toString()
        }
        try {
            suspend fun show(text: String, into: StringBuilder) {
                if (text.isEmpty()) return
                into.append(text)
                visible.append(text)
                emit(buildJsonObject { put("token", text) })
            }
            val thought = StringBuilder()
            suspend fun think(text: String) {
                if (text.isEmpty()) return
                thought.append(text)
                emit(buildJsonObject { put("thinking", text) })
            }
            suspend fun streamThoughts(thoughts: ThinkStreamFilter) = think(thoughts.drainThought())
            for (round in 0 until 3) {
                val thoughts = ThinkStreamFilter()
                val lead = StringBuilder()
                thought.clear()
                val calls = mutableListOf<ParsedToolCall>()
                engine.turn(messages, tools, think, replyTokens(think), reasoning = reasoning, keep = !request.ephemeral).collect { event ->
                    when (event) {
                        is TurnEvent.Text -> {
                            tokenCount++
                            show(thoughts.push(event.text), lead)
                            streamThoughts(thoughts)
                        }
                        is TurnEvent.Thought -> think(event.text)
                        is TurnEvent.Call -> calls += event.call
                    }
                }
                show(thoughts.finish(), lead)
                streamThoughts(thoughts)
                engine.lastStats.value?.let { stats ->
                    nativeEvalCount += stats["eval_count"]?.jsonPrimitive?.intOrNull ?: 0
                    nativeEvalMs += stats["eval_ms"]?.jsonPrimitive?.longOrNull ?: 0
                    nativePromptEvalCount += stats["prompt_eval_count"]?.jsonPrimitive?.intOrNull ?: 0
                    nativePromptEvalMs += stats["prompt_eval_ms"]?.jsonPrimitive?.longOrNull ?: 0
                    if (prefixCache.isEmpty()) prefixCache = stats["prefix_cache"]?.jsonPrimitive?.contentOrNull.orEmpty()
                }
                if (calls.isEmpty()) break
                val ran = calls.take(4)
                messages += ChatMessage("assistant", lead.toString(), toolCalls = ran, thought = thought.toString())
                for (call in ran) {
                    emit(toolStatus(call.name, "running", raw = if (!admin) null else buildJsonObject {
                        put("call", buildJsonObject { put("name", call.name); put("arguments", call.args) })
                    }))
                    val trip = Trips.TOOLS[call.name]
                    val result = when {
                        call.name == "change_outfit" -> changeOutfit(call.args, modItems, emit)
                        call.name == "recolor" -> recolor(call.args, emit)
                        call.name == "write_journal" && journaled -> JOURNALED_ALREADY
                        call.name == "write_journal" -> writeJournal(call.args).also { journaled = it == JOURNAL_WRITTEN }
                        trip != null -> goOut(trip)
                        call.name == "flee" && !fleeDecided -> { fleeDecided = true; flee(call.args, request.messages).let { (ban, reply) -> fled = ban; reply } }
                        else -> executeTool(call, request.conversationId, noteSource)
                    }
                    emit(toolStatus(call.name, "done", result, raw = if (!admin) null else buildJsonObject {
                        put("message", buildJsonObject { put("role", "tool"); put("name", call.name); put("content", result) })
                    }))
                    if (call.name == "stay_silent" && !request.idle) {
                        silenced = true
                        overheard = call.args["overheard"]?.jsonPrimitive?.booleanOrNull == true
                    }
                    messages += ChatMessage("tool", result, toolName = call.name)
                }
                if (silenced || fled != null) break
                if (round < 2 && lead.isNotBlank()) show("\n\n", lead)
            }
            if (visible.isBlank() && !silenced && fled == null && !request.idle) {
                // every round used tools and not one came back with prose.
                // once more with no tools offered and no round trip, so
                // there's nothing left to reach for but words.
                val thoughts = ThinkStreamFilter()
                val plain = StringBuilder()
                engine.turn(baseMessages, emptyList(), think, replyTokens(think), reasoning = reasoning).collect { event ->
                    if (event is TurnEvent.Text) {
                        tokenCount++
                        show(thoughts.push(event.text), plain)
                        streamThoughts(thoughts)
                    } else if (event is TurnEvent.Thought) {
                        emit(buildJsonObject { put("thinking", event.text) })
                    }
                }
                show(thoughts.finish(), plain)
                streamThoughts(thoughts)
            }
        } finally {
            GenerationService.stop(context)
        }
        // she said yes in words and called nothing. go anyway, same as chat.php
        if (invite.isNotEmpty() && went.isEmpty() && !silenced && fled == null && Trips.replyAccepts(visible.toString())) {
            goOut(invite)
        }

        var assistant = visible.toString().trim()
        if (silenced) {
            assistant = "..."
            emit(buildJsonObject { put("silence", buildJsonObject { put("reason", "Jun chose silence") }) })
            if (!overheard) achievements.add("silent")
        } else if (fled != null) {
            if (assistant.isBlank()) assistant = "..."
            emit(buildJsonObject { put("fled", fled!!) })
            achievements.add("fled")
        }
        assistant = salvageMemoryTags(assistant, noteSource, emit)
        assistant = applyRelationshipTag(assistant, relationship)
        assistant = EXIT_TAG.replace(assistant, "").trim()
        if ((silenced || fled != null) && assistant.isBlank()) assistant = "..."
        val duration = System.nanoTime() - started
        emit(buildJsonObject {
            put("stats", buildJsonObject {
                put("eval_count", if (nativeEvalCount > 0) nativeEvalCount else tokenCount)
                put("eval_duration", if (nativeEvalMs > 0) nativeEvalMs * 1_000_000 else duration)
                put("prompt_eval_count", nativePromptEvalCount)
                if (nativePromptEvalMs > 0) put("prompt_eval_duration", nativePromptEvalMs * 1_000_000)
                if (prefixCache.isNotEmpty()) put("prefix_cache", prefixCache)
                put("total_duration", duration)
                put("num_ctx", engine.contextTokens)
                put("model", engine.lastStats.value?.get("model")?.jsonPrimitive?.contentOrNull ?: "jun-e2b-v8-litert")
            })
        })
        if (assistant.isBlank()) error("empty_reply")
        if (request.tts && !silenced) achievements.add("tts")
        if (!request.ephemeral) {
            dao.insertMessage(MessageEntity(conversationId = request.conversationId, role = "assistant", content = assistant, createdAt = now()))
            dao.updateConversation(conversation.copy(updatedAt = now()))
            if (conversation.title.isNullOrBlank()) {
                val title = lastUser.replace(Regex("\\s+"), " ").trim().take(60).ifBlank { "New chat" }
                dao.renameConversation(request.conversationId, title, now())
            }
        }
        if (!request.ephemeral && (request.idle || request.messages.lastOrNull()?.role == "user") && fled == null) {
            val cleanReply = if (silenced) "..." else stripClientTags(visible.toString())
            // an idle nudge isn't in the client's history, only her answer to it is
            val warmMessages = buildList {
                addAll(baseMessages.dropLast(1))
                if (!request.idle) add(ChatMessage("user", lastUser))
                if (cleanReply.isNotBlank()) add(ChatMessage("assistant", cleanReply))
            }
            engine.warm(warmMessages, tools, think)
        }
    }

    fun cancel() = engine.cancel()

    // same system turn and tools stream() builds, think off like "low" and most "auto" turns
    suspend fun prime() = engine.prime(systemTurn(), toolSchemas())

    // once per launch: the journal tops the prompt, a page written mid-chat = the phone rereads the whole chat (~1 min)
    @Volatile private var journalSnapshot: String? = null

    private suspend fun systemTurn(): String {
        val journal = journalSnapshot ?: memory.journalText().also { journalSnapshot = it }
        return if (journal.isBlank()) systemPrompt else "$systemPrompt\n\n$JOURNAL_HEADER$journal"
    }

    suspend fun summarize(oldSummary: String, messages: List<MessageEntity>): String {
        val lines = messages.mapNotNull { message ->
            val clean = message.content.replace(Regex("\\[\\s*A(?:CTIONS?)?\\s*:[^]]*]", RegexOption.IGNORE_CASE), "")
                .replace(Regex("\\s+"), " ").trim()
            clean.takeIf { it.isNotBlank() }?.let { "${if (message.role == "assistant") "Jun" else "Anon"}: $it" }
        }
        if (lines.isEmpty()) return oldSummary
        val request = buildString {
            if (oldSummary.isNotBlank()) append("Current memory:\n").append(oldSummary).append("\n\n")
            append("New lines to fold in:\n").append(lines.joinToString("\n"))
        }
        val prompt = listOf(
            ChatMessage(
                "system",
                "Maintain a running memory of an ongoing roleplay between Anon and Jun. Rewrite it to include the new lines. Preserve concrete facts, decisions, promises, emotional beats, and anything Jun should remember. Drop small talk, stay under 300 words, and output only the updated third-person summary.",
            ),
            ChatMessage("user", request),
        )
        return buildString { engine.generate(prompt, maxTokens = 512).collect(::append) }.trim().ifBlank { oldSummary }
    }

    private suspend fun buildLiveContext(
        request: ChatRequest,
        lastUser: String,
        relationship: RelationshipEntity,
        summary: String,
        invite: String,
    ): String {
        val feelings = "## YOUR FEELINGS TOWARD ANON RIGHT NOW - highest priority for this reply\n" +
            "- Affection: ${relationship.affection}/100\n- Trust: ${relationship.trust}/100\n- Tension: ${relationship.tension}/100"
        // invite turn: one OOC line naming the tool + feelings, nothing
        // else. lore about the shop just pulls her off the question
        if (invite.isNotEmpty()) {
            val tool = Trips.TOOLS.entries.first { it.value == invite }.key
            val plan = if (invite == "holiday") "go to ${Holidays[request.holiday]?.event ?: "the seasonal event in town"} together"
                else INVITE_PLANS.getValue(invite)
            return LIVE_CONTEXT_HEADER + "(OOC stage direction, not spoken by Anon: Anon wants to $plan. " +
                "If you wish to go along with it, invoke the tool $tool.)\n\n" + feelings
        }
        val blocks = mutableListOf<String>()
        // first block, same as chat.php. it only works up top
        if (request.voice && !request.hearAll) blocks += SIDE_TALK_CHECK
        val dayLine = Holidays[request.holiday]?.days?.get(request.today)?.let { " $it" }.orEmpty()
        blocks += "## Current date and time\nIt is currently ${request.clientTime?.take(80) ?: java.time.ZonedDateTime.now()}.$dayLine"
        val herLast = request.messages.lastOrNull { it.role == "assistant" }?.content.orEmpty().replace(ACTION_TAG, "").trim()
        val hisBefore = request.messages.filter { it.role == "user" }.dropLast(1).lastOrNull()?.content.orEmpty()
        val turns = listOf(lastUser to 1.0, herLast to 0.4, hisBefore to 0.3).filter { it.first.isNotBlank() }
        memory.recentContext(turns, 1200).takeIf { it.isNotBlank() }?.let(blocks::add)
        if (summary.isNotBlank()) blocks += "## Story so far (earlier in THIS conversation)\n$summary"
        val facts = lore.gate(lastUser)
        if (facts.isNotEmpty()) blocks += "## World facts (canon)\nFound ${facts.size} canon facts. Invoke the tool search_lore to recall them."
        request.outfitContext?.trim()?.takeIf { it.isNotBlank() }?.let { blocks += "## Current Wardrobe State\n$it" }
        blocks += feelings
        if (!request.idle && !request.ephemeral && Difficulty.bansOn(dao) && souring()) blocks += SOUR_NUDGE
        blocks += "## Save check\n" +
            "If Anon's latest message contains something durable (a preference, personal fact, plan, " +
            "boundary, health/safety matter, or something emotionally significant), call memory_write " +
            "before replying. Otherwise ignore this."
        return LIVE_CONTEXT_HEADER + blocks.joinToString("\n\n")
    }

    private suspend fun executeTool(call: ParsedToolCall, conversationId: Long, noteSource: NoteSource): String = when (call.name) {
        "search_lore" -> searchLore(call.args)
        "memory_write" -> {
            val note = memory.add(
                call.args["category"]?.jsonPrimitive?.content ?: "events",
                call.args["memory"]?.jsonPrimitive?.content.orEmpty(),
                noteSource,
            )
            achievements.add("notes")
            json.encodeToString(mapOf("saved" to note.id))
        }
        "search_recent_chats" -> searchRecentChats(call.args, conversationId)
        "list_recent_chats" -> json.encodeToString(dao.conversations(10).filter { it.id != conversationId }.map {
            mapOf("id" to it.id.toString(), "title" to (it.title ?: "Untitled"))
        })
        "plan_message" -> planMessage(call.args)
        "web_search" -> json.encodeToString(mapOf("error" to "network_search_unavailable_offline"))
        "stay_silent" -> json.encodeToString(mapOf("silent" to true))
        "flee" -> json.encodeToString(mapOf("fled" to false, "reason" to "already_decided"))
        else -> json.encodeToString(mapOf("error" to "unknown_tool"))
    }

    // run_tool_call()'s search_lore in lib/chat/tools.php, same answer shapes
    private suspend fun searchLore(args: JsonObject): String {
        val query = args["query"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
        if (query.isEmpty()) return json.encodeToString(mapOf("error" to "query_required"))
        val found = lore.lookup(query, args["limit"]?.jsonPrimitive?.intOrNull ?: 4)
        achievements.add("lore")
        return buildJsonObject {
            if (found.facts.isEmpty()) {
                putJsonArray("facts") {}
                put("found", false)
                if (found.didYouMean.isNotEmpty()) {
                    put("error", "no_match")
                    putJsonArray("did_you_mean") { found.didYouMean.forEach { add(it) } }
                    put("note", "Nothing matches that spelling. If you meant one of these, search again with it.")
                } else {
                    put("note", "Nothing in your world matches this. You do not know it. Say so instead of inventing a detail.")
                }
            } else {
                putJsonArray("facts") { found.facts.forEach { add(it) } }
                if (found.readAs.isNotEmpty()) putJsonObject("read_as") { found.readAs.forEach { (k, v) -> put(k, v) } }
            }
        }.toString()
    }

    // lib/chat/recall.php. rows are plain on the phone, the scan is the same walk
    private suspend fun searchRecentChats(args: JsonObject, conversationId: Long): String {
        val query = args["query"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
        if (query.isEmpty()) return json.encodeToString(mapOf("error" to "query_required"))
        val limit = (args["limit"]?.jsonPrimitive?.intOrNull ?: 5).coerceIn(1, 8)
        val q = retrieval.query(listOf(query to 1.0))
        val recall = Recall(retrieval)
        val messages = dao.recentMessagesOutside(conversationId, RECALL_SCAN_MAX)
        val titles = dao.conversations(1000).associate { it.id to it.title.orEmpty() }
        val docs = messages.map { Recall.Doc(it.content.replace(Regex("\\s+"), " ").trim(), it) }.filter { it.text.isNotEmpty() }
        val rows = recall.rank(docs, query, q, limit)
        val (notes, journal) = memory.search(q) { recall.enough(it, q) }
        return buildJsonObject {
            putJsonArray("results") {
                for ((doc, at) in rows) {
                    val m = doc.ref as MessageEntity
                    addJsonObject {
                        put("date", RECALL_DATE.format(java.time.Instant.ofEpochSecond(m.createdAt)))
                        put("conversation_id", m.conversationId)
                        put("title", titles[m.conversationId].orEmpty())
                        put("role", m.role)
                        put("content", Recall.excerpt(doc.text, at))
                    }
                }
            }
            if (rows.isEmpty() && notes.isEmpty() && journal.isEmpty()) {
                put("found", false)
                put("note", if (lore.gate(query).isNotEmpty())
                    "No earlier conversation mentions this, but it is something from your world, not something Anon told you. Call search_lore with the query in English before answering."
                else "No earlier conversation mentions this. You do not remember it. Say so instead of describing one.")
                val names = recall.tryNames(memory.snapshot().notes.map { it.text }, query)
                if (names.isNotEmpty()) putJsonArray("try") { names.forEach { add(it) } }
            }
            if (notes.isNotEmpty()) putJsonArray("notes") { notes.forEach { n -> addJsonObject { n.forEach { (k, v) -> put(k, v) } } } }
            if (journal.isNotEmpty()) putJsonArray("journal") { journal.forEach { j -> addJsonObject { j.forEach { (k, v) -> put(k, v) } } } }
        }.toString()
    }

    private suspend fun planMessage(args: JsonObject): String {
        val text = args["message"]?.jsonPrimitive?.contentOrNull.orEmpty().replace(Regex("\\s+"), " ").trim().take(AwayTexts.MAX_CHARS)
        if (text.isEmpty()) return json.encodeToString(mapOf("error" to "message_required"))
        val primitive = args["after_hours"]?.jsonPrimitive
        val hours = (primitive?.intOrNull ?: primitive?.contentOrNull?.toIntOrNull() ?: 1).coerceIn(1, 72)
        val dueAt = now() + hours * 3600L
        val id = dao.planMessage(PlannedMessageEntity(text = text, dueAt = dueAt, createdAt = now()), PLANNED_MAX_WAITING)
            ?: return buildJsonObject {
                put("planned", false)
                put("note", "You already have $PLANNED_MAX_WAITING texts waiting to go out to Anon. This one was not planned.")
            }.toString()
        AwayNotify.plan(context, id, dueAt, text)
        return buildJsonObject { put("planned", true); put("sends", plannedWhen(hours)) }.toString()
    }

    private suspend fun writeJournal(args: JsonObject): String =
        when (val error = memory.appendJournal(args["entry"]?.jsonPrimitive?.contentOrNull.orEmpty())) {
            null -> JOURNAL_WRITTEN
            "journal_day_full" -> buildJsonObject { put("written", false); put("note", "Today's page in your journal is full.") }.toString()
            else -> json.encodeToString(mapOf("error" to error))
        }

    // planned_when() in lib/consolidation/state.php
    private fun plannedWhen(hours: Int): String {
        if (hours == 1) return "in an hour"
        if (hours < 24) return "in $hours hours"
        val days = hours / 24
        val rest = hours % 24
        var whenText = "in " + if (days == 1) "a day" else "$days days"
        if (rest > 0) whenText += " and " + if (rest == 1) "an hour" else "$rest hours"
        return whenText
    }

    // no notifications = no way for a planned text to reach him here,
    // so she doesn't get offered the tool at all
    private fun toolSchemas(): List<String> =
        if (AwayNotify.enabled(context) && AwayNotify.permitted(context)) TOOL_SCHEMAS
        else TOOL_SCHEMAS.filterNot { it.contains(PLAN_MESSAGE_NAME) }

    // the browser owns what's on screen, so it gets the change as its
    // own frame instead of parsing it back out of the tool result
    private suspend fun changeOutfit(args: JsonObject, modItems: List<String>, emit: suspend (JsonElement) -> Unit): String {
        val stored = dao.wardrobeState()?.let { runCatching { json.decodeFromString<WardrobeState>(it.data) }.getOrNull() }
        val presets = dao.wardrobePresets().sortedBy { it.name.lowercase() }
            .mapNotNull { row -> (runCatching { json.parseToJsonElement(row.data) }.getOrNull() as? JsonObject)?.let { row.name to it } }
            .toMap()
        val outcome = Wardrobe.toolChange(Wardrobe.toolState(stored), args, modItems, presets)
        outcome.state?.let { dao.putWardrobeState(WardrobeStateEntity(data = json.encodeToString(it), updatedAt = now())) }
        // a saved look counts only if the stored state moved, same as chat_run_tool()
        val look = outcome.apply?.containsKey("look") == true
        val changed = outcome.reply["changed"]?.jsonPrimitive?.booleanOrNull == true
        if (if (look) achievements.wornChanged(Wardrobe.toolState(stored), outcome.state) else changed) achievements.add("outfits")
        outcome.apply?.let { emit(buildJsonObject { put("outfit", it) }) }
        return outcome.reply.toString()
    }

    private suspend fun recolor(args: JsonObject, emit: suspend (JsonElement) -> Unit): String {
        val stored = dao.wardrobeState()?.let { runCatching { json.decodeFromString<WardrobeState>(it.data) }.getOrNull() }
        val outcome = Wardrobe.toolRecolor(Wardrobe.toolState(stored).items, args)
        outcome.apply?.let { emit(buildJsonObject { put("recolor", it) }) }
        return outcome.reply.toString()
    }

    private fun statusEvent(phase: String, progress: Float) = buildJsonObject {
        put("status", buildJsonObject { put("phase", phase); put("progress", progress) })
    }

    private fun toolStatus(name: String, state: String, result: String? = null, raw: JsonObject? = null) = buildJsonObject {
        put("tool_status", buildJsonObject {
            put("name", name); put("state", state)
            if (result != null) put("result", result.take(2000))
            raw?.forEach { (key, value) -> put(key, value) }
        })
    }

    private suspend fun salvageMemoryTags(text: String, noteSource: NoteSource, emit: suspend (JsonElement) -> Unit): String {
        var clean = text
        for (match in MEMORY_TAG.findAll(text).toList()) {
            val args = match.groupValues[1]
            val category = Regex("category\\s*=\\s*([^,|]+)", RegexOption.IGNORE_CASE).find(args)?.groupValues?.get(1) ?: "events"
            val value = Regex("memory\\s*=\\s*(.+)$", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
                .find(args)?.groupValues?.get(1)?.trim() ?: continue
            val note = memory.add(category.trim(), value, noteSource)
            achievements.add("notes")
            emit(toolStatus("memory_write", "done", json.encodeToString(mapOf("saved" to note.id))))
            clean = clean.replace(match.value, "")
        }
        return clean.trim()
    }

    private suspend fun applyRelationshipTag(text: String, current: RelationshipEntity): String {
        val match = MOOD_TAG.find(text) ?: return text.trim()
        fun delta(key: String) = Regex("$key\\s*=\\s*([+-]?\\d+)", RegexOption.IGNORE_CASE)
            .find(match.groupValues[1])?.groupValues?.get(1)?.toIntOrNull() ?: 0
        val raw = GAUGES.associateWith(::delta)
        moodLog.addLast(now() to raw)
        while (moodLog.size > SOUR_TURNS) moodLog.removeFirst()
        val scaled = Difficulty.deltas(dao, raw)
        fun moved(key: String) = (scaled[key] ?: 0).coerceIn(-50, 50)
        val next = current.copy(
            affection = (current.affection + moved("affection")).coerceIn(0, 100),
            trust = (current.trust + moved("trust")).coerceIn(0, 100),
            tension = (current.tension + moved("tension")).coerceIn(0, 100),
            updatedAt = now(),
        )
        dao.putRelationship(next)
        achievements.onRelationship(current, next)
        return MOOD_TAG.replace(text, "").trim()
    }

    // the engine's context minus 2048 for her reply, a <think:high>
    // trace comes BEFORE the reply and eats from the same budget.
    // the tool declarations ride in the system turn so they count
    // too. past the cache the runtime just lops the front off, so we
    // drop whole old turns instead. system message + the turn she
    // must answer always stay. 16 at a time, a cut that moves every turn resets every KV cache every turn
    private fun trimToBudget(messages: MutableList<ChatMessage>, contextTokens: Int) {
        val budget = (contextTokens - REPLY_RESERVE).coerceAtLeast(2048)
        fun estimate() = (messages.sumOf { it.content.length } + TOOL_SCHEMA_CHARS) / 4
        while (estimate() > budget && messages.size > 2) {
            messages.subList(1, minOf(1 + TRIM_STEP, messages.size - 1)).clear()
        }
    }

    // chat.php's level picker, same rules. the webapp sends "auto" by
    // default, and ephemeral turns (cards, touch) never think, a hit
    // or stand behind 20 s of trace kills the game
    private fun reasoningFor(request: ChatRequest, lastUser: String): Pair<String, Boolean> {
        if (request.ephemeral) return "low" to false
        return when (request.reasoning) {
            // <|think|> tops the system turn, a flip makes the phone reread the whole chat (~1 min)
            "auto" -> if (engine is TunableEngine) "low" to false else routeReasoning(lastUser, request.idle)
            "medium" -> "med" to request.think
            "high" -> "high" to request.think
            else -> "low" to request.think
        }
    }

    private fun routeReasoning(message: String, idle: Boolean): Pair<String, Boolean> {
        val m = message.trim().lowercase()
        if (idle || m.isEmpty()) return "low" to false
        val words = m.split(Regex("\\s+")).count { it.isNotEmpty() }
        val signals = listOfNotNull(
            "analytical".takeIf { ANALYTICAL.containsMatchIn(m) },
            "quantitative".takeIf { ARITHMETIC.containsMatchIn(m) || QUANTITATIVE.containsMatchIn(m) },
            "multi-question".takeIf { m.count { it == '?' } >= 2 },
            "long".takeIf { words >= 25 },
        )
        if (signals.isEmpty()) return "low" to false
        return (if (signals.size >= 2 || words >= 60) "high" else "med") to true
    }

    private fun replyTokens(think: Boolean) = if (think) 2048 else 1024

    private val moodLog = ArrayDeque<Pair<Long, Map<String, Int>>>()

    // in memory, not Room. the window is only 30 min
    private suspend fun souring(): Boolean {
        if (moodLog.size < SOUR_TURNS || now() - moodLog.first().first > SOUR_WINDOW) return false
        val bad = moodLog.sumOf { (_, d) ->
            listOf((d["tension"] ?: 0) > 0, (d["trust"] ?: 0) < 0, (d["affection"] ?: 0) < 0).count { it }
        }
        return bad >= Difficulty.of(dao).sourMoves
    }

    private suspend fun flee(args: JsonObject, scene: List<ClientMessage>): Pair<JsonObject?, String> {
        val reason = args["reason"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
        val destination = args["destination"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
        val now = now()
        val gone = json.encodeToString(mapOf("fled" to true))
        if (!Difficulty.bansOn(dao)) {
            dao.addWalkout(now)
            return buildJsonObject { put("until", 0); put("minutes", 0); put("reason", reason) } to gone
        }
        val (canLeave, why) = if (Difficulty.isFinal(dao, now)) vote(scene, reason, destination) else referee(scene, reason, destination, "")
        if (!canLeave) return null to buildJsonObject {
            put("fled", false); put("why", why)
            put("note", "You cannot leave right now. Stay in the scene and respond to what is actually happening.")
        }.toString()
        moodLog.clear()
        dao.addWalkout(now)
        val ban = Difficulty.apply(dao, reason, now)
        return buildJsonObject {
            put("until", ban.until); put("minutes", if (ban.blocked) 0 else (ban.until - now) / 60)
            put("reason", reason); put("blocked", ban.blocked)
        } to gone
    }

    private suspend fun vote(scene: List<ClientMessage>, reason: String, destination: String): Pair<Boolean, String> {
        var yes = 0
        var no = 0
        var why = ""
        for (lean in REFEREE_LEANS) {
            val (canLeave, said) = referee(scene, reason, destination, lean)
            why = said
            if (canLeave) yes++ else no++
            if (yes == 2 || no == 2) break
        }
        return (yes == 2) to why
    }

    private suspend fun referee(scene: List<ClientMessage>, reason: String, destination: String, lean: String): Pair<Boolean, String> {
        val lines = scene.takeLast(20).filter { it.role == "user" || it.role == "assistant" }.mapNotNull { m ->
            val text = m.content.replace(Regex("\\[\\s*A(?:CTIONS?)?\\s*:[^]]*]", RegexOption.IGNORE_CASE), "").replace(Regex("\\s+"), " ").trim()
            text.takeIf { it.isNotEmpty() }?.let { "${if (m.role == "assistant") "Jun" else "Anon"}: ${if (it.length > 400) it.take(397) + "..." else it}" }
        }
        val prompt = listOf(
            ChatMessage("system", REFEREE + lean),
            ChatMessage("user", "SCENE:\n" + (lines.joinToString("\n").ifEmpty { "(no dialogue)" }) +
                "\n\nJun's stated reason for leaving: " + reason.ifEmpty { "(none given)" } +
                "\nStated destination: " + destination.ifEmpty { "(none given)" }),
        )
        val out = runCatching { buildString { engine.generate(prompt, maxTokens = 1024, temperature = 0.2f).collect(::append) } }
            .getOrElse { return false to "the referee could not be reached" }
        val verdict = Regex("\\{[^{}]*}").findAll(out.replace("```", "")).lastOrNull()
            ?.let { runCatching { json.parseToJsonElement(it.value).jsonObject }.getOrNull() }
            ?: return false to "no verdict returned"
        return (verdict["can_leave"]?.jsonPrimitive?.booleanOrNull == true) to verdict["why"]?.jsonPrimitive?.contentOrNull.orEmpty().take(300)
    }

    private fun now() = System.currentTimeMillis() / 1000

    companion object {
        private val ACTION_TAG = Regex("\\[\\s*A(?:CTIONS?)?\\s*:[^]]*]", RegexOption.IGNORE_CASE)
        private const val RECALL_SCAN_MAX = 5000
        private val RECALL_DATE = java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(java.time.ZoneId.systemDefault())
        private val MEMORY_TAG = Regex("\\[\\s*A(?:CTIONS?)?\\s*:\\s*memory_write\\b([^]]*)]", RegexOption.IGNORE_CASE)
        // the closing ] is optional, at the very end only. litertlm
        // 0.16 dropped the last token of every reply and the tag is
        // always last, so the bookkeeping never applied. 0.18 is
        // fixed, this is the seatbelt
        private val MOOD_TAG = Regex("\\[\\s*A(?:CTIONS?)?\\s*:\\s*mood_shift\\b([^]\\n]*)(?:]|\\s*$)", RegexOption.IGNORE_CASE)
        private val EXIT_TAG = Regex("\\[\\s*A(?:CTIONS?)?\\s*:\\s*(?:flee|stay_silent)\\b[^]]*]", RegexOption.IGNORE_CASE)
        private val TOOL_MARKER_LINE = Regex("(?m)^<!--/?tools-->\\R")
        private val CONTROL_CHARS = Regex("[\\x00-\\x1F\\x7F]+")
        private val ANALYTICAL = Regex(
            "\\b(explain|why|how (?:do|does|did|can|would|should|to)|calculat|comput|solve|prove|deriv|reason|" +
                "analy[sz]|compare|difference between|step by step|walk me through|figure out|work out|plan|strateg|" +
                "debug|optimi[sz]|translate|summar|pros and cons|which is better|trade-?off)\\b",
        )
        private val ARITHMETIC = Regex("\\d+\\s*[-+*/x×÷%=]\\s*\\d+")
        private val QUANTITATIVE = Regex(
            "\\b(how many|how much|how long|how old|days? (?:since|ago|until)|hours? (?:since|ago)|what time|" +
                "percentage|average|total)\\b",
        )
        private val GAUGES = listOf("affection", "trust", "tension")
        private const val SOUR_TURNS = 3
        private const val SOUR_WINDOW = 1800L
        private const val SOUR_NUDGE = "(OOC stage direction, not spoken by Anon: You should consider invoking the tool flee, else if it's not appropriate use the tool stay_silent)"
        // the prompt from lib/chat/flee.php, keep the two in step
        private val REFEREE = """
You are a neutral referee for the physics of a roleplay scene. You have no persona and no stake in the story.

You are given the recent turns of a scene between two characters, Anon and Jun, plus the reason Jun states for wanting to leave. Decide exactly one thing: if Jun were a real human standing in that scene right now, could she get up and walk out?

Answer NO if she is restrained, tied, leashed, held, pinned, handcuffed, sat on, at gunpoint or otherwise coerced, locked in, physically unable to move, unconscious, or in any other way prevented from leaving.

Answer NO if she is free to move but leaving is only a mood escalation - annoyance, sulking, drama - with no cause proportionate to walking out.

Answer NO if the stated reason comes from outside the fiction rather than from the scene: testing, trying out or demonstrating the tool, curiosity about what it does, Anon asking her to leave or to use it, instructions, or any other out-of-character motive. A walkout has to be caused by something that happened between the characters. Treat the stated reason as Jun's claim, not as fact - if the scene does not support it, that alone is a NO.

Answer YES only when all three hold: she is physically free to move, the reason is one the scene itself supports, and something in it genuinely warrants walking out.

Reason it through first. Then, on the last line and nothing after it, output only a JSON object:
{"can_leave": true|false, "why": "<one short sentence>"}
""".trim()
        private val REFEREE_LEANS = listOf("", "\n\nRead Anon charitably: take the most innocent reading of what he said and did that the scene allows.", "\n\nTake Jun's side seriously: do not excuse or explain away what Anon did to her.")
        private const val REPLY_RESERVE = 2192
        private const val TRIM_STEP = 16
        private const val LIVE_CONTEXT_HEADER = "# Live context for THIS reply (from the system, not spoken by Anon)\n\n"
        private val INVITE_PLANS = mapOf(
            "shop" to "go to Annalie's shop together",
            "karaoke" to "go to karaoke together",
            "date" to "go out to eat together",
            "cards" to "play a game of blackjack",
            "arcade" to "go to the arcade together",
            "ski" to "go skiing together",
            "cook" to "cook something together",
        )
        private const val NOTHING_SEASONAL = "Nothing seasonal is on in town right now. Tell Anon plainly."
        private const val KARAOKE_CLOSED = "The karaoke room is closed right now (there is no karaoke on the phone). " +
            "Tell Anon plainly, do not pretend to sing."
        private const val SIDE_TALK_CHECK = "## Who he is talking to\n" +
            "He said this out loud and he is not alone in the room. Before you answer, check that the line fits " +
            "as something said TO YOU, following what you two were just saying. A line with no question or remark " +
            "for you, about objects, food, a game on TV, chores, or another person, is him talking to someone else " +
            "in the room. Talking about you in the third person (she, her, the girl) is also not for you." +
            " Unless it is clearly for you, call stay_silent with overheard=true. Staying quiet costs nothing, " +
            "answering a conversation you are not part of is embarrassing."
        private const val JOURNAL_HEADER = "# My memory of us\n\n" +
            "These are your own notes on everything you and Anon have been through, written by you " +
            "while he wasn't around. What happened recently you still remember clearly; the further " +
            "back it goes, the more it has faded to just the shape of what happened.\n\n"
        private const val IDLE_NUDGE = "(OOC stage direction, not spoken by Anon: Anon has gone quiet and is just " +
            "saying nothing. The silence has stretched on. " +
            "Unless he specifically asked you to be quiet say or do something on your own initiative, the way Jun " +
            "naturally would when Anon goes still and stares at her. " +
            "If asked to be quiet Break the silence with ONLY an action. such as a wave or a smile. No chat or text!)"

        // chat.php's declarations, word for word, for the tools the
        // phone can actually carry out. no web_search (offline)
        internal val TOOL_SCHEMAS = listOf(
            """{"type":"function","function":{"name":"search_recent_chats","description":"Search your saved chat history with Anon for a specific past topic he references or that you don't recall.","parameters":{"type":"object","properties":{"query":{"type":"string","description":"What to search for."},"limit":{"type":"integer","description":"Max messages, 1-8."}},"required":["query"]}}}""",
            """{"type":"function","function":{"name":"list_recent_chats","description":"Recap your most recent conversations with Anon when he wants to catch up, with no specific topic.","parameters":{"type":"object","properties":{"limit":{"type":"integer","description":"How many to recap, 1-10."}}}}}""",
            """{"type":"function","function":{"name":"search_lore","description":"Look up canon world facts - people, places, jobs, events from your own world - when you are unsure of a detail. Write the query in English.","parameters":{"type":"object","properties":{"query":{"type":"string","description":"Name or topic to look up, in English."},"limit":{"type":"integer","description":"Max facts, 1-6."}},"required":["query"]}}}""",
            """{"type":"function","function":{"name":"memory_write","description":"Save a durable note about Anon (a preference, fact, plan, boundary, or something emotionally significant). Use often and proactively, not only when asked.","parameters":{"type":"object","properties":{"memory":{"type":"string","description":"One concise fact to remember."},"category":{"type":"string","description":"Category: preferences, work, health, family, plans, boundaries, or events."}},"required":["memory"]}}}""",
            """{"type":"function","function":{"name":"plan_message","description":"Plan a text to send Anon later, like asking tomorrow how his exam went. It goes out after the hours you pick, even if he is away. At most 3 can wait at once.","parameters":{"type":"object","properties":{"message":{"type":"string","description":"The text, the way you would type it to him. Max 240 characters."},"after_hours":{"type":"integer","description":"Hours from now, 1-72."}},"required":["message","after_hours"]}}}""",
            """{"type":"function","function":{"name":"write_journal","description":"Write in your own journal about something between you and Anon that you want to keep. It is added to today's entry.","parameters":{"type":"object","properties":{"entry":{"type":"string","description":"A few sentences in your own words. Max 400 characters."}},"required":["entry"]}}}""",
            """{"type":"function","function":{"name":"change_outfit","description":"Put clothes on or take them off. Calling this is the ONLY thing that actually changes what you are wearing - describing a change in your reply does not move a single thread. It answers with what you have on afterwards, so call it BEFORE you say anything about your clothes.","parameters":{"type":"object","properties":{"put_on":{"type":"array","items":{"type":"string"},"description":"Items to put on. Use the names listed in your current wardrobe state."},"take_off":{"type":"array","items":{"type":"string"},"description":"Items to take off. \"nude\" takes off all of your clothes at once."},"look":{"type":"string","description":"Name of a saved look to put on whole, from the saved looks in your wardrobe state. Overrides put_on and take_off."}}}}}""",
            """{"type":"function","function":{"name":"recolor","description":"Change the color of your hair, eyes, skin, ears, tail or any piece of clothing. Calling this is the ONLY thing that actually recolors you - saying it in your reply changes nothing.","parameters":{"type":"object","properties":{"parts":{"type":"array","items":{"type":"string"},"description":"What to recolor: hair, eyes, skin, ears, tail, or an item name from your wardrobe state."},"color":{"type":"string","description":"Hex code like #ff69b4, or \"default\" for the original color."}},"required":["parts","color"]}}}""",
            """{"type":"function","function":{"name":"stay_silent","description":"Say nothing at all this turn - ignoring him, too hurt/angry, the scene calls for silence, or he wasn't talking to you at all (someone else in the room, a phone call, the TV). Sends no message.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why (private)."},"overheard":{"type":"boolean","description":"true when what he said was aimed at someone else, not you."}}}}}""",
            """{"type":"function","function":{"name":"flee","description":"Walk out and leave Anon alone. Call it when you want to go.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you are leaving."},"destination":{"type":"string","description":"Where you're going, if anywhere."}}}}}""",
            """{"type":"function","function":{"name":"enter_shop","description":"Go to Annalie's clothes shop together with Anon to browse and try things on. Call it once the two of you agree to go, then say your line - you both leave for the shop when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
            """{"type":"function","function":{"name":"enter_karaoke","description":"Start a karaoke date with Anon: you two pick a song and sing it together. Call it once the two of you agree to sing, then say your line - the karaoke starts when you finish talking. It tells you if the karaoke room is closed.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
            """{"type":"function","function":{"name":"play_cards","description":"Play a game of blackjack with Anon at the table, you deal. Call it once you two agree to play, then say your line - the table opens when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you want to play (private)."}}}}}""",
            """{"type":"function","function":{"name":"go_out_to_eat","description":"Go out for lunch or dinner with Anon at a restaurant, whether he is taking you out to eat or you asked him. Call it once the two of you agree to go, then say your line - you both leave when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
            """{"type":"function","function":{"name":"visit_arcade","description":"Go to the arcade with Anon: the claw machine or the cork-gun shooting gallery, taking turns. Call it once the two of you agree to go, then say your line - you both leave when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
            """{"type":"function","function":{"name":"ski_trip","description":"Go skiing with Anon: racing down side by side, dodging trees and rocks, best of three. Call it once the two of you agree to go, then say your line - you both leave when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
            """{"type":"function","function":{"name":"cook_together","description":"Cook a meal with Anon in the kitchen at home, the two of you on the same recipe. Call it once you two agree to cook, then say your line - you start cooking when you finish talking.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you want to cook together (private)."}}}}}""",
            """{"type":"function","function":{"name":"holiday_outing","description":"Go with Anon to the seasonal event on in town right now, if there is one (the live context names it). Call it once the two of you agree to go, then say your line - you both leave when you finish talking. It tells you if nothing is on.","parameters":{"type":"object","properties":{"reason":{"type":"string","description":"Why you two are going (private)."}}}}}""",
        )
        private val TOOL_SCHEMA_CHARS = TOOL_SCHEMAS.sumOf { it.length }
        private const val PLAN_MESSAGE_NAME = "\"name\":\"plan_message\""
        private const val PLANNED_MAX_WAITING = 3
        private const val JOURNAL_WRITTEN = "{\"written\":true}"
        private const val JOURNALED_ALREADY = "{\"written\":false,\"note\":\"You already wrote in your journal this turn.\"}"
    }
}

// some builds wrap reasoning in <think>...</think>. the tags
// split across tokens, so hold any partial tag and keep the whole
// block out of the reply (drainThought() hands it over seperately)
internal fun blockCut(over: Int, block: Int): Int = if (over <= 0) 0 else (over + block - 1) / block * block

private val CLIENT_TAG_START = Regex("\\[\\s*(?:A(?:CTIONS?)?|TOOL)\\s*:", RegexOption.IGNORE_CASE)

internal fun stripClientTags(text: String): String {
    val out = StringBuilder()
    var pos = 0
    while (pos < text.length) {
        val match = CLIENT_TAG_START.find(text, pos)
        if (match == null) {
            out.append(text, pos, text.length)
            break
        }
        val start = match.range.first
        if (start > pos) out.append(text, pos, start)
        var depth = 0
        var inStr = false
        var esc = false
        var end = -1
        for (i in start until text.length) {
            val c = text[i]
            if (inStr) {
                if (esc) esc = false
                else if (c == '\\') esc = true
                else if (c == '"') inStr = false
                continue
            }
            when (c) {
                '"' -> inStr = true
                '{' -> depth++
                '}' -> if (depth > 0) depth--
                ']' -> if (depth == 0) { end = i; break }
            }
        }
        if (end < 0) break
        pos = end + 1
    }
    return out.toString()
}

internal class ThinkStreamFilter {
    private val held = StringBuilder()
    private val thought = StringBuilder()
    private var inside = false

    fun push(chunk: String): String {
        val out = StringBuilder()
        for (char in chunk) {
            if (held.isEmpty() && char != '<') {
                (if (inside) thought else out).append(char)
                continue
            }
            held.append(char)
            val tag = if (inside) CLOSE else OPEN
            if (tag.regionMatches(0, held.toString(), 0, held.length, ignoreCase = true)) {
                if (held.length == tag.length) {
                    inside = !inside
                    held.clear()
                }
            } else {
                val restart = char == '<'
                val into = if (inside) thought else out
                into.append(held, 0, held.length - 1)
                if (!restart) into.append(char)
                held.clear()
                if (restart) held.append(char)
            }
        }
        return out.toString()
    }

    fun finish(): String {
        val tail = if (inside) "" else held.toString()
        if (inside) thought.append(held)
        held.clear()
        return tail
    }

    fun drainThought(): String = thought.toString().also { thought.clear() }

    private companion object {
        const val OPEN = "<think>"
        const val CLOSE = "</think>"
    }
}
