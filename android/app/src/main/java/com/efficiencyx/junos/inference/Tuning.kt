package com.efficiencyx.junos.inference

import com.efficiencyx.junos.setup.Tune
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.add
import java.io.File

interface TunableEngine : InferenceEngine {
    // blocking, unloads and reloads her. onStep names the run that's starting
    suspend fun tune(onStep: (String) -> Unit): JsonObject
    fun tuned(): Boolean
    fun skipTune()
    // for good: a request that grabbed her before a switch can't load her back next to the new one
    fun retire()
}

internal fun tuneReport(tune: Tune, runs: List<Pair<String, Result<Speed>>>): JsonObject = buildJsonObject {
    put("picked", tune.device.ifEmpty { "cpu" })
    put("threads", tune.threads)
    putJsonArray("runs") {
        runs.forEach { (name, result) ->
            add(buildJsonObject {
                put("backend", name)
                result.onSuccess {
                    put("prefill_tps", it.prefillTps)
                    put("decode_tps", it.decodeTps)
                    put("turn_s", it.turnSeconds)
                }.onFailure { put("error", it.message ?: it.javaClass.simpleName) }
            })
        }
    }
}

data class Speed(val prefillTps: Double, val decodeTps: Double) {
    // seconds for one typical turn: a warm-cache prompt tail plus a short reply
    val turnSeconds: Double get() = TYPICAL_PREFILL / prefillTps + TYPICAL_REPLY / decodeTps

    companion object {
        const val TYPICAL_PREFILL = 1024
        const val TYPICAL_REPLY = 120
    }
}

object Tuning {
    // phone thermals make two runs of the same thing differ by a few %
    const val TIE = 0.05

    // threads vs speed climbs, then drops once threads land on the little
    // cores. so this halves on the slope (n vs n+1), not on the value,
    // ~2*log2(cores) runs instead of one per core count
    fun bestThreads(max: Int, start: Int, measure: (Int) -> Double): Int {
        if (max <= 1) return 1
        val seen = HashMap<Int, Double>()
        fun cost(n: Int) = seen.getOrPut(n) { measure(n) }
        var lo = 1
        var hi = max
        var mid = start.coerceIn(1, max - 1)
        while (lo < hi) {
            if (cost(mid + 1) < cost(mid) * (1 - TIE)) lo = mid + 1 else hi = mid
            mid = (lo + hi) / 2
        }
        return lo
    }

    // the prime + big clusters. a core whose top clock is the lowest one
    // on the chip is a little core, unless every core has the same top
    fun performanceCores(root: File = File("/sys/devices/system/cpu")): Int {
        val clocks = (0 until Runtime.getRuntime().availableProcessors()).mapNotNull { cpu ->
            File(root, "cpu$cpu/cpufreq/cpuinfo_max_freq").takeIf { it.canRead() }
                ?.readText()?.trim()?.toLongOrNull()
        }
        if (clocks.isEmpty()) return (Runtime.getRuntime().availableProcessors() / 2).coerceAtLeast(1)
        val low = clocks.min()
        val big = clocks.count { it > low }
        return if (big == 0) clocks.size else big
    }
}
