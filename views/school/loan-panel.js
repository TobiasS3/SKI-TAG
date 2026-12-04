// Tab „Ausleihe“ (nur Privatlehrer): Privatlehrer leihen die Chips am Automaten (oder bei der Bergbahn)
// und müssen sie am Abend zurückgeben – anders als normale Skischulen, die eigene Chips und Ladestationen haben.
//
// Zeigt: wo und seit wann geliehen, Rückgabe bis …, jeden Chip (eigener, Schüler, noch frei, zurück).
// Freien Chip einem Schüler geben, Chips zurückgeben (echt bestätigt das der Automat beim Einwerfen).

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { todayAt, now as clockNow } from '../../js/utils/time.js';
import { duration } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';
import { confirmModal } from '../../js/components/modal.js';
import { formModal } from '../../js/components/choice.js';

export function mountLoan(el, ctx) {
  let loans = [];
  let timer = 0;

  async function load() {
    loans = await api.getLoans(ctx.school.id, ctx.session.name);
    build();
  }

  function build() {
    if (!loans.length) {
      replace(el, h('section', { class: 'loan-empty' }, icon('battery'),
        h('strong', {}, t('loan.none')), h('small', {}, t('loan.none.text'))));
      return;
    }
    replace(el, loans.map(card), h('p', { class: 'ops-foot' }, t('loan.foot')));
    tick();
  }

  function card(loan) {
    const open = loan.chips.filter((c) => !c.returned);
    const done = open.length === 0;
    const deadline = h('span', { class: 'loan-left num', 'data-by': loan.returnBy });
    return h('section', { class: `loan${done ? ' is-done' : ''}` },
      h('div', { class: 'loan-head' },
        h('span', { class: 'loan-icon' }, icon(done ? 'check' : 'battery')),
        h('span', { class: 'loan-text' },
          h('small', {}, loan.place ? t('loan.from', { place: loan.place, time: loan.since }) : t('loan.since', { time: loan.since })),
          h('strong', {}, done ? t('loan.allBack') : t('loan.returnBy', { time: loan.returnBy }))),
        done ? null : deadline),
      h('div', { class: 'loan-stats' },
        stat(loan.chips.length, t('loan.stat.total')),
        stat(loan.chips.filter((c) => c.name).length, t('loan.stat.students')),
        stat(loan.chips.length - open.length, t('loan.stat.back'))),
      h('ul', { class: 'loan-chips' }, loan.chips.map((c) => chipRow(loan, c))),
      done ? null : h('button', { class: 'btn btn-block loan-return', onclick: () => giveBack(loan, open.map((c) => c.chip)) },
        icon('download'), t('loan.returnAll', { n: open.length })),
      done ? null : h('p', { class: 'loan-where' }, icon('flag'),
        ctx.school.returnAt ? t('loan.where', { places: ctx.school.returnAt.join(' · ') }) : t('loan.whereAny')));
  }

  const stat = (n, label) => h('span', {}, h('strong', { class: 'num' }, String(n)), h('small', {}, label));

  function chipRow(loan, c) {
    const who = c.role === 'teacher' ? t('loan.chip.mine') : c.name || t('loan.chip.free');
    return h('li', { class: `loan-chip${c.returned ? ' is-back' : ''}${!c.name && c.role !== 'teacher' ? ' is-free' : ''}` },
      h('span', { class: 'loan-chip-nr num' }, c.chip.replace('CHIP-', '')),
      h('span', { class: 'loan-chip-who' }, h('strong', {}, who),
        h('small', {}, c.returned ? t('loan.chip.back', { time: c.returned }) : t('loan.chip.out'))),
      c.returned ? icon('check')
        : !c.name && c.role !== 'teacher'
          ? h('button', { class: 'ops-tool', onclick: () => addStudent(loan, c.chip) }, icon('plus'), t('loan.chip.assign'))
          : h('button', { class: 'ops-tool', onclick: () => giveBack(loan, [c.chip]) }, t('loan.chip.return')));
  }

  async function addStudent(loan, chip) {
    const data = await formModal({
      title: t('loan.assign.title', { chip }),
      text: t('loan.assign.text'),
      ok: t('loan.assign.ok'),
      cancel: t('cancel'),
      fields: [
        { name: 'name', label: t('form.firstName'), required: true },
        { name: 'age', label: t('form.age'), type: 'number', inputmode: 'numeric', half: true, min: 3, max: 99 },
        { name: 'level', label: t('school.level'), half: true },
        { name: 'parentName', label: t('form.contact') },
        { name: 'parentPhone', label: t('form.phone'), type: 'tel', required: true },
      ],
      check: async (d) => {
        const res = await api.loanAddStudent(ctx.school.id, loan.id, {
          chip, name: d.name, age: d.age, level: d.level, parent: { name: d.parentName || d.name, phone: d.parentPhone },
        });
        return res.ok ? null : res.error;
      },
    });
    if (data) toast(t('loan.assign.done', { name: data.name }), { icon: 'check' });
  }

  async function giveBack(loan, chips) {
    const ok = await confirmModal({
      title: chips.length > 1 ? t('loan.return.titleMany', { n: chips.length }) : t('loan.return.title', { chip: chips[0] }),
      text: t('loan.return.text'),
      ok: t('loan.return.ok'),
      cancel: t('cancel'),
    });
    if (!ok) return;
    const res = await api.returnChips(ctx.school.id, loan.id, chips);
    if (!res.ok) return toast(res.error, { icon: 'alert' });
    toast(res.status === 'returned' ? t('loan.allBack') : t('loan.return.done', { n: res.open.length }), { icon: 'check', ms: 5000 });
    load();
  }

  /** Restzeit bis zur Rückgabe, orange ab 30 min, rot ist dem Notruf vorbehalten → dunkel wenn zu spät */
  function tick() {
    const now = clockNow();
    let soon = false;
    el.querySelectorAll('.loan-left').forEach((d) => {
      const left = (todayAt(d.dataset.by) - now) / 1000;
      d.textContent = left > 0 ? duration(left) : t('loan.late');
      d.classList.toggle('is-soon', left > 0 && left < 1800);
      d.classList.toggle('is-late', left <= 0);
      soon ||= left < 1800;
    });
    ctx.sheet.badge('loan', soon && loans.some((l) => l.status !== 'returned'));
  }

  load();
  timer = setInterval(tick, 15000);
  return {
    update(rebuild) {
      if (rebuild) load();
    },
    destroy() {
      clearInterval(timer);
    },
  };
}
