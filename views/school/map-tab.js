// Tab „Karte“: Die Karte füllt die ganze Seite – nur hier, nicht dauerhaft im Hintergrund.
// Unten eine Reihe mit allen Kindern (antippen fliegt hin), oben rechts Lupe + „Alle zeigen“.
// Treffpunkt und Kollegen ein/aus stehen im Tab „Kurs“.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

export function mountMapTab(el, ctx) {
  const strip = h('div', { class: 'sk-strip', role: 'list', 'aria-label': t('sk.tab.group') });
  el.append(strip);

  function chip(kid) {
    return h('button', {
      class: `sk-strip-kid is-${ctx.state(kid.chip)}`, type: 'button', role: 'listitem', 'data-chip': kid.chip,
      onclick: () => ctx.showKid(kid.chip),
    }, h('span', { class: 'sk-kid-dot', style: { '--c': kid.color } }, kid.name[0]), h('span', { class: 'sk-strip-name' }, kid.name));
  }

  function renderStrip() {
    replace(strip,
      h('button', { class: 'sk-strip-kid is-all', type: 'button', onclick: () => ctx.fitGroup() },
        h('span', { class: 'sk-kid-dot' }, icon('headcount')), h('span', { class: 'sk-strip-name' }, t('sk.map.all'))),
      ...ctx.kids().map(chip));
  }

  function paintStrip() {
    strip.querySelectorAll('[data-chip]').forEach((b) => {
      b.className = `sk-strip-kid is-${ctx.state(b.dataset.chip)}`;
    });
  }

  let lastKids = '';
  return {
    update(full) {
      const key = ctx.kids().map((k) => k.chip).join();
      if (full || key !== lastKids) {
        lastKids = key;
        renderStrip();
      } else {
        paintStrip();
      }
    },
    destroy() {},
  };
}
