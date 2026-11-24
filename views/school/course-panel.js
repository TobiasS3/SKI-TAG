// Kurstag – in Teilen (part), weil die Lehrer-Ansicht ihn nicht mehr als einen vollen Tab zeigt:
//   part 'now'   oben über der Liste: nur, was gerade dran ist – Anwesenheit (bis alle abgehakt sind),
//                beim Kinderkurs ab 45 min vor Schluss die Übergabe. Sonst nichts.
//   part 'msg'   Nachrichten (Unterseite aus dem Menü)
//   part 'plan'  Abholung/Kursende + Tagesplan (Unterseite aus dem Menü)
// Inhalt:
//   1. Anwesenheit   am Sammelplatz abhaken (wer einen Chip in der Nähe hat, mit einem Tipp)
//   2. Tagesplan     mit „Jetzt“-Markierung
//   3. Übergabe      Kinderkurs: jedes Kind an die Eltern übergeben und abhaken (Aufsichtspflicht).
//                    Erwachsene: nur „Kursende“ – sie gehen selbst.
//   4. Nachrichten   an Eltern bzw. an die Teilnehmer; Meldungen der Teilnehmer („komme später“) kommen hier an
//   5. Anwesenheitsliste als Datei
// Alles mit der Uhr: Anwesenheit klappt zu, wenn alle abgehakt sind; Übergabe rückt 45 min vor Schluss nach oben.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { clock, todayAt, isoDay, now as clockNow } from '../../js/utils/time.js';
import { duration } from '../../js/utils/format.js';
import { download } from '../../js/services/export.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';

const KIND_ICON = { meet: 'flag', lift: 'gondola', ski: 'piste', hut: 'hut' };
const QUICK_KIDS = ['fun', 'onTime', 'late', 'gloves'];
const QUICK_ADULTS = ['wait', 'lunch', 'lateAdults', 'end'];
const HANDOVER_SOON_S = 45 * 60;

