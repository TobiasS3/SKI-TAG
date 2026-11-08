// Tab „Lage“, unter dem eigenen Status: alle offenen SOS-Alarme und Suchaufträge, deiner zuerst.
// Antippen klappt die Details auf (Ablauf, Ort, Aktionen). Erledigte stehen im Tab „Protokoll“.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { renderDetail, statusLine, sinceText, progress, isOpen } from './alarm-detail.js';
import { shiftOf, duration } from './report.js';

const ORDER = { new: 0, accepted: 1, onsite: 2 };

export function mountAlarmList(el, ctx) {
  let closing = null; // Einsatz, bei dem gerade „Wie ist es ausgegangen?“ gefragt wird
  let live = [];      // Funktionen, die jede Sekunde Zeiten nachziehen

  const act = {
    accept: async (a) => {
      await api.alarmAction(a.id, 'accept', { staff: ctx.me.id });
      toast(t('ops.accepted.toast'), { icon: 'check' });
    },
    pass: async (a) => {
      await api.alarmAction(a.id, 'pass');
      toast(t('ops.passed.toast'), { icon: 'forward' });
    },
    takeOver: async (a) => {
      const ok = await confirmModal({
        title: t('ops.takeOver.title'), text: t('ops.takeOver.text', { name: ctx.staffName(a.staff) }),
        ok: t('ops.takeOver'), cancel: t('cancel'), danger: true,
      });
      if (!ok) return;
      await api.alarmAction(a.id, 'accept', { staff: ctx.me.id });
      toast(t('ops.accepted.toast'), { icon: 'check' });
    },
    onsite: async (a) => {
      await api.alarmAction(a.id, 'onsite');
      toast(t('ops.onsite.toast'), { icon: 'flag' });
    },
    finish: async (a, outcome) => {
      closing = null;
      await api.alarmAction(a.id, 'done', { outcome });
      ctx.selected = null;
      toast(t('ops.done.toast', { id: a.id }), { icon: 'check' });
    },
    // An den Chip senden – alles landet im Verlauf
    help: async (a) => {
      await api.alarmAction(a.id, 'help');
      toast(t('ops.help.toast'), { icon: 'vibrate' });
    },
    signal: async (a) => {
      await api.alarmAction(a.id, 'beep', { staff: ctx.me.id });
      toast(t('ops.signal.toast', { chip: a.chip }), { icon: 'sound' });
    },
    backup: async (a) => {
      const res = await api.alarmAction(a.id, 'backup');
      toast(res?.backup ? t('ops.backup.toast', { name: ctx.staffName(res.backup) }) : t('ops.backup.none'), { icon: 'users' });
    },
    route: (a) => {
      ctx.selected = a.id;
      ctx.showMap();
    },
    copied: () => toast(t('ops.copied'), { icon: 'copy' }),
    setClosing: (id) => {
      closing = id;
      build();
      run();
    },
  };

  function build() {
    live = [];
    const open = ctx.alarms.filter(isOpen).sort((a, b) =>
      (b.staff === ctx.me.id) - (a.staff === ctx.me.id) || ORDER[a.status] - ORDER[b.status] || b.at - a.at);
    const waiting = open.filter((a) => a.status === 'new').length;

    replace(el,
      h('h3', { class: 'ops-h ops-h-count' }, t('ops.sit.alarms'),
        open.length ? h('span', { class: `num${waiting ? ' is-hot' : ''}` }, String(open.length)) : null),
      open.length
        ? h('div', { class: 'ops-list' }, open.map(card))
        : h('div', { class: 'ops-calm' },
          h('span', { class: 'ops-calm-icon' }, icon('shield')),
          h('strong', {}, t('ops.calm.title')),
          h('small', {}, t('ops.calm.text'))),
      reportRow(),
    );
  }

  /** Unten: eine Zeile zum Protokoll – erledigte Einsätze und Pausen stehen dort */
  function reportRow() {
    const done = ctx.alarms.filter((a) => !isOpen(a)).length;
    const s = shiftOf(ctx);
    const parts = [t('rep.row.done', { n: done })];
    if (s.pauses.length) parts.push(t('rep.row.breaks', { t: duration(s.breakMs) }));
    return h('div', { class: 'sit-rows rep-row' },
      h('button', { class: 'sit-row', onclick: () => ctx.openTab('report') },
        h('span', { class: 'sit-row-icon' }, icon('clock')),
        h('span', { class: 'sit-row-text' }, h('strong', {}, t('ops.tab.report')),
          h('span', { class: 'sit-parts' }, parts.map((p) => h('span', { class: 'sit-part' }, p)))),
        icon('chevron')));
  }

  function card(a) {
    const selected = ctx.selected === a.id;
    const mine = a.staff === ctx.me.id;
    const since = h('span', { class: 'num' });
    const status = h('span', { class: 'ops-card-status' });
    const bar = h('i');
    live.push(() => {
      since.textContent = sinceText(a.at);
      status.textContent = statusLine(a, ctx);
      bar.style.width = `${Math.round(progress(a, ctx).f * 100)}%`;
    });
    return h('article', {
      class: `ops-card is-${a.type} is-${a.status}${mine ? ' is-mine' : ''}${selected ? ' is-selected' : ''}`,
    },
    h('button', {
      class: 'ops-card-head',
      'aria-expanded': String(selected),
      onclick: () => {
        if (selected) {
          ctx.selected = null;
          build();
          run();
        } else {
          ctx.selectAlarm(a.id);
        }
      },
    },
    h('span', { class: 'ops-card-type' }, icon(a.type === 'search' ? 'search' : 'siren')),
    h('span', { class: 'ops-card-text' },
      h('span', { class: 'ops-card-top' },
        h('b', {}, a.type === 'search' ? t('ops.search') : 'SOS'),
        h('span', { class: 'num' }, a.id),
        mine ? h('span', { class: 'ops-mine' }, t('ops.mine')) : null),
      h('strong', {}, a.type === 'search' ? `${a.name} · ${ctx.placeOf(a)}` : ctx.placeOf(a)),
      status),
    h('span', { class: 'ops-card-since' }, since, icon('chevron'))),
    a.status === 'accepted' ? h('div', { class: 'ops-card-bar' }, bar) : null,
    selected ? renderDetail(a, ctx, { ...act, closing }) : null);
  }

  const run = () => live.forEach((fn) => fn());

  build();
  run();

  return {
    /** rebuild = Daten haben sich geändert; sonst nur Zeiten nachziehen */
    update(rebuild) {
      if (rebuild) build();
      run();
    },
    destroy() {},
  };
}
