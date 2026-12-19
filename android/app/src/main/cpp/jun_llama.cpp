#include <jni.h>
#include <android/log.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "chat.h"
#include "common.h"
#include "json.h"
#include "llama.h"
#include "sampling.h"

#define TAG "JunLlama"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, TAG, __VA_ARGS__)

namespace {

using clock_type = std::chrono::steady_clock;

double seconds_since(clock_type::time_point t) {
    return std::chrono::duration<double>(clock_type::now() - t).count();
}

// partial = the recurrent / SWA part of the sequence, the bit
// llama_memory_seq_rm can't roll back on its own
struct checkpoint {
    size_t n_tokens;
    std::vector<uint8_t> data;
};

struct session {
    llama_model * model = nullptr;
    llama_context * ctx = nullptr;
    const llama_vocab * vocab = nullptr;
    common_chat_templates_ptr templates;
    std::vector<llama_token> cached;
    std::vector<checkpoint> checkpoints;
    std::atomic<bool> stop{false};
    std::mutex lock;
    int n_batch = 512;

    ~session() {
        if (ctx) llama_free(ctx);
        if (model) llama_model_free(model);
    }
};

constexpr size_t MAX_CHECKPOINTS = 3;

void throw_java(JNIEnv * env, const std::string & message) {
    jclass cls = env->FindClass("java/lang/IllegalStateException");
    env->ThrowNew(cls, message.c_str());
}

std::string to_std(JNIEnv * env, jstring s) {
    if (!s) return {};
    const char * chars = env->GetStringUTFChars(s, nullptr);
    std::string out(chars);
    env->ReleaseStringUTFChars(s, chars);
    return out;
}

// JNI strings are modified UTF-8 and mangle emoji, bytes go across instead
jbyteArray to_bytes(JNIEnv * env, const std::string & s) {
    jbyteArray out = env->NewByteArray((jsize) s.size());
    env->SetByteArrayRegion(out, 0, (jsize) s.size(), reinterpret_cast<const jbyte *>(s.data()));
    return out;
}

std::string from_bytes(JNIEnv * env, jbyteArray a) {
    if (!a) return {};
    jsize n = env->GetArrayLength(a);
    std::string out((size_t) n, '\0');
    env->GetByteArrayRegion(a, 0, n, reinterpret_cast<jbyte *>(out.data()));
    return out;
}

void log_cb(ggml_log_level level, const char * text, void *) {
    if (level == GGML_LOG_LEVEL_WARN || level == GGML_LOG_LEVEL_ERROR) __android_log_write(ANDROID_LOG_WARN, TAG, text);
}

// best first. ggml_backend_load refuses a variant whose score is 0
// on this cpu, so the first one that loads is the one to keep
const char * CPU_VARIANTS[] = {
    "libggml-cpu-android_armv9.2_2.so",
    "libggml-cpu-android_armv9.2_1.so",
    "libggml-cpu-android_armv9.0_1.so",
    "libggml-cpu-android_armv8.6_1.so",
    "libggml-cpu-android_armv8.2_2.so",
    "libggml-cpu-android_armv8.2_1.so",
    "libggml-cpu-android_armv8.0_1.so",
};

std::once_flag backends_once;

void load_backends() {
    std::call_once(backends_once, [] {
        llama_log_set(log_cb, nullptr);
        for (const char * name : CPU_VARIANTS) {
            if (ggml_backend_load(name)) { LOGI("cpu: %s", name); break; }
        }
        // a missing driver just means no device of that kind. libOpenCL.so
        // only exists on phones whose vendor exports it (Adreno, some Mali)
        if (!ggml_backend_load("libggml-vulkan.so")) LOGW("no vulkan backend");
        if (!ggml_backend_load("libggml-opencl.so")) LOGW("no opencl backend");
        llama_backend_init();
    });
}

ggml_backend_dev_t device_named(const std::string & name) {
    for (size_t i = 0; i < ggml_backend_dev_count(); i++) {
        auto * dev = ggml_backend_dev_get(i);
        if (name == ggml_backend_dev_name(dev)) return dev;
    }
    return nullptr;
}

bool decode_tokens(session & s, const std::vector<llama_token> & tokens, size_t from, size_t to) {
    for (size_t i = from; i < to && !s.stop.load(); i += (size_t) s.n_batch) {
        const int n = (int) std::min((size_t) s.n_batch, to - i);
        llama_batch batch = llama_batch_get_one(const_cast<llama_token *>(tokens.data() + i), n);
        if (llama_decode(s.ctx, batch) != 0) return false;
    }
    return !s.stop.load();
}

void save_checkpoint(session & s, size_t n_tokens) {
    for (auto & c : s.checkpoints) if (c.n_tokens == n_tokens) return;
    const size_t size = llama_state_seq_get_size_ext(s.ctx, 0, LLAMA_STATE_SEQ_FLAGS_PARTIAL_ONLY);
    if (size == 0) return;
    checkpoint c{n_tokens, std::vector<uint8_t>(size)};
    llama_state_seq_get_data_ext(s.ctx, c.data.data(), size, 0, LLAMA_STATE_SEQ_FLAGS_PARTIAL_ONLY);
    s.checkpoints.push_back(std::move(c));
    if (s.checkpoints.size() > MAX_CHECKPOINTS) s.checkpoints.erase(s.checkpoints.begin());
}

// how much of `tokens` is already in the KV cache after this. 0 = start over
size_t reuse_prefix(session & s, const std::vector<llama_token> & tokens) {
    auto * mem = llama_get_memory(s.ctx);
    size_t n = 0;
    while (n < s.cached.size() && n < tokens.size() && s.cached[n] == tokens[n]) n++;
    // always leave one token to decode, the logits come from it
    if (n == tokens.size() && n > 0) n--;
    if (n == s.cached.size()) return n;
    if (n > 0 && llama_memory_seq_rm(mem, 0, (llama_pos) n, -1)) return n;

    // hybrid (qwen35's DeltaNet) and SWA layers can't be cut mid-way,
    // roll back to the newest saved state at or before the match
    for (auto it = s.checkpoints.rbegin(); it != s.checkpoints.rend(); ++it) {
        if (it->n_tokens > n || it->n_tokens == 0) continue;
        if (llama_state_seq_set_data_ext(s.ctx, it->data.data(), it->data.size(), 0, LLAMA_STATE_SEQ_FLAGS_PARTIAL_ONLY) != it->data.size()) break;
        if (!llama_memory_seq_rm(mem, 0, (llama_pos) it->n_tokens, -1)) break;
        const size_t keep = it->n_tokens;
        s.checkpoints.erase(std::remove_if(s.checkpoints.begin(), s.checkpoints.end(),
            [keep](const checkpoint & c) { return c.n_tokens > keep; }), s.checkpoints.end());
        return keep;
    }
    llama_memory_clear(mem, true);
    s.checkpoints.clear();
    return 0;
}

std::vector<llama_token> tokenize(const session & s, const common_chat_prompt & prompt) {
    std::vector<llama_token> out;
    for (const auto & part : prompt.parts) {
        auto t = common_tokenize(s.vocab, part.text, false, !part.is_input());
        out.insert(out.end(), t.begin(), t.end());
    }
    return out;
}

common_chat_templates_inputs chat_inputs(const std::string & messages, const std::string & tools, bool think, bool add_generation_prompt) {
    common_chat_templates_inputs in;
    in.messages = common_chat_msgs_parse_oaicompat(common_json::parse(messages));
    if (!tools.empty()) in.tools = common_chat_tools_parse_oaicompat(common_json::parse(tools));
    in.enable_thinking = think;
    in.reasoning_format = COMMON_REASONING_FORMAT_DEEPSEEK;
    in.add_generation_prompt = add_generation_prompt;
    in.use_jinja = true;
    return in;
}

// where the last user message starts, the part the next turn shares.
// found by rendering it again with other content: qwen's template
// throws on a prompt with no user turn, so the head can't be rendered alone
size_t anchor_tokens(const session & s, const std::string & messages, const std::string & tools, bool think,
                     bool add_generation_prompt, const std::vector<llama_token> & full) {
    auto parsed = common_json::parse(messages);
    int last_user = -1;
    for (size_t i = 0; i < parsed.size(); i++) {
        if (parsed[i].value<std::string>("role", "") == "user") last_user = (int) i;
    }
    if (last_user < 0) return 0;
    auto other = common_json::array();
    for (size_t i = 0; i < parsed.size(); i++) {
        if ((int) i != last_user) { other.push_back(parsed[i]); continue; }
        auto m = common_json::object();
        m["role"] = "user";
        m["content"] = parsed[i].value<std::string>("content", "") == "#" ? "@" : "#";
        other.push_back(m);
    }
    auto in = chat_inputs(other.dump(), tools, think, add_generation_prompt);
    auto alt = tokenize(s, common_chat_templates_apply(s.templates.get(), in).prompt);
    size_t n = 0;
    while (n < alt.size() && n < full.size() && alt[n] == full[n]) n++;
    return n;
}

} // namespace

