package com.efficiencyx.junos.server

import android.app.ActivityManager
import android.content.Context
import android.util.Log
import com.efficiencyx.junos.JunApplication
import com.efficiencyx.junos.achievements.Achievements
import com.efficiencyx.junos.away.AwayNotify
import com.efficiencyx.junos.data.BanEntity
import com.efficiencyx.junos.data.ConsolidationEntity
import com.efficiencyx.junos.data.ConversationEntity
import com.efficiencyx.junos.data.JunDatabase
import com.efficiencyx.junos.data.PreferenceEntity
import com.efficiencyx.junos.data.ReplyRatingEntity
import com.efficiencyx.junos.data.RelationshipEntity
import com.efficiencyx.junos.data.WardrobePresetEntity
import com.efficiencyx.junos.data.WardrobeStateEntity
import com.efficiencyx.junos.difficulty.DevAccess
import com.efficiencyx.junos.difficulty.Difficulty
import com.efficiencyx.junos.inference.ChatEngine
import com.efficiencyx.junos.inference.ChatRequest
import com.efficiencyx.junos.inference.Holidays
import com.efficiencyx.junos.inference.TunableEngine
import com.efficiencyx.junos.inference.Trip
import com.efficiencyx.junos.inference.Trips
import com.efficiencyx.junos.memory.MemoryStore
import com.efficiencyx.junos.memory.NoteSource
import com.efficiencyx.junos.setup.AssetRecovery
import com.efficiencyx.junos.voice.TtsRequest
import com.efficiencyx.junos.voice.VoiceEngine
import com.efficiencyx.junos.wardrobe.Wardrobe
import com.efficiencyx.junos.wardrobe.WardrobeState
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.server.application.Application
import io.ktor.server.application.call
import io.ktor.server.cio.CIO
import io.ktor.server.engine.embeddedServer
import io.ktor.server.request.httpMethod
import io.ktor.server.request.receiveChannel
import io.ktor.server.request.receiveText
import io.ktor.server.response.header
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondFile
import io.ktor.server.response.respondRedirect
import io.ktor.server.response.respondText
import io.ktor.server.response.respondTextWriter
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.server.routing.routing
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicBoolean

