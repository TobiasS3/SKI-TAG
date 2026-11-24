// Seiten der Bergbahn-Ansicht: Tab-Leiste (nachtblau, aktiver Tab orange – wie beim Gast) + je Tab eine ganze Seite.
// Kein Ausziehbereich über der Karte: Die Bergbahner kennen das Gebiet, die Karte kommt nur auf Knopfdruck.
// Am Handy steht die Tab-Leiste unten (Daumen, Handschuhe), am großen Bildschirm oben über dem Inhalt.
//
// Unterseiten (extras) haben keinen Tab – sie kommen aus dem Menü und haben oben einen Zurück-Knopf.
//
//   const pages = createPages({ tabs: [{ id: 'alarms', label: 'ops.tab.alarms', icon: 'siren' }, …],
//                               extras: [{ id: 'team', label: 'ops.tab.team' }], onChange });
//   pages.body('alarms').append(…);  pages.open('team');  pages.badge('alarms', true);

import { h, slideIn } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';

export function createPages({ tabs, extras = [], onChange = () => {} }) {
  const bodies = {};
  const buttons = {};
  let current = null;
  let lastTab = tabs[0].id; // dorthin führt „Zurück“ aus einer Unterseite

  const nav = h('nav', { class: 'st-nav sheet-tabs', role: 'tablist', style: { '--tabs': tabs.length } },
    tabs.map((tab) => {
      buttons[tab.id] = h('button', {
        class: 'sheet-tab',
        role: 'tab',
        id: `tab-${tab.id}`,
        'aria-controls': `pane-${tab.id}`,
        onclick: () => open(tab.id),
      }, icon(tab.icon), h('span', { 'data-i18n': tab.label }), tab.badge ? h('i', { class: 'sheet-badge', hidden: true }) : null);
      return buttons[tab.id];
    }),
    h('span', { class: 'sheet-tab-ink', 'aria-hidden': 'true' }));

  const content = h('div', { class: 'st-content' },
    tabs.map((tab) => {
      bodies[tab.id] = h('section', {
        class: `st-pane st-pane-${tab.id}`, role: 'tabpanel', id: `pane-${tab.id}`, 'aria-labelledby': `tab-${tab.id}`, hidden: true,
      });
      return bodies[tab.id];
    }),
    extras.map((x) => {
      const inner = h('div', { class: 'st-sub-body' });
      const pane = h('section', { class: `st-pane st-sub st-pane-${x.id}`, id: `pane-${x.id}`, hidden: true },
        h('header', { class: 'st-sub-head' },
          h('button', { class: 'st-sub-back', onclick: () => open(lastTab) }, icon('back'), h('span', {}, t('route.back'))),
          h('h2', { 'data-i18n': x.label })),
        inner);
      bodies[x.id] = inner;
      bodies[`${x.id}:pane`] = pane;
      return pane;
    }));

  const paneOf = (id) => bodies[`${id}:pane`] || bodies[id];
  const isTab = (id) => tabs.some((x) => x.id === id);

  function open(id) {
    if (current === id) {
      content.scrollTo({ top: 0, behavior: 'smooth' }); // nochmal antippen = nach oben
      return;
    }
    const from = tabs.findIndex((x) => x.id === current);
    const to = tabs.findIndex((x) => x.id === id);
    const prev = current;
    current = id;
    if (isTab(id)) lastTab = id;
    if (prev) slideIn(paneOf(id), isTab(id) && from >= 0 ? (to > from ? 1 : -1) : isTab(id) ? -1 : 1);
    [...tabs, ...extras].forEach((x) => {
      const active = x.id === id;
      paneOf(x.id).hidden = !active;
      if (buttons[x.id]) buttons[x.id].setAttribute('aria-selected', String(active));
    });
    const i = tabs.findIndex((x) => x.id === id);
    nav.classList.toggle('is-sub', i < 0);
    if (i >= 0) nav.style.setProperty('--tab-index', i);
    content.scrollTop = 0;
    onChange(id);
  }

  return {
    nav,
    content,
    open,
    current: () => current,
    body: (id) => bodies[id],
    badge(id, on) {
      const b = buttons[id]?.querySelector('.sheet-badge');
      if (b) b.hidden = !on;
    },
  };
}
