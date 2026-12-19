import * as Prefs from '../core/prefs.js?v=13';
import * as Auth from '../core/auth.js?v=1';
import { t } from '../core/i18n.js?v=3';

const authScreen = document.getElementById('authScreen');
const authTabLogin = document.getElementById('authTabLogin');
const authTabSignup = document.getElementById('authTabSignup');
const authFormLogin = document.getElementById('authFormLogin');
const authFormSignup = document.getElementById('authFormSignup');
const authFormRecover = document.getElementById('authFormRecover');
const authRecoveryCode = document.getElementById('authRecoveryCode');
const signOutBtn = document.getElementById('signOutBtn');

export function showAuthScreen() {
  if (authScreen) authScreen.hidden = false;
  const bo = document.getElementById('bootOverlay');
  if (bo) {
    bo.setAttribute('data-ready', '1');
    bo.setAttribute('aria-hidden', 'true');
  }
  showLoginNotice();
  revealRegKeyField();
}

const OS_NAMES = { mac: 'macOS', windows: 'Windows', linux: 'Linux' };
const NOTICE_SEEN = 'auth.notice.v1';

// it dresses up as the OS terminal and people DO type their real windows password
function showLoginNotice() {
  const box = document.getElementById('authNotice');
  if (!box) return;
  try { if (localStorage.getItem(NOTICE_SEEN) === '1') return; } catch (e) { return; }
  const os = OS_NAMES[box.querySelector('.auth-term')?.dataset.os] || OS_NAMES.linux;
  document.getElementById('authNoticeTitle').textContent = t('auth.notice.title', 'Not your {os} login', { os });
  document.getElementById('authNoticeBody').textContent = t('auth.notice.body', 'This screen only looks like {os}. The account you make here lives on this JunOS install and nowhere else, so pick any email and password. Never your real {os} one.', { os });
  box.hidden = false;
  const ok = document.getElementById('authNoticeOk');
  ok.focus();
  ok.addEventListener('click', () => {
    try { localStorage.setItem(NOTICE_SEEN, '1'); } catch (e) {}
    box.hidden = true;
    document.getElementById('loginEmail')?.focus();
  }, { once: true });
}

const START_WAIT_MS = 90000;
const notUpYet = (r) => r.status === 502 || r.status === 503 || r.status === 504;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function serverUp() {
  try { return !notUpYet(await fetch('/api/auth.php?action=signup_info', { credentials: 'same-origin' })); }
  catch (e) { return false; }
}

// first run restarts the stack, ~a minute of 502s or nothing.
// polls a cheap GET, retrying the login itself eats its rate limit
async function whenUp(call, errorId) {
  try {
    const r = await call();
    if (!notUpYet(r)) return r;
  } catch (e) {}
  setAuthError(errorId, t('auth.starting', 'Still starting up, hang on...'));
  const until = Date.now() + START_WAIT_MS;
  while (!(await serverUp())) {
    if (Date.now() > until) throw new Error('server never came up');
    await sleep(2000);
  }
  setAuthError(errorId, '');
  return call();
}

// a server with no key set never mentions one, so the field only
// shows up where it's actually needed. if the probe fails we
// leave it hidden and let the signup call come back with
// registration_closed.
async function revealRegKeyField() {
  const field = document.getElementById('signupRegKeyField');
  if (!field) return;
  try {
    const r = await whenUp(() => fetch('/api/auth.php?action=signup_info', { credentials: 'same-origin' }), 'loginError');
    if (!r.ok) return;
    const info = await r.json();
    if (info && info.registration_key_required) field.hidden = false;
  } catch {}
}

if (authTabLogin && authTabSignup) {
  authTabLogin.addEventListener('click', () => {
    authTabLogin.classList.add('active');
    authTabLogin.setAttribute('aria-selected', 'true');
    authTabSignup.classList.remove('active');
    authTabSignup.setAttribute('aria-selected', 'false');
    authFormLogin.hidden = false;
    authFormSignup.hidden = true;
  });
  authTabSignup.addEventListener('click', () => {
    authTabSignup.classList.add('active');
    authTabSignup.setAttribute('aria-selected', 'true');
    authTabLogin.classList.remove('active');
    authTabLogin.setAttribute('aria-selected', 'false');
    authFormSignup.hidden = false;
    authFormLogin.hidden = true;
  });
}

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PASSWORD_TOO_SHORT = t('auth.err.short', 'Password must be at least 8 characters.');

function setAuthError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (msg) { el.textContent = msg; el.hidden = false; }
  else { el.hidden = true; el.textContent = ''; }
}

// the recovery code comes back exactly once, on signup and on the
// first login of an account that predates encrypted rows. the
// reload that would normally follow waits until he says he saved it.
function showRecoveryCode(code) {
  if (!authRecoveryCode || !code) { location.reload(); return; }
  document.getElementById('authRecoveryCodeValue').textContent = code;
  for (const el of [authFormLogin, authFormSignup, authFormRecover]) if (el) el.hidden = true;
  const tabs = document.querySelector('.auth-tabs');
  if (tabs) tabs.style.display = 'none';
  authRecoveryCode.hidden = false;
}
document.getElementById('authRecoveryDone')?.addEventListener('click', () => location.reload());
document.getElementById('authRecoveryCopy')?.addEventListener('click', async (e) => {
  const code = document.getElementById('authRecoveryCodeValue');
  try {
    await navigator.clipboard.writeText(code.textContent);
    e.target.textContent = t('auth.code.copied', 'copied');
  } catch {
    // no clipboard API over plain http on the LAN, select it so ctrl+c works
    getSelection().selectAllChildren(code);
  }
});

