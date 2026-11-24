// Tab „Infos“: was heute am Berg passiert – wie ein Funkprotokoll zum Lesen.
//   Einsätze (eingegangen, angenommen, vor Ort, abgeschlossen), Lifte (gestoppt, zu, läuft wieder),
//   Kollegen (Pause, wieder im Dienst, Arbeitsplatz gewechselt), Meldungen der Kollegen („Piste gesperrt“ …).
// Werkzeuge: Art (Filter), Sortierung (neueste, älteste, nach Ort, nach Person), Suche im Text.
// Darüber „Meldung an alle“: Art antippen, Ort wählen, optional ein Satz – fertig.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList } from '../../js/services/lift-status.js';
import { clock } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';

export const TAGS = ['closed', 'open', 'lift', 'blast', 'groomer', 'danger', 'fog', 'info'];
const TAG_ICON = { closed: 'alert', open: 'check', lift: 'gondola', blast: 'avalanche', groomer: 'piste', danger: 'alert', fog: 'fog', info: 'message' };
const FILTERS = ['all', 'alarm', 'lift', 'msg', 'team'];
const SORTS = ['new', 'old', 'place', 'person'];
const SHORT = 12;  // so viele Einträge, bis man „Alle anzeigen“ drückt
const LONG = 80;
const ALARM_KEYS = ['created', 'accepted', 'onsite', 'done', 'backup'];

