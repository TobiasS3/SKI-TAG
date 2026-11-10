// Tab „Kurs“ für Skikurs-Teilnehmer (Erwachsene mit Handy). Der Rest der Gast-App bleibt (Mein Tag, Route, SOS).
// Was man im Kurs wirklich wissen will:
//   1. Mein Kurs        Gruppe, Lehrer (anrufen)
//   2. Jetzt / Nächstes Tagesplan als ein Satz: wo, wann, wie lange noch
//   3. Wo ist die Gruppe?  Abstand + Richtung zum Lehrer, „Auf der Karte“ – der Lehrer steht als Mütze auf der Karte
//   4. Bescheid geben   Komme später · Bin hinterher · Heute nicht dabei → kommt beim Lehrer an
//   5. Nachrichten      vom Lehrer
//   6. Mein Fortschritt Lernstufen, vom Lehrer abgehakt
//   7. Tagesplan        aufklappbar

import { h, replace, reducedMotion } from '../../js/utils/dom.js';
import { t, getLang } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { chipPlace } from '../../js/services/slopes.js';
import { distance as geoDistance, bearing, compass } from '../../js/map/geo.js';
import { distance, duration } from '../../js/utils/format.js';
import { clock, todayAt, now as clockNow } from '../../js/utils/time.js';
import { icon, iconHTML } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';

const KIND_ICON = { meet: 'flag', lift: 'gondola', ski: 'piste', hut: 'hut' };
const STATES = ['late', 'behind', 'absent'];