document.getElementById('authShowRecover')?.addEventListener('click', () => {
  authFormLogin.hidden = true;
  authFormRecover.hidden = false;
});
document.getElementById('authHideRecover')?.addEventListener('click', () => {
  authFormRecover.hidden = true;
  authFormLogin.hidden = false;
});

if (authFormRecover) {
  authFormRecover.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('recoverError', '');
    const email = document.getElementById('recoverEmail').value.trim();
    const code = document.getElementById('recoverCode').value.trim();
    const password = document.getElementById('recoverPassword').value;
    if (!EMAIL_SHAPE.test(email)) return setAuthError('recoverError', t('auth.err.email', 'Invalid email address.'));
    if (!code) return setAuthError('recoverError', t('auth.err.code', 'Enter your recovery code.'));
    if (password.length < 8) return setAuthError('recoverError', PASSWORD_TOO_SHORT);
    const btn = document.getElementById('recoverBtn');
    btn.disabled = true;
    try {
      const r = await whenUp(() => Auth.recover(email, code, password), 'recoverError');
      if (r.ok) { location.reload(); return; }
      const j = await r.json().catch(() => ({}));
      const msgs = { invalid_recovery_code: t('auth.err.codeMismatch', 'That email and recovery code do not match.'), password_too_short: t('auth.err.short', 'Password must be at least 8 characters.'), rate_limit_exceeded: t('auth.err.rateHour', 'Too many attempts - try again in an hour.') };
      setAuthError('recoverError', msgs[j.error] || t('auth.err.recover', 'Recovery failed.'));
    } catch { setAuthError('recoverError', t('common.networkError', 'Network error.')); }
    btn.disabled = false;
  });
}

if (authFormLogin) {
  authFormLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('loginError', '');
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) return setAuthError('loginError', t('auth.err.missing', 'Enter your email and password.'));
    const btn = document.getElementById('loginBtn');
    btn.disabled = true;
    try {
      const r = await whenUp(() => Auth.login(email, password), 'loginError');
      const j = await r.json().catch(() => ({}));
      if (r.ok) { j.recovery_code ? showRecoveryCode(j.recovery_code) : location.reload(); return; }
      const msgs = { invalid_credentials: t('auth.err.credentials', 'Wrong email or password.'), rate_limit_exceeded: t('auth.err.rateMinute', 'Too many attempts - wait a minute.'), data_key_unavailable: t('auth.err.dataKey', 'Your data key would not open. Use your recovery code.') };
      setAuthError('loginError', msgs[j.error] || t('auth.err.login', 'Login failed.'));
    } catch { setAuthError('loginError', t('common.networkError', 'Network error.')); }
    btn.disabled = false;
  });
}

if (authFormSignup) {
  authFormSignup.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('signupError', '');
    const email = document.getElementById('signupEmail').value.trim();
    const password = document.getElementById('signupPassword').value;
    const adultConsent = document.getElementById('signupAdult').checked;
    const regKey = (document.getElementById('signupRegKey')?.value || '').trim();
    if (!EMAIL_SHAPE.test(email)) return setAuthError('signupError', t('auth.err.email', 'Invalid email address.'));
    if (password.length < 8) return setAuthError('signupError', PASSWORD_TOO_SHORT);
    if (!adultConsent) return setAuthError('signupError', t('auth.err.adult', 'You must confirm you are 18 or older.'));
    const btn = document.getElementById('signupBtn');
    btn.disabled = true;
    try {
      const r = await whenUp(() => Auth.signup(email, password, adultConsent, regKey), 'signupError');
      const j = await r.json().catch(() => ({}));
      if (r.ok) { Prefs.clearLocal({ keep: ['ui.lang'] }); showRecoveryCode(j.recovery_code); return; }
      const msgs = { email_taken: t('auth.err.taken', 'That email is already registered.'), invalid_email: t('auth.err.email', 'Invalid email address.'), password_too_short: t('auth.err.short', 'Password must be at least 8 characters.'), adult_consent_required: t('auth.err.adult', 'You must confirm you are 18 or older.'), registration_closed: t('auth.err.closed', 'Sign-ups on this server need a registration key.'), invalid_registration_key: t('auth.err.regKey', 'Wrong registration key.'), rate_limit_exceeded: t('auth.err.rateMinute', 'Too many attempts - wait a minute.') };
      if (j.error === 'registration_closed') {
        const field = document.getElementById('signupRegKeyField');
        if (field) field.hidden = false;
      }
      setAuthError('signupError', msgs[j.error] || t('auth.err.signup', 'Sign up failed.'));
    } catch { setAuthError('signupError', t('common.networkError', 'Network error.')); }
    btn.disabled = false;
  });
}

if (signOutBtn) {
  signOutBtn.addEventListener('click', async () => {
    Prefs.clearLocal();
    await Auth.logout();
    location.reload();
  });
}
