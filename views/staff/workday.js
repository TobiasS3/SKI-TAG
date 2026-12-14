// Tab „Arbeitstag“ – die Startseite der Bergbahn. Dienst-Status und Arbeitsplatz stehen nur oben im Kopf (hero.js),
// hier nichts doppelt (24.11., Nutzer: „vieles doppelt, so einfach wie möglich“):
//   Schnell           Vermisste Person · Meldung an alle
//   Schlusskontrolle  ab 30 min vor Betriebsschluss (sweep.js)
//   Kollegen          wer im Dienst ist (frei / Einsatz / Pause) – antippen = anrufen
//   Was passiert      Meldungen am Berg (ticker.js)
//   Arbeitstag abschließen → Erklärung → Tagesprotokoll (day-end.js)

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState } from '../../js/services/lift-status.js';
import { now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { mountTicker } from './ticker.js';
import { renderSweep } from './sweep.js';
import { teamList } from './team.js';

export function mountWorkday(el, ctx, { endDay }) {
  const top = h('div', { class: 'wd-top' });
  const middle = h('div', { class: 'wd-middle' });
  const feedEl = h('section', { class: 'tk wd-feed' });
  const endBtn = h('button', { class: 'wd-end', onclick: endDay },
    h('span', { class: 'wd-end-icon' }, icon('flag')),
    h('span', { class: 'wd-end-text' }, h('strong', {}, t('wd.end')), h('small', {}, t('wd.end.sub'))),
    icon('chevron'));
  replace(el, top, middle, h('h3', { class: 'ops-h' }, t('wd.feed')), feedEl, endBtn);
  const ticker = mountTicker(feedEl, ctx);
  let liftStatus = null;
  api.getLiftStatus().then((s) => { liftStatus = s; build(); }).catch(() => {});

  function build() {
    replace(top,
      h('div', { class: 'wd-quick' },
        h('button', { class: 'wd-quick-btn is-search', onclick: () => ctx.openTab('chips') },
          h('span', { class: 'wd-quick-icon' }, icon('search')), h('span', {}, t('ops.chips.title'))),
        h('button', { class: 'wd-quick-btn is-msg', onclick: () => { ticker.compose(); feedEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
          h('span', { class: 'wd-quick-icon' }, icon('message')), h('span', {}, t('wd.message')))));
    replace(middle,
      renderSweep(ctx, { closeAt: closingTime() }),
      teamList(ctx));
  }

  /** Betriebsschluss heute: spätestes Ende aller Lifte (für die Schlusskontrolle) */
  function closingTime() {
    if (!liftStatus) return null;
    const day = clockNow();
    const ends = liftList(ctx.skimap).map((x) => liftState(liftStatus, x.lift.name, day).close).filter(Boolean).map((s) => {
      const [hh, mm] = s.split(':').map(Number);
      const d = new Date(day);
      d.setHours(hh, mm, 0, 0);
      return d.getTime();
    });
    return ends.length ? Math.max(...ends) : null;
  }

  build();
  return {
    update(rebuild) {
      ticker.update();
      if (rebuild) build();
    },
    refresh() {
      ticker.refresh();
      build();
    },
  };
}
