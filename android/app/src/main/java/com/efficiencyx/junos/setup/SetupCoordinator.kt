package com.efficiencyx.junos.setup

import android.content.Context
import android.net.Uri
import android.util.Log
import com.efficiencyx.junos.JunApplication
import com.efficiencyx.junos.R
import com.efficiencyx.junos.inference.LiteRtEngine
import com.efficiencyx.junos.inference.TunableEngine
import com.efficiencyx.junos.inference.RemoteEngine
import com.efficiencyx.junos.inference.RemoteError
import com.efficiencyx.junos.inference.RemoteWire
import com.efficiencyx.junos.pairing.ChatGptLogin
import com.efficiencyx.junos.pairing.SignInService
import com.efficiencyx.junos.pairing.Pairing
import com.efficiencyx.junos.pairing.SessionMode
import com.efficiencyx.junos.server.LocalServer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URI

class SetupCoordinator(
    private val app: JunApplication,
    private val models: ModelStore,
    private val recovery: AssetRecovery,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val prefs = app.getSharedPreferences("setup", Context.MODE_PRIVATE)
    private val mutableState = MutableStateFlow(SetupState(message = app.getString(R.string.setup_checking)))
    val state: StateFlow<SetupState> = mutableState.asStateFlow()
    private val pairings = app.pairingStore
    private var modelJob: kotlinx.coroutines.Job? = null
    private var voiceJob: kotlinx.coroutines.Job? = null
    private var signInJob: kotlinx.coroutines.Job? = null
    private var voiceSkipped = false
    private var mode = pairings.lastMode
    private var chosenModel: String? = null
    private var tuneAnswer: CompletableDeferred<Boolean>? = null

    fun refresh() {
        val device = SystemCheck.inspect(app)
        val consented = prefs.getBoolean("adult_consent", false)
        val modelReady = models.modelReady()
        val recommended = models.recommended(device.totalRamBytes).id
        val choice = chosenModel?.takeIf { models.spec(it) != null } ?: models.activeId ?: recommended
        chosenModel = choice
        val assetsReady = recovery.assetsReady()
        val voiceReady = models.voiceReady()
        val phase = when {
            !device.supported -> SetupPhase.ERROR
            !consented -> SetupPhase.CONSENT
            !assetsReady -> SetupPhase.ASSETS
            !voiceReady && !voiceSkipped -> SetupPhase.VOICE
            else -> SetupPhase.PICK
        }
        mutableState.value = SetupState(
            phase = phase,
            device = device,
            consented = consented,
            modelReady = modelReady,
            assetsReady = assetsReady,
            voiceReady = voiceReady,
            message = phaseMessage(phase),
            error = if (!device.supported) app.getString(R.string.setup_needs_arm64) else null,
            mode = mode,
            lan = pairings.get(SessionMode.LAN),
            cloud = pairings.get(SessionMode.CLOUD),
            api = pairings.get(SessionMode.API),
            offer = mutableState.value.offer,
            models = models.catalog.map { ModelOption(it, models.isInstalled(it), it.id == recommended) },
            chosenModel = choice,
        )
    }

    fun chooseModel(id: String) {
        val spec = models.spec(id) ?: return
        chosenModel = id
        if (models.isInstalled(spec)) models.activeId = id
        mutableState.value = mutableState.value.copy(chosenModel = id, pickError = null)
    }

    fun answerTune(run: Boolean) {
        tuneAnswer?.complete(run)
    }

    fun skipVoice() {
        voiceSkipped = true
        refresh()
    }

    fun select(choice: SessionMode) {
        mode = choice
        mutableState.value = mutableState.value.copy(mode = choice, pickError = null)
    }

    fun offerPairing(link: String) {
        val pairing = Pairing.parse(link)
        mutableState.value = if (pairing == null) {
            mutableState.value.copy(pickError = app.getString(R.string.err_not_pairing_code))
        } else {
            mutableState.value.copy(offer = pairing, pickError = null)
        }
    }

    fun acceptOffer() {
        val pairing = mutableState.value.offer ?: return
        pairings.save(pairing)
        mode = pairing.mode
        mutableState.value = mutableState.value.copy(offer = null)
        refresh()
    }

    fun saveApiKey(provider: String, url: String, key: String, model: String) {
        val token = key.trim()
        val name = model.trim()
        if (token.isEmpty() || name.isEmpty()) {
            mutableState.value = mutableState.value.copy(pickError = app.getString(R.string.err_api_missing))
            return
        }
        val compat = provider == "openai-compat"
        val address = url.trim()
        if (compat && !address.startsWith("https://")) {
            mutableState.value = mutableState.value.copy(pickError = app.getString(R.string.err_api_url))
            return
        }
        pairings.save(
            Pairing(
                mode = SessionMode.API,
                name = if (compat) runCatching { URI(address).host }.getOrNull() ?: address else "OpenAI",
                urls = listOf(if (compat) address else RemoteWire.OPENAI),
                token = token,
                api = if (compat) "openai-compat" else "openai-key",
                model = name,
                ctx = API_CONTEXT,
            ),
        )
        mode = SessionMode.API
        refresh()
    }

    fun signInChatGpt(model: String, openBrowser: (String) -> Unit) {
        val name = model.trim()
        if (name.isEmpty()) {
            mutableState.value = mutableState.value.copy(pickError = app.getString(R.string.err_model_name))
            return
        }
        val previous = signInJob?.also { it.cancel() }
        val session = ChatGptLogin.begin()
        mutableState.value = mutableState.value.copy(signingIn = true, pickError = null)
        signInJob = scope.launch {
            // the old one's finally stops the service and frees :1455, let it finish first
            previous?.join()
            SignInService.start(app)
            try {
                val code = ChatGptLogin.awaitCode(session, app.getString(R.string.pair_chatgpt_failed_page))
                pairings.save(ChatGptLogin.exchange(session, code, name).copy(ctx = API_CONTEXT))
                mode = SessionMode.API
                refresh()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Throwable) {
                Log.w(TAG, "chatgpt sign-in failed", error)
                mutableState.value = mutableState.value.copy(signingIn = false, pickError = explainSignIn(error))
            } finally {
                SignInService.stop(app)
            }
        }
        openBrowser(session.authorizeUrl)
    }

    fun forgetApi() {
        signInJob?.cancel()
        pairings.remove(SessionMode.API)
        refresh()
    }

    fun dismissOffer() {
        mutableState.value = mutableState.value.copy(offer = null)
    }

    fun acceptConsent() {
        prefs.edit().putBoolean("adult_consent", true).putLong("adult_consent_at", System.currentTimeMillis()).apply()
        refresh()
    }

    fun downloadModel() {
        if (modelJob?.isActive == true) return
        val spec = chosenModel?.let { models.spec(it) } ?: return
        if (mutableState.value.device?.roomFor(spec) == false) {
            mutableState.value = mutableState.value.copy(pickError = app.getString(R.string.err_model_storage, spec.size / 1_000_000_000.0 + 2))
            return
        }
        modelJob = scope.launch {
            mutableState.value = mutableState.value.copy(
                pickError = null,
                modelProgress = TransferProgress(running = true),
            )
            try {
                models.downloadModel(spec) { bytes, total ->
                    mutableState.value = mutableState.value.copy(modelProgress = TransferProgress(bytes, total, true))
                }
                models.activeId = spec.id
                mutableState.value = mutableState.value.copy(modelProgress = TransferProgress())
                refresh()
            } catch (_: CancellationException) {
                mutableState.value = mutableState.value.copy(
                    pickError = app.getString(R.string.setup_download_paused),
                    modelProgress = mutableState.value.modelProgress.copy(running = false),
                )
            } catch (error: Throwable) {
                mutableState.value = mutableState.value.copy(
                    pickError = error.message ?: app.getString(R.string.err_model_download),
                    modelProgress = mutableState.value.modelProgress.copy(running = false),
                )
            }
        }
    }

    fun pauseModelDownload() { modelJob?.cancel() }

    fun recoverAssets(uri: Uri) {
        scope.launch {
            mutableState.value = mutableState.value.copy(
                phase = SetupPhase.ASSETS,
                message = app.getString(R.string.setup_recovering),
                error = null,
                recoveryProgress = TransferProgress(running = true),
            )
            try {
                recovery.recover(uri) { done, total, message ->
                    mutableState.value = mutableState.value.copy(
                        message = message,
                        recoveryProgress = TransferProgress(done, total, true),
                    )
                }
                refresh()
            } catch (error: Throwable) {
                Log.e(TAG, "Asset recovery failed", error)
                mutableState.value = mutableState.value.copy(
                    phase = SetupPhase.ERROR,
                    error = error.message ?: app.getString(R.string.err_recovery),
                    recoveryProgress = mutableState.value.recoveryProgress.copy(running = false),
                )
            }
        }
    }

    fun downloadVoice() {
        if (voiceJob?.isActive == true) return
        voiceJob = scope.launch {
            mutableState.value = mutableState.value.copy(error = null, voiceProgress = TransferProgress(running = true))
            try {
                models.downloadVoice { bytes, total ->
                    mutableState.value = mutableState.value.copy(voiceProgress = TransferProgress(bytes, total, true))
                }
                refresh()
            } catch (error: Throwable) {
                mutableState.value = mutableState.value.copy(
                    phase = SetupPhase.ERROR,
                    error = error.message ?: app.getString(R.string.err_voice_download),
                    voiceProgress = mutableState.value.voiceProgress.copy(running = false),
                )
            }
        }
    }

    suspend fun startApp(server: LocalServer) {
        check(recovery.assetsReady())
        val choice = mutableState.value.mode
        val pairing = mutableState.value.pairing(choice)
        val engine = when {
            choice == SessionMode.LOCAL -> app.localEngine ?: return
            pairing != null -> RemoteEngine(pairing, pairings)
            else -> return
        }
        mutableState.value = mutableState.value.copy(
            phase = SetupPhase.STARTING,
            message = if (pairing != null) app.getString(R.string.pair_reaching, pairing.name) else app.getString(R.string.setup_starting),
            pickError = null,
        )
        if (engine is RemoteEngine) {
            try {
                engine.ensureLoaded()
            } catch (error: Throwable) {
                Log.w(TAG, "remote engine unreachable", error)
                engine.close()
                mutableState.value = mutableState.value.copy(
                    phase = SetupPhase.PICK,
                    message = phaseMessage(SetupPhase.PICK),
                    pickError = explain(error, pairing!!),
                )
                return
            }
        }
        app.useEngine(engine)
        if (engine is TunableEngine && !loadLocal(engine)) return
        pairings.lastMode = choice
        val url = server.start()
        mutableState.value = mutableState.value.copy(ready = true, serverUrl = url)
    }

    // here and not on the first message: loading reads ~3 GB into RAM
    // and builds the GPU kernels, a chat turn can't show that
    private suspend fun loadLocal(first: TunableEngine): Boolean {
        setStarting(R.string.setup_loading_model)
        var engine = first
        try {
            withContext(Dispatchers.Default) { engine.ensureLoaded() }
        } catch (error: Throwable) {
            Log.w(TAG, "local model failed to load", error)
            val fallback = if (engine is LiteRtEngine) models.catalog.firstOrNull { it.runtime == ModelSpec.RUNTIME_GGUF && !it.placeholder } else null
            val retry = fallback?.takeIf { models.isInstalled(it) }?.let { app.switchLocal(it.id) }
            if (retry == null || runCatching { withContext(Dispatchers.Default) { retry.ensureLoaded() } }.isFailure) {
                if (fallback != null) chosenModel = fallback.id
                refresh()
                val reason = error.message ?: error.javaClass.simpleName
                mutableState.value = mutableState.value.copy(
                    phase = SetupPhase.PICK,
                    message = phaseMessage(SetupPhase.PICK),
                    pickError = if (fallback != null && retry == null) app.getString(R.string.setup_litert_fallback, reason)
                        else app.getString(R.string.setup_load_failed, reason),
                )
                return false
            }
            Log.i(TAG, "LiteRT failed, running ${fallback.id} on llama.cpp instead")
            engine = retry
        }
        if (!engine.tuned()) offerTune(engine)
        setStarting(R.string.setup_priming)
        withContext(Dispatchers.Default) { app.chatEngine.prime() }
        return true
    }

    // recommended, never forced. a skip keeps the CPU on its big cores
    private suspend fun offerTune(engine: TunableEngine) {
        val answer = CompletableDeferred<Boolean>().also { tuneAnswer = it }
        mutableState.value = mutableState.value.copy(phase = SetupPhase.TUNE, message = app.getString(R.string.setup_tune_title), tuneStep = null)
        val run = answer.await()
        tuneAnswer = null
        // the preset is what it loaded with when untuned, nothing to reload
        if (!run) {
            engine.skipTune()
            return
        }
        try {
            withContext(Dispatchers.Default) {
                engine.tune { step -> mutableState.value = mutableState.value.copy(tuneStep = step) }
            }
        } catch (error: Throwable) {
            Log.w(TAG, "speed test failed, keeping the preset", error)
            engine.skipTune()
            withContext(Dispatchers.Default) { engine.close(); engine.ensureLoaded() }
        }
        mutableState.value = mutableState.value.copy(tuneStep = null)
    }

    private fun setStarting(message: Int) {
        mutableState.value = mutableState.value.copy(phase = SetupPhase.STARTING, message = app.getString(message))
    }

    // the colab page already saved it, no dialog: the user started that session from here
    suspend fun autoPair(pairing: Pairing, server: LocalServer) {
        mode = SessionMode.CLOUD
        val current = mutableState.value
        if (!current.ready) {
            if (current.phase != SetupPhase.PICK) return
            refresh()
            startApp(server)
            return
        }
        if (pairings.lastMode != SessionMode.CLOUD) return
        val engine = RemoteEngine(pairing, pairings)
        try {
            engine.ensureLoaded()
        } catch (error: Throwable) {
            Log.w(TAG, "new colab link unreachable", error)
            engine.close()
            return
        }
        app.useEngine(engine)
        mutableState.value = mutableState.value.copy(cloud = pairing)
    }

    fun close() { scope.cancel() }

    companion object {
        private const val TAG = "JunOS"
        // every turn sends (and bills) the whole history again
        private const val API_CONTEXT = 32768
    }

    private fun phaseMessage(phase: SetupPhase) = app.getString(
        when (phase) {
            SetupPhase.CHECKING -> R.string.setup_checking
            SetupPhase.CONSENT -> R.string.setup_consent_title
            SetupPhase.ASSETS -> R.string.setup_assets_title
            SetupPhase.VOICE -> R.string.setup_voice_title
            SetupPhase.PICK -> R.string.setup_pick_title
            SetupPhase.TUNE -> R.string.setup_tune_title
            SetupPhase.STARTING -> R.string.setup_starting
            SetupPhase.ERROR -> R.string.setup_error_title
        },
    )

    private fun explainSignIn(error: Throwable): String = app.getString(
        when ((error as? RemoteError)?.code) {
            "chatgpt_port_busy" -> R.string.err_chatgpt_port_busy
            "chatgpt_cancelled" -> R.string.err_chatgpt_cancelled
            "unauthorized" -> R.string.err_chatgpt_refused
            else -> R.string.err_chatgpt_unreachable
        },
    )

    private fun explain(error: Throwable, pairing: Pairing): String {
        val code = (error as? RemoteError)?.code
        if (code == "unauthorized" && pairing.mode == SessionMode.API) {
            return if (pairing.api == "chatgpt") app.getString(R.string.err_chatgpt_signed_out) else app.getString(R.string.err_key_refused, pairing.name)
        }
        return explainCode(code, error, pairing)
    }

    private fun explainCode(code: String?, error: Throwable, pairing: Pairing): String {
        val text = when (code) {
            "api_unreachable" -> R.string.err_api_unreachable
            "no_credit" -> R.string.err_no_credit
            "rate_limited" -> R.string.err_rate_limited
            "lan_unreachable" -> R.string.err_lan_unreachable
            "cloud_unreachable" -> R.string.err_cloud_unreachable
            "unauthorized" -> R.string.err_unauthorized
            "lan_mode_off" -> R.string.err_lan_mode_off
            "ca_changed" -> R.string.err_ca_changed
            "certificate_mismatch" -> R.string.err_certificate_mismatch
            else -> return error.message ?: app.getString(R.string.err_unreachable, pairing.name)
        }
        return app.getString(text, pairing.name)
    }
}
