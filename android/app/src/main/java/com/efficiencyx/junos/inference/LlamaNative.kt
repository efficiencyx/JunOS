package com.efficiencyx.junos.inference

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class LlamaDevice(
    val name: String,
    val backend: String,
    val description: String,
    val gpu: Boolean,
    val memory: Long,
)

// strings cross as UTF-8 byte arrays, JNI's own strings are modified UTF-8 and mangle emoji
internal object LlamaNative {
    private val json = Json { ignoreUnknownKeys = true }

    val available: Boolean by lazy { runCatching { System.loadLibrary("junllama") }.isSuccess }

    fun interface Sink {
        fun onDelta(kind: Int, text: ByteArray)
    }

    const val TEXT = 0
    const val THOUGHT = 1
    const val CALL = 2

    fun listDevices(): List<LlamaDevice> = json.decodeFromString(String(devices(), Charsets.UTF_8))

    external fun devices(): ByteArray
    external fun open(path: String, device: String, contextTokens: Int, threads: Int): Long
    external fun close(handle: Long)
    external fun setThreads(handle: Long, threads: Int)
    external fun cancel(handle: Long)
    external fun turn(
        handle: Long,
        messages: ByteArray,
        tools: ByteArray,
        think: Boolean,
        addGenerationPrompt: Boolean,
        maxTokens: Int,
        temperature: Float,
        sink: Sink,
    ): ByteArray?
    external fun bench(handle: Long, prefillTokens: Int, decodeTokens: Int): ByteArray
}
