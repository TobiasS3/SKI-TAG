// Tab „Karte“: Ebenen zum Ein- und Ausschalten (11.11., Nutzer: „Lawinen, Gebiete markieren, Wind einzeichnen –
// oder das nicht anzeigen lassen, kann man einstellen“). Die Auswahl merkt sich das Handy.
//   Lifte      Lift-Status: Wind-Stopp gelb, zu grau (gestrichelt über dem Lift). Laufende Lifte ab Zoom 14 als grüner Punkt.
//   Wind       Böen je Lift an der Bergstation, Pfeil = wohin der Wind weht (gelb ab 50, rot ab 70)
//   Lawinen    Gefahrenstufe an den Bergstationen – über der Waldgrenze die höhere Stufe
//   Gebiete    von Mitarbeitern markiert: gesperrt / Lawinengefahr / Achtung. Gilt für alle, bis zum Tagesende.
// Einsätze (SOS) sind IMMER an – die kann man nicht ausblenden.
// Kollegen gibt es hier bewusst nicht als Ebene: Sie stehen nur auf der Karte, wenn sie zu einem Einsatz fahren.
//
//   const layers = mountMapLayers(map, ctx, { controls, host });  layers.show('wind');  layers.update();

import { h, replace } from '../../js/utils/dom.js';
import { t } from '../../js/core/i18n.js';
import { api } from '../../js/services/api.js';
import { load, save } from '../../js/core/storage.js';
import { liftList, liftState, isRunning } from '../../js/services/lift-status.js';
import { placeLabel } from '../../js/services/slopes.js';
import { distance as geoDistance } from '../../js/map/geo.js';
import { clock, isoDay, now as clockNow } from '../../js/utils/time.js';
import { icon } from '../../js/components/icons.js';
import { infoModal } from '../../js/components/modal.js';
import { toast } from '../../js/components/toast.js';
import { liftWinds } from './lift-wind.js';

