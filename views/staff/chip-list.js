// Tab „Suche“: Eltern stehen an der Kassa und finden ihr Kind nicht.
// DATENSCHUTZ: Es gibt KEINE Liste aller Chips und keine Positionen. Mitarbeiter geben den Mietbeleg
// (oder die Chip-Nummer) genau ein → sehen nur die Stammdaten → legen einen Suchauftrag an.
// Erst der Suchauftrag (orange, kein Notruf) ortet diesen einen Chip – bis er gefunden ist. Alles im Protokoll.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';

export function mountChipList(el, ctx) {
  let found = null;    // gefundener Chip (Stammdaten) oder null
  let searched = false;

  const input = h('input', {
    class: 'ops-filter-input', type: 'search', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters',
    enterkeyhint: 'search',
    onkeydown: (e) => e.key === 'Enter' && lookup(),
    oninput: () => {
      if (!searched) return;
      searched = false;
      found = null;
      renderResult();
    },
  });
  const lookupBtn = h('button', { class: 'btn btn-block chip-lookup-btn', onclick: () => lookup() });
  const result = h('div', { class: 'chip-detail-wrap' });
  const intro = h('p', { class: 'ops-foot chip-intro' });
  const privacyNote = h('p', { class: 'ops-foot' });

  replace(el,
    intro,
    h('div', { class: 'chip-search' }, icon('search'), input),
    lookupBtn,
    result,
    privacyNote);

  async function lookup() {
    const q = input.value.trim();
    if (!q) return input.focus();
    found = await api.findChip(q);
    searched = true;
    renderResult();
  }

  function renderResult() {
    if (!searched) return replace(result);
    if (!found) return replace(result, h('p', { class: 'muted chip-none' }, t('ops.chips.none')));
    const open = ctx.alarms.find((a) => a.chip === found.id && a.status !== 'done');
    replace(result, h('section', { class: 'chip-detail' },
      h('div', { class: 'chip-detail-head' },
        h('span', { class: `chip-dot is-${found.kind} is-big` }),
        h('span', { class: 'chip-text' },
          h('strong', { class: 'num' }, found.id),
          h('small', {}, t(`ops.person.${found.kind}`, { rental: found.rental, point: found.point, since: found.since })))),
      open
        ? h('button', { class: 'btn btn-quiet btn-block', onclick: () => ctx.selectAlarm(open.id) },
          icon(open.type === 'search' ? 'search' : 'siren'), t('ops.chips.hasAlarm', { id: open.id }))
        : h('button', { class: 'btn btn-block btn-sun chip-search-btn', onclick: () => startSearch(found) },
          icon('search'), t('ops.chips.search'))));
  }

  /** Kein Notruf – ein Suchauftrag (orange). Der Server ortet den Chip und schickt ihn an den nächsten freien Kollegen. */
  async function startSearch(c) {
    const ok = await confirmModal({ title: t('ops.chips.search.title'), text: t('ops.chips.search.text'), ok: t('ops.chips.search'), cancel: t('cancel') });
    if (!ok) return;
    const alarm = await api.requestSearch({ chip: c.id, name: t(`ops.kind.${c.kind}`), by: ctx.me.name, source: 'desk' });
    toast(t('ops.chips.search.toast'), { icon: 'search' });
    input.value = '';
    searched = false;
    found = null;
    renderResult();
    if (alarm) ctx.selectAlarm(alarm.id);
  }

  function texts() {
    input.placeholder = t('ops.chips.filter');
    input.setAttribute('aria-label', t('ops.chips.filter'));
    lookupBtn.textContent = t('ops.chips.lookup');
    intro.textContent = t('ops.chips.intro');
    privacyNote.textContent = t('ops.chips.privacy');
  }
  texts();

  return {
    update(rebuild) {
      if (!rebuild) return;
      texts();
      renderResult();
    },
    destroy() {},
  };
}
