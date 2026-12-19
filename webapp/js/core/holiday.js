// browser clock ONLY, the server just checks the id + MM-DD we send.
// dev override: localStorage['jun.holiday'] = 'xmas', 'xmas@12-25' or 'off'

import * as xmas from '../holiday/xmas.js?v=1';
import * as halloween from '../holiday/halloween.js?v=1';
import * as valentine from '../holiday/valentine.js?v=1';
import * as summer from '../holiday/summer.js?v=1';
import * as easterDay from '../holiday/easter.js?v=1';

const CONTENT = { xmas, halloween, valentine, summer, easter: easterDay };
const NONE = { menu: { lunch: [], dinner: [] }, plushies: [], recipes: [], greetings: () => ({}), askLine: null, row: null };

let registry = {};
const pad = (n) => String(n).padStart(2, '0');
export const monthDay = (d) => `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// anonymous gregorian computus. easter sunday, local midnight
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

function edge(spec, year) {
  const rel = /^easter([+-]\d+)?$/.exec(spec);
  if (!rel) return spec;
  const d = easter(year);
  d.setDate(d.getDate() + Number(rel[1] || 0));
  return monthDay(d);
}

// MM-DD strings compare fine as text. from > to wraps the new year
export function holidayOn(reg, date) {
  const day = monthDay(date);
  for (const [id, h] of Object.entries(reg)) {
    const from = edge(h.from, date.getFullYear()), to = edge(h.to, date.getFullYear());
    if (from <= to ? day >= from && day <= to : day >= from || day <= to) return { id, day };
  }
  return null;
}

export function activeHoliday(date = new Date()) {
  const dev = globalThis.localStorage?.getItem('jun.holiday');
  if (dev) {
    const [id, day] = dev.split('@');
    return registry[id] ? { id, day: day || monthDay(date) } : null;
  }
  return holidayOn(registry, date);
}

export const holidayInfo = () => registry[activeHoliday()?.id] || null;
export const holidayContent = () => CONTENT[activeHoliday()?.id] || NONE;
export const holidayOuting = () => holidayInfo()?.outing || '';

export const ready = fetch('holidays.json?v=1')
  .then(r => (r.ok ? r.json() : {}))
  .catch(() => ({}))
  .then((reg) => {
    registry = reg;
    const root = globalThis.document?.documentElement;
    if (root) root.dataset.holiday = activeHoliday()?.id || '';
  });

export function holidayFields() {
  const h = activeHoliday();
  return h ? { holiday: h.id, today: h.day } : {};
}
