// Lage → „Wetter & Lawinen“: was der Betrieb heute wissen muss, auf einen Blick.
//   Temperatur Tal / Berg, Wind + Böen (ab 50 km/h Warnung – Sessellifte und Gondeln prüfen),
//   Neuschnee, Sicht, Lawinenstufe unten/oben mit Problemen. Live von Open-Meteo und lawinen.report.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

export const GUST_WARN = 50; // km/h

export function mountWeather(el, ctx) {
  function render() {
    const w = ctx.weather;
    if (!w) {
      replace(el, h('h3', { class: 'ops-h' }, t('ops.wx.title')), h('div', { class: 'wxc is-loading' }, h('span'), h('span'), h('span')));
      return;
    }
    const valley = w.stations?.[0];
    const top = w.stations?.reduce((a, b) => (b.ele > a.ele ? b : a), w.stations[0]);
    const gusty = w.wind?.gusts >= GUST_WARN;
    const av = w.avalanche;
    const avOk = av && av.current !== false && av.level;

    replace(el,
      h('h3', { class: 'ops-h' }, t('ops.wx.title')),
      h('section', { class: 'wxc' },
        h('div', { class: 'wxc-top' },
          top ? h('span', { class: 'wxc-cond' }, icon(top.condition)) : null,
          h('div', { class: 'wxc-temps' },
            top ? h('div', {}, h('strong', { class: 'num' }, `${top.temp}°`), h('small', {}, `${top.name} · ${top.ele} m`)) : null,
            valley && valley !== top ? h('div', {}, h('strong', { class: 'num' }, `${valley.temp}°`), h('small', {}, `${valley.name} · ${valley.ele} m`)) : null)),
        h('div', { class: 'wxc-grid' },
          tile('wind', t('ops.wx.wind'), w.wind ? `${w.wind.speed}` : '–', w.wind ? t('ops.wx.gusts', { n: w.wind.gusts, dir: w.wind.dir }) : '', gusty ? 'is-warn' : ''),
          tile('snow', t('ops.wx.fresh'), w.snow ? `${w.snow.fresh} cm` : '–', w.snow ? t('ops.wx.depth', { cm: w.snow.mountain }) : ''),
          tile('eye', t('ops.wx.sight'), visibility(w.visibility), w.freezingLevel ? t('ops.wx.freezing', { m: w.freezingLevel }) : '')),
        gusty ? h('p', { class: 'wxc-warn' }, icon('wind'), t('ops.wind.warn')) : null,
        h('div', { class: `wxc-aval${avOk ? ` lvl-${Math.max(av.level, av.levelAbove)}` : ''}` },
          h('span', { class: 'wxc-aval-badge num' }, avOk ? String(Math.max(av.level, av.levelAbove)) : '–'),
          h('div', { class: 'wxc-aval-text' },
            h('strong', {}, avOk ? `${t('aval.title')} · ${t(`aval.level.${Math.max(av.level, av.levelAbove)}`)}` : t('aval.noReport')),
            h('small', {}, avOk ? avalLine(av) : av ? t('aval.lastReport', { date: day(av.publishedAt) }) : t('aval.unreachable'))))),
      w.fallback ? h('p', { class: 'ops-foot' }, t('weather.fallback')) : null);
  }

  render();
  return { update: render };
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(document.documentElement.lang || 'de', { day: 'numeric', month: 'long' }) : '–');

function tile(name, label, value, sub, cls = '') {
  return h('div', { class: `wxc-tile ${cls}` },
    h('small', {}, icon(name), label),
    h('strong', { class: 'num' }, value, name === 'wind' && value !== '–' ? h('em', {}, ' km/h') : null),
    sub ? h('span', {}, sub) : null);
}

function avalLine(av) {
  const parts = [];
  if (av.treeline && av.level !== av.levelAbove) {
    parts.push(t('ops.wx.avalSplit', { below: av.level, above: av.levelAbove, m: av.treeline }));
  }
  if (av.problems?.length) parts.push(av.problems.slice(0, 2).map((p) => t(`aval.problem.${p}`)).join(', '));
  return parts.join(' · ') || t('aval.all');
}

/** Sicht in Metern (live) oder Wort (Fake-Daten) → kurzer Text */
function visibility(v) {
  if (v == null) return '–';
  if (typeof v === 'string') return t(`ops.wx.vis.${v}`);
  return v >= 10000 ? '> 10 km' : v >= 1000 ? `${Math.round(v / 1000)} km` : `${Math.round(v / 50) * 50} m`;
}
