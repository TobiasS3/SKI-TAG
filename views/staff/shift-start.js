// Schichtbeginn (und „Arbeitsplatz wechseln“): Wer ist heute wo? Alles per Antippen, Tippen nur zum Suchen.
//   Aufgabe:      Pistenrettung · Liftpersonal · Pistendienst (Kassa hat die App nicht)
//   Arbeitsplatz: eigener Stamm-Arbeitsplatz, die der Kollegen, oder jeden Lift über die Suche
// Der Arbeitsplatz ist der Ausgangspunkt für „Alarm an den nächsten freien Mitarbeiter“, bis das Handy-GPS übernimmt.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { liftList } from '../../js/services/lift-status.js';
import { icon } from '../../js/components/icons.js';

export const ROLES = ['rescue', 'lift', 'groomer'];
const ROLE_OF = { Pistenrettung: 'rescue', Liftpersonal: 'lift' }; // staff.json → Kennung
export const roleId = (r) => ROLE_OF[r] || r;

/**
 * Vollbild öffnen. mode: 'start' (Dienstbeginn, kein Schließen) | 'change' (Station wechseln).
 * onDone({ role, station, pos }) – Promise; danach geht das Bild zu.
 */
export function openShiftStart(page, ctx, { mode = 'start', instant = false, onDone, onLater, onLogout }) {
  const lifts = liftList(ctx.skimap);
  const info = ctx.shiftInfo?.[ctx.me.id];
  let role = ROLES.includes(info?.role) ? info.role : roleId(ctx.me.role);
  let pick = info ? { station: info.station, pos: info.pos } : { station: ctx.me.station, pos: [ctx.me.lat, ctx.me.lng] };
  let query = '';

  // Vorschläge: eigene Stammstation zuerst, dann die der Kollegen (ohne doppelte)
  const seen = new Set();
  const stations = [ctx.me, ...ctx.staff].filter((s) => !seen.has(s.station) && seen.add(s.station))
    .map((s) => ({ station: s.station, pos: [s.lat, s.lng] }));

  const roleRow = h('div', { class: 'ss-chips' });
  const stationRow = h('div', { class: 'ss-chips' });
  const results = h('div', { class: 'ss-chips ss-results' });
  const search = h('input', {
    class: 'ss-search-input', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
    placeholder: t('ops.shift.search'), 'aria-label': t('ops.shift.search'),
    oninput: (e) => {
      query = e.target.value.trim().toLowerCase();
      renderResults();
    },
  });
  const go = h('button', { class: 'btn btn-big btn-sun ss-go', onclick: submit });

  function chip(label, active, onclick, sub) {
    return h('button', { class: 'ss-chip', 'aria-pressed': String(active), onclick },
      h('span', {}, label), sub ? h('small', {}, sub) : null);
  }

  function render() {
    replace(roleRow, ROLES.map((r) => chip(t(`ops.role.${r}`), role === r, () => { role = r; render(); })));
    const list = [...stations];
    if (!list.some((s) => s.station === pick.station)) list.unshift(pick); // gewählter Lift aus der Suche
    replace(stationRow, list.map((s) => chip(s.station, s.station === pick.station, () => { pick = s; render(); })));
    go.replaceChildren(icon(mode === 'start' ? 'shield' : 'check'), t(mode === 'start' ? 'ops.shift.go' : 'ops.shift.save'));
    renderResults();
  }

  function renderResults() {
    if (!query) return replace(results);
    const hits = lifts.filter((x) => x.lift.name.toLowerCase().includes(query) || (x.lift.code || '').toLowerCase() === query).slice(0, 8);
    replace(results, hits.length
      ? hits.map((x) => chip(x.lift.name, x.lift.name === pick.station, () => {
        pick = { station: x.lift.name, pos: x.pos };
        query = '';
        search.value = '';
        render();
      }, x.lift.code || null))
      : h('p', { class: 'ss-none' }, t('search.empty')));
  }

  async function submit() {
    go.disabled = true;
    await onDone({ role, station: pick.station, pos: pick.pos });
    close();
  }

  const greeting = (() => {
    const hour = new Date().getHours();
    return t(hour < 11 ? 'ops.shift.morning' : hour < 17 ? 'ops.shift.day' : 'ops.shift.evening', { name: ctx.session.name || ctx.me.name });
  })();

  const el = h('div', { class: `ss is-${mode}${instant ? ' is-instant' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ss-title' },
    h('div', { class: 'ss-card' },
      h('div', { class: 'ss-head' },
        h('img', { class: 'ss-logo', src: 'assets/images/logo.svg', alt: '', width: 40, height: 40 }),
        mode === 'change'
          ? h('button', { class: 'ss-close', 'aria-label': t('close'), onclick: close }, icon('close'))
          : h('button', { class: 'ss-logout', onclick: () => { close(); onLogout?.(); } }, t('ops.shift.notMe', { name: ctx.session.name || ctx.me.name }))),
      h('h1', { class: 'ss-title', id: 'ss-title' }, mode === 'start' ? greeting : t('ops.shift.changeTitle')),
      h('p', { class: 'ss-lead' }, t(mode === 'start' ? 'ops.shift.lead' : 'ops.shift.changeLead')),
      h('h2', { class: 'ss-h' }, t('ops.shift.role')),
      roleRow,
      h('h2', { class: 'ss-h' }, t('ops.shift.station')),
      stationRow,
      h('div', { class: 'ss-search' }, icon('search'), search),
      results),
    h('div', { class: 'ss-foot' }, go,
      // Abgemeldet bleiben: man sieht alles, bekommt aber keine Notrufe – einmelden später im Arbeitstag
      mode === 'start' && onLater ? h('button', { class: 'ss-later', onclick: () => { close(); onLater(); } }, t('ops.shift.later')) : null));

  function close() {
    el.classList.add('is-closing');
    setTimeout(() => el.remove(), 220);
  }

  render();
  page.append(el);
  return { close };
}
