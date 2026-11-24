// Arbeitstag abschließen (12.11., Nutzer: „das Protokoll soll erst danach kommen – es läuft im Hintergrund und schreibt
// die Grunddaten hin, Anmerkungen dann selber. Wie ‚dein Ski Tag‘ nach dem Ende. Und immer erklären, was das ist.“)
//
//   Schritt 1  Erklärung: Was ist das Tagesprotokoll? Was hat die App schon eingetragen, was machen Sie noch?
//   Schritt 2  Das Protokoll: Tagesleiste (Dienst / Pause / Einsätze als Bild), Zahlen, alles Eingetragene
//              der Reihe nach, darunter „Ihre Anmerkungen“ (bleibt am Handy gespeichert, keine Gesundheitsdaten).
//   Abschließen → abgemeldet, danach „Als PDF sichern“ und „Abmelden“.
//
// Vollbild über der Ansicht wie der Schichtbeginn – mit Zurück, man kann jederzeit weiterarbeiten.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { load, save } from '../../js/core/storage.js';
import { clock, isoDay, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { shiftOf, duration, printReport } from './report.js';
import { roleId } from './shift-start.js';

const NOTE_MAX = 600;

export function openDayEnd(page, ctx, { onFinish, onLogout }) {
  const noteKey = `dayNote-${isoDay()}-${ctx.me.id}`;
  let step = 'explain';
  let finished = false;

  const body = h('div', { class: 'de-body' });
  const foot = h('div', { class: 'de-foot' });
  const back = h('button', { class: 'de-back', onclick: () => (step === 'protocol' && !finished ? show('explain') : close()) },
    icon('back'), h('span', {}, t('route.back')));
  const el = h('div', { class: 'de', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'de-title' },
    h('div', { class: 'de-head' }, back),
    body,
    foot);

  function show(s) {
    step = s;
    if (s === 'explain') explain(); else protocol();
    body.scrollTop = 0;
  }

  // --- Schritt 1: Erklärung --------------------------------------------------------------------
  function explain() {
    const s = shiftOf(ctx);
    replace(body,
      h('div', { class: 'de-hero' },
        h('span', { class: 'de-hero-icon' }, icon('flag')),
        h('h1', { class: 'de-title', id: 'de-title' }, t('de.title')),
        h('p', { class: 'de-lead' }, t('de.lead'))),
      h('ol', { class: 'de-steps' },
        step3('clock', t('de.step.auto'), t('de.step.auto.sub', { n: s.mine.length })),
        step3('message', t('de.step.note'), t('de.step.note.sub')),
        step3('download', t('de.step.done'), t('de.step.done.sub'))),
      h('p', { class: 'de-why' }, icon('shield'), h('span', {}, t('de.why'))));
    replace(foot,
      h('button', { class: 'btn btn-big btn-block btn-sun', onclick: () => show('protocol') }, t('de.go'), icon('chevron')),
      h('button', { class: 'de-later', onclick: close }, t('de.later')));
  }

  function step3(name, title, sub) {
    return h('li', {}, h('span', { class: 'de-step-icon' }, icon(name)), h('span', {}, h('strong', {}, title), h('small', {}, sub)));
  }

  // --- Schritt 2: das Protokoll ----------------------------------------------------------------
  function protocol() {
    const s = shiftOf(ctx);
    const info = ctx.shiftInfo?.[ctx.me.id];
    const day = clockNow().toLocaleDateString(document.documentElement.lang || 'de', { weekday: 'long', day: 'numeric', month: 'long' });
    const note = h('textarea', {
      class: 'de-note', rows: 4, maxlength: NOTE_MAX, placeholder: t('de.note.placeholder'), 'aria-label': t('de.note'),
      oninput: (e) => save(noteKey, e.target.value),
    });
    note.value = load(noteKey, '');

    replace(body,
      h('header', { class: 'de-sheet-head' },
        h('h1', { class: 'de-title', id: 'de-title' }, t('de.protocol')),
        h('p', {}, `${day} · ${ctx.session?.name || ctx.me.name} · ${t(`ops.role.${info?.role || roleId(ctx.me.role)}`)}`)),
      timeline(s),
      h('div', { class: 'de-nums' },
        num(s.start ? clock(new Date(s.start)) : '–', t('de.num.start')),
        num(duration(s.onMs), t('de.num.duty')),
        num(s.pauses.length ? duration(s.breakMs) : '–', t('de.num.breaks')),
        num(String(s.mine.length), t('de.num.alarms'))),
      h('h2', { class: 'de-h' }, icon('clock'), t('de.auto')),
      h('p', { class: 'de-hint' }, t('de.auto.hint')),
      h('ol', { class: 'de-log' }, entries(s).map(([at, text, cls]) => h('li', { class: cls || null },
        h('span', { class: 'num' }, clock(new Date(at))), h('span', {}, text)))),
      h('h2', { class: 'de-h' }, icon('message'), t('de.note')),
      h('p', { class: 'de-hint' }, t('de.note.hint')),
      note);
    renderFoot(note);
  }

  function renderFoot(note) {
    if (finished) {
      replace(foot,
        h('p', { class: 'de-done' }, icon('check'), h('span', {}, h('strong', {}, t('de.done')), h('small', {}, t('de.done.sub')))),
        h('div', { class: 'de-foot-row' },
          h('button', { class: 'btn btn-big btn-quiet', onclick: () => printReport(ctx, { note: note?.value?.trim() || load(noteKey, '') }) }, icon('download'), t('de.pdf')),
          h('button', { class: 'btn btn-big', onclick: () => { close(); onLogout(); } }, icon('logout'), t('de.logout'))));
      return;
    }
    replace(foot,
      h('button', {
        class: 'btn btn-big btn-block',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          save(noteKey, note.value.trim());
          await onFinish();
          finished = true;
          back.hidden = true;
          renderFoot(note);
        },
      }, icon('check'), t('de.finish')),
      h('p', { class: 'de-foot-hint' }, t('de.finish.hint')));
  }

  function num(v, label) {
    return h('div', {}, h('b', { class: 'num' }, v), h('small', {}, label));
  }

  /** Tagesleiste: vom Dienstbeginn bis jetzt – grün im Dienst, gelb Pause, grau abgemeldet, rote Striche = Einsätze */
  function timeline(s) {
    const nowMs = clockNow().getTime();
    const from = Math.min(s.start ?? nowMs, ...s.mine.map((a) => a.at));
    const span = Math.max(nowMs - from, 60000);
    const x = (ms) => `${((ms - from) / span) * 100}%`;
    const w = (a, b) => `${((b - a) / span) * 100}%`;
    const hours = [];
    const first = new Date(from);
    first.setMinutes(0, 0, 0);
    for (let ms = first.getTime() + 3600000; ms < nowMs; ms += 3600000) hours.push(ms);
    const step = Math.ceil(hours.length / 6) || 1;
    return h('figure', { class: 'de-line' },
      h('div', { class: 'de-line-bar' },
        s.segments.map((g) => h('i', { class: `is-${g.kind}`, style: { left: x(g.from), width: w(g.from, g.to ?? nowMs) } })),
        s.mine.map((a) => h('b', { class: 'de-line-alarm', style: { left: x(a.at) }, title: clock(new Date(a.at)) }))),
      h('div', { class: 'de-line-ticks num' },
        hours.filter((_, i) => i % step === 0).map((ms) => h('span', { style: { left: x(ms) } }, clock(new Date(ms)).slice(0, 2)))),
      h('figcaption', { class: 'de-legend' },
        h('span', { class: 'is-on' }, t('de.leg.on')),
        h('span', { class: 'is-break' }, t('de.leg.break')),
        h('span', { class: 'is-alarm' }, t('de.leg.alarm'))));
  }

  /** Alles, was die App selbst eingetragen hat – der Reihe nach */
  function entries(s) {
    const list = [];
    for (const e of ctx.shift || []) {
      const key = { start: 'de.e.start', station: 'de.e.station', break: 'de.e.break', free: 'de.e.free', off: 'de.e.off' }[e.value];
      if (key) list.push([e.at, t(key, { station: e.station || '' })]);
    }
    for (const a of s.mine) {
      const kind = a.type === 'search' ? t('ops.search') : 'SOS';
      const res = a.outcome ? t(`ops.outcome.${a.outcome}`) : t('rep.running');
      const dur = a.doneAt ? ` · ${duration(a.doneAt - a.at)}` : '';
      list.push([a.at, `${kind} · ${ctx.placeOf(a)} · ${res}${dur}`, 'is-alarm']);
    }
    for (const x of ctx.sweep?.sectors || []) {
      if (x.by === ctx.me.id && x.status === 'clear') list.push([x.at, t('de.e.sweep', { name: x.name })]);
    }
    return list.sort((a, b) => a[0] - b[0]);
  }

  function close() {
    el.classList.add('is-closing');
    setTimeout(() => el.remove(), 220);
  }

  show('explain');
  page.append(el);
  return { close };
}
