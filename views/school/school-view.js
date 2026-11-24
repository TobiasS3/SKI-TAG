// Skischul-Ansicht für Skilehrer: die eigene Kursgruppe live – jeder Teilnehmer trägt einen Chip.
// Kinderkurs (Eltern, Übergabe) oder Erwachsenenkurs (Teilnehmer haben die App: „Kurs“-Tab in der Gast-Ansicht).
//
// 10.11. abends neu geordnet (Nutzer: „schwach“, Karte voller Lift-Schilder, drei Tabs, die sich überschneiden):
//   Kopf      Gruppe · „5 von 5 da“ (groß) · Zeit bis Kursende · Menü
//   Jetzt     der Tag führt durch: morgens Anwesenheit abhaken → am Ende Übergabe an die Eltern (course-panel.js)
//   Liste     jeder Teilnehmer mit Abstand und was er gerade tut; antippen = Details, anpiepsen, Pistenrettung
//   Unten     [Karte]  [Alle anpiepsen]
//   Menü      Nachricht, Tagesplan, andere Gruppen, Anwesenheitsliste, Büro anrufen
// Die Karte kommt nur auf Knopfdruck – im Vollbild, nur die eigene Gruppe, gleich nah dran.
//
// Kein Notruf aus Versehen: Hängt ein Kind hinten, wird es zuerst nur angepiepst (Vibration am Chip).
// Erst wenn das nicht hilft, kann die Bergbahn um eine Suche gebeten werden.

