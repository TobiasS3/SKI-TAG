// Tab „Protokoll“: füllt sich von selbst – niemand muss nach dem Einsatz etwas aufschreiben.
//   Meine Schicht: Dienstbeginn, jede Pause mit Dauer, eigene Einsätze.
//   Einsatzberichte: Zeiten (Reaktion, Anfahrt, Dauer), Helfer, Ergebnis, Verlauf – plus kurze Notiz.
//   Als PDF: über die Druckfunktion des Handys („Als PDF sichern“) – geht auf iPhone, Samsung und PC.
// Keine Gesundheitsdaten (DSGVO): Ergebnis nur als Auswahl, Notizen bitte ohne Diagnosen.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { clock, isoDay, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';
import { isOpen } from './alarm-detail.js';

const NOTE_MAX = 200;

export function mountReport(el, ctx) {
  const expanded = new Set(); // aufgeklappte Berichte bleiben beim Neuzeichnen offen
  let writing = null;         // Einsatz, bei dem gerade eine Notiz geschrieben wird
  let live = [];

  function build() {
    live = [];
    const reports = [...ctx.alarms].sort((a, b) => b.at - a.at);
    replace(el,
      shiftBlock(),
      h('h3', { class: 'ops-h ops-h-count' }, t('rep.alarms'), reports.length ? h('span', { class: 'num' }, String(reports.length)) : null),
      reports.length ? h('p', { class: 'ops-foot rep-sum' }, summaryText(reports).split(' · ').slice(1).join(' · ')) : null,
      reports.length
        ? h('div', { class: 'rep-list' }, reports.map(report))
        : h('p', { class: 'muted rep-empty' }, t('rep.none')),
      h('button', { class: 'btn btn-block rep-pdf', onclick: () => printReport(ctx) }, icon('download'), t('rep.pdf')),
      h('p', { class: 'ops-foot' }, t('rep.pdf.hint')),
    );
  }

  // --- Meine Schicht -----------------------------------------------------------------
  function shiftBlock() {
    const vals = {};
    const box = h('dl', { class: 'rep-shift' },
      ['start', 'duty', 'breaks', 'mine'].map((k) => {
        vals[k] = h('dd', { class: 'num' });
        return h('div', {}, h('dt', {}, t(`rep.shift.${k}`)), vals[k]);
      }));
    const pauses = h('ol', { class: 'rep-pauses' });
    live.push(() => {
      const s = shiftOf(ctx);
      vals.start.textContent = s.start ? clock(new Date(s.start)) : '–';
      vals.duty.textContent = s.start ? duration(clockNow().getTime() - s.start - s.breakMs) : '–';
      vals.breaks.textContent = s.pauses.length ? `${duration(s.breakMs)} · ${s.pauses.length}×` : '–';
      vals.mine.textContent = String(s.mine.length);
      replace(pauses, s.pauses.map((p) => h('li', {},
        icon('pause'),
        h('span', { class: 'num' }, `${clock(new Date(p.from))} – ${p.to ? clock(new Date(p.to)) : t('rep.running')}`),
        h('b', { class: 'num' }, duration((p.to ?? clockNow().getTime()) - p.from)))));
    });
    return h('section', { class: 'rep-shift-wrap' },
      h('h3', { class: 'ops-h' }, t('rep.shift')),
      box,
      pauses);
  }

  // --- Ein Einsatzbericht ----------------------------------------------------------------
  function report(a) {
    const open = isOpen(a);
    const d = h('details', { class: `rep is-${a.type}${open ? ' is-open-alarm' : ''}`, open: expanded.has(a.id) },
      h('summary', {},
        h('span', { class: 'rep-time num' }, clock(new Date(a.at))),
        h('span', { class: 'rep-title' },
          h('strong', {}, `${a.type === 'search' ? t('ops.search') : 'SOS'} · ${ctx.placeOf(a)}`),
          h('small', {}, summaryLine(a, ctx)),
          open
            ? h('span', { class: 'tag rep-running' }, t('rep.running'))
            : h('span', { class: `tag ops-outcome-tag is-${a.outcome}` }, t(`ops.outcome.${a.outcome}`))),
        icon('chevron')),
      reportBody(a));
    d.addEventListener('toggle', () => (d.open ? expanded.add(a.id) : expanded.delete(a.id)));
    return d;
  }

  function reportBody(a) {
    const helpers = [a.staff, a.backup].filter(Boolean).map(ctx.staffName).join(' + ');
    const rows = [
      [t('rep.in'), clock(new Date(a.at)), t(`ops.source.${a.source}`)],
      [t('rep.accepted'), a.acceptedAt ? clock(new Date(a.acceptedAt)) : '–', a.acceptedAt ? t('rep.react', { t: duration(a.acceptedAt - a.at) }) : ''],
      [t('rep.onsite'), a.onsiteAt ? clock(new Date(a.onsiteAt)) : '–', a.onsiteAt && a.acceptedAt ? t('rep.drive', { t: duration(a.onsiteAt - a.acceptedAt) }) : ''],
      [t('rep.done'), a.doneAt ? clock(new Date(a.doneAt)) : '–', a.doneAt ? t('rep.total', { t: duration(a.doneAt - a.at) }) : ''],
      [t('rep.helpers'), helpers || '–', ''],
      [t('rep.person'), personText(a), ''],
      ...reportRows(a).map(([k, v]) => [k, v, '']),
    ];
    const notes = a.log.filter((e) => e.key === 'note');
    return h('div', { class: 'rep-body' },
      h('dl', { class: 'rep-times' }, rows.map(([k, v, sub], i) => h('div', {},
        // Zahlenschrift nur für die vier Uhrzeiten, nicht für Namen
        h('dt', {}, k), h('dd', {}, h('span', { class: i < 4 ? 'num' : '' }, v), sub ? h('small', {}, sub) : null)))),
      h('h4', { class: 'rep-h' }, t('ops.log.title')),
      h('ol', { class: 'ops-log' }, a.log.map((e) => h('li', {},
        h('span', { class: 'num' }, clock(new Date(e.at))),
        h('span', {}, t(`ops.log.${e.key}`, { ...e.vars, outcome: e.vars.outcome ? t(`ops.outcome.${e.vars.outcome}`) : '' }))))),
      writing === a.id ? noteForm(a) : h('button', { class: 'btn btn-quiet btn-small rep-note-btn', onclick: () => { writing = a.id; build(); run(); } },
        icon('message'), t(notes.length ? 'rep.note.more' : 'rep.note.add')),
    );
  }

  function noteForm(a) {
    const input = h('textarea', {
      class: 'rep-note-input', rows: 3, maxlength: NOTE_MAX, placeholder: t('rep.note.placeholder'), 'aria-label': t('rep.note.add'),
    });
    requestAnimationFrame(() => input.focus());
    const save = async () => {
      const text = input.value.trim();
      writing = null;
      if (text) {
        await api.alarmAction(a.id, 'note', { text });
        toast(t('rep.note.saved'), { icon: 'check' });
      } else {
        build();
        run();
      }
    };
    return h('div', { class: 'rep-note' },
      input,
      h('p', { class: 'ops-foot' }, t('rep.note.privacy')),
      h('div', { class: 'rep-note-actions' },
        h('button', { class: 'btn btn-quiet btn-small', onclick: () => { writing = null; build(); run(); } }, t('cancel')),
        h('button', { class: 'btn btn-small', onclick: save }, icon('check'), t('rep.note.save'))));
  }

  const run = () => live.forEach((fn) => fn());
  build();
  run();

  return {
    update(rebuild) {
      if (writing) return run(); // nicht mitten im Tippen neu zeichnen
      if (rebuild) build();
      run();
    },
    destroy() {},
  };
}

