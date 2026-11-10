// Der Balken oben – immer da, egal welcher Tab offen ist: die drei wichtigsten Infos.
//   Notrufe        offene Einsätze (rot, wenn einer ohne Helfer ist)  → Tab „Einsätze“
//   Kollegen frei  wer einen Notruf übernehmen könnte                → Start, Liste der Kollegen
//   Böen           stärkste Böe an einem Lift                        → Tab „Wetter“
// Jedes Feld hat einen Pfeil: man sieht, dass man draufdrücken kann.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith, isOpen } from './alarm-detail.js';
import { GUST_WARN } from './weather-card.js';

export function mountSituation(readouts, ctx, { openTab, showTeam }) {
  function build() {
    replace(readouts, alarmReadout(), teamReadout(), windReadout());
  }

  function alarmReadout() {
    const open = ctx.alarms.filter(isOpen);
    const waiting = open.filter((a) => a.status === 'new').length;
    const sub = waiting ? t('ops.ro.waiting', { n: waiting }) : open.length ? t('ops.ro.handled') : t('ops.ro.calm');
    return readout(open.length, t('ops.ro.alarms'), sub, waiting ? 'is-sos' : open.length ? 'is-on' : 'is-ok', () => openTab('alarms'));
  }

  function teamReadout() {
    const others = ctx.staff.filter((s) => s.id !== ctx.me.id);
    const busy = (s) => ctx.alarms.some((a) => helpsWith(a, s.id));
    const nBusy = others.filter(busy).length;
    const nBreak = others.filter((s) => !busy(s) && ctx.staffState[s.id] === 'break').length;
    const nFree = others.length - nBusy - nBreak;
    const sub = [nBusy ? t('ops.ro.busy', { n: nBusy }) : '', nBreak ? t('ops.ro.pause', { n: nBreak }) : ''].filter(Boolean).join(' · ') || t('ops.ro.ready');
    return readout(nFree, t('ops.ro.free'), sub, nFree ? 'is-ok' : 'is-warn is-alert', showTeam);
  }

  /** Stärkste Böe an einem Lift (geschätzt aus dem Bergwetter, siehe lift-wind.js) */
  function windReadout() {
    const winds = [...(ctx.liftWind?.values() || [])];
    if (!winds.length) {
      return readout(ctx.wind ? ctx.wind.gusts : '–', t('ops.ro.gusts'), '', 'is-ok', () => openTab('weather'));
    }
    const max = winds.reduce((a, b) => (b.gusts > a.gusts ? b : a));
    const over = winds.filter((w) => w.gusts >= GUST_WARN).length;
    const sub = over ? t('ops.ro.windLifts', { n: over }) : t('ops.ro.windOk');
    return readout(max.gusts, t('ops.ro.gustsMax'), sub, over ? 'is-warn is-alert' : 'is-ok', () => openTab('weather'));
  }

  build();
  return {
    update: () => build(),
    destroy() {},
  };
}

function readout(value, label, sub, cls, onclick) {
  return h('button', { class: `tl-ro ${cls}`, onclick },
    h('span', { class: 'tl-ro-top' }, h('i', { class: 'tl-led', 'aria-hidden': 'true' }), h('span', {}, label), icon('chevron')),
    h('strong', { class: 'num' }, String(value)),
    h('small', {}, sub));
}
