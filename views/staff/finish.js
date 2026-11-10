// Einsatz abschließen = Einsatzbericht in drei Tipps (statt Formular am Abend).
// Angelehnt an die üblichen Unfallprotokolle der Pistenrettung (Unfallart, Abtransport, Polizei) –
// die Bergbahn muss im Streitfall belegen, dass ihre Rettung sauber gearbeitet hat.
// Zeiten (Eingang, Annahme, vor Ort, Abschluss) und Ort schreibt die App selbst.
// KEINE Gesundheitsdaten: keine Verletzung, keine Diagnose, kein Name.
//
//   SOS:   1 Was ist passiert?  →  2 Wie geht es weiter?  →  (Zusammenstoß) 3 Polizei?  →  Abschließen
//   Suche: Gefunden / Übergeben / Kein Notfall

import { h } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

export const KINDS = ['fall', 'collision', 'obstacle', 'other', 'none'];
export const TRANSPORTS = ['self', 'akja', 'skidoo', 'heli'];
export const POLICE = ['informed', 'notNeeded', 'fled'];
const KIND_ICON = { fall: 'piste', collision: 'users', obstacle: 'alert', other: 'heart', none: 'check' };
const TRANSPORT_ICON = { self: 'piste', akja: 'route', skidoo: 'route', heli: 'route' };
const SEARCH = ['found', 'handedOver', 'false'];

const drafts = new Map(); // Einsatz-ID → { kind, transport, police } – überlebt das Neuzeichnen

/** Ergebnis für Statistik/Ticker aus dem Bericht */
export function outcomeOf(r) {
  if (r.kind === 'none') return 'false';
  return r.transport === 'self' ? 'treated' : 'transport';
}

/**
 * Bericht-Schritte im aufgeklappten Einsatz. act.finish(a, outcome, report), act.setClosing(null|id)
 */
export function renderFinish(a, act) {
  if (a.type === 'search') {
    return h('div', { class: 'fin' },
      h('p', { class: 'fin-q' }, t('ops.finish.q')),
      SEARCH.map((o) => option(icon(o === 'false' ? 'check' : 'users'), t(`ops.outcome.${o}`), t(`ops.outcome.${o}.hint`), false, () => act.finish(a, o, null))),
      cancel());
  }

  const d = drafts.get(a.id) || {};
  drafts.set(a.id, d);
  const redraw = () => act.setClosing(a.id);
  const pick = (k, v) => {
    d[k] = v;
    // Später geändert → nachfolgende Antworten neu fragen
    if (k === 'kind') {
      delete d.transport;
      delete d.police;
    }
    redraw();
  };

  const steps = [];
  // 1. Was ist passiert?
  steps.push(step(1, t('fin.kind.q'), d.kind && t(`fin.kind.${d.kind}`), () => pick('kind', undefined),
    !d.kind && h('div', { class: 'fin-opts' }, KINDS.map((k) => option(icon(KIND_ICON[k]), t(`fin.kind.${k}`), t(`fin.kind.${k}.hint`), false, () => pick('kind', k))))));

  if (d.kind && d.kind !== 'none') {
    // 2. Wie geht es weiter?
    steps.push(step(2, t('fin.transport.q'), d.transport && t(`fin.transport.${d.transport}`), () => pick('transport', undefined),
      !d.transport && h('div', { class: 'fin-opts is-grid' }, TRANSPORTS.map((k) => option(icon(TRANSPORT_ICON[k]), t(`fin.transport.${k}`), null, false, () => pick('transport', k))))));
    // 3. Zusammenstoß mit einer Person → Polizei
    if (d.transport && d.kind === 'collision') {
      steps.push(step(3, t('fin.police.q'), d.police && t(`fin.police.${d.police}`), () => pick('police', undefined),
        !d.police && h('div', {},
          h('p', { class: 'fin-hint' }, icon('alert'), t('fin.police.hint')),
          h('a', { class: 'ops-tool is-red fin-call', href: 'tel:133' }, icon('phone'), t('fin.call133')),
          h('div', { class: 'fin-opts' }, POLICE.map((k) => option(icon(k === 'fled' ? 'alert' : 'check'), t(`fin.police.${k}`), null, k === 'fled', () => pick('police', k)))))));
    }
  }

  const ready = d.kind === 'none' || (d.transport && (d.kind !== 'collision' || d.police));
  return h('div', { class: 'fin' },
    h('p', { class: 'fin-q' }, t('fin.title')),
    h('ol', { class: 'fin-steps' }, steps),
    ready ? h('button', {
      class: 'btn btn-block fin-done',
      onclick: () => {
        const report = { kind: d.kind, transport: d.transport || null, police: d.police || null };
        drafts.delete(a.id);
        act.finish(a, outcomeOf(report), report);
      },
    }, icon('check'), t('fin.done')) : null,
    ready ? h('p', { class: 'ops-foot' }, t('fin.auto')) : null,
    cancel());

  function cancel() {
    return h('button', { class: 'btn btn-quiet btn-small fin-cancel', onclick: () => act.setClosing(null) }, t('cancel'));
  }
}

/** Ein Schritt: offen (mit Auswahl) oder beantwortet (Antwort + „ändern“) */
function step(n, q, answer, change, body) {
  return h('li', { class: `fin-step${answer ? ' is-done' : ''}` },
    h('span', { class: 'fin-n num' }, answer ? icon('check') : String(n)),
    h('div', { class: 'fin-body' },
      h('p', { class: 'fin-step-q' }, q),
      answer ? h('button', { class: 'fin-answer', onclick: change }, h('strong', {}, answer), h('small', {}, t('fin.change'))) : body));
}

function option(ico, label, hint, warn, onclick) {
  return h('button', { class: `fin-opt${warn ? ' is-warn' : ''}`, onclick }, ico, h('span', {}, h('strong', {}, label), hint ? h('small', {}, hint) : null));
}
