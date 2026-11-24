// Team auf „Start“: wer im Dienst ist (frei / im Einsatz / Pause, an welcher Station) und wer nicht.
// Antippen des Hörers = anrufen. Kollegen stehen nur in dieser Liste – auf der Karte nur, wenn sie
// zu einem Einsatz unterwegs sind (Datenschutz, siehe README).

import { h } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { clock } from '../../js/utils/time.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith } from './alarm-detail.js';
import { roleId } from './shift-start.js';

const ORDER = { free: 0, busy: 1, break: 2 };

/** Zustand eines Kollegen: 'off' (nicht im Dienst) · 'busy' · 'break' · 'free' */
export function staffStateOf(ctx, s) {
  if (!ctx.staffSince?.[s.id] || ctx.staffState[s.id] === 'off') return 'off';
  if (ctx.alarms.some((a) => helpsWith(a, s.id))) return 'busy';
  return ctx.staffState[s.id] === 'break' ? 'break' : 'free';
}

export function teamList(ctx) {
  const rows = ctx.staff.filter((s) => s.id !== ctx.me.id)
    .map((s) => ({ s, st: staffStateOf(ctx, s), d: geoDistance(ctx.myPos(), ctx.staffPos[s.id]?.pos || [s.lat, s.lng]) }));
  const on = rows.filter((r) => r.st !== 'off').sort((a, b) => ORDER[a.st] - ORDER[b.st] || a.d - b.d);
  const off = rows.filter((r) => r.st === 'off').sort((a, b) => a.s.name.localeCompare(b.s.name, 'de'));
  const free = on.filter((r) => r.st === 'free').length;

  return h('section', { class: 'st-team' },
    h('h3', { class: 'ops-h ops-h-count' }, t('st.team.on'), h('span', { class: 'num' }, String(on.length)),
      h('small', { class: 'st-team-free' }, t('st.team.free', { n: free }))),
    on.length ? h('div', { class: 'team-list' }, on.map(row)) : h('p', { class: 'muted' }, t('st.team.none')),
    off.length ? [
      h('h3', { class: 'ops-h ops-h-count st-team-off-h' }, t('st.team.off'), h('span', { class: 'num' }, String(off.length))),
      h('div', { class: 'team-list is-off' }, off.map(row)),
    ] : null);

  function row({ s, st, d }) {
    const info = ctx.shiftInfo?.[s.id];
    const station = info?.station || s.station;
    const since = ctx.staffSince?.[s.id];
    const sub = st === 'off'
      ? t(`ops.role.${roleId(s.role)}`)
      : [station, distance(d), since ? t('ops.start.sinceShort', { t: clock(new Date(since)) }) : null].filter(Boolean).join(' · ');
    return h('div', { class: `team-row is-${st}` },
      h('div', { class: 'team-main' },
        h('span', { class: 'team-avatar' }, s.name[0]),
        h('span', { class: 'team-text' },
          h('strong', {}, s.name, st !== 'off' ? h('small', { class: 'team-role' }, t(`ops.role.${info?.role || roleId(s.role)}`)) : null),
          h('small', {}, sub)),
        h('span', { class: `team-state is-${st}` }, t(`ops.team.${st}`))),
      h('a', { class: 'team-call', href: `tel:${s.phone.replace(/\s/g, '')}`, 'aria-label': t('ops.team.call', { name: s.name }) }, icon('phone')));
  }
}
