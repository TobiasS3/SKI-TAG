// Winterkarte wie in der Browser-App: vorgemalte Gelände-Kacheln (tools/bake-terrain.py, liegen auf Tobis
// GitHub Pages) über der Apple-Karte, darauf Pisten in ihrer Farbe und die Lifte. Die Linien kommen aus
// data/skimap/kitzski.json (tools/pisten.py), die Kacheln lädt das Handy einmal und behält sie 30 Tage im Cache-Ordner.

import { Paths } from 'expo-file-system';
import { memo } from 'react';
import { Overlay, Polyline, UrlTile } from 'react-native-maps';

import pistenJson from '@/data/pisten.json';

type Linie = [number, [number, number][]];
const daten = pistenJson as unknown as { pisten: Linie[]; lifte: [string, [number, number][]][] };

const FARBE = ['#1f66d1', '#d7263d', '#15191e', '#f08a24'];
const SEITE = 'https://tobiass3.github.io/SKI-TAG/assets/terrain';
const KACHELN = `${SEITE}/{z}/{x}/{y}.webp`;
// Kacheln auf dem Handy speichern: beim Zoomen kommen sie dann sofort von der Platte statt aus dem Netz
const SPEICHER = `${Paths.cache.uri.replace(/\/$/, '')}/winterkarte`;
const MONAT = 30 * 24 * 3600;
// Umland außerhalb der Winterkarte (tools/bake-surround.py), wie im Browser: am Rand keine Apple-Karte
const UMLAND = { uri: `${SEITE}/surround.webp` };
const UMLAND_RAND: [[number, number], [number, number]] = [
  [47.98992, 13.00781],
  [46.80006, 11.95312],
];

const koords = (p: [number, number][]) => p.map(([latitude, longitude]) => ({ latitude, longitude }));
const pisten = daten.pisten.map(([d, p]) => ({ d, k: koords(p) }));
const lifte = daten.lifte.map(([name, p]) => ({ name, k: koords(p) }));

function PistenSchicht() {
  return (
    <>
      {/*
        Zwei Schichten übereinander, damit beim Zoomen nie eine Lücke aufblitzt:
        Unten liegt immer eine Grundschicht (512 pt je Kachel, etwas weicher). Sie deckt jede Zoomstufe ab und
        vergrößert über Zoom 15 die Zoom-15-Kacheln. Mit 256 pt rechnet react-native-maps den Ausschnitt einer
        512-px-Kachel falsch, darum 512.
        Darüber bis Zoom 15 die scharfe Schicht (512 px auf 256 pt, für Retina). Lädt sie gerade oder endet sie
        beim Reinzoomen, sieht man die Grundschicht darunter statt eines Wechsels auf die graue Apple-Karte.
        Reihenfolge im Code = Reihenfolge auf der Karte, darum die Grundschicht zuerst. Ganz unten liegt das
        blasse Umland, so scheint auch beim Rauszoomen keine Apple-Karte durch. Beide Schichten speichern ihre
        Kacheln auf dem Handy, beim zweiten Mal sind sie sofort da.
      */}
      <Overlay image={UMLAND} bounds={UMLAND_RAND} />
      <UrlTile urlTemplate={KACHELN} tileSize={512} minimumZ={11} maximumZ={19} maximumNativeZ={15} tileCachePath={SPEICHER} tileCacheMaxAge={MONAT} zIndex={-2} />
      <UrlTile urlTemplate={KACHELN} minimumZ={11} maximumZ={15} tileCachePath={SPEICHER} tileCacheMaxAge={MONAT} zIndex={-1} />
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
