package com.efficiencyx.junos.setup

import com.efficiencyx.junos.pairing.Pairing
import com.efficiencyx.junos.pairing.SessionMode

data class DeviceStatus(
    val supportedAbi: Boolean,
    val totalRamBytes: Long,
    val freeStorageBytes: Long,
) {
    val supported: Boolean
        get() = supportedAbi

    // the file plus room for the GPU kernel cache LiteRT writes next to it
    fun roomFor(spec: ModelSpec): Boolean = freeStorageBytes >= spec.size + STORAGE_MARGIN

    companion object {
        private const val STORAGE_MARGIN = 2L * 1024 * 1024 * 1024
    }
}

enum class SetupPhase { CHECKING, CONSENT, ASSETS, VOICE, PICK, TUNE, STARTING, ERROR }

data class ModelOption(val spec: ModelSpec, val installed: Boolean, val recommended: Boolean)

data class TransferProgress(
    val bytes: Long = 0,
    val total: Long = 0,
    val running: Boolean = false,
) {
    val fraction: Float get() = if (total > 0) (bytes.toDouble() / total).toFloat().coerceIn(0f, 1f) else 0f
}

data class SetupState(
    val phase: SetupPhase = SetupPhase.CHECKING,
    val device: DeviceStatus? = null,
    val consented: Boolean = false,
    val modelReady: Boolean = false,
    val assetsReady: Boolean = false,
    val voiceReady: Boolean = false,
    val modelProgress: TransferProgress = TransferProgress(),
    val recoveryProgress: TransferProgress = TransferProgress(),
    val voiceProgress: TransferProgress = TransferProgress(),
    val message: String = "",
    val error: String? = null,
    val ready: Boolean = false,
    val serverUrl: String? = null,
    val mode: SessionMode = SessionMode.LOCAL,
    val lan: Pairing? = null,
    val cloud: Pairing? = null,
    val api: Pairing? = null,
    val signingIn: Boolean = false,
    // a scanned or pasted code, waiting for a yes
    val offer: Pairing? = null,
    val pickError: String? = null,
    val models: List<ModelOption> = emptyList(),
    // the one the Download / Start buttons act on
    val chosenModel: String? = null,
    // the run the speed test is on right now, null while it waits for a yes
    val tuneStep: String? = null,
) {
    val chosen: ModelOption? get() = models.firstOrNull { it.spec.id == chosenModel }

    fun pairing(mode: SessionMode): Pairing? = when (mode) {
        SessionMode.LAN -> lan
        SessionMode.CLOUD -> cloud
        SessionMode.API -> api
        SessionMode.LOCAL -> null
    }
}
