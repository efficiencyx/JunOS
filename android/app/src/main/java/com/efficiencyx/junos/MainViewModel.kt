package com.efficiencyx.junos

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.efficiencyx.junos.pairing.SessionMode
import com.efficiencyx.junos.setup.SetupCoordinator
import com.efficiencyx.junos.setup.SetupState
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as JunApplication
    private val coordinator = SetupCoordinator(app, app.modelStore, app.assetRecovery)
    val state: StateFlow<SetupState> = coordinator.state

    init {
        refresh()
        viewModelScope.launch {
            app.colab.pairings.collect { coordinator.autoPair(it, app.localServer) }
        }
    }

    fun refresh() = coordinator.refresh()
    fun acceptConsent() = coordinator.acceptConsent()
    fun chooseModel(id: String) = coordinator.chooseModel(id)
    fun answerTune(run: Boolean) = coordinator.answerTune(run)
    fun downloadModel() = coordinator.downloadModel()
    fun pauseModelDownload() = coordinator.pauseModelDownload()
    fun downloadVoice() = coordinator.downloadVoice()
    fun skipVoice() = coordinator.skipVoice()
    fun recoverAssets(uri: Uri) = coordinator.recoverAssets(uri)
    fun select(mode: SessionMode) = coordinator.select(mode)
    fun offerPairing(link: String) = coordinator.offerPairing(link)
    fun acceptOffer() = coordinator.acceptOffer()
    fun dismissOffer() = coordinator.dismissOffer()
    fun saveApiKey(provider: String, url: String, key: String, model: String) = coordinator.saveApiKey(provider, url, key, model)
    fun signInChatGpt(model: String, openBrowser: (String) -> Unit) = coordinator.signInChatGpt(model, openBrowser)
    fun forgetApi() = coordinator.forgetApi()

    fun startApp() {
        viewModelScope.launch {
            coordinator.startApp(app.localServer)
        }
    }

    override fun onCleared() {
        coordinator.close()
        super.onCleared()
    }
}
