import { currentConversationId, messages, setCurrentConversationId, stopActiveStream } from './session.js?v=1';
import { appendMsg, renderMarkdown, scrollToLatest, updateEmptyState } from './messages.js?v=35';
import { dropDraft, useDraftFor } from './composer.js?v=3';
import { addReplyActions, discardActiveResponse } from './chat.js?v=94';
import { setConversationTitle } from './face-bubble.js?v=106';
import { announceMobileReply, faceBubble, hideFaceBubble, latestAssistantReply, scheduleFaceBubbleHide, setLatestAssistantReply, showFaceBubble } from './face-bubble.js?v=106';
import { IDLE_AFTER_JOIN_MS, cancelAutoReset, reportActivity, resetIdleNudge, scheduleIdleNudge } from './consolidation.js?v=167';
import { chatInput, conversationSidebar, messagesEl, mobileConversationTitle, mobileMenuBtn, narrowSidebarQuery, reloadPromptBtn, resetLive2DBtn, sidebarBackdrop, sidebarBackground } from './dom.js?v=77';
import { logAction } from './logging.js?v=78';
import { makeStreamBuffer } from './stream-filters.js?v=126';
import { escapeHtml, phoneMode } from '../core/util.js?v=1';
import * as Names from '../core/names.js?v=1';
import * as ui from '../core/ui.js?v=13';
import * as History from './history.js?v=2';
import * as TTS from '../voice/tts.js?v=159';
import * as Live2D from '../live2d/live2d.js?v=96';
import { t } from '../core/i18n.js?v=3';

const conversationTitles = new Map();
let sidebarRefreshGeneration = 0;
let conversationLoadGeneration = 0;
let shownConversations = 0;
export async function refreshSidebar() {
  const ul = document.getElementById('conversationList');
  if (!ul) return;
  const refreshGeneration = ++sidebarRefreshGeneration;
  const convs = [];
  try {
    let page;
    do {
      page = await History.list(convs[convs.length - 1]);
      convs.push(...page);
    } while (page.length >= History.PAGE && convs.length < shownConversations);
  } catch (e) { return; }
  if (refreshGeneration !== sidebarRefreshGeneration) return;
  ul.innerHTML = '';
  conversationTitles.clear();
  for (const c of convs) ul.appendChild(conversationItem(c));
  shownConversations = convs.length;
  if (convs.length % History.PAGE === 0 && convs.length) ul.appendChild(loadOlderItem(ul, convs[convs.length - 1]));
  if (currentConversationId != null) setConversationTitle(conversationTitles.get(currentConversationId));
}

function loadOlderItem(ul, last) {
  const li = document.createElement('li');
  li.className = 'conv-more';
  li.innerHTML = `<button class="sidebar-item" type="button"><span>${escapeHtml(t('sidebar.older', 'Load older'))}</span></button>`;
  const btn = li.querySelector('button');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const refreshGeneration = sidebarRefreshGeneration;
    let page;
    try { page = await History.list(last); } catch (e) {
      ui.toast(t('sidebar.err.older', 'Failed to load older chats: {err}', { err: e.message }), 'error');
      btn.disabled = false;
      return;
    }
    if (refreshGeneration !== sidebarRefreshGeneration) return;
    li.remove();
    for (const c of page) ul.appendChild(conversationItem(c));
    shownConversations += page.length;
    if (page.length >= History.PAGE) ul.appendChild(loadOlderItem(ul, page[page.length - 1]));
  });
  return li;
}

function conversationItem(c) {
  const li = document.createElement('li');
  li.className = 'conv-item' + (c.id === currentConversationId ? ' active' : '');
  li.dataset.id = String(c.id);
  const title = c.title || t('chat.newConversation', 'New conversation');
  conversationTitles.set(c.id, title);
  li.innerHTML = `<button class="conv-open" type="button"><span class="conv-title">${escapeHtml(title)}</span></button>`
    + `<button class="conv-rename" type="button" title="${escapeHtml(t('sidebar.rename', 'Rename conversation'))}" aria-label="${escapeHtml(t('sidebar.rename', 'Rename conversation'))}">`
    + `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="M15 5l4 4"/></svg>`
    + `</button>`
    + `<button class="conv-delete" type="button" title="${escapeHtml(t('sidebar.delete', 'Delete conversation'))}" aria-label="${escapeHtml(t('sidebar.delete', 'Delete conversation'))}">`
    + `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>`
    + `</button>`;
  const openBtn = li.querySelector('.conv-open');
  if (c.id === currentConversationId) openBtn.setAttribute('aria-current', 'page');
  openBtn.addEventListener('click', () => {
    setSidebarOpen(false);
    loadConversation(c.id);
  });
  li.querySelector('.conv-rename').addEventListener('click', (e) => {
    e.stopPropagation();
    startRename(li, c.id);
  });
  li.querySelector('.conv-delete').addEventListener('click', (e) => {
    e.stopPropagation();
    deleteConversation(c.id, title);
  });
  return li;
}

