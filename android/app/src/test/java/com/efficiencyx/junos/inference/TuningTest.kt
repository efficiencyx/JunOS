package com.efficiencyx.junos.inference

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class TuningTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun search(max: Int, start: Int, curve: (Int) -> Double): Pair<Int, Int> {
        var runs = 0
        val best = Tuning.bestThreads(max, start) { runs++; curve(it) }
        return best to runs
    }

    @Test
    fun findsThePeakOfAHump() {
        // 4 big cores, then the little ones drag it down
        val turn = mapOf(1 to 40.0, 2 to 22.0, 3 to 15.0, 4 to 12.0, 5 to 13.0, 6 to 14.0, 7 to 16.0, 8 to 19.0)
        val (best, runs) = search(8, 4) { turn.getValue(it) }
        assertEquals(4, best)
        assertTrue("took $runs runs", runs <= 6)
    }

    @Test
    fun keepsClimbingWhenEveryCoreHelps() {
        val (best, _) = search(8, 4) { 100.0 / it }
        assertEquals(8, best)
    }

    @Test
    fun aTieGoesToFewerThreads() {
        val turn = mapOf(1 to 30.0, 2 to 18.0, 3 to 12.0, 4 to 11.8, 5 to 11.9, 6 to 12.5)
        val (best, _) = search(6, 3) { turn.getValue(it) }
        assertEquals(3, best)
    }

    @Test
    fun oneCoreIsOneThread() {
        val (best, runs) = search(1, 1) { 1.0 }
        assertEquals(1, best)
        assertEquals(0, runs)
    }

    @Test
    fun countsTheBigClusters() {
        val clocks = listOf(2_000_000, 2_000_000, 2_000_000, 2_000_000, 2_800_000, 2_800_000, 2_800_000, 3_300_000)
        clocks.forEachIndexed { cpu, khz ->
            tmp.newFolder("cpu$cpu", "cpufreq")
            tmp.root.resolve("cpu$cpu/cpufreq/cpuinfo_max_freq").writeText("$khz\n")
        }
        val cores = Tuning.performanceCores(tmp.root)
        if (Runtime.getRuntime().availableProcessors() >= 8) assertEquals(4, cores) else assertTrue(cores >= 1)
    }
}
