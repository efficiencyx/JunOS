package com.efficiencyx.junos.setup

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceStatusTest {
    private val gib = 1024L * 1024 * 1024
    private fun spec(minRamGb: Int, size: Long) = ModelSpec(
        id = "m", displayName = "m", repository = "r", quant = "q", filename = "f",
        downloadUrl = "https://x", size = size, sha256 = "0".repeat(64), minRamGb = minRamGb,
    )

    @Test
    fun anEightGigabytePhoneFitsE2bWithReservedMemory() {
        val status = DeviceStatus(supportedAbi = true, totalRamBytes = (7.2 * gib).toLong(), freeStorageBytes = 6 * gib)
        assertTrue(spec(7, 3 * gib).fitsIn(status.totalRamBytes))
        assertTrue(status.supported)
    }

    @Test
    fun aSixGigabytePhoneOnlyFitsTheSmallOne() {
        val status = DeviceStatus(supportedAbi = true, totalRamBytes = (5.5 * gib).toLong(), freeStorageBytes = 6 * gib)
        assertFalse(spec(7, 3 * gib).fitsIn(status.totalRamBytes))
        assertTrue(spec(0, gib / 2).fitsIn(status.totalRamBytes))
        assertTrue(status.supported)
    }

    @Test
    fun storageCountsTheFileAndTheKernelCache() {
        val status = DeviceStatus(supportedAbi = true, totalRamBytes = 8 * gib, freeStorageBytes = 4 * gib)
        assertFalse(status.roomFor(spec(0, 3 * gib)))
        assertTrue(status.roomFor(spec(0, gib / 2)))
    }
}
