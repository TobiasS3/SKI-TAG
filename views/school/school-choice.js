// Nach dem Login (Skilehrer): Der Server erkennt am Chip, ob der Lehrer zu einer Skischule gehört.
// Skischulen tragen ihre Chips in die Datenbank ein – wer nicht drin ist, ist automatisch privat. Gefragt wird nie.
// Nur im Testmodus: kurz wählen, welchen Chip man ausprobiert (Skischul-Chip oder privater Chip).
// Das Aussehen kommt aus views/guest/mode.css (mode-choice, mode-card …).

import { h } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';
import { config } from '../../js/config.js';
import { api } from '../../js/services/api.js';
import { updateSession } from '../../js/core/session.js';

// Nur im Test: ein Chip, der bei der Skischule eingetragen ist, und einer, der es nicht ist
const TEST_CHIPS = { school: 'CHIP-0204', private: 'CHIP-0301' };

/** Skischule am Chip erkennen und in der Sitzung merken → Sitzung */
export async function identifyTeacher(host, session) {
  let chip = session.chip;
  if (config.fakeData) chip = TEST_CHIPS[await askTestChip(host)];
  let found = null;
  try {
    found = await api.identifyTeacherChip(chip);
  } catch { /* ohne Verbindung: wie privat – die Gruppe funktioniert trotzdem */ }
  return updateSession(found
    ? { chip, school: found.school, group: found.group, private: false }
    : { chip, school: null, group: null, private: true });
}

/** Testmodus: Welchen Chip probieren Sie aus? → 'school' | 'private' */
function askTestChip(host) {
  return new Promise((resolve) => {
    const card = (id, ic) => h('button', {
      class: `mode-card is-open sk-test-${id}`, type: 'button',
      onclick: () => {
        el.remove();
        resolve(id);
      },
    },
    h('span', { class: 'mode-icon' }, icon(ic)),
    h('span', { class: 'mode-text' }, h('strong', { class: 'mode-name' }, t(`sk.test.${id}`))),
    icon('chevron', 'mode-go'));
    const el = h('section', { class: 'mode-choice sk-choice is-open is-ridden', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sk-test-title', tabindex: '-1' },
      h('header', { class: 'mode-head' },
        h('span', { class: 'sk-test-tag' }, t('sk.test.tag')),
        h('h1', { class: 'mode-title', id: 'sk-test-title' }, t('sk.test.title')),
        h('p', { class: 'mode-hint' }, t('sk.test.hint'))),
      h('div', { class: 'mode-list' }, card('school', 'cap'), card('private', 'users')));
    host.append(el);
    el.focus({ preventScroll: true });
  });
}
