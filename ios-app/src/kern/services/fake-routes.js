// AUS DER BROWSER-APP KOPIERT (js/services/fake-routes.js) mit tools/kern-holen.mjs. Nicht hier ändern.
// Fake-Server für „Route nachfahren“ (Skischule). Wird NUR von api.js benutzt, solange config.fakeData gilt.
//
// Aufnahme: nimmt die Spur des Fake-Lehrers (fake-ops.js) ab dem Start. Nachfahren: jedes Kind fährt die Linie
// mit eigenem Fehler nach (manche genau, manche weit daneben, eines kürzt ab, eines startet spät). Die Spuren
// rechnen sich aus der Zeit, darum sieht ein zweiter Tab (Büro) dieselbe Rangliste. Gespeichert im localStorage.

import { load, save } from '../core/storage.js';
import { emit } from '../core/events.js';
import { isoDay } from '../utils/time.js';
import { scoreRun, rank, lineFrom } from './route-score.js';
import { teacherTrail } from './fake-ops.js';
import { getSchool } from './fake-school.js';

const key = () => `routes-${isoDay()}`;
const all = () => load(key(), {});
const store = (routes) => { save(key(), routes); emit('routes:changed'); };
const fail = (error) => ({ ok: false, error });

export async function listRoutes(groupId) {
  const routes = Object.values(all()).filter((r) => r.group === groupId && !r.archived).sort((a, b) => b.startAt - a.startAt);
  return Promise.all(routes.map((r) => view(r, false)));
}

