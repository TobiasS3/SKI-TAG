// Lage → „Was passiert“: alles, was heute am Berg los ist, neueste oben – wie ein Funkprotokoll zum Lesen.
//   Einsätze (eingegangen, angenommen, vor Ort, abgeschlossen), Lifte (Wind-Stopp, zu, läuft wieder),
//   Kollegen (Dienstbeginn mit Station, Pause), Meldungen der Kollegen („Piste gesperrt“ …).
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
const SHORT = 6;   // so viele Einträge, bis man „Alle anzeigen“ drückt
const LONG = 40;
const ALARM_KEYS = ['created', 'accepted', 'onsite', 'done', 'backup'];

export function mountTicker(el, ctx) {
  let filter = 'all';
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
  const list = h('ol', { class: 'tk-list' });
  const more = h('button', { class: 'tk-more', onclick: () => { showAll = !showAll; renderList(); } });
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
          at: e.at, group: 'alarm', kind: a.type, alarm: a.id,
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
      const key = { start: 'start', station: 'station', break: 'break', free: 'free' }[e.value];
      if (key) out.push({ at: e.at, group: 'team', kind: e.value, text: t(`ops.tk.team.${key}`, { name, station: e.station || '' }) });
    }
    for (const f of ctx.feed || []) {
      if (f.kind === 'lift') {
        out.push({
          at: f.at, group: 'lift', kind: `lift-${f.status}`, by: f.by,
          text: t(`ops.tk.lift.${f.status}`, { lift: f.lift, reason: f.reason ? t(`lifts.reason.${f.reason}`) : '' }),
        });
      } else {
        out.push({
          at: f.at, group: 'msg', kind: `msg-${f.tag}`, tag: f.tag, by: f.by,
          title: [t(`ops.tk.tag.${f.tag}`), f.place].filter(Boolean).join(' · '),
          text: f.text,
        });
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }

  function renderList() {
    const all = events();
    const shown = all.filter((e) => filter === 'all' || e.group === filter);
    replace(filters, FILTERS.map((f) => h('button', {
      class: 'tk-filter', 'aria-pressed': String(filter === f),
      onclick: () => { filter = f; renderList(); },
    }, t(`ops.tk.f.${f}`))));
    const cut = shown.slice(0, showAll ? LONG : SHORT);
    replace(list, cut.length ? cut.map(item) : h('li', { class: 'tk-empty' }, t('ops.tk.empty')));
    more.hidden = shown.length <= SHORT;
    more.textContent = showAll ? t('ops.tk.less') : t('ops.tk.all', { n: Math.min(shown.length, LONG) });
  }

  function item(e) {
    const ico = e.group === 'alarm' ? (e.kind === 'search' ? 'search' : 'siren')
      : e.group === 'lift' ? 'gondola'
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
    /** Sprache gewechselt */
    refresh() {
      renderHead();
      renderComposer();
      renderList();
    },
  };
}
