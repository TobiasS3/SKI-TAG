// Kopf der Bergbahn-Ansicht (12.11., Nutzer: „ganz oben das mit dem Kitzbüheler Horn, Wetter, mit einer coolen Grafik –
// offener Einsatz auch da“). Immer oben, auf jedem Tab:
//   Zeile 1   Zustand (Im Dienst / Pause / Im Einsatz / Abgemeldet) · Arbeitsplatz (antippen = wechseln) · Uhr · Zahnrad
//   Bergwetter  Temperatur am Kitzbüheler Horn groß, Böen und Lawinenstufe daneben; dahinter das Bergpanorama,
//               dessen vorderer Hang in den hellen Seitengrund übergeht. Antippen = Skigebiet › Wetter.
//   Einsätze    rote Leiste, solange einer offen ist (antippen = Tab Einsätze bzw. mein Einsatz)
// Auf der Karte schrumpft der Kopf auf Zeile 1 – die Karte braucht den Platz.
// Bewusst still: kein Leuchten, keine Dauer-Animation (Akku am Berg).

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith, isOpen, statusLine } from './alarm-detail.js';

const HOME_PEAK = 'Kitzbüheler Horn';
const STATE_ICON = { free: 'shield', break: 'pause', busy: 'siren', off: 'logout' };

// Bergpanorama: hinten die Kette (Hahnenkamm – Pengelstein), vorn der Horn mit Sendeturm.
// Der vordere Hang hat die Farbe des Seitengrunds, so „steht“ der Inhalt auf dem Berg.
const PANORAMA = `
<svg viewBox="0 0 400 84" preserveAspectRatio="none" aria-hidden="true">
  <path class="hp-far" d="M0 54 L30 44 L58 50 L92 32 L114 40 L140 30 L168 42 L250 40 L276 30 L300 38 L330 26 L356 38 L380 34 L400 40 V84 H0Z"/>
  <path class="hp-snow" d="M92 32 L102 36 L114 40 L126 35 L140 30 L148 34 L132 37 L118 42 L104 38 Z"/>
  <path class="hp-near" d="M0 72 L46 64 L96 68 L142 56 L176 42 L198 28 L210 22 L222 28 L246 44 L290 56 L340 60 L400 56 V84 H0Z"/>
  <path class="hp-cap" d="M198 28 L210 22 L222 28 L214 31 L210 28 L203 32 Z"/>
  <path class="hp-tower" d="M210 22 V8 M207 12 H213 M208 16 H212"/>
</svg>`;

export function createHero(ctx, { menuEl, onStation, onWeather, onAlarms }) {
  const stateEl = h('span', { class: 'hb-state' });
  const stationBtn = h('button', { class: 'hb-station', onclick: onStation });
  const clockEl = h('span', { class: 'hb-clock num' });
  const wx = h('button', { class: 'hb-wx', onclick: onWeather, 'aria-label': t('st.wx.open') });
  const alarmSlot = h('div', { class: 'hb-alarm-slot' });

  const el = h('header', { class: 'hb' },
    h('div', { class: 'hb-row' }, stateEl, stationBtn, clockEl, menuEl),
    wx,
    alarmSlot);

  let wxKey = '';
  let alarmKey = '';

  function myState() {
    if (ctx.alarms.some((a) => helpsWith(a, ctx.me.id))) return 'busy';
    if (!ctx.staffSince?.[ctx.me.id] || ctx.staffState[ctx.me.id] === 'off') return 'off';
    return ctx.staffState[ctx.me.id] === 'break' ? 'break' : 'free';
  }

  function renderWeather() {
    const w = ctx.weather;
    const st = w ? [...(w.stations || [])].sort((a, b) => b.ele - a.ele) : [];
    const peak = st.find((s) => s.name === HOME_PEAK) || st[0];
    const gusts = w?.wind?.gusts;
    const av = w?.avalanche?.level && w.avalanche.current !== false ? Math.max(w.avalanche.level, w.avalanche.levelAbove || 0) : null;
    const key = JSON.stringify([peak?.temp, peak?.condition, gusts, av, !!w]);
    if (key === wxKey) return;
    wxKey = key;
    const windLvl = gusts >= 70 ? 'stop' : gusts >= 50 ? 'warn' : 'ok';
    replace(wx,
      h('span', { class: 'hb-panorama', html: PANORAMA }),
      peak ? h('span', { class: 'hb-temp' },
        h('span', { class: 'hb-cond' }, icon(peak.condition)),
        h('b', { class: 'num' }, `${peak.temp}°`),
        h('span', { class: 'hb-peak' }, h('strong', {}, peak.name), h('small', { class: 'num' }, `${peak.ele} m · ${t(`cond.${peak.condition}`)}`)))
        : h('span', { class: 'hb-temp is-empty' }, h('small', {}, t('hb.wx.loading'))),
      h('span', { class: 'hb-facts' },
        gusts != null ? h('span', { class: `hb-fact is-${windLvl}` }, icon('wind'), h('b', { class: 'num' }, String(gusts)), h('small', {}, t('hb.gusts'))) : null,
        av ? h('span', { class: `hb-fact hb-aval lvl-${av}` }, h('i', { class: 'num' }, String(av)), h('small', {}, t('hb.aval'))) : null));
  }

  function renderAlarm() {
    const open = ctx.alarms.filter(isOpen);
    const mine = open.find((a) => helpsWith(a, ctx.me.id));
    const waiting = open.filter((a) => a.status === 'new').length;
    const key = JSON.stringify([open.map((a) => [a.id, a.status, a.staff]), mine && statusLine(mine, ctx)]);
    if (key === alarmKey) return;
    alarmKey = key;
    if (!open.length) return replace(alarmSlot);
    const title = mine ? `${t('st.bar.mine')} · ${ctx.placeOf(mine)}` : t(open.length === 1 ? 'st.bar.one' : 'st.bar.many', { n: open.length });
    const sub = mine ? statusLine(mine, ctx) : waiting ? t('st.bar.waiting', { n: waiting }) : t('st.bar.covered');
    replace(alarmSlot, h('button', {
      class: `hb-alarm${waiting ? ' is-waiting' : ''}`,
      onclick: () => onAlarms(mine),
    },
    h('span', { class: 'hb-alarm-icon' }, icon('siren')),
    h('span', { class: 'hb-alarm-text' }, h('strong', {}, title), h('small', {}, sub)),
    h('b', { class: 'hb-alarm-n num' }, String(open.length)),
    icon('chevron')));
  }

  function update() {
    const st = myState();
    el.dataset.state = st;
    replace(stateEl, icon(STATE_ICON[st]), h('span', {}, t(`hb.state.${st}`)));
    const info = ctx.shiftInfo?.[ctx.me.id];
    replace(stationBtn, h('span', {}, info?.station || ctx.me.station), icon('chevron'));
    stationBtn.setAttribute('aria-label', `${t('ops.shift.changeTitle')}: ${info?.station || ctx.me.station}`);
    clockEl.textContent = clock(clockNow());
    renderWeather();
    renderAlarm();
  }

  return { el, update, myState };
}
