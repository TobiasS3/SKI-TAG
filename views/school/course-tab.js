// Tab „Kurs“: alles, was nicht in jeden Blick gehört – Kursende, Treffpunkt, Dienst (Stempeln, nur Skischule),
// Kollegen, Notrufnummern, was heute passiert ist – und ganz unten „Kurstag beenden“ (wie bei den Gästen).

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { distance } from '../../js/utils/format.js';
import { todayAt, now as clockNow, clock } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { openSearch } from './school-search.js';

const EV_ICON = {
  count: 'headcount', away: 'alert', back: 'check', beep: 'vibrate', split: 'users', merge: 'users', handover: 'forward',
  sos: 'siren', punch: 'clock', meet: 'flag', meetCall: 'vibrate', add: 'plus', remove: 'close', kind: 'cap', pickup: 'home', end: 'flag',
};

export function mountCourseTab(el, ctx) {
  const { store } = ctx;
  let allEvents = false;
  const body = h('div', { class: 'sk-course' });
  el.append(body);

  function left() {
    const end = todayAt(store.get().end);
    const m = (end - clockNow()) / 60000;
    if (m <= 0) return t('sk.course.over');
    return m >= 60 ? t('sk.course.leftH', { h: Math.floor(m / 60), m: String(Math.floor(m % 60)).padStart(2, '0') }) : t('sk.course.leftM', { m: Math.ceil(m) });
  }

  /** Kursende · Noch · Teilnehmer – drei Kacheln, kein Text drumherum */
  function factsCard() {
    const n = ctx.kids().length;
    const time = h('input', {
      class: 'sk-time num', type: 'time', value: store.get().end, 'aria-label': t('sk.course.end'),
      onchange: (e) => { if (e.target.value) { store.set({ end: e.target.value }); render(); } },
    });
    return h('div', { class: 'sk-course-facts' },
      h('label', { class: 'sk-fact' }, h('small', {}, t('sk.course.end')), time),
      h('div', { class: 'sk-fact' }, h('small', {}, t('sk.course.left')), h('strong', { class: 'num' }, left())),
      h('button', { class: 'sk-fact is-btn', type: 'button', onclick: () => ctx.openSetup() },
        h('small', {}, t('sk.course.kids', { who: ctx.who(2) })), h('strong', { class: 'num' }, String(n), icon('chevron'))));
  }

  /** Eine Zeile: Symbol · Titel + kurzer Wert · Knöpfe rechts */
  const row = (ic, title, value, ...btns) => h('section', { class: 'sk-row' },
    h('span', { class: 'sk-card-icon' }, icon(ic)),
    h('span', { class: 'sk-card-text' }, h('strong', {}, title), value ? h('small', { class: 'num' }, value) : null),
    h('span', { class: 'sk-row-btns' }, ...btns));
  const iconBtn = (ic, label, onclick) => h('button', { class: 'sk-act', type: 'button', 'aria-label': label, title: label, onclick }, icon(ic));

  /** Treffpunkt: Hütte, Lift oder Piste – alle sehen ihn auf der Karte */
  function meetRow() {
    const meet = store.get().meet;
    const pick = (e) => openSearch(ctx, e.currentTarget, { meet: true });
    if (!meet) return row('flag', t('sk.meet.title'), null, h('button', { class: 'sk-mini is-main', type: 'button', onclick: pick }, t('sk.meet.set')));
    const d = ctx.teacher ? distance(L.latLng(meet.pos).distanceTo([ctx.teacher.lat, ctx.teacher.lng])) : '';
    return row('flag', meet.name, d,
      iconBtn('locate', t('sk.show'), () => ctx.focus(meet.pos, 16)),
      iconBtn('vibrate', t('sk.meet.call'), () => { ctx.signal(ctx.kids(), { quiet: true }); ctx.log('meetCall', t('sk.ev.meetCall', { name: meet.name })); }),
      iconBtn('close', t('sk.meet.clear'), () => ctx.setMeeting(null)));
  }

  /** Dienst (nur Skischule) */
  function punchRow() {
    if (!ctx.registered) return null;
    const p = store.get().punch;
    const inAt = p?.in ? clock(new Date(p.in)) : null;
    const value = p?.in ? (p.out ? `${inAt}–${clock(new Date(p.out))}` : t('sk.punch.since', { time: inAt })) : null;
    const el = row('clock', t('sk.punch.title'), value,
      !p?.in ? h('button', { class: 'sk-mini is-main', type: 'button', onclick: punchIn }, t('sk.punch.in'))
        : !p.out ? h('button', { class: 'sk-mini', type: 'button', onclick: punchOut }, t('sk.punch.out')) : null);
    el.querySelector('.sk-card-icon').classList.toggle('is-on', !!(p?.in && !p.out));
    return el;
  }

  function punchIn() {
    store.set({ punch: { in: Date.now(), out: null } });
    ctx.log('punch', t('sk.ev.punchIn'));
    navigator.vibrate?.(20);
    toast(t('sk.punch.toastIn', { time: clock() }), { icon: 'clock' });
    render();
  }
  async function punchOut() {
    const ok = await confirmModal({ title: t('sk.punch.outTitle'), text: t('sk.punch.outText'), ok: t('sk.punch.out'), cancel: t('cancel') });
    if (!ok) return;
    store.set({ punch: { ...store.get().punch, out: Date.now() } });
    ctx.log('punch', t('sk.ev.punchOut'));
    render();
  }

  /** Kollegen: Mütze im Quadrat (nie ein bunter Kreis wie die Teilnehmer), antippen zeigt sie auf der Karte */
  function colleaguesCard() {
    if (!ctx.registered || !ctx.colleagues.length) return null;
    return h('section', { class: 'sk-card' },
      h('div', { class: 'sk-card-head' },
        h('h3', { class: 'sk-card-title' }, t('sk.colleagues.title')),
        h('label', { class: 'sk-switch-label' }, h('span', {}, t('sk.map.colleagues')),
          h('input', { type: 'checkbox', class: 'sk-switch', checked: ctx.colleaguesShown() ? true : null, onchange: (e) => ctx.showColleagues(e.target.checked) }))),
      h('div', { class: 'sk-colleagues' }, ctx.colleagues.map((c) => {
        const pos = ctx.others[c.id];
        const d = pos && ctx.teacher ? distance(L.latLng(pos.lat, pos.lng).distanceTo([ctx.teacher.lat, ctx.teacher.lng])) : '–';
        return h('button', {
          class: 'sk-colleague-tile', type: 'button', disabled: pos ? null : true,
          'aria-label': `${c.name}, ${d}: ${t('sk.show')}`,
          onclick: () => pos && ctx.focus([pos.lat, pos.lng], 16),
        }, h('span', { class: 'sk-teacher-badge' }, icon('cap')), h('strong', {}, c.name), h('small', { class: 'num' }, d));
      })));
  }

  /** Notruf: drei Nummern + Büro als vierte Kachel */
  function emergencyCard() {
    const nums = [['140', 'sk.sos.n140'], ['144', 'sk.sos.n144'], ['112', 'sk.sos.n112']];
    const office = ctx.registered && ctx.school?.phone;
    return h('section', { class: 'sk-card' },
      h('h3', { class: 'sk-card-title' }, t('sk.sos.numbers')),
      h('div', { class: `sk-nums${office ? ' has-office' : ''}` },
        nums.map(([n, k]) => h('a', { class: 'sk-num', href: `tel:${n}` }, h('strong', { class: 'num' }, n), h('small', {}, t(k)))),
        office ? h('a', { class: 'sk-num is-office', href: `tel:${ctx.school.phone.replace(/\s/g, '')}`, 'aria-label': `${t('sk.office')} ${ctx.school.phone}` },
          icon('phone'), h('small', {}, t('sk.office'))) : null));
  }

  function eventsCard() {
    const ev = [...store.get().events].reverse();
    if (!ev.length) return null;
    const shown = allEvents ? ev : ev.slice(0, 3);
    return h('section', { class: 'sk-card' },
      h('h3', { class: 'sk-card-title' }, t('sk.events.title')),
      h('ol', { class: 'sk-events' }, shown.map((e) => h('li', { class: `is-${e.type}` },
        h('span', { class: 'sk-ev-icon' }, icon(EV_ICON[e.type] || 'clock')),
        h('span', { class: 'sk-ev-text' }, e.text),
        h('time', { class: 'num' }, clock(new Date(e.at)))))),
      ev.length > 3 ? h('button', { class: 'sk-link', type: 'button', onclick: () => { allEvents = !allEvents; render(); } },
        t(allEvents ? 'sk.events.less' : 'sk.events.all', { n: ev.length })) : null);
  }

  function render() {
    replace(body, 
      h('header', { class: 'sk-pane-head' }, h('h2', { class: 'sk-h' }, t('sk.course.title'))),
      factsCard(),
      meetRow(),
      punchRow(),
      colleaguesCard(),
      emergencyCard(),
      eventsCard(),
      h('button', { class: 'sk-end-btn', type: 'button', onclick: () => ctx.endDay() },
        h('span', { class: 'sk-end-icon' }, icon('flag')),
        h('strong', {}, t('sk.end.btn'))));
  }

  let lastKey = '';
  return {
    update(full) {
      // Nur neu zeichnen, wenn sich etwas Sichtbares geändert hat (nicht bei jeder Position)
      const d = store.get();
      const key = `${d.events.length}|${d.end}|${d.kids.length}|${JSON.stringify(d.punch)}|${d.meet?.name}|${left()}|${Object.keys(ctx.others).length}|${Math.round(Date.now() / 60000)}`;
      if (!full && key === lastKey) return;
      lastKey = key;
      if (body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      render();
    },
    destroy() {},
  };
}
