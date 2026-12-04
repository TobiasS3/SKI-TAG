// Eltern & Schüler: Wo ist mein Kind, ist es bei der Gruppe, wann ist Abholung, was schreibt der Lehrer?
// Login mit dem Code vom Skischul-Büro und dem Vornamen des Kindes. Ältere Schüler nutzen denselben Code.
//
// Bewusst ruhig: keine Alarme zum Auslösen, kein Anpiepsen – das macht der Lehrer. Bei einem SOS am Chip
// sehen die Eltern, dass die Pistenrettung Bescheid weiß. Wechselt das Kind die Gruppe, zieht die Ansicht mit.

import { h, replace, reducedMotion, isWide } from '../../js/utils/dom.js';
import { t, translate } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { endSession } from '../../js/core/session.js';
import { go } from '../../js/core/router.js';
import { api } from '../../js/services/api.js';
import { loadSkimap, chipPlace } from '../../js/services/slopes.js';
import { createMap, limitToArea } from '../../js/map/map.js';
import { drawSkimap } from '../../js/map/layers.js';
import { kidMarker } from '../../js/map/markers.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { distance, duration } from '../../js/utils/format.js';
import { todayAt, clock, now as clockNow } from '../../js/utils/time.js';
import { load, save } from '../../js/core/storage.js';
import { icon, iconHTML } from '../../js/components/icons.js';
import { createSheet } from '../../js/components/panel.js';
import { createUserMenu } from '../../js/components/user-menu.js';
import { confirmModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';

const KIND_ICON = { meet: 'flag', lift: 'gondola', ski: 'piste', hut: 'hut' };

export async function mountParent(root, session) {
  const cleanups = [];

  const mapEl = h('div', { class: 'map' });
  const nameLabel = h('span', { class: 'top-left-label' });
  const stateValue = h('span', { class: 'pa-state' });
  const kidBox = h('button', { class: 'top-time school-count pa-kid', onclick: () => focusKid() }, nameLabel, stateValue);
  const pickupBtn = h('button', { class: 'pill pill-pickup', onclick: () => sheet.open('today') });
  const sosBanner = h('div', { class: 'school-sos', hidden: true, role: 'alert' });

  const sheet = createSheet({
    openHeight: () => Math.min(innerHeight - (page.querySelector('.topbar')?.getBoundingClientRect().bottom || 80) - 72, 640),
    tabs: [
      { id: 'today', label: 'parent.tab.today', icon: 'today' },
      { id: 'messages', label: 'parent.tab.messages', icon: 'message', badge: true },
    ],
  });

  const menu = createUserMenu({
    initial: (session.name || '?')[0],
    head: () => [h('p', { class: 'menu-who' }, h('strong', {}, t('parent.who', { name: session.name })), h('small', {}, data?.school.name || ''))],
    items: () => [
      ...(data?.group.phone ? [['phone', t('parent.callTeacher', { name: data.group.teacher }), () => call(data.group.phone)]] : []),
      ['phone', t('school.callOffice'), () => call(data.school.phone)],
    ],
    onLogout: logout,
  });

  const locateBtn = h('button', { class: 'icon-btn locate-btn is-on', 'data-i18n-label': 'map.locate', onclick: () => focusKid() }, icon('locate'));

  const page = h('main', { class: 'ops school parent' },
    mapEl,
    h('header', { class: 'topbar' },
      h('img', { class: 'top-logo', src: 'assets/images/logo.svg', alt: 'Ski Tag', width: 34, height: 34 }),
      kidBox,
      h('span', { class: 'spacer' }),
      pickupBtn,
      menu.el),
    sosBanner,
    h('div', { class: 'map-controls' }, locateBtn),
    sheet.el);
  root.append(page);
  cleanups.push(() => menu.destroy(), () => sheet.destroy());

  const map = createMap(mapEl);
  const [skimap, first] = await Promise.all([loadSkimap(), api.getStudent(session.student)]);
  let data = first;
  limitToArea(map, skimap);
  const skiLayers = drawSkimap(map, skimap, {});
  cleanups.push(() => skiLayers.destroy());

  if (!data) {
    replace(sheet.body('today'), h('p', { class: 'ops-foot' }, t('parent.gone')));
    return () => {
      cleanups.forEach((fn) => fn());
      map.remove();
    };
  }

  // --- Karte: Kind, Lehrer, Kreis „bei der Gruppe“ ---------------------------------------------
  let kidMk = null;
  let teacherMk = null;
  let kidPos = null;
  let teacherPos = null;
  let alarm = null;
  let following = true;
  map.on('dragstart', () => {
    following = false;
    locateBtn.classList.remove('is-on');
  });
  const ring = L.circle([0, 0], { radius: 150, color: '#2f6dff', weight: 2, dashArray: '6 8', fillColor: '#2f6dff', fillOpacity: 0.05, interactive: false });

  function mapPadding() {
    const desktop = isWide();
    const top = page.querySelector('.topbar').getBoundingClientRect().bottom + 8;
    const bottom = desktop ? 8 : sheet.visibleHeight() + 8;
    return { paddingTopLeft: [(desktop ? 452 : 0) + 40, top + 30], paddingBottomRight: [40, bottom + 30] };
  }

  function focusKid() {
    following = true;
    locateBtn.classList.add('is-on');
    const pts = [kidPos, teacherPos].filter(Boolean).map((p) => [p.lat, p.lng]);
    if (pts.length) map.flyToBounds(L.latLngBounds(pts), { ...mapPadding(), maxZoom: 16, duration: reducedMotion() ? 0 : 0.9 });
  }

  const near = () => kidPos && teacherPos && geoDistance([kidPos.lat, kidPos.lng], [teacherPos.lat, teacherPos.lng]) <= (data.group.radius || 150);

  let firstFix = true;
  cleanups.push(api.watchStudent(data.school.id, session.student, ({ kid, teacher, groupId, messages: msgs }) => {
    // Gruppe gewechselt oder neue Nachricht → Details neu laden
    const lastAt = (list) => list?.[list.length - 1]?.at ?? 0;
    if ((groupId && groupId !== data.groupId) || (msgs && lastAt(msgs) !== lastAt(data.messages))) refresh();
    kidPos = kid;
    teacherPos = teacher;
    if (kid) {
      if (!kidMk) kidMk = kidMarker([kid.lat, kid.lng], { name: data.name, color: data.color }).addTo(map);
      kidMk.setLatLng([kid.lat, kid.lng]);
    }
    if (teacher) {
      if (!teacherMk) {
        teacherMk = L.marker([teacher.lat, teacher.lng], { icon: groupIcon(), zIndexOffset: 800 }).addTo(map);
        ring.addTo(map);
      }
      teacherMk.setLatLng([teacher.lat, teacher.lng]);
      ring.setLatLng([teacher.lat, teacher.lng]);
    }
    renderTop();
    today.live();
    if (firstFix && kid) {
      firstFix = false;
      focusKid();
    } else if (following && kid && !map.getBounds().pad(-0.25).contains([kid.lat, kid.lng])) {
      map.panTo([kid.lat, kid.lng], { animate: !reducedMotion() });
    }
  }));

  const groupIcon = () => L.divIcon({
    className: 'mk-group',
    html: `<span style="--c:${data.group.color}">${iconHTML('cap')}</span><b>${escapeHTML(data.group.teacher)}</b>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });

  let refreshing = false;
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    const fresh = await api.getStudent(session.student).finally(() => { refreshing = false; });
    if (!fresh) return;
    const moved = fresh.groupId !== data.groupId;
    const newMsgs = (fresh.messages.at(-1)?.at ?? 0) > (data.messages.at(-1)?.at ?? 0);
    data = fresh;
    if (moved) {
      teacherMk?.setIcon(groupIcon());
      ring.setRadius(data.group.radius || 150);
      toast(t('parent.moved', { name: data.name, group: data.group.name, teacher: data.group.teacher }), { icon: 'users', ms: 6000 });
    }
    if (newMsgs) {
      const m = data.messages[data.messages.length - 1];
      toast(`${m.by ? `${m.by}: ` : ''}${m.text}`, { icon: 'message', ms: 6000 });
      navigator.vibrate?.(40);
    }
    today.build();
    messages.build();
    renderTop();
  }
  cleanups.push(api.watchSchool(data.school.id, refresh));

  // SOS oder Suche am Chip des Kindes
  cleanups.push(api.watchAlarms(({ alarms }) => {
    alarm = alarms.find((a) => a.chip === data.chip && a.status !== 'done') || null;
    sosBanner.hidden = !alarm;
    if (!alarm) return;
    sosBanner.classList.toggle('is-search', alarm.type === 'search');
    sosBanner.replaceChildren(
      h('span', { class: 'school-sos-live' }, h('i'), alarm.type === 'sos' ? 'SOS' : t('ops.search')),
      h('span', { class: 'away-text' },
        h('strong', {}, t(`parent.alarm.${alarm.type}`, { name: data.name })),
        h('small', {}, t(`school.alarm.${alarm.type}.${alarm.status}`))),
      data.group.phone ? h('a', { class: 'away-btn', href: `tel:${data.group.phone.replace(/\s/g, '')}` }, icon('phone'), h('span', {}, data.group.teacher)) : null);
  }));

  // --- Kopfleiste ---------------------------------------------------------------------------
  function renderTop() {
    nameLabel.textContent = data.name;
    const ok = near();
    // Ohne Lehrer-Position (z. B. Lehrer-Chip ohne Empfang) nichts behaupten – nur „unterwegs“
    stateValue.textContent = !kidPos ? t('ops.chips.noSignal') : !teacherPos ? t('parent.onHill') : ok ? t('parent.withGroup') : t('parent.apart');
    kidBox.classList.toggle('is-open', !!ok);
    kidBox.classList.toggle('is-missing', !!kidPos && !!teacherPos && !ok);
    const left = (todayAt(data.group.pickup.time) - clockNow()) / 60000;
    pickupBtn.replaceChildren(icon('clock'),
      left > 0
        ? h('span', { class: 'num' }, left >= 60 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : `${Math.ceil(left)}′`)
        : h('span', {}, t('school.pickup.now')));
    pickupBtn.setAttribute('aria-label', t('school.pickup.aria', { time: data.group.pickup.time, place: data.group.pickup.place }));
    pickupBtn.classList.toggle('is-soon', left > 0 && left < 30);
  }

  // --- Tab „Heute“ ----------------------------------------------------------------------------
  const today = (() => {
    const el = sheet.body('today');
    let live = [];
    function build() {
      live = [];
      const g = data.group;
      const doing = h('small', {});
      const where = h('strong', {});
      const bat = h('span', { class: 'kid-bat num' });
      live.push(() => {
        where.textContent = kidPos ? chipPlace(kidPos) || t('ops.offPiste') : t('ops.chips.noSignal');
        const d = kidPos && teacherPos ? geoDistance([kidPos.lat, kidPos.lng], [teacherPos.lat, teacherPos.lng]) : null;
        doing.textContent = !kidPos ? '' : `${kidPos.kind === 'lift' ? t('school.kid.lift') : kidPos.speed > 1 ? t('school.kid.skiing') : t('school.kid.standing')}`
          + (d != null ? ` · ${t('parent.toTeacher', { dist: distance(d), name: g.teacher })}` : '');
        bat.textContent = kidPos ? `${kidPos.battery}%` : '';
      });
      const now = clockNow();
      let current = -1;
      (g.plan || []).forEach((p, i) => {
        if (todayAt(p.time) <= now) current = i;
      });
      const left = (todayAt(g.pickup.time) - now) / 1000;
      replace(el,
        h('section', { class: 'pa-card', style: { '--c': data.color } },
          h('span', { class: 'kid-avatar' }, data.name[0]),
          h('span', { class: 'kid-text' }, where, doing),
          bat),
        h('section', { class: 'sc-head' },
          h('span', { class: 'sc-badge', style: { '--c': g.color } }, icon('cap')),
          h('span', { class: 'sc-text' }, h('strong', {}, g.name), h('small', {}, `${g.level} · ${t('parent.teacher', { name: g.teacher })}`)),
          g.phone ? h('a', { class: 'team-call', href: `tel:${g.phone.replace(/\s/g, '')}`, 'aria-label': t('parent.callTeacher', { name: g.teacher }) }, icon('phone')) : null),
        h('section', { class: `pickup${left < 30 * 60 && left > 0 ? ' is-soon' : ''}` },
          h('span', { class: 'pickup-icon' }, icon('flag')),
          h('span', { class: 'pickup-text' }, h('small', {}, t('school.pickup.title')), h('strong', {}, `${g.pickup.time} · ${g.pickup.place}`)),
          h('span', { class: 'pickup-left num' }, left > 0 ? duration(left) : t('school.pickup.now'))),
        g.plan?.length ? [h('h3', { class: 'ops-h' }, t('school.plan')), h('ol', { class: 'plan' }, g.plan.map((p, i) => h('li', {
          class: `plan-item ${i < current ? 'is-past' : i === current ? 'is-now' : 'is-next'}`,
        },
        h('span', { class: 'plan-time num' }, p.time),
        h('span', { class: 'plan-dot' }, icon(KIND_ICON[p.kind] || 'clock')),
        h('span', { class: 'plan-text' }, h('strong', {}, p.text), i === current ? h('small', {}, t('school.plan.now')) : null))))] : null,
        data.note ? h('p', { class: `kid-note${/allerg/i.test(data.note) ? ' is-medical' : ''}` }, icon('alert'), t('parent.note', { note: data.note })) : null,
        h('section', { class: 'sc-help' },
          h('span', { class: 'sc-help-icon' }, icon('shield')),
          h('span', {}, h('strong', {}, t('parent.help.title')), h('small', {}, t('parent.help.text'))),
          h('a', { class: 'btn btn-danger btn-small', href: 'tel:140' }, icon('phone'), '140')));
      run();
    }
    const run = () => live.forEach((fn) => fn());
    return { build, live: run };
  })();

  // --- Tab „Nachrichten“ -------------------------------------------------------------------------
  const seenKey = `parent-seen-${session.student}`;
  const messages = (() => {
    const el = sheet.body('messages');
    function build() {
      const list = data.messages.slice().reverse();
      const seen = load(seenKey, 0);
      sheet.badge('messages', data.messages.some((m) => m.at > seen));
      replace(el, list.length
        ? h('ol', { class: 'pa-msgs' }, list.map((m) => h('li', { class: `pa-msg${m.at > seen ? ' is-new' : ''}` },
          h('span', { class: 'pa-msg-icon' }, icon('message')),
          h('span', {}, h('small', {}, `${m.time || clock(new Date(m.at))} · ${m.by || data.group.teacher}`), h('p', {}, m.text)))))
        : h('section', { class: 'loan-empty' }, icon('message'), h('strong', {}, t('parent.msgs.none')), h('small', {}, t('parent.msgs.noneText', { name: data.group.teacher }))));
    }
    return { build };
  })();
  cleanups.push(on('sheet:tab', (id) => {
    if (id !== 'messages') return;
    save(seenKey, Date.now());
    sheet.badge('messages', false);
  }));

  function call(phone) {
    location.href = `tel:${phone.replace(/\s/g, '')}`;
  }

  async function logout() {
    const ok = await confirmModal({ title: t('logout.title'), text: t('parent.logout.text'), ok: t('logout.ok'), cancel: t('cancel') });
    if (!ok) return;
    endSession();
    go('login');
  }

  cleanups.push(on('sheet:expanded', () => setTimeout(() => map.invalidateSize(), 650)));
  cleanups.push(on('lang', () => {
    translate(page);
    today.build();
    messages.build();
    renderTop();
  }));
  const timer = setInterval(() => {
    renderTop();
  }, 30000);
  cleanups.push(() => clearInterval(timer));
  translate(page);
  today.build();
  messages.build();
  renderTop();
  sheet.open('today');

  return () => {
    cleanups.forEach((fn) => fn());
    map.remove();
  };
}

const escapeHTML = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
