// Tab „Route“: Der Lehrer fährt eine Route vor, die Kinder fahren sie nach, die App zeigt, wer am genauesten war.
//
// Ablauf in vier Schritten (Server: skitag-software, server/src/routes.js):
//   1. „Aufnahme starten“  ab jetzt zählt die Spur des Lehrer-Chips
//   2. „Aufnahme beenden“  die Spur wird die Route (orange Linie auf der Karte)
//   3. „Nachfahren starten“ die Kinder fahren los, die Rangliste rechnet sich live
//   4. „Nachfahren beenden“ das Ergebnis bleibt stehen, „Nochmal“ startet einen neuen Durchgang
//
// Wertung: mittlere Abweichung zur Linie des Lehrers in Metern, kleiner ist besser. Wer abkürzt, verliert,
// weil der Server auch misst, wie weit die Linie des Lehrers von der Spur des Kindes weg ist.

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { on } from '../../js/core/events.js';
import { api } from '../../js/services/api.js';
import { distance, number } from '../../js/utils/format.js';
import { icon } from '../../js/components/icons.js';
import { toast } from '../../js/components/toast.js';
import { confirmModal } from '../../js/components/modal.js';

const ROUTE_COLOR = '#ff6a13'; // --sun: Routen sind in der App orange
const POLL_MS = 3000;