export async function startRoute(school, groupId, name) {
  const routes = all();
  const busy = Object.values(routes).find((r) => r.group === groupId && r.status === 'recording' && !r.archived);
  if (busy) return fail(`Es läuft schon eine Aufnahme („${busy.name}“)`);
  const g = (await getSchool(school))?.groups[groupId];
  const n = Object.values(routes).filter((r) => r.group === groupId).length + 1;
  const r = {
    id: `RT-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, school, group: groupId, name: name || `Route ${n}`,
    teacher: g?.teacher || '', status: 'recording', startAt: Date.now(), runs: [],
  };
  routes[r.id] = r;
  store(routes);
  return { ok: true, ...(await view(r)) };
}

export async function getRoute(id) {
  const r = all()[id];
  return r && !r.archived ? view(r) : null;
}

export async function stopRoute(id) {
  const routes = all();
  const r = routes[id];
  if (!r || r.status !== 'recording') return fail('Diese Route ist schon aufgenommen');
  const made = lineFrom(teacherTrail(r.group).filter((p) => p.time >= r.startAt));
  if (made.error) return fail(made.error);
  Object.assign(r, made, { status: 'ready', endAt: Date.now() });
  store(routes);
  return { ok: true, ...(await view(r)) };
}

export async function startRun(id) {
  const routes = all();
  const r = routes[id];
  if (!r || r.status !== 'ready') return fail('Die Route ist noch nicht fertig aufgenommen');
  for (const run of r.runs) if (!run.endAt) await close(r, run);
  r.runs.push({ id: `${r.id}-${r.runs.length + 1}`, startAt: Date.now(), endAt: null });
  store(routes);
  return { ok: true, ...(await view(r)) };
}

export async function stopRun(id, runId) {
  const routes = all();
  const r = routes[id];
  const run = r?.runs.find((x) => x.id === runId);
  if (!run) return fail('Durchgang nicht gefunden');
  if (!run.endAt) await close(r, run);
  store(routes);
  return { ok: true, ...(await view(r)) };
}

export async function deleteRoute(id) {
  const routes = all();
  if (routes[id]) routes[id].archived = Date.now();
  store(routes);
  return { ok: true };
}

async function close(r, run) {
  run.endAt = Date.now();
  run.results = await results(r, run);
}

async function view(r, withLine = true) {
  const runs = [];
  for (const run of r.runs) runs.push({ ...run, open: !run.endAt, results: run.results || await results(r, run) });
  const out = { ...r, runs };
  if (!withLine) delete out.line;
  if (r.status === 'recording' && withLine) out.sofar = teacherTrail(r.group).filter((p) => p.time >= r.startAt).map((p) => [p.lat, p.lng]);
  return out;
}

// --- Kinder fahren nach ------------------------------------------------------------------------

async function results(r, run) {
  const g = (await getSchool(r.school))?.groups[r.group];
  const kids = (g?.kids || []).filter((k) => k.chip);
  const to = run.endAt ?? Date.now();
  return rank(kids.map((kid, i) => ({
    student: kid.student, name: kid.name, color: kid.color, chip: kid.chip,
    ...scoreRun(r, rideOf(r, run, kid, i, kids.length, to)),
  })));
}

/**
 * Spur eines Fake-Kindes: startet nach und nach, fährt die Linie des Lehrers mit eigenem Fehler.
 * Profil aus der Schüler-Nummer, damit jeder Tab dasselbe Ergebnis bekommt.
 */
function rideOf(r, run, kid, i, n, to) {
  const rnd = (k) => (hash(`${kid.student}·${run.id}·${k}`) % 1000) / 1000;
  const wobble = [1.2, 2.5, 4, 6, 9, 14][Math.floor(rnd(1) * 6)];     // so weit fährt es seitlich daneben (m)
  const delay = 5 + i * 7 + (i === n - 1 && n > 3 ? 50 : 0);          // das letzte Kind startet spät
  const cut = i === 2 && n > 3;                                        // eines kürzt die Kurven ab
  const secs = Math.max(20, (r.seconds || 60) * (1.1 + rnd(2) * 0.6)); // Kinder sind etwas langsamer
  const xy = project(r.line[0]);
  const L = r.line.map((p) => xy.to(p));
  const cum = [0];
  for (let k = 1; k < L.length; k++) cum.push(cum[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1]));
  const len = cum[cum.length - 1];
  const pts = [];
  for (let t = run.startAt + delay * 1000; t <= to; t += 2000) {
    const f = Math.min(1, (t - run.startAt - delay * 1000) / (secs * 1000));
    const s = f * len;
    let k = 1;
    while (k < L.length - 1 && cum[k] < s) k++;
    const span = cum[k] - cum[k - 1] || 1;
    const u = Math.min(1, (s - cum[k - 1]) / span);
    let x = L[k - 1][0] + u * (L[k][0] - L[k - 1][0]);
    let y = L[k - 1][1] + u * (L[k][1] - L[k - 1][1]);
    // seitlich: quer zur Richtung, als Welle mit eigener Phase
    const dx = L[k][0] - L[k - 1][0], dy = L[k][1] - L[k - 1][1], dl = Math.hypot(dx, dy) || 1;
    const side = wobble * Math.sin(s / 38 + rnd(3) * 6) + (rnd(4) - 0.5) * wobble * 0.6;
    x += (-dy / dl) * side;
    y += (dx / dl) * side;
    if (cut) { // Abkürzung: halb zur Geraden Start → Ziel hin
      const gx = L[0][0] + f * (L[L.length - 1][0] - L[0][0]), gy = L[0][1] + f * (L[L.length - 1][1] - L[0][1]);
      x = x * 0.45 + gx * 0.55;
      y = y * 0.45 + gy * 0.55;
    }
    const [lat, lng] = xy.from([x, y]);
    pts.push({ lat, lng, time: t });
    if (f >= 1 && pts.length > 2 && t - pts[0].time > secs * 1000 + 6000) break;
  }
  return pts;
}

function project(ref) {
  const kx = Math.cos((ref[0] * Math.PI) / 180) * 111320, ky = 110540;
  return {
    to: (p) => [(p[1] - ref[1]) * kx, (p[0] - ref[0]) * ky],
    from: ([x, y]) => [ref[0] + y / ky, ref[1] + x / kx],
  };
}

function hash(text) {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h >>> 0;
}