const LAYERS = ['lifts', 'wind', 'aval', 'zones'];
const LAYER_ICON = { lifts: 'gondola', wind: 'wind', aval: 'avalanche', zones: 'flag' };
const DEFAULTS = { lifts: true, wind: true, aval: false, zones: true };
const KINDS = ['closed', 'aval', 'caution'];
const KIND_COLOR = { closed: '#0b1226', aval: '#f08a24', caution: '#f5b400' };
const DIR_DEG = { N: 0, NO: 45, NE: 45, O: 90, E: 90, SO: 135, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

const zonesKey = () => `ops-zones-${isoDay()}`;

export function mountMapLayers(map, ctx, { controls, host }) {
  const on = { ...DEFAULTS, ...load('opsLayers', {}) };
  const groups = Object.fromEntries(LAYERS.map((k) => [k, L.layerGroup()]));
  const lifts = liftList(ctx.skimap);
  let liftStatus = null;
  let zones = load(zonesKey(), []);
  let drawing = null; // { pts: [], line, dots }

  // --- Knöpfe auf der Karte + Ebenen-Fenster ---------------------------------------------------------
  const layersBtn = h('button', { class: 'icon-btn style-btn ml-btn', 'aria-expanded': 'false', onclick: () => toggleSheet() },
    icon('layers'), h('span', { class: 'style-name' }, t('ml.layers')));
  const markBtn = h('button', { class: 'icon-btn style-btn ml-btn', onclick: () => startDrawing() },
    icon('flag'), h('span', { class: 'style-name' }, t('ml.mark')));
  controls.prepend(layersBtn, markBtn);

  const sheet = h('section', { class: 'ml-sheet', hidden: true, 'aria-label': t('ml.layers') });
  const drawBar = h('div', { class: 'ml-draw', hidden: true });
  host.append(sheet, drawBar);

  function toggleSheet(force) {
    const open = force ?? sheet.hidden;
    sheet.hidden = !open;
    layersBtn.setAttribute('aria-expanded', String(open));
    if (open) renderSheet();
  }

  function renderSheet() {
    const w = ctx.weather;
    const av = w?.avalanche;
    replace(sheet,
      h('header', { class: 'ml-sheet-head' },
        h('h2', {}, t('ml.layers')),
        h('button', { class: 'modal-close', 'aria-label': t('close'), onclick: () => toggleSheet(false) }, icon('close'))),
      h('p', { class: 'ml-always' }, icon('siren'), t('ml.always')),
      h('ul', { class: 'ml-list' }, LAYERS.map((k) => h('li', {},
        h('button', { class: 'ml-row', role: 'switch', 'aria-checked': String(on[k]), onclick: () => set(k, !on[k]) },
          h('span', { class: 'ml-ico' }, icon(LAYER_ICON[k])),
          h('span', { class: 'ml-text' }, h('strong', {}, t(`ml.${k}`)), h('small', {}, legend(k, av))),
          h('span', { class: 'ml-switch', 'aria-hidden': 'true' }, h('i')))))));
  }

  /** Legende unter jedem Schalter – erklärt die Zeichen auf der Karte */
  function legend(k, av) {
    if (k === 'lifts') return t('ml.lifts.legend');
    if (k === 'wind') return t('ml.wind.legend');
    if (k === 'aval') {
      if (!av?.level) return t('aval.noReport');
      const above = av.levelAbove || av.level;
      return av.treeline && above !== av.level
        ? t('ml.aval.split', { above, below: av.level, m: av.treeline })
        : t('ml.aval.all', { n: av.level });
    }
    return zones.length ? t('ml.zones.count', { n: zones.length }) : t('ml.zones.none');
  }

  function set(k, value) {
    on[k] = value;
    save('opsLayers', on);
    apply();
    renderSheet();
  }

  function apply() {
    for (const k of LAYERS) {
      if (on[k] && !map.hasLayer(groups[k])) groups[k].addTo(map);
      if (!on[k] && map.hasLayer(groups[k])) groups[k].remove();
    }
  }

  // --- Lifte: Status über dem Lift -------------------------------------------------------------------
  async function loadLifts() {
    liftStatus = await api.getLiftStatus().catch(() => null);
    drawLifts();
  }

  function drawLifts() {
    const g = groups.lifts;
    g.clearLayers();
    if (!liftStatus) return;
    const now = clockNow();
    const seen = new Set();
    for (const x of lifts) {
      if (seen.has(x.lift.name)) continue;
      seen.add(x.lift.name);
      const s = liftState(liftStatus, x.lift.name, now);
      const coords = x.lift.coords;
      if (!coords?.length) continue;
      const mid = coords[Math.floor(coords.length / 2)];
      const st = s.state === 'hold' ? 'hold' : s.state === 'closed' ? 'closed' : isRunning(s) ? 'open' : 'off';
      if (st === 'hold' || st === 'closed') {
        L.polyline(coords, {
          color: st === 'hold' ? '#f5b400' : '#5f6c8c', weight: 6, opacity: 0.95, dashArray: '8 7', lineCap: 'butt', interactive: false,
        }).addTo(g);
      }
      L.marker(mid, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: `mk-lstat is-${st}`,
          html: `<b>${esc(x.lift.code || '')}</b>${st === 'hold' || st === 'closed' ? `<span>${esc(t(`ml.lift.${st}`))}</span>` : ''}`,
          iconSize: null,
        }),
      }).addTo(g);
    }
  }

  // --- Wind je Lift an der Bergstation ---------------------------------------------------------------
  function drawWind() {
    const g = groups.wind;
    g.clearLayers();
    const winds = liftWinds(ctx.skimap, ctx.weather);
    ctx.liftWind = winds;
    for (const [name, w] of winds) {
      if (!w.pos) continue;
      const deg = ((DIR_DEG[w.dir] ?? 0) + 180) % 360; // Wind AUS Nordwest weht NACH Südost
      L.marker(w.pos, {
        pane: 'cabins',
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: `mk-wind is-${w.level}`,
          html: `<svg class="mk-wind-arrow" viewBox="0 0 16 16" style="transform:rotate(${deg}deg)" aria-hidden="true"><path d="M8 1.5 13 9H9.6v5.5H6.4V9H3z" fill="currentColor"/></svg><b>${w.gusts}</b>`,
          iconSize: null,
        }),
        title: name,
      }).addTo(g);
    }
  }

  // --- Lawinen: Stufe an den Bergstationen -----------------------------------------------------------
  function drawAval() {
    const g = groups.aval;
    g.clearLayers();
    const av = ctx.weather?.avalanche;
    if (!av?.level) return;
    const placed = [];
    const tops = [...liftWinds(ctx.skimap, ctx.weather).values()].filter((w) => w.pos).sort((a, b) => b.top - a.top);
    for (const w of tops) {
      if (placed.some((p) => geoDistance(p, w.pos) < 900)) continue; // nicht jede Bergstation – eine je Gipfel
      placed.push(w.pos);
      const above = av.treeline && w.top >= av.treeline;
      const lvl = above ? av.levelAbove || av.level : av.level;
      L.marker(w.pos, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: `mk-aval lvl-${lvl}`,
          html: `<b>${lvl}</b><span>${Math.round(w.top)} m</span>`,
          iconSize: null,
        }),
      }).addTo(g);
    }
  }

  // --- Markierte Gebiete -------------------------------------------------------------------------------
  function drawZones() {
    const g = groups.zones;
    g.clearLayers();
    for (const z of zones) {
      L.polygon(z.pts, {
        color: KIND_COLOR[z.kind], weight: 3, dashArray: z.kind === 'closed' ? '1 8' : null, lineCap: 'round',
        fillColor: KIND_COLOR[z.kind], fillOpacity: z.kind === 'closed' ? 0.22 : 0.2,
      }).on('click', () => openZone(z)).addTo(g);
      L.marker(center(z.pts), {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: `mk-zone is-${z.kind}`, html: `<b>${esc(t(`ml.kind.${z.kind}`))}</b>`, iconSize: null }),
      }).addTo(g);
    }
  }

  function openZone(z) {
    if (drawing) return;
    const close = infoModal({
      label: t(`ml.kind.${z.kind}`), closeLabel: t('close'),
      body: h('div', { class: 'ml-zone-info' },
        h('h2', { class: 'title' }, t(`ml.kind.${z.kind}`)),
        h('p', {}, t('ml.zone.by', { name: z.by, time: clock(new Date(z.at)), place: z.place || '' })),
        h('button', {
          class: 'btn btn-block btn-quiet',
          onclick: () => {
            close();
            zones = zones.filter((x) => x.id !== z.id);
            save(zonesKey(), zones);
            drawZones();
            toast(t('ml.zone.removed'), { icon: 'close' });
          },
        }, icon('close'), t('ml.zone.remove'))),
    });
  }

  function startDrawing() {
    if (drawing) return;
    toggleSheet(false);
    if (!on.zones) set('zones', true);
    drawing = { pts: [], shape: L.polygon([], { color: '#e5450d', weight: 3, fillOpacity: 0.12, interactive: false }).addTo(map), dots: L.layerGroup().addTo(map) };
    map.getContainer().classList.add('is-drawing');
    host.classList.add('is-marking');
    map.doubleClickZoom.disable(); // schnelles Antippen von Ecken soll nicht zoomen
    map.on('click', addPoint);
    renderDrawBar();
  }

  function addPoint(e) {
    drawing.pts.push([e.latlng.lat, e.latlng.lng]);
    navigator.vibrate?.(15);
    redrawShape();
  }

  function redrawShape() {
    drawing.shape.setLatLngs(drawing.pts);
    drawing.dots.clearLayers();
    drawing.pts.forEach((p) => L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#e5450d', fillOpacity: 1, interactive: false }).addTo(drawing.dots));
    renderDrawBar();
  }

  function renderDrawBar() {
    const n = drawing.pts.length;
    drawBar.hidden = false;
    replace(drawBar,
      h('p', {}, h('strong', {}, t('ml.draw.title')), h('small', {}, n < 3 ? t('ml.draw.hint', { n: 3 - n }) : t('ml.draw.ready', { n }))),
      h('div', { class: 'ml-draw-btns' },
        h('button', { class: 'btn btn-quiet btn-small', onclick: stopDrawing }, t('cancel')),
        h('button', { class: 'btn btn-quiet btn-small', disabled: !n, onclick: () => { drawing.pts.pop(); redrawShape(); } }, icon('back'), t('ml.draw.undo')),
        h('button', { class: 'btn btn-small', disabled: n < 3, onclick: chooseKind }, icon('check'), t('ml.draw.done'))));
  }

  function chooseKind() {
    const pts = drawing.pts.slice();
    const close = infoModal({
      label: t('ml.kind.q'), closeLabel: t('close'),
      body: h('div', { class: 'ml-kinds' },
        h('h2', { class: 'title' }, t('ml.kind.q')),
        KINDS.map((k) => h('button', { class: `ml-kind is-${k}`, onclick: () => { close(); saveZone(k, pts); } },
          h('i', { 'aria-hidden': 'true' }), h('span', {}, h('strong', {}, t(`ml.kind.${k}`)), h('small', {}, t(`ml.kind.${k}.hint`)))))),
    });
  }

  async function saveZone(kind, pts) {
    stopDrawing();
    const place = placeLabel(center(pts)) || '';
    const z = { id: `Z${Date.now().toString(36)}`, kind, pts, by: ctx.me.name, at: clockNow().getTime(), place };
    zones = [...zones, z];
    save(zonesKey(), zones);
    drawZones();
    toast(t('ml.zone.saved', { kind: t(`ml.kind.${kind}`) }), { icon: 'flag' });
    // Steht für alle in „Was passiert“
    await api.postMessage({ tag: kind === 'closed' ? 'closed' : 'danger', text: t('ml.zone.msg', { kind: t(`ml.kind.${kind}`) }), place, by: ctx.me.name }).catch(() => {});
  }

  function stopDrawing() {
    if (!drawing) return;
    map.off('click', addPoint);
    drawing.shape.remove();
    drawing.dots.remove();
    drawing = null;
    map.getContainer().classList.remove('is-drawing');
    host.classList.remove('is-marking');
    map.doubleClickZoom.enable();
    drawBar.hidden = true;
  }

  // Andere Handys / Tabs markieren auch
  const onStorage = (e) => {
    if (e.key !== `skitag.${zonesKey()}`) return;
    zones = load(zonesKey(), []);
    drawZones();
  };
  addEventListener('storage', onStorage);

  // Laufende Lifte erst beim Hineinzoomen zeigen
  const zoomClass = () => map.getContainer().classList.toggle('lifts-near', map.getZoom() >= 14);
  map.on('zoomend', zoomClass);
  zoomClass();

  const timer = setInterval(loadLifts, 30000);
  loadLifts();
  drawZones();
  apply();

  return {
    /** Wetter ist da / hat sich geändert */
    update() {
      drawWind();
      drawAval();
      if (!sheet.hidden) renderSheet();
    },
    refreshLifts: loadLifts,
    /** Von „Skigebiet“: Ebene einschalten (die Karte öffnet staff-view.js) */
    show(k) {
      if (k && !on[k]) set(k, true);
    },
    zones: () => zones,
    /** Karte verlassen: Fenster zu, Zeichnen abbrechen */
    leave() {
      toggleSheet(false);
      stopDrawing();
    },
    destroy() {
      clearInterval(timer);
      removeEventListener('storage', onStorage);
      map.off('zoomend', zoomClass);
      stopDrawing();
    },
  };
}

/** Markierte Gebiete von heute – für das Protokoll */
export function todaysZones() {
  return load(zonesKey(), []);
}

function center(pts) {
  const n = pts.length;
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
