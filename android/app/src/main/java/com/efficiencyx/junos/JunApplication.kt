package com.efficiencyx.junos

import android.app.Application
import com.efficiencyx.junos.achievements.Achievements
import com.efficiencyx.junos.colab.ColabSession
import com.efficiencyx.junos.data.JunDatabase
import com.efficiencyx.junos.inference.ChatEngine
import com.efficiencyx.junos.inference.InferenceEngine
import com.efficiencyx.junos.inference.LiteRtEngine
import com.efficiencyx.junos.inference.LlamaCppEngine
import com.efficiencyx.junos.inference.TunableEngine
import com.efficiencyx.junos.lore.LoreIndex
import com.efficiencyx.junos.memory.MemoryStore
import com.efficiencyx.junos.pairing.PairingStore
import com.efficiencyx.junos.retrieval.Retrieval
import com.efficiencyx.junos.retrieval.Words
import com.efficiencyx.junos.server.LocalServer
import com.efficiencyx.junos.setup.AssetRecovery
import com.efficiencyx.junos.setup.ModelSpec
import com.efficiencyx.junos.setup.ModelStore
import com.efficiencyx.junos.voice.VoiceEngine

class JunApplication : Application() {
    val database by lazy { JunDatabase.create(this) }
    val modelStore by lazy { ModelStore(this) }
    val retrieval by lazy { Retrieval(Words.parse(assets.open("data/retrieval.json").bufferedReader().use { it.readText() })) }
    val memoryStore by lazy { MemoryStore(this, retrieval) }
    val loreIndex by lazy { LoreIndex(retrieval) { assets.open("data/lore_corpus.jsonl") } }
    val pairingStore by lazy { PairingStore(this) }
    val colab by lazy { ColabSession(this) }
    @Volatile private var local: Pair<String, TunableEngine>? = null
    val localEngine: TunableEngine?
        @Synchronized get() {
            val spec = modelStore.active() ?: return null
            local?.takeIf { it.first == spec.id }?.let { return it.second }
            val engine = if (spec.runtime == ModelSpec.RUNTIME_LITERT) LiteRtEngine(modelStore) else LlamaCppEngine(modelStore, spec)
            local = spec.id to engine
            return engine
        }
    @Volatile private var sessionEngine: InferenceEngine? = null
    val inferenceEngine: InferenceEngine get() = sessionEngine ?: localEngine ?: error("no local model installed")
    val voiceEngine by lazy { VoiceEngine(this, modelStore) }
    val achievements by lazy { Achievements(this, database) }
    val chatEngine by lazy {
        ChatEngine(this, database, memoryStore, loreIndex, retrieval, achievements) { inferenceEngine }
    }
    val assetRecovery by lazy { AssetRecovery(this) }
    val localServer by lazy {
        LocalServer(this, database, memoryStore, chatEngine, voiceEngine, assetRecovery, achievements)
    }

    // one per launch. closing the old one is what frees LiteRT's weights
    fun useEngine(engine: InferenceEngine) {
        val old = sessionEngine ?: local?.second
        sessionEngine = engine
        if (old !== engine) old?.close()
    }

    // drops the old model from RAM first, two don't fit
    fun switchLocal(id: String): TunableEngine? {
        val old = local
        val wasLocal = old != null && sessionEngine === old.second
        when {
            old == null -> {}
            old.first != id -> old.second.retire()
            wasLocal -> old.second.close()
        }
        modelStore.activeId = id
        val engine = localEngine ?: return null
        if (wasLocal) sessionEngine = engine
        return engine
    }

    override fun onTerminate() {
        localServer.stop()
        sessionEngine?.close()
        local?.second?.close()
        voiceEngine.close()
        super.onTerminate()
    }
}
