// Tab „Schüler“: alle Schüler der Skischule suchen, neu anlegen (mit Chip und Eltern-Code),
// Gruppe wechseln und Chip tauschen.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';
import { infoModal } from '../../js/components/modal.js';
import { chooseModal, formModal } from '../../js/components/choice.js';

export function mountStudents(el, ctx) {
  let query = '';
  let open = null;
  let live = [];
  const list = h('div', { class: 'kid-list' });
  const search = h('input', {
    class: 'os-search', type: 'search', autocomplete: 'off', 'aria-label': t('office.search'),
    oninput: () => {
      query = search.value.trim().toLowerCase();
      fill();
    },
  });

  function build() {
    search.placeholder = t('office.search');
    replace(el,
      h('div', { class: 'os-bar' },
        h('span', { class: 'os-search-wrap' }, icon('search'), search),
        h('button', { class: 'btn os-new', onclick: () => addStudent() }, icon('plus'), h('span', {}, t('office.new')))),
      list);
    fill();
  }

  function fill() {
    live = [];
    const all = ctx.students()
      .filter((k) => !query || `${k.name} ${k.parent?.name} ${k.chip} ${ctx.school.groups[k.group].name}`.toLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name));
    replace(list, all.length ? all.map(row) : h('p', { class: 'ops-foot' }, t('office.search.none')));
    run();
  }

  function row(kid) {
    const g = ctx.school.groups[kid.group];
    const isOpen = open === kid.student;
    const status = h('small', { class: 'kid-status' });
    live.push(() => {
      const p = ctx.pos.get(kid.chip);
      status.textContent = `${g.name} · ${kid.chip ? (p ? ctx.where(p) : t('ops.chips.noSignal')) : t('office.noChip')}`;
    });
    return h('article', { class: `kid${isOpen ? ' is-open' : ''}`, style: { '--c': kid.color } },
      h('button', {
        class: 'kid-head',
        'aria-expanded': String(isOpen),
        onclick: () => {
          open = isOpen ? null : kid.student;
          fill();
        },
      },
      h('span', { class: 'kid-avatar' }, kid.name[0]),
      h('span', { class: 'kid-text' }, h('strong', {}, kid.name, kid.age ? h('span', { class: 'kid-age' }, t('school.age', { n: kid.age })) : null, kid.note ? icon('alert') : null), status),
      h('span', { class: 'os-tag', style: { '--c': g.color } }, g.name)),
      isOpen ? detail(kid) : null);
  }

  function detail(kid) {
    return h('div', { class: 'kid-detail' },
      kid.note ? h('p', { class: `kid-note${/allerg/i.test(kid.note) ? ' is-medical' : ''}` }, icon(/allerg/i.test(kid.note) ? 'heart' : 'alert'), kid.note) : null,
      h('dl', { class: 'kid-facts' },
        h('div', {}, h('dt', {}, t('school.level')), h('dd', {}, kid.level || '–')),
        h('div', {}, h('dt', {}, t('office.teacher')), h('dd', {}, ctx.school.groups[kid.group].teacher)),
        h('div', {}, h('dt', {}, t('ops.fact.chip')), h('dd', { class: 'num' }, kid.chip || '–'))),
      kid.parent ? h('a', { class: 'kid-parent', href: `tel:${kid.parent.phone.replace(/\s/g, '')}` },
        h('span', { class: 'kid-parent-icon' }, icon('phone')),
        h('span', {}, h('strong', {}, kid.parent.name), h('small', {}, `${t('school.parent')} · ${kid.parent.phone}`))) : null,
      h('div', { class: 'ops-tools' },
        h('button', { class: 'ops-tool', onclick: () => ctx.move(kid) }, icon('users'), t('office.move')),
        h('button', { class: 'ops-tool', onclick: () => swapChip(kid) }, icon('battery'), kid.chip ? t('office.chip.swap') : t('office.chip.give')),
        kid.chip ? h('button', {
          class: 'ops-tool',
          onclick: () => {
            const p = ctx.pos.get(kid.chip);
            if (p) ctx.focus([p.lat, p.lng], 17);
          },
        }, icon('locate'), t('school.show')) : null));
  }

  /** Freie Chips (nicht am Berg, nicht vermisst) – voll geladene zuerst */
  async function freeChips() {
    const stock = await api.getSchoolChips(ctx.school.id);
    return stock.filter((c) => c.status === 'free' || c.status === 'charging').sort((a, b) => (b.battery || 0) - (a.battery || 0));
  }

  async function swapChip(kid) {
    const free = await freeChips();
    const chip = await chooseModal({
      title: t('office.chip.title', { name: kid.name }),
      text: t('office.chip.text'),
      cancel: t('cancel'),
      options: [
        ...free.map((c) => ({ value: c.chip, label: c.chip, sub: chipSub(c), icon: 'battery' })),
        ...(kid.chip ? [{ value: '-', label: t('office.chip.remove'), sub: t('office.chip.removeSub'), icon: 'close' }] : []),
      ],
    });
    if (!chip) return;
    const res = await api.setStudentChip(kid.student, chip === '-' ? null : chip);
    toast(res.ok ? t('office.chip.done', { name: kid.name }) : res.error, { icon: res.ok ? 'check' : 'alert' });
  }

  const chipSub = (c) => `${c.battery ?? '–'}% · ${c.status === 'charging' ? t('office.stock.charging') : t('office.stock.free')}`;

  async function addStudent() {
    const free = await freeChips();
    const groups = Object.entries(ctx.school.groups);
    let created = null;
    const data = await formModal({
      title: t('office.new.title'),
      text: t('office.new.text'),
      ok: t('office.new.ok'),
      cancel: t('cancel'),
      fields: [
        { name: 'name', label: t('form.firstName'), required: true },
        { name: 'age', label: t('form.age'), type: 'number', inputmode: 'numeric', half: true, min: 3, max: 99 },
        { name: 'level', label: t('school.level'), half: true },
        { name: 'group', label: t('office.group'), options: groups.map(([id, g]) => ({ value: id, label: `${g.name} · ${g.teacher}` })) },
        { name: 'chip', label: t('ops.fact.chip'), options: [...free.map((c) => ({ value: c.chip, label: `${c.chip} · ${chipSub(c)}` })), { value: '', label: t('office.chip.later') }] },
        { name: 'parentName', label: t('school.parent'), half: true },
        { name: 'parentPhone', label: t('form.phone'), type: 'tel', half: true, required: true },
        { name: 'note', label: t('office.note'), placeholder: t('office.note.ph') },
      ],
      check: async (d) => {
        const res = await api.addStudent(ctx.school.id, {
          name: d.name, age: d.age, level: d.level, group: d.group, chip: d.chip || null, note: d.note,
          parent: { name: d.parentName || '–', phone: d.parentPhone },
        });
        if (!res.ok) return res.error;
        created = res.student;
        return null;
      },
    });
    if (!data || !created) return;
    showCode(created);
  }

  /** Eltern-Code einmal groß zeigen – den schreibt das Büro auf den Beleg oder schickt ihn per SMS */
  function showCode(s) {
    infoModal({
      label: t('office.code.title'),
      closeLabel: t('close'),
      body: h('div', { class: 'os-code' },
        h('span', { class: 'os-code-icon' }, icon('check')),
        h('h2', { class: 'title' }, t('office.code.title')),
        h('p', { class: 'muted' }, t('office.code.text', { name: s.name })),
        h('p', { class: 'os-code-box num' }, s.parentCode),
        h('small', { class: 'muted' }, t('office.code.hint', { name: s.name }))),
    });
  }

  const run = () => live.forEach((fn) => fn());
  build();
  return {
    update(rebuild) {
      if (rebuild) build();
      else run();
    },
    destroy() {},
  };
}
