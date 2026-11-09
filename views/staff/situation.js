// Tab „Lage“, zwei Teile rund um die Einsätze (alarm-list.js):
//   oben (el):      eigener Status – Dienst / Pause mit Zeit. Im Einsatz fällt er weg, dann steht der
//                   eigene Einsatz ganz oben (Reagieren zuerst).
//   unten (rowsEl): je eine Zeile Kollegen, Lifte, Protokoll.
// Die Bergbahner kennen das Gebiet – sie brauchen hier keine Karte, sondern auf einen Blick:
// Bin ich dran? Wer ist frei? Läuft der Betrieb?

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState } from '../../js/services/lift-status.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith, isOpen } from './alarm-detail.js';
import { shiftOf, duration } from './report.js';

const GUST_WARN = 50; // km/h – wie im Tab „Lifte“
const LIFT_REFRESH_MS = 30000;

export function mountSituation(el, rowsEl, ctx, { setDuty, openTab, changeStation }) {
  const lifts = liftList(ctx.skimap);
  let liftStatus = null;
  let live = [];

  async function loadLifts() {
    liftStatus = await api.getLiftStatus().catch(() => null);
    build();
    run();
  }
  const timer = setInterval(loadLifts, LIFT_REFRESH_MS);

  /** Mein Zustand: im Einsatz (geht vor), Pause oder Dienst */
  function myState() {
    const a = ctx.alarms.find((x) => helpsWith(x, ctx.me.id));
    if (a) return { key: 'busy', alarm: a };
    return { key: ctx.staffState[ctx.me.id] === 'break' ? 'break' : 'free' };
  }

  function build() {
    live = [];
    replace(el, meBlock());
    replace(rowsEl, h('div', { class: 'sit-rows' }, teamRow(), liftRow(), reportRow()));
  }

  function meBlock() {
    const st = myState();
    const since = ctx.staffSince?.[ctx.me.id];
    const sub = h('small', { class: 'sit-me-sub' });

    // Im Einsatz: kein Status-Block – der eigene Einsatz steht aufgeklappt ganz oben
    if (st.key === 'busy') return null;

    const onBreak = st.key === 'break';
    live.push(() => {
      const time = since ? t('ops.sit.since', { time: clock(new Date(since)) }) : '';
      const mins = since ? Math.max(0, Math.floor((clockNow().getTime() - since) / 60000)) : null;
      // In der Pause zählt die Dauer – die soll man im Blick haben
      const dur = onBreak && mins != null ? ` · ${t('ops.sit.minutes', { min: mins })}` : '';
      sub.textContent = `${time}${dur} · ${t(onBreak ? 'ops.sit.hintBreak' : 'ops.sit.hintFree')}`;
    });
    // Nachtblaue Status-Karte wie „Bereit für den Berg?“ beim Gast: Zustand groß, Station, zwei Knöpfe
    const station = ctx.shiftInfo?.[ctx.me.id]?.station || ctx.me.station;
    return h('section', { class: `sit-me sit-hero is-${st.key}` },
      h('div', { class: 'sit-hero-top' },
        h('span', { class: 'sit-me-icon' }, icon(onBreak ? 'pause' : 'shield')),
        h('span', { class: 'sit-me-text' }, h('strong', {}, t(onBreak ? 'ops.duty.break' : 'ops.duty.free')), sub)),
      h('button', { class: 'sit-station', onclick: () => changeStation?.() },
        icon('locate'), h('span', {}, h('small', {}, t('ops.shift.stationNow')), h('b', {}, station)), h('em', {}, t('ops.shift.change'))),
      h('button', {
        class: `btn btn-big btn-block sit-me-btn${onBreak ? ' btn-sun' : ' btn-glass'}`,
        onclick: () => setDuty(onBreak ? 'free' : 'break'),
      }, icon(onBreak ? 'shield' : 'pause'), t(onBreak ? 'ops.sit.toFree' : 'ops.sit.toBreak')));
  }

  function teamRow() {
    const others = ctx.staff.filter((s) => s.id !== ctx.me.id);
    const busy = (s) => ctx.alarms.some((a) => helpsWith(a, s.id));
    const nBusy = others.filter(busy).length;
    const nBreak = others.filter((s) => !busy(s) && ctx.staffState[s.id] === 'break').length;
    const nFree = others.length - nBusy - nBreak;
    return row('users', t('ops.sit.team'), [
      count(nFree, t('ops.team.free'), 'free'),
      count(nBusy, t('ops.team.busy'), 'busy'),
      count(nBreak, t('ops.team.break'), 'break'),
    ], nFree === 0 ? 'is-warn' : '', () => openTab('team'));
  }

  function liftRow() {
    const parts = [];
    let warn = false;
    if (liftStatus) {
      const now = clockNow();
      const states = lifts.map((x) => liftState(liftStatus, x.lift.name, now).state);
      const hold = states.filter((s) => s === 'hold').length;
      const closed = states.filter((s) => s === 'closed').length;
      if (hold) parts.push(h('span', { class: 'sit-part is-warn' }, t('ops.sit.liftsHold', { n: hold })));
      if (closed) parts.push(h('span', { class: 'sit-part' }, t('ops.sit.liftsClosed', { n: closed })));
      if (!hold && !closed) parts.push(h('span', { class: 'sit-part' }, t('ops.sit.liftsOk')));
      warn = hold > 0;
    }
    const w = ctx.wind;
    if (w) {
      const gusty = w.gusts >= GUST_WARN;
      warn ||= gusty;
      parts.push(h('span', { class: `sit-part${gusty ? ' is-warn' : ''}` }, icon('wind'), t('ops.sit.gusts', { n: w.gusts })));
    }
    return row('gondola', t('ops.tab.lifts'), parts, warn ? 'is-warn' : '', () => openTab('lifts'));
  }

  /** Protokoll: erledigte Einsätze und Pausen */
  function reportRow() {
    const done = ctx.alarms.filter((a) => !isOpen(a)).length;
    const s = shiftOf(ctx);
    const parts = [h('span', { class: 'sit-part' }, t('rep.row.done', { n: done }))];
    if (s.pauses.length) parts.push(h('span', { class: 'sit-part' }, t('rep.row.breaks', { t: duration(s.breakMs) })));
    return row('clock', t('ops.tab.report'), parts, '', () => openTab('report'));
  }

  const run = () => live.forEach((fn) => fn());

  loadLifts();

  return {
    update(rebuild) {
      if (rebuild) build();
      run();
    },
    /** Lifte neu laden (z. B. nach Umschalten im Tab „Lifte“) */
    refresh: loadLifts,
    destroy() {
      clearInterval(timer);
    },
  };
}

/** Eine Zeile: Symbol · Titel · Werte · Pfeil. Ganze Zeile antippbar (Handschuhe). */
function row(iconName, title, parts, cls, onclick) {
  return h('button', { class: `sit-row ${cls}`, onclick },
    h('span', { class: 'sit-row-icon' }, icon(iconName)),
    h('span', { class: 'sit-row-text' }, h('strong', {}, title), h('span', { class: 'sit-parts' }, parts)),
    icon('chevron'));
}

function count(n, label, key) {
  return h('span', { class: `sit-part sit-count is-${key}${n ? '' : ' is-zero'}` }, h('b', { class: 'num' }, String(n)), label);
}
