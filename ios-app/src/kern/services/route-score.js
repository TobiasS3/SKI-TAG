// AUS DER BROWSER-APP KOPIERT (js/services/route-score.js) mit tools/kern-holen.mjs. Nicht hier ändern.
// Bewertung „Route nachfahren“ – dieselbe Rechnung wie am Server (skitag-software, server/src/routes.js).
// Die App braucht sie nur für die Fake-Daten (fake-routes.js); mit dem echten Server rechnet der Server.
//
// Abweichung = Mittel aus zwei Richtungen: Punkte des Kindes → Linie des Lehrers, und Linie des Lehrers (alle 5 m)
// → Spur des Kindes. Die zweite Richtung bestraft Abkürzungen. „Im Korridor“ = Anteil der Linie mit höchstens 10 m.

const START_R = 35;          // so nah muss ein Schüler am Startpunkt gewesen sein (m)
const END_R = 35;            // und so nah am Ziel
const END_SHARE = 0.7;       // Ziel zählt erst, wenn er mindestens 70 % der Route entlang gekommen ist (Rundkurse)
const STEP = 5;              // Prüfpunkte auf der Lehrer-Linie alle 5 m
const CORRIDOR = 10;         // „im Korridor“ bis 10 m
const MIN_POINTS = 5, MIN_LENGTH = 50;
const MAX_LINE = 600, MAX_PATH = 150;

const round1 = (x) => Math.round(x * 10) / 10;

// ------------------------------------------------------------------ Geometrie (Meter rund um einen Bezugspunkt)
const rad = (d) => (d * Math.PI) / 180;
function projector(ref) {
  const kx = Math.cos(rad(ref[0])) * 111320, ky = 110540;
  return (p) => [(p[1] - ref[1]) * kx, (p[0] - ref[0]) * ky];
}
/** Abstand Punkt → Strecke a-b und Lage auf der Strecke (0…1) */
function seg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
  return [Math.sqrt(x * x + y * y), t];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Linie mit aufsummierter Länge */
