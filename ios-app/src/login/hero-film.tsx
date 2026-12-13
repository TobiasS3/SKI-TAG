// Startfilm wie in der Browser-App (views/login/hero-film.js): Flug über das echte Skigebiet aus
// data/skimap/kitzski.json. Gelände als Punkte, Pisten und Lifte wachsen vom Tal zum Gipfel, dann
// fahren drei Chips umher und funken.
// Das Gebiet wird EINMAL von oben gezeichnet. Drehen und Kippen macht das iPhone selbst (3D-Transform auf
// dem UI-Thread, Reanimated), JavaScript rechnet pro Bild nichts mehr. Vorher wurde jedes Bild in JS neu
// projiziert, das hat das Tippen der Code-Felder gebremst. Nur die drei Chips laufen noch in JS, 10 mal
// pro Sekunde und mit sechs Kreisen. Bei „Bewegung reduzieren“ bleibt ein Standbild.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';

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

const STUFEN_WACHSEN = 10; // Linien wachsen in zehn Schritten vom Tal zum Gipfel

type Flach = {
  punkte: string[];
  linien: { kind: string; stufe: number; d: string }[];
};

/** Alles von oben, in Punkten der Zeichenfläche (Mitte = Gebietsmitte). Wird nur einmal gerechnet. */
function flachZeichnen(s: Szene, scale: number, D: number): Flach {
  const m = D / 2;
  const stufen: string[][] = Array.from({ length: STUFEN }, () => []);
  for (let i = 0; i < s.dots.length; i += 4) {
    const x = m + s.dots[i] * scale;
    const y = m + s.dots[i + 1] * scale;
    const st = Math.min(STUFEN - 1, Math.floor((s.dots[i + 3] / 0.52) * STUFEN));
    stufen[st].push(`M${x.toFixed(1)} ${y.toFixed(1)}h1.6v1.6h-1.6z`);
  }
  const linien: Flach['linien'] = [];
  for (const [kind, lines] of s.lines) {
    const proStufe: string[] = Array.from({ length: STUFEN_WACHSEN }, () => '');
    for (const line of lines) {
      const st = Math.min(STUFEN_WACHSEN - 1, Math.floor(line.grow * STUFEN_WACHSEN));
      let d = '';
      for (let i = 0; i < line.pts.length; i += 3) {
        d += `${i ? 'L' : 'M'}${(m + line.pts[i] * scale).toFixed(1)} ${(m + line.pts[i + 1] * scale).toFixed(1)}`;
      }
      proStufe[st] += d;
    }
    proStufe.forEach((d, stufe) => d && linien.push({ kind, stufe, d }));
  }
  return { punkte: stufen.map((p) => p.join('')), linien };
}

/** Der Film. Gelände und Linien liegen still in einer Fläche, die das iPhone dreht und kippt. */
export const HeroFilm = memo(function HeroFilm({ breite: w, hoehe: h, pause = false }: { breite: number; hoehe: number; pause?: boolean }) {
  const ruhig = useReducedMotion();
  const szene = useMemo(() => szeneBauen(), []);
  const hoch = h > w;
  const scale = (hoch ? Math.min(w * 1.25, h * 0.62) : Math.min(w * 0.62, h * 1.05)) / szene.radius;
  const D = Math.ceil(szene.radius * 2 * scale) + 8;
  const cx = hoch ? w * 0.5 : w * 0.34;
  const cy = hoch ? h * 0.27 : h * 0.5;
  const flach = useMemo(() => flachZeichnen(szene, scale, D), [szene, scale, D]);

  // Aufbau: Stufe für Stufe einblenden (zehn Zustandswechsel in 4,5 s, sonst nichts in JS)
  const [aufbau, setAufbau] = useState(ruhig ? STUFEN_WACHSEN : 0);
  useEffect(() => {
    if (ruhig) return;
    const ids = Array.from({ length: STUFEN_WACHSEN }, (_, i) =>
      setTimeout(() => setAufbau(i + 1), ((i + 1) / STUFEN_WACHSEN) * AUFBAU_S * 1000),
    );
    return () => ids.forEach(clearTimeout);
  }, [ruhig]);

  // Drehen und Kippen wie im Browser (dort rückt der untere Rand nach hinten, darum rotateX negativ): Winkel = -0,5 + sin(t · 0,06) · 0,42, t in Sekunden, auf dem UI-Thread
  const t = useSharedValue(ruhig ? 30 : 0);
  useEffect(() => {
    if (ruhig || pause) return;
    const rest = 3600 - t.value;
    t.value = withTiming(3600, { duration: rest * 1000, easing: Easing.linear });
  }, [ruhig, pause, t]);
  const flaecheStil = useAnimatedStyle(() => {
    const winkel = -0.5 + Math.sin(t.value * 0.06) * 0.42;
    return {
      transform: [{ perspective: szene.radius * 2.6 * scale }, { rotateX: `${(-NEIGUNG * 180) / Math.PI}deg` }, { rotateZ: `${winkel}rad` }],
    };
  });

  const deckkraft = 0.35 + (aufbau / STUFEN_WACHSEN) * 0.65;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, width: D, height: D }, flaecheStil]}>
        <Svg width={D} height={D}>
          {flach.punkte.map((d, i) => (
            <Path key={`p${i}`} d={d} fill="#c9d6ff" opacity={((i + 0.5) / STUFEN) * 0.52 * deckkraft} />
          ))}
          {flach.linien.map((l) =>
            l.stufe < aufbau ? (
              <Path
                key={`${l.kind}${l.stufe}`}
                d={l.d}
                stroke={FARBEN[l.kind] || FARBEN.easy}
                strokeWidth={l.kind === 'lift' ? 1.1 : 1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null,
          )}
        </Svg>
        {aufbau >= STUFEN_WACHSEN ? <Chips szene={szene} scale={scale} D={D} still={ruhig || pause} /> : null}
      </Animated.View>
    </View>
  );
});

/** Die drei Chips fahren durchs Netz und funken. Eigene kleine Zeichnung, damit nur sie neu gezeichnet werden. */
function Chips({ szene, scale, D, still }: { szene: Szene; scale: number; D: number; still: boolean }) {
  const [bild, setBild] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setBild((b) => b + 1), 100);
    return () => clearInterval(id);
  }, [still]);
  const zeit = bild / 10;
  // 0,35 Punkte pro Bild bei 24 Bildern pro Sekunde im Browser, hier 10 Bilder pro Sekunde
  const pos = useMemo(() => szene.chips.map((c) => weiter(c, szene.walk, still ? 0 : 0.84)), [bild]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = D / 2;
  return (
    <Svg width={D} height={D} style={StyleSheet.absoluteFill}>
      {pos.map((p, i) => {
        const welle = (zeit * 0.5 + i * 0.33) % 1;
        const x = m + p[0] * scale;
        const y = m + p[1] * scale;
        return (
          <G key={i}>
            <Circle cx={x} cy={y} r={5 + welle * 24} stroke={CHIPS[i]} strokeWidth={1.8} strokeOpacity={(1 - welle) * 0.8} fill="none" />
            <Circle cx={x} cy={y} r={5.5} fill={CHIPS[i]} />
          </G>
        );
      })}
    </Svg>
  );
}