// --- Rechnen ---------------------------------------------------------------------------

/** Schicht aus dem eigenen Protokoll: Beginn, Pausen (von–bis), Pausenzeit, eigene Einsätze */
export function shiftOf(ctx) {
  const log = ctx.shift || [];
  const start = log.find((e) => e.value === 'start')?.at ?? ctx.staffSince?.[ctx.me.id] ?? null;
  const pauses = [];
  let open = null;
  for (const e of log) {
    if (e.value === 'break' && !open) open = { from: e.at, to: null };
    else if (e.value === 'free' && open) {
      open.to = e.at;
      pauses.push(open);
      open = null;
    }
  }
  if (open) pauses.push(open);
  const nowMs = clockNow().getTime();
  const breakMs = pauses.reduce((s, p) => s + ((p.to ?? nowMs) - p.from), 0);
  const mine = ctx.alarms.filter((a) => (a.staff === ctx.me.id || a.backup === ctx.me.id) && a.acceptedAt);
  return { start, pauses, breakMs, mine };
}

/** 40 s · 6 min · 1 h 05 */
export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** „5 Einsätze · Ø Reaktion 1 min · Ø Anfahrt 7 min“ – für den Kopf des Protokolls */
export function summaryText(alarms) {
  const avg = (list) => (list.length ? duration(list.reduce((s, x) => s + x, 0) / list.length) : '–');
  const react = alarms.filter((a) => a.acceptedAt).map((a) => a.acceptedAt - a.at);
  const drive = alarms.filter((a) => a.acceptedAt && a.onsiteAt).map((a) => a.onsiteAt - a.acceptedAt);
  return `${t('rep.sum.count')}: ${alarms.length} · ${t('rep.sum.react')} ${avg(react)} · ${t('rep.sum.drive')} ${avg(drive)}`;
}

function summaryLine(a, ctx) {
  const parts = [[a.staff, a.backup].filter(Boolean).map(ctx.staffName).join(' + ') || '–'];
  if (a.acceptedAt) parts.push(t('rep.react', { t: duration(a.acceptedAt - a.at) }));
  if (a.doneAt) parts.push(t('rep.total', { t: duration(a.doneAt - a.at) }));
  return parts.join(' · ');
}

