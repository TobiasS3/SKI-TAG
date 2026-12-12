// Demo-Modus für die Test-Codes (SKUL38, BURO42, PRIV55, K7M2X9, BERG27 …): alles läuft im Handy, ohne Server.
// Die Lehrer fahren vorberechnete Wege durchs Pistennetz (tools/demo-strecken.py), die Kinder hängen sich an.
// Gleiche Datenformen wie der Server, damit die Ansichten nicht wissen müssen, woher die Daten kommen.

import type { Durchgang, Einsatz, Ergebnis, Gruppe, KursLive, Mitglied, Position, Route, Schueler, Skischule } from '../types';
import { abstandM, linieLaenge } from '../geo';

import codesJson from './codes.json';
import schoolJson from './school.json';
import groupsJson from './groups.json';
import streckenJson from './strecken.json';

type Punkt = [number, number, number, number]; // lat, lng, alt, art (0 Piste, 1 Lift)
const strecken = streckenJson as unknown as Record<string, Punkt[]>;

const T0 = Date.now();
const tick = () => Math.floor((Date.now() - T0) / 1000);

export const demoCodes = codesJson as {
  code: string;
  role: string;
  name: string;
  chip?: string;
  group?: string;
  school?: string;
  staff?: string;
}[];

// --- Skischulen (im Speicher, eine Änderung gilt bis die App neu startet) ------------------------------

type RohGruppe = Omit<Gruppe, 'id' | 'kids'> & { kids?: (Schueler & { drifter?: boolean })[] };
type RohSchule = { name: string; type?: 'school' | 'private'; phone?: string; office?: string; groups: Record<string, RohGruppe> };
const schulen: Record<string, RohSchule> = JSON.parse(JSON.stringify(schoolJson));

export function demoSchule(id: string): Skischule | null {
  const s = schulen[id];
  if (!s) return null;
  const groups: Record<string, Gruppe> = {};
  for (const [gid, g] of Object.entries(s.groups)) groups[gid] = { ...g, id: gid, kids: (g.kids || []).map((k) => ({ ...k, battery: akku(k.chip) })) };
  return { id, name: s.name, type: s.type, phone: s.phone, office: s.office, groups };
}

function schuleVon(gid: string) {
  for (const [sid, s] of Object.entries(schulen)) if (s.groups[gid]) return { sid, s, g: s.groups[gid] };
  return null;
}

/** Welche Strecke fährt der Lehrer dieser Gruppe? Gruppen ohne eigene fahren eine fremde, zeitversetzt. */
function streckeVon(gid: string): { pts: Punkt[]; versatz: number } {
  if (strecken[gid]) return { pts: strecken[gid], versatz: 0 };
  const namen = Object.keys(strecken);
  const i = Math.abs(hash(gid)) % namen.length;
  return { pts: strecken[namen[i]], versatz: 400 };
}

function lehrerBei(gid: string, t: number): Punkt {
  const { pts, versatz } = streckeVon(gid);
  return pts[(t + versatz) % pts.length];
}

const zurueckgerufen = new Map<string, number>(); // Chip → Zeit des Anpiepsens

function kindPos(gid: string, kind: Schueler & { drifter?: boolean }, i: number, t: number): Position {
  // Jedes Kind fährt ein paar Sekunden hinter dem Lehrer. Der „drifter“ fällt nach 35 s zurück, bis man ihn anpiepst.
  let lag = 2 + i * 1.4;
  const ruf = zurueckgerufen.get(kind.chip || '') ?? 0;
  if (kind.drifter && t > 35 && Date.now() - ruf > 40000) lag = 13;
  const a = lehrerBei(gid, Math.max(0, Math.floor(t - lag)));
  const b = lehrerBei(gid, Math.max(0, Math.floor(t - lag) + 1));
  const f = t - lag - Math.floor(t - lag);
  const s = Date.now() / 1000;
  const w = i * 2.4;
  return {
    chip: kind.chip || '',
    student: kind.student,
    lat: a[0] + (b[0] - a[0]) * f + Math.sin(w) * 0.00012 + Math.sin(s * 0.7 + i) * 0.00003,
    lng: a[1] + (b[1] - a[1]) * f + Math.cos(w) * 0.00016 + Math.cos(s * 0.6 + i) * 0.00004,
    alt: a[2],
    kind: a[3] ? 'lift' : 'piste',
    battery: akku(kind.chip),
    time: Date.now(),
  };
}

function kursJetzt(gid: string): KursLive {
  const found = schuleVon(gid);
  if (!found) return { teacher: null, kids: [] };
  const t = tick() + (Date.now() % 1000) / 1000;
  const p = lehrerBei(gid, Math.floor(t));
  return {
    teacher: { chip: found.g.teacherChip || '', lat: p[0], lng: p[1], alt: p[2], kind: p[3] ? 'lift' : 'piste', time: Date.now() },
    kids: (found.g.kids || []).filter((k) => k.chip).map((k, i) => kindPos(gid, k, i, t)),
  };
}