export function mountTicker(el, ctx) {
  let filter = 'all';
  let sort = 'new';
  let query = '';
  let showAll = false;
  let composing = false;
  let tag = null;
  let lastSig = '';

  // Orte für die Meldung: Lifte und Pisten (Vorschläge beim Tippen)
  const places = [...new Set([
    ...liftList(ctx.skimap).map((x) => x.lift.name),
    ...ctx.skimap.pistes.filter((p) => p.ref || p.name).map((p) => [p.ref, p.name].filter(Boolean).join(' ')),
  ])].sort((a, b) => a.localeCompare(b, 'de'));
  const listId = 'tk-places';
  const datalist = h('datalist', { id: listId }, places.map((p) => h('option', { value: p })));

  const head = h('div', { class: 'tk-head' });
  const composer = h('div', { class: 'tk-compose', hidden: true });
  const filters = h('div', { class: 'tk-filters', role: 'group' });
  const sortSel = h('select', {
    class: 'tk-sort', 'aria-label': t('ops.tk.sort'),
    onchange: (e) => { sort = e.target.value; renderList(); },
  });
  const searchIn = h('input', {
    class: 'tk-input tk-search', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
    placeholder: t('ops.tk.search'), 'aria-label': t('ops.tk.search'),
    oninput: (e) => { query = e.target.value.trim().toLowerCase(); renderList(); },
  });
  const tools = h('div', { class: 'tk-tools' }, h('label', { class: 'tk-search-wrap' }, icon('search'), searchIn), sortSel);
  const list = h('ol', { class: 'tk-list' });
  const more = h('button', { class: 'tk-more', onclick: () => { showAll = !showAll; renderList(); } });
  // Suche + Sortierung nicht mehr zeigen (10.11.: „viel zu voll“) – Filter-Knöpfe reichen, Neueste zuerst
  replace(el, head, composer, filters, list, more, datalist);

  // --- Kopf + Meldung schreiben -----------------------------------------------------------
  function renderHead() {
    replace(head,
      h('h3', { class: 'ops-h' }, t('ops.tk.title')),
      h('button', {
        class: `btn ${composing ? 'btn-quiet' : 'btn-sun'} btn-small tk-new`,
        'aria-expanded': String(composing),
        onclick: () => { composing = !composing; tag = null; renderHead(); renderComposer(); },
      }, icon(composing ? 'close' : 'plus'), t(composing ? 'cancel' : 'ops.tk.new')));
  }

  const place = h('input', { class: 'tk-input', list: listId, autocomplete: 'off', placeholder: t('ops.tk.place'), 'aria-label': t('ops.tk.place') });
  const text = h('input', { class: 'tk-input', maxlength: 120, autocomplete: 'off', enterkeyhint: 'send', placeholder: t('ops.tk.text'), 'aria-label': t('ops.tk.text'), onkeydown: (e) => e.key === 'Enter' && send() });
  const sendBtn = h('button', { class: 'btn btn-sun btn-block tk-send', onclick: () => send() });

  function renderComposer() {
    composer.hidden = !composing;
    if (!composing) return;
    sendBtn.disabled = !tag;
    sendBtn.replaceChildren(icon('forward'), t('ops.tk.send'));
    replace(composer,
      h('p', { class: 'tk-step' }, t('ops.tk.what')),
      h('div', { class: 'tk-tags' }, TAGS.map((k) => h('button', {
        class: `tk-tag is-${k}`, 'aria-pressed': String(tag === k),
        onclick: () => { tag = k; renderComposer(); },
      }, icon(TAG_ICON[k]), t(`ops.tk.tag.${k}`)))),
      h('div', { class: 'tk-fields' }, place, text),
      sendBtn,
      h('p', { class: 'ops-foot' }, t('ops.tk.hint')));
  }

  async function send() {
    if (!tag) return;
    sendBtn.disabled = true;
    await api.postMessage({ tag, place: place.value.trim() || null, text: text.value.trim() || null, by: ctx.me.name });
    place.value = '';
    text.value = '';
    composing = false;
    tag = null;
    renderHead();
    renderComposer();
    toast(t('ops.tk.sent'), { icon: 'check' });
  }

  // --- Liste ---------------------------------------------------------------------------
  function events() {
    const out = [];
    for (const a of ctx.alarms) {
      for (const e of a.log) {
        if (!ALARM_KEYS.includes(e.key)) continue;
        out.push({
          at: e.at, group: 'alarm', kind: a.type, alarm: a.id, place: ctx.placeOf(a), person: e.vars?.name || '',
          text: t(`ops.tk.alarm.${e.key}`, {
            ...e.vars, id: a.id, place: ctx.placeOf(a),
            kind: a.type === 'search' ? t('ops.search') : 'SOS',
            outcome: e.vars.outcome ? t(`ops.outcome.${e.vars.outcome}`) : '',
          }),
        });
      }
    }
    for (const e of ctx.teamLog || []) {
      const name = e.id === ctx.me.id ? t('ops.tk.you') : ctx.staffName(e.id);
      const key = { station: 'station', break: 'break', free: 'free' }[e.value];
      if (key) out.push({ at: e.at, group: 'team', kind: e.value, place: e.station || '', person: ctx.staffName(e.id), text: t(`ops.tk.team.${key}`, { name, station: e.station || '' }) });
    }
    for (const f of ctx.feed || []) {
      if (f.kind === 'sweep') {
        out.push({ at: f.at, group: 'lift', kind: `sweep-${f.status}`, place: '', person: '', text: t(`sw.feed.${f.status}`) });
      } else if (f.kind === 'lift') {
        out.push({
          at: f.at, group: 'lift', kind: `lift-${f.status}`, by: f.by, place: f.lift, person: f.by,
          text: t(`ops.tk.lift.${f.status}`, { lift: f.lift, reason: f.reason ? t(`lifts.reason.${f.reason}`) : '' }),
        });
      } else if (f.kind === 'piste') {
        out.push({
          at: f.at, group: 'lift', kind: `piste-${f.status}`, by: f.by, place: f.piste, person: f.by,
          text: t(`ops.tk.piste.${f.status}`, { piste: f.piste, reason: f.reason ? t(`pistes.reason.${f.reason}`) : '' }),
        });
      } else {
        out.push({
          at: f.at, group: 'msg', kind: `msg-${f.tag}`, tag: f.tag, by: f.by, place: f.place || '', person: f.by,
          title: [t(`ops.tk.tag.${f.tag}`), f.place].filter(Boolean).join(' · '),
          text: f.text,
        });
      }
    }
    return out;
  }

  /** Sortieren; bei Ort / Person mit Zwischenüberschriften */
  function sorted(list) {
    const byText = (k) => (a, b) => (a[k] || '~').localeCompare(b[k] || '~', 'de') || b.at - a.at;
    if (sort === 'old') return list.sort((a, b) => a.at - b.at);
    if (sort === 'place') return list.sort(byText('place'));
    if (sort === 'person') return list.sort(byText('person'));
    return list.sort((a, b) => b.at - a.at);
  }

  function renderList() {
    const all = events();
    const match = (e) => !query || [e.text, e.title, e.place, e.person].some((x) => x && x.toLowerCase().includes(query));
    const shown = sorted(all.filter((e) => (filter === 'all' || e.group === filter) && match(e)));
    replace(filters, FILTERS.map((f) => {
      const n = all.filter((e) => f === 'all' || e.group === f).length;
      return h('button', {
        class: 'tk-filter', 'aria-pressed': String(filter === f),
        onclick: () => { filter = f; renderList(); },
      }, t(`ops.tk.f.${f}`), h('span', { class: 'num' }, String(n)));
    }));
    replace(sortSel, SORTS.map((k) => h('option', { value: k, selected: sort === k }, t(`ops.tk.sort.${k}`))));
    const cut = shown.slice(0, showAll ? LONG : SHORT);
    const groupKey = sort === 'place' ? 'place' : sort === 'person' ? 'person' : null;
    const rows = [];
    let last = null;
    for (const e of cut) {
      const g = groupKey ? e[groupKey] || t('ops.tk.noGroup') : null;
      if (groupKey && g !== last) rows.push(h('li', { class: 'tk-group' }, g));
      last = g;
      rows.push(item(e));
    }
    replace(list, rows.length ? rows : h('li', { class: 'tk-empty' }, t(query ? 'search.empty' : 'ops.tk.empty')));
    more.hidden = shown.length <= SHORT;
    more.textContent = showAll ? t('ops.tk.less') : t('ops.tk.all', { n: Math.min(shown.length, LONG) });
  }

  function item(e) {
    const ico = e.group === 'alarm' ? (e.kind === 'search' ? 'search' : 'siren')
      : e.group === 'lift' ? (e.kind.startsWith('piste') ? 'mountain' : 'gondola')
        : e.group === 'team' ? (e.kind === 'break' ? 'pause' : 'users')
          : TAG_ICON[e.tag] || 'message';
    const body = e.group === 'msg'
      ? h('span', { class: 'tk-text' }, h('strong', {}, e.title), e.text ? h('span', {}, e.text) : null, h('small', {}, e.by))
      : h('span', { class: 'tk-text' }, h('span', {}, e.text), e.by ? h('small', {}, e.by) : null);
    const inner = [h('span', { class: 'tk-time num' }, clock(new Date(e.at))), h('span', { class: `tk-ico is-${e.group} is-${e.kind}` }, icon(ico)), body];
    // Einsatz antippen → Einsatz aufklappen
    return h('li', { class: `tk-item is-${e.group}` }, e.alarm && ctx.alarms.find((a) => a.id === e.alarm && a.status !== 'done')
      ? h('button', { class: 'tk-row', onclick: () => ctx.selectAlarm(e.alarm, { fly: false }) }, inner)
      : h('div', { class: 'tk-row' }, inner));
  }

  renderHead();
  renderComposer();
  renderList();

  return {
    update() {
      const sig = `${ctx.alarms.reduce((s, a) => s + a.log.length, 0)}:${ctx.teamLog?.length}:${ctx.feed?.length}`;
      if (sig === lastSig) return;
      lastSig = sig;
      renderList();
    },
    /** „Meldung an alle“ gleich aufklappen */
    compose() {
      composing = true;
      tag = null;
      renderHead();
      renderComposer();
      composer.scrollIntoView?.({ block: 'start' });
    },
    /** Sprache gewechselt */
    refresh() {
      renderHead();
      renderComposer();
      renderList();
    },
  };
}