export function mountCourse(el, ctx, { part = 'now', onPhase = () => {} } = {}) {
  const g = ctx.group;
  const adult = !!g.adult;
  let sending = false;
  let timer = 0;

  function render() {
    const now = clockNow();
    const left = (todayAt(g.pickup.time) - now) / 1000;
    if (part === 'msg') return replace(el, messages());
    if (part === 'plan') return replace(el, endCard(left), plan(now));
    // „Jetzt“: Übergabe kurz vor Schluss (Kinder), sonst Anwesenheit, solange noch jemand offen ist
    const c = ctx.course.checkin;
    const openCheckin = ctx.kids.some((k) => !c[k.chip]);
    const handoverNow = !adult && left < HANDOVER_SOON_S;
    const phase = handoverNow ? 'handover' : openCheckin ? 'checkin' : 'day';
    replace(el, phase === 'handover' ? handover() : phase === 'checkin' ? attendance() : null);
    onPhase(phase);
  }

  // --- Abholung / Kursende mit Countdown ------------------------------------------------------
  function endCard(left) {
    return h('section', { class: `pickup${left < 30 * 60 && left > 0 ? ' is-soon' : ''}` },
      h('span', { class: 'pickup-icon' }, icon('flag')),
      h('span', { class: 'pickup-text' },
        h('small', {}, t(adult ? 'school.end.title' : 'school.pickup.title')),
        h('strong', {}, `${g.pickup.time} · ${g.pickup.place}`)),
      h('span', { class: 'pickup-left num' }, left > 0 ? duration(left) : t('school.pickup.now')));
  }

  // --- 1. Anwesenheit am Sammelplatz ----------------------------------------------------------
  function attendance() {
    const c = ctx.course.checkin;
    const here = ctx.kids.filter((k) => c[k.chip] === 'here').length;
    const absent = ctx.kids.filter((k) => c[k.chip] === 'absent').length;
    const open = ctx.kids.length - here - absent;
    const near = ctx.kids.filter((k) => !c[k.chip] && ctx.live.has(k.chip) && (ctx.distTo(k.chip) ?? Infinity) <= g.radius
      && ctx.course.status[k.chip]?.state !== 'absent');
    const box = h('details', { class: 'ck', open: open > 0 },
      h('summary', {},
        h('span', { class: `ck-badge${open ? '' : ' is-done'}` }, icon(open ? 'headcount' : 'check')),
        h('span', { class: 'ck-title' },
          h('strong', {}, t('ck.title')),
          h('small', {}, open ? t('ck.open', { here, total: ctx.kids.length, open }) : t('ck.done', { here, absent }))),
        icon('chevron')),
      near.length ? h('button', { class: 'btn btn-block ck-near', onclick: () => near.forEach((k) => set('checkin', k, 'here')) },
        icon('vibrate'), t('ck.near', { n: near.length })) : null,
      h('ul', { class: 'ck-list' }, ctx.kids.map((k) => {
        const v = c[k.chip];
        const st = ctx.course.status[k.chip];
        return h('li', { class: `ck-row${v ? ` is-${v}` : ''}`, style: { '--c': k.color } },
          h('span', { class: 'kid-avatar' }, k.name[0]),
          h('span', { class: 'ck-name' }, h('strong', {}, k.name),
            st ? h('small', { class: `ck-says is-${st.state}` }, t(`course.status.${st.state}`), ` · ${clock(new Date(st.at))}`) : null),
          h('span', { class: 'ck-seg', role: 'group', 'aria-label': k.name },
            ['here', 'absent'].map((val) => h('button', {
              class: `ck-btn is-${val}`, 'aria-pressed': String(v === val),
              onclick: () => set('checkin', k, v === val ? null : val),
            }, t(`ck.${val}`)))));
      })));
    return box;
  }

  // --- 2. Tagesplan -----------------------------------------------------------------------------
  function plan(now) {
    const list = g.plan || [];
    let current = -1;
    list.forEach((p, i) => {
      if (todayAt(p.time) <= now) current = i;
    });
    return list.length ? h('ol', { class: 'plan' }, list.map((p, i) => {
      const state = i < current ? 'is-past' : i === current ? 'is-now' : 'is-next';
      const inSec = (todayAt(p.time) - now) / 1000;
      return h('li', { class: `plan-item ${state}` },
        h('span', { class: 'plan-time num' }, p.time),
        h('span', { class: 'plan-dot' }, icon(KIND_ICON[p.kind] || 'clock')),
        h('span', { class: 'plan-text' },
          h('strong', {}, p.text),
          i === current ? h('small', { class: 'plan-now' }, t('school.plan.now'))
            : i === current + 1 && inSec > 0 ? h('small', {}, t('school.plan.in', { time: duration(inSec) })) : null));
    })) : h('p', { class: 'muted' }, t('school.plan.none'));
  }

  // --- 3. Übergabe an die Eltern (nur Kinderkurs) ---------------------------------------------
  function handover() {
    const ho = ctx.course.handover;
    const absent = (k) => ctx.course.checkin[k.chip] === 'absent';
    const kids = ctx.kids.filter((k) => !absent(k));
    const done = kids.filter((k) => ho[k.chip]).length;
    return h('section', { class: 'ho' },
      h('div', { class: 'ho-head' },
        h('span', { class: `ck-badge${done === kids.length ? ' is-done' : ''}` }, icon(done === kids.length ? 'check' : 'users')),
        h('span', { class: 'ck-title' },
          h('strong', {}, t('ho.title')),
          h('small', {}, done === kids.length ? t('ho.allDone') : t('ho.progress', { n: done, total: kids.length })))),
      h('ul', { class: 'ho-list' }, kids.map((k) => {
        const at = ho[k.chip];
        return h('li', { class: `ho-row${at ? ' is-done' : ''}`, style: { '--c': k.color } },
          h('span', { class: 'kid-avatar' }, k.name[0]),
          h('span', { class: 'ho-text' },
            h('strong', {}, k.name),
            h('small', {}, t('ho.by', { who: k.pickupBy || k.parent?.name || '–' })),
            k.note && /abgeholt|picked/i.test(k.note) ? h('small', { class: 'ho-note' }, icon('clock'), k.note) : null),
          h('button', {
            class: `ho-btn${at ? ' is-done' : ''}`,
            onclick: () => set('handover', k, !at),
          }, at ? [icon('check'), clock(new Date(at))] : t('ho.give')));
      })),
      h('p', { class: 'ops-foot' }, t('ho.hint')));
  }

  // --- 4. Nachrichten -----------------------------------------------------------------------------
  function messages() {
    const input = h('input', {
      class: 'ops-filter-input course-input', type: 'text', maxlength: 160,
      placeholder: t(adult ? 'school.msg.placeholderAdults' : 'school.msg.placeholder'), 'aria-label': t('school.msg.placeholder'),
    });
    const msgs = ctx.course.msgs.slice(-6).reverse();
    const quick = adult ? QUICK_ADULTS : QUICK_KIDS;
    return h('section', { class: 'msg-wrap' },
      h('section', { class: 'msg-card' },
        h('p', { class: 'msg-lead' }, icon('message'), t(adult ? 'school.msg.leadAdults' : 'school.msg.lead', { n: ctx.kids.length })),
        h('div', { class: 'msg-quick' }, quick.map((q) => h('button', {
          class: 'choice',
          onclick: () => send(t(`school.msg.${q}`, { time: g.pickup.time, place: g.pickup.place })),
        }, t(`school.msg.${q}.short`)))),
        h('form', {
          class: 'msg-form',
          onsubmit: (e) => {
            e.preventDefault();
            if (input.value.trim()) send(input.value.trim()).then(() => { input.value = ''; });
          },
        }, input, h('button', { class: 'btn btn-small', type: 'submit' }, t('school.msg.send')))),
      msgs.length ? h('ol', { class: 'msg-log' }, msgs.map((m) => h('li', { class: `is-${m.from}` },
        h('span', { class: 'num' }, clock(new Date(m.at))),
        h('span', {}, h('strong', {}, m.from === 'teacher' ? t('school.msg.you') : m.name), h('span', {}, m.text))))) : null);
  }

  async function send(text) {
    if (sending) return;
    sending = true;
    if (!adult) await api.messageParents(ctx.groupId, text); // Kinder: SMS/Push an die Eltern
    await api.courseAction(ctx.groupId, 'msg', { from: 'teacher', name: ctx.session.name, text });
    sending = false;
    toast(t(adult ? 'school.msg.sentAdults' : 'school.msg.sent', { n: ctx.kids.length }), { icon: 'message' });
  }

  function set(action, kid, value) {
    api.courseAction(ctx.groupId, action, { chip: kid.chip, value });
    navigator.vibrate?.(15);
  }

  /** Anwesenheitsliste: Anwesenheit, Übergabe und jedes Durchzählen des Tages */
  function exportList() {
    const counts = ctx.headcounts;
    const c = ctx.course;
    const head = [t('csv.name'), t('csv.age'), adult ? t('csv.phone') : t('csv.parent'), t('csv.phone'), 'Chip', t('ck.title'),
      ...(adult ? [] : [t('ho.title')]), ...counts.map((x) => `${t('csv.counted')} ${clock(new Date(x.at))}`)];
    const rows = ctx.kids.map((k) => [k.name, k.age, adult ? '' : k.parent?.name || '', k.phone || k.parent?.phone || '', k.chip,
      c.checkin[k.chip] ? t(`ck.${c.checkin[k.chip]}`) : '–',
      ...(adult ? [] : [c.handover[k.chip] ? clock(new Date(c.handover[k.chip])) : '–']),
      ...counts.map((x) => (x.missing.includes(k.name) ? t('csv.missing') : t('csv.here')))]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    download(`skitag-${ctx.groupId.toLowerCase()}-${isoDay()}.csv`, `﻿${csv}`, 'text/csv');
    toast(t('ops.exported'), { icon: 'download' });
  }

  // Nicht mitten im Tippen neu zeichnen
  const typing = () => document.activeElement?.tagName === 'INPUT' && el.contains(document.activeElement);
  const refresh = () => !typing() && render();

  render();
  timer = setInterval(refresh, 30000);
  return {
    update: refresh,
    exportList,
    destroy: () => clearInterval(timer),
  };
}
