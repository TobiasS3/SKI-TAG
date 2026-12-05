// Tab „Chips“: Bestand der Skischule. Normale Skischulen behalten Chips und Ladestationen –
// hier sieht das Büro, wie viele am Berg sind, welche laden, welche frei sind und welche fehlen.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { icon } from '../../js/components/icons.js';

const ORDER = ['assigned', 'charging', 'free', 'lost'];

export function mountChips(el, ctx) {
  let filter = null;
  let stock = [];
  let stations = [];

  async function load() {
    [stock, stations] = await Promise.all([api.getSchoolChips(ctx.school.id), api.getStations(ctx.school.id)]);
    build();
  }

  function build() {
    const by = (s) => stock.filter((c) => c.status === s);
    const lost = by('lost');
    ctx.sheet.badge('chips', lost.length > 0);
    const shown = (filter ? by(filter) : stock).slice().sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.chip.localeCompare(b.chip));
    replace(el,
      h('div', { class: 'oc-tiles' }, ORDER.map((s) => h('button', {
        class: `oc-tile is-${s}${filter === s ? ' is-on' : ''}`,
        'aria-pressed': String(filter === s),
        onclick: () => {
          filter = filter === s ? null : s;
          build();
        },
      }, h('strong', { class: 'num' }, String(by(s).length)), h('small', {}, t(`office.stock.${s}`))))),
      lost.length ? h('p', { class: 'oc-lost' }, icon('alert'), t('office.stock.lostHint', { n: lost.length })) : null,
      h('h3', { class: 'ops-h' }, t('office.stations')),
      stations.map(station),
      h('h3', { class: 'ops-h' }, filter ? t(`office.stock.${filter}`) : t('office.stock.all', { n: stock.length })),
      h('ul', { class: 'oc-list' }, shown.map(row)));
  }

  function station(s) {
    const full = s.chips.filter((c) => c.full).length;
    return h('section', { class: 'oc-station' },
      h('span', { class: 'oc-station-icon' }, icon('battery')),
      h('span', { class: 'team-text' },
        h('strong', {}, s.name),
        h('small', {}, [s.place, t('office.station.fill', { n: s.chips.length, slots: s.slots, full })].filter(Boolean).join(' · '))),
      h('span', { class: 'oc-slots', style: { '--n': s.slots }, 'aria-hidden': 'true' },
        Array.from({ length: s.slots }, (_, i) => {
          const c = s.chips[i];
          return h('i', { class: c ? (c.full ? 'is-full' : 'is-charging') : '' });
        })));
  }

  function row(c) {
    const g = c.group ? ctx.school.groups[c.group] : null;
    const withGroup = (text) => (g ? `${text} · ${g.name}` : text);
    const who = c.name ? withGroup(c.name)
      : c.teacher ? withGroup(`${c.teacher} (${t('office.teacher')})`)
        : c.status === 'charging' ? stations.find((s) => s.id === c.station)?.name || t('office.stock.charging')
          : c.note || t(`office.stock.${c.status}`);
    const bat = c.battery ?? ctx.pos.get(c.chip)?.battery;
    return h('li', { class: `oc-row is-${c.status}` },
      h('span', { class: 'oc-nr num' }, c.chip.replace('CHIP-', '')),
      h('span', { class: 'team-text' }, h('strong', {}, who), h('small', {}, t(`office.stock.${c.status}`))),
      bat != null ? h('span', { class: `kid-bat num${bat < 20 ? ' is-low' : ''}` }, `${bat}%`) : null);
  }

  load();
  return {
    update(rebuild) {
      if (rebuild) load();
    },
    destroy() {},
  };
}
