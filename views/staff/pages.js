// Seiten der Bergbahn-Ansicht: Tab-Leiste (nachtblau, aktiver Tab orange – wie beim Gast) + je Tab eine ganze Seite.
// Kein Ausziehbereich über der Karte: Die Bergbahner kennen das Gebiet, die Karte kommt nur auf Knopfdruck.
// Am Handy steht die Tab-Leiste unten (Daumen, Handschuhe), am großen Bildschirm oben über dem Inhalt.
//
//   const pages = createPages({ tabs: [{ id: 'lage', label: 'ops.tab.alarms', icon: 'siren' }, …], onChange });
//   pages.body('lage').append(…);  pages.open('team');  pages.badge('lage', true);

import { h, slideIn } from '../../js/utils/dom.js';
import { icon } from '../../js/components/icons.js';

export function createPages({ tabs, onChange = () => {} }) {
  const bodies = {};
  const buttons = {};
  let current = null;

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
    }));

  function open(id) {
    if (current === id) {
      content.scrollTo({ top: 0, behavior: 'smooth' }); // nochmal antippen = nach oben
      return;
    }
    const from = tabs.findIndex((x) => x.id === current);
    const to = tabs.findIndex((x) => x.id === id);
    current = id;
    if (from >= 0) slideIn(bodies[id], to > from ? 1 : -1);
    tabs.forEach((tab, i) => {
      const active = tab.id === id;
      buttons[tab.id].setAttribute('aria-selected', String(active));
      bodies[tab.id].hidden = !active;
      if (active) nav.style.setProperty('--tab-index', i);
    });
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
