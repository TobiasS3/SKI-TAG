// Skischul-Büro (normale Skischule, z. B. Element3): alle Gruppen live auf der Karte,
// Schüler einteilen und zwischen Gruppen wechseln, Chips und Ladestationen im Blick.
//
// Normale Skischulen bekommen Chips + Ladestationen und behalten sie. Darum gibt es hier einen Bestand
// (am Berg / lädt / frei / vermisst) statt einer Ausleihe wie bei den Privatlehrern.
//
// Tabs: Gruppen (live, Kinder je Gruppe), Schüler (suchen, neu anlegen, Gruppe/Chip ändern), Chips (Bestand).

import { h, reducedMotion, isWide } from '../../js/utils/dom.js';
import { t, translate } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { endSession } from '../../js/core/session.js';
import { go } from '../../js/core/router.js';
import { api } from '../../js/services/api.js';
import { loadSkimap, chipPlace } from '../../js/services/slopes.js';
import { createMap, limitToArea } from '../../js/map/map.js';
import { drawSkimap } from '../../js/map/layers.js';
import { alarmMarker } from '../../js/map/markers.js';
import { icon, iconHTML } from '../../js/components/icons.js';
import { createSheet } from '../../js/components/panel.js';
import { createUserMenu } from '../../js/components/user-menu.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { pickGroup } from '../../js/components/pick-group.js';
import { mountGroups } from './groups-panel.js';
import { mountStudents } from './students-panel.js';
import { mountChips } from './chips-panel.js';