export async function mountCourseTab(el, ctx) {
  const { school: schoolId, group: groupId } = ctx.session.course;
  const school = await api.getSchool(schoolId);
  const g = school && { ...school.groups[groupId], id: groupId };
  if (!g) {
    replace(el, h('p', { class: 'muted' }, t('course.none')));
    return { destroy() {} };
  }
  const chip = ctx.session.chip;
  const me = g.kids.find((k) => k.chip === chip) || { name: ctx.session.name, level: g.levels?.[0] };
  let info = { checkin: {}, handover: {}, progress: {}, status: {}, msgs: [] };
  let teacher = null;
  let teacherMk = null;
  const live = [];

  // Lehrer auf der Karte: Mütze in Gruppenfarbe mit Namen
  function drawTeacher() {
    if (!teacher) return;
    const pos = [teacher.lat, teacher.lng];
    if (!teacherMk) {
      teacherMk = L.marker(pos, {
        icon: L.divIcon({
          className: 'mk-group mk-teacher',
          html: `<span style="--c:${safeColor(g.color)}">${iconHTML('cap')}</span><b>${escapeHTML(g.teacher)} · ${escapeHTML(g.name)}</b>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
        zIndexOffset: 800,
      }).on('click', () => ctx.sheet.select('course')).addTo(ctx.map);
    } else {
      teacherMk.setLatLng(pos);
    }
  }

  function showGroup() {
    if (!teacher) return;
    const pts = [[teacher.lat, teacher.lng]];
    if (ctx.me.pos) pts.push(ctx.me.pos);
    ctx.sheet.collapse?.();
    ctx.map.flyToBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 16, duration: reducedMotion() ? 0 : 0.9 });
  }

  function render() {
    live.length = 0;
    replace(el, head(), now(), where(), tell(), messages(), progress(), plan());
    tick();
  }

  // --- 1. Mein Kurs ------------------------------------------------------------------------------
  function head() {
    return h('section', { class: 'crs-head', style: { '--c': g.color } },
      h('span', { class: 'crs-cap' }, icon('cap')),
      h('span', { class: 'crs-title' },
        h('small', {}, t('course.mine')),
        h('strong', {}, g.name),
        h('span', {}, t('course.with', { teacher: g.teacher, level: g.level }))),
      g.phone ? h('a', { class: 'crs-call', href: `tel:${g.phone.replace(/\s/g, '')}`, 'aria-label': t('course.call', { name: g.teacher }) }, icon('phone')) : null);
  }

  // --- 2. Jetzt / Nächstes ----------------------------------------------------------------------
  function now() {
    const box = h('section', { class: 'crs-now' });
    live.push(() => {
      const t0 = clockNow();
      const list = g.plan || [];
      let cur = -1;
      list.forEach((p, i) => {
        if (todayAt(p.time) <= t0) cur = i;
      });
      const next = list[cur + 1];
      const end = (todayAt(g.pickup.time) - t0) / 1000;
      replace(box,
        cur < 0 && next
          ? h('div', { class: 'crs-next is-meet' },
            h('small', {}, t('course.meet')),
            h('strong', {}, `${next.time} · ${next.text.replace(/^Treffpunkt\s*/, '')}`),
            h('b', { class: 'num' }, t('course.in', { time: duration((todayAt(next.time) - t0) / 1000) })))
          : h('div', { class: 'crs-next' },
            h('small', {}, t('course.now')),
            h('strong', {}, list[cur]?.text || '–'),
            next ? h('span', {}, t('course.then', { time: next.time, text: next.text })) : null),
        h('p', { class: 'crs-end num' }, icon('flag'), end > 0 ? t('course.end', { time: g.pickup.time, left: duration(end) }) : t('course.over')));
    });
    return box;
  }

  // --- 3. Wo ist die Gruppe? ------------------------------------------------------------------------
  function where() {
    const big = h('strong', { class: 'num' });
    const sub = h('small', {});
    const card = h('button', { class: 'crs-where', onclick: showGroup },
      h('span', { class: 'crs-where-icon' }, icon('headcount')),
      h('span', { class: 'crs-where-text' }, h('small', {}, t('course.where')), big, sub),
      h('span', { class: 'crs-where-go' }, icon('locate'), t('course.showMap')));
    live.push(() => {
      if (!teacher || !ctx.me.pos) {
        big.textContent = '…';
        sub.textContent = t('course.locating');
        return;
      }
      const tp = [teacher.lat, teacher.lng];
      const d = geoDistance(ctx.me.pos, tp);
      const near = d <= (g.radius || 150);
      card.classList.toggle('is-near', near);
      big.textContent = near ? t('course.withGroup') : `${distance(d)} ${compass(bearing(ctx.me.pos, tp), getLang())}`;
      sub.textContent = t('course.teacherAt', { name: g.teacher, place: chipPlace(teacher) || t('ops.offPiste') });
    });
    return card;
  }

  // --- 4. Bescheid geben ---------------------------------------------------------------------------
  function tell() {
    const st = info.status[chip];
    if (st) {
      return h('section', { class: 'crs-tell is-sent' },
        h('span', { class: 'crs-tell-icon' }, icon('check')),
        h('span', { class: 'crs-tell-text' },
          h('strong', {}, t(`course.status.${st.state}`)),
          h('small', {}, t('course.sent', { name: g.teacher, time: clock(new Date(st.at)) }))),
        h('button', { class: 'crs-undo', onclick: () => setStatus(null) }, t('course.undo')));
    }
    return h('section', { class: 'crs-tell' },
      h('h3', { class: 'ops-h' }, t('course.tell', { name: g.teacher })),
      h('div', { class: 'crs-tell-opts' }, STATES.map((s) => h('button', { class: `crs-opt is-${s}`, onclick: () => setStatus(s) },
        icon(s === 'late' ? 'clock' : s === 'behind' ? 'flag' : 'close'),
        h('span', {}, h('strong', {}, t(`course.status.${s}`)), h('small', {}, t(`course.status.${s}.hint`)))))));
  }

  async function setStatus(state) {
    await api.courseAction(groupId, 'status', {
      chip, name: me.name, state,
      text: state ? t(`course.status.${state}.msg`) : t('course.status.back.msg'),
    });
    toast(state ? t('course.toast', { name: g.teacher }) : t('course.toastBack'), { icon: 'message' });
  }

  // --- 5. Nachrichten vom Lehrer --------------------------------------------------------------------
  function messages() {
    const list = info.msgs.filter((m) => m.from === 'teacher').slice(-4).reverse();
    if (!list.length) return null;
    return h('section', { class: 'crs-msgs' },
      h('h3', { class: 'ops-h' }, t('course.msgs', { name: g.teacher })),
      h('ol', {}, list.map((m) => h('li', {}, h('span', { class: 'num' }, clock(new Date(m.at))), h('p', {}, m.text)))));
  }

  // --- 6. Fortschritt --------------------------------------------------------------------------------
  function progress() {
    const levels = g.levels || [];
    if (!levels.length) return null;
    const lvl = info.progress[chip] ?? Math.max(0, levels.indexOf(me.level));
    return h('section', { class: 'crs-prog' },
      h('h3', { class: 'ops-h' }, t('course.progress')),
      h('ol', { class: 'crs-steps', style: { '--n': levels.length } }, levels.map((name, i) => h('li', {
        class: i < lvl ? 'is-done' : i === lvl ? 'is-now' : '',
      }, h('i', { 'aria-hidden': 'true' }, i < lvl ? icon('check') : String(i + 1)), h('span', {}, name)))),
      h('p', { class: 'ops-foot' }, t('course.progressHint', { name: g.teacher })));
  }

  // --- 7. Tagesplan -----------------------------------------------------------------------------------
  function plan() {
    const list = g.plan || [];
    if (!list.length) return null;
    const t0 = clockNow();
    return h('details', { class: 'crs-plan' },
      h('summary', {}, t('school.plan'), icon('chevron')),
      h('ol', { class: 'plan' }, list.map((p) => h('li', { class: `plan-item ${todayAt(p.time) <= t0 ? 'is-past' : 'is-next'}` },
        h('span', { class: 'plan-time num' }, p.time),
        h('span', { class: 'plan-dot' }, icon(KIND_ICON[p.kind] || 'clock')),
        h('span', { class: 'plan-text' }, h('strong', {}, p.text))))));
  }

  const tick = () => live.forEach((fn) => fn());

  render();
  const stopInfo = api.watchCourseInfo(g, (next) => {
    const before = info.msgs.filter((m) => m.from === 'teacher').length;
    info = next;
    const after = info.msgs.filter((m) => m.from === 'teacher');
    if (before && after.length > before) {
      navigator.vibrate?.([80, 60, 80]);
      toast(`${g.teacher}: ${after[after.length - 1].text}`, { icon: 'message', ms: 7000 });
    }
    render();
  });
  const stopLive = api.watchCourse(school, groupId, ({ teacher: tp }) => {
    teacher = tp;
    drawTeacher();
    tick();
  });

  return {
    destroy() {
      stopInfo();
      stopLive();
      teacherMk?.remove();
    },
  };
}

/** Farbe aus den Daten nur als #rrggbb ins HTML – sonst könnte dort Code landen */
const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#5f6c8c');
const escapeHTML = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
