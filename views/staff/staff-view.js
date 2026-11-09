// Bergbahn-Ansicht (Leitstand). Reagieren statt Beobachten:
//   Schichtbeginn → Name, Aufgabe, Station (shift-start.js)
//   Seiten statt Karte: Lage · Team · Lifte · Suche · Protokoll (pages.js). Die Lage zeigt Status, Einsätze,
//   „Was passiert“ (ticker.js), Wetter & Lawinen (weather-card.js), Kollegen/Lifte/Protokoll.
//   Karte nur auf Knopfdruck – dann im Vollbild, mit der Einsatz-Leiste unten.
// Aussehen wie die Gast-Ansicht (Nachtblau, Orange als Aktion, Rot nur für Notrufe, gemalte Winterkarte):
// die Seite trägt dafür auch die Klasse „guest“ (gemeinsames Design aus views/guest/guest.css).
// DATENSCHUTZ: Gäste-Chips sind NICHT zu sehen – nur Chips mit offenem SOS oder Suchauftrag (api.js).
// Neuer Alarm für Sie → Vollbild mit Annehmen / Weitergeben, sonst nach 60 s an den nächsten freien Mitarbeiter.

import { h, reducedMotion, isWide } from '../../js/utils/dom.js';
import { t, translate } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { endSession } from '../../js/core/session.js';
import { go } from '../../js/core/router.js';
import { load, save, remove } from '../../js/core/storage.js';
import { api } from '../../js/services/api.js';
import { loadSkimap, nearestNode, route, placeLabel } from '../../js/services/slopes.js';
import { createMap, limitToArea } from '../../js/map/map.js';
import { drawSkimap, drawRoute } from '../../js/map/layers.js';
import { alarmMarker, staffMarker } from '../../js/map/markers.js';
import { clock, isoDay, now as clockNow } from '../../js/utils/time.js';
import { distance } from '../../js/utils/format.js';
import { config } from '../../js/config.js';
import { icon } from '../../js/components/icons.js';
import { createUserMenu } from '../../js/components/user-menu.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { createPages } from './pages.js';
import { openShiftStart, roleId } from './shift-start.js';
import { mountAlarmList } from './alarm-list.js';
import { mountSituation } from './situation.js';
import { mountTicker } from './ticker.js';
import { mountWeather, GUST_WARN } from './weather-card.js';
import { mountReport } from './report.js';
import { createIncoming, minutesSince, isOpen, helpsWith, statusLine, fromMe } from './alarm-detail.js';
import { mountTeam } from './team-panel.js';
import { mountLiftControl } from './lift-control.js';
import { mountChipList } from './chip-list.js';

const TOWNS = [['Kitzbühel', [47.4467, 12.3919]], ['Kirchberg', [47.4433, 12.3167]], ['Aurach', [47.4089, 12.4136]], ['Jochberg', [47.3772, 12.4203]]];

