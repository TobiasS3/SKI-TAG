// Tab „Start“ – was man zu Schichtbeginn und zwischendurch wissen will. Jede Angabe steht nur HIER
// (Notrufe, Kollegen frei und Böen stehen im Balken oben, Details zum Wetter unter „Wetter“):
//   Allgemeines       Begrüßung, Aufgabe, Betriebszeit heute mit Restzeit
//   Meine Arbeitszeit Dienstbeginn, Arbeitszeit, Pausen – mit Pause-Knopf
//   Kollegen          wer im Dienst ist, wo, frei / Einsatz / Pause, anrufen
//   Betriebsstart     wer welchen Lift heute in Betrieb genommen hat (steht nicht unter „Infos“)

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState } from '../../js/services/lift-status.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith } from './alarm-detail.js';
import { roleId } from './shift-start.js';

const LIFT_REFRESH_MS = 30000;

export function mountStart(el, ctx, { setDuty }) {
  const lifts = liftList(ctx.skimap);
  let liftStatus = null;
  let live = [];

  async function loadLifts() {
    liftStatus = await api.getLiftStatus().catch(() => null);
    build();
    run();
  }
  const timer = setInterval(loadLifts, LIFT_REFRESH_MS);

  function build() {
    live = [];
    replace(el, hello(), myTime(), team(), startup());
  }

  // --- Allgemeines -------------------------------------------------------------------------------
  function hello() {
    const hour = clockNow().getHours();
    const greet = t(hour < 11 ? 'ops.shift.morning' : hour < 17 ? 'ops.shift.day' : 'ops.shift.evening', { name: ctx.me.name });
    const role = t(`ops.role.${ctx.shiftInfo?.[ctx.me.id]?.role || roleId(ctx.me.role)}`);
    const hours = h('p', { class: 'st-hours' });
    live.push(() => {
      const span = operatingHours();
      if (!span) {
        hours.textContent = role;
        return;
      }
      const left = span.close - clockNow().getTime();
      hours.replaceChildren(
        h('span', {}, role),
        h('span', {}, t('ops.start.hours', { from: hhmm(span.open), to: hhmm(span.close) })),
        h('b', { class: 'num' }, left > 0 ? t('ops.start.left', { t: hm(left) }) : t('ops.start.closed')));
    });
    return h('section', { class: 'st-hello' }, h('h1', {}, greet), hours);
  }

  /** Betriebszeit des Gebiets heute: frühester Start, spätestes Ende aller Lifte */
  function operatingHours() {
    if (!liftStatus) return null;
    const day = clockNow();
    const at = (s) => {
      const [hh, mm] = s.split(':').map(Number);
      const d = new Date(day);
      d.setHours(hh, mm, 0, 0);
      return d.getTime();
    };
    const spans = lifts.map((x) => liftState(liftStatus, x.lift.name, day)).filter((s) => s.open && s.close);
    if (!spans.length) return null;
    return { open: Math.min(...spans.map((s) => at(s.open))), close: Math.max(...spans.map((s) => at(s.close))) };
  }

  // --- Meine Arbeitszeit -------------------------------------------------------------------------
  function myTime() {
    const busy = ctx.alarms.some((a) => helpsWith(a, ctx.me.id));
    const onBreak = !busy && ctx.staffState[ctx.me.id] === 'break';
    const v = { start: h('dd', { class: 'num' }), work: h('dd', { class: 'num' }), pause: h('dd', { class: 'num' }) };
    live.push(() => {
      const s = shiftOf(ctx);
      const nowMs = clockNow().getTime();
      v.start.textContent = s.start ? clock(new Date(s.start)) : '–';
      v.work.textContent = s.start ? hm(nowMs - s.start - s.breakMs) : '–';
      v.pause.textContent = s.pauses.length ? `${hm(s.breakMs)} · ${s.pauses.length}×` : '–';
    });
    const btn = busy
      ? h('p', { class: 'st-note' }, t('ops.start.busyNote'))
      : h('button', {
        class: `tl-btn${onBreak ? ' tl-btn-go' : ''}`,
        onclick: () => setDuty(onBreak ? 'free' : 'break'),
      }, icon(onBreak ? 'shield' : 'pause'), t(onBreak ? 'ops.sit.toFree' : 'ops.sit.toBreak'));
    return h('section', { class: 'st-sec' },
      h('h2', { class: 'ops-h' }, t('ops.start.myTime')),
      h('dl', { class: 'st-time' },
        h('div', {}, h('dt', {}, t('ops.start.since')), v.start),
        h('div', {}, h('dt', {}, t('ops.start.work')), v.work),
        h('div', {}, h('dt', {}, t('ops.start.pauses')), v.pause)),
      btn);
  }

  // --- Kollegen im Dienst ------------------------------------------------------------------------
  function team() {
    const others = ctx.staff.filter((s) => s.id !== ctx.me.id);
    const state = (s) => (ctx.alarms.some((a) => helpsWith(a, s.id)) ? 'busy' : ctx.staffState[s.id] === 'break' ? 'break' : 'free');
    const rows = others
      .map((s) => ({ s, st: state(s), d: geoDistance(ctx.myPos(), ctx.staffPos[s.id]?.pos || [s.lat, s.lng]) }))
      .sort((a, b) => a.d - b.d);
    return h('section', { class: 'st-sec st-team' },
      h('h2', { class: 'ops-h' }, t('ops.start.team'), h('span', { class: 'num' }, String(others.length))),
      h('div', { class: 'team-list' }, rows.map(({ s, st, d }) => {
        const station = ctx.shiftInfo?.[s.id]?.station || s.station;
        const since = ctx.staffSince?.[s.id];
        return h('div', { class: `team-row is-${st}` },
          h('div', { class: 'team-main' },
            h('span', { class: 'team-avatar' }, s.name[0]),
            h('span', { class: 'team-text' },
              h('strong', {}, s.name),
              h('small', {}, [station, distance(d), since ? t('ops.start.sinceShort', { t: clock(new Date(since)) }) : null].filter(Boolean).join(' · '))),
            h('span', { class: `team-state is-${st}` }, t(`ops.team.${st}`))),
          h('a', { class: 'team-call', href: `tel:${s.phone.replace(/\s/g, '')}`, 'aria-label': t('ops.team.call', { name: s.name }) }, icon('phone')));
      })));
  }

  // --- Betriebsstart: wer hat welchen Lift in Betrieb genommen -------------------------------------
  function startup() {
    const list = (ctx.feed || []).filter((f) => f.kind === 'lift' && f.status === 'start').sort((a, b) => a.at - b.at);
    if (!list.length) return null;
    const code = (name) => lifts.find((x) => x.lift.name === name)?.lift.code;
    return h('section', { class: 'st-sec' },
      h('h2', { class: 'ops-h' }, t('ops.start.startup'), h('span', { class: 'num' }, String(list.length))),
      h('ol', { class: 'st-startup' }, list.map((f) => h('li', {},
        h('span', { class: 'num st-startup-time' }, clock(new Date(f.at))),
        h('span', { class: 'st-startup-code' }, code(f.lift) || icon('gondola')),
        h('span', { class: 'st-startup-text' }, h('strong', {}, f.lift), h('small', {}, f.by))))));
  }

  const run = () => live.forEach((fn) => fn());

  loadLifts();

  return {
    update(rebuild) {
      if (rebuild) build();
      run();
    },
    refresh: loadLifts,
    destroy() {
      clearInterval(timer);
    },
  };
}

/** Meine Schicht aus dem Dienst-Verlauf: Beginn und Pausen */
export function shiftOf(ctx) {
  const log = ctx.shift || [];
  const start = log.find((e) => e.value === 'start')?.at ?? ctx.staffSince?.[ctx.me.id] ?? null;
  const pauses = [];
  let open = null;
  for (const e of log) {
    if (e.value === 'break' && !open) open = { from: e.at, to: null };
    else if (e.value === 'free' && open) {
      open.to = e.at;
      pauses.push(open);
      open = null;
    }
  }
  if (open) pauses.push(open);
  const nowMs = clockNow().getTime();
  const breakMs = pauses.reduce((s, p) => s + ((p.to ?? nowMs) - p.from), 0);
  return { start, pauses, breakMs };
}

/** 0:05 · 3:40 (Stunden:Minuten) */
function hm(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

const hhmm = (ms) => clock(new Date(ms));
