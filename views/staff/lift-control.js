// Tab „Skigebiet“ mit Unterknöpfen Lifte · Pisten · Wetter · Wind · Lawinen (11.11.):
//   Lifte:  läuft / Wind-Stopp / heute zu (mit Grund). Je Lift: gezeichnetes Bild (lift-art.js),
//           Code wie am Schild, Böen an der Bergstation (lift-wind.js).
//   Pisten: offen / gesperrt (mit Grund). Schild in Pistenfarbe mit Nummer, wie am Berg.
//   Wetter / Wind / Lawinen: weather-card.js (je ein Teil). Wind und Lawinen haben „Auf der Karte zeigen“.
//   Wind zeigt darunter jeden Lift mit Böen an der Bergstation, stärkster zuerst.
// Gäste sehen das sofort im Status-Tab, und ihre Routen weichen gesperrten Liften und Pisten aus.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState, isRunning, pisteList, pisteState } from '../../js/services/lift-status.js';
import { icon } from '../../js/components/icons.js';
import { now as clockNow } from '../../js/utils/time.js';
import { liftArt } from './lift-art.js';
import { toast } from '../../js/components/toast.js';

const TYPE_ORDER = ['cable_car', 'gondola', 'mixed_lift', 'chair_lift', 't-bar', 'j-bar', 'platter', 'rope_tow', 'magic_carpet'];
const CLOSE_REASONS = ['wind', 'snow', 'revision'];
const PISTE_REASONS = ['race', 'snow', 'wind', 'avalanche'];

const MODES = ['lifts', 'pistes', 'weather', 'wind', 'aval'];
const MODE_ICON = { lifts: 'gondola', pistes: 'piste', weather: 'partly', wind: 'wind', aval: 'avalanche' };