export async function mountStaff(root, session) {
  const cleanups = [];

  // --- Gerüst -------------------------------------------------------------------
  const mapEl = h('div', { class: 'map' });
  const clockLabel = h('span', { class: 'top-left-label' });
  const clockValue = h('span', { class: 'num top-left-value' });
  const alarmBtn = h('button', { class: 'pill pill-alarms', onclick: () => { hideMap(); pages.open('alarms'); } });
  const weatherBtn = h('button', { class: 'pill pill-weather', onclick: () => { hideMap(); pages.open('alarms'); weatherEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  // Karte nur auf Knopfdruck – im Vollbild. Nochmal drücken = zurück zur Lage.
  const mapBtn = h('button', { class: 'pill pill-map', onclick: () => (mapMode ? hideMap() : ctx.showMap()) });

  const pages = createPages({
    tabs: [
      { id: 'alarms', label: 'ops.tab.alarms', icon: 'siren', badge: true },
      { id: 'team', label: 'ops.tab.team', icon: 'users' },
      { id: 'lifts', label: 'ops.tab.lifts', icon: 'gondola' },
      { id: 'chips', label: 'ops.tab.chips', icon: 'search' },
      { id: 'report', label: 'ops.tab.report', icon: 'clock' },
    ],
    onChange: (id) => {
      if (id === 'alarms') situation?.refresh();
      if (id === 'report') report?.update(true);
    },
  });

  const locateBtn = h('button', { class: 'icon-btn locate-btn', 'data-i18n-label': 'ops.locateMe', onclick: () => ctx.focus(ctx.myPos(), 15) }, icon('locate'));
  const mapBack = h('button', { class: 'icon-btn style-btn map-back', onclick: () => hideMap() }, icon('back'), h('span', { class: 'style-name' }, t('ops.map.hide')));

  const menu = createUserMenu({
    initial: (session.name || '?')[0],
    head: () => [
      h('p', { class: 'menu-who' }, h('strong', {}, `${ctx.me.name} · ${myRoleLabel()}`), h('small', {}, myStation())),
      h('div', { class: 'menu-duty' },
        ['free', 'break'].map((s) => h('button', {
          class: 'seg-btn', 'aria-pressed': String((ctx.staffState[ctx.me.id] || 'free') === s),
          onclick: () => setDuty(s),
        }, icon(s === 'free' ? 'shield' : 'pause'), t(`ops.duty.${s}`)))),
    ],
    items: () => [
      ['locate', t('ops.shift.changeTitle'), () => changeStation()],
      ['sound', t(ctx.muted ? 'ops.sound.on' : 'ops.sound.off'), () => { ctx.muted = !ctx.muted; save('opsMuted', ctx.muted); }],
      ...(config.fakeData ? [
        ['siren', t('ops.test.alarm'), testAlarm],
        ['close', t('ops.test.reset'), resetDay],
      ] : []),
    ],
    onLogout: logout,
  });

  // Eigener Einsatz, während die Karte offen ist: Ort, Status, nächster Schritt
  const missionBar = h('div', { class: 'mission-bar', hidden: true });

  const page = h('main', { class: 'ops staff guest' },
    mapEl,
    h('header', { class: 'topbar' },
      h('img', { class: 'top-logo', src: 'assets/images/logo.svg', alt: 'Ski Tag', width: 34, height: 34 }),
      h('div', { class: 'top-time is-open' }, clockLabel, clockValue),
      h('span', { class: 'spacer' }),
      alarmBtn,
      weatherBtn,
      mapBtn,
      menu.el,
    ),
    h('div', { class: 'st-body' }, pages.nav, pages.content),
    h('div', { class: 'map-controls st-map-controls' }, mapBack, locateBtn),
    missionBar,
  );
  root.append(page);
  cleanups.push(() => menu.destroy());

  // --- Karte (gemalte Winterkarte, ohne Hütten) ------------------------------------------
  const map = createMap(mapEl, { painted: true });
  const [skimap, staffList] = await Promise.all([loadSkimap(), api.getStaff()]);
  const area = limitToArea(map, skimap);
  const me = staffList.find((s) => s.id === session.staff) || staffList[0];
  let mapMode = false;

  const ctx = {
    session, page, map, skimap,
    me,
    staff: staffList,
    alarms: [],
    staffState: {},
    staffSince: {},
    shift: [],
    shiftInfo: {},
    teamLog: [],
    feed: [],
    staffPos: {},
    weather: null,
    selected: null,       // ausgewählter Einsatz
    muted: load('opsMuted', false),
    myPos: () => ctx.staffPos[me.id]?.pos || ctx.shiftInfo[me.id]?.pos || [me.lat, me.lng],
    staffName: (id) => staffList.find((s) => s.id === id)?.name ?? '–',
    where: (pos) => placeLabel(pos) || t('ops.offPiste'),
    /** Ort eines Einsatzes – nach dem Abschluss gibt es keine Position mehr, nur noch den Text */
    placeOf: (a) => (a.pos ? ctx.where(a.pos) : a.place || t('ops.offPiste')),
    /** Karte im Vollbild: ausgewählter Einsatz → dorthin, sonst alle offenen Einsätze mit mir, sonst das ganze Gebiet */
    showMap() {
      mapMode = true;
      page.classList.add('is-map');
      renderTop();
      renderMission();
      requestAnimationFrame(() => {
        map.invalidateSize();
        const sel = ctx.alarms.find((a) => a.id === ctx.selected && a.pos && isOpen(a));
        const open = ctx.alarms.filter((a) => isOpen(a) && a.pos);
        if (sel) ctx.fit(L.latLngBounds([sel.pos, ctx.myPos()]), 15.5);
        else if (open.length) ctx.fit(L.latLngBounds([...open.map((a) => a.pos), ctx.myPos()]), 15);
        else ctx.fit(area.main, 13.5);
      });
    },
    focus(pos, zoom = 16) {
      ctx.fit(L.latLngBounds([pos, pos]), zoom);
    },
    fit(bounds, maxZoom = 15.5) {
      map.flyToBounds(bounds, { ...mapPadding(), maxZoom, duration: reducedMotion() ? 0 : 0.9 });
    },
    selectAlarm: (id, opts) => selectAlarm(id, opts),
    openTab: (id) => { hideMap(); pages.open(id); },
  };

  function hideMap() {
    if (!mapMode) return;
    mapMode = false;
    page.classList.remove('is-map');
    renderTop();
    renderMission();
  }

  function mapPadding() {
    const top = (page.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 80) + 8;
    const bottom = missionBar.hidden ? 90 : missionBar.offsetHeight + 40;
    return { paddingTopLeft: [30, top + 20], paddingBottomRight: [30, bottom] };
  }

  const myStation = () => ctx.shiftInfo[me.id]?.station || me.station;
  const myRoleLabel = () => t(`ops.role.${ctx.shiftInfo[me.id]?.role || roleId(me.role)}`);

  const skiLayers = drawSkimap(map, skimap, { refined: true, noHuts: true, towns: TOWNS });
  cleanups.push(() => skiLayers.destroy());

  // --- Einsätze + Mitarbeiter auf der Karte ----------------------------------------------
  const alarmLayer = L.layerGroup().addTo(map);
  const alarmItems = new Map(); // id → { marker, line }
  const staffLayer = L.layerGroup().addTo(map);
  const staffMarkers = new Map();
  let routeLayer = null;
  let routeFor = null;

  function drawAlarms() {
    const open = ctx.alarms.filter(isOpen);
    const ids = new Set(open.map((a) => a.id));
    for (const [id, item] of alarmItems) {
      if (ids.has(id)) continue;
      item.marker.remove();
      item.line?.remove();
      alarmItems.delete(id);
    }
    for (const a of open) {
      let item = alarmItems.get(a.id);
      if (!item) {
        item = { marker: alarmMarker(a, '').on('click', () => selectAlarm(a.id, { fly: false, stay: true })).addTo(alarmLayer), line: null };
        alarmItems.set(a.id, item);
      }
      item.marker.setLatLng(a.pos);
      const el = item.marker.getElement();
      if (el) {
        el.classList.toggle('is-new', a.status === 'new');
        el.classList.toggle('is-accepted', a.status === 'accepted');
        el.classList.toggle('is-onsite', a.status === 'onsite');
        el.classList.toggle('is-selected', ctx.selected === a.id);
        el.querySelector('.mk-alarm-label').textContent = markerLabel(a);
      }
      // Helfer unterwegs: gestrichelte Linie zum Einsatz
      if (a.status === 'accepted' && ctx.staffPos[a.staff]) {
        const from = ctx.staffPos[a.staff].pos;
        if (!item.line) {
          item.line = L.polyline([from, a.pos], {
            color: a.type === 'search' ? '#ff8a00' : '#e5322d', weight: 3, dashArray: '2 10', lineCap: 'round', interactive: false,
          }).addTo(alarmLayer);
        } else {
          item.line.setLatLngs([from, a.pos]);
        }
      } else if (item.line) {
        item.line.remove();
        item.line = null;
      }
    }
  }

  function markerLabel(a) {
    const kind = a.type === 'search' ? t('ops.search') : 'SOS';
    if (a.status === 'new') return `${kind} · ${minutesSince(a.at)} min`;
    const mine = a.staff === me.id ? 'Me' : '';
    if (a.status === 'onsite') return t(`ops.mk.onsite${mine}`, { name: ctx.staffName(a.staff) });
    return t(`ops.mk.enroute${mine}`, { name: ctx.staffName(a.staff) });
  }

  /** Auf der Karte: nur ich selbst und Kollegen, die gerade zu einem Einsatz unterwegs oder vor Ort sind */
  function drawStaff() {
    for (const s of staffList) {
      const busy = ctx.alarms.some((a) => helpsWith(a, s.id));
      if (s.id !== me.id && !busy) {
        staffMarkers.get(s.id)?.remove();
        staffMarkers.delete(s.id);
        continue;
      }
      const pos = ctx.staffPos[s.id]?.pos || [s.lat, s.lng];
      let m = staffMarkers.get(s.id);
      if (!m) {
        m = staffMarker(pos, { ...s, meLabel: t('map.me') }, { me: s.id === me.id }).addTo(staffLayer);
        staffMarkers.set(s.id, m);
      }
      m.setLatLng(pos);
      const el = m.getElement();
      if (!el) continue;
      el.classList.toggle('is-busy', busy);
      el.classList.toggle('is-break', !busy && ctx.staffState[s.id] === 'break');
    }
  }

  /** Eigene Route zum Einsatz (über Pisten und Lifte), sonst Luftlinie */
  function drawMyRoute() {
    const a = ctx.alarms.find((x) => x.staff === me.id && x.status === 'accepted');
    if (!a) {
      routeLayer?.remove();
      routeLayer = null;
      routeFor = null;
      return;
    }
    if (routeFor === a.id) return;
    routeLayer?.remove();
    routeFor = a.id;
    const r = route(ctx.myPos(), nearestNode(a.pos));
    const coords = r?.coords?.length ? [...r.coords, a.pos] : [ctx.myPos(), a.pos];
    routeLayer = drawRoute(map, coords);
  }

  /** Einsatz aufklappen. stay: auf der Karte bleiben (Marker angetippt) – sonst zur Lage. */
  function selectAlarm(id, { fly = true, stay = false } = {}) {
    ctx.selected = id;
    if (!stay) {
      hideMap();
      pages.open('alarms');
    }
    alarmList.update(true);
    drawAlarms();
    renderMission();
    if (!stay) requestAnimationFrame(() => scrollToCard());
    const a = ctx.alarms.find((x) => x.id === id);
    if (!a?.pos || !fly || !mapMode) return;
    const helper = a.staff && isOpen(a) ? ctx.staffPos[a.staff]?.pos : null;
    if (helper) ctx.fit(L.latLngBounds([a.pos, helper]), 16);
    else ctx.focus(a.pos, 16);
  }

  /** Ausgewählten Einsatz unter die Kopfleiste scrollen (eigener Einsatz: ganz nach oben, samt Überschrift) */
  function scrollToCard() {
    const box = pages.content;
    const card = alarmsEl.querySelector('.ops-card.is-selected');
    if (!card) return;
    const target = card.closest('.ops-list')?.previousElementSibling?.classList.contains('ops-h-mine') ? card.closest('.ops-list').previousElementSibling : card;
    // Handy: unter der Kopfleiste; groß: der Inhalt beginnt erst unter der Tab-Leiste
    const offset = Math.max(page.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 90, box.getBoundingClientRect().top) + 12;
    box.scrollTo({ top: box.scrollTop + target.getBoundingClientRect().top - offset, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  // --- Seiten -----------------------------------------------------------------------------
  // Lage: links Status + Einsätze, rechts (bzw. darunter) Was passiert, Wetter, Kollegen/Lifte/Protokoll
  const situationEl = h('div', { class: 'sit' });
  const alarmsEl = h('div', { class: 'lage-alarms' });
  const tickerEl = h('section', { class: 'tk' });
  const weatherEl = h('section', { class: 'lage-wx' });
  const rowsEl = h('div', { class: 'sit sit-below' });
  pages.body('alarms').append(
    h('div', { class: 'lage-main' }, situationEl, alarmsEl),
    h('div', { class: 'lage-side' }, tickerEl, weatherEl, rowsEl));
  const situation = mountSituation(situationEl, rowsEl, ctx, {
    setDuty, openTab: (id) => ctx.openTab(id), changeStation: () => changeStation(),
  });
  const alarmList = mountAlarmList(alarmsEl, ctx);
  const ticker = mountTicker(tickerEl, ctx);
  const weather = mountWeather(weatherEl, ctx);
  const team = mountTeam(pages.body('team'), ctx, { setDuty });
  const liftControl = mountLiftControl(pages.body('lifts'), ctx);
  const chipList = mountChipList(pages.body('chips'), ctx);
  const report = mountReport(pages.body('report'), ctx);
  cleanups.push(() => situation.destroy(), () => alarmList.destroy(), () => team.destroy(), () => liftControl.destroy(), () => chipList.destroy(), () => report.destroy());
  pages.open('alarms');

  // --- Neuer Alarm für mich: Vollbild -------------------------------------------------------
  const incoming = createIncoming(page, ctx, {
    onAccept: async (a) => {
      await api.alarmAction(a.id, 'accept', { staff: me.id });
      toast(t('ops.accepted.toast'), { icon: 'check' });
      selectAlarm(a.id);
    },
    onPass: async (a) => {
      await api.alarmAction(a.id, 'pass');
      toast(t('ops.passed.toast'), { icon: 'forward' });
    },
  });
  cleanups.push(() => incoming.destroy());

  // --- Schichtbeginn ---------------------------------------------------------------------
  let shiftAsked = false;
  function askShift() {
    if (shiftAsked || ctx.staffSince?.[me.id]) return;
    shiftAsked = true;
    openShiftStart(page, ctx, {
      mode: 'start',
      onDone: async (info) => {
        await api.startShift(me.id, info);
        toast(t('ops.shift.started', { station: info.station }), { icon: 'shield' });
      },
      onLogout: () => { endSession(); go('login'); },
    });
  }

  function changeStation() {
    menu.close();
    openShiftStart(page, ctx, {
      mode: 'change',
      onDone: async (info) => {
        await api.startShift(me.id, info);
        toast(t('ops.shift.changed', { station: info.station }), { icon: 'locate' });
      },
    });
  }

  // --- Einsätze live ----------------------------------------------------------------------
  let lastSig = '';
  const arrived = new Set();
  const autoOpened = new Set();
  cleanups.push(api.watchAlarms((data) => {
    const before = new Map(ctx.alarms.map((a) => [a.id, a]));
    Object.assign(ctx, {
      alarms: data.alarms, staffState: data.staffState, staffSince: data.staffSince, shift: data.shift,
      staffPos: data.staffPos, shiftInfo: data.shiftInfo, teamLog: data.teamLog, feed: data.feed,
    });
    askShift();
    notifyChanges(before);
    // Eigener Einsatz (auch als Verstärkung): einmal von selbst aufklappen – Aktionen sofort griffbereit
    const active = ctx.alarms.find((a) => helpsWith(a, me.id));
    if (active && !autoOpened.has(active.id)) {
      autoOpened.add(active.id);
      ctx.selected = active.id;
    }
    // Selbst angekommen → erinnern, „Bin vor Ort“ zu drücken
    const mine = ctx.alarms.find((a) => a.staff === me.id && a.status === 'accepted');
    if (mine && ctx.staffPos[me.id]?.f >= 1 && !arrived.has(mine.id)) {
      arrived.add(mine.id);
      navigator.vibrate?.([120, 80, 120]);
      toast(t('ops.arrived.toast'), { icon: 'flag', ms: 6000 });
    }
    incoming.check();
    drawAlarms();
    drawStaff();
    drawMyRoute();
    // Listen nur neu bauen, wenn sich etwas geändert hat – sonst nur Zeiten nachziehen
    const sig = JSON.stringify(ctx.alarms.map((a) => [a.id, a.status, a.staff, a.log.length])
      .concat([ctx.staffState, ctx.staffSince, ctx.shiftInfo, ctx.feed.length]));
    const changed = sig !== lastSig;
    situation.update(changed);
    alarmList.update(changed);
    ticker.update();
    // Protokoll nur zeichnen, wenn es offen ist (spart Akku) – beim Öffnen wird es neu gebaut
    if (pages.current() === 'report') report.update(changed);
    team.update(changed);
    lastSig = sig;
    renderTop();
    renderMission();
  }, { me: me.id }));

  /** Kurze Meldungen, wenn sich bei fremden Einsätzen etwas tut */
  function notifyChanges(before) {
    for (const a of ctx.alarms) {
      const old = before.get(a.id);
      if (!old || before.size === 0) {
        if (before.size && a.staff !== me.id) toast(t('ops.toast.new', { id: a.id, name: ctx.staffName(a.staff) }), { icon: 'siren', ms: 5000 });
        continue;
      }
      if (old.status === a.status && old.staff === a.staff) continue;
      if (a.status === 'new' && old.staff === me.id && a.staff !== me.id) {
        toast(t('ops.toast.timeout', { name: ctx.staffName(a.staff) }), { icon: 'forward', ms: 6000 });
      } else if (a.staff !== me.id && a.status === 'onsite') {
        toast(t('ops.toast.onsite', { name: ctx.staffName(a.staff), id: a.id }), { icon: 'check' });
      } else if (a.status === 'done' && a.outcome === 'cancelled') {
        toast(t('ops.toast.cancelled', { id: a.id }), { icon: 'check', ms: 5000 });
      }
    }
  }

  // --- Einsatz-Leiste (Karte) ---------------------------------------------------------------
  let missionKey = '';
  let missionSub = null;
  function renderMission() {
    const a = ctx.alarms.find((x) => helpsWith(x, me.id));
    const show = !!a && mapMode;
    missionBar.hidden = !show;
    page.classList.toggle('has-mission', show);
    if (!show) {
      missionKey = '';
      return;
    }
    const key = `${a.id}:${a.status}:${a.staff}`;
    if (key !== missionKey) {
      missionKey = key;
      const lead = a.staff === me.id;
      missionSub = h('small', {});
      const open = () => selectAlarm(a.id, { fly: false });
      let action;
      if (lead && a.status === 'accepted') {
        action = h('button', {
          class: 'btn btn-danger mission-btn',
          onclick: async () => {
            await api.alarmAction(a.id, 'onsite');
            toast(t('ops.onsite.toast'), { icon: 'flag' });
          },
        }, icon('flag'), t('ops.onsite'));
      } else if (lead && a.status === 'onsite') {
        action = h('button', { class: 'btn mission-btn', onclick: () => { open(); alarmList.finish(a.id); } }, icon('check'), t('ops.bar.finish'));
      } else {
        action = h('button', { class: 'btn btn-quiet mission-btn', onclick: open }, t('ops.bar.open'));
      }
      missionBar.className = `mission-bar is-${a.type}`;
      missionBar.replaceChildren(
        h('button', { class: 'mission-main', onclick: open, 'aria-label': t('ops.bar.open') },
          h('span', { class: 'mission-icon' }, icon(a.type === 'search' ? 'search' : 'siren')),
          h('span', { class: 'mission-text' }, h('strong', {}, ctx.placeOf(a)), missionSub)),
        action);
    }
    const d = fromMe(a, ctx);
    missionSub.textContent = a.status === 'accepted' && d.dist >= 50
      ? `${statusLine(a, ctx)} · ${distance(d.dist)} ${d.dir}`
      : statusLine(a, ctx);
  }

  // --- Kopfleiste ------------------------------------------------------------------------
  api.getWeather().then((w) => {
    ctx.weather = w || null;
    ctx.wind = w?.wind || null;
    renderTop();
    weather.update();
    liftControl.update();
    situation.update(true);
  }).catch(() => {});

  function renderTop() {
    clockValue.textContent = clock(clockNow());
    const st = ctx.alarms.find((a) => helpsWith(a, me.id)) ? 'busy' : ctx.staffState[me.id] === 'break' ? 'break' : 'free';
    clockLabel.replaceChildren(h('span', {}, `${t(`ops.top.${st}`)} · ${myStation()}`));
    const open = ctx.alarms.filter(isOpen);
    const waiting = open.filter((a) => a.status === 'new').length;
    alarmBtn.replaceChildren(h('span', { class: 'pill-label' }, t('ops.top.alarms')), h('span', { class: 'pill-row' }, icon('siren'), h('span', { class: 'num' }, String(open.length))));
    alarmBtn.classList.toggle('is-hot', waiting > 0);
    alarmBtn.classList.toggle('is-active', open.length > 0);
    alarmBtn.setAttribute('aria-label', t('ops.aria.alarms', { n: open.length }));
    pages.badge('alarms', waiting > 0);
    const w = ctx.weather;
    const top = w?.stations?.reduce((a, b) => (b.ele > a.ele ? b : a), w.stations[0]);
    weatherBtn.hidden = !w;
    if (w) {
      weatherBtn.classList.toggle('is-warn', w.wind?.gusts >= GUST_WARN);
      weatherBtn.replaceChildren(h('span', { class: 'pill-label' }, t('ops.top.wind')),
        h('span', { class: 'pill-row' }, icon(w.wind?.gusts >= GUST_WARN ? 'wind' : top?.condition || 'sun'),
          h('span', { class: 'num' }, w.wind ? `${w.wind.gusts}` : `${top?.temp}°`)));
    }
    mapBtn.replaceChildren(h('span', { class: 'pill-label' }, t(mapMode ? 'ops.map.hide' : 'ops.map.show')),
      h('span', { class: 'pill-row' }, icon(mapMode ? 'menu' : 'map')));
    mapBtn.classList.toggle('is-on', mapMode);
  }
  renderTop();

  // --- Menü-Aktionen ---------------------------------------------------------------------
  async function setDuty(value) {
    menu.close();
    await api.setStaffState(me.id, value);
    toast(t(value === 'break' ? 'ops.duty.breakToast' : 'ops.duty.freeToast'), { icon: value === 'break' ? 'pause' : 'shield' });
  }

  async function testAlarm() {
    // Irgendwo auf einer Piste im großen Gebiet
    const edges = skimap.edges.filter((e) => e.kind === 'piste' && skimap.nodeArea[e.a] === 0 && e.len > 300);
    const e = edges[Math.floor(Math.random() * edges.length)];
    const chip = `CHIP-01${String(1 + Math.floor(Math.random() * 32)).padStart(2, '0')}`;
    await api.sendSOS(chip, e.coords[Math.floor(e.coords.length / 2)]);
  }

  function resetDay() {
    remove(`ops-v2-${isoDay()}`); // wie opsKey() in fake-ops.js
    remove('lift-override');
    location.reload();
  }

  async function logout() {
    const ok = await confirmModal({ title: t('logout.title'), text: t('ops.logout.text'), ok: t('logout.ok'), cancel: t('cancel') });
    if (!ok) return;
    endSession();
    go('login');
  }

  cleanups.push(on('lang', () => {
    translate(page);
    renderTop();
    situation.update(true);
    alarmList.update(true);
    ticker.refresh();
    weather.update();
    report.update(true);
    team.update(true);
    liftControl.update();
    chipList.update(true);
  }));
  translate(page);

  return () => {
    cleanups.forEach((fn) => fn());
    map.remove();
  };
}
