import * as Live2D from '../live2d/live2d.js?v=94';
import { BODY_VARIANTS, CLOTHING_VARIANTS, COLOR_GROUPS, ITEMS, ITEM_COLOR_GROUPS, ITEM_VARIANTS, VARIANTS } from '../outfit/catalog.js?v=7';
import { fillTile, makeOptOrb, makeSwatch, makeTile, openTilePopup, syncOptionsPopup, wdMoveGhost, wdShowGhost } from './tiles.js?v=62';
import { state, variantState } from '../outfit/current.js?v=8';
import { itemThumb, variantThumb } from './tile-bake.js?v=50';
import { looksOpen, toggleLooks } from './looks.js?v=62';
import { reset, setItem } from '../outfit/apply.js?v=50';
import { wornDrawableMap, wornHitAt, wornLabel, wornRemove, wornWear } from './worn.js?v=51';
import { buildWardrobeSection, syncModTiles } from '../mods/section.js?v=62';
import { activate, playOutro } from './reactions.js?v=100';
import { refreshColorButtons } from './color-picker.js?v=62';
import { hooks } from '../outfit/hooks.js?v=1';
import { t } from '../core/i18n.js?v=3';

export let clearWornHover = null;

export let wdOverlay = null, wdTooltip = null, wdGhost = null;

let syncWornOnly = () => {};

