// Winterkarte wie in der Browser-App: vorgemalte Gelände-Kacheln (tools/bake-terrain.py, liegen auf Tobis
// GitHub Pages) über der Apple-Karte, darauf Pisten in ihrer Farbe und die Lifte. Die Linien kommen aus
// data/skimap/kitzski.json (tools/pisten.py), die Kacheln lädt das Handy und behält sie 30 Tage.

import { memo } from 'react';
import { Polyline, UrlTile } from 'react-native-maps';

import pistenJson from '@/data/pisten.json';

type Linie = [number, [number, number][]];
const daten = pistenJson as unknown as { pisten: Linie[]; lifte: [string, [number, number][]][] };

const FARBE = ['#1f66d1', '#d7263d', '#15191e', '#f08a24'];
const KACHELN = 'https://tobiass3.github.io/SKI-TAG/assets/terrain/{z}/{x}/{y}.webp';

const koords = (p: [number, number][]) => p.map(([latitude, longitude]) => ({ latitude, longitude }));
const pisten = daten.pisten.map(([d, p]) => ({ d, k: koords(p) }));
const lifte = daten.lifte.map(([name, p]) => ({ name, k: koords(p) }));

function PistenSchicht() {
  return (
    <>
      {/* Bis Zoom 15 die Kacheln scharf, wie sie sind (512 px auf 256 pt, also für Retina gemacht) */}
      <UrlTile urlTemplate={KACHELN} minimumZ={11} maximumZ={15} zIndex={-2} />
      {/*
        Näher ran gibt es keine Kacheln mehr. Diese zweite Schicht rechnet mit 512 pt je Kachel und vergrößert
        die Kacheln von Zoom 15. So bleibt die Winterkarte beim Reinzoomen da, nur etwas weicher.
        (Mit 256 pt rechnet react-native-maps den Ausschnitt einer 512-px-Kachel falsch, darum zwei Schichten.)
      */}
      <UrlTile urlTemplate={KACHELN} tileSize={512} minimumZ={15} maximumZ={19} maximumNativeZ={15} zIndex={-1} />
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
