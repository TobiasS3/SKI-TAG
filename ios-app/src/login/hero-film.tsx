// Startfilm wie in der Browser-App (views/login/hero-film.js): Flug über das echte Skigebiet aus
// data/skimap/kitzski.json. Gelände als Punkte, Pisten und Lifte wachsen vom Tal zum Gipfel, dann
// fahren drei Chips umher und funken. Gezeichnet mit react-native-svg, etwa 15 Bilder pro Sekunde.
// Bei „Bewegung reduzieren“ bleibt ein Standbild. Solange die Tastatur offen ist, hält der Film an
// (die Karte deckt ihn dann fast ganz zu, und das Tippen bleibt flüssig).

/* eslint-disable @typescript-eslint/no-explicit-any */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

const FARBEN: Record<string, string> = {
  easy: '#4d8dff',
  intermediate: '#ff4d57',
  advanced: '#eef0f5',
  expert: '#eef0f5',
  freeride: '#f59e3a',
  lift: 'rgba(255,255,255,0.5)',
};
const CHIPS = ['#5b8cff', '#ff8a3d', '#2fd08a'];
const AUFBAU_S = 4.5;
const HOEHE_MAL = 2.4;
const NEIGUNG = 1.02;
const BILD_MS = 1000 / 15;
const STUFEN = 4; // Geländepunkte nach Helligkeit in vier Pfade sortiert

type Linie = { pts: Float32Array; grow: number };
type Chip = { node: number; seed: number; line: Float32Array | null; i: number; forward: boolean };
type Szene = {
  dots: Float32Array;
  lines: [string, Linie[]][];
  radius: number;
  walk: Map<number, { a: number; b: number; line: Float32Array }[]>;
  chips: Chip[];
};

let szeneSpeicher: Szene | null = null;

function szeneBauen(): Szene {
  if (szeneSpeicher) return szeneSpeicher;
  const map: any = require('../kern/data/skimap/kitzski.json');
  const main = map.nodes.map((n: number[], i: number) => ({ n, i })).filter(({ i }: { i: number }) => map.nodeArea[i] === 0);
  const lat0 = main.reduce((s: number, { n }: any) => s + n[0], 0) / main.length;
  const lng0 = main.reduce((s: number, { n }: any) => s + n[1], 0) / main.length;
  const ele = main.map(({ i }: any) => map.ele[i] || 0);
  const eleMin = Math.min(...ele);
  const eleMax = Math.max(...ele);
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const toX = (lng: number) => (lng - lng0) * kx;
  const toY = (lat: number) => -(lat - lat0) * 111320;
  const toZ = (e: number) => -(e - (eleMin + eleMax) / 2) * HOEHE_MAL;
  const pts: [number, number, number][] = main.map(({ n, i }: any) => [toX(n[1]), toY(n[0]), map.ele[i] || eleMin]);
  const radius = Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));

  const groups = new Map<string, Linie[]>();
  const walk: Szene['walk'] = new Map();
  for (const e of map.edges) {
    if (map.nodeArea[e.a] !== 0 || !e.coords?.length) continue;
    const kind = e.kind === 'lift' ? 'lift' : map.pistes[e.ref]?.diff || 'easy';
    const a = map.ele[e.a] || eleMin;
    const b = map.ele[e.b] || eleMin;
    const last = Math.max(1, e.coords.length - 1);
    const line = new Float32Array(e.coords.length * 3);
    e.coords.forEach(([lat, lng]: number[], i: number) => {
      line[i * 3] = toX(lng);
      line[i * 3 + 1] = toY(lat);
      line[i * 3 + 2] = toZ(a + ((b - a) * i) / last);
    });
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind)!.push({ pts: line, grow: ((Math.min(a, b) - eleMin) / (eleMax - eleMin + 1)) * 0.92 });
    const entry = { a: e.a, b: e.b, line };
    if (!walk.has(e.a)) walk.set(e.a, []);
    if (!walk.has(e.b)) walk.set(e.b, []);
    walk.get(e.a)!.push(entry);
    walk.get(e.b)!.push(entry);
  }

  const dots: number[] = [];
  const STEP = radius / 30;
  for (let x = -radius; x <= radius; x += STEP) {
    for (let y = -radius; y <= radius; y += STEP) {
      let sum = 0;
      let weight = 0;
      let near = Infinity;
      for (const [px, py, pe] of pts) {
        const d2 = (px - x) ** 2 + (py - y) ** 2 + 1;
        near = Math.min(near, d2);
        const w = 1 / (d2 * d2);
        sum += w * pe;
        weight += w;
      }
      if (near > (radius * 0.2) ** 2) continue;
      const e = sum / weight;
      const fade = 1 - Math.sqrt(near) / (radius * 0.2);
      dots.push(x, y, toZ(e), (0.1 + 0.42 * ((e - eleMin) / (eleMax - eleMin + 1))) * fade);
    }
  }

  const nodes = [...walk.keys()];
  const chips = CHIPS.map((_, i) => {
    const chip: Chip = { node: nodes[Math.floor(((i + 1) * nodes.length) / 4)], seed: i * 7 + 3, line: null, i: 0, forward: true };
    naechsteKante(chip, walk);
    return chip;
  });
  szeneSpeicher = { dots: new Float32Array(dots), lines: [...groups], radius, walk, chips };
  return szeneSpeicher;
}