export function mountLiftControl(el, ctx, { panes = {} } = {}) {
  const lifts = liftList(ctx.skimap).sort((a, b) =>
    TYPE_ORDER.indexOf(a.lift.type) - TYPE_ORDER.indexOf(b.lift.type) || a.lift.name.localeCompare(b.lift.name, 'de'));
  // Gleiche Piste in mehreren Abschnitten = ein Eintrag; sortiert nach Nummer
  const pistes = pisteList(ctx.skimap).sort((a, b) =>
    (parseInt(a.piste.ref, 10) || 999) - (parseInt(b.piste.ref, 10) || 999) || (a.piste.name || '').localeCompare(b.piste.name || '', 'de'));
  let status = null;
  let pStatus = null;
  let mode = 'lifts'; // MODES
  let query = '';
  let asking = null; // Lift/Piste, bei dem gerade nach dem Grund für „zu“ gefragt wird
  let opened = null; // aufgeklappte Zeile – nur dort stehen die Knöpfe (sonst 3 Knöpfe × jeder Lift = viel zu voll)

  const input = h('input', {
    class: 'ops-filter-input', type: 'search', placeholder: t('ops.lifts.filter'), 'aria-label': t('ops.lifts.filter'),
    oninput: (e) => {
      query = e.target.value.trim().toLowerCase();
      if (mode === 'pistes') renderPistes(); else renderList();
    },
  });
  const list = h('div', { class: 'lc-areas' });
  const head = h('div');

  async function load() {
    [status, pStatus] = await Promise.all([api.getLiftStatus().catch(() => null), api.getPisteStatus().catch(() => null)]);
    render();
  }

  /** Unterknöpfe oben: Lifte · Pisten · Wetter · Wind · Lawinen */
  function modeSwitch() {
    return h('div', { class: 'seg lc-mode is-five', role: 'group' },
      MODES.map((m) => h('button', {
        class: 'seg-btn',
        'aria-pressed': String(m === mode),
        onclick: () => {
          if (mode === m) return;
          mode = m;
          query = '';
          input.value = '';
          asking = null;
          render();
        },
      }, icon(MODE_ICON[m]), h('span', {}, t(`area.mode.${m}`)))));
  }

  function render() {
    if (panes[mode]) return replace(el, modeSwitch(), panes[mode]);
    if (mode === 'pistes') return renderPistesPage();
    if (!status) {
      replace(el, h('p', { class: 'muted' }, t('ops.lifts.none')));
      return;
    }
    const now = clockNow();
    const states = lifts.map((x) => liftState(status, x.lift.name, now));
    const running = states.filter(isRunning).length;
    const hold = states.filter((s) => s.state === 'hold').length;
    const closed = states.filter((s) => s.state === 'closed').length;
    replace(head, summary([
      [running, t('ops.lifts.running'), 'is-ok'],
      [hold, t('ops.lifts.hold'), 'is-warn'],
      [closed, t('ops.lifts.closed'), 'is-off'],
    ]));
    input.placeholder = t('ops.lifts.filter');
    replace(el, modeSwitch(), head, input, list);
    renderList();
  }

  // --- Pisten -----------------------------------------------------------------------------------
  function renderPistesPage() {
    if (!pStatus) {
      replace(el, modeSwitch(), h('p', { class: 'muted' }, t('pistes.unavailable')));
      return;
    }
    const states = pistes.map((x) => pisteState(pStatus, x.piste));
    const open = states.filter((s) => s.open).length;
    replace(head, summary([
      [open, t('ops.pistes.open'), 'is-ok'],
      [states.length - open, t('ops.pistes.closed'), 'is-off'],
    ]));
    input.placeholder = t('ops.pistes.filter');
    replace(el, modeSwitch(), head, input, list);
    renderPistes();
  }

  function renderPistes() {
    const match = (x) => !query || (x.piste.name || '').toLowerCase().includes(query) || (x.piste.ref || '') === query;
    replace(list, ctx.skimap.areas.map((area, a) => {
      const rows = pistes.filter((x) => x.area === a && match(x));
      if (!rows.length) return null;
      return h('section', { class: 'lc-area' },
        h('h3', { class: 'ops-h' }, area, h('span', { class: 'num' }, String(rows.length))),
        rows.map((x) => pisteRow(x, pisteState(pStatus, x.piste))));
    }));
    if (!list.children.length) list.append(h('p', { class: 'muted' }, t('search.empty')));
  }

  function pisteRow(x, s) {
    const p = x.piste;
    const name = p.name || p.ref;
    const changed = pStatus.pistes?.[name]?.by === 'staff';
    const line = !s.open
      ? `${t('ops.pistes.closedOne')}${s.reason ? ` · ${t(`pistes.reason.${s.reason}`)}` : ''}`
      : [s.groomed ? t('pistes.groomedShort') : null, s.note ? t(`pistes.note.${s.note}`) : null, `${(x.len / 1000).toFixed(1).replace('.', ',')} km`].filter(Boolean).join(' · ');
    const key = `p:${name}`;
    const isOpen = opened === key;
    return h('div', { class: `lc-row lc-piste is-${s.open ? 'open' : 'closed'}${isOpen ? ' is-expanded' : ''}` },
      h('button', { class: 'lc-toggle', 'aria-expanded': String(isOpen), onclick: () => toggle(key, renderPistes) },
        h('span', { class: `lc-sign diff-${p.diff}`, 'aria-label': t(`diff.${p.diff}`) }, p.ref || ''),
        h('span', { class: 'lc-text' },
          h('strong', {}, p.name || t(`piste.unnamed.${p.diff}`)),
          h('small', {}, line, changed ? h('em', {}, ` · ${t('ops.lifts.byYou')}`) : null)),
        h('span', { class: 'lc-pill' }, t(s.open ? 'ops.pistes.open' : 'ops.pistes.closedOne'))),
      !isOpen ? null : h('div', { class: 'lc-seg', role: 'group', 'aria-label': name },
        ['open', 'closed'].map((m) => h('button', {
          class: `lc-btn is-${m}`,
          'aria-pressed': String((s.open ? 'open' : 'closed') === m),
          onclick: () => (m === 'closed' && s.open ? askP(key) : setPiste(name, m)),
        }, t(`ops.pistes.set.${m}`)))),
      asking === key ? h('div', { class: 'lc-reasons' },
        h('small', {}, t('ops.pistes.why')),
        PISTE_REASONS.map((r) => h('button', { class: 'choice', onclick: () => setPiste(name, 'closed', r) }, t(`pistes.reason.${r}`))),
        h('button', { class: 'choice', onclick: () => { asking = null; renderPistes(); } }, t('cancel'))) : null);
  }

  function askP(key) {
    asking = key;
    renderPistes();
  }

  async function setPiste(name, m, reason) {
    asking = null;
    await api.setPisteStatus(name, m === 'open' ? null : { status: 'closed', reason: reason || 'snow' }, ctx.me.name);
    pStatus = await api.getPisteStatus();
    render();
    toast(t(`ops.pistes.toast.${m}`, { name }), { icon: m === 'open' ? 'check' : 'close' });
  }

  function renderList() {
    const now = clockNow();
    const match = (x) => !query || x.lift.name.toLowerCase().includes(query);
    replace(list, ctx.skimap.areas.map((area, a) => {
      const rows = lifts.filter((x) => x.area === a && match(x));
      if (!rows.length) return null;
      return h('section', { class: 'lc-area' },
        h('h3', { class: 'ops-h' }, area),
        rows.map((x) => row(x, liftState(status, x.lift.name, now))));
    }));
    if (!list.children.length) list.append(h('p', { class: 'muted' }, t('search.empty')));
  }

  function row(x, s) {
    const name = x.lift.name;
    const mode = s.state === 'hold' ? 'hold' : s.state === 'closed' ? 'closed' : 'open';
    const changed = status.lifts?.[name]?.by === 'staff';
    const line = s.state === 'hold' ? t(`lifts.reason.${s.reason || 'wind'}`)
      : s.state === 'closed' ? `${t('lifts.state.closed')}${s.reason ? ` · ${t(`lifts.reason.${s.reason}`)}` : ''}`
        : `${t(isRunning(s) ? 'lifts.state.open' : s.state === 'later' ? 'ops.lifts.notYet' : 'lifts.state.done')} · ${s.open}–${s.close}`;
    const w = ctx.liftWind?.get(name);
    const isOpen = opened === name;
    return h('div', { class: `lc-row is-${mode}${isOpen ? ' is-expanded' : ''}` },
      h('button', { class: 'lc-toggle', 'aria-expanded': String(isOpen), onclick: () => toggle(name, renderList) },
        h('span', { class: 'lc-art', title: x.lift.typeName || null, html: liftArt(x.lift.type) },
          x.lift.code ? h('b', { class: 'lc-code' }, x.lift.code) : null),
        h('span', { class: 'lc-text' },
          h('strong', {}, name),
          h('small', {}, line, changed ? h('em', {}, ` · ${t('ops.lifts.byYou')}`) : null)),
        w ? h('span', { class: `lc-wind-val is-${w.level}`, title: t('ops.lifts.windTitle') },
          h('b', { class: 'num' }, String(w.gusts)), h('small', {}, t('ops.lifts.gustUnit'))) : null),
      !isOpen ? null : h('div', { class: 'lc-seg', role: 'group', 'aria-label': name },
        ['open', 'hold', 'closed'].map((m) => h('button', {
          class: `lc-btn is-${m}`,
          'aria-pressed': String(mode === m),
          title: t(`ops.lifts.set.${m}`),
          onclick: () => (m === 'closed' && mode !== 'closed' ? ask(name) : set(name, m)),
        }, t(`ops.lifts.set.${m}`)))),
      asking === name ? h('div', { class: 'lc-reasons' },
        h('small', {}, t('ops.lifts.why')),
        CLOSE_REASONS.map((r) => h('button', { class: 'choice', onclick: () => set(name, 'closed', r) }, t(`lifts.reason.${r}`))),
        h('button', { class: 'choice', onclick: () => { asking = null; renderList(); } }, t('cancel'))) : null);
  }

  /** Zeile auf-/zuklappen – immer nur eine offen */
  function toggle(key, redraw) {
    opened = opened === key ? null : key;
    asking = null;
    redraw();
  }

  function ask(name) {
    asking = name;
    renderList();
  }

  async function set(name, mode, reason) {
    asking = null;
    const entry = mode === 'open' ? null : { status: mode, reason: reason || 'wind' };
    await api.setLiftStatus(name, entry, ctx.me.name); // Name steht im Ticker der Kollegen
    status = await api.getLiftStatus();
    render();
    toast(t(`ops.lifts.toast.${mode}`, { name }), { icon: mode === 'open' ? 'check' : mode === 'hold' ? 'wind' : 'close' });
  }

  load();
  return {
    update: () => render(),
    current: () => mode,
    /** Von der Lage aus: gleich Lifte, Pisten oder Wetter zeigen */
    show(m) {
      if (!m || m === mode) return;
      mode = m;
      query = '';
      input.value = '';
      asking = null;
      render();
    },
    destroy() {},
  };
}

/** Tafel wie an der Talstation: große Zahlen in Signalfarbe, darunter ein Balken im Verhältnis – Nullen fallen weg */
function summary(parts) {
  const shown = parts.filter(([n]) => n > 0);
  return h('div', { class: 'lc-board' },
    h('div', { class: 'lc-board-nums' }, shown.map(([n, label, cls]) => h('span', { class: cls || null },
      h('b', { class: 'num' }, String(n)), h('small', {}, label)))),
    h('div', { class: 'lc-board-bar', 'aria-hidden': 'true' }, shown.map(([n, , cls]) => h('i', { class: cls || null, style: { flex: String(n) } }))));
}