const searchBtn = document.getElementById('searchChatsBtn');
const searchInput = document.getElementById('chatSearch');
const searchResults = document.getElementById('chatSearchResults');
let searchTimer = 0;
let searchGeneration = 0;

function searchTerms(q) {
  return [...new Set((q.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []))];
}

function markTerms(text, terms) {
  if (!terms.length) return escapeHtml(text);
  const re = new RegExp(`(${terms.join('|')})`, 'giu');
  return text.split(re).map((part, i) => i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part)).join('');
}

function setSearching(on) {
  searchInput.hidden = !on;
  searchResults.hidden = !on;
  document.getElementById('conversationList').hidden = on;
  document.getElementById('recentLabel').hidden = on;
  if (!on) {
    searchInput.value = '';
    searchResults.innerHTML = '';
    searchGeneration++;
  }
}

async function runSearch() {
  const q = searchInput.value.trim();
  const generation = ++searchGeneration;
  if (q.length < 2) { searchResults.innerHTML = ''; return; }
  let hits;
  try { hits = await History.search(q); } catch (e) { return; }
  if (generation !== searchGeneration) return;
  const terms = searchTerms(q);
  searchResults.innerHTML = '';
  if (!hits.length) {
    searchResults.innerHTML = `<li class="conv-empty">${escapeHtml(t('sidebar.noMatch', 'Nothing matches.'))}</li>`;
    return;
  }
  for (const hit of hits) {
    const li = document.createElement('li');
    li.className = 'conv-item hit' + (hit.id === currentConversationId ? ' active' : '');
    const title = hit.title || t('chat.newConversation', 'New conversation');
    conversationTitles.set(hit.id, title);
    li.innerHTML = `<button class="conv-open" type="button"><span class="conv-title">${markTerms(title, terms)}</span>`
      + (hit.snippet ? `<span class="conv-snippet">${markTerms(Names.apply(hit.snippet), terms)}</span>` : '')
      + `</button>`;
    li.querySelector('.conv-open').addEventListener('click', () => {
      conversationTitles.set(hit.id, title);
      setSidebarOpen(false);
      loadConversation(hit.id, { terms });
    });
    searchResults.appendChild(li);
  }
}

if (searchBtn && searchInput && searchResults) {
  searchBtn.addEventListener('click', () => {
    if (!narrowSidebarQuery.matches && document.querySelector('.app-main.sidebar-collapsed')) document.getElementById('expandSidebarBtn')?.click();
    if (searchInput.hidden) setSearching(true);
    searchInput.focus();
  });
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 250);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    setSearching(false);
    searchBtn.focus();
  });
}

function startRename(li, id) {
  const titleSpan = li.querySelector('.conv-title');
  if (!titleSpan) return;
  const oldTitle = conversationTitles.get(id) ?? titleSpan.textContent;

  const input = document.createElement('input');
  input.className = 'conv-title-input';
  input.type = 'text';
  input.value = oldTitle;
  titleSpan.replaceWith(input);
  input.focus();
  input.select();

  let settled = false;
  const restore = (text) => {
    const span = document.createElement('span');
    span.className = 'conv-title';
    span.textContent = text;
    input.replaceWith(span);
  };

  const commit = async () => {
    if (settled) return;
    settled = true;
    const next = input.value.trim();
    if (!next || next === oldTitle) {
      restore(oldTitle);
      return;
    }
    try {
      await History.rename(id, next);
      conversationTitles.set(id, next);
      restore(next);
      if (id === currentConversationId) setConversationTitle(next);
    } catch (e) {
      ui.toast(t('sidebar.err.rename', 'Failed to rename conversation: {err}', { err: e.message }), 'error');
      restore(oldTitle);
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      settled = true;
      restore(oldTitle);
    }
  });
  input.addEventListener('blur', commit);
}

