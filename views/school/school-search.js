// Lupe (auf der Karte oben rechts): Kinder der Gruppe, Kollegen, Hütten & Treffpunkte, Lifte, Pisten.
// Kind → Karte fliegt hin (Anpiepsen gleich dabei). Ort → Karte fliegt hin, „Als Treffpunkt“.
// { meet: true } = aus „Treffpunkt setzen“: nur Orte, ein Tipp setzt den Treffpunkt.

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { searchIndex } from '../../js/services/slopes.js';
import { distance } from '../../js/utils/format.js';
import { icon, liftIcon } from '../../js/components/icons.js';

let index = null;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const DIFF = { easy: 'diff-easy', intermediate: 'diff-intermediate', advanced: 'diff-advanced', expert: 'diff-advanced', freeride: 'diff-freeride' };

export function openSearch(ctx, from, { meet = false } = {}) {
  index ??= searchIndex().filter((x) => x.type !== 'parking');
  const input = h('input', {
    class: 'sk-search-input', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
    placeholder: t(meet ? 'sk.search.phMeet' : 'sk.search.ph'), 'aria-label': t('sk.search.open'),
  });
  const results = h('div', { class: 'sk-search-results', role: 'listbox' });
  const close = () => {
    removeEventListener('keydown', onKey);
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), reducedMotion() ? 0 : 200);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const el = h('div', { class: 'sk-search', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('sk.search.open'), onclick: (e) => e.target === el && close() },
    h('div', { class: 'sk-search-box' },
      h('div', { class: 'sk-search-bar' }, icon('search'), input,
        h('button', { class: 'x-btn', type: 'button', 'aria-label': t('close'), onclick: close }, icon('close'))),
      results));
  document.body.append(el);
  addEventListener('keydown', onKey);
  if (from && !reducedMotion()) {
    const r = from.getBoundingClientRect();
    el.querySelector('.sk-search-box').style.transformOrigin = `${r.left + r.width / 2}px 0`;
  }
  const here = () => (ctx.teacher ? [ctx.teacher.lat, ctx.teacher.lng] : null);
  const away = (pos) => (here() && pos ? distance(L.latLng(pos).distanceTo(here())) : '');
  input.addEventListener('input', render);
  setTimeout(() => input.focus(), 30);
  render();

  function section(title, items) {
    if (!items.length) return null;
    return h('section', { class: 'sk-search-sec' }, h('h3', {}, title), items);
  }

  function item(lead, name, sub, onPick) {
    return h('button', { class: 'sk-search-item', type: 'button', role: 'option', onclick: onPick }, lead,
      h('span', { class: 'sk-kid-text' }, h('strong', {}, name), sub ? h('small', { class: 'num' }, sub) : null), icon('chevron'));
  }

  function placeLead(x) {
    if (x.type === 'hut') return h('span', { class: 'sk-search-icon is-hut' }, icon('hut'));
    if (x.type === 'lift') return h('span', { class: 'sk-search-icon is-lift' }, icon(liftIcon(x.lift.type)));
    return h('span', { class: `sk-search-icon is-piste ${DIFF[x.diff] || ''}` }, x.ref || icon('piste'));
  }

  function render() {
    const q = norm(input.value.trim());
    const match = (s) => !q || norm(s).includes(q);
    const kids = meet ? [] : ctx.kids().filter((k) => match(k.name) || match(k.chip));
    const cols = meet ? [] : ctx.colleagues.filter((c) => match(c.name) || match(c.group));
    let places = index.filter((x) => match(x.name) || (x.ref && match(x.ref)));
    // Ohne Suchwort: die nächsten Hütten (Treffpunkte), sonst alles nach Entfernung
    const me = here();
    const dist = (x) => (me ? L.latLng(x.pos).distanceTo(me) : 0);
    if (!q) places = places.filter((x) => x.type === 'hut');
    places = places.sort((a, b) => dist(a) - dist(b)).slice(0, q ? 24 : 8);
    const huts = places.filter((x) => x.type === 'hut');
    const lifts = places.filter((x) => x.type === 'lift');
    const pistes = places.filter((x) => x.type === 'piste');

    const pickPlace = (x) => () => {
      close();
      if (meet) ctx.setMeeting({ name: x.name, pos: x.pos });
      else showPlace(ctx, x);
    };
    const sections = [
      section(t('sk.search.kids', { who: ctx.who(2) }), kids.map((k) => item(
        h('span', { class: 'sk-kid-dot', style: { '--c': k.color } }, k.name[0]), k.name,
        `${k.chip} · ${ctx.distTo(k.chip) != null ? distance(ctx.distTo(k.chip)) : '–'}`,
        () => { close(); ctx.showKid(k.chip); showKidCard(ctx, k); }))),
      section(t('sk.search.colleagues'), cols.map((c) => item(
        h('span', { class: 'sk-teacher-badge' }, icon('cap')), c.name,
        `${c.group}${ctx.others[c.id] ? ` · ${away([ctx.others[c.id].lat, ctx.others[c.id].lng])}` : ''}`,
        () => { close(); const p = ctx.others[c.id]; if (p) ctx.focus([p.lat, p.lng], 16); }))),
      section(q ? t('sk.search.huts') : t('sk.search.hutsNear'), huts.map((x) => item(placeLead(x), x.name, away(x.pos), pickPlace(x)))),
      section(t('sk.search.lifts'), lifts.map((x) => item(placeLead(x), x.name, `${x.sub || ''} · ${away(x.pos)}`, pickPlace(x)))),
      section(t('sk.search.pistes'), pistes.map((x) => item(placeLead(x), x.name, away(x.pos), pickPlace(x)))),
    ].filter(Boolean);
    replace(results, ...(sections.length ? sections : [h('p', { class: 'sk-search-none' }, t('sk.search.none'))]));
  }
}