function buildWardrobe() {
  const coarsePointer = matchMedia('(pointer: coarse)');
  wdOverlay = document.createElement('div');
  hooks.refresh = syncWardrobe;
  wdOverlay.className = 'wardrobe-overlay';
  wdOverlay.innerHTML = `<div class="wd-head">
      <div class="wd-titles"><span class="wd-hint"></span></div>
      <div class="wd-actions">
      <button class="ghost wd-looks" type="button" title="${t('shop.savedOutfits', 'Saved outfits')}">${t('shop.outfits', 'Outfits')}</button>
      <button class="ghost wd-reset" type="button" title="${t('shop.resetTitle', 'Restore the default outfit')}">${t('settings.reset.btn', 'Reset')}</button>
      <button class="ghost wd-close" type="button" aria-label="${t('shop.close', 'Close wardrobe')}" title="${t('common.close', 'Close')}">×</button></div></div>
    <div class="wd-main"><nav class="wd-rail" aria-label="${t('shop.sections', 'Wardrobe sections')}"></nav><div class="wd-body"></div></div>`;
  const hint = wdOverlay.querySelector('.wd-hint');
  const syncHint = () => {
    hint.textContent = coarsePointer.matches
      ? t('shop.hintTouchTile', 'Tap for options · hold and drag onto Jun to wear')
      : t('shop.hintTile', 'Click for options · drag onto Jun to wear');
  };
  syncHint();
  if (coarsePointer.addEventListener) coarsePointer.addEventListener('change', syncHint);
  else coarsePointer.addListener(syncHint);
  const body = wdOverlay.querySelector('.wd-body');
  const rail = wdOverlay.querySelector('.wd-rail');

  const navButton = (name, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wd-nav';
    b.textContent = name;
    b.addEventListener('click', onClick);
    rail.appendChild(b);
    return b;
  };

  // tiles taken off stay in the set (unticked) until you leave the
  // tab, otherwise the tile you just tapped vanishes under the popup
  let wornOnly = null;
  const wornScopes = [];
  const wornEmpty = document.createElement('p');
  wornEmpty.className = 'wd-worn-empty';
  wornEmpty.textContent = t('shop.nothingOn', 'Nothing on right now.');
  const setWornOnly = (on) => {
    wornOnly = on ? new Set() : null;
    syncWornOnly();
    syncNav();
    body.scrollTop = 0;
  };
  const wornNav = navButton(t('shop.wearing', 'Wearing'), () => setWornOnly(!wornOnly));
  syncWornOnly = () => {
    wdOverlay.classList.toggle('wd-worn-only', !!wornOnly);
    let any = false;
    for (const grid of body.querySelectorAll('.wd-grid')) {
      if (!wornScopes.some(scope => scope.contains(grid))) continue;
      let shown = 0;
      for (const tile of grid.querySelectorAll('.wd-tile')) {
        if (wornOnly && tile.classList.contains('on')) wornOnly.add(tile);
        tile.hidden = !!wornOnly && !wornOnly.has(tile);
        if (!tile.hidden) shown++;
      }
      grid.hidden = !!wornOnly && !shown;
      const modHead = grid.previousElementSibling;
      if (modHead && !modHead.classList.contains('wd-section')) modHead.style.display = grid.hidden ? 'none' : 'flex';
      any = any || shown > 0;
    }
    wornEmpty.hidden = !wornOnly || any;
  };

  const navTargets = [];
  const addNav = (name, el) => {
    const b = navButton(name, () => {
      if (wornOnly) setWornOnly(false);
      body.scrollTo({ top: el.offsetTop - 6, behavior: 'smooth' });
    });
    navTargets.push([el, b]);
  };
  const syncNav = () => {
    wornNav.classList.toggle('on', !!wornOnly);
    let active = navTargets.length && !wornOnly ? navTargets[0][1] : null;
    if (!wornOnly) for (const [el, b] of navTargets) if (el.offsetTop <= body.scrollTop + 90) active = b;
    for (const [, b] of navTargets) b.classList.toggle('on', b === active);
  };
  body.addEventListener('scroll', syncNav, { passive: true });

  const section = (name, sub) => {
    const t = document.createElement('div');
    t.className = sub ? 'wd-section wd-sub' : 'wd-section';
    const label = document.createElement('span');
    label.textContent = name;
    t.appendChild(label);
    body.appendChild(t);
    const grid = document.createElement('div');
    grid.className = 'wd-grid';
    body.appendChild(grid);
    return { title: t, grid };
  };
  const tileGroups = new Set(Object.values(ITEM_COLOR_GROUPS).flat());
  const studioKeys = COLOR_GROUPS.filter(g =>
    !tileGroups.has(g.key) &&
    Live2D.findDrawables(g.includes, g.excludes).length)
    .map(g => g.key);

  const makeVariantTile = (v, colorKeys) => {
    const tile = document.createElement('div');
    tile.className = 'wd-tile';
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', t('shop.choose', 'Choose {item}', { item: v.label.toLowerCase() }));
    const thumb = variantThumb(v, v.options[variantState[v.key] || 0]);
    fillTile(tile, thumb, v.label);
    tile.dataset.variantTile = v.key;
    tile.dataset.variantIndex = String(variantState[v.key] || 0);
    if (colorKeys && colorKeys.length) tile.appendChild(makeSwatch(colorKeys, v.label));
    const popupCfg = { title: v.label, colorKeys, variants: [v] };
    tile.appendChild(makeOptOrb(popupCfg));
    tile.addEventListener('click', () => openTilePopup(tile, popupCfg));
    tile.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openTilePopup(tile, popupCfg);
    });
    return tile;
  };

  for (const [sec, name] of [[undefined, t('shop.sec.clothing', 'Clothing')], ['makeup', t('shop.sec.makeup', 'Makeup')], ['body', t('shop.sec.body', 'Body')], ['hair', t('shop.sec.hair', 'Hair')]]) {
    const { title, grid } = section(name);
    addNav(name, title);
    if (sec === undefined) wornScopes.push(grid);
    for (const it of ITEMS.filter(x => x.section === sec)) {
      const colorKeys = ITEM_COLOR_GROUPS[it.key] || [];
      const popupCfg = {
        title: it.label,
        itemKey: it.key,
        colorKeys,
        variants: (ITEM_VARIANTS[it.key] || [])
          .map(k => VARIANTS.find(v => v.key === k)).filter(Boolean),
      };
      const tile = makeTile(it.label, itemThumb(it),
        () => setItem(it.key, true), colorKeys, popupCfg);
      tile.dataset.item = it.key;
      grid.appendChild(tile);
    }
    if (sec === undefined) {
      for (const key of CLOTHING_VARIANTS) {
        const v = VARIANTS.find(x => x.key === key);
        if (v) grid.appendChild(makeVariantTile(v, key === 'glasses_style' ? ['glasses_frame', 'glasses_lens', 'eyepatch'] : []));
      }
    }
    if (sec === 'body') {
      for (const key of BODY_VARIANTS) {
        const v = VARIANTS.find(x => x.key === key);
        if (v) grid.appendChild(makeVariantTile(v, key === 'hightech_skin' ? studioKeys : []));
      }
    }
  }

  const anchor = document.createElement('div');
  body.appendChild(anchor);
  buildWardrobeSection(body);
  const modTitle = anchor.nextElementSibling;
  anchor.remove();
  if (modTitle) addNav(t('shop.sec.mods', 'Mods'), modTitle);
  const modList = body.querySelector('[data-mod-list]');
  if (modList) wornScopes.push(modList);
  for (const scope of wornScopes) scope.classList.add('wd-worn-scope');
  wornEmpty.hidden = true;
  body.append(wornEmpty);
  syncNav();

  wdTooltip = document.createElement('div');
  wdTooltip.className = 'wd-tooltip';
  wdGhost = document.createElement('img');
  wdGhost.className = 'wd-ghost';
  document.body.append(wdOverlay, wdTooltip, wdGhost);

  wdOverlay.querySelector('.wd-close').addEventListener('click', closeWardrobe);
  wdOverlay.querySelector('.wd-reset').addEventListener('click', () => {
    if (window.confirm(t('shop.resetConfirm', 'Restore Jun\'s default outfit and colors?'))) reset();
  });

  wdOverlay.querySelector('.wd-looks').addEventListener('click', () => toggleLooks());

  clearWornHover = () => {
    setHoveredItem(null);
    wdTooltip.style.display = 'none';
  };

  let removeDrag = null;
  const beginRemoveDrag = (key, x, y) => {
    removeDrag = { key, x, y, removed: false };
    wdTooltip.style.display = 'none';
    setHoveredItem(key, wornDrawableMap());
    const tile = wdOverlay.querySelector(`.wd-tile[data-item="${key}"] img, .wd-tile[data-variant-tile="${key}"] img, .wd-tile[data-mod-item="${key}"] img`);
    wdShowGhost(tile ? tile.src : '', x, y);
  };
  let hoveredKey = null, hoveredIds = [];
  const setHoveredItem = (key, worn) => {
    if (hoveredKey === key) return;
    for (const id of hoveredIds) Live2D.setDrawableHighlight(id, null);
    hoveredKey = key;
    hoveredIds = [];
    if (key && worn) for (const [id, k] of worn) if (k === key) hoveredIds.push(id);
    for (const id of hoveredIds) Live2D.setDrawableHighlight(id, [0.45, 0.22, 0.65]);
    document.body.classList.toggle('wd-over-worn-item', !!key);
  };
  window.addEventListener('pointermove', (e) => {
    if (!document.body.classList.contains('wardrobe-open') || looksOpen()) return;
    if (removeDrag) {
      wdMoveGhost(e.clientX, e.clientY);
      if (!removeDrag.removed && Math.hypot(e.clientX - removeDrag.x, e.clientY - removeDrag.y) > 6) {
        removeDrag.removed = true;
        wornRemove(removeDrag.key);
        setHoveredItem(null);
      }
      return;
    }
    let key = null, worn = null;
    if (!(e.target && e.target.closest && e.target.closest('.wardrobe-overlay'))) {
      worn = wornDrawableMap();
      const hit = wornHitAt(e.clientX, e.clientY, worn);
      key = hit ? worn.get(hit) : null;
    }
    setHoveredItem(key, worn);
    wdTooltip.style.display = key ? 'block' : 'none';
    if (key) {
      wdTooltip.textContent = t('shop.dragAway', '{item} - drag away to remove', { item: wornLabel(key) });
      wdTooltip.style.left = (e.clientX + 14) + 'px';
      wdTooltip.style.top = (e.clientY + 14) + 'px';
    }
  });
  window.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('wardrobe-open') || looksOpen()) return;
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('.wardrobe-overlay, .wd-optpop, .omega-color-picker, button, a, input, textarea, select, .composer, .conv-sidebar, .app-header')) return;
    const worn = wornDrawableMap();
    const hit = wornHitAt(e.clientX, e.clientY, worn);
    if (!hit) return;
    const key = worn.get(hit);
    e.preventDefault();
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { }
    beginRemoveDrag(key, e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => {
    if (!removeDrag || e.pointerType === 'touch') return;
    if (removeDrag.removed && Live2D.isOverModel(e.clientX, e.clientY)) {
      wornWear(removeDrag.key);
    }
    removeDrag = null;
    wdShowGhost(null);
  });
  window.addEventListener('pointercancel', (e) => {
    if (e.pointerType === 'touch') return;
    removeDrag = null;
    wdShowGhost(null);
  });

  let removeTouch = null;
  const clearRemoveTouch = (restore) => {
    if (!removeTouch) return;
    clearTimeout(removeTouch.timer);
    window.removeEventListener('touchstart', cancelRemoveMultitouch, true);
    window.removeEventListener('touchmove', moveRemoveTouch, true);
    window.removeEventListener('touchend', endRemoveTouch, true);
    window.removeEventListener('touchcancel', cancelRemoveTouch, true);
    const removed = removeDrag && removeDrag.removed;
    const key = removeDrag && removeDrag.key;
    removeTouch = null;
    removeDrag = null;
    wdShowGhost(null);
    setHoveredItem(null);
    if (restore && removed && key) wornWear(key);
  };
  const cancelRemoveMultitouch = (e) => {
    if (removeTouch && e.touches.length > 1) clearRemoveTouch(true);
  };
  const moveRemoveTouch = (e) => {
    if (!removeTouch) return;
    const touch = Array.from(e.touches).find(t => t.identifier === removeTouch.id);
    if (!touch || e.touches.length > 1) { clearRemoveTouch(true); return; }
    removeTouch.x = touch.clientX;
    removeTouch.y = touch.clientY;
    if (!removeTouch.dragging) {
      if (Math.hypot(touch.clientX - removeTouch.sx, touch.clientY - removeTouch.sy) > 8) {
        clearRemoveTouch(false);
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    wdMoveGhost(touch.clientX, touch.clientY);
    if (removeDrag && !removeDrag.removed && Math.hypot(touch.clientX - removeDrag.x, touch.clientY - removeDrag.y) > 6) {
      removeDrag.removed = true;
      wornRemove(removeDrag.key);
      setHoveredItem(null);
    }
  };
  const endRemoveTouch = (e) => {
    if (!removeTouch) return;
    const touch = Array.from(e.changedTouches).find(t => t.identifier === removeTouch.id);
    if (!touch) return;
    const restore = !!(removeDrag && removeDrag.removed && Live2D.isOverModel(touch.clientX, touch.clientY));
    if (removeTouch.dragging) {
      e.preventDefault();
      e.stopPropagation();
    }
    clearRemoveTouch(restore);
  };
  const cancelRemoveTouch = () => clearRemoveTouch(true);
  window.addEventListener('touchstart', (e) => {
    if (!document.body.classList.contains('wardrobe-open') || looksOpen()) return;
    if (removeTouch || removeDrag || e.touches.length !== 1) return;
    if (e.target && e.target.closest && e.target.closest('.wardrobe-overlay, .wd-optpop, .omega-color-picker, button, a, input, textarea, select, .composer, .conv-sidebar, .app-header')) return;
    const touch = e.changedTouches[0];
    const worn = wornDrawableMap();
    const hit = wornHitAt(touch.clientX, touch.clientY, worn);
    if (!hit) return;
    removeTouch = {
      id: touch.identifier,
      key: worn.get(hit),
      sx: touch.clientX,
      sy: touch.clientY,
      x: touch.clientX,
      y: touch.clientY,
      dragging: false,
      timer: 0,
    };
    removeTouch.timer = setTimeout(() => {
      if (!removeTouch) return;
      removeTouch.dragging = true;
      beginRemoveDrag(removeTouch.key, removeTouch.x, removeTouch.y);
    }, 400);
    window.addEventListener('touchstart', cancelRemoveMultitouch, { capture: true, passive: true });
    window.addEventListener('touchmove', moveRemoveTouch, { capture: true, passive: false });
    window.addEventListener('touchend', endRemoveTouch, { capture: true, passive: false });
    window.addEventListener('touchcancel', cancelRemoveTouch, { capture: true, passive: true });
  }, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !looksOpen() && document.body.classList.contains('wardrobe-open')) closeWardrobe();
  });

  syncWardrobe();
}