function naechsteKante(chip: Chip, walk: Szene['walk']) {
  const options = walk.get(chip.node) || [];
  chip.seed = (chip.seed * 9301 + 49297) % 233280;
  const edge = options[chip.seed % Math.max(1, options.length)];
  if (!edge) return;
  chip.forward = edge.a === chip.node;
  chip.node = chip.forward ? edge.b : edge.a;
  chip.line = edge.line;
  chip.i = 0;
}

function weiter(chip: Chip, walk: Szene['walk'], schritt: number): [number, number, number] {
  const line = chip.line!;
  const count = line.length / 3;
  chip.i += schritt;
  if (chip.i >= count - 1) {
    naechsteKante(chip, walk);
    return weiter(chip, walk, 0);
  }
  const at = chip.forward ? chip.i : count - 1 - chip.i;
  const k = Math.floor(at);
  const f = at - k;
  const n = Math.min(count - 1, k + 1);
  return [0, 1, 2].map((o) => line[k * 3 + o] + (line[n * 3 + o] - line[k * 3 + o]) * f) as [number, number, number];
}

type Bild = { punkte: string[]; linien: [string, string][]; chips: { x: number; y: number; welle: number }[] };

// vorher: das letzte Bild. Ist es da, bleiben Geländepunkte (und nach dem Aufbau die Linien) wie sie sind und nur
// die Chips fahren weiter. Das Gelände dreht sich so langsam, dass man den Unterschied nicht sieht.
function zeichnen(s: Szene, zeit: number, w: number, h: number, ruhig: boolean, schritt: number, vorher?: Bild): Bild {
  const hoch = h > w;
  const winkel = -0.5 + Math.sin(zeit * 0.06) * 0.42;
  const cos = Math.cos(winkel);
  const sin = Math.sin(winkel);
  const scale = (hoch ? Math.min(w * 1.25, h * 0.62) : Math.min(w * 0.62, h * 1.05)) / s.radius;
  const cx = hoch ? w * 0.5 : w * 0.34;
  const cy = hoch ? h * 0.27 : h * 0.5;
  const tiefe = s.radius * 2.6;
  const tc = Math.cos(NEIGUNG);
  const ts = Math.sin(NEIGUNG);
  const px = (x: number, y: number, z: number) => {
    const rx = x * cos - y * sin;
    const ry = x * sin + y * cos;
    const sy = ry * tc - z * ts;
    const p = tiefe / (tiefe + ry * ts + z * tc);
    return [cx + rx * p * scale, cy + sy * p * scale];
  };
  const aufbau = ruhig ? 1 : Math.min(1, zeit / AUFBAU_S);

  // Geländepunkte: als kleine Quadrate in wenigen Pfaden, Helligkeit in Stufen
  let punkte = vorher?.punkte;
  if (!punkte) {
    const stufen: string[][] = Array.from({ length: STUFEN }, () => []);
    for (let i = 0; i < s.dots.length; i += 4) {
      const [x, y] = px(s.dots[i], s.dots[i + 1], s.dots[i + 2]);
      const st = Math.min(STUFEN - 1, Math.floor((s.dots[i + 3] / 0.52) * STUFEN));
      stufen[st].push(`M${x.toFixed(1)} ${y.toFixed(1)}h1.4v1.4h-1.4z`);
    }
    punkte = stufen.map((p) => p.join(''));
  }

  const linien: [string, string][] = vorher && aufbau >= 1 ? vorher.linien : s.lines.map(([kind, lines]) => {
    let d = '';
    for (const line of lines) {
      if (line.grow > aufbau) continue;
      for (let i = 0; i < line.pts.length; i += 3) {
        const [x, y] = px(line.pts[i], line.pts[i + 1], line.pts[i + 2]);
        d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
    }
    return [kind, d];
  });

  const chips =
    aufbau >= 1
      ? s.chips.map((chip, i) => {
          const pos = weiter(chip, s.walk, schritt);
          const [x, y] = px(pos[0], pos[1], pos[2]);
          return { x, y, welle: (zeit * 0.5 + i * 0.33) % 1 };
        })
      : [];
  return { punkte, linien, chips };
}

/** Der Film. Das Gelände wird mit dem Aufbau heller, wie im Browser. */
export const HeroFilm = memo(function HeroFilm({ breite, hoehe, pause = false }: { breite: number; hoehe: number; pause?: boolean }) {
  const ruhig = useReducedMotion();
  const szene = useMemo(() => szeneBauen(), []);
  const [bild, setBild] = useState<Bild>(() => zeichnen(szene, ruhig ? 30 : 0, breite, hoehe, ruhig, 0));
  const [zeit, setZeit] = useState(ruhig ? 30 : 0);
  const zeitRef = useRef(0); // nach einer Pause läuft der Film dort weiter

  useEffect(() => {
    if (ruhig) {
      setBild(zeichnen(szene, 30, breite, hoehe, true, 0));
      return;
    }
    if (pause) return;
    let raf = 0;
    let start = 0;
    let letzte = 0;
    let nr = 0;
    let altes: Bild | undefined;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - letzte < BILD_MS) return;
      // Chips fahren pro Bild so weit wie im Browser bei 24 Bildern pro Sekunde
      const schritt = letzte ? (0.35 * (now - letzte)) / (1000 / 24) : 0;
      letzte = now;
      start ||= now - zeitRef.current * 1000;
      const t = (now - start) / 1000;
      zeitRef.current = t;
      setZeit(t);
      // Nur jedes vierte Bild Gelände und Linien neu rechnen, dazwischen nur die Chips. Vorher wurden jedes Mal
      // tausende Punkte neu als SVG gebaut, das hat die ganze Login-Seite ruckeln lassen.
      altes = zeichnen(szene, t, breite, hoehe, false, Math.min(schritt, 1.5), nr++ % 4 === 0 ? undefined : altes);
      setBild(altes);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [szene, breite, hoehe, ruhig, pause]);

  const aufbau = Math.min(1, zeit / AUFBAU_S);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={breite} height={hoehe}>
        {bild.punkte.map((d, i) => (
          <Path key={`p${i}`} d={d} fill="#c9d6ff" opacity={((i + 0.5) / STUFEN) * 0.52 * (0.35 + aufbau * 0.65)} />
        ))}
        {bild.linien.map(([kind, d]) =>
          d ? (
            <Path
              key={kind}
              d={d}
              stroke={FARBEN[kind] || FARBEN.easy}
              strokeWidth={kind === 'lift' ? 0.9 : 1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ) : null,
        )}
        {bild.chips.map((c, i) => (
          <Circle key={`r${i}`} cx={c.x} cy={c.y} r={4 + c.welle * 20} stroke={CHIPS[i]} strokeWidth={1.5} strokeOpacity={(1 - c.welle) * 0.8} fill="none" />
        ))}
        {bild.chips.map((c, i) => (
          <Circle key={`c${i}`} cx={c.x} cy={c.y} r={4.5} fill={CHIPS[i]} />
        ))}
      </Svg>
    </View>
  );
});
