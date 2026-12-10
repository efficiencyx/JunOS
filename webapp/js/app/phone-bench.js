import { api } from '../core/api.js?v=1';
import { t } from '../core/i18n.js?v=3';

const fmt = (n, d = 1) => Number(n).toFixed(d);

function describe(r) {
  const lines = (r.runs || []).map(run => {
    const name = run.backend.toUpperCase();
    if (run.error) return t('settings.phoneBench.failed', '{name}: failed ({err})', { name, err: run.error });
    return t('settings.phoneBench.line', '{name}: prefill {prefill} tok/s, decode {decode} tok/s, load {load} s', {
      name, prefill: fmt(run.prefill_tps, 0), decode: fmt(run.decode_tps), load: fmt(run.load_s),
    });
  });
  lines.push(t('settings.phoneBench.picked', 'Using {name} from now on.', { name: String(r.picked).toUpperCase() }));
  return lines.join('\n');
}

export function init() {
  const row = document.getElementById('phoneBenchRow');
  const btn = document.getElementById('phoneBenchBtn');
  const out = document.getElementById('phoneBenchResult');
  if (!row || !btn || !out) return;
  row.hidden = false;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    out.textContent = t('settings.phoneBench.running', 'Testing... the GPU run builds its kernels first, give it a minute.');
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
}
