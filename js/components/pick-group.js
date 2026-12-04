// Gruppenwechsel: In welche Gruppe soll das Kind? (Lehrer und Skischul-Büro)
//   const to = await pickGroup({ school, current: 'BLAU', kid })  → Gruppen-ID oder null

import { t } from '../core/i18n.js';
import { chooseModal } from './choice.js';

export function pickGroup({ school, current, kid }) {
  return chooseModal({
    title: t('school.move.title', { name: kid.name }),
    text: t('school.move.text'),
    cancel: t('cancel'),
    options: Object.entries(school.groups).map(([id, g]) => ({
      value: id,
      label: g.name,
      sub: `${g.teacher} · ${g.level} · ${t('school.kidsN', { n: (g.kids || []).length })}`,
      color: g.color,
      icon: 'cap',
      disabled: id === current,
      tag: t('school.move.now'),
    })),
  });
}