async function deleteConversation(id, title) {
  const ok = await ui.confirm({
    title: t('sidebar.deleteChat', 'Delete chat'),
    message: t('sidebar.deleteConfirm', 'Do you want to delete {name}\'s memory of "{title}"?', { name: Names.getBot(), title }),
    confirmLabel: t('ui.holdDelete', 'Hold to delete'),
    cancelLabel: t('common.cancel', 'Cancel'),
    hold: true,
    holdMs: 500,
  });
  if (!ok) return;
  if (id === currentConversationId) {
    discardActiveResponse();
    conversationLoadGeneration++;
  }
  try {
    await History.delete(id);
    dropDraft(id);
    if (id === currentConversationId) {
      const convs = await History.list();
      if (convs.length > 0) {
        await refreshSidebar();
        await loadConversation(convs[0].id);
      } else {
        const { id: newId } = await History.create();
        await refreshSidebar();
        await loadConversation(newId);
      }
    } else {
      await refreshSidebar();
    }
  } catch (e) {
    ui.toast(t('sidebar.err.delete', 'Failed to delete conversation: {err}', { err: e.message }), 'error');
  }
}

function markSidebarActive(id) {
  document.querySelectorAll('#conversationList .conv-item').forEach(el => {
    const active = Number(el.dataset.id) === id;
    el.classList.toggle('active', active);
    const openBtn = el.querySelector('.conv-open');
    if (!openBtn) return;
    if (active) openBtn.setAttribute('aria-current', 'page');
    else openBtn.removeAttribute('aria-current');
  });
}

export async function loadConversation(id, find = null) {
  discardActiveResponse();
  const loadGeneration = ++conversationLoadGeneration;
  setCurrentConversationId(id);
  useDraftFor(id);
  cancelAutoReset();
  hideFaceBubble();
  setLatestAssistantReply('');
  setConversationTitle(conversationTitles.get(id));
  resetIdleNudge();
  reportActivity();
  TTS.stop();
  messages.length = 0;
  messagesEl.innerHTML = '';
  updateEmptyState();
  Live2D.resetIdle();
  Live2D.startIdle();
  markSidebarActive(id);
  scheduleIdleNudge(IDLE_AFTER_JOIN_MS);
  try {
    const rows = await History.load(id);
    if (loadGeneration !== conversationLoadGeneration || currentConversationId !== id) return;
    let latest = '';
    let lastEl = null;
    for (const row of rows) {
      if (row.role === 'user') {
        appendMsg('user', Names.apply(row.content)).dataset.id = row.id;
        lastEl = null;
        messages.push({ role: 'user', content: row.content });
      } else if (row.role === 'assistant') {
        const el = appendMsg('assistant', '');
        el.dataset.id = row.id;
        let visible = '';
        const sb = makeStreamBuffer(clean => { visible += clean; });
        sb.push(row.content);
        sb.flush();
        const shown = Names.apply(visible);
        el.innerHTML = renderMarkdown(shown);
        latest = shown;
        lastEl = shown.trim() ? el : null;
        if (!lastEl) el.remove();
        messages.push({ role: 'assistant', content: visible });
      }
    }
    setLatestAssistantReply(latest);
    if (lastEl) addReplyActions(lastEl);
    setConversationTitle(conversationTitles.get(id));
    if (find) scrollToMatch(find);
    else scrollToLatest();
  } catch (e) {
    if (loadGeneration !== conversationLoadGeneration || currentConversationId !== id) return;
    ui.toast(t('sidebar.err.load', 'Failed to load conversation: {err}', { err: e.message }), 'error');
  }
}

function scrollToMatch({ terms, messageId }) {
  const hit = [...messagesEl.children].reverse().find(el => {
    if (messageId) return el.dataset.id === String(messageId);
    const text = el.textContent.toLowerCase();
    return terms.every(t => text.includes(t));
  });
  if (!hit) return;
  hit.scrollIntoView({ block: 'center' });
  if (messageId) hit.classList.add('found');
}

let sidebarOpener = null;

function openSearch() {
  if (narrowSidebarQuery.matches) setSidebarOpen(true);
  searchBtn?.click();
}

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openSearch();
    return;
  }
  if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    newChatBtn?.click();
    return;
  }
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  if (document.body.classList.contains('sidebar-open')) {
    setSidebarOpen(false);
    return;
  }
  const d = document.getElementById('settingsDrawer');
  if (d && d.classList.contains('open')) {
    ui.toggleDrawer(false);
    return;
  }
  if (stopActiveStream && document.activeElement === chatInput) stopActiveStream();
});

