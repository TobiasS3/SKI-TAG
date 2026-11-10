// Tab „Lage“ – die Startseite. Eine Frage: Was muss ich JETZT tun?
//   1. Mein Status     Bereit / Pause / Im Einsatz – ein großer Schalter, darunter die Arbeitszeit
//   2. Ihr Einsatz     falls ich gerade helfe: Ort, Stand, nächster Schritt
//   3. Schlusskontrolle  ab 30 min vor Betriebsschluss (sweep.js)
//   4. Einsätze        die anderen offenen Einsätze in je einer Zeile (→ Tab „Einsätze“)
//   5. Heute am Berg   Betriebszeit, Lawinen, Böen, Lifte, Pisten – je eine Zeile (→ Tab „Berg“)
//   6. Neueste Meldung die letzten Meldungen der Kollegen (→ Tab „Team“)
// Jede Angabe steht nur einmal; Details gibt es auf dem jeweiligen Tab.
//
// ZUM AUSSUCHEN (10.11., Nutzer: „zu viele Infos, hässliche Boxen“) – drei Varianten, oben umschaltbar (nur im Test):
//   A „Ruhig“  nur Status + Notruf; laufende Einsätze als eine Zeile
//   B „Liste“  Status als Zeile, darunter flach die offenen Notrufe – ohne Kästen
//   C „Tafel“  dunkle Anzeigetafel wie an der Talstation: wenige große Zeilen (Notrufe, Lifte, Böen, Lawinen)

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { liftList, liftState, pisteList, pisteState } from '../../js/services/lift-status.js';
import { clock, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { helpsWith, isOpen, statusLine, sinceText } from './alarm-detail.js';
import { GUST_WARN } from './weather-card.js';
import { shiftOf } from './report.js';
import { renderSweep } from './sweep.js';
import { load, save } from '../../js/core/storage.js';
import { config } from '../../js/config.js';

const VARIANTS = ['a', 'b', 'c'];

const REFRESH_MS = 30000;

export function mountLage(el, ctx, { setDuty, openTab }) {
  const lifts = liftList(ctx.skimap);
  const pistes = pisteList(ctx.skimap);
  let liftStatus = null;
  let pisteStatus = null;
  let live = [];

  async function loadStatus() {
    [liftStatus, pisteStatus] = await Promise.all([
      api.getLiftStatus().catch(() => null),
      api.getPisteStatus().catch(() => null),
    ]);
    build();
    run();
  }
  const timer = setInterval(loadStatus, REFRESH_MS);

  let variant = VARIANTS.includes(load('opsLageVariant', 'a')) ? load('opsLageVariant', 'a') : 'a';

  function build() {
    live = [];
    const hours = operatingHours();
    el.dataset.variant = variant;
    const sweep = renderSweep(ctx, { closeAt: hours?.close });
    const body = {
      a: () => [quietStatus(), mission(), sweep, othersLine()],
      b: () => [statusRow(), mission(), sweep, alarms()],
      c: () => [boardStatus(), mission(), sweep, board()],
    }[variant]();
    replace(el, config.fakeData ? switcher() : null, ...body);
  }

  /** Nur im Test: Varianten A · B · C umschalten */
  function switcher() {
    return h('div', { class: 'lg-switch', role: 'group', 'aria-label': 'Variante' },
      h('span', {}, 'Variante'),
      VARIANTS.map((v) => h('button', {
        'aria-pressed': String(v === variant),
        onclick: () => {
          variant = v;
          save('opsLageVariant', v);
          build();
          run();
        },
      }, `${v.toUpperCase()} · ${{ a: 'Ruhig', b: 'Liste', c: 'Tafel' }[v]}`)));
  }

  const myState = () => (ctx.alarms.some((a) => helpsWith(a, ctx.me.id)) ? 'busy' : ctx.staffState[ctx.me.id] === 'break' ? 'break' : 'free');

  function pauseBtn(cls) {
    const st = myState();
    if (st === 'busy') return null;
    return h('button', { class: `${cls}${st === 'break' ? ' is-go' : ''}`, onclick: () => setDuty(st === 'break' ? 'free' : 'break') },
      icon(st === 'break' ? 'shield' : 'pause'), t(st === 'break' ? 'ops.sit.toFree' : 'ops.sit.toBreak'));
  }

  // --- A „Ruhig“ ----------------------------------------------------------------------------------
  function quietStatus() {
    const st = myState();
    return h('section', { class: `va-status is-${st}` },
      h('span', { class: 'va-dot', 'aria-hidden': 'true' }),
      h('strong', {}, t(`lg.state.${st}`)),
      h('small', {}, t(`lg.state.${st}.sub`)),
      pauseBtn('va-pause'));
  }

  function othersLine() {
    const open = ctx.alarms.filter((a) => isOpen(a) && !helpsWith(a, ctx.me.id));
    if (!open.length) return h('p', { class: 'va-calm' }, t('lg.quiet'));
    const waiting = open.filter((a) => a.status === 'new').length;
    return h('button', { class: `va-line${waiting ? ' is-hot' : ''}`, onclick: () => openTab('alarms') },
      h('span', {}, waiting ? t('lg.waiting', { n: waiting }) : t('lg.running', { n: open.length })),
      icon('chevron'));
  }

  // --- B „Liste“ ------------------------------------------------------------------------------------
  function statusRow() {
    const st = myState();
    return h('section', { class: `vb-status is-${st}` },
      h('span', { class: 'va-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'vb-text' }, h('strong', {}, t(`lg.state.${st}`)), h('small', {}, t(`lg.state.${st}.sub`))),
      pauseBtn('vb-pause'));
  }

  // --- C „Tafel“ ------------------------------------------------------------------------------------
  function boardStatus() {
    const st = myState();
    return h('section', { class: `vc-status is-${st}` },
      h('span', { class: 'vc-led', 'aria-hidden': 'true' }),
      h('strong', {}, t(`lg.state.${st}`)),
      pauseBtn('vc-pause'));
  }

  function board() {
    const open = ctx.alarms.filter((a) => isOpen(a) && !helpsWith(a, ctx.me.id));
    const waiting = open.filter((a) => a.status === 'new').length;
    const rows = [
      ['alarms', null, t('ops.ro.alarms'), String(open.length), waiting ? t('ops.ro.waiting', { n: waiting }) : open.length ? t('ops.ro.handled') : t('ops.ro.calm'), waiting ? 'is-sos' : ''],
    ];
    if (liftStatus) {
      const states = lifts.map((x) => liftState(liftStatus, x.lift.name, clockNow()));
      const run = states.filter((x) => x.state === 'open' || x.state === 'closing').length;
      const hold = states.filter((x) => x.state === 'hold').length;
      rows.push(['berg', 'lifts', t('status.lifts'), `${run}/${states.length}`, hold ? t('ops.sit.liftsHold', { n: hold }) : t('ops.sit.liftsOk'), hold ? 'is-warn' : '']);
    }
    const winds = [...(ctx.liftWind?.values() || [])];
    if (winds.length) {
      const max = winds.reduce((a, b) => (b.gusts > a.gusts ? b : a));
      rows.push(['berg', 'weather', t('lg.gusts'), String(max.gusts), 'km/h', max.gusts >= GUST_WARN ? 'is-warn' : '']);
    }
    const av = ctx.weather?.avalanche;
    if (av?.level) {
      const lvl = Math.max(av.level, av.levelAbove || 0);
      rows.push(['berg', 'weather', t('lg.aval'), String(lvl), t(`aval.level.${lvl}`), lvl >= 3 ? 'is-warn' : '']);
    }
    return h('ul', { class: 'vc-board' }, rows.map(([tab, sub, label, value, small, cls]) => h('li', {},
      h('button', { class: `vc-row ${cls}`, onclick: () => openTab(tab, sub) },
        h('span', { class: 'vc-label' }, label),
        h('b', { class: 'vc-value num' }, value),
        h('small', {}, small)))));
  }

  // --- 1. Mein Status -----------------------------------------------------------------------------
  function statusCard() {
    const busy = ctx.alarms.some((a) => helpsWith(a, ctx.me.id));
    const st = busy ? 'busy' : ctx.staffState[ctx.me.id] === 'break' ? 'break' : 'free';
    const time = h('small', { class: 'lg-status-time num' });
    live.push(() => {
      const s = shiftOf(ctx);
      if (!s.start) return (time.textContent = '');
      const worked = clockNow().getTime() - s.start - s.breakMs;
      time.textContent = [
        t('lg.since', { t: clock(new Date(s.start)) }),
        t('lg.worked', { t: hm(worked) }),
        s.pauses.length ? t('lg.pauses', { t: hm(s.breakMs) }) : null,
      ].filter(Boolean).join(' · ');
    });
    const btn = busy ? null : h('button', {
      class: `lg-status-btn${st === 'break' ? ' is-go' : ''}`,
      onclick: () => setDuty(st === 'break' ? 'free' : 'break'),
    }, icon(st === 'break' ? 'shield' : 'pause'), t(st === 'break' ? 'ops.sit.toFree' : 'ops.sit.toBreak'));
    return h('section', { class: `lg-status is-${st}` },
      h('span', { class: 'lg-status-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'lg-status-text' },
        h('strong', {}, t(`lg.state.${st}`)),
        h('small', {}, t(`lg.state.${st}.sub`)),
        time),
      btn);
  }

  // --- 2. Ihr Einsatz -------------------------------------------------------------------------------
  function mission() {
    const a = ctx.alarms.find((x) => helpsWith(x, ctx.me.id));
    if (!a) return null;
    const line = h('small', {});
    live.push(() => (line.textContent = statusLine(a, ctx)));
    const next = a.staff !== ctx.me.id ? 'open' : a.status === 'accepted' ? 'onsite' : 'finish';
    const go = {
      open: () => ctx.selectAlarm(a.id),
      onsite: () => ctx.onsite(a),
      finish: () => ctx.finishAlarm(a.id),
    }[next];
    return h('section', { class: `lg-mission is-${a.type}` },
      h('button', { class: 'lg-mission-main', onclick: () => ctx.selectAlarm(a.id) },
        h('span', { class: 'lg-mission-icon' }, icon(a.type === 'search' ? 'search' : 'siren')),
        h('span', { class: 'lg-mission-text' },
          h('small', { class: 'lg-kicker' }, t('ops.sit.mine')),
          h('strong', {}, a.type === 'search' ? `${a.name} · ${ctx.placeOf(a)}` : ctx.placeOf(a)),
          line),
        icon('chevron')),
      h('button', { class: 'lg-mission-go', onclick: go }, icon(next === 'onsite' ? 'flag' : next === 'finish' ? 'check' : 'chevron'), t(`lg.next.${next}`)));
  }

  // --- 4. Andere offene Einsätze ----------------------------------------------------------------------
  function alarms() {
    const open = ctx.alarms.filter((a) => isOpen(a) && !helpsWith(a, ctx.me.id))
      .sort((a, b) => (b.status === 'new') - (a.status === 'new') || b.at - a.at); // ohne Helfer zuerst
    const head = h('h2', { class: 'ops-h ops-h-count' }, t('ops.sit.alarms'),
      open.length ? h('span', { class: `num${open.some((a) => a.status === 'new') ? ' is-hot' : ''}` }, String(open.length)) : null);
    if (!open.length) {
      return h('section', { class: 'lg-sec' }, head,
        h('p', { class: 'lg-calm' }, icon('shield'), h('span', {}, h('strong', {}, t('ops.calm.title')), h('small', {}, t('lg.calm')))));
    }
    return h('section', { class: 'lg-sec' }, head,
      h('ul', { class: 'lg-rows' }, open.map((a) => {
        const since = h('span', { class: 'num' });
        const line = h('small', {});
        live.push(() => {
          since.textContent = sinceText(a.at);
          line.textContent = statusLine(a, ctx);
        });
        return h('li', {}, h('button', { class: `lg-row is-${a.type} is-${a.status}`, onclick: () => ctx.selectAlarm(a.id) },
          h('b', { class: 'lg-tag' }, a.type === 'search' ? t('ops.search') : 'SOS'),
          h('span', { class: 'lg-row-text' }, h('strong', {}, ctx.placeOf(a)), line),
          h('span', { class: 'lg-row-end' }, since, icon('chevron'))));
      })));
  }

  // --- 5. Heute am Berg ----------------------------------------------------------------------------
  function today(hours) {
    const w = ctx.weather;
    const rows = [];
    // Betriebszeit
    if (hours) {
      const left = h('b', { class: 'num' });
      live.push(() => {
        const ms = hours.close - clockNow().getTime();
        left.textContent = ms > 0 ? t('ops.start.left', { t: hm(ms) }) : t('ops.start.closed');
      });
      rows.push(row('clock', t('lg.hours'), h('span', { class: 'num' }, `${clock(new Date(hours.open))}–${clock(new Date(hours.close))}`), left, 'lifts'));
    }
    // Lawinen
    const av = w?.avalanche;
    if (av?.level) {
      const lvl = Math.max(av.level, av.levelAbove || 0);
      rows.push(row('avalanche', t('lg.aval'),
        h('span', { class: 'lg-aval-row' }, h('span', { class: `lg-aval lvl-${lvl} num` }, String(lvl)), t(`aval.level.${lvl}`)), '', 'weather', lvl >= 3 ? 'is-warn' : ''));
    }
    // Böen (stärkste an einem Lift)
    const winds = [...(ctx.liftWind?.values() || [])];
    if (winds.length) {
      const max = winds.reduce((a, b) => (b.gusts > a.gusts ? b : a));
      const over = winds.filter((x) => x.gusts >= GUST_WARN).length;
      rows.push(row('wind', t('lg.gusts'), h('span', { class: 'num' }, `${max.gusts} km/h`),
        over ? t('ops.ro.windLifts', { n: over }) : t('ops.ro.windOk'), 'weather', over ? 'is-warn' : ''));
    }
    // Lifte
    if (liftStatus) {
      const states = lifts.map((x) => liftState(liftStatus, x.lift.name, clockNow()));
      const hold = states.filter((s) => s.state === 'hold').length;
      const closed = states.filter((s) => s.state === 'closed').length;
      const txt = [hold ? t('ops.sit.liftsHold', { n: hold }) : null, closed ? t('ops.sit.liftsClosed', { n: closed }) : null].filter(Boolean).join(' · ') || t('ops.sit.liftsOk');
      rows.push(row('gondola', t('status.lifts'), h('span', {}, txt), '', 'lifts', hold ? 'is-warn' : ''));
    }
    // Pisten
    if (pisteStatus) {
      const shut = pistes.filter((x) => !pisteState(pisteStatus, x.piste).open).length;
      rows.push(row('piste', t('status.pistes'), h('span', {}, shut ? t('lg.pistesShut', { n: shut }) : t('lg.pistesOpen')), '', 'pistes'));
    }
    if (!rows.length) return null;
    return h('section', { class: 'lg-sec' },
      h('h2', { class: 'ops-h' }, t('lg.today')),
      h('ul', { class: 'lg-today' }, rows));
  }

  function row(ic, label, value, sub, target, cls = '') {
    return h('li', {}, h('button', { class: `lg-day-row ${cls}`, onclick: () => openTab('berg', target) },
      h('span', { class: 'lg-day-icon' }, icon(ic)),
      h('span', { class: 'lg-day-label' }, label),
      h('span', { class: 'lg-day-value' }, value, sub ? h('small', {}, sub) : null),
      icon('chevron')));
  }

  // --- 6. Neueste Meldungen --------------------------------------------------------------------------
  function news() {
    const msgs = (ctx.feed || []).filter((f) => f.kind === 'msg').sort((a, b) => b.at - a.at).slice(0, 2);
    return h('section', { class: 'lg-sec' },
      h('h2', { class: 'ops-h' }, t('lg.news')),
      msgs.length ? h('ul', { class: 'lg-news' }, msgs.map((f) => h('li', {},
        h('button', { class: 'lg-news-row', onclick: () => openTab('team') },
          h('span', { class: 'num lg-news-time' }, clock(new Date(f.at))),
          h('span', { class: 'lg-news-text' },
            h('strong', {}, [t(`ops.tk.tag.${f.tag}`), f.place].filter(Boolean).join(' · ')),
            f.text ? h('span', {}, f.text) : null,
            h('small', {}, f.by)))))) : null,
      h('button', { class: 'lg-link', onclick: () => openTab('team', 'compose') }, icon('plus'), t('lg.newMsg')));
  }

  /** Betriebszeit des Gebiets heute: frühester Start, spätestes Ende aller Lifte */
  function operatingHours() {
    if (!liftStatus) return null;
    const day = clockNow();
    const at = (s) => {
      const [hh, mm] = s.split(':').map(Number);
      const d = new Date(day);
      d.setHours(hh, mm, 0, 0);
      return d.getTime();
    };
    const spans = lifts.map((x) => liftState(liftStatus, x.lift.name, day)).filter((s) => s.open && s.close);
    if (!spans.length) return null;
    return { open: Math.min(...spans.map((s) => at(s.open))), close: Math.max(...spans.map((s) => at(s.close))) };
  }

  const run = () => live.forEach((fn) => fn());
  loadStatus();

  return {
    update(rebuild) {
      if (rebuild) build();
      run();
    },
    refresh: loadStatus,
    destroy() {
      clearInterval(timer);
    },
  };
}

/** 0:05 · 3:40 (Stunden:Minuten) */
function hm(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
