// Kopf der Bergbahn-Ansicht. Immer oben, auf jedem Tab – jede Info steht nur hier (24.11., Nutzer: „vieles doppelt“):
//   Zeile 1   Dienst-Status (antippen = Im Dienst / Pause / Abgemeldet) · Arbeitsplatz (antippen = wechseln) · Zahnrad
//   Wetter    eine Zeile: Temperatur am Kitzbüheler Horn, Böen, Lawinenstufe. Antippen = Skigebiet › Wetter.
//   Einsätze  rote Leiste nur, wenn etwas zu tun ist: ein Notruf ohne Helfer oder der eigene Einsatz.
//             Auf dem Tab Einsätze ausgeblendet (dort steht die Liste).
// Keine Uhr (steht am Handy), kein Bergbild, keine Dauer-Animation (Akku am Berg).

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith, isOpen, statusLine } from './alarm-detail.js';

const HOME_PEAK = 'Kitzbüheler Horn';
const STATE_ICON = { free: 'shield', break: 'pause', busy: 'siren', off: 'logout' };

const DUTY = ['free', 'break', 'off'];

export function createHero(ctx, { menuEl, onStation, onWeather, onAlarms, setDuty }) {
  const stateEl = h('button', { class: 'hb-state', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => toggleDuty() });
  const dutyPop = h('div', { class: 'hb-duty', hidden: true, role: 'group', 'aria-label': t('wd.duty') });
  const stationBtn = h('button', { class: 'hb-station', onclick: onStation });
  const wx = h('button', { class: 'hb-wx', onclick: onWeather, 'aria-label': t('st.wx.open') });
  const alarmSlot = h('div', { class: 'hb-alarm-slot' });

  const el = h('header', { class: 'hb' },
    h('div', { class: 'hb-row' }, stateEl, stationBtn, menuEl),
    dutyPop,
    wx,
    alarmSlot);

  let wxKey = '';
  let alarmKey = '';

  // Dienst umschalten: kleines Feld direkt unter dem Status, kein Fenster
  function toggleDuty(force) {
    const open = force ?? dutyPop.hidden;
    dutyPop.hidden = !open;
    stateEl.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const st = myState();
    const busy = st === 'busy';
    replace(dutyPop,
      h('div', { class: 'hb-duty-row' }, DUTY.map((d) => h('button', {
        class: `hb-duty-btn is-${d}`,
        'aria-pressed': String(st === d),
        disabled: busy,
        onclick: () => { toggleDuty(false); if (st !== d) setDuty(d); },
      }, icon(STATE_ICON[d]), h('span', {}, t(`wd.duty.${d}`))))),
      h('p', { class: 'hb-duty-hint' }, t(`wd.duty.${st}.hint`)));
  }
  const outside = (e) => { if (!dutyPop.hidden && !dutyPop.contains(e.target) && !stateEl.contains(e.target)) toggleDuty(false); };
  document.addEventListener('pointerdown', outside);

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
      peak ? h('span', { class: 'hb-temp' },
        h('span', { class: 'hb-cond' }, icon(peak.condition)),
        h('b', { class: 'num' }, `${peak.temp}°`),
        h('span', { class: 'hb-peak' }, peak.name))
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
    // Nur wenn etwas zu tun ist – „alle haben einen Helfer“ zeigt der Tab Einsätze mit seiner Zahl
    if (!mine && !waiting) return replace(alarmSlot);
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
    if (!dutyPop.hidden) toggleDuty(true);
    renderWeather();
    renderAlarm();
  }

  return { el, update, myState, destroy: () => document.removeEventListener('pointerdown', outside) };
}
