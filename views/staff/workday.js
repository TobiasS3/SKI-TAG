// Tab „Arbeitstag“ – die Startseite der Bergbahn (12.11., Nutzer: „Arbeitstag eigentlich als Start, Start komplett weg“):
//   Dienst-Schalter   drei große Symbole: Im Dienst · Pause · Abgemeldet. Am Anfang ist man abgemeldet –
//                     wer sich einmeldet, bekommt Notrufe. Im Einsatz gesperrt (erst den Einsatz abschließen).
//   Arbeitsplatz      Aufgabe + Station, Wechseln
//   Meine Schicht     seit · Pausen · Einsätze in einer Zeile
//   Schnell           Vermisste Person · Meldung an alle
//   Schlusskontrolle  ab 30 min vor Betriebsschluss (sweep.js)
//   Kollegen          wer im Dienst ist (frei / Einsatz / Pause) – antippen = anrufen
//   Was passiert      Meldungen am Berg (ticker.js)
//   Arbeitstag abschließen → Erklärung → Tagesprotokoll (day-end.js)

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState } from '../../js/services/lift-status.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { shiftOf, duration } from './report.js';
import { mountTicker } from './ticker.js';
import { roleId } from './shift-start.js';
import { renderSweep } from './sweep.js';
import { teamList } from './team.js';

const DUTY = [
  { id: 'free', icon: 'shield' },
  { id: 'break', icon: 'pause' },
  { id: 'off', icon: 'logout' },
];

export function mountWorkday(el, ctx, { changeStation, setDuty, myState, endDay }) {
  const top = h('div', { class: 'wd-top' });
  const middle = h('div', { class: 'wd-middle' });
  const feedEl = h('section', { class: 'tk wd-feed' });
  const endBtn = h('button', { class: 'wd-end', onclick: endDay },
    h('span', { class: 'wd-end-icon' }, icon('flag')),
    h('span', { class: 'wd-end-text' }, h('strong', {}, t('wd.end')), h('small', {}, t('wd.end.sub'))),
    icon('chevron'));
  replace(el, top, middle, h('h3', { class: 'ops-h' }, t('wd.feed')), feedEl, endBtn);
  const ticker = mountTicker(feedEl, ctx);
  const vals = {};
  let liftStatus = null;
  api.getLiftStatus().then((s) => { liftStatus = s; build(); }).catch(() => {});

  function build() {
    const info = ctx.shiftInfo?.[ctx.me.id];
    const station = info?.station || ctx.me.station;
    const st = myState();
    replace(top,
      duty(st),
      h('button', { class: 'wd-station', onclick: changeStation },
        icon('locate'),
        h('span', {}, h('small', {}, t(`ops.role.${info?.role || roleId(ctx.me.role)}`)), h('strong', {}, station)),
        h('span', { class: 'wd-station-change' }, t('wd.change'))),
      shiftStrip(),
      h('div', { class: 'wd-quick' },
        h('button', { class: 'wd-quick-btn is-search', onclick: () => ctx.openTab('chips') },
          h('span', { class: 'wd-quick-icon' }, icon('search')), h('span', {}, t('ops.chips.title'))),
        h('button', { class: 'wd-quick-btn is-msg', onclick: () => { ticker.compose(); feedEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
          h('span', { class: 'wd-quick-icon' }, icon('message')), h('span', {}, t('wd.message')))));
    replace(middle,
      renderSweep(ctx, { closeAt: closingTime() }),
      teamList(ctx));
    tick();
  }

  /** Drei große Symbole statt Text: der gewählte Zustand ist gefüllt */
  function duty(st) {
    const busy = st === 'busy';
    return h('section', { class: `wd-duty is-${st}` },
      h('div', { class: 'wd-duty-row', role: 'group', 'aria-label': t('wd.duty') },
        DUTY.map((d) => h('button', {
          class: `wd-duty-btn is-${d.id}`,
          'aria-pressed': String(st === d.id),
          disabled: busy,
          onclick: () => st !== d.id && setDuty(d.id),
        },
        h('span', { class: 'wd-duty-icon' }, icon(d.icon)),
        h('span', {}, t(`wd.duty.${d.id}`))))),
      h('p', { class: 'wd-duty-hint' }, t(`wd.duty.${st}.hint`)));
  }

  function shiftStrip() {
    const cell = (k) => {
      vals[k] = h('b', { class: 'num' });
      return h('div', {}, vals[k], h('small', {}, t(`wd.strip.${k}`)));
    };
    return h('div', { class: 'wd-strip' }, cell('since'), cell('duty'), cell('breaks'), cell('mine'));
  }

  /** Zeiten nachziehen, ohne neu zu bauen */
  function tick() {
    const s = shiftOf(ctx);
    if (!vals.since) return;
    vals.since.textContent = s.start ? clock(new Date(s.start)) : '–';
    vals.duty.textContent = s.start ? duration(s.onMs) : '–';
    vals.breaks.textContent = s.pauses.length ? duration(s.breakMs) : '–';
    vals.mine.textContent = String(s.mine.length);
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
      if (rebuild) build(); else tick();
    },
    refresh() {
      ticker.refresh();
      build();
    },
  };
}
