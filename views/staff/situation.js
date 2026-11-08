// Oben im Tab „Lage“: eigener Status (Dienst / Pause / Einsatz) mit Zeit, darunter je eine Zeile Team und Lifte.
// Die Bergbahner kennen das Gebiet – sie brauchen hier keine Karte, sondern auf einen Blick:
// Bin ich dran? Wer ist frei? Läuft der Betrieb? Die Einsätze selbst stehen darunter (alarm-list.js).

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState } from '../../js/services/lift-status.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { isOpen } from './alarm-detail.js';

const GUST_WARN = 50; // km/h – wie im Tab „Lifte“
const LIFT_REFRESH_MS = 30000;

export function mountSituation(el, ctx, { setDuty, openTab }) {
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
    const a = ctx.alarms.find((x) => x.staff === ctx.me.id && isOpen(x) && x.status !== 'new');
    if (a) return { key: 'busy', alarm: a };
    return { key: ctx.staffState[ctx.me.id] === 'break' ? 'break' : 'free' };
  }

  function build() {
    live = [];
    replace(el, meBlock(), h('div', { class: 'sit-rows' }, teamRow(), liftRow()));
  }

  function meBlock() {
    const st = myState();
    const since = ctx.staffSince?.[ctx.me.id];
    const sub = h('small', { class: 'sit-me-sub' });

    if (st.key === 'busy') {
      const a = st.alarm;
      live.push(() => {
        sub.textContent = `${a.id} · ${t(a.status === 'onsite' ? 'ops.state.onsite' : 'ops.state.accepted')} · ${ctx.placeOf(a)}`;
      });
      return h('button', { class: `sit-me is-busy is-${a.type}`, onclick: () => ctx.selectAlarm(a.id, { fly: false }) },
        h('span', { class: 'sit-me-icon' }, icon(a.type === 'search' ? 'search' : 'siren')),
        h('span', { class: 'sit-me-text' }, h('strong', {}, t('ops.sit.busy')), sub),
        icon('chevron'));
    }

    const onBreak = st.key === 'break';
    live.push(() => {
      const time = since ? t('ops.sit.since', { time: clock(new Date(since)) }) : '';
      const mins = since ? Math.max(0, Math.floor((clockNow().getTime() - since) / 60000)) : null;
      // In der Pause zählt die Dauer – die soll man im Blick haben
      const dur = onBreak && mins != null ? ` · ${t('ops.sit.minutes', { min: mins })}` : '';
      sub.textContent = `${time}${dur} · ${t(onBreak ? 'ops.sit.hintBreak' : 'ops.sit.hintFree')}`;
    });
    return h('section', { class: `sit-me is-${st.key}` },
      h('span', { class: 'sit-me-icon' }, icon(onBreak ? 'pause' : 'shield')),
      h('span', { class: 'sit-me-text' }, h('strong', {}, t(onBreak ? 'ops.duty.break' : 'ops.duty.free')), sub),
      h('button', {
        class: `btn sit-me-btn${onBreak ? '' : ' btn-quiet'}`,
        onclick: () => setDuty(onBreak ? 'free' : 'break'),
      }, icon(onBreak ? 'shield' : 'pause'), t(onBreak ? 'ops.sit.toFree' : 'ops.sit.toBreak')));
  }

  function teamRow() {
    const others = ctx.staff.filter((s) => s.id !== ctx.me.id);
    const busy = (s) => ctx.alarms.some((a) => a.staff === s.id && isOpen(a) && a.status !== 'new');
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
