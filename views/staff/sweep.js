// Schlusskontrolle (Pistenschluss): Am Abend fährt der Pistendienst jeden Abschnitt ein letztes Mal ab
// und meldet ihn „frei“ – erst dann ist der Berg leer. Ab 30 min vor Betriebsschluss auf der Lage.
//
// Mit dem Chip geht etwas, das es sonst nicht gibt: Die App zählt, wie viele Miet-Chips noch am Berg sind –
// NUR die Zahl je Abschnitt, keine Positionen, keine Namen (Datenschutz, siehe api.js).
// Bleibt am Ende ein Chip übrig: an der Kassa mit den Mietbelegen abgleichen, ggf. Suchauftrag.
//
//   ctx.sweep = { startedAt, sectors: [{ id, name, pos, chips, status: 'open'|'checking'|'clear', by, at }] } | null

import { h } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';

export const SWEEP_BEFORE_MS = 30 * 60000;

export function renderSweep(ctx, { closeAt }) {
  const sw = ctx.sweep;
  if (!sw) {
    // Noch nicht begonnen: erst kurz vor Betriebsschluss zeigen
    if (!closeAt || clockNow().getTime() < closeAt - SWEEP_BEFORE_MS) return null;
    return h('section', { class: 'sw is-ready' },
      h('div', { class: 'sw-head' },
        h('span', { class: 'sw-icon' }, icon('flag')),
        h('span', { class: 'sw-title' }, h('strong', {}, t('sw.title')), h('small', {}, t('sw.ready', { time: clock(new Date(closeAt)) })))),
      h('button', { class: 'btn btn-sun btn-block sw-go', onclick: () => api.sweepAction('start') }, icon('flag'), t('sw.start')));
  }

  const me = ctx.me.id;
  const sectors = sw.sectors;
  const clear = sectors.filter((s) => s.status === 'clear').length;
  const done = clear === sectors.length;
  // Am Berg = in den Abschnitten; am Ende bleiben nur Chips, die nicht zurückgegeben wurden (Hotel, Hütte …)
  const left = sectors.reduce((n, s) => n + (s.chips || 0), 0) + (done ? sw.unreturned || 0 : 0);
  const mine = sectors.find((s) => s.status === 'checking' && s.by === me);
  const myPos = ctx.myPos();
  const suggest = !mine && !done
    ? sectors.filter((s) => s.status === 'open').sort((a, b) => geoDistance(myPos, a.pos) - geoDistance(myPos, b.pos))[0]
    : null;

  const bar = h('ol', { class: 'sw-bar', 'aria-hidden': 'true' },
    sectors.map((s) => h('li', { class: `is-${s.status}${s.by === me ? ' is-me' : ''}` })));

  let action = null;
  if (mine) {
    action = h('div', { class: 'sw-mine' },
      h('p', {}, h('small', {}, t('sw.yours')), h('strong', {}, mine.name),
        h('span', { class: 'sw-chips num' }, t(mine.chips ? 'sw.chipsIn' : 'sw.chipsNone', { n: mine.chips }))),
      h('button', { class: 'btn btn-block sw-clear', onclick: () => clearSector(mine) }, icon('check'), t('sw.clear')));
  } else if (suggest) {
    action = h('div', { class: 'sw-mine is-suggest' },
      h('p', {}, h('small', {}, t('sw.suggest')), h('strong', {}, suggest.name),
        h('span', { class: 'sw-chips num' }, t(suggest.chips ? 'sw.chipsIn' : 'sw.chipsNone', { n: suggest.chips }))),
      h('button', { class: 'btn btn-sun btn-block', onclick: () => claim(suggest) }, icon('piste'), t('sw.claim')));
  }

  return h('section', { class: `sw${done ? ' is-done' : ''}` },
    h('div', { class: 'sw-head' },
      h('span', { class: 'sw-icon' }, icon(done ? 'check' : 'flag')),
      h('span', { class: 'sw-title' },
        h('strong', {}, t(done ? 'sw.doneTitle' : 'sw.title')),
        h('small', {}, t('sw.progress', { n: clear, total: sectors.length }))),
      h('span', { class: 'sw-left' }, h('b', { class: 'num' }, String(left)), h('small', {}, t('sw.leftLabel')))),
    bar,
    action,
    done && left ? h('p', { class: 'sw-missing' }, icon('alert'), h('span', {},
      h('strong', {}, t('sw.missing', { n: left })),
      h('small', {}, t('sw.missingHint')))) : null,
    h('details', { class: 'sw-list' },
      h('summary', {}, t('sw.all'), icon('chevron')),
      h('ul', {}, sectors.map((s) => h('li', { class: `is-${s.status}` },
        h('i', { 'aria-hidden': 'true' }),
        h('span', {}, h('strong', {}, s.name), h('small', {}, sectorLine(s, ctx))),
        h('b', { class: 'num' }, String(s.chips || 0)))))),
    h('p', { class: 'ops-foot' }, t('sw.privacy')));

  async function claim(s) {
    await api.sweepAction('claim', { sector: s.id, staff: me });
    toast(t('sw.claimed', { name: s.name }), { icon: 'piste' });
  }

  async function clearSector(s) {
    const ok = await confirmModal({
      title: t('sw.clear.title', { name: s.name }),
      text: s.chips ? t('sw.clear.textChips', { n: s.chips }) : t('sw.clear.text'),
      ok: t('sw.clear'), cancel: t('cancel'),
    });
    if (!ok) return;
    await api.sweepAction('clear', { sector: s.id, staff: me });
    toast(t('sw.cleared', { name: s.name }), { icon: 'check' });
  }
}

function sectorLine(s, ctx) {
  if (s.status === 'clear') return t('sw.line.clear', { name: ctx.staffName(s.by), time: clock(new Date(s.at)) });
  if (s.status === 'checking') return s.by === ctx.me.id ? t('sw.line.me') : t('sw.line.checking', { name: ctx.staffName(s.by) });
  return t('sw.line.open');
}
