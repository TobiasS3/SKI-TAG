// Skischul-Ansicht für Skilehrer – Familie der Gast-App (Nachtblau, Eisblau, Orange), aber ruhig.
// Ein Code für alle Skilehrer. Ob registrierte Skischule oder privat, erkennt der Server am Chip
// (Skischul-Chips stehen in der Datenbank, alle anderen sind privat) – gefragt wird das nie.
//
//   Leiste oben (fest)   „7/8 da“ · Wetter · Pistenrettung · eigener Chip (Menü)
//   Seiten               Gruppe (Durchzählen + Liste) · Karte (nur hier, mit Lupe) · Kurs (Rest)
//   Tabs unten           wie bei den Gästen
//
// Ablauf: Login → Kursart wählen (school-choice.js) → Kinder hinzufügen (school-setup.js)
//         → „Kurze Einführung?“ (school-tour.js, einmal am Tag gefragt) → Kurstag → „Ihr Kurstag“ (school-end.js)
//
// Kein Notruf aus Versehen: Ist jemand zu weit weg, vibriert zuerst nur der Chip des Lehrers und oben
// erscheint eine Meldung. Anpiepsen holt das Kind zurück. Die Pistenrettung ruft nur der Lehrer, mit Halten.

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t, translate, toggleLang, getLang } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { endSession } from '../../js/core/session.js';
import { go } from '../../js/core/router.js';
import { load, save } from '../../js/core/storage.js';
import { config } from '../../js/config.js';
import { api } from '../../js/services/api.js';
import { loadSkimap, chipPlace } from '../../js/services/slopes.js';
import { createMap, limitToArea } from '../../js/map/map.js';
import { drawSkimap } from '../../js/map/layers.js';
import { meMarker, kidMarker, meetMarker } from '../../js/map/markers.js';
import { distance as geoDistance, bearing, compass } from '../../js/map/geo.js';
import { distance, temp } from '../../js/utils/format.js';
import { todayAt, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { confirmModal, infoModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { mountWeather, mountainStation } from '../guest/weather-panel.js';
import { createStore } from './school-store.js';
import { mountGroupTab } from './group-tab.js';
import { mountMapTab } from './map-tab.js';
import { mountCourseTab } from './course-tab.js';
import { openSetup } from './school-setup.js';
import { openRescue } from './school-rescue.js';
import { openSearch } from './school-search.js';
import { startTour, offerTour } from './school-tour.js';
import { showCourseEnd } from './school-end.js';

const AWAY_AFTER_S = 6;                 // so lange draußen, bis jemand als „zu weit weg“ gilt
const RADIUS = 150;          // Kreis um den Lehrer (m) – wer weiter weg ist, gilt als „zu weit weg“
const DEFAULT_END = '15:30';
const MEETING_POINT = { name: 'Talstation Hahnenkammbahn', pos: [47.42681, 12.37252] }; // Sammelplatz der Skischule

export async function mountSchool(root, session) {
  const cleanups = [];
  const store = createStore(session);
  const registered = !!session.school; // vom Server am Chip erkannt (sonst privat)
  if (!store.get().end) store.set({ end: DEFAULT_END });

  // --- Gerüst: Leiste oben, drei Seiten, Tabs unten -----------------------------------
  const mapEl = h('div', { class: 'map' });
  const countLabel = h('span', { class: 'top-left-label sk-count-label' });
  const countValue = h('span', { class: 'num top-left-value' });
  const countBox = h('button', { class: 'top-time sk-count', type: 'button', onclick: () => tabs.open('group') }, countLabel, countValue);
  const weatherBtn = h('button', { class: 'pill pill-weather sk-weather', type: 'button', onclick: () => openWeather() });
  const rescueBtn = h('button', { class: 'sk-rescue-btn', type: 'button', onclick: () => openRescue(ctx) },
    icon('siren'), h('span', { 'data-i18n': 'sk.rescue.short' }));
  const menuBtn = h('button', { class: 'pill pill-chip', 'aria-expanded': 'false', 'aria-haspopup': 'menu' });
  const menu = h('div', { class: 'menu', hidden: true, role: 'menu' });
  const searchBtn = h('button', { class: 'sk-map-btn', type: 'button', 'data-i18n-label': 'sk.search.open', onclick: () => openSearch(ctx, searchBtn) }, icon('search'));
  const fitBtn = h('button', { class: 'sk-map-btn', type: 'button', 'data-i18n-label': 'sk.map.fit', onclick: () => fitGroup() }, icon('headcount'));
  const alertSlot = h('div', { class: 'sk-alerts', 'aria-live': 'assertive' });

  const TABS = [
    { id: 'group', label: 'sk.tab.group', icon: 'users' },
    { id: 'map', label: 'sk.tab.map', icon: 'map' },
    { id: 'course', label: 'sk.tab.course', icon: 'cap' },
  ];
  const panes = {};
  const tabBtns = {};
  for (const tab of TABS) {
    panes[tab.id] = h('section', { class: `sk-pane sk-pane-${tab.id}`, role: 'tabpanel', id: `sk-pane-${tab.id}`, 'aria-labelledby': `sk-tab-${tab.id}`, hidden: true });
    tabBtns[tab.id] = h('button', {
      class: 'sk-tab', type: 'button', role: 'tab', id: `sk-tab-${tab.id}`, 'aria-controls': `sk-pane-${tab.id}`, 'aria-selected': 'false',
      onclick: () => tabs.open(tab.id),
    }, icon(tab.icon), h('span', { 'data-i18n': tab.label }), tab.id === 'group' ? h('i', { class: 'sk-tab-badge', hidden: true }) : null);
  }
  const tabBar = h('nav', { class: 'sk-tabs', role: 'tablist' }, TABS.map((tab) => tabBtns[tab.id]));
  panes.map.append(mapEl, h('div', { class: 'sk-map-controls' }, searchBtn, fitBtn));

  let pendingFocus = null; // Ort, zu dem die Karte fliegen soll, sobald sie zu sehen ist
  const tabs = {
    current: null,
    body: (id) => panes[id],
    badge: (id, on) => { const b = tabBtns[id]?.querySelector('.sk-tab-badge'); if (b) b.hidden = !on; },
    open(id) {
      if (tabs.current !== id) {
        tabs.current = id;
        for (const tab of TABS) {
          panes[tab.id].hidden = tab.id !== id;
          tabBtns[tab.id].setAttribute('aria-selected', String(tab.id === id));
        }
        if (id !== 'map') panes[id].scrollTop = 0;
      }
      if (id === 'map') {
        // Leaflet kennt die Größe erst, wenn die Seite sichtbar ist
        requestAnimationFrame(() => {
          map.invalidateSize();
          if (pendingFocus) {
            const { pos, zoom } = pendingFocus;
            pendingFocus = null;
            map.flyTo(pos, zoom, { duration: reducedMotion() ? 0 : 0.8 });
          } else fitGroup(false);
        });
      }
    },
  };

  const page = h('main', { class: 'guest school' },
    h('header', { class: 'topbar sk-topbar' },
      countBox,
      h('span', { class: 'spacer' }),
      weatherBtn,
      rescueBtn,
      h('div', { class: 'menu-wrap' }, menuBtn, menu)),
    alertSlot,
    h('div', { class: 'sk-panes' }, panes.group, panes.map, panes.course),
    tabBar);
  root.append(page);

  // --- Karte + Daten -------------------------------------------------------------------
  const map = createMap(mapEl, { painted: true });
  const [skimap, school, weather] = await Promise.all([
    loadSkimap(),
    registered && session.school ? api.getSchool(session.school) : null,
    api.getWeather().catch(() => null),
  ]);
  limitToArea(map, skimap);
  const skiLayers = drawSkimap(map, skimap, { refined: true });
  cleanups.push(() => skiLayers.destroy());

  const kind = () => 'group'; // keine Kursart mehr – Kinder, Erwachsene, Privatstunde: alles eine Gruppe
  const kids = () => store.get().kids;
  // Der Kurs, wie ihn der Server sieht – kids wird bei jeder Änderung an Ort und Stelle getauscht
  const mine = registered && school ? school.groups[session.group] : null;
  const course = {
    id: session.group || 'PRIVAT',
    name: mine?.name || null,
    teacherChip: session.chip,
    start: mine?.start || MEETING_POINT.pos,
    mode: 'easyOnly',
    radius: RADIUS,
    kids: [],
  };
  // Kollegen derselben Skischule (nur registriert)
  const colleagues = registered && school
    ? Object.entries(school.groups).filter(([id]) => id !== session.group)
      .map(([id, g]) => ({ id, name: g.teacher, group: g.name, color: g.color, phone: g.phone || school.phone }))
    : [];

  const ctx = {
    session, store, registered, school, colleagues, page, map, tabs, skimap,
    live: new Map(),          // chip → letzte Position
    teacher: null,            // eigene Position
    others: {},               // Kollegen: Gruppe → Position
    awaySince: new Map(),     // chip → seit wann draußen
    kind,
    kids,
    radius: () => RADIUS,
    who: (n = 2) => t(`sk.who.${kind()}${n === 1 ? '.one' : ''}`),
    part: (chip) => store.get().part[chip] || 'A',
    isSplit: () => kids().some((k) => store.get().part[k.chip] === 'B'),
    /** Bezugspunkt: Teil A = Lehrer, Teil B = Mitte von Teil B */
    anchor(chip) {
      if (ctx.part(chip) === 'A' || !ctx.isSplit()) return ctx.teacher && [ctx.teacher.lat, ctx.teacher.lng];
      const pts = kids().filter((k) => ctx.part(k.chip) === 'B').map((k) => ctx.live.get(k.chip)).filter(Boolean);
      if (!pts.length) return null;
      return [pts.reduce((s, p) => s + p.lat, 0) / pts.length, pts.reduce((s, p) => s + p.lng, 0) / pts.length];
    },
    distTo(chip) {
      const p = ctx.live.get(chip);
      return p && ctx.teacher ? geoDistance([p.lat, p.lng], [ctx.teacher.lat, ctx.teacher.lng]) : null;
    },
    /** 'here' | 'far' (gerade draußen) | 'away' (länger draußen) | 'none' (kein Signal) */
    state(chip) {
      const p = ctx.live.get(chip);
      if (!p) return 'none';
      if (!ctx.awaySince.has(chip)) return 'here';
      return Date.now() - ctx.awaySince.get(chip) > AWAY_AFTER_S * 1000 ? 'away' : 'far';
    },
    where: (p) => (p ? chipPlace(p) || t('ops.offPiste') : '–'),
    dir(chip) {
      const p = ctx.live.get(chip);
      if (!p || !ctx.teacher) return '';
      return compass(bearing([ctx.teacher.lat, ctx.teacher.lng], [p.lat, p.lng]), getLang());
    },
    log: (type, text) => store.log(type, text),
    async signal(list, { quiet = false } = {}) {
      await api.signalChips(list.map((k) => k.chip));
      navigator.vibrate?.(40);
      list.forEach((k) => ctx.awaySince.has(k.chip) && ctx.awaySince.set(k.chip, Date.now() - AWAY_AFTER_S * 1000));
      if (!quiet) toast(list.length === 1 ? t('sk.beeped.one', { name: list[0].name }) : t('sk.beeped.many', { n: list.length }), { icon: 'vibrate' });
      ctx.log('beep', list.length === 1 ? t('sk.ev.beep', { name: list[0].name }) : t('sk.ev.beepMany', { n: list.length }));
    },
    /** Karte auf einen Punkt – wechselt in den Tab „Karte“ */
    focus(pos, zoom = 17) {
      pendingFocus = { pos, zoom };
      tabs.open('map');
    },
    fitGroup: () => fitGroup(),
    showKid(chip) {
      const p = ctx.live.get(chip);
      if (p) ctx.focus([p.lat, p.lng]);
      markers.get(chip)?.getElement()?.classList.add('is-selected');
      setTimeout(() => markers.get(chip)?.getElement()?.classList.remove('is-selected'), 2400);
    },
    openGroup(chip) {
      tabs.open('group');
      groupTab.expand(chip);
    },
    openSetup: () => openSetup(ctx, { onDone: kidsChanged }),
    openRescue: (kid) => openRescue(ctx, kid),
    setKids(next) {
      store.set({ kids: next });
      kidsChanged();
    },
    /** Kinder an einen Kollegen übergeben (registrierte Skischule) */
    async handOver(list, colleague) {
      const names = list.map((k) => k.name).join(', ');
      const ok = await confirmModal({
        title: t('sk.handover.title', { names, name: colleague.name }),
        text: t('sk.handover.text', { name: colleague.name }),
        ok: t('sk.handover.ok'), cancel: t('cancel'),
      });
      if (!ok) return false;
      toast(t('sk.handover.waiting', { name: colleague.name }), { icon: 'clock' });
      const res = await api.handOverKids(course.id, colleague.id, list.map((k) => k.chip));
      if (!res.ok) {
        toast(t('sk.handover.failed'), { icon: 'alert' });
        return false;
      }
      const gone = new Set(list.map((k) => k.chip));
      const part = { ...store.get().part };
      gone.forEach((c) => delete part[c]);
      store.set({ part });
      ctx.setKids(kids().filter((k) => !gone.has(k.chip)));
      ctx.log('handover', t('sk.ev.handover', { names, name: colleague.name }));
      navigator.vibrate?.([30, 60, 30]);
      toast(t('sk.handover.done', { names, name: colleague.name }), { icon: 'check', ms: 5000 });
      return true;
    },
    setMeeting(place) {
      store.set({ meet: place ? { name: place.name, pos: place.pos } : null });
      drawMeeting();
      if (place) {
        ctx.log('meet', t('sk.ev.meet', { name: place.name }));
        toast(t('sk.meet.set', { name: place.name }), { icon: 'flag' });
      }
      courseTab.update(true);
    },
    endDay: () => endDay(),
    startTour: () => startTour(ctx, tourTargets()),
    refresh: () => refresh(true),
  };

  // --- Karte: Lehrer, Kreis, Kinder, Kollegen, Treffpunkt --------------------------------
  let meMk = null;
  const ring = L.circle(course.start, {
    radius: RADIUS, color: '#182650', weight: 2, dashArray: '5 7', fillColor: '#182650', fillOpacity: 0.05, interactive: false,
  }).addTo(map);
  const markers = new Map();
  const lines = L.layerGroup().addTo(map);
  const colleagueLayer = L.layerGroup();
  const colleagueMks = new Map();
  let meetMk = null;

  function drawMeeting() {
    meetMk?.remove();
    meetMk = null;
    const m = store.get().meet;
    if (m) meetMk = meetMarker(m.pos, `${t('meet.title')} · ${m.name}`).addTo(map);
  }
  drawMeeting();
  cleanups.push(() => meetMk?.remove());

  function drawKids() {
    const now = new Set(kids().map((k) => k.chip));
    for (const [chip, m] of markers) {
      if (!now.has(chip)) {
        m.remove();
        markers.delete(chip);
      }
    }
    for (const kid of kids()) {
      const p = ctx.live.get(kid.chip);
      if (!p) continue;
      let m = markers.get(kid.chip);
      if (!m) {
        m = kidMarker([p.lat, p.lng], kid).on('click', () => ctx.openGroup(kid.chip)).addTo(map);
        markers.set(kid.chip, m);
      }
      m.setLatLng([p.lat, p.lng]);
      const el = m.getElement();
      el?.classList.toggle('is-away', ctx.state(kid.chip) === 'away');
      el?.classList.toggle('is-part-b', ctx.part(kid.chip) === 'B');
    }
    // Wer zu weit weg ist: gestrichelte Linie vom Lehrer zum Kind
    lines.clearLayers();
    if (!ctx.teacher) return;
    for (const kid of kids()) {
      const p = ctx.live.get(kid.chip);
      if (!p || ctx.state(kid.chip) !== 'away') continue;
      L.polyline([[ctx.teacher.lat, ctx.teacher.lng], [p.lat, p.lng]], {
        color: '#e0242f', weight: 3, dashArray: '2 9', lineCap: 'round', interactive: false,
      }).addTo(lines);
    }
  }

  function drawColleagues() {
    for (const c of colleagues) {
      const p = ctx.others[c.id];
      if (!p) continue;
      let m = colleagueMks.get(c.id);
      if (!m) {
        m = L.marker([p.lat, p.lng], {
          icon: L.divIcon({
            className: 'sk-mk-colleague',
            // Kollegen: Skilehrer-Mütze im Quadrat – nie ein bunter Kreis wie die Teilnehmer
            html: `<span>${icon('cap').outerHTML}</span><b>${escapeHTML(c.name)}</b>`,
            iconSize: [30, 30], iconAnchor: [15, 15],
          }),
          zIndexOffset: 900, keyboard: false, title: `${c.name} · ${c.group}`,
        }).addTo(colleagueLayer);
        colleagueMks.set(c.id, m);
      }
      m.setLatLng([p.lat, p.lng]);
    }
  }
  ctx.showColleagues = (onOff) => {
    if (onOff) colleagueLayer.addTo(map);
    else colleagueLayer.remove();
    save('skColleaguesOnMap', onOff);
  };
  ctx.colleaguesShown = () => map.hasLayer(colleagueLayer);
  if (registered && load('skColleaguesOnMap', true)) colleagueLayer.addTo(map);

  function padding() {
    const bottom = (panes.map.querySelector('.sk-strip')?.offsetHeight || 0) + 36;
    return { paddingTopLeft: [36, 36], paddingBottomRight: [76, bottom] };
  }

  function fitGroup(animate = true) {
    if (tabs.current !== 'map') return;
    const pts = [...ctx.live.values()].map((p) => [p.lat, p.lng]);
    if (ctx.teacher) pts.push([ctx.teacher.lat, ctx.teacher.lng]);
    if (!pts.length) return;
    const opts = { ...padding(), maxZoom: 16.5 };
    if (animate) map.flyToBounds(L.latLngBounds(pts), { ...opts, duration: reducedMotion() ? 0 : 0.9 });
    else map.fitBounds(L.latLngBounds(pts), { ...opts, animate: false });
  }

  // --- Live: Lehrer + Kinder (Fake: Kinder fahren in der Spur des Lehrers) -----------------
  function kidsChanged() {
    // Der Fake-Server liest die Liste bei jedem Takt – also an Ort und Stelle tauschen
    const list = kids().map((k, i, all) => ({ ...k, drifter: config.fakeData && i === Math.min(2, all.length - 1) && all.length > 1 }));
    course.kids.splice(0, course.kids.length, ...list);
    const chips = new Set(list.map((k) => k.chip));
    for (const c of [...ctx.live.keys()]) if (!chips.has(c)) ctx.live.delete(c);
    for (const c of [...ctx.awaySince.keys()]) if (!chips.has(c)) ctx.awaySince.delete(c);
    if (ready) refresh(true);
  }
  let ready = false; // Tabs stehen erst weiter unten
  kidsChanged();

  let fitted = false;
  let lastTrack = null;
  let watching = null;
  function startWatching() {
    const fakeSchool = { ...(school || {}), groups: { ...(school?.groups || {}), [course.id]: course } };
    watching = api.watchCourse(fakeSchool, course.id, ({ teacher, kids: positions, others }) => {
      ctx.teacher = teacher;
      ctx.others = others || {};
      const tp = [teacher.lat, teacher.lng];
      if (!meMk) meMk = meMarker(tp, (session.name || '')[0]).addTo(map);
      else meMk.setLatLng(tp);
      ring.setLatLng(tp);

      // Eigene Strecke (nur für „Ihr Kurstag“)
      if (!store.get().endedAt && (!lastTrack || geoDistance(lastTrack, tp) > 15)) {
        store.track(tp, lastTrack ? geoDistance(lastTrack, tp) / 1000 : 0);
        lastTrack = tp;
      }

      for (const p of positions) {
        ctx.live.set(p.chip, p);
        const ref = ctx.anchor(p.chip) || tp;
        const out = geoDistance([p.lat, p.lng], ref) > course.radius;
        if (out && !ctx.awaySince.has(p.chip)) ctx.awaySince.set(p.chip, Date.now());
        if (!out) ctx.awaySince.delete(p.chip);
      }
      if (!ready) return;
      checkAway();
      drawKids();
      if (registered) drawColleagues();
      refresh(false);
      if (!fitted && positions.length && tabs.current === 'map') {
        fitted = true;
        fitGroup(false);
      }
    });
  }
  startWatching();
  cleanups.push(() => watching?.());

  // --- Zu weit weg: Lehrer-Chip vibriert, Meldung oben -------------------------------------
  let shownAway = new Set();
  const alertEls = new Map();
  function checkAway() {
    const away = kids().filter((k) => ctx.state(k.chip) === 'away');
    const ids = new Set(away.map((k) => k.chip));
    const fresh = away.filter((k) => !shownAway.has(k.chip));
    if (fresh.length) {
      buzzTeacher();
      fresh.forEach((k) => ctx.log('away', t('sk.ev.away', { name: k.name, dist: distance(ctx.distTo(k.chip) || 0) })));
    }
    for (const chip of shownAway) {
      if (ids.has(chip)) continue;
      const kid = kids().find((k) => k.chip === chip);
      if (kid) {
        ctx.log('back', t('sk.ev.back', { name: kid.name }));
        toast(t('sk.back', { name: kid.name }), { icon: 'check' });
      }
    }
    shownAway = ids;
    renderAwayAlert(away);
  }

  let buzzTimer = 0;
  /** Der Chip des Lehrers vibriert (echt: Signal an seinen Chip) – in der App wackelt der Chip-Knopf */
  function buzzTeacher() {
    api.signalChips([session.chip]);
    navigator.vibrate?.([200, 100, 200]);
    menuBtn.classList.remove('is-buzz');
    void menuBtn.offsetWidth;
    menuBtn.classList.add('is-buzz');
    clearTimeout(buzzTimer);
    buzzTimer = setTimeout(() => menuBtn.classList.remove('is-buzz'), 900);
  }

  function renderAwayAlert(away) {
    const el = alertEls.get('away');
    if (!away.length) {
      el?.remove();
      alertEls.delete('away');
      page.classList.remove('has-alert');
      return;
    }
    const far = away.map((k) => ({ k, d: ctx.distTo(k.chip) || 0, p: ctx.live.get(k.chip) })).sort((a, b) => b.d - a.d)[0];
    const text = t('sk.away.where', { dist: distance(far.d), dir: ctx.dir(far.k.chip), place: ctx.where(far.p) });
    const title = away.length > 1 ? t('sk.away.many', { name: far.k.name, n: away.length - 1 }) : t('sk.away.one', { name: far.k.name });
    if (el && el.dataset.key === `${away.map((k) => k.chip)}`) {
      el.querySelector('strong').textContent = title;
      el.querySelector('small').textContent = text;
      return;
    }
    el?.remove();
    const box = h('div', { class: 'sk-alert', role: 'alert', 'data-key': `${away.map((k) => k.chip)}` },
      h('span', { class: 'sk-alert-dot', style: { '--c': far.k.color } }, far.k.name[0]),
      h('span', { class: 'sk-alert-text' }, h('strong', {}, title), h('small', { class: 'num' }, text)),
      h('span', { class: 'sk-alert-actions' },
        h('button', { class: 'sk-alert-btn is-main', type: 'button', onclick: () => ctx.signal(away) }, icon('vibrate'), h('span', {}, t('sk.beep'))),
        h('button', { class: 'sk-alert-btn is-icon', type: 'button', 'aria-label': t('sk.show'), title: t('sk.show'), onclick: () => ctx.showKid(far.k.chip) }, icon('locate'))));
    alertSlot.append(box);
    alertEls.set('away', box);
    page.classList.add('has-alert');
  }

  // Pistenrettung gerufen: rote Leiste bleibt, bis der Lehrer „Hilfe ist da“ drückt
  ctx.showSOS = (name) => {
    alertEls.get('sos')?.remove();
    const box = h('div', { class: 'sk-alert is-sos', role: 'alert' },
      h('span', { class: 'sk-alert-live' }, h('i'), 'SOS'),
      h('span', { class: 'sk-alert-text' }, h('strong', {}, t('sk.sos.title', { name })), h('small', {}, t('sk.sos.coming'))),
      h('span', { class: 'sk-alert-actions' },
        h('button', {
          class: 'sk-alert-btn', type: 'button',
          onclick: () => {
            box.remove();
            alertEls.delete('sos');
            store.set({ sos: null });
            ctx.log('sos', t('sk.ev.sosDone', { name }));
          },
        }, icon('check'), h('span', {}, t('sk.sos.done')))));
    alertSlot.prepend(box);
    page.classList.add('has-sos');
    alertEls.set('sos', box);
    store.set({ sos: { name, at: Date.now() } });
  };
  if (store.get().sos) ctx.showSOS(store.get().sos.name);

  // --- Kopf ------------------------------------------------------------------------------
  function renderTop() {
    const list = kids();
    const total = list.length;
    const missing = list.filter((k) => ctx.state(k.chip) === 'away').length;
    const here = total - missing;
    countBox.classList.toggle('is-missing', missing > 0);
    countBox.classList.toggle('is-empty', total === 0);
    countLabel.textContent = total === 0 ? t('sk.top.empty') : missing ? t('sk.top.missing', { n: missing }) : t('sk.top.all');
    replace(countValue, String(here), h('small', {}, `/${total}`));
    countBox.setAttribute('aria-label', t('sk.top.aria', { n: here, total, who: ctx.who(total) }));
    tabs.badge('group', missing > 0);

    // Wetter steht immer da – ohne Daten mit Strich statt zu verschwinden
    if (!weather) {
      replace(weatherBtn, h('span', { class: 'pill-label' }, t('tab.weather')), h('span', { class: 'pill-row' }, h('span', { class: 'num' }, '–')));
      weatherBtn.disabled = true;
      return;
    }
    const top = mountainStation(weather);
    replace(weatherBtn, 
      h('span', { class: 'pill-label' }, t(`cond.${top.condition}`)),
      h('span', { class: 'pill-row' }, icon(top.condition), h('span', { class: 'num' }, temp(top.temp))));
    weatherBtn.setAttribute('aria-label', `${t('weather.title')}: ${temp(top.temp)}, ${t(`cond.${top.condition}`)}`);
  }

  const weatherBody = h('section', { class: 'sheet-pane' });
  const weatherPanel = weather ? mountWeather(weatherBody, weather) : null;
  cleanups.push(() => weatherPanel?.destroy());
  let closeWeather = null;
  function openWeather() {
    closeWeather?.();
    closeWeather = infoModal({
      from: weatherBtn, body: weatherBody, label: t('tab.weather'), closeLabel: t('close'),
      onClose: () => { closeWeather = null; },
    });
  }
  cleanups.push(() => closeWeather?.());

  // --- Chip-Knopf + Menü (wie bei den Gästen) ----------------------------------------------
  function renderChip() {
    const bat = ctx.teacher?.battery ?? 84;
    menuBtn.classList.toggle('is-low', bat <= 20);
    replace(menuBtn, 
      h('span', { class: 'bat', style: { '--lvl': String(bat / 100) }, 'aria-hidden': 'true' }),
      icon('maximize', 'pill-more'));
    menuBtn.setAttribute('aria-label', t('top.chipAria', { bat }));
  }

  function renderMenu() {
    const bat = ctx.teacher?.battery ?? 84;
    const left = Math.max(0, (todayAt('24:00') - clockNow()) / 60000);
    replace(menu, 
      h('div', { class: 'menu-head' },
        h('strong', {}, t('sk.menu.title')),
        h('button', { class: 'menu-close x-btn', 'aria-label': t('close'), onclick: (e) => { e.stopPropagation(); closeMenu(); menuBtn.focus(); } }, icon('close'))),
      h('div', { class: 'menu-chip' },
        h('span', { class: 'menu-chip-art', 'aria-hidden': 'true' }),
        h('span', { class: 'menu-chip-text' },
          h('strong', { class: 'num' }, session.chip),
          h('small', {}, h('i', { class: 'menu-live' }), t('sk.menu.chipVibrates'))),
        h('span', { class: 'menu-chip-bat' },
          h('strong', { class: 'num' }, `${bat} %`),
          h('span', { class: 'menu-bat-bar' }, h('i', { style: { width: `${bat}%` } })))),
      h('div', { class: 'menu-access' },
        icon('clock'),
        h('span', {},
          h('strong', {}, t('top.accessFor', { name: session.name })),
          h('small', {}, `${registered ? school?.name || '' : t('sk.private')} · ${t('top.accessLeft', { h: Math.floor(left / 60), m: String(Math.floor(left % 60)).padStart(2, '0') })}`))),
      h('div', { class: 'menu-lang', role: 'group', 'aria-label': t('top.language') },
        ['de', 'en'].map((code) => h('button', {
          class: 'menu-lang-btn',
          'aria-pressed': String(getLang() === code),
          onclick: (e) => { e.stopPropagation(); if (getLang() !== code) toggleLang(); renderMenu(); },
        }, code === 'de' ? 'Deutsch' : 'English'))),
      h('button', { class: 'menu-item sk-menu-row', type: 'button', onclick: (e) => { e.stopPropagation(); closeMenu(); ctx.startTour(); } },
        icon('play'), h('span', {}, t('sk.menu.tour'))),
      h('button', { class: 'menu-item sk-menu-row', type: 'button', onclick: (e) => { e.stopPropagation(); closeMenu(); logout(); } },
        icon('logout'), h('span', {}, t('logout.ok'))));
  }

  const closeMenu = () => {
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    renderMenu();
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  const onDocClick = (e) => { if (!menu.contains(e.target)) closeMenu(); };
  document.addEventListener('click', onDocClick);
  cleanups.push(() => document.removeEventListener('click', onDocClick));

  // --- Tabs -------------------------------------------------------------------------------
  const groupTab = mountGroupTab(panes.group, ctx);
  const mapTab = mountMapTab(panes.map, ctx);
  const courseTab = mountCourseTab(panes.course, ctx);
  cleanups.push(() => groupTab.destroy(), () => mapTab.destroy(), () => courseTab.destroy());
  tabs.open('group');

  let lastStructure = '';
  function refresh(structure) {
    const key = `${kids().map((k) => `${k.chip}${ctx.part(k.chip)}`)}|${kind()}`;
    const full = structure || key !== lastStructure;
    lastStructure = key;
    renderTop();
    groupTab.update(full);
    mapTab.update(full);
    courseTab.update(full);
    if (full) renderChip();
  }

  // --- Tagesende ----------------------------------------------------------------------------
  let endView = null;
  async function endDay() {
    endView?.destroy();
    endView = showCourseEnd(page, ctx, {
      onLogout: logout,
      onReset: config.fakeData ? () => { store.reset(); location.reload(); } : null,
    });
  }
  cleanups.push(() => endView?.destroy());

  async function logout() {
    closeMenu();
    const ok = await confirmModal({ title: t('logout.title'), text: t('sk.logout.text'), ok: t('logout.ok'), cancel: t('cancel') });
    if (!ok) return;
    endSession();
    go('login');
  }

  // --- Start: Kinder hinzufügen → „Kurze Einführung?“ -----------------------------------------
  const tourTargets = () => ({
    count: countBox, counter: panes.group.querySelector('.sk-count-btn'), rescue: rescueBtn,
    tabs: tabBar, chip: menuBtn,
  });

  async function firstSteps() {
    if (store.get().endedAt) return endDay();
    // Nach jedem Login (und wenn noch niemand drin ist): „Ihre Gruppe“ – benennen, Leute hinzufügen, los
    const fresh = sessionStorage.getItem('skFreshLogin');
    sessionStorage.removeItem('skFreshLogin');
    if (fresh || !kids().length) await openSetup(ctx, { first: !kids().length, onDone: kidsChanged });
    tabs.open('group');
    // Einmal pro Kurstag fragen (nicht nur beim allerersten Login auf diesem Handy)
    if (!store.get().tourAsked) {
      store.set({ tourAsked: true });
      await new Promise((r) => setTimeout(r, 400));
      if (await offerTour()) await startTour(ctx, tourTargets());
    }
  }

  cleanups.push(on('lang', () => {
    translate(page);
    drawMeeting();
    refresh(true);
  }));
  translate(page);
  ready = true;
  refresh(true);
  const clock = setInterval(() => courseTab.update(false), 30000);
  cleanups.push(() => clearInterval(clock));
  firstSteps();

  return () => {
    cleanups.forEach((fn) => fn());
    map.remove();
  };
}

const escapeHTML = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
