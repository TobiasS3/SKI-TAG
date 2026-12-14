// Kurstag beenden:
//   1. Kinderkurs: Übergabe – jedes Kind antippen, wenn es abgeholt ist (oder „Alle übergeben“)
//   2. „Ihr Kurstag“: eigene Strecke + km auf der Karte (ein Punkt zieht die Spur einmal nach), Ereignisse
// Skischule: beim Beenden gleich ausstempeln.

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t, getLang } from '../../js/core/i18n.js';
import { number } from '../../js/utils/format.js';
import { clock } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';

export function showCourseEnd(page, ctx, { onLogout, onReset }) {
  const { store } = ctx;
  const el = h('section', { class: 'sk-end', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sk-end-title' });
  document.body.append(el);
  let frame = 0;

  if (store.get().endedAt) summary(false);
  else if (ctx.kids().length) handover();
  else finish();

  // --- 1. Übergabe ----------------------------------------------------------------------
  function handover() {
    const done = { ...store.get().handover };
    const list = h('ul', { class: 'sk-hand-list' });
    const punchBox = ctx.registered && store.get().punch?.in && !store.get().punch.out
      ? h('input', { type: 'checkbox', class: 'sk-check', id: 'sk-punch-out', checked: true }) : null;
    const go = h('button', { class: 'sk-primary', type: 'button', onclick: () => finish(punchBox?.checked) });
    const render = () => {
      const n = ctx.kids().filter((k) => done[k.chip]).length;
      const total = ctx.kids().length;
      replace(list, ...ctx.kids().map((k) => h('li', {},
        h('button', {
          class: `sk-hand${done[k.chip] ? ' is-done' : ''}`, type: 'button', 'aria-pressed': String(!!done[k.chip]),
          onclick: () => {
            if (done[k.chip]) delete done[k.chip];
            else {
              done[k.chip] = Date.now();
              ctx.log('pickup', t('sk.ev.pickup', { name: k.name }));
            }
            navigator.vibrate?.(10);
            store.set({ handover: { ...done } });
            render();
          },
        },
        h('span', { class: 'sk-kid-dot', style: { '--c': k.color } }, k.name[0], h('i', { class: 'sk-kid-check' }, icon('check'))),
        h('span', { class: 'sk-kid-text' }, h('strong', {}, k.name),
          h('small', { class: 'num' }, done[k.chip] ? t('sk.end.pickedAt', { time: clock(new Date(done[k.chip])) }) : (k.phone || t('sk.end.waiting')))),
        h('span', { class: 'sk-hand-state' }, t(done[k.chip] ? 'sk.end.picked' : 'sk.end.pick'))))));
      replace(go, icon('flag'), n === total ? t('sk.end.finish') : t('sk.end.finishOpen', { n: total - n }));
      el.querySelector('.sk-hand-count')?.replaceChildren(h('b', { class: 'num' }, String(n)), `/${total}`);
    };
    replace(el, 
      h('div', { class: 'sk-end-sheet' },
        h('header', { class: 'sk-end-head' },
          h('button', { class: 'x-btn', type: 'button', 'aria-label': t('close'), onclick: destroy }, icon('close')),
          h('h1', { id: 'sk-end-title' }, t('sk.end.handTitle')),
          h('p', {}, t('sk.end.handText')),
          h('span', { class: 'sk-hand-count num' })),
        list,
        h('button', {
          class: 'sk-link sk-hand-all', type: 'button',
          onclick: () => {
            ctx.kids().forEach((k) => { if (!done[k.chip]) done[k.chip] = Date.now(); });
            ctx.log('pickup', t('sk.ev.pickupAll'));
            store.set({ handover: { ...done } });
            render();
          },
        }, icon('check'), t('sk.end.all')),
        punchBox ? h('label', { class: 'sk-check-row', for: 'sk-punch-out' }, punchBox, h('span', {}, t('sk.end.punchOut'))) : null,
        go));
    render();
  }

  function finish(punchOut = ctx.registered) {
    const p = store.get().punch;
    if (punchOut && p?.in && !p.out) {
      store.set({ punch: { ...p, out: Date.now() } });
      ctx.log('punch', t('sk.ev.punchOut'));
    }
    ctx.log('end', t('sk.ev.end'));
    store.set({ endedAt: Date.now() });
    summary(true);
  }

  // --- 2. Ihr Kurstag -------------------------------------------------------------------
  function summary(animate) {
    const d = store.get();
    const first = d.punch?.in || d.events[0]?.at || d.endedAt;
    const mins = Math.max(0, Math.round((d.endedAt - first) / 60000));
    const date = new Date(d.endedAt).toLocaleDateString(getLang() === 'de' ? 'de-AT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const kidsN = d.kids.length;
    const track = trackSVG(d.track);
    const evs = d.events.filter((e) => e.type !== 'end');

    replace(el, 
      h('div', { class: 'sk-sum' },
        h('header', { class: 'sk-sum-head' },
          h('span', { class: 'sk-sum-kind sk-kind-icon' }, icon('users')),
          h('span', {}, h('h1', { id: 'sk-end-title' }, t('sk.end.title')), h('small', {}, date))),
        h('figure', { class: 'sk-sum-map' }, track.svg,
          h('figcaption', {}, h('b', { class: 'num' }, number(d.km, 1)), h('small', {}, 'km'))),
        h('dl', { class: 'sk-sum-stats' },
          stat(t('sk.end.time'), mins >= 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} h` : `${mins} min`),
          stat(ctx.who(kidsN).replace(/^./, (c) => c.toUpperCase()), String(kidsN)),
          stat(t('sk.end.counts'), `${d.counts.length}×`),
          stat(t('sk.end.beeps'), `${evs.filter((e) => e.type === 'beep').length}×`)),
        evs.length ? h('section', { class: 'sk-sum-events' },
          h('h2', {}, t('sk.events.title')),
          h('ol', { class: 'sk-events is-dark' }, evs.map((e) => h('li', { class: `is-${e.type}` },
            h('time', { class: 'num' }, clock(new Date(e.at))), h('span', { class: 'sk-ev-text' }, e.text))))) : null,
        h('div', { class: 'sk-sum-btns' },
          h('button', { class: 'sk-primary', type: 'button', onclick: onLogout }, icon('logout'), t('logout.ok')),
          onReset ? h('button', { class: 'sk-link is-light', type: 'button', onclick: onReset }, t('sk.end.reset')) : null)));
    el.scrollTop = 0;
    if (animate && !reducedMotion()) track.play();
    else track.show();
  }

  const stat = (label, value) => h('div', {}, h('dt', {}, label), h('dd', { class: 'num' }, value));

  /** Strecke als Linie (ohne Hintergrundkarte – nur die Spur, wie im Tagesfilm der Gäste) */
  function trackSVG(pts) {
    const W = 340;
    const H = 220;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('sk.end.trackAria'));
    if (pts.length < 2) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="sk-sum-none">${t('sk.end.noTrack')}</text>`;
      return { svg, play() {}, show() {} };
    }
    const lats = pts.map((p) => p[0]);
    const lngs = pts.map((p) => p[1]);
    const k = Math.cos((lats[0] * Math.PI) / 180);
    const [minX, maxX] = [Math.min(...lngs) * k, Math.max(...lngs) * k];
    const [minY, maxY] = [Math.min(...lats), Math.max(...lats)];
    const s = Math.min((W - 40) / (maxX - minX || 1e-6), (H - 40) / (maxY - minY || 1e-6));
    const ox = (W - (maxX - minX) * s) / 2;
    const oy = (H - (maxY - minY) * s) / 2;
    const xy = pts.map(([la, ln]) => [ox + (ln * k - minX) * s, H - (oy + (la - minY) * s)]);
    const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    svg.innerHTML = `<path class="sk-sum-casing" d="${d}"/><path class="sk-sum-line" d="${d}"/>
      <circle class="sk-sum-start" cx="${xy[0][0]}" cy="${xy[0][1]}" r="5"/>
      <circle class="sk-sum-dot" r="7" cx="${xy.at(-1)[0]}" cy="${xy.at(-1)[1]}"/>`;
    const [casing, line, , dot] = svg.children;
    return {
      svg,
      show() {},
      play() {
        requestAnimationFrame(() => {
          const len = line.getTotalLength();
          [casing, line].forEach((p) => { p.style.strokeDasharray = `${len}`; p.style.strokeDashoffset = `${len}`; });
          const t0 = performance.now();
          const DUR = 2400;
          const tick = (now) => {
            const f = Math.min(1, (now - t0) / DUR);
            const e = 1 - (1 - f) ** 3;
            const at = line.getPointAtLength(e * len);
            [casing, line].forEach((p) => { p.style.strokeDashoffset = `${len * (1 - e)}`; });
            dot.setAttribute('cx', at.x);
            dot.setAttribute('cy', at.y);
            if (f < 1) frame = requestAnimationFrame(tick);
          };
          frame = requestAnimationFrame(tick);
        });
      },
    };
  }

  function destroy() {
    cancelAnimationFrame(frame);
    el.remove();
  }

  return { destroy };
}
