// Tab „Team“ mit Umschalter Meldungen | Kollegen:
//   Meldungen  „Was passiert“ + „Meldung an alle“ (ticker.js)
//   Kollegen   wer im Dienst ist, wo, frei / im Einsatz / Pause – antippen = anrufen
// Kollegen stehen nur hier in der Liste, auf der Karte nur, wenn sie zu einem Einsatz unterwegs sind.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { clock } from '../../js/utils/time.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith } from './alarm-detail.js';
import { mountTicker } from './ticker.js';
import { roleId } from './shift-start.js';

export function mountTeam(el, ctx) {
  let mode = 'feed';
  const seg = h('div', { class: 'seg lc-mode', role: 'group' });
  const feedEl = h('section', { class: 'tk' });
  const teamEl = h('section', { class: 'tm', hidden: true });
  replace(el, seg, feedEl, teamEl);
  const ticker = mountTicker(feedEl, ctx);

  function renderSeg() {
    const free = others().filter((s) => state(s) === 'free').length;
    replace(seg, ['feed', 'team'].map((m) => h('button', {
      class: 'seg-btn', 'aria-pressed': String(m === mode),
      onclick: () => show(m),
    }, icon(m === 'feed' ? 'message' : 'users'), t(`tm.${m}`), m === 'team' ? h('span', { class: 'seg-n num' }, String(free)) : null)));
  }

  function show(m) {
    mode = m;
    feedEl.hidden = m !== 'feed';
    teamEl.hidden = m !== 'team';
    renderSeg();
    if (m === 'team') renderTeam();
  }

  const others = () => ctx.staff.filter((s) => s.id !== ctx.me.id);
  const state = (s) => (ctx.alarms.some((a) => helpsWith(a, s.id)) ? 'busy' : ctx.staffState[s.id] === 'break' ? 'break' : 'free');

  function renderTeam() {
    const rows = others()
      .map((s) => ({ s, st: state(s), d: geoDistance(ctx.myPos(), ctx.staffPos[s.id]?.pos || [s.lat, s.lng]) }))
      .sort((a, b) => (a.st === 'free' ? 0 : 1) - (b.st === 'free' ? 0 : 1) || a.d - b.d);
    const count = (k) => rows.filter((r) => r.st === k).length;
    replace(teamEl,
      h('div', { class: 'ops-stats' },
        stat(count('free'), t('ops.team.free')),
        stat(count('busy'), t('ops.team.busy'), count('busy') ? 'is-sos' : ''),
        stat(count('break'), t('ops.team.break'))),
      h('div', { class: 'team-list' }, rows.map(({ s, st, d }) => {
        const info = ctx.shiftInfo?.[s.id];
        const station = info?.station || s.station;
        const since = ctx.staffSince?.[s.id];
        return h('div', { class: `team-row is-${st}` },
          h('div', { class: 'team-main' },
            h('span', { class: 'team-avatar' }, s.name[0]),
            h('span', { class: 'team-text' },
              h('strong', {}, s.name, h('small', { class: 'team-role' }, t(`ops.role.${info?.role || roleId(s.role)}`))),
              h('small', {}, [station, distance(d), since ? t('ops.start.sinceShort', { t: clock(new Date(since)) }) : null].filter(Boolean).join(' · '))),
            h('span', { class: `team-state is-${st}` }, t(`ops.team.${st}`))),
          h('a', { class: 'team-call', href: `tel:${s.phone.replace(/\s/g, '')}`, 'aria-label': t('ops.team.call', { name: s.name }) }, icon('phone')));
      })));
  }

  show('feed');

  return {
    update(rebuild) {
      ticker.update();
      if (rebuild) {
        renderSeg();
        if (mode === 'team') renderTeam();
      }
    },
    /** Von der Lage: „Meldung schreiben“ */
    compose() {
      show('feed');
      ticker.compose();
    },
    refresh() {
      ticker.refresh();
      renderSeg();
      if (mode === 'team') renderTeam();
    },
  };
}

function stat(n, label, cls = '') {
  return h('div', { class: `ops-stat ${cls}` }, h('strong', { class: 'num' }, String(n)), h('small', {}, label));
}