export function setSidebarOpen(open) {
  if (!conversationSidebar || !sidebarBackdrop || !mobileMenuBtn) return;
  open = !!open && narrowSidebarQuery.matches;
  const wasOpen = document.body.classList.contains('sidebar-open');
  if (open && !wasOpen) sidebarOpener = document.activeElement;
  document.body.classList.toggle('sidebar-open', open);
  conversationSidebar.classList.toggle('mobile-open', open);
  sidebarBackdrop.classList.toggle('open', open);
  sidebarBackdrop.setAttribute('aria-hidden', String(!open));
  mobileMenuBtn.setAttribute('aria-expanded', String(open));
  mobileMenuBtn.setAttribute('aria-label', open ? t('header.closeConversations', 'Close conversations') : t('header.openConversations', 'Open conversations'));
  [...sidebarBackground, document.getElementById('toasts'), document.getElementById('devHud')]
    .filter(Boolean).forEach(element => {
    element.inert = open;
    if (open) element.setAttribute('aria-hidden', 'true');
    else element.removeAttribute('aria-hidden');
  });
  if (narrowSidebarQuery.matches) {
    conversationSidebar.setAttribute('aria-hidden', String(!open));
    conversationSidebar.inert = !open;
  } else {
    conversationSidebar.removeAttribute('aria-hidden');
    conversationSidebar.inert = false;
  }
  if (open) {
    const first = conversationSidebar.querySelector('button:not([disabled]), [href]');
    if (first) first.focus();
  } else if (wasOpen && sidebarOpener && sidebarOpener.focus && document.contains(sidebarOpener)) {
    sidebarOpener.focus();
    sidebarOpener = null;
  }
}

function syncSidebarLayout() {
  setSidebarOpen(false);
  if (!narrowSidebarQuery.matches && conversationSidebar) {
    conversationSidebar.removeAttribute('aria-hidden');
    conversationSidebar.inert = false;
  }
}

if (mobileMenuBtn) mobileMenuBtn.addEventListener('click', () => setSidebarOpen(true));
if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
if (mobileConversationTitle) {
  mobileConversationTitle.addEventListener('click', (event) => {
    if (!phoneMode() || !latestAssistantReply) return;
    showFaceBubble(renderMarkdown(latestAssistantReply), 'phone');
    announceMobileReply(latestAssistantReply);
    scheduleFaceBubbleHide(latestAssistantReply, 'phone');
    if (event.detail === 0) faceBubble.focus({ preventScroll: true });
  });
}
if (conversationSidebar) {
  conversationSidebar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('sidebar-open')) {
      e.preventDefault();
      setSidebarOpen(false);
      return;
    }
    if (e.key !== 'Tab' || !document.body.classList.contains('sidebar-open')) return;
    const focusable = [...conversationSidebar.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hidden && el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}
if (narrowSidebarQuery.addEventListener) narrowSidebarQuery.addEventListener('change', syncSidebarLayout);
else narrowSidebarQuery.addListener(syncSidebarLayout);
syncSidebarLayout();

const newChatBtn = document.getElementById('newChatBtn');
if (newChatBtn) {
  newChatBtn.addEventListener('click', async () => {
    reportActivity();
    setSidebarOpen(false);
    discardActiveResponse();
    const requestGeneration = ++conversationLoadGeneration;
    newChatBtn.disabled = true;
    try {
      const { id } = await History.create();
      await refreshSidebar();
      if (requestGeneration !== conversationLoadGeneration) return;
      await loadConversation(id);
    } catch (e) {
      if (requestGeneration !== conversationLoadGeneration) return;
      ui.toast(t('sidebar.err.create', 'Failed to create conversation: {err}', { err: e.message }), 'error');
    } finally {
      newChatBtn.disabled = false;
    }
  });
}

resetLive2DBtn.addEventListener('click', () => {
  cancelAutoReset();
  Live2D.resetIdle();
  Live2D.startIdle();
  Live2D.recenter();
  logAction('ok', '↺ reset pose');
});

reloadPromptBtn.addEventListener('click', () => {
  logAction('ok', 'system prompt will be reloaded on next send');
});