/** Takt für alles Live: einmal je Sekunde */
function takt(fn: () => void) {
  fn();
  const id = setInterval(fn, 1000);
  return () => clearInterval(id);
}

export const demo = {
  kurs: (gid: string, cb: (k: KursLive) => void) => takt(() => cb(kursJetzt(gid))),

  schuleLive(sid: string, cb: (g: Record<string, KursLive>) => void) {
    return takt(() => {
      const out: Record<string, KursLive> = {};
      for (const gid of Object.keys(schulen[sid]?.groups || {})) out[gid] = kursJetzt(gid);
      cb(out);
    });
  },

  anpiepsen(chips: string[]) {
    for (const c of chips) zurueckgerufen.set(c, Date.now());
    return { ok: true as const };
  },

  gruppeWechseln(sid: string, student: string, zu: string) {
    const s = schulen[sid];
    if (!s) return { ok: false as const, error: 'Skischule nicht gefunden' };
    if (s.type === 'private') return { ok: false as const, error: 'Privatlehrer haben nur eine Gruppe' };
    for (const g of Object.values(s.groups)) {
      const i = (g.kids || []).findIndex((k) => k.student === student);
      if (i < 0) continue;
      const [kind] = g.kids!.splice(i, 1);
      (s.groups[zu].kids ||= []).push({ ...kind, drifter: false });
      return { ok: true as const };
    }
    return { ok: false as const, error: 'Schüler nicht gefunden' };
  },

  // --- Gast: eigene Gruppe (Familie) ----------------------------------------------------------------
  gaesteGruppe(id: string): { name: string; members: Mitglied[] } | null {
    const g = (groupsJson as Record<string, { name: string; members: Mitglied[] }>)[id];
    return g ? { name: g.name, members: g.members.map(({ chip, name, color, kid }) => ({ chip, name, color, kid })) } : null;
  },
  gaesteLive(members: Mitglied[], cb: (p: Position[]) => void) {
    return takt(() => {
      const t = tick() + (Date.now() % 1000) / 1000;
      cb(members.map((m, i) => {
        const p = kindPos('FAM', { student: m.chip, chip: m.chip, name: m.name }, i * 2, t + 6);
        return { ...p, student: undefined };
      }));
    });
  },

  // --- Bergbahn: alle Chips und Einsätze --------------------------------------------------------------
  flotte(cb: (p: Position[]) => void) {
    return takt(() => {
      const alle: Position[] = [];
      for (const sid of Object.keys(schulen)) for (const gid of Object.keys(schulen[sid].groups)) {
        const k = kursJetzt(gid);
        if (k.teacher) alle.push(k.teacher);
        alle.push(...k.kids);
      }
      cb(alle);
    });
  },
  einsaetze(): Einsatz[] {
    const p = kursJetzt('BLAU').kids.find((k) => k.chip === 'CHIP-0212');
    return [
      { id: 'A-1', type: 'search', chip: 'CHIP-0212', name: 'Felix (Bambini Blau)', pos: p ? [p.lat, p.lng] : undefined, at: T0 - 4 * 60000, status: 'new', school: 'SKS-KITZ' },
    ];
  },

  // --- Route nachfahren --------------------------------------------------------------------------------
  routen: (gid: string) => Object.values(routen).filter((r) => r.group === gid).sort((a, b) => b.startAt - a.startAt).map(ohneLinie),
  route: (id: string) => (routen[id] ? ansicht(routen[id]) : null),

  routeStarten(gid: string, name?: string) {
    const busy = Object.values(routen).find((r) => r.group === gid && r.status === 'recording');
    if (busy) return { ok: false as const, error: `Es läuft schon eine Aufnahme („${busy.name}“)` };
    const n = Object.values(routen).filter((r) => r.group === gid).length + 1;
    const r: DemoRoute = {
      id: `RT-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, group: gid, name: name?.trim() || `Route ${n}`,
      teacher: schuleVon(gid)?.g.teacher, status: 'recording', startAt: Date.now(), runs: [], startTick: tick(),
    };
    routen[r.id] = r;
    return { ok: true as const, ...ansicht(r) };
  },

  routeBeenden(id: string) {
    const r = routen[id];
    if (!r || r.status !== 'recording') return { ok: false as const, error: 'Diese Route ist schon aufgenommen' };
    const line = spur(r.group, r.startTick, tick());
    const len = linieLaenge(line);
    if (line.length < 5 || len < 50) return { ok: false as const, error: 'Die Route ist noch zu kurz (mindestens 50 m)' };
    Object.assign(r, { status: 'ready', endAt: Date.now(), line, length: Math.round(len), seconds: line.length, drop: Math.round(line.reduce((m, p, i) => (i && p[2] < line[i - 1][2] ? m + line[i - 1][2] - p[2] : m), 0)) });
    return { ok: true as const, ...ansicht(r) };
  },

  nachfahrenStarten(id: string) {
    const r = routen[id];
    if (!r || r.status !== 'ready') return { ok: false as const, error: 'Die Route ist noch nicht fertig aufgenommen' };
    for (const run of r.runs) if (!run.endAt) einfrieren(r, run);
    r.runs.push({ id: `${r.id}-${r.runs.length + 1}`, startAt: Date.now(), endAt: null, open: true, results: [] });
    return { ok: true as const, ...ansicht(r) };
  },

  nachfahrenBeenden(id: string, runId: string) {
    const r = routen[id];
    const run = r?.runs.find((x) => x.id === runId);
    if (!r || !run) return { ok: false as const, error: 'Durchgang nicht gefunden' };
    einfrieren(r, run);
    return { ok: true as const, ...ansicht(r) };
  },

  routeLoeschen(id: string) {
    delete routen[id];
    return { ok: true as const };
  },
};

// --- Routen im Speicher ----------------------------------------------------------------------------------

type DemoRoute = Route & { startTick: number; frozen?: Record<string, Ergebnis[]> };
const routen: Record<string, DemoRoute> = {};

function spur(gid: string, von: number, bis: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let t = von; t <= bis; t++) {
    const p = lehrerBei(gid, t);
    out.push([p[0], p[1], p[2]]);
  }
  return out;
}

const ohneLinie = (r: DemoRoute): Route => {
  const { line, sofar, startTick, frozen, ...rest } = ansicht(r) as DemoRoute;
  return rest as Route;
};

function ansicht(r: DemoRoute): Route {
  const base: Route = { ...r, runs: r.runs.map((run) => ({ ...run, results: run.endAt ? r.frozen?.[run.id] || [] : ergebnisse(r, run) })) };
  if (r.status === 'recording') base.sofar = spur(r.group, r.startTick, tick()).map(([a, b]) => [a, b]);
  return base;
}

function einfrieren(r: DemoRoute, run: Durchgang) {
  (r.frozen ||= {})[run.id] = ergebnisse(r, run);
  run.endAt = Date.now();
  run.open = false;
}

/**
 * Jedes Kind fährt die Linie mit eigenem Fehler nach: manche genau, manche weit daneben, eines startet spät.
 * Die Zahlen rechnen sich nur aus der Zeit seit dem Start, das reicht für die Vorführung.
 */
function ergebnisse(r: DemoRoute, run: Durchgang): Ergebnis[] {
  const line = r.line || [];
  const kids = (schuleVon(r.group)?.g.kids || []).filter((k) => k.chip);
  const dt = (Date.now() - run.startAt) / 1000;
  const out: Ergebnis[] = kids.map((k, i) => {
    const zufall = wuerfel(`${run.id}${k.student}`);
    const spaet = zufall() * 10 + i * 0.8; // Startverzug in s
    const tempo = 1.1 + zufall() * 0.6; // schneller als der Lehrer, sonst dauert die Vorführung zu lang
    const fehler = 1.8 + zufall() ** 1.6 * 12; // mittlere Abweichung in m, 1,8 bis 13,8, meistens eher genau
    const fortschritt = Math.max(0, Math.min(1, ((dt - spaet) * tempo) / Math.max(1, line.length)));
    const bis = Math.max(1, Math.floor(fortschritt * line.length));
    const path = line.slice(0, bis).map(([la, ln], j): [number, number] => {
      const welle = Math.sin(j / 4 + i) * fehler;
      return [la + (welle / 111320) * 0.7, ln + (welle / 75000) * 0.7];
    });
    const state: Ergebnis['state'] = fortschritt >= 1 ? 'finished' : fortschritt > 0 ? 'riding' : 'waiting';
    const abw = state === 'waiting' ? null : Math.round(fehler * (0.8 + 0.2 * fortschritt) * 10) / 10;
    return {
      student: k.student, name: k.name, color: k.color, chip: k.chip || undefined, state, progress: fortschritt,
      deviation: abw, corridor: abw == null ? null : Math.max(0, Math.min(100, Math.round(100 - abw * 5.5))),
      seconds: state === 'finished' ? Math.round(line.length / tempo) : null, path,
    };
  });
  const ord = { finished: 0, riding: 1, waiting: 2 } as const;
  out.sort((a, b) => ord[a.state] - ord[b.state] || (a.state === 'finished' ? (a.deviation ?? 99) - (b.deviation ?? 99) : (b.progress ?? 0) - (a.progress ?? 0)));
  let platz = 0;
  for (const e of out) e.place = e.state === 'finished' ? ++platz : null;
  return out;
}

// --- Kleinkram ---------------------------------------------------------------------------------------------

function akku(chip?: string | null) {
  return chip ? 60 + (Math.abs(hash(chip)) % 38) : undefined;
}

/** Wiederholbare Zufallszahlen 0…1 aus einem Text (mulberry32) */
function wuerfel(text: string) {
  let a = hash(text) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string) {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

export { abstandM };