function polyline(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, cum, len: cum[cum.length - 1] || 0 };
}
/** Kleinster Abstand zur Linie und wie weit entlang (m) */
function nearest(p, L) {
  if (L.pts.length === 1) return { d: dist(p, L.pts[0]), s: 0 };
  let best = Infinity, s = 0;
  for (let i = 1; i < L.pts.length; i++) {
    const [d, t] = seg(p, L.pts[i - 1], L.pts[i]);
    if (d < best) { best = d; s = L.cum[i - 1] + t * (L.cum[i] - L.cum[i - 1]); }
  }
  return { d: best, s };
}
/** Punkt auf der Linie bei Länge s */
function at(L, s) {
  let i = 1;
  while (i < L.pts.length - 1 && L.cum[i] < s) i++;
  const a = L.pts[i - 1], b = L.pts[i] ?? a, span = (L.cum[i] ?? 0) - L.cum[i - 1];
  const t = span > 0 ? Math.min(1, Math.max(0, (s - L.cum[i - 1]) / span)) : 0;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
/** Jeden n-ten Punkt nehmen, damit höchstens max übrig bleiben (erster und letzter bleiben) */
function thin(list, max) {
  if (list.length <= max) return list;
  const step = (list.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => list[Math.round(i * step)]);
}

/**
 * Schüler-Spur gegen die Route halten. pts: [{ lat, lng, time }] nach Zeit. → Ergebnis ohne Name
 * Reine Rechnung, ohne Server-Zustand (darum auch einzeln testbar).
 */
export function scoreRun(route, pts) {
  const line = route.line;
  if (!line?.length || !pts?.length) return { state: 'waiting', progress: 0 };
  const xy = projector(line[0]);
  const L = polyline(line.map(xy));
  const S = pts.map((p) => xy([p.lat, p.lng]));
  const start = L.pts[0], end = L.pts[L.pts.length - 1];
  const i0 = S.findIndex((p) => dist(p, start) <= START_R);
  if (i0 < 0) return { state: 'waiting', progress: 0 };
  // Ziel: erster Punkt nahe am Ende, wenn er schon weit genug entlang gekommen ist
  let i1 = -1, reach = 0;
  for (let j = i0; j < S.length; j++) {
    const n = nearest(S[j], L);
    if (n.d <= 60) reach = Math.max(reach, n.s);
    if (j > i0 && dist(S[j], end) <= END_R && reach >= END_SHARE * L.len) { i1 = j; break; }
  }
  // Bis zum Punkt, der dem Ziel am nächsten kommt (sonst fehlen die letzten Meter)
  while (i1 >= 0 && i1 + 1 < S.length && dist(S[i1 + 1], end) < dist(S[i1], end)) i1++;
  const done = i1 >= 0;
  const part = S.slice(i0, done ? i1 + 1 : S.length);
  const upTo = done ? L.len : reach;
  // Richtung 1: Schüler → Lehrer-Linie
  let sum1 = 0, max = 0;
  for (const p of part) { const d = nearest(p, L).d; sum1 += d; if (d > max) max = d; }
  const dev1 = sum1 / part.length;
  // Richtung 2: Lehrer-Linie (alle 5 m, bis wohin er gekommen ist) → Schüler-Spur
  const P = polyline(part);
  let sum2 = 0, n2 = 0, inside = 0;
  for (let s = 0; s <= upTo + 0.01; s += STEP) {
    const d = nearest(at(L, s), P).d;
    sum2 += d; n2++;
    if (d <= CORRIDOR) inside++;
  }
  const dev2 = n2 ? sum2 / n2 : dev1;
  const t0 = pts[i0].time, t1 = pts[done ? i1 : pts.length - 1].time;
  return {
    state: done ? 'finished' : 'riding',
    progress: L.len ? Math.min(1, Math.round((done ? 1 : reach / L.len) * 100) / 100) : 0,
    deviation: round1((dev1 + dev2) / 2),
    toLine: round1(dev1), fromLine: round1(dev2), max: round1(max),
    corridor: n2 ? Math.round((inside / n2) * 100) : 0,
    startAt: t0, endAt: done ? t1 : null, seconds: Math.round((t1 - t0) / 1000),
    path: thin(pts.slice(i0, done ? i1 + 1 : pts.length), MAX_PATH).map((p) => [p.lat, p.lng]),
  };
}

/** Rangliste sortieren: im Ziel nach Abweichung, dann wer noch fährt (weiter vorn zuerst), dann wer wartet */
export function rank(results) {
  const order = { finished: 0, riding: 1, waiting: 2 };
  const list = [...results].sort((a, b) => order[a.state] - order[b.state]
    || (a.state === 'finished' ? a.deviation - b.deviation : 0)
    || (a.state === 'riding' ? b.progress - a.progress : 0)
    || String(a.name).localeCompare(String(b.name), 'de'));
  let place = 0;
  for (const r of list) r.place = r.state === 'finished' ? ++place : null;
  return list;
}

/** Linie aus der Lehrer-Spur: Länge, Höhenmeter, Dauer. → Route-Felder oder Fehlertext */
export function lineFrom(points) {
  const pts = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (pts.length < MIN_POINTS) return { error: `Zu wenig Punkte vom Lehrer-Chip (${pts.length}). Mindestens ${MIN_POINTS}, also gut 10 Sekunden fahren.` };
  const xy = projector([pts[0].lat, pts[0].lng]);
  const L = polyline(pts.map((p) => xy([p.lat, p.lng])));
  if (L.len < MIN_LENGTH) return { error: `Die Route ist nur ${Math.round(L.len)} m lang. Mindestens ${MIN_LENGTH} m.` };
  let down = 0;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i - 1].alt ?? 0) - (pts[i].alt ?? 0); if (d > 0) down += d; }
  const keep = thin(pts, MAX_LINE);
  return {
    line: keep.map((p) => [round6(p.lat), round6(p.lng), Math.round(p.alt ?? 0)]),
    length: Math.round(L.len), drop: Math.round(down),
    seconds: Math.round((pts[pts.length - 1].time - pts[0].time) / 1000),
  };
}
const round6 = (x) => Math.round(x * 1e6) / 1e6;