function syncWardrobe() {
  if (!wdOverlay) return;
  for (const it of ITEMS) {
    const tile = wdOverlay.querySelector(`.wd-tile[data-item="${it.key}"]`);
    if (tile) {
      tile.classList.toggle('on', !!state[it.key]);
      tile.setAttribute('aria-pressed', String(!!state[it.key]));
    }
  }
  for (const v of VARIANTS) {
    const idx = variantState[v.key] || 0;
    wdOverlay.querySelectorAll(`.wd-optorb[data-opt-orb="${v.key}"]`).forEach(orb => {
      orb.classList.toggle('set', idx > 0);
    });
    const tile = wdOverlay.querySelector(`.wd-tile[data-variant-tile="${v.key}"]`);
    if (tile) {
      tile.classList.toggle('on', idx > 0);
      if (tile.dataset.variantIndex !== String(idx)) {
        const img = tile.querySelector('img');
        const thumb = variantThumb(v, v.options[idx]);
        if (img && thumb) img.src = thumb;
        tile.dataset.variantIndex = String(idx);
      }
    }
  }
  syncModTiles();
  syncOptionsPopup();
  refreshColorButtons();
  syncWornOnly();
}

export function openWardrobe() {
  if (!wdOverlay) buildWardrobe();
  document.body.classList.add('wardrobe-open');
  return activate();
}

let leavingWardrobePage = false;

function closeWardrobe() {
  if (leavingWardrobePage) return;
  leavingWardrobePage = true;
  playOutro().catch(() => {}).then(() => { location.href = 'index.html?from=wardrobe'; });
}
