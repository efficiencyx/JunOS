package com.efficiencyx.junos.inference

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class Holiday(val outing: String, val event: String, val words: String, val days: Map<String, String>)

// lib/holidays.php, ported. holidays.json ships in the apk next to the
// webapp, the WebView sends the id + MM-DD like the browser does
object Holidays {
    @Volatile var all: Map<String, Holiday> = emptyMap()
        private set

    fun load(text: String) {
        all = Json.parseToJsonElement(text).jsonObject.mapValues { (_, v) ->
            val h = v.jsonObject
            fun str(key: String) = h[key]?.jsonPrimitive?.content.orEmpty()
            Holiday(str("outing"), str("event"), str("words"),
                (h["days"] as? JsonObject).orEmpty().mapValues { it.value.jsonPrimitive.content })
        }
    }

    operator fun get(id: String?): Holiday? = id?.let { all[it] }
    fun outing(id: String?) = get(id)?.outing.orEmpty()
    fun words() = all.values.map { it.words }.filter { it.isNotEmpty() }.joinToString("|")
}
