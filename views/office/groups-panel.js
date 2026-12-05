// Tab „Gruppen“: jede Gruppe mit Lehrer, Ort, Kinderzahl und wie viele beisammen sind.
// Aufklappen → Kinder der Gruppe mit Abstand zum Lehrer, Akku und „Gruppe wechseln“.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';

export function mountGroups(el, ctx) {
  let live = [];

  function build() {
    live = [];
    const groups = Object.entries(ctx.school.groups);
    replace(el,
      h('section', { class: 'sc-head' },
        h('span', { class: 'sc-logo' }, icon('cap')),
        h('span', { class: 'sc-text' }, h('strong', {}, ctx.school.name), h('small', {}, ctx.school.office))),
      h('h3', { class: 'ops-h' }, t('school.groups')),
      h('div', { class: 'og-list' }, groups.map(([id, g]) => card(id, g))));
  }

  function card(id, g) {
    const open = ctx.openGroup === id;
    const where = h('small', {});
    const count = h('span', { class: 'og-count num' });
    const item = h('article', { class: `og${open ? ' is-open' : ''}`, style: { '--c': g.color } },
      h('button', {
        class: 'og-head',
        'aria-expanded': String(open),
        onclick: () => {
          ctx.openGroup = open ? null : id;
          build();
          run();
          if (!open) ctx.showGroup(id);
        },
      },
      h('span', { class: 'sc-badge', style: { '--c': g.color } }, icon('cap')),
      h('span', { class: 'team-text' }, h('strong', {}, g.name), where),
      count),
      open ? kids(id, g) : null);
    live.push(() => {
      const l = ctx.live[id];
      const near = l ? l.kids.filter((p) => geoDistance([p.lat, p.lng], [l.teacher.lat, l.teacher.lng]) <= (g.radius || 150)).length : 0;
      where.textContent = `${g.teacher} · ${l ? ctx.where(l.teacher) : '–'} · ${t('school.pickup.title')} ${g.pickup?.time || ''}`;
      count.replaceChildren(String(near), h('small', {}, `/${g.kids.length}`));
      item.classList.toggle('is-missing', l && near < g.kids.length);
      item.classList.toggle('has-alarm', ctx.alarms.some((a) => g.kids.some((k) => k.chip === a.chip)));
    });
    return item;
  }

  function kids(id, g) {
    return h('div', { class: 'og-kids' },
      g.phone ? h('a', { class: 'kid-parent', href: `tel:${g.phone.replace(/\s/g, '')}` },
        h('span', { class: 'kid-parent-icon' }, icon('phone')),
        h('span', {}, h('strong', {}, g.teacher), h('small', {}, `${t('office.teacher')} · ${g.phone}`))) : null,
      g.kids.length ? null : h('p', { class: 'ops-foot' }, t('office.group.empty')),
      g.kids.map((kid) => {
        const status = h('small', {});
        live.push(() => {
          const l = ctx.live[id];
          const p = ctx.pos.get(kid.chip);
          if (!kid.chip) status.textContent = t('office.noChip');
          else if (!p || !l) status.textContent = t('ops.chips.noSignal');
          else status.textContent = `${distance(geoDistance([p.lat, p.lng], [l.teacher.lat, l.teacher.lng]))} ${t('office.fromTeacher')} · ${p.battery}%`;
        });
        return h('div', { class: 'og-kid', style: { '--c': kid.color } },
          h('span', { class: 'kid-avatar' }, kid.name[0]),
          h('span', { class: 'kid-text' }, h('strong', {}, kid.name, kid.age ? h('span', { class: 'kid-age' }, t('school.age', { n: kid.age })) : null, kid.note ? icon('alert') : null), status),
          h('button', { class: 'ops-tool', onclick: () => ctx.move(kid) }, icon('users'), t('office.move')));
      }));
  }

  const run = () => live.forEach((fn) => fn());
  build();
  run();
  return {
    update(rebuild) {
      if (rebuild) build();
      run();
    },
    destroy() {},
  };
}
