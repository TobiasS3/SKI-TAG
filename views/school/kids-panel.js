// Liste der Teilnehmer (Hauptseite der Lehrer-Ansicht): jedes Kind / jeder Teilnehmer mit Abstand, Akku,
// Telefon (Eltern bzw. Teilnehmer), wichtigen Hinweisen (Allergie, Abholung …), Lernstufe – und im Notfall
// „Pistenrettung rufen“ (SOS wie vom Chip) bzw. „Bergbahn: Suche“, wenn jemand verschwunden ist.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';

const LOW = 20;

export function mountKids(el, ctx) {
  let live = [];

  function build() {
    live = [];
    // Weit weg / SOS zuerst – wer gebraucht wird, steht oben
    const rank = (k) => (ctx.alarms.some((a) => a.chip === k.chip) ? 0 : ctx.isAway(k.chip) ? 1 : 2);
    const kids = [...ctx.kids].sort((a, b) => rank(a) - rank(b));
    replace(el, h('div', { class: 'kid-list' }, kids.map(row)));
  }

  // --- Liste --------------------------------------------------------------------------
  function row(kid) {
    const open = ctx.selected === kid.chip;
    const status = h('small', { class: 'kid-status' });
    const bat = h('span', { class: 'kid-bat num' });
    const item = h('article', { class: `kid${open ? ' is-open' : ''}`, style: { '--c': kid.color } },
      h('button', {
        class: 'kid-head',
        'aria-expanded': String(open),
        onclick: () => {
          if (open) {
            ctx.selected = null;
            build();
            run();
          } else {
            ctx.selectKid(kid.chip);
          }
        },
      },
      h('span', { class: 'kid-avatar' }, kid.name[0]),
      h('span', { class: 'kid-text' },
        h('strong', {}, kid.name, h('span', { class: 'kid-age' }, t('school.age', { n: kid.age })), kid.note ? icon('alert') : null),
        status),
      bat),
      open ? detail(kid) : null);

    live.push(() => {
      const p = ctx.live.get(kid.chip);
      const away = ctx.isAway(kid.chip);
      const alarm = ctx.alarms.find((a) => a.chip === kid.chip);
      item.classList.toggle('is-away', away);
      item.classList.toggle('has-alarm', alarm?.type === 'sos');
      item.classList.toggle('has-search', alarm?.type === 'search');
      if (!p) {
        status.textContent = t('ops.chips.noSignal');
        return;
      }
      const d = distance(ctx.distTo(kid.chip) ?? 0);
      const says = ctx.course.status[kid.chip]; // Teilnehmer hat selbst etwas gemeldet
      item.classList.toggle('has-status', !!says);
      const doing = alarm ? t(`school.alarm.${alarm.type}.${alarm.status}`)
        : says ? t(`course.status.${says.state}`)
        : away ? t('school.kid.away')
          : p.kind === 'lift' ? t('school.kid.lift')
            : p.speed > 1 ? t('school.kid.skiing') : t('school.kid.standing');
      status.textContent = `${d} · ${doing}`;
      bat.textContent = p.battery < LOW ? `${p.battery}%` : ''; // nur zeigen, wenn es eng wird
      bat.classList.toggle('is-low', p.battery < LOW);
    });
    return item;
  }

  function detail(kid) {
    const where = h('span', {});
    live.push(() => {
      where.textContent = ctx.where(ctx.live.get(kid.chip));
    });
    const levels = ctx.group.levels || [];
    const lvl = ctx.course.progress[kid.chip] ?? levels.indexOf(kid.level);
    const phone = kid.parent?.phone || kid.phone;
    return h('div', { class: 'kid-detail' },
      kid.note ? h('p', { class: `kid-note${/allerg/i.test(kid.note) ? ' is-medical' : ''}` }, icon(/allerg/i.test(kid.note) ? 'heart' : 'alert'), kid.note) : null,
      levels.length ? h('div', { class: 'kid-levels' },
        h('small', {}, t('school.progress')),
        h('ol', {}, levels.map((name, i) => h('li', {}, h('button', {
          class: i < lvl ? 'is-done' : i === lvl ? 'is-now' : '',
          'aria-pressed': String(i === lvl),
          onclick: () => {
            ctx.setLevel(kid, i);
            toast(t('school.progress.set', { name: kid.name, level: name }), { icon: 'check' });
          },
        }, h('i', { 'aria-hidden': 'true' }), h('span', {}, name)))))) : null,
      h('p', { class: 'kid-where' }, icon('locate'), where),
      phone ? h('a', { class: 'kid-parent', href: `tel:${phone.replace(/\s/g, '')}` },
        h('span', { class: 'kid-parent-icon' }, icon('phone')),
        h('span', {}, h('strong', {}, kid.parent?.name || kid.name),
          h('small', {}, `${t(kid.parent ? 'school.parent' : 'school.participant')} · ${phone}`))) : null,
      h('div', { class: 'ops-tools' },
        h('button', { class: 'ops-tool', onclick: () => beep(kid) }, icon('vibrate'), t('school.beep')),
        h('button', {
          class: 'ops-tool',
          onclick: () => {
            const p = ctx.live.get(kid.chip);
            if (p) ctx.focus([p.lat, p.lng], 17);
          },
        }, icon('locate'), t('school.show')),
        h('button', { class: 'ops-tool is-orange', onclick: () => ctx.requestSearch(kid) }, icon('search'), t('school.search.btn'))),
      ctx.group.adult ? null : h('p', { class: 'ops-foot' }, t('school.search.hint')),
      h('button', { class: 'btn btn-danger btn-block kid-rescue', onclick: () => ctx.callRescue(kid) }, icon('siren'), t('school.rescue.btn')));
  }

  async function beep(kid) {
    await ctx.signal([kid.chip]);
    toast(t('school.beeped', { name: kid.name }), { icon: 'vibrate' });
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