import { h, reducedMotion, slideIn } from '../../js/utils/dom.js';
import { t, translate, getLang } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { endSession } from '../../js/core/session.js';
import { go } from '../../js/core/router.js';
import { api } from '../../js/services/api.js';
import { loadSkimap, chipPlace } from '../../js/services/slopes.js';
import { createMap } from '../../js/map/map.js';
import { drawSkimap } from '../../js/map/layers.js';
import { meMarker, kidMarker, alarmMarker } from '../../js/map/markers.js';
import { distance as geoDistance, bearing, compass } from '../../js/map/geo.js';
import { distance } from '../../js/utils/format.js';
import { todayAt, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { createUserMenu } from '../../js/components/user-menu.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { mountKids } from './kids-panel.js';
import { mountCourse } from './course-panel.js';
import { mountSchoolPanel } from './school-panel.js';

const AWAY_AFTER_S = 6; // so lange außerhalb des Kreises, bis das Kind als „hängt hinten“ gilt

export async function mountSchool(root, session) {
  const cleanups = [];

  // --- Gerüst -------------------------------------------------------------------
  const mapEl = h('div', { class: 'map' });
  const groupLabel = h('span', { class: 'sl-group' });
  const countValue = h('strong', { class: 'sl-count' });
  const pickupBtn = h('button', { class: 'sl-time', onclick: () => openSub('plan') });

  const awayBanner = h('div', { class: 'away-banner', hidden: true, role: 'status', 'aria-live': 'polite' });
  const sosBanner = h('div', { class: 'school-sos', hidden: true, role: 'alert' });

  const menu = createUserMenu({
    initial: (session.name || '?')[0],
    head: () => [
      h('p', { class: 'menu-who' }, h('strong', {}, `${session.name} · ${ctx.group.name}`), h('small', {}, ctx.school.name)),
    ],
    items: () => [
      ['message', t(ctx.group.adult ? 'school.msg.titleAdults' : 'school.msg.title'), () => openSub('msg')],
      ['clock', t('school.plan'), () => openSub('plan')],
      ['cap', t('school.menu.groups'), () => openSub('school')],
      ['download', t('school.attendance'), () => course.exportList()],
      ['phone', t('school.callOffice'), () => { location.href = `tel:${ctx.school.phone.replace(/\s/g, '')}`; }],
    ],
    onLogout: logout,
  });

  // Inhalt: „Jetzt“ (Anwesenheit / Übergabe) + Teilnehmer
  const nowEl = h('div', { class: 'sl-now' });
  const kidsEl = h('div', { class: 'sl-kids' });
  const list = h('div', { class: 'sl-body' }, nowEl, kidsEl);

  // Unterseiten aus dem Menü: Zurück + Titel + Inhalt
  const subs = {};
  const subTitle = h('h2', {});
  const subBody = h('div', { class: 'sl-sub-body' });
  const subPage = h('section', { class: 'sl-sub', hidden: true },
    h('header', { class: 'sl-sub-head' },
      h('button', { class: 'sl-back', onclick: () => closeSub() }, icon('back'), h('span', {}, t('route.back'))),
      subTitle),
    subBody);

  const bar = h('div', { class: 'sl-bar' },
    h('button', { class: 'sl-btn', onclick: () => showMap() }, icon('map'), h('span', { 'data-i18n': 'school.map' })),
    h('button', { class: 'sl-btn is-main', onclick: () => gather() }, icon('vibrate'), h('span', { 'data-i18n': 'school.gather' })));

  // Karte (nur auf Knopfdruck)
  const mapBack = h('button', { class: 'sl-back sl-map-back', onclick: () => hideMap() }, icon('back'), h('span', { 'data-i18n': 'school.list' }));
  const groupBtn = h('button', { class: 'icon-btn sl-map-fit', 'data-i18n-label': 'school.showGroup', onclick: () => fitGroup() }, icon('headcount'));

  const head = h('header', { class: 'sl-head' },
    h('div', { class: 'sl-head-text' }, groupLabel, countValue),
    pickupBtn,
    menu.el);

  const page = h('main', { class: 'school sl' },
    h('div', { class: 'sl-map' }, mapEl, mapBack, groupBtn),
    head,
    awayBanner,
    sosBanner,
    list,
    subPage,
    bar,
  );
  root.append(page);
  cleanups.push(() => menu.destroy());

  // --- Daten + Karte --------------------------------------------------------------
  const map = createMap(mapEl, { painted: true }); // gemalte Winterkarte wie beim Gast
  const [skimap, school] = await Promise.all([loadSkimap(), api.getSchool(session.school)]);
  const group = { ...school.groups[session.group], id: session.group };

  const ctx = {
    session, page, map, skimap, school, group,
    groupId: session.group,
    kids: group.kids,
    live: new Map(),       // chip → letzte Position
    teacher: null,         // eigene Position
    others: {},            // andere Gruppen: id → Position des Lehrers
    away: new Map(),       // chip → seit wann außerhalb (ms)
    alarms: [],
    selected: null,
    headcounts: [],        // { at, present, total, missing: [Namen] } – für die Anwesenheitsliste
    course: { checkin: {}, handover: {}, progress: {}, status: {}, msgs: [] }, // Kurstag (mit den Schülern geteilt)
    distTo: (chip) => {
      const p = ctx.live.get(chip);
      return p && ctx.teacher ? geoDistance([p.lat, p.lng], [ctx.teacher.lat, ctx.teacher.lng]) : null;
    },
    isAway: (chip) => ctx.away.has(chip) && Date.now() - ctx.away.get(chip) > AWAY_AFTER_S * 1000,
    where: (p) => (p ? chipPlace(p) || t('ops.offPiste') : '–'),
    /** Auf der Karte zeigen (öffnet die Karte) */
    focus(pos, zoom = 16.5) {
      showMap(false);
      requestAnimationFrame(() => map.flyToBounds(L.latLngBounds([pos, pos]), { ...mapPadding(), maxZoom: zoom, duration: reducedMotion() ? 0 : 0.9 }));
    },
    /** Teilnehmer in der Liste aufklappen */
    selectKid: (chip) => {
      ctx.selected = chip;
      hideMap();
      closeSub();
      kidsPanel.update(true);
      drawKids();
      requestAnimationFrame(() => kidsEl.querySelector('.kid.is-open')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }));
    },
    signal: async (chips) => {
      await api.signalChips(chips);
      navigator.vibrate?.(60);
    },
    requestSearch: (kid) => requestSearch(kid),
    callRescue: (kid) => callRescue(kid),
    setLevel: (kid, level) => api.courseAction(ctx.groupId, 'progress', { chip: kid.chip, level }),
  };

  const mapPadding = () => ({ paddingTopLeft: [40, 110], paddingBottomRight: [40, 120] });

  // Ruhig wie bei der Bergbahn: keine Hütten, keine Orte
  const skiLayers = drawSkimap(map, skimap, { refined: true, noHuts: true });
  cleanups.push(() => skiLayers.destroy());

  // --- Karte auf / zu -----------------------------------------------------------------------
  let mapMode = false;
  function showMap(fit = true) {
    if (!mapMode) {
      mapMode = true;
      page.classList.add('is-map');
      slideIn(page.querySelector('.sl-map'), 1);
    }
    requestAnimationFrame(() => {
      map.invalidateSize();
      if (fit) fitGroup(false);
    });
  }
  function hideMap() {
    if (!mapMode) return;
    mapMode = false;
    page.classList.remove('is-map');
  }

  /** Lehrer + alle Kinder ins Bild – nah dran, nicht das ganze Gebiet */
  function fitGroup(animate = true) {
    const pts = [...ctx.live.values()].map((p) => [p.lat, p.lng]);
    if (ctx.teacher) pts.push([ctx.teacher.lat, ctx.teacher.lng]);
    if (!pts.length) return;
    const opts = { ...mapPadding(), maxZoom: 16.5 };
    if (animate) map.flyToBounds(L.latLngBounds(pts), { ...opts, duration: reducedMotion() ? 0 : 0.9 });
    else map.fitBounds(L.latLngBounds(pts), { ...opts, animate: false });
  }

  // --- Unterseiten ------------------------------------------------------------------------
  function openSub(id) {
    hideMap();
    const s = subs[id];
    subTitle.textContent = t(s.title());
    subBody.replaceChildren(s.el);
    s.show?.();
    const was = !subPage.hidden;
    subPage.hidden = false;
    page.classList.add('has-sub');
    subPage.scrollTop = 0;
    if (!was) slideIn(subPage, 1);
  }
  function closeSub() {
    subPage.hidden = true;
    page.classList.remove('has-sub');
  }

  // --- Lehrer, Kreis, Kinder (nur die eigene Gruppe) ------------------------------------------
  let meMk = null;
  const ring = L.circle(group.start, {
    radius: group.radius, color: '#2f6dff', weight: 2, dashArray: '6 8', fillColor: '#2f6dff', fillOpacity: 0.06, interactive: false,
  }).addTo(map);
  const kidMarkers = new Map();
  const kidLines = L.layerGroup().addTo(map);

  function drawKids() {
    for (const kid of ctx.kids) {
      const p = ctx.live.get(kid.chip);
      if (!p) continue;
      let m = kidMarkers.get(kid.chip);
      if (!m) {
        m = kidMarker([p.lat, p.lng], kid).on('click', () => ctx.selectKid(kid.chip)).addTo(map);
        kidMarkers.set(kid.chip, m);
      }
      m.setLatLng([p.lat, p.lng]);
      const el = m.getElement();
      el?.classList.toggle('is-away', ctx.isAway(kid.chip));
      el?.classList.toggle('is-selected', ctx.selected === kid.chip);
    }
    // Wer weit weg ist: gestrichelte Linie vom Lehrer zum Kind
    kidLines.clearLayers();
    if (!ctx.teacher) return;
    for (const kid of ctx.kids) {
      const p = ctx.live.get(kid.chip);
      if (!p || !ctx.isAway(kid.chip)) continue;
      L.polyline([[ctx.teacher.lat, ctx.teacher.lng], [p.lat, p.lng]], {
        color: '#ff8a00', weight: 3, dashArray: '2 9', lineCap: 'round', interactive: false,
      }).addTo(kidLines);
    }
  }

  // --- Live-Daten ------------------------------------------------------------------------
  let lastAwayKey = '';
  let lastNearKey = null;
  cleanups.push(api.watchCourse(school, session.group, ({ teacher, kids, others }) => {
    ctx.teacher = teacher;
    ctx.others = others;
    const tp = [teacher.lat, teacher.lng];
    if (!meMk) meMk = meMarker(tp, (session.name || '')[0]).addTo(map);
    else meMk.setLatLng(tp);
    ring.setLatLng(tp);

    for (const p of kids) {
      ctx.live.set(p.chip, p);
      const out = geoDistance([p.lat, p.lng], tp) > group.radius;
      if (out && !ctx.away.has(p.chip)) ctx.away.set(p.chip, Date.now());
      if (!out) ctx.away.delete(p.chip);
    }
    const awayKids = ctx.kids.filter((k) => ctx.isAway(k.chip));
    ring.setStyle(awayKids.length
      ? { color: '#ff8a00', fillColor: '#ff8a00', fillOpacity: 0.08 }
      : { color: '#2f6dff', fillColor: '#2f6dff', fillOpacity: 0.06 });

    // Neu abgehängt → Vibration + Banner
    const key = awayKids.map((k) => k.chip).join();
    if (key !== lastAwayKey) {
      if (awayKids.some((k) => !lastAwayKey.includes(k.chip))) navigator.vibrate?.([200, 100, 200]);
      lastAwayKey = key;
      kidsPanel.update(true);
    }
    renderAway(awayKids);
    // Anwesenheit: „Alle mit Chip in der Nähe abhaken“ hängt davon ab, wer gerade im Kreis ist
    const nearKey = ctx.kids.filter((k) => !ctx.isAway(k.chip)).map((k) => k.chip).join();
    if (nearKey !== lastNearKey) {
      lastNearKey = nearKey;
      course.update();
    }
    drawKids();
    renderTop();
    kidsPanel.update(false);
    schoolPanel.update();
    // Mitfahren: auf der Karte nur nachführen, wenn jemand aus dem Bild zu fahren droht
    if (mapMode) {
      const pts = L.latLngBounds([tp, ...kids.map((p) => [p.lat, p.lng])]);
      if (!map.getBounds().pad(-0.2).contains(pts)) map.fitBounds(pts, { ...mapPadding(), maxZoom: 16.5, animate: true, duration: 0.8 });
    }
  }));

  // SOS am Chip eines Kindes, eigene Suchaufträge
  const alarmLayer = L.layerGroup().addTo(map);
  cleanups.push(api.watchAlarms(({ alarms }) => {
    const chips = new Set(ctx.kids.map((k) => k.chip));
    ctx.alarms = alarms.filter((a) => chips.has(a.chip) && a.status !== 'done');
    alarmLayer.clearLayers();
    ctx.alarms.forEach((a) => alarmMarker(a, a.type === 'search' ? t('ops.search') : 'SOS').addTo(alarmLayer));
    renderSOS();
    kidsPanel.update(false);
  }));

  // --- Banner -----------------------------------------------------------------------------
  function renderAway(awayKids) {
    awayBanner.hidden = !awayKids.length;
    page.classList.toggle('has-away', awayKids.length > 0);
    if (!awayKids.length) return;
    const far = awayKids
      .map((k) => ({ k, d: ctx.distTo(k.chip), p: ctx.live.get(k.chip) }))
      .sort((a, b) => b.d - a.d)[0];
    const dir = compass(bearing([ctx.teacher.lat, ctx.teacher.lng], [far.p.lat, far.p.lng]), getLang());
    awayBanner.replaceChildren(
      h('span', { class: 'away-icon' }, icon('alert')),
      h('span', { class: 'away-text' },
        h('strong', {}, awayKids.length > 1
          ? t('school.away.many', { name: far.k.name, n: awayKids.length - 1 })
          : t('school.away.one', { name: far.k.name })),
        h('small', {}, t('school.away.where', { dist: distance(far.d), dir, place: ctx.where(far.p) }))),
      h('button', { class: 'away-btn', onclick: () => beep(awayKids) }, icon('vibrate'), h('span', {}, t('school.beep'))),
      h('button', { class: 'away-btn is-quiet', 'aria-label': t('school.show'), onclick: () => ctx.focus([far.p.lat, far.p.lng]) }, icon('locate')));
  }

  function renderSOS() {
    const a = ctx.alarms.find((x) => x.type === 'sos');
    sosBanner.hidden = !a;
    if (!a) return;
    const kid = ctx.kids.find((k) => k.chip === a.chip);
    sosBanner.replaceChildren(
      h('span', { class: 'school-sos-live' }, h('i'), 'SOS'),
      h('span', { class: 'away-text' },
        h('strong', {}, t('school.sos.title', { name: kid.name })),
        h('small', {}, a.status === 'new' ? t('school.sos.new') : t('school.sos.coming'))),
      h('button', { class: 'away-btn', onclick: () => ctx.selectKid(kid.chip) }, icon('chevron'), h('span', {}, t('ops.bar.open'))));
  }

  async function beep(kids) {
    await ctx.signal(kids.map((k) => k.chip));
    toast(kids.length > 1 ? t('school.beeped.many', { n: kids.length }) : t('school.beeped', { name: kids[0].name }), { icon: 'vibrate' });
  }

  async function gather() {
    await ctx.signal(ctx.kids.map((k) => k.chip));
    toast(t('school.gathered'), { icon: 'vibrate' });
  }

  /** Unfall: Pistenrettung für dieses Kind / diesen Teilnehmer rufen – wie ein SOS vom Chip */
  async function callRescue(kid) {
    const ok = await confirmModal({
      title: t('school.rescue.title', { name: kid.name }), text: t('school.rescue.text'),
      ok: t('school.rescue.ok'), cancel: t('cancel'), danger: true,
    });
    if (!ok) return;
    const p = ctx.live.get(kid.chip);
    await api.sendSOS(kid.chip, p ? [p.lat, p.lng] : group.start);
    toast(t('school.rescue.sent'), { icon: 'siren', ms: 6000 });
  }

  async function requestSearch(kid) {
    const ok = await confirmModal({
      title: t('school.search.title', { name: kid.name }), text: t('school.search.text'),
      ok: t('school.search.ok'), cancel: t('cancel'),
    });
    if (!ok) return;
    const p = ctx.live.get(kid.chip);
    await api.requestSearch({
      chip: kid.chip, name: kid.name, pos: [p.lat, p.lng], by: `${session.name} (${group.name})`,
      phone: group.phone || school.phone, battery: p.battery,
    });
    toast(t('school.search.sent'), { icon: 'search', ms: 5000 });
  }

  // --- Kopf ---------------------------------------------------------------------------------
  function renderTop() {
    const total = ctx.kids.length;
    const near = ctx.kids.filter((k) => ctx.live.has(k.chip) && !ctx.isAway(k.chip)).length;
    groupLabel.textContent = group.name;
    countValue.textContent = near === total ? t('school.head.all', { n: total }) : t('school.head.some', { n: near, total });
    head.classList.toggle('is-missing', near < total);
    countValue.setAttribute('aria-label', t('school.aria.count', { n: near, total }));

    const left = (todayAt(group.pickup.time) - clockNow()) / 60000;
    const txt = left > 0
      ? (left >= 60 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} h` : `${Math.ceil(left)} min`)
      : t('school.pickup.now');
    pickupBtn.replaceChildren(h('small', {}, t(group.adult ? 'school.head.end' : 'school.head.pickup')), h('b', { class: 'num' }, txt));
    pickupBtn.setAttribute('aria-label', t('school.pickup.aria', { time: group.pickup.time, place: group.pickup.place }));
    pickupBtn.classList.toggle('is-soon', left > 0 && left < 30);
  }

  // --- Inhalt -------------------------------------------------------------------------------
  const kidsPanel = mountKids(kidsEl, ctx);
  // Beim Abhaken am Morgen steht nur die Anwesenheit da – sonst stünden alle Namen doppelt
  const course = mountCourse(nowEl, ctx, { part: 'now', onPhase: (phase) => { kidsEl.hidden = phase === 'checkin'; } });
  const msgEl = h('div');
  const planEl = h('div');
  const schoolEl = h('div');
  const courseMsg = mountCourse(msgEl, ctx, { part: 'msg' });
  const coursePlan = mountCourse(planEl, ctx, { part: 'plan' });
  const schoolPanel = mountSchoolPanel(schoolEl, ctx);
  subs.msg = { el: msgEl, title: () => (group.adult ? 'school.msg.titleAdults' : 'school.msg.title'), show: () => courseMsg.update() };
  subs.plan = { el: planEl, title: () => 'school.plan', show: () => coursePlan.update() };
  subs.school = { el: schoolEl, title: () => 'school.menu.groups', show: () => schoolPanel.update(true) };
  cleanups.push(() => kidsPanel.destroy(), () => course.destroy(), () => courseMsg.destroy(), () => coursePlan.destroy(), () => schoolPanel.destroy());

  // Kurstag: Anwesenheit, Übergabe, Fortschritt, Meldungen der Teilnehmer („komme später“)
  let seenMsgs = null;
  cleanups.push(api.watchCourseInfo(group, (info) => {
    ctx.course = info;
    const fromStudents = info.msgs.filter((m) => m.from === 'student');
    if (seenMsgs != null && fromStudents.length > seenMsgs) {
      const m = fromStudents[fromStudents.length - 1];
      navigator.vibrate?.([120, 60, 120]);
      toast(`${m.name}: ${m.text}`, { icon: 'message', ms: 7000 });
    }
    seenMsgs = fromStudents.length;
    course.update();
    courseMsg.update();
    coursePlan.update();
    kidsPanel.update(true);
  }));

  const clockTimer = setInterval(renderTop, 30000);
  cleanups.push(() => clearInterval(clockTimer));

  async function logout() {
    const ok = await confirmModal({ title: t('logout.title'), text: t('school.logout.text'), ok: t('logout.ok'), cancel: t('cancel') });
    if (!ok) return;
    endSession();
    go('login');
  }

  cleanups.push(on('lang', () => {
    translate(page);
    renderTop();
    kidsPanel.update(true);
    course.update();
    schoolPanel.update(true);
  }));
  translate(page);
  renderTop();

  return () => {
    cleanups.forEach((fn) => fn());
    map.remove();
  };
}
