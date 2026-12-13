// Skifahrer von der Seite, in der Hocke, fährt nach links (gleiche Zeichnung wie in der Browser-App).

import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export function Skifahrer({ groesse = 60 }: { groesse?: number }) {
  return (
    <Svg viewBox="0 0 64 64" width={groesse} height={groesse}>
      <G strokeLinecap="round" strokeLinejoin="round">
        <Path d="M6 50 L58 56" stroke="#0e0e10" strokeWidth={3.5} />
        <Path d="M10 49 C6 48 4 46 5 44" stroke="#0e0e10" strokeWidth={3} fill="none" />
        <Path d="M44 22 L56 46" stroke="#55555d" strokeWidth={2} />
        <Path d="M30 42 L22 51 M34 42 L36 53" stroke="#2a2a30" strokeWidth={5} />
        <Path d="M28 24 L36 40 L30 43 Z" fill="#2a2a30" />
        <Path d="M24 16 C30 14 38 20 37 30 L31 33 C27 28 24 22 24 16 Z" fill="#ff2d2d" />
        <Path d="M30 22 L44 22" stroke="#ff2d2d" strokeWidth={4.5} />
        <Circle cx={22} cy={12} r={5.5} fill="#f2c9a4" />
        <Path d="M16.5 11 C17 5 27 5 27.5 10 Z" fill="#2f6dff" />
        <Rect x={15.5} y={10} width={7} height={3} rx={1.5} fill="#0e0e10" />
      </G>
    </Svg>
  );
}

type P = [number, number];

/** Glatte Kurve durch alle Punkte (Catmull-Rom → Bézier), als SVG-Pfad und als dichte Punktliste */
export function glatteSpur(pts: P[], proStueck = 60) {
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  const xs: number[] = [pts[0][0]];
  const ys: number[] = [pts[0][1]];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]} ${c1[1]}, ${c2[0]} ${c2[1]}, ${p2[0]} ${p2[1]}`;
    for (let k = 1; k <= proStueck; k += 1) {
      const u = k / proStueck;
      const a = (1 - u) ** 3;
      const b = 3 * (1 - u) ** 2 * u;
      const c = 3 * (1 - u) * u ** 2;
      const e = u ** 3;
      xs.push(a * p1[0] + b * c1[0] + c * c2[0] + e * p2[0]);
      ys.push(a * p1[1] + b * c1[1] + c * c2[1] + e * p2[1]);
    }
  }
  const len: number[] = [0];
  for (let i = 1; i < xs.length; i += 1) len.push(len[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
  return { d, xs, ys, len, total: len[len.length - 1] };
}
