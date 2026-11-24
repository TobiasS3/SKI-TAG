// Monatsbericht (Unterseite von „Protokoll“, ganz unten – nicht sofort sichtbar).
// Aus den Einsatzberichten der letzten 30 Tage: wie viele, wo am meisten, was passiert ist, Abtransport, wann.
// NUR aus Einsatzberichten – keine Chip-Bewegungen, keine Pisten-Statistik der Gäste, keine Gesundheitsdaten.
// AKTUELL TESTDATEN (fest aus dem Datum gewürfelt), bis der Server echte Berichte liefert – steht unten dran.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { now as clockNow } from '../../js/utils/time.js';
import { duration } from './report.js';

const DAYS = 30;
const KINDS = ['fall', 'collision', 'obstacle', 'other', 'none'];
const KIND_W = [52, 17, 9, 12, 10];
const TRANSPORT = ['self', 'akja', 'skidoo', 'heli'];
const TRANSPORT_W = [38, 41, 15, 6];
const HOURS = [9, 10, 11, 12, 13, 14, 15, 16];
const HOUR_W = [4, 9, 14, 12, 13, 18, 20, 10];

export function mountMonthReport(el, ctx) {
  function render() {
    const m = fakeMonth(ctx);
    const total = m.alarms.length;
    const count = (list, key) => Object.fromEntries(list.map((k) => [k, m.alarms.filter((a) => a[key] === k).length]));
    const kinds = count(KINDS, 'kind');
    const transport = count(TRANSPORT, 'transport');
    const hours = count(HOURS, 'hour');
    const places = Object.entries(m.alarms.reduce((o, a) => ({ ...o, [a.place]: (o[a.place] || 0) + 1 }), {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 5);
    const avg = (key) => duration(m.alarms.reduce((s, a) => s + a[key], 0) / total);
    const fled = m.alarms.filter((a) => a.police === 'fled').length;
    const from = new Date(clockNow().getTime() - (DAYS - 1) * 864e5);

    replace(el,
      h('p', { class: 'mr-range' }, t('mr.range', { from: fmt(from), to: fmt(clockNow()) })),
      h('dl', { class: 'mr-heads' },
        stat(String(total), t('mr.total')),
        stat(avg('react'), t('rep.sum.react')),
        stat(avg('drive'), t('rep.sum.drive')),
        stat(String(transport.heli), t('mr.heli'))),
      section(t('mr.places'), t('mr.places.sub'), bars(places.map(([k, n]) => [k, n]), total)),
      section(t('mr.kinds'), null, bars(KINDS.map((k) => [t(`fin.kind.${k}`), kinds[k]]).sort((a, b) => b[1] - a[1]), total)),
      section(t('mr.transport'), null, bars(TRANSPORT.map((k) => [t(`fin.transport.${k}`), transport[k]]).sort((a, b) => b[1] - a[1]), total)),
      section(t('mr.hours'), t('mr.hours.sub'), columns(HOURS.map((x) => [`${x}`, hours[x], t('mr.hour.tip', { h: x, n: hours[x] })]))),
      section(t('mr.days'), t('mr.days.sub', { n: Math.max(...m.perDay.map((d) => d.n)) }),
        columns(m.perDay.map((d) => [d.date.getDate() % 5 === 1 ? String(d.date.getDate()) : '', d.n, t('mr.day.tip', { d: fmt(d.date), n: d.n })]), 'is-days')),
      fled ? h('p', { class: 'mr-note' }, t('mr.fled', { n: fled })) : null,
      h('p', { class: 'ops-foot' }, t('mr.fake')),
      h('p', { class: 'ops-foot' }, t('mr.privacy')));
  }

  render();
  return { update: render };
}

function section(title, sub, body) {
  return h('section', { class: 'mr-card' },
    h('h3', { class: 'ops-h' }, title),
    sub ? h('p', { class: 'mr-sub' }, sub) : null,
    body);
}

function stat(value, label) {
  return h('div', {}, h('dd', { class: 'num' }, value), h('dt', {}, label));
}

/** Liegende Balken, größter zuerst. Name links, Zahl rechts – der Balken trägt nur die Länge. */
function bars(rows, total) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return h('ol', { class: 'mr-bars' }, rows.map(([label, n]) => h('li', {},
    h('span', { class: 'mr-bar-label' }, label),
    h('span', { class: 'mr-bar-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${(n / max) * 100}%` } })),
    h('b', { class: 'num' }, String(n)),
    h('small', { class: 'num' }, `${Math.round((n / total) * 100)} %`))));
}

/** Stehende Säulen (Uhrzeit, Tage). Antippen zeigt den Wert. */
function columns(rows, cls = '') {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const tip = h('p', { class: 'mr-tip', 'aria-live': 'polite' }, ' ');
  return h('div', { class: `mr-cols-wrap ${cls}` },
    tip,
    h('ol', { class: 'mr-cols', style: { '--n': rows.length } }, rows.map(([label, n, text]) => h('li', {},
      h('button', {
        class: 'mr-col', 'aria-label': text,
        onclick: (e) => {
          e.currentTarget.closest('.mr-cols').querySelectorAll('.is-on').forEach((x) => x.classList.remove('is-on'));
          e.currentTarget.classList.add('is-on');
          tip.textContent = text;
        },
      }, h('i', { style: { height: `${Math.max(3, (n / max) * 100)}%` } })),
      h('small', { class: 'num' }, label)))));
}

const fmt = (d) => d.toLocaleDateString(document.documentElement.lang || 'de', { day: 'numeric', month: 'short' });

// --- Testdaten -----------------------------------------------------------------------------------
/** 30 Tage Einsätze, fest aus dem Datum gewürfelt (gleiches Ergebnis bei jedem Öffnen) */
function fakeMonth(ctx) {
  const today = clockNow();
  let seed = Number(`${today.getFullYear()}${today.getMonth() + 1}`);
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = (list, w) => {
    let r = rnd() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < list.length; i += 1) {
      r -= w[i];
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  };
  // Orte: die Pisten mit Nummer; ein paar sind häufiger (Talabfahrten, Kreuzungen)
  const pistes = [...new Set(ctx.skimap.pistes.filter((p) => p.ref && p.name).map((p) => `${p.ref} ${p.name}`))].slice(0, 24);
  const placeW = pistes.map((_, i) => (i % 7 === 0 ? 6 : i % 3 === 0 ? 3 : 1));
  const alarms = [];
  const perDay = [];
  for (let d = DAYS - 1; d >= 0; d -= 1) {
    const date = new Date(today.getTime() - d * 864e5);
    const weekend = date.getDay() === 0 || date.getDay() === 6;
    const n = Math.round(rnd() * 4 + (weekend ? 4 : 1));
    perDay.push({ date, n });
    for (let i = 0; i < n; i += 1) {
      const kind = pick(KINDS, KIND_W);
      alarms.push({
        kind,
        transport: kind === 'none' ? 'self' : pick(TRANSPORT, TRANSPORT_W),
        hour: pick(HOURS, HOUR_W),
        place: pistes.length ? pick(pistes, placeW) : '–',
        react: (30 + rnd() * 120) * 1000,
        drive: (240 + rnd() * 600) * 1000,
        police: kind === 'collision' && rnd() < 0.2 ? 'fled' : null,
      });
    }
  }
  return { alarms, perDay };
}
