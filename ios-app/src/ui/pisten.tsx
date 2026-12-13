// Winterkarte wie in der Browser-App: vorgemalte Gelände-Kacheln (tools/bake-terrain.py, liegen auf Tobis
// GitHub Pages) statt der Apple-Karte, darauf Pisten in ihrer Farbe und die Lifte. Die Linien kommen aus
// data/skimap/kitzski.json (tools/pisten.py), die Kacheln lädt das Handy aus dem Netz.

import { memo, type RefObject } from 'react';
import MapView, { Polyline, UrlTile, type Region } from 'react-native-maps';

import pistenJson from '@/data/pisten.json';

type Linie = [number, [number, number][]];
const daten = pistenJson as unknown as { pisten: Linie[]; lifte: [string, [number, number][]][] };

const FARBE = ['#1f66d1', '#d7263d', '#15191e', '#f08a24'];
const SEITE = 'https://tobiass3.github.io/SKI-TAG/assets/terrain';
const KACHELN = `${SEITE}/{z}/{x}/{y}.webp`;

const koords = (p: [number, number][]) => p.map(([latitude, longitude]) => ({ latitude, longitude }));
const pisten = daten.pisten.map(([d, p]) => ({ d, k: koords(p) }));
const lifte = daten.lifte.map(([name, p]) => ({ name, k: koords(p) }));

// Wo es Winterkacheln gibt (wie bounds im Browser, js/map/map.js)
const GEBIET = { s: 47.25093, n: 47.50728, w: 12.27017, o: 12.49549 };

/**
 * Für alle Karten gleich, wie im Browser: nur so weit raus, dass das Bild in die Winterkarte passt, und nur so
 * nah, wie die Kacheln scharf sind (Zoom 15). So sieht man nie einen Rand ohne Winterkarte.
 */
export const KARTE_ZOOM = { minZoomLevel: 12, maxZoomLevel: 15 } as const;

/**
 * Nach dem Schieben: liegt das Bild über den Rand der Winterkarte hinaus, sanft zurückschieben.
 * Ersatz für maxBounds aus dem Browser, das die iPhone-Karte nicht kennt.
 */
export function insGebiet(karte: RefObject<MapView | null>, r: Region) {
  const halbLat = Math.min(r.latitudeDelta / 2, (GEBIET.n - GEBIET.s) / 2);
  const halbLng = Math.min(r.longitudeDelta / 2, (GEBIET.o - GEBIET.w) / 2);
  const lat = Math.min(GEBIET.n - halbLat, Math.max(GEBIET.s + halbLat, r.latitude));
  const lng = Math.min(GEBIET.o - halbLng, Math.max(GEBIET.w + halbLng, r.longitude));
  if (Math.abs(lat - r.latitude) > 1e-5 || Math.abs(lng - r.longitude) > 1e-5) {
    karte.current?.animateToRegion({ ...r, latitude: lat, longitude: lng }, 250);
  }
}

function PistenSchicht() {
  return (
    <>
      {/*
        Eine einzige Kachelschicht, wie im Browser. Vorher lagen zwei übereinander (eine weiche und eine
        scharfe); beim Zoomen kam erst die weiche und dann die scharfe, das war das Flackern.
        shouldReplaceMapContent: Apple zeichnet seine eigene Karte gar nicht mehr, man sieht nur die Winterkarte.
        Die Kacheln sind 512 px groß und gelten als 256 pt, so sind sie auf dem iPhone scharf. Weiter als Zoom 15
        geht keine Karte (KARTE_ZOOM), darum braucht es kein Vergrößern über Zoom 15 hinaus.
      */}
      <UrlTile urlTemplate={KACHELN} minimumZ={11} maximumZ={15} shouldReplaceMapContent zIndex={-1} />
      {/* Erst alle weißen Ränder, dann die Farben, sonst schneidet ein Rand die Nachbarpiste ab */}
      {pisten.map((p, i) => (
        <Polyline key={`r${i}`} coordinates={p.k} strokeColor="rgba(255,255,255,0.9)" strokeWidth={6} lineCap="round" lineJoin="round" zIndex={1} />
      ))}
      {pisten.map((p, i) => (
        <Polyline
          key={`p${i}`}
          coordinates={p.k}
          strokeColor={FARBE[p.d]}
          strokeWidth={3}
          lineCap="round"
          lineJoin="round"
          lineDashPattern={p.d === 3 ? [6, 6] : undefined}
          zIndex={2}
        />
      ))}
      {lifte.map((l, i) => (
        <Polyline key={`l${i}`} coordinates={l.k} strokeColor="#0b1226" strokeWidth={2.5} zIndex={3} />
      ))}
    </>
  );
}

/** Ändert sich nie, darum nur einmal zeichnen */
export const Pisten = memo(PistenSchicht);
