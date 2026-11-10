// Wind pro Lift – an der Bergstation, dort wo es zählt.
// AKTUELL GESCHÄTZT: aus dem Bergwetter (Wind + Böen) und der Höhe der Bergstation, plus eine feste
// Lage-Abweichung je Lift (Grat = mehr, Wald = weniger). Später kommen die Werte von den Windmessern
// an den Bergstationen (Server → api.js) – dann fällt die Schätzung weg, die Anzeige bleibt gleich.
//
//   const wind = liftWinds(skimap, weather);   wind.get('3S Bahn') → { speed: 22, gusts: 41, dir: 'NW', level: 'ok' }

import { GUST_WARN } from './weather-card.js';

export const GUST_STOP = 70; // km/h – ab hier steht ein Lift normalerweise

/** Wind je Liftname (Bergstation). level: 'ok' | 'warn' (ab GUST_WARN) | 'stop' (ab GUST_STOP) */
export function liftWinds(skimap, weather) {
  const out = new Map();
  const w = weather?.wind;
  if (!w) return out;
  const valley = Math.min(...(weather.stations || []).map((s) => s.ele).filter(Boolean), 800);
  for (const e of skimap.edges) {
    if (e.kind !== 'lift') continue;
    const lift = skimap.lifts[e.ref];
    if (out.has(lift.name)) continue;
    const top = Math.max(skimap.ele[e.a] || 0, skimap.ele[e.b] || 0);
    const topPos = (skimap.ele[e.b] || 0) >= (skimap.ele[e.a] || 0) ? skimap.nodes[e.b] : skimap.nodes[e.a];
    const height = Math.max(0, Math.min(1, (top - valley) / 1200)); // 0 = Tal, 1 = ~2000 m
    const spot = 0.85 + (hash(lift.name) % 31) / 100;               // 0.85 … 1.15: Lage des Lifts
    const f = (0.55 + 0.6 * height) * spot;
    const gusts = Math.round(w.gusts * f);
    out.set(lift.name, {
      speed: Math.round(w.speed * f),
      gusts,
      dir: w.dir,
      top,
      pos: topPos,
      level: gusts >= GUST_STOP ? 'stop' : gusts >= GUST_WARN ? 'warn' : 'ok',
    });
  }
  return out;
}

function hash(s) {
  let x = 0;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x;
}