export function mountRoute(el, ctx) {
  let routes = [];        // Liste der Gruppe (ohne Linie)
  let current = null;     // gewählte Route mit Linie
  let picked = null;      // Kind, dessen Spur auf der Karte liegt (student)
  let busy = false;
  let timer = 0;
  let tabOpen = false;
  let lastFit = null;
  const nameInput = h('input', {
    class: 'ops-filter-input route-name', type: 'text', maxlength: 40,
    placeholder: t('route.name.placeholder'), 'aria-label': t('route.name'),
  });

  // --- Karte: Linie des Lehrers, Start und Ziel, gewählte Kinder-Spur ----------------------------
  const layer = L.layerGroup().addTo(ctx.map);
  function drawMap() {
    layer.clearLayers();
    if (!current || !(tabOpen || isLive(current))) return;
    const line = current.status === 'recording' ? current.sofar || [] : (current.line || []).map((p) => [p[0], p[1]]);
    if (line.length < 2) return;
    const res = shownRun()?.results.find((r) => r.student === picked);
    const faded = res?.path?.length > 1; // Kind gewählt: Linie des Lehrers tritt zurück, die Spur des Kindes liegt oben
    L.polyline(line, { pane: 'route', color: '#fff', weight: 9, opacity: faded ? 0.6 : 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(layer);
    L.polyline(line, { pane: 'route', color: ROUTE_COLOR, weight: 5, opacity: faded ? 0.45 : 1, lineCap: 'round', lineJoin: 'round', interactive: false, dashArray: current.status === 'recording' ? '1 9' : null }).addTo(layer);
    flag(line[0], 'S', 'is-start').addTo(layer);
    if (current.status !== 'recording') flag(line[line.length - 1], '', 'is-goal').addTo(layer);
    if (faded) {
      L.polyline(res.path, { pane: 'track', color: '#fff', weight: 8, opacity: 1, lineCap: 'round', interactive: false }).addTo(layer);
      L.polyline(res.path, { pane: 'track', color: res.color || '#2f6dff', weight: 4, opacity: 0.95, lineCap: 'round', interactive: false }).addTo(layer);
    }
    // Einmal ins Bild holen, wenn eine neue Route oder ein anderes Kind gewählt wurde
    const fitKey = `${current.id}:${current.status}:${picked}`;
    if (tabOpen && fitKey !== lastFit && current.status !== 'recording') {
      lastFit = fitKey;
      const pts = res?.path?.length ? [...line, ...res.path] : line;
      ctx.fitBounds(L.latLngBounds(pts), 17);
    }
  }
  const flag = (pos, text, cls) => L.marker(pos, {
    icon: L.divIcon({ className: `mk-route ${cls}`, html: `<span>${text}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
    interactive: false, zIndexOffset: 650,
  });

  const isLive = (r) => r && (r.status === 'recording' || r.runs?.some((x) => x.open));
  const shownRun = () => current?.runs?.[current.runs.length - 1] || null;

  // --- Daten ------------------------------------------------------------------------------------
  async function refresh() {
    routes = await api.listRoutes(ctx.groupId).catch(() => routes);
    const want = current?.id && routes.some((r) => r.id === current.id) ? current.id : routes[0]?.id;
    current = want ? await api.getRoute(want) : null;
    render();
    drawMap();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    // Nur nachfragen, solange etwas läuft (Aufnahme oder Nachfahren) und solange der Tab offen ist
    if (isLive(current) || tabOpen) timer = setTimeout(refresh, isLive(current) ? POLL_MS : POLL_MS * 5);
  }

  async function act(fn, okText) {
    if (busy) return;
    busy = true;
    render();
    const res = await fn();
    busy = false;
    if (!res?.ok) {
      toast(res?.error || t('error.generic'), { icon: 'alert', ms: 5000 });
      render();
      return;
    }
    if (res.id) current = res;
    if (okText) toast(okText, { icon: 'route' });
    navigator.vibrate?.(30);
    await refresh();
  }

  const startRecording = () => act(() => api.startRoute(ctx.session.school, ctx.groupId, nameInput.value.trim()), t('route.recording.started'));
  const stopRecording = async () => {
    await act(() => api.stopRoute(current.id), t('route.recording.done'));
    if (current?.status === 'ready') { ctx.sheet.collapse(); lastFit = null; setTimeout(drawMap, 350); }
  };
  const startRun = () => act(() => api.startRun(current.id), t('route.run.started'));
  const stopRun = () => act(() => api.stopRun(current.id, shownRun().id), t('route.run.done'));
  async function remove() {
    const ok = await confirmModal({ title: t('route.delete.title', { name: current.name }), text: t('route.delete.text'), ok: t('route.delete.ok'), cancel: t('cancel') });
    if (!ok) return;
    await api.deleteRoute(current.id);
    current = null;
    picked = null;
    refresh();
  }
  function newRoute() {
    current = null;
    picked = null;
    nameInput.value = '';
    render();
    drawMap();
  }
  async function open(id) {
    current = await api.getRoute(id);
    picked = null;
    render();
    drawMap();
    schedule();
  }

  // --- Ansicht ------------------------------------------------------------------------------------
  function render() {
    replace(el,
      current ? head() : intro(),
      current ? body() : null,
      history());
  }

  /** Noch keine Route gewählt: kurz erklären, Name, Aufnahme starten */
  function intro() {
    return h('section', { class: 'route-card' },
      h('div', { class: 'route-card-top' },
        h('span', { class: 'route-icon' }, icon('route')),
        h('span', { class: 'route-title' }, h('strong', {}, t('route.intro.title')), h('small', {}, t('route.intro.text')))),
      h('ol', { class: 'route-steps' },
        ['route.step.1', 'route.step.2', 'route.step.3'].map((k, i) => h('li', {}, h('b', { class: 'num' }, String(i + 1)), t(k)))),
      h('label', { class: 'route-label' }, t('route.name'), nameInput),
      h('button', { class: 'btn btn-sun btn-block', disabled: busy, onclick: startRecording }, icon('play'), t('route.recording.start')),
      ctx.group.teacherChip || ctx.session.chip ? null : h('p', { class: 'ops-foot' }, icon('alert'), t('route.noChip')));
  }

  /** Kopf der gewählten Route: Name, Zahlen, Hauptknopf je Zustand */
  function head() {
    const r = current;
    const run = shownRun();
    let state, button;
    if (r.status === 'recording') {
      const len = lengthOf(r.sofar || []);
      state = h('small', { class: 'route-live' }, h('i'), t('route.recording.live', { time: clockOf((Date.now() - r.startAt) / 1000), dist: distance(len) }));
      button = h('button', { class: 'btn btn-block', disabled: busy, onclick: stopRecording }, icon('stop'), t('route.recording.stop'));
    } else if (run?.open) {
      const done = run.results.filter((x) => x.state === 'finished').length;
      state = h('small', { class: 'route-live' }, h('i'), t('route.run.live', { done, n: run.results.length }));
      button = h('button', { class: 'btn btn-block', disabled: busy, onclick: stopRun }, icon('flag'), t('route.run.stop'));
    } else {
      state = h('small', {}, [distance(r.length || 0), r.drop ? t('route.drop', { m: r.drop }) : null, r.seconds ? clockOf(r.seconds) : null, r.teacher].filter(Boolean).join(' · '));
      button = h('button', { class: 'btn btn-sun btn-block', disabled: busy, onclick: startRun }, icon('play'), run ? t('route.run.again') : t('route.run.start'));
    }
    return h('section', { class: `route-card${r.status === 'recording' ? ' is-recording' : ''}` },
      h('div', { class: 'route-card-top' },
        h('span', { class: 'route-icon' }, icon('route')),
        h('span', { class: 'route-title' }, h('strong', {}, r.name), state)),
      r.status === 'recording' ? h('p', { class: 'route-hint' }, t('route.recording.hint')) : null,
      r.status === 'ready' && !run ? h('p', { class: 'route-hint' }, t('route.run.hint')) : null,
      button);
  }

  /** Rangliste des letzten Durchgangs */
  function body() {
    const run = shownRun();
    if (current.status !== 'ready' || !run) return null;
    const list = run.results;
    const top = list.filter((x) => x.state === 'finished').slice(0, 3);
    return h('div', {},
      h('h3', { class: 'ops-h' }, run.open ? t('route.rank.live') : t('route.rank.title', { n: current.runs.length })),
      !run.open && top.length ? podium(top) : null,
      list.length ? h('ol', { class: 'route-rank' }, list.map(row)) : h('p', { class: 'ops-foot' }, t('route.rank.empty')),
      h('p', { class: 'ops-foot' }, icon('alert'), t('route.rank.note')),
      run.open ? null : h('div', { class: 'route-tools' },
        h('button', { class: 'btn btn-quiet', onclick: newRoute }, icon('plus'), t('route.new')),
        h('button', { class: 'btn btn-quiet', onclick: remove }, icon('close'), t('route.delete'))));
  }

  function podium(top) {
    const order = [top[1], top[0], top[2]].filter(Boolean);
    return h('div', { class: 'route-podium' }, order.map((r) => h('button', {
      class: `podium p${r.place}${picked === r.student ? ' is-picked' : ''}`,
      style: { '--c': r.color || '#2f6dff' },
      onclick: () => pick(r.student),
    },
    h('span', { class: 'kid-avatar' }, r.name[0]),
    h('strong', {}, r.name),
    h('small', { class: 'num' }, metres(r.deviation)),
    h('span', { class: 'podium-step num' }, String(r.place)))));
  }

  function row(r) {
    let right, sub;
    if (r.state === 'finished') {
      right = h('span', { class: 'rank-value num' }, metres(r.deviation));
      sub = t('route.rank.sub', { corridor: r.corridor, time: clockOf(r.seconds) });
    } else if (r.state === 'riding') {
      right = h('span', { class: 'rank-bar', style: { '--p': r.progress } }, h('i'));
      sub = t('route.rank.riding', { p: Math.round(r.progress * 100) });
    } else {
      right = h('span', { class: 'rank-wait' }, '–');
      sub = t('route.rank.waiting');
    }
    return h('li', {
      class: `rank-row is-${r.state}${picked === r.student ? ' is-picked' : ''}`,
      style: { '--c': r.color || '#2f6dff' },
    }, h('button', { class: 'rank-btn', disabled: !r.path?.length, onclick: () => pick(r.student) },
      h('span', { class: `rank-place num${r.place && r.place <= 3 ? ` is-${r.place}` : ''}` }, r.place ? String(r.place) : ''),
      h('span', { class: 'kid-avatar' }, r.name[0]),
      h('span', { class: 'kid-text' }, h('strong', {}, r.name), h('small', {}, sub)),
      right));
  }

  /** Spur eines Kindes auf der Karte zeigen: Blatt einklappen, damit Route und Spur zu sehen sind */
  function pick(student) {
    picked = picked === student ? null : student;
    render();
    if (picked) { ctx.sheet.collapse(); lastFit = null; setTimeout(drawMap, 350); } else drawMap();
  }

  /** Frühere Routen der Gruppe heute */
  function history() {
    const others = routes.filter((r) => r.id !== current?.id);
    if (!others.length) return null;
    return h('div', {},
      h('h3', { class: 'ops-h' }, t('route.history')),
      h('div', { class: 'route-history' }, others.map((r) => {
        const last = r.runs?.[r.runs.length - 1];
        const winner = last?.results?.find((x) => x.place === 1);
        return h('button', { class: 'route-old', onclick: () => open(r.id) },
          h('span', { class: 'route-icon is-small' }, icon('route')),
          h('span', { class: 'kid-text' }, h('strong', {}, r.name),
            h('small', {}, r.status === 'recording' ? t('route.recording.short')
              : winner ? t('route.history.winner', { name: winner.name, dev: metres(winner.deviation) })
                : `${distance(r.length || 0)} · ${t('route.history.none')}`)),
          icon('chevron'));
      })));
  }

  // --- Start ----------------------------------------------------------------------------------------
  const offTab = on('sheet:tab', (id) => {
    const was = tabOpen;
    tabOpen = id === 'route';
    if (tabOpen && !was) { lastFit = null; refresh(); }
    else drawMap();
    if (!tabOpen) schedule();
  });
  const offChanged = on('routes:changed', () => { if (tabOpen) refresh(); });
  refresh();

  return {
    update: () => { render(); drawMap(); },
    destroy() {
      clearTimeout(timer);
      offTab();
      offChanged();
      layer.remove();
    },
  };
}

const metres = (m) => `${number(m ?? 0, 1)} m`;
const clockOf = (s) => { const x = Math.max(0, Math.round(s)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
function lengthOf(pts) {
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += L.latLng(pts[i - 1]).distanceTo(pts[i]);
  return m;
}
