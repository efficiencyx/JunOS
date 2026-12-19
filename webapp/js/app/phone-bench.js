import { api, apiJson } from '../core/api.js?v=1';
import { t } from '../core/i18n.js?v=3';

const fmt = (n, d = 1) => Number(n).toFixed(d);

// "cpu:4" / "Vulkan0:4" / "gpu:4", the count is threads
function runName(backend) {
  const [device, threads] = String(backend).split(':');
  const name = device === 'cpu' || device === 'gpu' ? device.toUpperCase() : device;
  return threads ? t('settings.phoneBench.threads', '{name}, {threads} threads', { name, threads }) : name;
}

function describe(r) {
  const lines = (r.runs || []).map(run => {
    const name = runName(run.backend);
    if (run.error) return t('settings.phoneBench.failed', '{name}: failed ({err})', { name, err: run.error });
    return t('settings.phoneBench.line', '{name}: prefill {prefill} tok/s, decode {decode} tok/s', {
      name, prefill: fmt(run.prefill_tps, 0), decode: fmt(run.decode_tps),
    });
  });
  lines.push(t('settings.phoneBench.picked', 'Using {name} from now on.', { name: runName(`${r.picked}:${r.threads}`) }));
  return lines.join('\n');
}

export function init(modelSelect) {
  const row = document.getElementById('phoneBenchRow');
  const btn = document.getElementById('phoneBenchBtn');
  const out = document.getElementById('phoneBenchResult');
  if (!row || !btn || !out) return;
  row.hidden = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    out.textContent = t('settings.phoneBench.running', 'Testing... the GPU runs build their kernels first, give it a few minutes.');
    try {
      const r = await api('bench.php', { method: 'POST' });
      const j = await r.json();
      out.textContent = r.ok ? describe(j) : t('settings.phoneBench.error', 'Speed test failed: {err}', { err: j.error || r.status });
    } catch (e) {
      out.textContent = t('settings.phoneBench.error', 'Speed test failed: {err}', { err: e.message });
    } finally {
      btn.disabled = false;
    }
  });

  // on the phone the picker loads a different model file, not just a name in the request
  let active = modelSelect.value;
  modelSelect.addEventListener('change', async () => {
    const id = modelSelect.value;
    const name = modelSelect.selectedOptions[0]?.textContent || id;
    modelSelect.disabled = btn.disabled = true;
    out.textContent = t('settings.phoneBench.switching', 'Loading {name}...', { name });
    try {
      const r = await apiJson('models.php', { id });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      active = id;
      out.textContent = j.tuned ? '' : t('settings.phoneBench.untuned', '{name} has no speed test on this phone yet. Run it, or she stays on the CPU.', { name });
    } catch (e) {
      modelSelect.value = active;
      out.textContent = t('settings.phoneBench.switchFailed', "Couldn't load {name}: {err}", { name, err: e.message });
    } finally {
      modelSelect.disabled = btn.disabled = false;
    }
  });
}