extern "C" {

JNIEXPORT jbyteArray JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_devices(JNIEnv * env, jobject) {
    load_backends();
    auto out = common_json::array();
    for (size_t i = 0; i < ggml_backend_dev_count(); i++) {
        auto * dev = ggml_backend_dev_get(i);
        const auto type = ggml_backend_dev_type(dev);
        if (type == GGML_BACKEND_DEVICE_TYPE_ACCEL) continue;
        size_t free = 0, total = 0;
        ggml_backend_dev_memory(dev, &free, &total);
        auto * reg = ggml_backend_dev_backend_reg(dev);
        auto d = common_json::object();
        d["name"] = ggml_backend_dev_name(dev);
        d["backend"] = reg ? ggml_backend_reg_name(reg) : "";
        d["description"] = ggml_backend_dev_description(dev);
        d["gpu"] = type != GGML_BACKEND_DEVICE_TYPE_CPU;
        d["memory"] = (int64_t) total;
        out.push_back(d);
    }
    return to_bytes(env, out.dump());
}

JNIEXPORT jlong JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_open(JNIEnv * env, jobject, jstring jpath, jstring jdevice,
                                                       jint n_ctx, jint threads) {
    load_backends();
    auto s = std::make_unique<session>();
    const std::string path = to_std(env, jpath);
    const std::string device = to_std(env, jdevice);

    auto mp = llama_model_default_params();
    // one device, all layers. a CPU/GPU split was slower than either
    // alone on every phone we tried, unified memory or not
    ggml_backend_dev_t devices[2] = {nullptr, nullptr};
    if (!device.empty()) {
        devices[0] = device_named(device);
        if (!devices[0]) { throw_java(env, "no such device: " + device); return 0; }
        mp.n_gpu_layers = -1;
    } else {
        mp.n_gpu_layers = 0;
    }
    mp.devices = devices;
    mp.split_mode = LLAMA_SPLIT_MODE_NONE;

    s->model = llama_model_load_from_file(path.c_str(), mp);
    if (!s->model) { throw_java(env, "model load failed: " + path); return 0; }

    auto cp = llama_context_default_params();
    cp.n_ctx = (uint32_t) n_ctx;
    cp.n_batch = (uint32_t) s->n_batch;
    cp.n_ubatch = (uint32_t) s->n_batch;
    cp.n_seq_max = 1;
    cp.n_threads = threads;
    cp.n_threads_batch = threads;
    cp.no_perf = true;
    s->ctx = llama_init_from_model(s->model, cp);
    if (!s->ctx) { throw_java(env, "context init failed"); return 0; }
    s->vocab = llama_model_get_vocab(s->model);
    s->templates = common_chat_templates_init(s->model, "");
    return reinterpret_cast<jlong>(s.release());
}

JNIEXPORT void JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_close(JNIEnv *, jobject, jlong handle) {
    delete reinterpret_cast<session *>(handle);
}

JNIEXPORT void JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_setThreads(JNIEnv *, jobject, jlong handle, jint threads) {
    auto * s = reinterpret_cast<session *>(handle);
    std::lock_guard<std::mutex> guard(s->lock);
    llama_set_n_threads(s->ctx, threads, threads);
}

JNIEXPORT void JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_cancel(JNIEnv *, jobject, jlong handle) {
    reinterpret_cast<session *>(handle)->stop.store(true);
}

// sink.onDelta(kind, bytes): 0 text, 1 thought, 2 tool call {"name","arguments"}.
// max_tokens 0 only prefills, up to the last user turn (warm and prime)
JNIEXPORT jbyteArray JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_turn(JNIEnv * env, jobject, jlong handle, jbyteArray jmessages,
                                                       jbyteArray jtools, jboolean think, jboolean add_generation_prompt,
                                                       jint max_tokens, jfloat temperature, jobject sink) {
    auto & s = *reinterpret_cast<session *>(handle);
    std::lock_guard<std::mutex> guard(s.lock);
    s.stop.store(false);
    jmethodID on_delta = env->GetMethodID(env->GetObjectClass(sink), "onDelta", "(I[B)V");
    const auto started = clock_type::now();
    try {
        const std::string messages = from_bytes(env, jmessages);
        const std::string tools = from_bytes(env, jtools);
        auto inputs = chat_inputs(messages, tools, think, add_generation_prompt);
        common_chat_session chat(s.templates.get(), s.vocab, inputs);
        auto tokens = tokenize(s, chat.prompt());
        if (tokens.empty()) { throw_java(env, "empty prompt"); return nullptr; }
        if (tokens.size() + (size_t) max_tokens > llama_n_ctx(s.ctx)) {
            throw_java(env, "prompt too long: " + std::to_string(tokens.size()) + " tokens");
            return nullptr;
        }

        size_t anchor = 0;
        try {
            anchor = anchor_tokens(s, messages, tools, think, add_generation_prompt, tokens);
        } catch (const std::exception & e) {
            LOGW("no anchor: %s", e.what());
        }
        if (max_tokens == 0 && anchor > 0) tokens.resize(anchor);

        const size_t hit = reuse_prefix(s, tokens);
        size_t reused = hit;
        s.cached.resize(reused);
        if (anchor >= reused && anchor > 0) {
            if (!decode_tokens(s, tokens, reused, anchor)) throw std::runtime_error("decode failed");
            save_checkpoint(s, anchor);
            reused = anchor;
        }
        if (!decode_tokens(s, tokens, reused, tokens.size())) {
            if (s.stop.load()) { llama_memory_clear(llama_get_memory(s.ctx), true); s.cached.clear(); s.checkpoints.clear(); return nullptr; }
            throw std::runtime_error("decode failed");
        }
        s.cached = tokens;
        const double prefill_s = seconds_since(started);

        common_params_sampling sp;
        sp.temp = temperature;
        sp.top_k = 64;
        sp.top_p = 0.95f;
        sp.min_p = 0.0f;
        chat.apply_sampling(sp);
        std::unique_ptr<common_sampler, common_sampler_deleter> sampler(common_sampler_init(s.model, sp));

        const auto decode_started = clock_type::now();
        int generated = 0;
        common_chat_msg previous;
        auto emit = [&](const common_chat_msg & msg) {
            for (const auto & diff : common_chat_msg_diff::compute_diffs(previous, msg)) {
                if (!diff.reasoning_content_delta.empty()) {
                    jbyteArray b = to_bytes(env, diff.reasoning_content_delta);
                    env->CallVoidMethod(sink, on_delta, 1, b);
                    env->DeleteLocalRef(b);
                }
                if (!diff.content_delta.empty()) {
                    jbyteArray b = to_bytes(env, diff.content_delta);
                    env->CallVoidMethod(sink, on_delta, 0, b);
                    env->DeleteLocalRef(b);
                }
            }
            previous = msg;
        };

        while (generated < max_tokens && !s.stop.load()) {
            const llama_token tok = common_sampler_sample(sampler.get(), s.ctx, -1);
            common_sampler_accept(sampler.get(), tok, true);
            if (llama_vocab_is_eog(s.vocab, tok)) break;
            generated++;
            common_chat_input chunk;
            chunk.append(common_token_to_piece(s.ctx, tok, true), tok);
            emit(chat.feed(chunk));
            if (env->ExceptionCheck()) return nullptr;
            s.cached.push_back(tok);
            llama_batch batch = llama_batch_get_one(const_cast<llama_token *>(&s.cached.back()), 1);
            if (llama_decode(s.ctx, batch) != 0) throw std::runtime_error("decode failed");
        }
        const double decode_s = seconds_since(decode_started);

        if (max_tokens > 0) {
            const auto & done = chat.finish();
            emit(done);
            for (const auto & call : done.tool_calls) {
                auto c = common_json::object();
                c["name"] = call.name;
                c["arguments"] = call.arguments;
                jbyteArray b = to_bytes(env, c.dump());
                env->CallVoidMethod(sink, on_delta, 2, b);
                env->DeleteLocalRef(b);
                if (env->ExceptionCheck()) return nullptr;
            }
        }

        auto stats = common_json::object();
        stats["prompt_tokens"] = (int64_t) tokens.size();
        stats["cached_tokens"] = (int64_t) hit;
        stats["prefill_s"] = prefill_s;
        stats["decode_tokens"] = generated;
        stats["decode_s"] = decode_s;
        stats["cancelled"] = s.stop.load();
        return to_bytes(env, stats.dump());
    } catch (const std::exception & e) {
        llama_memory_clear(llama_get_memory(s.ctx), true);
        s.cached.clear();
        s.checkpoints.clear();
        throw_java(env, e.what());
        return nullptr;
    }
}

// synthetic tokens, same shape as llama-bench: one prefill of n_prompt,
// then n_gen single-token decodes. leaves the cache empty
JNIEXPORT jbyteArray JNICALL
Java_com_efficiencyx_junos_inference_LlamaNative_bench(JNIEnv * env, jobject, jlong handle, jint n_prompt, jint n_gen) {
    auto & s = *reinterpret_cast<session *>(handle);
    std::lock_guard<std::mutex> guard(s.lock);
    s.stop.store(false);
    auto * mem = llama_get_memory(s.ctx);
    llama_memory_clear(mem, true);
    s.cached.clear();
    s.checkpoints.clear();

    const int n_vocab = llama_vocab_n_tokens(s.vocab);
    std::vector<llama_token> prompt((size_t) n_prompt);
    for (int i = 0; i < n_prompt; i++) prompt[(size_t) i] = (llama_token) ((i * 7919 + 13) % n_vocab);

    // the first decode on a GPU compiles kernels, keep it out of the timing
    llama_token warm = prompt[0];
    llama_decode(s.ctx, llama_batch_get_one(&warm, 1));
    llama_synchronize(s.ctx);
    llama_memory_clear(mem, true);

    auto t = clock_type::now();
    const bool ok_prefill = decode_tokens(s, prompt, 0, prompt.size());
    llama_synchronize(s.ctx);
    const double prefill_s = seconds_since(t);

    t = clock_type::now();
    bool ok_decode = ok_prefill;
    llama_token tok = prompt.back();
    for (int i = 0; i < n_gen && ok_decode && !s.stop.load(); i++) {
        ok_decode = llama_decode(s.ctx, llama_batch_get_one(&tok, 1)) == 0;
        tok = (llama_token) ((tok + 1) % n_vocab);
    }
    llama_synchronize(s.ctx);
    const double decode_s = seconds_since(t);
    llama_memory_clear(mem, true);

    if (!ok_prefill || !ok_decode) { throw_java(env, s.stop.load() ? "cancelled" : "bench decode failed"); return nullptr; }
    auto r = common_json::object();
    r["prefill_tps"] = n_prompt / prefill_s;
    r["decode_tps"] = n_gen / decode_s;
    return to_bytes(env, r.dump());
}

} // extern "C"