export async function mountOffice(root, session) {
  const cleanups = [];

  // --- Gerüst -------------------------------------------------------------------------
  const mapEl = h('div', { class: 'map' });
  const label = h('span', { class: 'top-left-label', 'data-i18n': 'office.title' });
  const value = h('span', { class: 'num top-left-value' });
  const countBox = h('button', { class: 'top-time school-count', onclick: () => sheet.open('groups') }, label, value);
  const sosBanner = h('div', { class: 'school-sos', hidden: true, role: 'alert' });

  const sheet = createSheet({
    openHeight: () => Math.min(innerHeight - (page.querySelector('.topbar')?.getBoundingClientRect().bottom || 80) - 72, 720),
    tabs: [
      { id: 'groups', label: 'office.tab.groups', icon: 'cap' },
      { id: 'students', label: 'office.tab.students', icon: 'users' },
      { id: 'chips', label: 'office.tab.chips', icon: 'battery', badge: true },
    ],
  });

  const fitBtn = h('button', { class: 'icon-btn style-btn', onclick: () => fitAll() }, icon('headcount'), h('span', { class: 'style-name', 'data-i18n': 'office.showAll' }));

  const menu = createUserMenu({
    initial: (session.name || '?')[0],
    head: () => [h('p', { class: 'menu-who' }, h('strong', {}, `${session.name} · ${t('office.title')}`), h('small', {}, ctx.school.name))],
    onLogout: logout,
  });

  const page = h('main', { class: 'ops school office' },
    mapEl,
    h('header', { class: 'topbar' },
      h('img', { class: 'top-logo', src: 'assets/images/logo.svg', alt: 'Ski Tag', width: 34, height: 34 }),
      countBox,
      h('span', { class: 'spacer' }),
      menu.el),
    sosBanner,
    h('div', { class: 'map-controls' }, fitBtn),
    sheet.el);
  root.append(page);
  cleanups.push(() => menu.destroy(), () => sheet.destroy());

  // --- Daten + Karte ----------------------------------------------------------------------
  const map = createMap(mapEl);
  const [skimap, school] = await Promise.all([loadSkimap(), api.getSchool(session.school)]);
  const area = limitToArea(map, skimap);
  const skiLayers = drawSkimap(map, skimap, {});
  cleanups.push(() => skiLayers.destroy());

  const ctx = {
    session, map, sheet, school,
    live: {},              // gruppe → { teacher, kids: [pos] }
    pos: new Map(),        // chip → letzte Position
    alarms: [],
    openGroup: null,       // aufgeklappte Gruppe im Tab „Gruppen“
    where: (p) => (p ? chipPlace(p) || t('ops.offPiste') : '–'),
    groupOf: (sid) => Object.entries(ctx.school.groups).find(([, g]) => g.kids.some((k) => k.student === sid))?.[0],
    students: () => Object.entries(ctx.school.groups).flatMap(([gid, g]) => g.kids.map((k) => ({ ...k, group: gid }))),
    focus(pos, zoom = 16) {
      map.flyToBounds(L.latLngBounds([pos, pos]), { ...mapPadding(), maxZoom: zoom, duration: reducedMotion() ? 0 : 0.9 });
    },
    showGroup(gid) {
      const g = ctx.live[gid];
      if (!g) return;
      const pts = [[g.teacher.lat, g.teacher.lng], ...g.kids.map((p) => [p.lat, p.lng])];
      map.flyToBounds(L.latLngBounds(pts), { ...mapPadding(), maxZoom: 16.5, duration: reducedMotion() ? 0 : 0.9 });
    },
    async move(kid) {
      const from = ctx.groupOf(kid.student);
      const to = await pickGroup({ school: ctx.school, current: from, kid });
      if (!to) return;
      const res = await api.moveStudent(kid.student, to);
      if (!res.ok) return toast(res.error || t('error.generic'), { icon: 'alert' });
      toast(t('school.moved', { name: kid.name, group: ctx.school.groups[to].name }), { icon: 'check', ms: 4000 });
    },
  };

  function mapPadding() {
    const desktop = isWide();
    const top = page.querySelector('.topbar').getBoundingClientRect().bottom + 8;
    const bottom = desktop ? 8 : sheet.visibleHeight() + 8;
    return { paddingTopLeft: [(desktop ? 452 : 0) + 40, top + 30], paddingBottomRight: [40, bottom + 30] };
  }

  function fitAll() {
    const pts = Object.values(ctx.live).flatMap((g) => [[g.teacher.lat, g.teacher.lng], ...g.kids.map((p) => [p.lat, p.lng])]);
    if (pts.length) map.flyToBounds(L.latLngBounds(pts), { ...mapPadding(), maxZoom: 15, duration: reducedMotion() ? 0 : 0.9 });
  }

  // --- Karte: Lehrer als Gruppen-Abzeichen, Kinder als kleine Punkte in der Gruppenfarbe ------
  const teacherMarkers = new Map();
  const dotLayer = L.layerGroup().addTo(map);
  const dots = new Map();

  function draw() {
    const seen = new Set();
    for (const [gid, live] of Object.entries(ctx.live)) {
      const g = ctx.school.groups[gid];
      if (!g) continue;
      let m = teacherMarkers.get(gid);
      if (!m) {
        m = L.marker([live.teacher.lat, live.teacher.lng], {
          icon: L.divIcon({
            className: 'mk-group',
            html: `<span style="--c:${g.color}">${iconHTML('cap')}</span><b>${escapeHTML(g.name)} · ${escapeHTML(g.teacher)}</b>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          }),
          zIndexOffset: 900,
        }).on('click', () => {
          ctx.openGroup = gid;
          sheet.open('groups');
          groups.update(true);
          ctx.showGroup(gid);
        }).addTo(map);
        teacherMarkers.set(gid, m);
      }
      m.setLatLng([live.teacher.lat, live.teacher.lng]);
      for (const p of live.kids) {
        seen.add(p.chip);
        let d = dots.get(p.chip);
        if (!d) {
          d = L.circleMarker([p.lat, p.lng], { radius: 5, weight: 2, color: '#fff', fillOpacity: 1, interactive: false }).addTo(dotLayer);
          dots.set(p.chip, d);
        }
        d.setLatLng([p.lat, p.lng]);
        d.setStyle({ fillColor: g.color });
      }
    }
    for (const [chip, d] of dots) {
      if (!seen.has(chip)) {
        d.remove();
        dots.delete(chip);
      }
    }
  }

  // --- Live ---------------------------------------------------------------------------------
  let first = true;
  cleanups.push(api.watchSchoolLive(school, (all) => {
    ctx.live = all;
    for (const g of Object.values(all)) for (const p of g.kids) ctx.pos.set(p.chip, p);
    draw();
    renderTop();
    groups.update(false);
    students.update(false);
    if (first) {
      first = false;
      fitAll();
    }
  }));

  cleanups.push(api.watchSchool(session.school, (fresh) => {
    if (!fresh) return;
    ctx.school = fresh;
    groups.update(true);
    students.update(true);
    chips.update(true);
    renderTop();
  }));

  // SOS am Chip eines Schülers → Banner (die Pistenrettung kümmert sich, das Büro weiß Bescheid)
  const alarmLayer = L.layerGroup().addTo(map);
  cleanups.push(api.watchAlarms(({ alarms }) => {
    const chipsOfSchool = new Set(ctx.students().map((k) => k.chip));
    ctx.alarms = alarms.filter((a) => chipsOfSchool.has(a.chip) && a.status !== 'done');
    alarmLayer.clearLayers();
    ctx.alarms.forEach((a) => alarmMarker(a, a.type === 'search' ? t('ops.search') : 'SOS').addTo(alarmLayer));
    const a = ctx.alarms.find((x) => x.type === 'sos') || ctx.alarms[0];
    sosBanner.hidden = !a;
    if (a) {
      const kid = ctx.students().find((k) => k.chip === a.chip);
      const g = ctx.school.groups[kid.group];
      sosBanner.classList.toggle('is-search', a.type === 'search');
      sosBanner.replaceChildren(
        h('span', { class: 'school-sos-live' }, h('i'), a.type === 'sos' ? 'SOS' : t('ops.search')),
        h('span', { class: 'away-text' },
          h('strong', {}, `${kid.name} · ${g.name}`),
          h('small', {}, t(`school.alarm.${a.type}.${a.status}`))),
        h('button', { class: 'away-btn', onclick: () => ctx.focus(a.pos, 16) }, icon('locate'), h('span', {}, t('school.show'))));
    }
    groups.update(false);
  }));

  // --- Kopfleiste ------------------------------------------------------------------------------
  function renderTop() {
    const all = ctx.students();
    const onHill = all.filter((k) => ctx.pos.has(k.chip)).length;
    value.replaceChildren(String(onHill), h('small', {}, ` ${t('office.onHill', { n: Object.keys(ctx.school.groups).length })}`));
    countBox.setAttribute('aria-label', t('office.aria.count', { n: onHill, groups: Object.keys(ctx.school.groups).length }));
  }

  // --- Tabs ---------------------------------------------------------------------------------
  const groups = mountGroups(sheet.body('groups'), ctx);
  const students = mountStudents(sheet.body('students'), ctx);
  const chips = mountChips(sheet.body('chips'), ctx);
  cleanups.push(() => groups.destroy(), () => students.destroy(), () => chips.destroy());

  async function logout() {
    const ok = await confirmModal({ title: t('logout.title'), text: t('office.logout.text'), ok: t('logout.ok'), cancel: t('cancel') });
    if (!ok) return;
    endSession();
    go('login');
  }

  cleanups.push(on('sheet:expanded', () => setTimeout(() => map.invalidateSize(), 650)));
  cleanups.push(on('lang', () => {
    translate(page);
    renderTop();
    groups.update(true);
    students.update(true);
    chips.update(true);
  }));
  translate(page);
  renderTop();
  sheet.open('groups');

  setTimeout(() => {
    if (first) map.flyToBounds(area.main, { ...mapPadding(), duration: reducedMotion() ? 0 : 0.9 });
  }, 150);

  return () => {
    cleanups.forEach((fn) => fn());
    map.remove();
  };
}

const escapeHTML = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