class LocalServer(
    private val context: Context,
    private val database: JunDatabase,
    private val memory: MemoryStore,
    private val chat: ChatEngine,
    private val voice: VoiceEngine,
    private val recovery: AssetRecovery,
    private val achievements: Achievements,
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val lifecycle = Mutex()
    private val benching = Mutex()
    private val session = randomToken()
    private var bootstrap: String? = randomToken()
    private var stopServer: (() -> Unit)? = null
    private var currentUrl: String? = null

    suspend fun start(): String = lifecycle.withLock {
        synchronized(this@LocalServer) { currentUrl }?.let { return@withLock it }
        val server = embeddedServer(CIO, host = LOOPBACK, port = 0) { module() }
        server.start(wait = false)
        val port = server.engine.resolvedConnectors().single().port
        stopServer = { server.stop(500, 2_000) }
        // bootstrap and currentUrl also get touched by the
        // /__bootstrap handler. that one runs on a ktor thread and
        // knows nothing about this Mutex. same monitor on both sides
        // or the token gets burned twice.
        synchronized(this@LocalServer) {
            val token = bootstrap ?: randomToken().also { bootstrap = it }
            "http://$LOOPBACK:$port/__bootstrap?token=$token".also { currentUrl = it }
        }
    }

    fun stop() {
        stopServer?.invoke()
        stopServer = null
        synchronized(this) { currentUrl = null }
    }

    private fun Application.module() {
        routing {
            get("/__bootstrap") {
                val supplied = call.request.queryParameters["token"]
                val accepted = synchronized(this@LocalServer) {
                    if (supplied == null || supplied != bootstrap) false
                    else {
                        bootstrap = null
                        currentUrl = currentUrl?.substringBefore("/__bootstrap")?.plus("/index.html")
                        true
                    }
                }
                if (!accepted) return@get call.error(HttpStatusCode.Forbidden, "forbidden")
                call.response.cookies.append(
                    name = SESSION_COOKIE,
                    value = session,
                    path = "/",
                    httpOnly = true,
                    extensions = mapOf("SameSite" to "Strict"),
                )
                call.respondRedirect("/index.html")
            }

            get("/api/auth.php") {
                if (!call.authorized()) return@get
                when (call.request.queryParameters["action"]) {
                    "me" -> {
                        val blocked = Difficulty.active(database.dao(), now())?.blocked == true
                        call.json(buildJsonObject {
                            put("user", buildJsonObject {
                                put("id", 1); put("email", "local@jun.os"); put("role", if (isAdmin()) "admin" else "user"); put("blocked", blocked)
                            })
                        })
                    }
                    else -> call.error(HttpStatusCode.BadRequest, "unknown_action")
                }
            }
            post("/api/auth.php") {
                if (!call.authorized()) return@post
                if (call.request.queryParameters["action"] == "promote") {
                    val body = call.jsonBody(4096) ?: return@post
                    if (!DevAccess.promote(context, (body["key"] as? JsonPrimitive)?.contentOrNull.orEmpty())) return@post call.error(HttpStatusCode.Forbidden, "invalid_dev_key")
                    return@post call.json(buildJsonObject { put("user", buildJsonObject { put("id", 1); put("email", "local@jun.os"); put("role", "admin") }) })
                }
                if (call.request.queryParameters["action"] != "factory_reset") return@post call.error(HttpStatusCode.NotFound, "local_profile_only")
                withContext(Dispatchers.IO) { database.clearAllTables() }
                memory.clear()
                Trips.current = null
                call.ok()
            }

            get("/api/achievements.php") {
                if (!call.authorized()) return@get
                call.json(achievements.list(isAdmin()))
            }
            post("/api/achievements.php") {
                if (!call.authorized()) return@post
                val body = call.jsonBody(4096) ?: return@post
                when (call.request.queryParameters["action"]) {
                    "seen" -> {
                        achievements.markSeen(body["items"] as? JsonArray ?: JsonArray(emptyList()))
                        call.ok()
                    }
                    "bump" -> {
                        val stat = (body["stat"] as? JsonPrimitive)?.contentOrNull
                        if (stat !in Achievements.CLIENT_STATS) return@post call.error(HttpStatusCode.BadRequest, "invalid_request")
                        achievements.add(stat!!)
                        call.ok()
                    }
                    "set" -> {
                        if (!isAdmin()) return@post call.error(HttpStatusCode.Forbidden, "forbidden")
                        val raw = body["value"]
                        val value = if (raw == null || raw is JsonNull) null
                            else (raw as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull ?: return@post call.error(HttpStatusCode.BadRequest, "invalid_request")
                        val id = (body["id"] as? JsonPrimitive)?.contentOrNull.orEmpty()
                        if (!achievements.set(id, value)) return@post call.error(HttpStatusCode.BadRequest, "invalid_request")
                        call.json(achievements.list(true))
                    }
                    else -> call.error(HttpStatusCode.BadRequest, "invalid_request")
                }
            }

            get("/api/ratings.php") { if (call.authorized() && (call.request.queryParameters["action"] == "get" || call.admin())) ratings() }
            post("/api/ratings.php") { if (call.authorized() && call.admin()) ratings() }

            get("/api/models.php") {
                if (!call.authorized()) return@get
                val app = context.applicationContext as JunApplication
                val engine = app.inferenceEngine
                val installed = app.modelStore.installed()
                // a LAN/Cloud/API session has one model, the one it was paired with
                val local = engine is TunableEngine
                val active = if (local) app.modelStore.activeId ?: MODEL_ID else MODEL_ID
                call.json(buildJsonObject {
                    put("models", buildJsonArray {
                        if (local) installed.forEach { add(JsonPrimitive(it.id)) } else add(JsonPrimitive(MODEL_ID))
                    })
                    if (local) put("labels", buildJsonObject { installed.forEach { put(it.id, it.displayName) } })
                    put("provider", "litertlm-android")
                    put("default_model", active)
                })
            }

            post("/api/models.php") {
                if (!call.authorized()) return@post
                val app = context.applicationContext as JunApplication
                val body = call.jsonBody(1024) ?: return@post
                val id = (body["id"] as? JsonPrimitive)?.contentOrNull
                    ?: return@post call.error(HttpStatusCode.BadRequest, "invalid_request")
                val spec = app.modelStore.spec(id)?.takeIf { app.modelStore.isInstalled(it) }
                    ?: return@post call.error(HttpStatusCode.NotFound, "not_installed")
                if (app.inferenceEngine !is TunableEngine) return@post call.error(HttpStatusCode.Conflict, "not_local")
                if (!benching.tryLock()) return@post call.error(HttpStatusCode.Conflict, "busy")
                try {
                    val engine = withContext(Dispatchers.Default) {
                        app.switchLocal(spec.id)!!.also { it.ensureLoaded(); chat.prime() }
                    }
                    call.json(buildJsonObject {
                        put("active", spec.id)
                        put("tuned", engine.tuned())
                    })
                } catch (error: Throwable) {
                    Log.w("LocalServer", "switch to ${spec.id} failed", error)
                    call.error(HttpStatusCode.InternalServerError, "load_failed")
                } finally {
                    benching.unlock()
                }
            }

            post("/api/bench.php") {
                if (!call.authorized()) return@post
                val engine = (context.applicationContext as JunApplication).inferenceEngine as? TunableEngine
                    ?: return@post call.error(HttpStatusCode.Conflict, "not_local")
                if (!benching.tryLock()) return@post call.error(HttpStatusCode.Conflict, "busy")
                try {
                    val result = withContext(Dispatchers.Default) {
                        val report = engine.tune { Log.i("LocalServer", "benchmarking $it") }
                        val started = System.nanoTime()
                        engine.ensureLoaded()
                        chat.prime()
                        buildJsonObject {
                            report.forEach { (k, v) -> put(k, v) }
                            put("reload_s", (System.nanoTime() - started) / 1e9)
                        }
                    }
                    call.json(result)
                } finally {
                    benching.unlock()
                }
            }

            post("/api/chat.php") {
                if (!call.authorized()) return@post
                val request = runCatching { json.decodeFromString<ChatRequest>(call.receiveLimitedText(CHAT_BODY_LIMIT)) }
                    .getOrElse { return@post call.error(HttpStatusCode.BadRequest, "invalid_request") }
                call.response.header(HttpHeaders.CacheControl, "no-cache, no-transform")
                call.response.header("X-Accel-Buffering", "no")
                call.respondTextWriter(ContentType.Text.EventStream) {
                    val finished = AtomicBoolean(false)
                    suspend fun event(value: String) {
                        write("data: "); write(value); write("\n\n"); flush()
                    }
                    try {
                        chat.stream(request) { event(it.toString()) }
                        event("[DONE]")
                        finished.set(true)
                    } catch (error: Throwable) {
                        Log.e(TAG, "chat stream failed", error)
                        val code = error.message?.take(120)?.replace(Regex("[^a-zA-Z0-9_. -]"), "_") ?: "generation_failed"
                        event(buildJsonObject { put("error", code) }.toString())
                        event("[DONE]")
                    } finally {
                        if (!finished.get()) chat.cancel()
                    }
                }
            }

            get("/api/conversations.php") { if (call.authorized()) conversations() }
            post("/api/conversations.php") { if (call.authorized()) conversations() }
            delete("/api/conversations.php") { if (call.authorized()) conversations() }

            get("/api/prefs.php") {
                if (!call.authorized()) return@get
                val stored = database.dao().preferences()?.data
                call.json(stored?.let { runCatching { json.parseToJsonElement(it) }.getOrNull() } ?: JsonObject(emptyMap()))
            }
            put("/api/prefs.php") {
                if (!call.authorized()) return@put
                val body = runCatching { json.parseToJsonElement(call.receiveLimitedText(16 * 1024)).jsonObject }
                    .getOrElse { return@put call.error(HttpStatusCode.BadRequest, "invalid_request") }
                if (body.values.any { it !is JsonPrimitive || !it.isString }) return@put call.error(HttpStatusCode.BadRequest, "invalid_request")
                database.dao().putPreferences(PreferenceEntity(data = body.toString()))
                call.ok()
            }

            get("/api/relationship.php") { if (call.authorized()) relationship() }
            put("/api/relationship.php") { if (call.authorized() && call.admin()) relationship() }

            get("/api/difficulty.php") { if (call.authorized()) difficulty() }
            post("/api/difficulty.php") { if (call.authorized()) difficulty() }

            get("/api/wardrobe.php") { if (call.authorized()) wardrobe() }
            post("/api/wardrobe.php") { if (call.authorized()) wardrobe() }
            delete("/api/wardrobe.php") { if (call.authorized()) wardrobe() }

            get("/api/outfit.php") {
                if (!call.authorized()) return@get
                val stored = database.dao().wardrobeState()?.let { runCatching { json.decodeFromString<WardrobeState>(it.data) }.getOrNull() }
                call.json(buildJsonObject {
                    put("initialized", stored != null)
                    put("state", json.encodeToJsonElement(stored ?: WardrobeState.default()))
                })
            }
            put("/api/outfit.php") {
                if (!call.authorized()) return@put
                val body = call.jsonBody(32 * 1024) ?: return@put
                val state = Wardrobe.canonicalState(body) ?: return@put call.error(HttpStatusCode.BadRequest, "invalid_wardrobe")
                val before = database.dao().wardrobeState()?.let { runCatching { json.decodeFromString<WardrobeState>(it.data) }.getOrNull() }
                database.dao().putWardrobeState(WardrobeStateEntity(data = json.encodeToString(state), updatedAt = now()))
                if (achievements.wornChanged(before, state)) achievements.add("outfits")
                call.json(buildJsonObject { put("state", json.encodeToJsonElement(state)) })
            }

            get("/api/memory.php") {
                if (!call.authorized()) return@get
                val titles = database.dao().conversations(Int.MAX_VALUE).associate { it.id to it.title }
                val snapshot = json.encodeToJsonElement(memory.snapshot()).jsonObject
                val notes = snapshot["notes"]!!.jsonArray.map { note ->
                    val source = (note.jsonObject["source"] as? JsonObject) ?: return@map note
                    val conv = source["conv"]?.jsonPrimitive?.longOrNull ?: return@map note
                    val chat = if (conv in titles) buildJsonObject { titles[conv]?.let { put("title", it) } } else JsonNull
                    JsonObject(note.jsonObject + ("source" to JsonObject(source + ("chat" to chat))))
                }
                call.json(JsonObject(snapshot + ("notes" to JsonArray(notes))))
            }
            post("/api/memory.php") {
                if (!call.authorized()) return@post
                val body = call.jsonBody(8 * 1024) ?: return@post
                val text = body["memory"]?.jsonPrimitive?.content.orEmpty()
                val category = body["category"]?.jsonPrimitive?.content ?: "events"
                val note = runCatching { memory.add(category, text, NoteSource("manual")) }
                    .getOrElse { return@post call.error(HttpStatusCode.BadRequest, "invalid_memory") }
                call.respondText(json.encodeToString(note), ContentType.Application.Json)
            }
            put("/api/memory.php") {
                if (!call.authorized() || !call.admin()) return@put
                val body = call.jsonBody(8 * 1024) ?: return@put
                val id = body["id"]?.jsonPrimitive?.content.orEmpty()
                val text = body["memory"]?.jsonPrimitive?.content.orEmpty()
                val edited = runCatching { memory.edit(id, text) }
                    .getOrElse { return@put call.error(HttpStatusCode.BadRequest, "invalid_memory") }
                if (!edited) return@put call.error(HttpStatusCode.NotFound, "memory_not_found")
                call.ok()
            }
            delete("/api/memory.php") {
                if (!call.authorized() || !call.admin()) return@delete
                val body = call.jsonBody(8 * 1024) ?: return@delete
                if (body["all"]?.jsonPrimitive?.content == "true") memory.clear()
                else {
                    val id = body["id"]?.jsonPrimitive?.content.orEmpty()
                    val deleted = runCatching { memory.delete(id) }.getOrDefault(false)
                    if (!deleted) return@delete call.error(HttpStatusCode.NotFound, "memory_not_found")
                }
                call.ok()
            }

            get("/api/consolidate.php") { if (call.authorized()) consolidate() }
            post("/api/consolidate.php") { if (call.authorized()) consolidate() }

            get("/api/stats.php") {
                if (!call.authorized()) return@get
                val info = ActivityManager.MemoryInfo().also {
                    (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(it)
                }
                call.json(buildJsonObject {
                    put("models", JsonArray(emptyList())); put("vram_bytes", 0); put("ram_model_bytes", 0)
                    put("host", buildJsonObject { put("total", info.totalMem); put("avail", info.availMem); put("used", info.totalMem - info.availMem) })
                })
            }

            get("/api/trip.php") {
                if (!call.authorized()) return@get
                val trip = Trips.current.takeIf { Difficulty.active(database.dao(), now())?.blocked != true }
                call.json(buildJsonObject {
                    put("where", trip?.where.orEmpty()); put("since", trip?.since ?: 0); put("conversation_id", trip?.conversationId ?: 0)
                    put("gated", true); put("can_force", isAdmin()); put("her_gift_hint", achievements.giftHint())
                })
            }
            post("/api/trip.php") {
                if (!call.authorized()) return@post
                val hasBody = (call.request.headers[HttpHeaders.ContentLength]?.toLongOrNull() ?: 0) > 0
                val body = if (hasBody) call.jsonBody(48 * 1024) ?: return@post else JsonObject(emptyMap())
                when (call.request.queryParameters["action"]) {
                    "go" -> {
                        val where = (body["where"] as? JsonPrimitive)?.contentOrNull
                        val seasonal = Holidays.all.values.map { it.outing }.filter { it.isNotEmpty() }
                        if (where !in setOf("shop", "karaoke", "date", "arcade", "ski", "cook") + seasonal) return@post call.error(HttpStatusCode.BadRequest, "invalid_request")
                        val tourTrip = where == "shop" && (body["tour"] as? JsonPrimitive)?.contentOrNull == "true" && !tourDone()
                        if ((!isAdmin() && !tourTrip) || Difficulty.active(database.dao(), now())?.blocked == true) return@post call.error(HttpStatusCode.Forbidden, "forbidden")
                        Trips.current = Trip(where!!, now(), (body["conversation_id"] as? JsonPrimitive)?.longOrNull ?: 0)
                        call.ok()
                    }
                    "home" -> {
                        val trip = Trips.current
                        Trips.current = null
                        // no date_recap(), a second generation while she says bye is too slow here
                        if (trip?.where == "date") {
                            runCatching { memory.add("events", dateNote(body), NoteSource("date", trip.conversationId.takeIf { it > 0 })) }
                                .onFailure { Log.w(TAG, "date note failed", it) }
                            achievements.add("dates")
                        }
                        if (trip?.where == "shop") achievements.add("shops")
                        val outing = trip?.takeIf { it.where in OUTING_STATS }
                        if (outing != null) {
                            runCatching { memory.add("events", outingNote(outing.where, body), NoteSource(outing.where, outing.conversationId.takeIf { it > 0 })) }
                                .onFailure { Log.w(TAG, "outing note failed", it) }
                            achievements.add(OUTING_STATS.getValue(outing.where))
                            if (outing.where == "market" && marketGifts(body) != null) achievements.add("xmas_gifts")
                        }
                        call.ok()
                    }
                    else -> call.error(HttpStatusCode.BadRequest, "invalid_request")
                }
            }

            // setup won't finish without the recovered art and the lore ships in the apk
            get("/api/health.php") {
                if (!call.authorized()) return@get
                call.json(buildJsonObject {
                    put("provider", "litertlm-android")
                    put("db", true)
                    put("rig", true)
                    put("lore", true)
                    put("voice", voice.available)
                })
            }

            get("/api/karaoke.php") {
                if (!call.authorized()) return@get
                call.json(buildJsonObject { put("ok", false); put("available", false); put("error", "unavailable_on_android") })
            }
            get("/api/stt.php") {
                if (!call.authorized()) return@get
                call.json(buildJsonObject { put("ok", true); put("stt", voice.available) })
            }
            post("/api/stt.php") {
                if (!call.authorized()) return@post
                if (call.request.queryParameters["action"] != "stt") return@post call.error(HttpStatusCode.BadRequest, "unknown_action")
                val wav = call.receiveLimitedBytes(4 * 1024 * 1024)
                val text = runCatching { voice.transcribe(wav) }
                    .getOrElse { return@post call.error(HttpStatusCode.ServiceUnavailable, it.message ?: "stt_unavailable") }
                call.json(buildJsonObject { put("text", text) })
            }
            get("/api/tts.php") {
                if (!call.authorized()) return@get
                if (call.request.queryParameters["action"] != "voices") return@get call.error(HttpStatusCode.BadRequest, "unknown_action")
                call.json(voice.voices())
            }
            post("/api/tts.php") {
                if (!call.authorized()) return@post
                when (call.request.queryParameters["action"]) {
                    "warm" -> { voice.warm(); call.ok() }
                    "tts" -> {
                        val request = runCatching { json.decodeFromString<TtsRequest>(call.receiveLimitedText(8 * 1024)) }
                            .getOrElse { return@post call.error(HttpStatusCode.BadRequest, "invalid_request") }
                        val wav = runCatching { voice.synthesize(request) }
                            .getOrElse { return@post call.error(HttpStatusCode.ServiceUnavailable, it.message ?: "tts_unavailable") }
                        call.respondBytes(wav, ContentType.parse("audio/wav"))
                    }
                    else -> call.error(HttpStatusCode.BadRequest, "unknown_action")
                }
            }

            get("/{path...}") {
                if (!call.authorized()) return@get
                val path = call.parameters.getAll("path")?.joinToString("/").orEmpty().ifBlank { "index.html" }
                if (!safePath(path)) return@get call.error(HttpStatusCode.BadRequest, "invalid_path")
                if (path.startsWith("assets/")) {
                    val recovered = recovery.assetFile(path.removePrefix("assets/"))
                        ?: return@get call.error(HttpStatusCode.NotFound, "not_found")
                    return@get call.respondFile(recovered)
                }
                val bytes = runCatching { context.assets.open(path).use { it.readBytes() } }.getOrNull()
                    ?: return@get call.error(HttpStatusCode.NotFound, "not_found")
                call.response.header("Content-Security-Policy", CSP)
                call.response.header("X-Content-Type-Options", "nosniff")
                call.respondBytes(bytes, contentType(path))
            }
        }
    }

    private suspend fun io.ktor.server.routing.RoutingContext.conversations() {
        val dao = database.dao()
        val action = call.request.queryParameters["action"].orEmpty()
        val id = call.request.queryParameters["id"]?.toLongOrNull()
        when (action) {
            "list" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                val before = call.request.queryParameters["before"]?.toLongOrNull() ?: 0
                val page = if (before > 0) dao.conversationsBefore(before, call.request.queryParameters["before_id"]?.toLongOrNull() ?: 0)
                else dao.conversations()
                call.json(buildJsonArray { page.forEach { value -> add(buildJsonObject {
                    put("id", value.id); value.title?.let { put("title", it) }; put("created_at", value.createdAt); put("updated_at", value.updatedAt)
                }) } })
            }
            "search" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                val query = call.request.queryParameters["q"].orEmpty().take(120).trim().replace(Regex("\\s+"), " ")
                val terms = Regex("[\\p{L}\\p{N}]{2,}").findAll(query.lowercase()).map { it.value }.distinct().toList()
                if (query.length < 2 || terms.isEmpty()) return call.json(JsonArray(emptyList()))
                call.json(buildJsonArray { searchConversations(query, terms).forEach { (conversation, snippet) -> add(buildJsonObject {
                    put("id", conversation.id); conversation.title?.let { put("title", it) }; put("updated_at", conversation.updatedAt); put("snippet", snippet)
                }) } })
            }
            "create" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                val now = now()
                val id = dao.insertConversation(ConversationEntity(createdAt = now, updatedAt = now))
                achievements.add("chats")
                call.json(buildJsonObject { put("id", id) })
            }
            "messages" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                if (id == null || dao.conversation(id) == null) return call.error(HttpStatusCode.NotFound, "not_found")
                call.json(buildJsonArray { dao.messages(id).forEach { add(buildJsonObject {
                    put("id", it.id); put("role", it.role); put("content", it.content); put("created_at", it.createdAt)
                }) } })
            }
            "rename" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                if (id == null) return call.error(HttpStatusCode.BadRequest, "invalid_request")
                val title = call.jsonBody(4 * 1024)?.get("title")?.jsonPrimitive?.content?.trim()?.take(120).orEmpty()
                if (title.isBlank() || dao.renameConversation(id, title, now()) == 0) return call.error(HttpStatusCode.NotFound, "not_found")
                call.ok()
            }
            "delete" -> {
                if (!call.requireMethod(HttpMethod.Delete)) return
                if (id == null || dao.deleteConversation(id) == 0) return call.error(HttpStatusCode.NotFound, "not_found")
                call.ok()
            }
            "delete_last_assistant" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                if (id == null || dao.conversation(id) == null) return call.error(HttpStatusCode.NotFound, "not_found")
                dao.deleteLastAssistant(id); call.ok()
            }
            "compact" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                if (id == null) return call.error(HttpStatusCode.BadRequest, "invalid_request")
                val conversation = dao.conversation(id) ?: return call.error(HttpStatusCode.NotFound, "not_found")
                val tail = dao.messagesAfter(id, conversation.summaryUptoId)
                if (tail.size <= 6 || tail.sumOf { it.content.length } <= 8_192) return call.json(buildJsonObject { put("compacted", false) })
                val fold = tail.dropLast(6)
                val summary = chat.summarize(conversation.summary.orEmpty(), fold)
                dao.updateSummary(id, summary, fold.last().id)
                call.json(buildJsonObject { put("compacted", true); put("upto_id", fold.last().id) })
            }
            else -> call.error(HttpStatusCode.BadRequest, "invalid_action")
        }
    }

    // conversations.php search, same matching. the LIKE only narrows it down
    private suspend fun searchConversations(query: String, terms: List<String>): List<Pair<ConversationEntity, String>> {
        val dao = database.dao()
        val patterns = (listOf(query) + terms).map { Regex("(?<![\\p{L}\\p{N}])" + Regex.escape(it), RegexOption.IGNORE_CASE) }
        fun matchAt(text: String): Int? {
            patterns[0].find(text)?.let { return it.range.first }
            return patterns.drop(1).map { it.find(text)?.range?.first ?: return null }.min()
        }
        val conversations = dao.conversations(Int.MAX_VALUE)
        val hits = conversations.filter { it.title != null && matchAt(it.title) != null }.associate { it.id to "" }.toMutableMap()
        var found = 0
        for (message in dao.searchMessages(terms.maxBy { it.length }, 5_000)) {
            if (found >= 50) break
            if (message.role != "user" && message.role != "assistant" || hits[message.conversationId]?.isNotEmpty() == true) continue
            val text = message.content.replace(Regex("\\[\\s*A(?:CTIONS?)?\\s*:[^\\]]*]", RegexOption.IGNORE_CASE), "").replace(Regex("\\s+"), " ").trim()
            val at = matchAt(text) ?: continue
            val start = (at - 46).coerceIn(0, maxOf(0, text.length - 138))
            hits[message.conversationId] = (if (start > 0) "\u2026" else "") + text.substring(start, minOf(text.length, start + 138)) +
                (if (start + 138 < text.length) "\u2026" else "")
            found++
        }
        return conversations.filter { it.id in hits }.take(50).map { it to hits.getValue(it.id) }
    }

    // ratings.php, same rows. the phone's one account is the admin
    private suspend fun io.ktor.server.routing.RoutingContext.ratings() {
        val dao = database.dao()
        when (call.request.queryParameters["action"]) {
            "rate" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                val body = call.jsonBody(65536) ?: return
                val convId = (body["conversation_id"] as? JsonPrimitive)?.longOrNull ?: 0
                val rating = (body["rating"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull
                if (convId <= 0 || rating !in setOf(-1, 0, 1)) return call.error(HttpStatusCode.BadRequest, "invalid_request")
                if (dao.conversation(convId) == null) return call.error(HttpStatusCode.NotFound, "not_found")
                val reply = dao.lastAssistant(convId) ?: return call.error(HttpStatusCode.NotFound, "not_found")
                dao.deleteRating(reply.id)
                if (rating != 0) {
                    val context = dao.messagesBefore(convId, reply.id, RATING_CONTEXT_TURNS).reversed().map {
                        buildJsonObject { put("role", it.role); put("content", it.content) }
                    }
                    val model = (body["model"] as? JsonPrimitive)?.contentOrNull?.trim()?.take(200)?.ifBlank { null }
                    val thinking = (body["thinking"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.trim()?.take(32000)?.ifBlank { null }
                    dao.putRating(ReplyRatingEntity(conversationId = convId, messageId = reply.id, rating = rating!!, model = model,
                        context = JsonArray(context).toString(), reply = reply.content, at = now(), thinking = thinking))
                }
                call.ok()
            }
            "get" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                val convId = call.request.queryParameters["conversation_id"]?.toLongOrNull() ?: 0
                if (convId <= 0 || dao.conversation(convId) == null) return call.error(HttpStatusCode.NotFound, "not_found")
                val rating = dao.lastAssistant(convId)?.let { dao.rating(it.id)?.rating } ?: 0
                call.json(buildJsonObject { put("rating", rating) })
            }
            "export" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                val lines = dao.ratings().joinToString("") { row ->
                    buildJsonObject {
                        put("conversation_id", row.conversationId); put("rating", row.rating)
                        put("model", row.model?.let { JsonPrimitive(it) } ?: JsonNull); put("at", row.at)
                        put("messages", runCatching { json.parseToJsonElement(row.context) }.getOrDefault(JsonArray(emptyList())))
                        put("reply", row.reply)
                        put("thinking", row.thinking?.let { JsonPrimitive(it) } ?: JsonNull)
                    }.toString() + "\n"
                }
                call.response.header(HttpHeaders.ContentDisposition, "attachment; filename=\"jun-ratings-${java.time.LocalDate.now()}.jsonl\"")
                call.respondText(lines, ContentType.parse("application/x-ndjson; charset=utf-8"))
            }
            else -> call.error(HttpStatusCode.BadRequest, "invalid_request")
        }
    }

    private fun isAdmin() = DevAccess.isAdmin(context)

    private suspend fun io.ktor.server.application.ApplicationCall.admin(): Boolean {
        if (isAdmin()) return true
        error(HttpStatusCode.Forbidden, "forbidden")
        return false
    }

    private suspend fun tourDone(): Boolean {
        val prefs = database.dao().preferences()?.data ?: return false
        return runCatching { json.parseToJsonElement(prefs).jsonObject["tour.done"]?.jsonPrimitive?.contentOrNull == "1" }.getOrDefault(false)
    }

    private suspend fun io.ktor.server.routing.RoutingContext.difficulty() {
        val dao = database.dao(); dao.ensureDefaults(now())
        val action = call.request.queryParameters["action"].orEmpty()
        suspend fun status() = buildJsonObject {
            val ban = Difficulty.active(dao, now())
            put("level", Difficulty.name(dao)?.let { JsonPrimitive(it) } ?: JsonNull)
            put("bans", Difficulty.bansOn(dao)); put("strikes", Difficulty.strikesNow(dao, now()))
            put("until", if (ban?.blocked == false) ban.until else 0); put("blocked", ban?.blocked == true)
        }
        if (call.request.httpMethod == HttpMethod.Get) {
            if (action != "farewell") return call.json(status())
            val ban = Difficulty.active(dao, now())
            if (ban?.blocked != true && !isAdmin()) return call.error(HttpStatusCode.Forbidden, "forbidden")
            val first = dao.firstConversationAt() ?: now()
            return call.json(buildJsonObject {
                put("reason", ban?.reason.orEmpty()); put("days", maxOf(1L, (now() - first) / 86400))
                put("messages", dao.messageCount()); put("walkouts", dao.walkouts())
                put("peak", dao.peakAffection() ?: 60); put("affection", dao.relationship()?.affection ?: 60)
                put("memories", JsonArray(memory.snapshot().notes.map { JsonPrimitive(it.text) }))
            })
        }
        val body = call.jsonBody(1024) ?: return
        val level = (body["level"] as? JsonPrimitive)?.contentOrNull.orEmpty()
        if (action == "pick") {
            if (level !in Difficulty.LEVELS) return call.error(HttpStatusCode.BadRequest, "invalid_request")
            if (!Difficulty.pick(dao, level, now())) return call.error(HttpStatusCode.Conflict, "already_picked")
            return call.json(status())
        }
        if (!call.admin()) return
        val ban = dao.ban() ?: BanEntity(lastBan = now())
        when (action) {
            "level" -> if (!Difficulty.pick(dao, level, now(), force = true)) return call.error(HttpStatusCode.BadRequest, "invalid_request")
            "strike" -> {
                val step = if (((body["delta"] as? JsonPrimitive)?.intOrNull ?: 0) < 0) -1 else 1
                dao.putBan(ban.copy(strikes = maxOf(0, Difficulty.strikesNow(dao, now()) + step), lastBan = now()))
            }
            "lift", "skip" -> dao.putBan(when {
                ban.blocked -> ban.copy(blocked = false, until = 0, strikes = 2, lastBan = now())
                action == "lift" -> ban.copy(until = 0)
                else -> ban.copy(until = minOf(ban.until, now() + 3))
            })
            else -> return call.error(HttpStatusCode.BadRequest, "invalid_request")
        }
        call.json(status())
    }

    private suspend fun io.ktor.server.routing.RoutingContext.relationship() {
        val dao = database.dao(); dao.ensureDefaults(now())
        if (call.request.httpMethod == HttpMethod.Get && call.request.queryParameters["action"] == "history") {
            return call.json(buildJsonArray { dao.relationshipHistory().forEach { row -> add(buildJsonObject {
                put("at", row.at); put("affection", row.affection); put("trust", row.trust); put("tension", row.tension); put("event", row.event)
            }) } })
        }
        if (call.request.httpMethod == HttpMethod.Put) {
            val body = call.jsonBody(1024) ?: return
            val values = listOf("affection", "trust", "tension").map { body[it]?.jsonPrimitive?.intOrNull }
            if (values.any { it == null }) return call.error(HttpStatusCode.BadRequest, "invalid_request")
            dao.putRelationship(RelationshipEntity(affection = values[0]!!.coerceIn(0, 100), trust = values[1]!!.coerceIn(0, 100), tension = values[2]!!.coerceIn(0, 100), updatedAt = now()))
        }
        val value = dao.relationship()!!
        call.json(buildJsonObject { put("affection", value.affection); put("trust", value.trust); put("tension", value.tension); put("updated_at", value.updatedAt) })
    }

    private suspend fun io.ktor.server.routing.RoutingContext.wardrobe() {
        val dao = database.dao()
        when (call.request.httpMethod) {
            HttpMethod.Get -> call.json(buildJsonArray { dao.wardrobePresets().forEach { preset -> add(buildJsonObject {
                put("id", preset.id); put("name", preset.name); put("updated_at", preset.updatedAt)
                put("data", runCatching { json.parseToJsonElement(preset.data) }.getOrDefault(JsonObject(emptyMap())))
            }) } })
            HttpMethod.Post -> {
                val body = call.jsonBody(64 * 1024) ?: return
                val name = body["name"]?.jsonPrimitive?.content?.trim().orEmpty()
                val data = body["data"] as? JsonObject
                if (name.isBlank() || name.length > 60 || data == null) return call.error(HttpStatusCode.BadRequest, "invalid_request")
                if (dao.wardrobePreset(name) == null && dao.wardrobePresetCount() >= 50) return call.error(HttpStatusCode.BadRequest, "too_many_presets")
                val existing = dao.wardrobePreset(name)
                val id = dao.putWardrobePreset(WardrobePresetEntity(id = existing?.id ?: 0, name = name, data = data.toString(), updatedAt = now()))
                call.json(buildJsonObject { put("id", if (existing != null) existing.id else id); put("name", name) })
            }
            HttpMethod.Delete -> {
                val id = call.request.queryParameters["id"]?.toLongOrNull() ?: return call.error(HttpStatusCode.BadRequest, "invalid_request")
                dao.deleteWardrobePreset(id); call.ok()
            }
            else -> call.error(HttpStatusCode.MethodNotAllowed, "method_not_allowed")
        }
    }

    private suspend fun io.ktor.server.routing.RoutingContext.consolidate() {
        val dao = database.dao(); dao.ensureDefaults(now())
        when (call.request.queryParameters["action"]) {
            "status" -> {
                if (!call.requireMethod(HttpMethod.Get)) return
                val state = dao.consolidation()!!
                call.json(buildJsonObject {
                    put("enabled", state.enabled); put("running", false); put("pending", 0); put("last_activity", state.lastActivity)
                    if (state.lastRun > 0) put("last", buildJsonObject { put("at", state.lastRun); put("status", state.lastStatus); put("notes", state.lastNoteCount) })
                    Difficulty.active(dao, now())?.let { ban -> put("ban", buildJsonObject { put("until", ban.until); put("reason", ban.reason); put("blocked", ban.blocked) }) }
                })
            }
            "welcome" -> if (call.requireMethod(HttpMethod.Get)) call.json(buildJsonObject { put("messages", JsonArray(emptyList())); put("away", 0); put("tier", "none") })
            "phone" -> if (call.requireMethod(HttpMethod.Get)) call.json(buildJsonObject { put("milestones", JsonArray(emptyList())) })
            "notify" -> {
                if (call.request.httpMethod == HttpMethod.Post) {
                    val body = call.jsonBody(1024) ?: return
                    val on = body["enabled"]?.jsonPrimitive?.contentOrNull == "true"
                    AwayNotify.configure(context, on && AwayNotify.permitted(context), body["player"]?.jsonPrimitive?.contentOrNull, body["bot"]?.jsonPrimitive?.contentOrNull)
                }
                call.json(buildJsonObject { put("enabled", AwayNotify.enabled(context)); put("permitted", AwayNotify.permitted(context)) })
            }
            "activity" -> {
                if (!call.requireMethod(HttpMethod.Post)) return
                val current = dao.consolidation() ?: ConsolidationEntity()
                dao.putConsolidation(current.copy(lastActivity = now(), enabled = call.request.queryParameters["enabled"] != "0")); call.ok()
            }
            else -> call.json(buildJsonObject { put("ok", true); put("notes", 0) })
        }
    }

    private suspend fun io.ktor.server.application.ApplicationCall.authorized(): Boolean {
        // localHost turns into "localhost" on android. localAddress
        // keeps the literal IP the server actually bound.
        if (request.local.localAddress != LOOPBACK || request.cookies[SESSION_COOKIE] != session) {
            error(HttpStatusCode.Forbidden, "forbidden")
            return false
        }
        val self = "$LOOPBACK:${request.local.localPort}"
        if (request.headers[HttpHeaders.Host] != self) {
            error(HttpStatusCode.Forbidden, "forbidden")
            return false
        }
        // same rule as require_same_origin() in api/lib/guards.php. the cookie
        // is SameSite=Strict but every 127.0.0.1 port is one site, so
        // a page on another local port could still post our cookie.
        // Sec-Fetch-Site is the webview's own verdict and goes first,
        // then Origin, then Referer. a mutation with none of the
        // three isn't a browser we know.
        val method = request.httpMethod
        if (method == HttpMethod.Get || method == HttpMethod.Head || method == HttpMethod.Options) return true
        val site = request.headers["Sec-Fetch-Site"]
        val origin = request.headers[HttpHeaders.Origin]
            ?: request.headers[HttpHeaders.Referrer]?.let { Regex("^[a-z]+://[^/]+", RegexOption.IGNORE_CASE).find(it)?.value }
        val sameOrigin = if (site != null) site == "same-origin" else origin?.lowercase() == "http://$self"
        if (!sameOrigin) {
            Log.w(TAG, "cross-origin mutation blocked")
            error(HttpStatusCode.Forbidden, "cross_origin_blocked")
            return false
        }
        return true
    }

    private suspend fun io.ktor.server.application.ApplicationCall.requireMethod(method: HttpMethod): Boolean {
        if (request.httpMethod == method) return true
        error(HttpStatusCode.MethodNotAllowed, "method_not_allowed")
        return false
    }

    private suspend fun io.ktor.server.application.ApplicationCall.jsonBody(limit: Int): JsonObject? =
        runCatching { json.parseToJsonElement(receiveLimitedText(limit)).jsonObject }.getOrElse {
            error(HttpStatusCode.BadRequest, "invalid_request"); null
        }

    private suspend fun io.ktor.server.application.ApplicationCall.receiveLimitedText(limit: Int): String =
        receiveLimitedBytes(limit).toString(Charsets.UTF_8)

    private suspend fun io.ktor.server.application.ApplicationCall.receiveLimitedBytes(limit: Int): ByteArray {
        val channel = receiveChannel()
        val output = ByteArrayOutputStream(minOf(limit, 64 * 1024))
        val buffer = ByteArray(64 * 1024)
        while (!channel.isClosedForRead) {
            val read = channel.readAvailable(buffer)
            if (read < 0) break
            if (output.size() + read > limit) error("request_too_large")
            output.write(buffer, 0, read)
        }
        return output.toByteArray()
    }

    private suspend fun io.ktor.server.application.ApplicationCall.json(value: JsonElement, status: HttpStatusCode = HttpStatusCode.OK) {
        respondText(value.toString(), ContentType.Application.Json, status)
    }

    private suspend fun io.ktor.server.application.ApplicationCall.ok() = json(buildJsonObject { put("ok", true) })

    private suspend fun io.ktor.server.application.ApplicationCall.error(status: HttpStatusCode, code: String) {
        json(buildJsonObject { put("error", code) }, status)
    }

    private fun dateNote(body: JsonObject): String {
        fun field(obj: JsonObject?, key: String, max: Int) = (obj?.get(key) as? JsonPrimitive)?.contentOrNull?.take(max)?.trim().orEmpty()
        val meal = field(body, "meal", 10).takeIf { it == "lunch" || it == "dinner" } ?: "a meal"
        val venue = field(body, "venue", 60)
        val dishes = body["dishes"] as? JsonObject
        val me = field(dishes, "me", 80)
        val her = field(dishes, "her", 80)
        return buildString {
            append("Went out for ").append(meal)
            if (venue.isNotEmpty()) append(" at ").append(venue)
            append(" with Anon.")
            if (me.isNotEmpty() && her.isNotEmpty()) append(" He had ").append(me).append(", I picked ").append(her).append(" for myself.")
        }
    }

    private fun marketGifts(body: JsonObject): Pair<String, String>? {
        val gifts = body["gifts"] as? JsonObject
        fun field(key: String) = (gifts?.get(key) as? JsonPrimitive)?.contentOrNull?.take(60)?.trim().orEmpty()
        return (field("given") to field("received")).takeIf { it.first.isNotEmpty() && it.second.isNotEmpty() }
    }

    // trip.php's arcade/ski/cook/market notes, same wording
    private fun outingNote(where: String, body: JsonObject): String {
        fun field(obj: JsonObject?, key: String, max: Int) = (obj?.get(key) as? JsonPrimitive)?.contentOrNull?.take(max)?.trim().orEmpty()
        return when (where) {
            "market" -> {
                val skate = body["skate"] as? JsonObject
                fun pts(who: String) = ((skate?.get(who) as? JsonPrimitive)?.doubleOrNull ?: 0.0).toInt().coerceIn(0, 100000)
                buildString {
                    append("Went to the Christmas market with Anon.")
                    if (pts("me") + pts("her") > 0) append(" We went ice skating together, he scored ${pts("me")} and I scored ${pts("her")}.")
                    marketGifts(body)?.let { (given, got) -> append(" We swapped presents under the big tree: he gave me $given, I gave him $got.") }
                }
            }
            "arcade" -> {
                val games = body["games"] as? JsonObject
                val claw = games?.get("claw") as? JsonObject
                fun list(who: String) = (claw?.get(who) as? JsonArray).orEmpty().take(6)
                    .mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.take(40)?.trim() }.filter { it.isNotEmpty() }
                val gallery = games?.get("gallery") as? JsonObject
                fun shots(who: String) = ((gallery?.get(who) as? JsonPrimitive)?.intOrNull ?: 0).coerceIn(0, 20)
                val his = list("me")
                val mine = list("her")
                buildString {
                    append("Went to the arcade with Anon.")
                    if (his.isNotEmpty() || mine.isNotEmpty()) {
                        append(if (his.isEmpty()) " He won nothing on the claw machine." else " On the claw machine he won me ${his.joinToString(", ")}.")
                        append(if (mine.isEmpty()) " I got nothing out of it." else " I got ${mine.joinToString(", ")}.")
                    }
                    if (shots("me") + shots("her") > 0) append(" Shooting gallery: he won ${shots("me")}, I won ${shots("her")}.")
                }
            }
            "ski" -> {
                val best = body["best"] as? JsonObject
                fun far(who: String) = ((best?.get(who) as? JsonPrimitive)?.doubleOrNull ?: 0.0).toInt().coerceIn(0, 20000)
                val his = far("me")
                val mine = far("her")
                val runs = body["runs"] as? JsonObject
                fun won(who: String) = ((runs?.get(who) as? JsonPrimitive)?.intOrNull ?: 0).coerceIn(0, 3)
                buildString {
                    append("Went skiing with Anon, we raced down side by side.")
                    if (won("me") + won("her") > 0) append(" He won ${won("me")} run${if (won("me") == 1) "" else "s"}, I won ${won("her")}.")
                    if (his > 0 && mine > 0) append(" His best run was $his m, mine $mine m.")
                }
            }
            else -> {
                val dish = field(body, "dish", 60).ifEmpty { "dinner" }
                val grade = field(body, "grade", 1).takeIf { it in setOf("S", "A", "B", "C", "D") }
                "Cooked $dish with Anon at home." + (grade?.let { " It came out a $it." } ?: "")
            }
        }
    }

    private fun safePath(path: String) = path.isNotBlank() && path.length <= 512 && '\\' !in path &&
        path.split('/').none { it.isBlank() || it == "." || it == ".." }

    private fun contentType(path: String) = when (path.substringAfterLast('.', "").lowercase()) {
        "html" -> ContentType.Text.Html
        "css" -> ContentType.Text.CSS
        "js", "mjs" -> ContentType.parse("text/javascript; charset=utf-8")
        "json", "map" -> ContentType.Application.Json
        "png" -> ContentType.Image.PNG
        "jpg", "jpeg" -> ContentType.Image.JPEG
        "svg" -> ContentType.Image.SVG
        "webp" -> ContentType.parse("image/webp")
        "wav" -> ContentType.parse("audio/wav")
        "mp3" -> ContentType.Audio.MPEG
        "webm" -> ContentType.parse("video/webm")
        "wasm" -> ContentType.Application.Wasm
        "glb" -> ContentType.parse("model/gltf-binary")
        "woff2" -> ContentType.parse("font/woff2")
        else -> ContentType.Application.OctetStream
    }

    private fun randomToken(): String = ByteArray(32).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it) }
    private fun now() = System.currentTimeMillis() / 1000

    companion object {
        private const val TAG = "JunServer"
        private const val LOOPBACK = "127.0.0.1"
        private const val SESSION_COOKIE = "omega_session"
        private const val MODEL_ID = "jun-e2b-q4_k_m"
        private const val CHAT_BODY_LIMIT = 1024 * 1024
        private const val RATING_CONTEXT_TURNS = 40
        private const val CSP = "default-src 'self' data: blob:; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'none'; object-src 'none'"
        private val OUTING_STATS = mapOf("arcade" to "arcade", "ski" to "ski", "cook" to "cooked", "market" to "market")
    }
}