/** Einsatzbericht (finish.js): Unfallart, Abtransport, Polizei – nur was beantwortet wurde */
function reportRows(a) {
  const r = a.report;
  if (!r) return [];
  return [
    r.kind ? [t('fin.kind.q'), t(`fin.kind.${r.kind}`)] : null,
    r.transport ? [t('fin.transport.q'), t(`fin.transport.${r.transport}`)] : null,
    r.police ? [t('fin.police.q'), t(`fin.police.${r.police}`)] : null,
  ].filter(Boolean);
}

function personText(a) {
  if (a.type === 'search') return t('ops.person.search', { name: a.name, by: a.by });
  const p = a.person;
  return p ? `${t(`ops.kind.${p.kind}`)} · ${p.rental}` : t(a.source === 'app' ? 'ops.person.app' : 'ops.person.unknown');
}

// --- PDF (über Drucken) --------------------------------------------------------------------

/**
 * Tagesprotokoll drucken bzw. „Als PDF sichern“. Ein eigenes, schlichtes Blatt wird kurz in die Seite gehängt;
 * beim Drucken ist nur dieses sichtbar (@media print in staff.css).
 */
export function printReport(ctx) {
  const s = shiftOf(ctx);
  const day = new Date().toLocaleDateString(document.documentElement.lang || 'de', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const alarms = [...ctx.alarms].sort((a, b) => a.at - b.at);
  const td = (v) => h('td', {}, v);

  const sheet = h('article', { class: 'print-sheet' },
    h('header', {},
      h('h1', {}, t('rep.print.title')),
      h('p', {}, `${day} · ${ctx.me.name} · ${ctx.me.role} · ${ctx.me.station}`)),
    h('h2', {}, t('rep.shift')),
    h('table', {}, h('tbody', {},
      h('tr', {}, h('th', {}, t('rep.shift.start')), td(s.start ? clock(new Date(s.start)) : '–')),
      h('tr', {}, h('th', {}, t('rep.shift.breaks')), td(s.pauses.length
        ? s.pauses.map((p) => `${clock(new Date(p.from))}–${p.to ? clock(new Date(p.to)) : t('rep.running')} (${duration((p.to ?? clockNow().getTime()) - p.from)})`).join(', ')
        : '–')),
      h('tr', {}, h('th', {}, t('rep.shift.mine')), td(String(s.mine.length))))),
    h('h2', {}, t('rep.alarms')),
    alarms.length ? h('p', { class: 'print-sum' }, summaryText(alarms)) : null,
    alarms.length ? alarms.map((a) => h('section', { class: 'print-alarm' },
      h('h3', {}, `${clock(new Date(a.at))} · ${a.type === 'search' ? t('ops.search') : 'SOS'} · ${ctx.placeOf(a)} · ${a.id}`),
      h('table', {}, h('tbody', {},
        row(t('rep.result'), a.outcome ? t(`ops.outcome.${a.outcome}`) : t('rep.running')),
        row(t('rep.helpers'), [a.staff, a.backup].filter(Boolean).map(ctx.staffName).join(' + ') || '–'),
        row(t('rep.person'), personText(a)),
        ...reportRows(a).map(([k, v]) => row(k, v)),
        row(t('rep.accepted'), a.acceptedAt ? `${clock(new Date(a.acceptedAt))} (${t('rep.react', { t: duration(a.acceptedAt - a.at) })})` : '–'),
        row(t('rep.onsite'), a.onsiteAt ? `${clock(new Date(a.onsiteAt))}${a.acceptedAt ? ` (${t('rep.drive', { t: duration(a.onsiteAt - a.acceptedAt) })})` : ''}` : '–'),
        row(t('rep.done'), a.doneAt ? `${clock(new Date(a.doneAt))} (${t('rep.total', { t: duration(a.doneAt - a.at) })})` : '–'))),
      h('ol', {}, a.log.map((e) => h('li', {}, `${clock(new Date(e.at))}  ${t(`ops.log.${e.key}`, { ...e.vars, outcome: e.vars.outcome ? t(`ops.outcome.${e.vars.outcome}`) : '' })}`))))) : h('p', {}, t('rep.none')),
    h('footer', {}, t('rep.print.foot', { time: clock(clockNow()) })));

  function row(k, v) {
    return h('tr', {}, h('th', {}, k), td(v));
  }

  const prevTitle = document.title;
  document.title = `Ski-Tag-Protokoll-${isoDay()}`; // wird zum Dateinamen beim „Als PDF sichern“
  document.body.append(sheet);
  document.documentElement.classList.add('is-printing');
  const done = () => {
    sheet.remove();
    document.documentElement.classList.remove('is-printing');
    document.title = prevTitle;
    removeEventListener('afterprint', done);
  };
  addEventListener('afterprint', done);
  // Kurz warten, damit das Blatt gezeichnet ist (Safari)
  setTimeout(() => {
    window.print();
    // Manche Browser kennen kein afterprint – spätestens nach einer Minute aufräumen
    setTimeout(done, 60000);
  }, 50);
}
