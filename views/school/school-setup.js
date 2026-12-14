// Kinder eintragen: Chip-Nummer (steht hinten auf jedem Chip, z. B. „K-417“) + Vorname, Notnummer freiwillig.
// Kinder-Chips haben keinen Login-Code – nur der Lehrer hat einen. Registrierte Skischule: Chip auch scannen.
// Kommt nach jedem Login (Gruppe benennen + Leute hinzufügen), später aus „Gruppe“ (Dazunehmen) und „Kurs“.

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { config } from '../../js/config.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';
import { normalizeChip, nextColor } from './school-store.js';

// Nur zum Testen: eine Gruppe auf Knopfdruck
const DEMO = [['Emma', '+43 660 1110001'], ['Felix', ''], ['Mia', '+43 664 2220002'], ['Leon', ''], ['Hanna', '+43 650 3330003'], ['Paul', ''], ['Lena', ''], ['Jonas', '+43 676 4440004']];

export function openSetup(ctx, { first = false, onDone } = {}) {
  return new Promise((resolve) => {
    const kind = ctx.kind();
    let list = ctx.kids().map((k) => ({ ...k }));

    // Name der Gruppe (freiwillig) – steht danach oben im Tab „Gruppe“
    const groupIn = h('input', {
      class: 'sk-group-name', id: 'sk-group-name', autocomplete: 'off', autocapitalize: 'sentences', maxlength: 28,
      value: ctx.store.get().groupName || '', placeholder: t('sk.setup.groupPh'), 'aria-label': t('sk.setup.groupLabel'),
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); chipIn.focus(); } },
    });

    const chipIn = h('input', {
      class: 'sk-input sk-input-chip num', id: 'sk-chip', inputmode: 'numeric', autocomplete: 'off', maxlength: 6,
      placeholder: '417',
    });
    const nameIn = h('input', { class: 'sk-input', id: 'sk-name', autocomplete: 'off', autocapitalize: 'words', placeholder: t('sk.setup.namePh') });
    const phoneIn = h('input', { class: 'sk-input', id: 'sk-phone', type: 'tel', inputmode: 'tel', autocomplete: 'off', placeholder: t('sk.setup.phonePh') });
    const phoneWrap = h('div', { class: 'sk-field', hidden: true },
      h('label', { for: 'sk-phone' }, t('sk.setup.phone'), h('small', {}, t('sk.setup.phoneHintKids'))), phoneIn);
    const phoneToggle = h('button', {
      class: 'sk-link', type: 'button',
      onclick: () => { phoneWrap.hidden = false; phoneToggle.hidden = true; phoneIn.focus(); },
    }, icon('plus'), t('sk.setup.addPhone'));
    const error = h('p', { class: 'sk-error', role: 'alert' });
    const listEl = h('ul', { class: 'sk-setup-list' });
    const doneBtn = h('button', { class: 'sk-primary sk-setup-done', type: 'button', onclick: () => finish() });
    const scanBtn = ctx.registered ? h('button', { class: 'sk-quiet sk-scan-btn', type: 'button', onclick: () => scan() }, icon('scan'), t('sk.setup.scan')) : null;

    const form = h('form', { class: 'sk-setup-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); add(); } },
      h('div', { class: 'sk-field-row' },
        h('div', { class: 'sk-field sk-field-chip' },
          h('label', { for: 'sk-chip' }, t('sk.setup.chip')),
          h('div', { class: 'sk-chip-input' }, h('span', { 'aria-hidden': 'true' }, 'K-'), chipIn)),
        h('div', { class: 'sk-field' }, h('label', { for: 'sk-name' }, t('sk.setup.name')), nameIn)),
      phoneToggle,
      phoneWrap,
      error,
      h('div', { class: 'sk-setup-btns' },
        scanBtn,
        h('button', { class: 'sk-primary', type: 'submit' }, icon('plus'), t('sk.setup.add'))));

    const el = h('section', { class: 'sk-setup', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sk-setup-title' },
      h('header', { class: 'sk-setup-head' },
        first ? null : h('button', { class: 'sk-setup-close x-btn', type: 'button', 'aria-label': t('close'), onclick: () => finish() }, icon('close')),
        h('span', { class: 'sk-setup-who' }, icon(ctx.registered ? 'cap' : 'users'),
          ctx.registered ? t('sk.setup.school', { name: ctx.school?.name || '' }) : t('sk.setup.private')),
        h('h1', { id: 'sk-setup-title' }, t(`sk.setup.title.${kind}`)),
        h('label', { class: 'sk-group-field' }, icon('users'), groupIn)),
      h('div', { class: 'sk-setup-body' },
        h('h2', { class: 'sk-setup-step' }, t('sk.setup.people')),
        form,
        listEl,
        config.fakeData ? h('button', { class: 'sk-link sk-demo', type: 'button', onclick: demo }, t('sk.setup.demo')) : null),
      h('footer', { class: 'sk-setup-foot' }, doneBtn));
    document.body.append(el);
    if (!reducedMotion()) el.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
    render();
    if (!matchMedia('(pointer: coarse)').matches) (groupIn.value ? chipIn : groupIn).focus();

    chipIn.addEventListener('input', () => {
      chipIn.value = chipIn.value.replace(/\D/g, '').slice(0, 4);
      error.textContent = '';
      if (chipIn.value.length === 3 && !nameIn.value) { /* weiter geht's mit dem Namen, wenn man will */ }
    });

    function add(chipRaw = chipIn.value, name = nameIn.value.trim(), phone = phoneIn.value.trim()) {
      const chip = normalizeChip(chipRaw);
      if (!chip) return fail(t('sk.setup.errChip'), chipIn);
      if (list.some((k) => k.chip === chip)) return fail(t('sk.setup.errDouble', { chip }), chipIn);
      if (!name) return fail(t('sk.setup.errName'), nameIn);
      list.push({ chip, name: name[0].toUpperCase() + name.slice(1), phone, color: nextColor(list) });
      chipIn.value = '';
      nameIn.value = '';
      phoneIn.value = '';
      phoneWrap.hidden = true;
      phoneToggle.hidden = false;
      error.textContent = '';
      navigator.vibrate?.(12);
      render(chip);
      chipIn.focus({ preventScroll: true });
      return true;
    }

    function fail(text, field) {
      error.textContent = text;
      field.focus();
      field.classList.remove('is-shake');
      void field.offsetWidth;
      field.classList.add('is-shake');
      navigator.vibrate?.([30, 40, 30]);
      return false;
    }

    /** Chip ans Handy halten / QR scannen – im Test: kurzer Sucher, dann steht die Nummer da */
    function scan() {
      const view = h('div', { class: 'sk-scan', role: 'status' },
        h('div', { class: 'sk-scan-frame' }, h('i'), h('span', { class: 'sk-chip-art' }, h('i', { class: 'sk-chip-led' }), h('b', { class: 'num' }, 'K-…'))),
        h('p', {}, t('sk.setup.scanning')));
      el.append(view);
      setTimeout(() => {
        let n = 400 + list.length * 7 + Math.floor(Math.random() * 6);
        while (list.some((k) => k.chip === `K-${n}`)) n += 1;
        view.remove();
        chipIn.value = String(n);
        navigator.vibrate?.(20);
        nameIn.focus();
        toast(t('sk.setup.scanned', { chip: `K-${n}` }), { icon: 'check' });
      }, 1300);
    }

    function demo() {
      const names = DEMO;
      list = names.map(([name, phone], i) => ({ chip: `K-${417 + i * 3}`, name, phone, color: '' }));
      list.forEach((k, i) => { k.color = nextColor(list.slice(0, i)); });
      render();
    }

    function render(fresh) {
      replace(listEl, ...list.map((k) => h('li', { class: `sk-setup-kid${k.chip === fresh ? ' is-new' : ''}` },
        h('span', { class: 'sk-kid-dot', style: { '--c': k.color } }, k.name[0]),
        h('span', { class: 'sk-kid-text' }, h('strong', {}, k.name), h('small', { class: 'num' }, k.phone ? `${k.chip} · ${k.phone}` : k.chip)),
        h('button', {
          class: 'sk-setup-remove x-btn', type: 'button', 'aria-label': t('sk.setup.remove', { name: k.name }),
          onclick: () => { list = list.filter((x) => x.chip !== k.chip); render(); },
        }, icon('close')))));
      const n = list.length;
      doneBtn.disabled = first && !n;
      replace(doneBtn, icon('check'), n ? t('sk.setup.done', { n, who: ctx.who(n) }) : t(first ? 'sk.setup.doneEmpty' : 'sk.setup.close'));
    }

    function finish() {
      // Halb ausgefüllt? Dann noch schnell mitnehmen
      if (chipIn.value && nameIn.value.trim() && !add()) return;
      const before = new Set(ctx.kids().map((k) => k.chip));
      const added = list.filter((k) => !before.has(k.chip));
      if (added.length === 1) ctx.log('add', t('sk.ev.add', { name: added[0].name, chip: added[0].chip }));
      else if (added.length) ctx.log('add', t('sk.ev.addMany', { n: added.length, who: ctx.who(added.length), names: added.map((k) => k.name).join(', ') }));
      ctx.store.set({ kids: list, groupName: groupIn.value.trim() });
      onDone?.();
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), reducedMotion() ? 0 : 260);
      resolve(list);
    }
  });
}
