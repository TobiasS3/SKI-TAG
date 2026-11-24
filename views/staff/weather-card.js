// Skigebiet › Wetter / Wind / Lawinen – was der Betrieb heute wissen muss, als Bilder statt Zahlenkolonnen:
//   Bergprofil   Tal → Gipfel: die Stationen sitzen in ihrer echten Höhe, mit Temperatur und Wetter;
//                die Nullgradgrenze als Linie quer über den Berg.
//   Wind         Windrose (woher), Wind + Böen, Skala mit den Grenzen 50 (prüfen) und 70 km/h (Stillstand)
//   Heute        Temperaturverlauf in den nächsten Stunden, darunter Neuschnee / Niederschlag
//   Lawinen      europäische Gefahrenskala 1–5, unten / oben getrennt, mit Lawinenproblemen
//   Schnee, Sicht, Sonne · Nächste Tage
// Live von Open-Meteo und lawinen.report, sonst Testdaten (dann steht das unten).

import { h, replace } from '../../js/utils/dom.js';
import { t, getLang } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

export const GUST_WARN = 50; // km/h – Sessellifte und Gondeln prüfen
const GUST_STOP = 70;        // km/h – wie in lift-wind.js
const DIR_DEG = { N: 0, NO: 45, NE: 45, O: 90, E: 90, SO: 135, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

/**
 * parts: welche Teile – 'weather' (Bergprofil, Heute, Schnee/Sicht, Tage), 'wind', 'aval'.
 * extra(w): wird darunter angehängt (Skigebiet: Wind je Lift, „Auf der Karte zeigen“).
 */
export function mountWeather(el, ctx, { part = 'weather', extra = () => null } = {}) {
  function render() {
    const w = ctx.weather;
    if (!w) {
      replace(el, h('div', { class: 'wxp-loading' }, h('span'), h('span'), h('span')));
      return;
    }
    const body = part === 'wind' ? [wind(w)]
      : part === 'aval' ? [avalanche(w.avalanche)]
        : [profile(w), w.hourly?.length ? hours(w.hourly) : null, facts(w), w.days?.length > 1 ? days(w.days) : null];
    replace(el,
      ...body,
      extra(w),
      h('p', { class: 'ops-foot' }, w.fallback ? t('weather.fallback') : t('ops.wx.source')));
  }

  render();
  return { update: render };
}

// --- Höhen-Tabelle: Gipfel oben, Tal unten, Nullgradgrenze an ihrer Stelle ----------------------------
function profile(w) {
  const st = [...(w.stations || [])].sort((a, b) => b.ele - a.ele);
  if (!st.length) return null;
  const top = st[0];
  const fl = w.freezingLevel || null;
  const temps = st.map((s) => s.temp);
  const lo = Math.min(...temps, 0) - 1;
  const hi = Math.max(...temps, 0) + 1;
  const pct = (v) => `${((v - lo) / (hi - lo)) * 100}%`;

  const rows = [];
  let flDone = !fl;
  const flRow = () => h('li', { class: 'wxp-lad-fl' },
    h('span', { class: 'num' }, `${fl} m`),
    h('span', {}, fl > top.ele ? t('ops.wx.flAboveAll') : t('ops.wx.flLine')));
  st.forEach((s) => {
    if (!flDone && fl >= s.ele) {
      rows.push(flRow());
      flDone = true;
    }
    rows.push(h('li', { class: `wxp-lad-row${s.temp < 0 ? ' is-frost' : ''}` },
      h('span', { class: 'wxp-lad-ele num' }, `${s.ele} m`),
      h('span', { class: 'wxp-lad-name' }, h('strong', {}, s.name), h('small', {}, t(`cond.${s.condition}`))),
      h('span', { class: 'wxp-lad-bar', 'aria-hidden': 'true' },
        h('i', { class: 'wxp-lad-zero', style: { left: pct(0) } }),
        h('b', { style: { left: pct(s.temp) } })),
      h('span', { class: 'wxp-lad-ico' }, icon(s.condition)),
      h('span', { class: 'wxp-lad-temp num' }, `${s.temp}°`)));
  });
  if (!flDone) rows.push(flRow());

  return h('section', { class: 'wxp-hero' },
    // Kopf: nur, was in der Tabelle nicht steht (Temperaturen stehen je Station unten)
    h('div', { class: 'wxp-hero-top' },
      h('h2', { class: 'ops-h' }, t('ops.wx.now')),
      w.days?.[0] ? h('p', { class: 'wxp-hero-range num' }, t('ops.wx.range', { max: w.days[0].max, min: w.days[0].min })) : null),
    h('ol', { class: 'wxp-ladder', 'aria-label': t('ops.wx.profileAria') }, rows));
}

// --- Wind ----------------------------------------------------------------------------------------
function wind(w) {
  if (!w.wind) return null;
  const { speed, gusts, dir } = w.wind;
  const from = DIR_DEG[dir] ?? 0;
  const level = gusts >= GUST_STOP ? 'stop' : gusts >= GUST_WARN ? 'warn' : 'ok';
  const scaleMax = Math.max(100, Math.ceil((gusts + 10) / 10) * 10);
  const pct = (v) => `${Math.min(100, (v / scaleMax) * 100)}%`;
  const ticks = ['N', 'O', 'S', 'W'].map((d, i) => {
    const a = (i * 90 - 90) * (Math.PI / 180);
    return `<text x="${(50 + Math.cos(a) * 38).toFixed(1)}" y="${(50 + Math.sin(a) * 38 + 4).toFixed(1)}" text-anchor="middle" class="wxp-rose-t">${d === 'O' && getLang() === 'en' ? 'E' : d}</text>`;
  }).join('');
  const rose = `
    <svg viewBox="0 0 100 100" class="wxp-rose" aria-hidden="true">
      <circle cx="50" cy="50" r="46" class="wxp-rose-ring"/>
      ${Array.from({ length: 36 }, (_, i) => {
        const a = (i * 10) * (Math.PI / 180);
        const r1 = i % 9 === 0 ? 39 : 42;
        return `<path d="M${(50 + Math.sin(a) * r1).toFixed(1)} ${(50 - Math.cos(a) * r1).toFixed(1)}L${(50 + Math.sin(a) * 45).toFixed(1)} ${(50 - Math.cos(a) * 45).toFixed(1)}" class="wxp-rose-tick"/>`;
      }).join('')}
      ${ticks}
      <g transform="rotate(${from} 50 50)">
        <path d="M50 8 57 26H43z" class="wxp-rose-from"/>
        <path d="M50 26V66" class="wxp-rose-shaft"/>
        <path d="M50 76 42 62H58z" class="wxp-rose-to"/>
      </g>
      <circle cx="50" cy="50" r="3" class="wxp-rose-hub"/>
    </svg>`;
  return h('section', { class: `wxp-card wxp-wind is-${level}` },
    h('h2', { class: 'ops-h' }, t('ops.wx.wind')),
    h('div', { class: 'wxp-wind-body' },
      h('div', { html: rose }),
      h('div', { class: 'wxp-wind-nums' },
        h('p', {}, h('b', { class: 'num' }, String(gusts)), h('span', {}, t('ops.wx.gustsLabel'))),
        h('p', {}, h('b', { class: 'num' }, String(speed)), h('span', {}, t('ops.wx.meanLabel'))),
        h('p', { class: 'wxp-wind-dir' }, t('ops.wx.from', { dir })))),
    h('div', { class: 'wxp-gauge', role: 'img', 'aria-label': t('ops.wx.gaugeAria', { n: gusts }) },
      h('div', { class: 'wxp-gauge-track' },
        h('i', { class: 'wxp-gauge-warn', style: { left: pct(GUST_WARN), width: `calc(${pct(GUST_STOP)} - ${pct(GUST_WARN)})` } }),
        h('i', { class: 'wxp-gauge-stop', style: { left: pct(GUST_STOP) } }),
        h('i', { class: 'wxp-gauge-mean', style: { width: pct(speed) } }),
        h('i', { class: 'wxp-gauge-gust', style: { left: pct(gusts) } })),
      h('div', { class: 'wxp-gauge-labels' },
        h('span', { style: { left: pct(GUST_WARN) } }, `${GUST_WARN}`),
        h('span', { style: { left: pct(GUST_STOP) } }, `${GUST_STOP}`))),
    h('p', { class: 'wxp-wind-say' }, t(level === 'stop' ? 'ops.wx.windStop' : level === 'warn' ? 'ops.wind.warn' : 'ops.wind.ok')));
}

// --- Heute: Temperaturkurve + Schnee/Niederschlag --------------------------------------------------
function hours(list) {
  const W = 320;
  const H = 96;
  const temps = list.map((x) => x.temp);
  const lo = Math.min(...temps) - 2;
  const hi = Math.max(...temps) + 2;
  const xAt = (i) => 20 + (i / Math.max(1, list.length - 1)) * (W - 40);
  const yAt = (v) => 18 + (1 - (v - lo) / (hi - lo || 1)) * (H - 40);
  const line = list.map((x, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)} ${yAt(x.temp).toFixed(1)}`).join(' ');
  const area = `${line} L${xAt(list.length - 1).toFixed(1)} ${H - 14} L${xAt(0).toFixed(1)} ${H - 14} Z`;
  const zero = lo < 0 && hi > 0 ? `<path d="M10 ${yAt(0).toFixed(1)}H${W - 10}" class="wxp-zero"/><text x="${W - 8}" y="${(yAt(0) - 3).toFixed(1)}" text-anchor="end" class="wxp-zero-t">0°</text>` : '';
  const svg = `
    <svg viewBox="0 0 ${W} ${H}" class="wxp-hours-chart" aria-hidden="true">
      ${zero}
      <path d="${area}" class="wxp-area"/>
      <path d="${line}" class="wxp-line"/>
      ${list.map((x, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(x.temp).toFixed(1)}" r="3.5" class="wxp-pt"/><text x="${xAt(i).toFixed(1)}" y="${(yAt(x.temp) - 9).toFixed(1)}" text-anchor="middle" class="wxp-pt-t">${x.temp}°</text>`).join('')}
    </svg>`;
  return h('section', { class: 'wxp-card' },
    h('h2', { class: 'ops-h' }, t('ops.wx.today')),
    h('div', { class: 'wxp-hours' },
      h('div', { class: 'wxp-hours-icons', style: { '--n': list.length } }, list.map((x) => h('span', {}, icon(x.condition)))),
      h('div', { html: svg }),
      h('ol', { class: 'wxp-hours-row', style: { '--n': list.length } }, list.map((x) => h('li', {},
        h('b', { class: 'num' }, x.time),
        h('small', {}, x.snow > 0 ? `${x.snow.toFixed(1).replace('.', ',')} cm` : x.precip != null ? `${x.precip} %` : '')))),
    ));
}

// --- Lawinen: Gefahrenskala --------------------------------------------------------------------------
function avalanche(av) {
  const ok = av && av.current !== false && av.level;
  const steps = [1, 2, 3, 4, 5];
  const below = ok ? av.level : null;
  const above = ok ? av.levelAbove || av.level : null;
  const split = ok && av.treeline && below !== above;
  return h('section', { class: 'wxp-card wxp-aval' },
    h('h2', { class: 'ops-h' }, t('aval.title')),
    ok ? h('div', { class: 'wxp-aval-head' },
      h('b', { class: `wxp-aval-big lvl-${Math.max(below, above)} num` }, String(Math.max(below, above))),
      h('div', {},
        h('strong', {}, t(`aval.level.${Math.max(below, above)}`)),
        h('small', {}, split ? t('ops.wx.avalSplit', { below, above, m: av.treeline }) : t('aval.all'))))
      : h('p', { class: 'wxp-aval-none' }, h('strong', {}, t('aval.noReport')), h('small', {}, av ? t('aval.lastReport', { date: day(av.publishedAt) }) : t('aval.unreachable'))),
    h('ol', { class: 'wxp-scale' }, steps.map((n) => h('li', {
      class: `lvl-${n}${n === below ? ' is-below' : ''}${n === above ? ' is-above' : ''}`,
    }, h('span', { class: 'num' }, String(n)),
    split && n === above ? h('small', {}, t('ops.wx.above', { m: av.treeline })) : null,
    split && n === below ? h('small', {}, t('ops.wx.below', { m: av.treeline })) : null))),
    ok && av.problems?.length ? h('ul', { class: 'wxp-problems' }, av.problems.map((p) => h('li', {}, t(`aval.problem.${p}`)))) : null);
}

// --- Schnee, Sicht, Sonne ----------------------------------------------------------------------------
function facts(w) {
  const rows = [
    ['snow', t('ops.wx.fresh'), w.snow ? `${w.snow.fresh} cm` : '–', t('ops.wx.last24')],
    ['mountain', t('ops.wx.depthTitle'), w.snow ? `${w.snow.mountain} cm` : '–', w.snow ? t('ops.wx.valley', { cm: w.snow.valley }) : ''],
    ['eye', t('ops.wx.sight'), visibility(w.visibility), ''],
    ['sun', t('ops.wx.sunset'), w.sunset || '–', w.sunrise ? t('ops.wx.sunrise', { t: w.sunrise }) : ''],
    w.uv != null ? ['thermo', 'UV', String(Math.round(w.uv)), t('ops.wx.uvHint')] : null,
  ].filter(Boolean);
  return h('section', { class: 'wxp-card' },
    h('dl', { class: 'wxp-facts' }, rows.map(([ic, label, value, sub]) => h('div', {},
      h('dt', {}, icon(ic), label),
      h('dd', { class: 'num' }, value),
      sub ? h('small', {}, sub) : null))));
}

// --- Nächste Tage --------------------------------------------------------------------------------
function days(list) {
  const lo = Math.min(...list.map((d) => d.min));
  const hi = Math.max(...list.map((d) => d.max));
  const pct = (v) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  return h('section', { class: 'wxp-card' },
    h('h2', { class: 'ops-h' }, t('ops.wx.days')),
    h('ol', { class: 'wxp-days' }, list.map((d, i) => h('li', {},
      h('b', {}, i === 0 ? t('ops.wx.todayShort') : weekday(d.date)),
      icon(d.condition),
      h('span', { class: 'num wxp-days-min' }, `${d.min}°`),
      h('span', { class: 'wxp-days-bar' }, h('i', { style: { left: pct(d.min), right: `calc(100% - ${pct(d.max)})` } })),
      h('span', { class: 'num wxp-days-max' }, `${d.max}°`),
      h('small', { class: 'num' }, d.snow ? `${d.snow} cm` : '')))));
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(document.documentElement.lang || 'de', { day: 'numeric', month: 'long' }) : '–');
const weekday = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(document.documentElement.lang || 'de', { weekday: 'short' });

/** Sicht in Metern (live) oder Wort (Fake-Daten) → kurzer Text */
function visibility(v) {
  if (v == null) return '–';
  if (typeof v === 'string') return t(`ops.wx.vis.${v}`);
  return v >= 10000 ? '> 10 km' : v >= 1000 ? `${Math.round(v / 1000)} km` : `${Math.round(v / 50) * 50} m`;
}