/** Kleine Karte unten: Ort ansehen, als Treffpunkt setzen */
function card(ctx, children) {
  const host = ctx.tabs.body('map');
  host.querySelector('.sk-place')?.remove();
  const el = h('div', { class: 'sk-place', role: 'status' }, ...children,
    h('button', { class: 'x-btn sk-place-close', type: 'button', 'aria-label': t('close'), onclick: () => el.remove() }, icon('close')));
  host.append(el);
  ctx.tabs.open('map');
  return el;
}

function showPlace(ctx, x) {
  ctx.focus(x.pos, 16);
  let mk = L.circleMarker(x.pos, { radius: 11, color: '#fff', weight: 4, fillColor: '#e5450d', fillOpacity: 1, interactive: false }).addTo(ctx.map);
  const el = card(ctx, [
    h('span', { class: 'sk-place-text' }, h('strong', {}, x.name), h('small', {}, t(`sk.search.type.${x.type}`))),
    h('button', { class: 'sk-mini is-main', type: 'button', onclick: () => { ctx.setMeeting({ name: x.name, pos: x.pos }); el.remove(); } }, icon('flag'), t('sk.meet.here')),
  ]);
  new MutationObserver((_, obs) => {
    if (!el.isConnected) {
      mk?.remove();
      mk = null;
      obs.disconnect();
    }
  }).observe(ctx.tabs.body('map'), { childList: true });
}

function showKidCard(ctx, k) {
  const el = card(ctx, [
    h('span', { class: 'sk-kid-dot', style: { '--c': k.color } }, k.name[0]),
    h('span', { class: 'sk-place-text' }, h('strong', {}, k.name), h('small', { class: 'num' }, ctx.where(ctx.live.get(k.chip)))),
    h('button', { class: 'sk-mini is-main', type: 'button', onclick: () => ctx.signal([k]) }, icon('vibrate'), t('sk.beep')),
  ]);
  setTimeout(() => el.isConnected && el.remove(), 12000);
}
