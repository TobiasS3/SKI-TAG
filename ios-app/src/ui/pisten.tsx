// Pisten in ihrer Farbe und die Lifte über der Winterkarte. Die Kacheln zeichnet die eigene Karte (src/karte)
// selbst, ohne Apple Maps. Die Linien kommen aus data/skimap/kitzski.json (tools/pisten.py).

import { memo, type RefObject } from 'react';
import MapView, { Polyline, type Region } from '@/karte';

import pistenJson from '@/data/pisten.json';

type Linie = [number, [number, number][]];
const daten = pistenJson as unknown as { pisten: Linie[]; lifte: [string, [number, number][]][] };

const FARBE = ['#1f66d1', '#d7263d', '#15191e', '#f08a24'];

const koords = (p: [number, number][]) => p.map(([latitude, longitude]) => ({ latitude, longitude }));
const pisten = daten.pisten.map(([d, p]) => ({ d, k: koords(p) }));
const lifte = daten.lifte.map(([name, p]) => ({ name, k: koords(p) }));

/**
 * Für alle Karten gleich. Die eigene Karte (src/karte) zeigt bis Zoom 15 die scharfen Kacheln und vergrößert
 * darüber die von Zoom 15, wie der Browser bis 16.
 */
export const KARTE_ZOOM = { minZoomLevel: 11.5, maxZoomLevel: 17 } as const;

/** Früher für Apple Maps nötig (zurück ins Gebiet schieben). Die eigene Karte bleibt von selbst im Rahmen. */
export function insGebiet(_karte: RefObject<MapView | null>, _r: Region) {}

function PistenSchicht() {
  return (
    <>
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
