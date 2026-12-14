// Pistenrettung rufen – der rote Knopf oben ist immer da. Keine Fehlalarme, darum zwei Schritte:
//   1. Für wen? (Kinder – wer weit weg ist, zuerst –, ich selbst, jemand anderes hier bei mir)
//   2. Knopf 2 Sekunden halten (Loslassen = nichts passiert)
// Danach: rote Leiste oben bleibt („Hilfe kommt“), Notrufnummern direkt zum Antippen.

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { distance } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';

const HOLD_MS = 2000;

export function openRescue(ctx, preset = null) {
  const close = () => {
    removeEventListener('keydown', onKey);
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), reducedMotion() ? 0 : 220);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const box = h('div', { class: 'sk-rescue', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sk-rescue-title' });
  const el = h('div', { class: 'modal-backdrop sk-rescue-backdrop', onclick: (e) => e.target === el && close() }, box);
  document.body.append(el);
  addEventListener('keydown', onKey);

  const head = (sub) => h('header', { class: 'sk-rescue-head' },
    h('span', { class: 'sk-rescue-mark' }, icon('siren')),
    h('span', {}, h('h2', { id: 'sk-rescue-title' }, t('sk.rescue.title')), h('small', {}, sub)),
    h('button', { class: 'x-btn', type: 'button', 'aria-label': t('close'), onclick: close }, icon('close')));

  // --- 1. Für wen? ----------------------------------------------------------------------
  function who() {
    const order = { away: 0, far: 1, none: 2, here: 3 };
    const list = [...ctx.kids()].sort((a, b) => order[ctx.state(a.chip)] - order[ctx.state(b.chip)]);
    replace(box, 
      head(t('sk.rescue.who')),
      h('div', { class: 'sk-rescue-list' },
        list.map((k) => {
          const d = ctx.distTo(k.chip);
          return h('button', { class: 'sk-rescue-pick', type: 'button', onclick: () => confirm({ name: k.name, chip: k.chip, kid: k }) },
            h('span', { class: 'sk-kid-dot', style: { '--c': k.color } }, k.name[0]),
            h('span', { class: 'sk-kid-text' }, h('strong', {}, k.name),
              h('small', { class: 'num' }, d != null ? `${distance(d)} · ${ctx.where(ctx.live.get(k.chip))}` : t('sk.kid.noSignal'))),
            icon('chevron'));
        }),
        h('button', { class: 'sk-rescue-pick', type: 'button', onclick: () => confirm({ name: t('sk.rescue.me'), chip: ctx.session.chip, self: true }) },
          h('span', { class: 'sk-kid-dot is-me' }, (ctx.session.name || '?')[0]),
          h('span', { class: 'sk-kid-text' }, h('strong', {}, t('sk.rescue.me')), h('small', {}, t('sk.rescue.meSub'))), icon('chevron')),
        h('button', { class: 'sk-rescue-pick', type: 'button', onclick: () => confirm({ name: t('sk.rescue.other'), chip: ctx.session.chip, other: true }) },
          h('span', { class: 'sk-kid-dot is-other' }, icon('users')),
          h('span', { class: 'sk-kid-text' }, h('strong', {}, t('sk.rescue.other')), h('small', {}, t('sk.rescue.otherSub'))), icon('chevron'))));
  }

  // --- 2. Halten zum Senden -------------------------------------------------------------
  function confirm(target) {
    const fill = h('i', { class: 'sk-hold-fill' });
    const label = h('span', { class: 'sk-hold-label' }, t('sk.rescue.hold'));
    const btn = h('button', { class: 'sk-hold', type: 'button', 'aria-describedby': 'sk-hold-help' }, fill, icon('siren'), label);
    let start = 0;
    let frame = 0;
    const tick = (now) => {
      const f = Math.min(1, (now - start) / HOLD_MS);
      fill.style.transform = `scaleX(${f})`;
      if (f >= 1) {
        start = 0;
        navigator.vibrate?.([60, 40, 60]);
        send(target);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    const down = (e) => {
      e.preventDefault();
      if (start) return;
      start = performance.now();
      btn.classList.add('is-holding');
      navigator.vibrate?.(20);
      frame = requestAnimationFrame(tick);
    };
    const up = () => {
      if (!start) return;
      cancelAnimationFrame(frame);
      start = 0;
      btn.classList.remove('is-holding');
      fill.style.transform = 'scaleX(0)';
      label.textContent = t('sk.rescue.holdLonger');
    };
    btn.addEventListener('pointerdown', down);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, up));
    // Tastatur: Leertaste/Enter gedrückt halten
    btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(e); });
    btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') up(); });

    const p = target.kid ? ctx.live.get(target.chip) : ctx.teacher;
    replace(box, 
      head(t('sk.rescue.forName', { name: target.name })),
      h('p', { class: 'sk-rescue-text' }, target.kid
        ? t('sk.rescue.textKid', { name: target.name, place: ctx.where(p) })
        : t('sk.rescue.textMe', { place: ctx.where(p) })),
      btn,
      h('p', { class: 'sk-rescue-help', id: 'sk-hold-help' }, t('sk.rescue.holdHelp')),
      h('button', { class: 'sk-link', type: 'button', onclick: preset ? close : who }, preset ? t('cancel') : t('sk.rescue.back')));
    btn.focus();
  }

  async function send(target) {
    replace(box, head(t('sk.rescue.sending')), h('div', { class: 'sk-rescue-wait' }, h('i'), h('i'), h('i')));
    const p = target.kid ? ctx.live.get(target.chip) : ctx.teacher;
    const pos = p ? [p.lat, p.lng] : [47.42681, 12.37252];
    try {
      await api.sendSOS(target.chip, pos);
    } catch {
      replace(box, head(t('sk.rescue.failed')), numbers());
      return;
    }
    ctx.log('sos', t('sk.ev.sos', { name: target.name, place: ctx.where(p) }));
    ctx.showSOS(target.name);
    replace(box, 
      head(t('sk.rescue.sent')),
      h('div', { class: 'sk-rescue-ok' },
        h('span', { class: 'sk-rescue-ok-icon' }, icon('check')),
        h('p', {}, h('strong', {}, t('sk.rescue.sentTitle')), h('small', {}, t(target.kid ? 'sk.rescue.sentKid' : 'sk.rescue.sentMe', { name: target.name })))),
      numbers(),
      h('button', { class: 'sk-primary', type: 'button', onclick: close }, t('sk.rescue.ok')));
  }

  function numbers() {
    return h('div', { class: 'sk-nums' },
      [['140', 'sk.sos.n140'], ['144', 'sk.sos.n144'], ['112', 'sk.sos.n112']]
        .map(([n, k]) => h('a', { class: 'sk-num', href: `tel:${n}` }, h('strong', { class: 'num' }, n), h('small', {}, t(k)))));
  }

  if (preset) confirm({ name: preset.name, chip: preset.chip, kid: preset });
  else who();
}
