// Einführung beim ersten Login (freiwillig, nur einmal – im Menü jederzeit wieder):
// Ein Licht fällt auf den echten Knopf, daneben eine Sprechblase mit Pfeil. Sechs kurze Schritte.

import { h, reducedMotion } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

const STEPS = ['count', 'counter', 'rescue', 'tabs', 'chip'];

/** „Kurze Einführung?“ – Ja / Überspringen → Promise<boolean> */
export function offerTour() {
  return new Promise((resolve) => {
    const done = (yes) => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), reducedMotion() ? 0 : 220);
      resolve(yes);
    };
    const el = h('div', { class: 'modal-backdrop sk-offer' },
      h('div', { class: 'modal sk-offer-box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sk-offer-title' },
        h('span', { class: 'sk-offer-art', 'aria-hidden': 'true' }, icon('play')),
        h('h2', { class: 'title', id: 'sk-offer-title' }, t('sk.tour.offerTitle')),
        h('p', { class: 'muted' }, t('sk.tour.offerText')),
        h('div', { class: 'sk-offer-btns' },
          h('button', { class: 'sk-primary', type: 'button', onclick: () => done(true) }, t('sk.tour.yes')),
          h('button', { class: 'sk-quiet', type: 'button', onclick: () => done(false) }, t('sk.tour.skip')))));
    document.body.append(el);
    el.querySelector('.sk-primary').focus();
  });
}

export function startTour(ctx, targets) {
  return new Promise((resolve) => {
    ctx.tabs.open('group');
    const steps = STEPS.filter((s) => targets[s]?.isConnected && targets[s].offsetParent !== null);
    let i = 0;
    const hole = h('div', { class: 'sk-tour-hole', 'aria-hidden': 'true' });
    const text = h('p', {});
    const title = h('strong', {});
    const next = h('button', { class: 'sk-primary', type: 'button', onclick: () => go(i + 1) });
    const bubble = h('div', { class: 'sk-tour-bubble', role: 'dialog', 'aria-modal': 'true', 'aria-live': 'polite' },
      h('span', { class: 'sk-tour-arrow', 'aria-hidden': 'true' }),
      h('span', { class: 'sk-tour-step num' }),
      title, text,
      h('div', { class: 'sk-tour-btns' },
        h('button', { class: 'sk-link', type: 'button', onclick: () => end() }, t('sk.tour.end')),
        next));
    const el = h('div', { class: 'sk-tour' }, hole, bubble);
    document.body.append(el);
    const onKey = (e) => {
      if (e.key === 'Escape') end();
      if (e.key === 'ArrowRight') go(i + 1);
    };
    addEventListener('keydown', onKey);
    addEventListener('resize', place);

    function go(n) {
      if (n >= steps.length) return end();
      i = n;
      const id = steps[i];
      bubble.querySelector('.sk-tour-step').textContent = `${i + 1}/${steps.length}`;
      title.textContent = t(`sk.tour.${id}.title`);
      text.textContent = t(`sk.tour.${id}.text`);
      next.textContent = i === steps.length - 1 ? t('sk.tour.done') : t('sk.tour.next');
      place();
      next.focus({ preventScroll: true });
    }

    function place() {
      const target = targets[steps[i]];
      const r = target.getBoundingClientRect();
      const pad = 6;
      Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      const below = r.top + r.height / 2 < innerHeight / 2;
      bubble.classList.toggle('is-above', !below);
      const bw = Math.min(340, innerWidth - 24);
      const left = Math.max(12, Math.min(innerWidth - bw - 12, r.left + r.width / 2 - bw / 2));
      bubble.style.width = `${bw}px`;
      bubble.style.left = `${left}px`;
      bubble.style.top = below ? `${r.bottom + pad + 14}px` : '';
      bubble.style.bottom = below ? '' : `${innerHeight - r.top + pad + 14}px`;
      bubble.style.setProperty('--arrow-x', `${Math.max(22, Math.min(bw - 22, r.left + r.width / 2 - left))}px`);
    }

    function end() {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', place);
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), reducedMotion() ? 0 : 220);
      resolve();
    }

    go(0);
  });
}
