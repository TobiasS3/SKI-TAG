// Tab „Gruppe“: Durchzählen (ein Tipp), die Liste aller Kinder, darunter Dazunehmen · Teilen · Alle anpiepsen.
// Jede Zeile: Anpiepsen + Zeigen als Symbol direkt dran; antippen klappt Chip, Notnummer, Übergabe, Pistenrettung auf.
// Wer zu weit weg ist, steht oben und ist rot. Geteilt: Teil A (bei mir) und Teil B (eigene Mitte).

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { distance } from '../../js/utils/format.js';
import { clock } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';

const ORDER = { away: 0, far: 1, none: 2, here: 3 };

export function mountGroupTab(el, ctx) {
  const { store } = ctx;
  let open = null;          // aufgeklappte Zeile (chip)
  let picking = null;       // Gruppe teilen: Set der Chips für Teil B, sonst null
  let counting = false;
  let result = null;        // letztes Durchzählen fürs Ergebnis-Feld
  const rows = new Map();   // chip → { el, line, dot }

  const title = h('h2', { class: 'sk-h' });
  const sub = h('p', { class: 'sk-sub' });
  const countNum = h('b', { class: 'num sk-count-num' });
  const countBtn = h('button', { class: 'sk-count-btn', type: 'button', onclick: () => count() },
    h('span', { class: 'sk-count-icon' }, icon('headcount')),
    h('span', { class: 'sk-count-text' }, h('strong', {}, t('sk.count.btn')), h('small', { class: 'sk-count-last' })),
    countNum);
  const resultEl = h('div', { class: 'sk-result', hidden: true, role: 'status', 'aria-live': 'polite' });
  const splitBar = h('div', { class: 'sk-split-bar', hidden: true });
  const listEl = h('div', { class: 'sk-list' });
  const actions = h('div', { class: 'sk-actions' });
  const pickBar = h('div', { class: 'sk-pick-bar', hidden: true });
  el.append(h('header', { class: 'sk-pane-head' }, title, sub), countBtn, resultEl, splitBar, listEl, actions, pickBar);

  // --- Durchzählen -----------------------------------------------------------------------
  /** Ein Tipp: alle Chips in der Nähe zählen. Die Zeilen haken sich nacheinander ab, die Zahl läuft mit. */
  async function count() {
    const list = ctx.kids();
    if (counting || !list.length) return;
    counting = true;
    navigator.vibrate?.(15);
    const states = new Map(list.map((k) => [k.chip, ctx.state(k.chip)]));
    const order = [...listEl.querySelectorAll('.sk-kid')];
    countBtn.classList.add('is-counting');
    resultEl.hidden = true;
    let n = 0;
    countNum.textContent = '0';
    const step = reducedMotion() ? 0 : Math.min(110, 900 / order.length);
    for (const row of order) {
      const here = states.get(row.dataset.chip) === 'here';
      row.classList.remove('is-counted', 'is-uncounted');
      void row.offsetWidth;
      row.classList.add(here ? 'is-counted' : 'is-uncounted');
      if (here) n += 1;
      countNum.textContent = String(n);
      if (step) await new Promise((r) => setTimeout(r, step));
    }
    const missing = list.filter((k) => states.get(k.chip) !== 'here');
    result = { at: Date.now(), here: n, total: list.length, missing: missing.map((k) => k.chip) };
    store.set({ counts: [...store.get().counts, { at: result.at, here: n, total: list.length, missing: missing.map((k) => k.name) }] });
    ctx.log('count', missing.length
      ? t('sk.ev.countMissing', { n, total: list.length, names: missing.map((k) => k.name).join(', ') })
      : t('sk.ev.countAll', { n }));
    navigator.vibrate?.(missing.length ? [80, 60, 80] : 30);
    countBtn.classList.remove('is-counting');
    counting = false;
    renderResult(true);
    renderLast();
    setTimeout(() => order.forEach((row) => row.classList.remove('is-counted', 'is-uncounted')), 1600);
  }

  function renderResult(fresh = false) {
    if (!result || Date.now() - result.at > 5 * 60000) {
      resultEl.hidden = true;
      return;
    }
    const missing = result.missing.map((c) => ctx.kids().find((k) => k.chip === c)).filter(Boolean);
    const ok = !missing.length;
    resultEl.className = `sk-result ${ok ? 'is-ok' : 'is-missing'}`;
    replace(resultEl, 
      h('span', { class: 'sk-result-icon' }, icon(ok ? 'check' : 'alert')),
      h('span', { class: 'sk-result-text' },
        h('strong', {}, ok
          ? t('sk.count.all', { n: result.total, who: ctx.who(result.total) })
          : t('sk.count.some', { n: result.here, total: result.total })),
        h('small', {}, ok ? t('sk.count.allSub', { time: clock(new Date(result.at)) }) : t('sk.count.missing', { names: missing.map((k) => k.name).join(', ') }))),
      ok ? null : h('span', { class: 'sk-result-actions' },
        h('button', { class: 'sk-mini is-main', type: 'button', onclick: () => ctx.signal(missing) }, icon('vibrate'), t('sk.beep')),
        missing.length === 1 ? h('button', { class: 'sk-mini', type: 'button', onclick: () => ctx.showKid(missing[0].chip) }, icon('locate'), t('sk.show')) : null));
    resultEl.hidden = false;
    if (fresh && !reducedMotion()) {
      resultEl.animate([{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }

  function renderLast() {
    const last = store.get().counts.at(-1);
    countBtn.querySelector('.sk-count-last').textContent = last
      ? t(last.missing.length ? 'sk.count.lastSome' : 'sk.count.lastAll', { time: clock(new Date(last.at)), n: last.here, total: last.total })
      : '';
    countNum.textContent = counting ? countNum.textContent : '';
  }

  // --- Liste ------------------------------------------------------------------------------
  function line(kid) {
    const st = ctx.state(kid.chip);
    const d = ctx.distTo(kid.chip);
    if (st === 'none') return t('sk.kid.noSignal');
    if (st === 'here') return t(ctx.part(kid.chip) === 'B' && ctx.isSplit() ? 'sk.kid.withB' : 'sk.kid.here', { dist: distance(d ?? 0) });
    return t('sk.kid.away', { dist: distance(d ?? 0), dir: ctx.dir(kid.chip), place: ctx.where(ctx.live.get(kid.chip)) });
  }

  function row(kid) {
    const lineEl = h('small', { class: 'sk-kid-line num' });
    const main = h('button', {
      class: 'sk-kid-main', type: 'button', 'aria-expanded': String(open === kid.chip),
      onclick: () => {
        if (picking) return togglePick(kid.chip);
        open = open === kid.chip ? null : kid.chip;
        build();
      },
    },
    h('span', { class: 'sk-kid-dot', style: { '--c': kid.color } }, kid.name[0], h('i', { class: 'sk-kid-check' }, icon('check'))),
    h('span', { class: 'sk-kid-text' }, h('strong', {}, kid.name), lineEl));
    const el = h('div', { class: 'sk-kid', 'data-chip': kid.chip },
      main,
      picking ? null : h('button', { class: 'sk-act', type: 'button', 'aria-label': `${kid.name}: ${t('sk.beep')}`, title: t('sk.beep'), onclick: () => ctx.signal([kid]) }, icon('vibrate')),
      picking ? null : h('button', { class: 'sk-act', type: 'button', 'aria-label': `${kid.name}: ${t('sk.show')}`, title: t('sk.show'), onclick: () => ctx.showKid(kid.chip) }, icon('locate')),
      open === kid.chip && !picking ? details(kid) : null);
    el.classList.toggle('is-open', open === kid.chip);
    el.classList.toggle('is-picked', !!picking?.has(kid.chip));
    rows.set(kid.chip, { el, lineEl });
    paint(kid);
    return el;
  }

  function paint(kid) {
    const r = rows.get(kid.chip);
    if (!r) return;
    const st = ctx.state(kid.chip);
    r.el.dataset.state = st;
    r.lineEl.textContent = line(kid);
  }

  function details(kid) {
    const p = ctx.live.get(kid.chip);
    const box = h('div', { class: 'sk-kid-more' },
      h('dl', { class: 'sk-facts' },
        h('div', {}, h('dt', {}, t('sk.kid.chip')), h('dd', { class: 'num' }, kid.chip)),
        h('div', {}, h('dt', {}, t('chip.battery')), h('dd', { class: 'num' }, p?.battery != null ? `${p.battery} %` : '–')),
        h('div', {}, h('dt', {}, t('sk.kid.where')), h('dd', {}, ctx.where(p)))),
      phoneRow(kid),
      h('div', { class: 'sk-more-btns' },
        ctx.isSplit() ? h('button', { class: 'sk-quiet', type: 'button', onclick: () => movePart(kid) },
          icon('users'), t(ctx.part(kid.chip) === 'B' ? 'sk.split.toA' : 'sk.split.toB')) : null,
        ctx.registered && ctx.colleagues.length ? h('button', { class: 'sk-quiet', type: 'button', onclick: (e) => pickColleague(e.currentTarget, [kid]) },
          icon('forward'), t('sk.handover.btn')) : null,
        h('button', { class: 'sk-quiet is-sos', type: 'button', onclick: () => ctx.openRescue(kid) }, icon('siren'), t('sk.rescue.for', { name: kid.name })),
        h('button', { class: 'sk-quiet is-remove', type: 'button', onclick: () => remove(kid) }, icon('close'), t('sk.kid.remove'))));
    return box;
  }

  /** Notnummer: optional – bei älteren Kindern auch das eigene Handy */
  function phoneRow(kid) {
    if (kid.phone) {
      return h('a', { class: 'sk-call', href: `tel:${kid.phone.replace(/\s/g, '')}` },
        icon('phone'), h('span', {}, h('small', {}, t('sk.kid.phone')), h('strong', { class: 'num' }, kid.phone)));
    }
    const input = h('input', { class: 'sk-input', type: 'tel', inputmode: 'tel', autocomplete: 'off', placeholder: t('sk.setup.phonePh'), 'aria-label': t('sk.kid.phone') });
    return h('form', {
      class: 'sk-phone-add',
      onsubmit: (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) return;
        ctx.setKids(ctx.kids().map((k) => (k.chip === kid.chip ? { ...k, phone: v } : k)));
        toast(t('sk.kid.phoneSaved'), { icon: 'check' });
      },
    }, input, h('button', { class: 'sk-mini', type: 'submit' }, t('sk.save')));
  }

  async function remove(kid) {
    const ok = await confirmModal({
      title: t('sk.kid.removeTitle', { name: kid.name }), text: t('sk.kid.removeText'),
      ok: t('sk.kid.remove'), cancel: t('cancel'),
    });
    if (!ok) return;
    open = null;
    ctx.setKids(ctx.kids().filter((k) => k.chip !== kid.chip));
    ctx.log('remove', t('sk.ev.remove', { name: kid.name }));
  }

  /** Kollegen zur Auswahl direkt unter dem Knopf */
  function pickColleague(anchor, list) {
    anchor.parentElement.querySelector('.sk-colleague-pick')?.remove();
    const box = h('div', { class: 'sk-colleague-pick' },
      h('p', {}, t('sk.handover.to')),
      ctx.colleagues.map((c) => {
        const pos = ctx.others[c.id];
        const d = pos && ctx.teacher ? distance(L.latLng(pos.lat, pos.lng).distanceTo([ctx.teacher.lat, ctx.teacher.lng])) : '–';
        return h('button', {
          class: 'sk-colleague', type: 'button',
          onclick: async () => {
            box.remove();
            if (await ctx.handOver(list, c)) {
              picking = null;
              build();
            }
          },
        }, h('span', { class: 'sk-teacher-badge' }, icon('cap')),
        h('span', { class: 'sk-kid-text' }, h('strong', {}, c.name), h('small', {}, `${c.group} · ${d}`)), icon('chevron'));
      }));
    anchor.after(box);
  }

  // --- Gruppe teilen -----------------------------------------------------------------------
  function startPick() {
    picking = new Set(ctx.kids().filter((k) => ctx.part(k.chip) === 'B').map((k) => k.chip));
    open = null;
    build();
  }
  function togglePick(chip) {
    if (picking.has(chip)) picking.delete(chip);
    else picking.add(chip);
    navigator.vibrate?.(8);
    rows.get(chip)?.el.classList.toggle('is-picked', picking.has(chip));
    renderPickBar();
  }
  function renderPickBar() {
    pickBar.hidden = !picking;
    if (!picking) return;
    const n = picking.size;
    const all = ctx.kids().length;
    replace(pickBar, 
      h('p', {}, h('strong', {}, t('sk.split.pickTitle')), h('small', {}, n ? t('sk.split.picked', { n, rest: all - n }) : t('sk.split.pickHint'))),
      h('div', { class: 'sk-pick-btns' },
        h('button', { class: 'sk-quiet', type: 'button', onclick: () => { picking = null; build(); } }, t('cancel')),
        h('button', { class: 'sk-primary', type: 'button', disabled: !n || n === all ? true : null, onclick: () => applySplit() }, icon('users'), t('sk.split.apply'))));
  }
  function applySplit() {
    const part = {};
    picking.forEach((c) => { part[c] = 'B'; });
    const names = ctx.kids().filter((k) => picking.has(k.chip)).map((k) => k.name);
    store.set({ part });
    picking = null;
    ctx.log('split', t('sk.ev.split', { names: names.join(', ') }));
    toast(t('sk.split.done', { n: names.length }), { icon: 'users' });
    ctx.refresh();
  }
  function merge() {
    store.set({ part: {} });
    ctx.log('merge', t('sk.ev.merge'));
    toast(t('sk.split.merged'), { icon: 'users' });
    ctx.refresh();
  }
  function movePart(kid) {
    const part = { ...store.get().part };
    if (part[kid.chip] === 'B') delete part[kid.chip];
    else part[kid.chip] = 'B';
    store.set({ part });
    if (!Object.keys(part).length) ctx.log('merge', t('sk.ev.merge'));
    ctx.refresh();
  }

  // --- Aufbau ------------------------------------------------------------------------------
  function sorted(list) {
    return [...list].sort((a, b) => ORDER[ctx.state(a.chip)] - ORDER[ctx.state(b.chip)]);
  }

  function partHead(id, list) {
    const away = list.filter((k) => ctx.state(k.chip) === 'away').length;
    const lead = id === 'A' ? t('sk.split.withMe') : partBText(list);
    return h('div', { class: `sk-part-head is-${id.toLowerCase()}` },
      h('span', { class: 'sk-part-tag' }, t(`sk.split.part${id}`)),
      h('span', { class: 'sk-part-text' }, h('strong', {}, t('sk.split.count', { n: list.length, who: ctx.who(list.length) })), h('small', { class: 'sk-part-lead' }, away ? t('sk.split.away', { n: away }) : lead)),
      id === 'B' ? h('span', { class: 'sk-part-btns' },
        h('button', { class: 'sk-mini', type: 'button', onclick: () => ctx.signal(list) }, icon('vibrate'), t('sk.beep')),
        ctx.registered && ctx.colleagues.length ? h('button', { class: 'sk-mini', type: 'button', onclick: (e) => pickColleague(e.currentTarget.parentElement, list) }, icon('forward'), t('sk.split.give')) : null) : null);
  }

  function partBText(list) {
    const c = ctx.anchor(list[0]?.chip);
    if (!c || !ctx.teacher) return '';
    return t('sk.split.bWhere', { dist: distance(L.latLng(c).distanceTo([ctx.teacher.lat, ctx.teacher.lng])) });
  }

  function build() {
    const list = ctx.kids();
    const kind = ctx.kind();
    rows.clear();
    title.textContent = ctx.store.get().groupName || t(`sk.group.title.${kind}`);
    sub.hidden = true;
    el.classList.toggle('is-picking', !!picking);
    countBtn.hidden = !list.length || !!picking;
    countBtn.disabled = counting;

    if (!list.length) {
      replace(listEl, h('div', { class: 'sk-empty' },
        h('span', { class: 'sk-empty-art', 'aria-hidden': 'true' }, icon('users')),
        h('strong', {}, t('sk.group.empty', { who: ctx.who(2) })),
        h('p', {}, t('sk.group.emptyText')),
        h('button', { class: 'sk-primary', type: 'button', onclick: () => ctx.openSetup() }, icon('plus'), t('sk.group.add'))));
      replace(actions);
      splitBar.hidden = true;
      resultEl.hidden = true;
      renderPickBar();
      return;
    }

    const split = ctx.isSplit() && !picking;
    splitBar.hidden = !split;
    if (split) {
      replace(splitBar, icon('users'), h('span', {}, t('sk.split.active')),
        h('button', { class: 'sk-mini', type: 'button', onclick: merge }, t('sk.split.merge')));
    }
    if (split) {
      const a = sorted(list.filter((k) => ctx.part(k.chip) === 'A'));
      const b = sorted(list.filter((k) => ctx.part(k.chip) === 'B'));
      replace(listEl, partHead('A', a), ...a.map(row), partHead('B', b), ...b.map(row));
    } else {
      replace(listEl, ...sorted(list).map(row));
    }

    actions.hidden = !!picking;
    replace(actions,
      h('button', { class: 'sk-quiet', type: 'button', onclick: () => ctx.openSetup() }, icon('plus'), t('sk.group.addShort')),
      list.length > 1 ? h('button', { class: 'sk-quiet', type: 'button', onclick: startPick }, t(ctx.isSplit() ? 'sk.split.change' : 'sk.split.btn')) : null,
      h('button', { class: 'sk-quiet', type: 'button', onclick: () => ctx.signal(ctx.kids()) }, t('sk.beepAll')));
    renderPickBar();
    renderResult();
    renderLast();
  }

  let lastOrder = '';
  return {
    update(full) {
      // Reihenfolge geändert (jemand ist weg / wieder da) → neu aufbauen, sonst nur die Zeilen
      const orderKey = sorted(ctx.kids()).map((k) => `${k.chip}:${ctx.state(k.chip) === 'away'}`).join();
      if (full || (orderKey !== lastOrder && !counting)) {
        lastOrder = orderKey;
        build();
        return;
      }
      ctx.kids().forEach(paint);
      if (ctx.isSplit()) el.querySelectorAll('.sk-part-head.is-b .sk-part-lead').forEach((n) => {
        const b = ctx.kids().filter((k) => ctx.part(k.chip) === 'B');
        if (!b.some((k) => ctx.state(k.chip) === 'away')) n.textContent = partBText(b);
      });
    },
    expand(chip) {
      open = chip;
      picking = null;
      build();
      requestAnimationFrame(() => rows.get(chip)?.el.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }));
    },
    destroy() {},
  };
}
