// Auswahl- und Formular-Fenster (für Skischul-Büro, Lehrer, Privatlehrer).
//
//   const id = await chooseModal({ title, text, options: [{ value, label, sub, color, disabled }], cancel })
//     → value der gewählten Zeile oder null
//
//   const data = await formModal({ title, text, fields: [{ name, label, type, required, options, value }], ok, cancel,
//                                  check: async (data) => fehlertext | null })
//     → { name: wert, … } oder null (abgebrochen). check läuft vor dem Schließen – ein Text bleibt als Fehler stehen.

import { h } from '../utils/dom.js';
import { icon } from './icons.js';

function shell(title, text, content, onClose) {
  const onKey = (e) => e.key === 'Escape' && onClose();
  const backdrop = h('div', { class: 'modal-backdrop', onclick: (e) => e.target === backdrop && onClose() },
    h('div', { class: 'modal modal-choice', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'choice-title' },
      h('h2', { class: 'title', id: 'choice-title' }, title),
      text ? h('p', { class: 'muted' }, text) : null,
      content));
  document.body.append(backdrop);
  addEventListener('keydown', onKey);
  return () => {
    removeEventListener('keydown', onKey);
    backdrop.remove();
  };
}

export function chooseModal({ title, text, options, cancel }) {
  return new Promise((resolve) => {
    const done = (value) => {
      close();
      resolve(value);
    };
    const list = h('div', { class: 'choice-list' }, options.map((o) => h('button', {
      class: 'choice-row',
      disabled: o.disabled,
      style: o.color ? { '--c': o.color } : null,
      onclick: () => done(o.value),
    },
    h('span', { class: 'choice-dot' }, icon(o.icon || 'users')),
    h('span', { class: 'choice-text' }, h('strong', {}, o.label), o.sub ? h('small', {}, o.sub) : null),
    o.disabled ? h('span', { class: 'choice-tag' }, o.tag || '') : icon('chevron'))));
    const close = shell(title, text, [list, h('div', { class: 'modal-actions' },
      h('button', { class: 'btn btn-quiet', onclick: () => done(null) }, cancel))], () => done(null));
    list.querySelector('button:not([disabled])')?.focus();
  });
}

export function formModal({ title, text, fields, ok, cancel, check }) {
  return new Promise((resolve) => {
    const inputs = {};
    const error = h('p', { class: 'form-error', role: 'alert' });
    const form = h('form', {
      class: 'form-grid',
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
        const missing = fields.find((f) => f.required && !data[f.name]);
        if (missing) {
          error.textContent = `${missing.label}?`;
          inputs[missing.name].focus();
          return;
        }
        submit.disabled = true;
        const problem = check ? await check(data) : null;
        submit.disabled = false;
        if (problem) {
          error.textContent = problem;
          return;
        }
        close();
        resolve(data);
      },
    },
    fields.map((f) => {
      const id = `f-${f.name}`;
      const el = f.options
        ? h('select', { id, class: 'form-input' }, f.options.map((o) => h('option', { value: o.value, selected: o.value === f.value }, o.label)))
        : h('input', {
          id, class: 'form-input', type: f.type || 'text', value: f.value ?? '', inputmode: f.inputmode,
          autocomplete: 'off', placeholder: f.placeholder, min: f.min, max: f.max,
        });
      inputs[f.name] = el;
      return h('label', { class: `form-field${f.half ? ' is-half' : ''}`, for: id }, h('span', {}, f.label), el);
    }),
    error);
    const submit = h('button', { class: 'btn', type: 'submit' }, ok);
    form.append(h('div', { class: 'modal-actions' },
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { close(); resolve(null); } }, cancel),
      submit));
    const close = shell(title, text, form, () => {
      close();
      resolve(null);
    });
    Object.values(inputs)[0]?.focus();
  });
}
