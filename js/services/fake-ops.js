// Fake-Server für Bergbahn und Skischule: Einsätze (SOS, Suche), alle Miet-Chips, Skikurs-Gruppen.
// Wird NUR von api.js benutzt. Sobald der echte Server läuft, fällt diese Datei weg.
//
// Einsätze liegen im Browser (localStorage) – so sieht ein zweiter Tab sie auch:
// Gast drückt SOS in Tab 1 → Bergbahn bekommt den Alarm in Tab 2.

import { config } from '../config.js';
import { load, save } from '../core/storage.js';
import { emit, on } from '../core/events.js';
import { now, isoDay } from '../utils/time.js';
import { distance } from '../map/geo.js';
import { nearestNode, placeLabel } from './slopes.js';
import { simulateChip } from './fake-chip.js';

const OFFER_S = 60;          // so lange hat ein Mitarbeiter Zeit zum Annehmen, dann der Nächste
const COLLEAGUE_ACCEPT_S = 7; // Kollegen (nicht du) nehmen nach ein paar Sekunden an
const COLLEAGUE_DONE_S = 60;  // … und sind nach einer Minute vor Ort fertig
const RESCUE_SPEED = 5.5;     // m/s – Pistenrettung mit Skidoo/Ski
const RESCUE_START = 120;     // s – bis der Helfer losfährt

// v2: mit Schichtbeginn und Ticker – ältere Testdaten im Browser werden nicht weiterverwendet
export const opsKey = () => `ops-v3-${isoDay()}`;
const key = opsKey;
const getJSON = (path) => fetch(path).then((r) => r.json());

// --- Einsätze -------------------------------------------------------------------------

let staffList = null;
let chipList = null;       // alle Miet-Chips heute (nur Stammdaten, keine Positionen)
let state = null;          // { alarms: [], staffState: { id: 'break' }, incomingDone }
const tickStart = Date.now();

async function ready() {
  if (!staffList) staffList = await getJSON('data/fake/staff.json');
  if (!chipList) chipList = await getJSON('data/fake/chips.json');
  if (!state) state = load(key(), null);
  if (!state) {
    const seed = await getJSON('data/fake/alarms.json');
    const t = now().getTime();
    const ago = (m) => (m == null ? null : t - m * 60000);
    state = {
      alarms: seed.today.map((a) => {
        const staff = staffById(a.staff);
        const alarm = {
          id: a.id, type: a.type, source: a.source, chip: a.chip, pos: a.pos, battery: a.battery,
          place: placeText(a.pos), person: personOf(a.chip),
          at: ago(a.ago), status: a.status, staff: a.staff, offered: [a.staff], offeredAt: ago(a.ago),
          acceptedAt: ago(a.acceptedAgo), onsiteAt: ago(a.onsiteAgo), doneAt: ago(a.doneAgo), outcome: a.outcome || null,
          log: [],
        };
        alarm.eta = eta(staff, alarm.pos);
        alarm.log.push(entry(alarm.at, 'created'), entry(alarm.at, 'offered', { name: staff.name }));
        if (alarm.acceptedAt) alarm.log.push(entry(alarm.acceptedAt, 'accepted', { name: staff.name }));
        if (alarm.onsiteAt) alarm.log.push(entry(alarm.onsiteAt, 'onsite', { name: staff.name }));
        if (alarm.doneAt) alarm.log.push(entry(alarm.doneAt, 'done', { outcome: alarm.outcome }));
        return alarm;
      }),
      staffState: {},
      incoming: seed.incoming,
      incomingDone: false,
      // Ticker „Was passiert“: Meldungen der Mitarbeiter und Lift-Änderungen (Beispiele vom Vormittag)
      feed: (seed.feed || []).map((f) => ({ ...f, at: ago(f.ago), ago: undefined })),
      shiftInfo: {},
      // Kollegen sind schon seit dem Morgen im Dienst
      staffSince: Object.fromEntries((seed.team || []).map((x) => [x.id, ago(x.ago)])),
      staffLog: (seed.team || []).map((x) => ({ at: ago(x.ago), id: x.id, value: 'start', station: staffById(x.id)?.station })),
    };
    persist();
  }
  return state;
}

const staffById = (id) => staffList.find((s) => s.id === id);

/** Ausgangspunkt eines Mitarbeiters: die Station, die er beim Schichtbeginn gewählt hat (sonst aus staff.json) */
function base(id) {
  const info = state?.shiftInfo?.[id];
  const s = staffById(id);
  return info?.pos || [s.lat, s.lng];
}

/** Wer trägt den Chip? Nur Stammdaten vom Mietbeleg – kein Name (DSGVO). */
function personOf(chip) {
  const c = chipList.find((x) => x.id === chip);
  return c ? { kind: c.kind, rental: c.rental, point: c.point, since: c.since } : null;
}

/** Ort als Text („21 Streif“) – bleibt im Protokoll, wenn die Position nach dem Einsatz gelöscht wird */
function placeText(pos) {
  try {
    return placeLabel(pos);
  } catch {
    return null; // Pistennetz noch nicht geladen
  }
}
const entry = (at, k, vars = {}) => ({ at, key: k, vars });
const eta = (staff, pos) => RESCUE_START + distance(base(staff.id), pos) / RESCUE_SPEED;

function persist() {
  save(key(), state);
  emit('ops:changed');
}

// Anderer Tab hat etwas geändert → neu laden
addEventListener('storage', (e) => {
  if (e.key !== `skitag.${key()}`) return;
  state = load(key(), state);
  emit('ops:changed');
});

/** Hat dieser Mitarbeiter gerade einen Einsatz? */
const busy = (id) => state.alarms.some((a) => (a.staff === id || a.backup === id) && (a.status === 'accepted' || a.status === 'onsite'));

/** Im Dienst = Schicht begonnen (Kollegen ohne Schichtbeginn bekommen keine Alarme) */
const onDuty = (id) => !!state.staffSince?.[id] && state.staffState[id] !== 'off'; // 'off' = abgemeldet

/** Nächster freier Mitarbeiter (nicht in Pause, nicht im Einsatz, noch nicht gefragt). Pistenrettung zuerst. */
function nearestFree(pos, skip = []) {
  const free = staffList.filter((s) => !skip.includes(s.id) && onDuty(s.id) && !busy(s.id) && state.staffState[s.id] !== 'break');
  const role = (s) => state.shiftInfo?.[s.id]?.role || s.role;
  const rank = (s) => distance(pos, base(s.id)) * (['Pistenrettung', 'rescue'].includes(role(s)) ? 1 : 1.6);
  return free.sort((a, b) => rank(a) - rank(b))[0] || null;
}

/** Wo ist ein Mitarbeiter gerade? Unterwegs zum Einsatz → dazwischen, vor Ort → beim Einsatz. */
export function staffPosition(id) {
  const [lat, lng] = base(id);
  const a = state?.alarms.find((x) => x.staff === id && (x.status === 'accepted' || x.status === 'onsite'));
  if (!a) return { pos: [lat, lng], f: 0 };
  if (a.status === 'onsite') return { pos: a.pos, f: 1, alarm: a.id };
  const f = Math.min(1, (((now().getTime() - a.acceptedAt) / 1000) * config.simSpeed) / a.eta);
  return { pos: [lat + (a.pos[0] - lat) * f, lng + (a.pos[1] - lng) * f], f, alarm: a.id };
}

/** Neuer Einsatz (SOS vom Chip/aus der App, Suche von der Skischule). Geht an den nächsten freien Mitarbeiter. */
export async function createAlarm(data) {
  await ready();
  // Suchauftrag von der Bergbahn: Nur der Server kennt die Position des Chips
  if (!data.pos) data = { ...data, ...locate(data.chip) };
  const t = now().getTime();
  const staff = nearestFree(data.pos);
  const alarm = {
    id: `${data.type === 'search' ? 'SUCHE' : 'SOS'}-${Math.random().toString(16).slice(2, 6).toUpperCase()}`,
    status: 'new', at: t, offeredAt: t, offered: staff ? [staff.id] : [], staff: staff?.id ?? null,
    outcome: null, log: [entry(t, 'created')], place: placeText(data.pos), person: personOf(data.chip), ...data,
  };
  alarm.eta = staff ? eta(staff, alarm.pos) : null;
  if (staff) alarm.log.push(entry(t, 'offered', { name: staff.name }));
  state.alarms.unshift(alarm);
  persist();
  return { alarm, staff };
}

export async function updateAlarm(id, action, extra = {}) {
  await ready();
  const a = state.alarms.find((x) => x.id === id);
  if (!a) return null;
  const t = now().getTime();
  const name = (sid) => staffById(sid)?.name ?? '–';
  if (action === 'accept') {
    if (extra.staff && extra.staff !== a.staff) {
      a.staff = extra.staff;
      a.offered.push(extra.staff);
      a.eta = eta(staffById(extra.staff), a.pos);
    }
    a.status = 'accepted';
    a.acceptedAt = t;
    a.log.push(entry(t, 'accepted', { name: name(a.staff) }));
    // Automatisch: Chip vibriert „Hilfe kommt“ – auch ein Gast ohne App weiß dann Bescheid
    signal([a.chip]);
    a.log.push(entry(t, 'helpSent'));
  } else if (action === 'pass' || action === 'timeout') {
    const from = a.staff;
    const next = nearestFree(a.pos, a.offered);
    a.log.push(entry(t, action === 'pass' ? 'passed' : 'timeout', { name: name(from) }));
    a.staff = next?.id ?? null;
    a.status = 'new';
    a.offeredAt = t;
    if (next) {
      a.offered.push(next.id);
      a.eta = eta(next, a.pos);
      a.log.push(entry(t, 'offered', { name: next.name }));
    }
  } else if (action === 'onsite') {
    a.status = 'onsite';
    a.onsiteAt = t;
    a.log.push(entry(t, 'onsite', { name: name(a.staff) }));
  } else if (action === 'done') {
    a.status = 'done';
    a.doneAt = t;
    a.outcome = extra.outcome;
    a.note = extra.note || null;
    a.report = extra.report || null; // Einsatzbericht: { kind, transport, police } – keine Gesundheitsdaten
    a.log.push(entry(t, 'done', { outcome: extra.outcome }));
  } else if (action === 'help') {
    signal([a.chip]);
    a.log.push(entry(t, 'helpSent'));
  } else if (action === 'beep') {
    signal([a.chip]);
    a.log.push(entry(t, 'beep', { name: name(extra.staff) }));
  } else if (action === 'backup') {
    // Verstärkung: nächster freie Kollege (nicht der Helfer selbst) kommt dazu
    const next = nearestFree(a.pos, [a.staff, a.backup].filter(Boolean));
    if (next) a.backup = next.id;
    a.log.push(entry(t, next ? 'backup' : 'backupNone', { name: next?.name ?? '' }));
  } else if (action === 'note') {
    a.log.push(entry(t, 'note', { text: extra.text }));
  }
  persist();
  return a;
}

/** Schichtbeginn: Aufgabe und Station für heute (Station = Ausgangspunkt für „nächster freier Mitarbeiter“) */
export async function startShift(id, { role, station, pos }) {
  await ready();
  const t = now().getTime();
  const first = !state.staffSince?.[id];
  (state.shiftInfo ??= {})[id] = { role, station, pos };
  delete state.staffState[id];
  (state.staffSince ??= {})[id] = t;
  (state.staffLog ??= []).push({ at: t, id, value: first ? 'start' : 'station', station });
  persist();
}

/** Ticker: Meldung an alle (Schnellauswahl + Text) oder Lift-Änderung. entry: { kind, tag?, text?, place?, by, lift?, status?, reason? } */
export async function postFeed(entry) {
  await ready();
  (state.feed ??= []).push({ ...entry, at: now().getTime() });
  persist();
}

export async function setStaffState(id, value) {
  await ready();
  if (value === 'free') delete state.staffState[id];
  else state.staffState[id] = value;
  const t = now().getTime();
  (state.staffSince ??= {})[id] = t;
  (state.staffLog ??= []).push({ at: t, id, value }); // Schicht-Protokoll: Dienst / Pause mit Uhrzeit
  persist();
}

// --- Schlusskontrolle -----------------------------------------------------------------------
// Abschnitte, die am Abend abgefahren werden. chips = Miet-Chips, die noch drin sind (nur die Zahl!).
const SECTORS = [
  { id: 'S1', name: 'Hahnenkamm · Streif', pos: [47.4268, 12.3725], chips: 6 },
  { id: 'S2', name: 'Ehrenbachhöhe · Fleckalm', pos: [47.4186, 12.3593], chips: 9 },
  { id: 'S3', name: 'Steinbergkogel', pos: [47.4023, 12.3674], chips: 4 },
  { id: 'S4', name: 'Pengelstein · Kasereck', pos: [47.3951, 12.3317], chips: 7 },
  { id: 'S5', name: 'Resterhöhe · Pass Thurn', pos: [47.3656, 12.3806], chips: 5 },
  { id: 'S6', name: 'Ganslern · Talabfahrt Kitzbühel', pos: [47.4422, 12.376], chips: 3 },
];
const SWEEP_CHECK_S = 45; // Kollegen brauchen so lange für ihren Abschnitt

export async function sweepAction(action, { sector, staff } = {}) {
  await ready();
  const t = now().getTime();
  if (action === 'start') {
    if (state.sweep) return state.sweep;
    state.sweep = { startedAt: t, unreturned: 1, sectors: SECTORS.map((s) => ({ ...s, status: 'open', by: null, at: null })) };
    (state.feed ??= []).push({ kind: 'sweep', status: 'start', at: t });
  } else {
    const s = state.sweep?.sectors.find((x) => x.id === sector);
    if (!s) return null;
    if (action === 'claim' && s.status === 'open') Object.assign(s, { status: 'checking', by: staff, at: t });
    if (action === 'clear') Object.assign(s, { status: 'clear', by: staff ?? s.by, at: t, chips: 0 });
    if (state.sweep.sectors.every((x) => x.status === 'clear')) (state.feed ??= []).push({ kind: 'sweep', status: 'done', at: t });
  }
  persist();
  return state.sweep;
}

/** „Server“: Gäste fahren ins Tal (Zahl sinkt), Kollegen übernehmen Abschnitte und melden sie frei */
function simulateSweep(me) {
  const sw = state.sweep;
  if (!sw) return;
  const real = Date.now();
  let changed = false;
  for (const s of sw.sectors) {
    if (s.status !== 'clear' && s.chips > 0 && Math.random() < 0.08) {
      s.chips -= 1;
      changed = true;
    }
  }
  // Den Abschnitt am nächsten bei mir lassen die Kollegen eine Minute lang für mich frei
  const mine = sw.sectors.filter((s) => s.status === 'open').sort((a, b) => distance(base(me), a.pos) - distance(base(me), b.pos))[0];
  const startedReal = sw.startedReal ??= real;
  for (const s of sw.sectors) {
    if (s.status === 'open' && s !== mine && Math.random() < 0.12) {
      const free = staffList.find((x) => x.id !== me && onDuty(x.id) && !busy(x.id) && state.staffState[x.id] !== 'break'
        && !sw.sectors.some((y) => y.by === x.id && y.status === 'checking'));
      if (free) {
        Object.assign(s, { status: 'checking', by: free.id, at: now().getTime(), claimedReal: real });
        changed = true;
      }
    } else if (s.status === 'open' && s === mine && real - startedReal > 60000 && Math.random() < 0.05) {
      const free = staffList.find((x) => x.id !== me && onDuty(x.id) && !busy(x.id) && !sw.sectors.some((y) => y.by === x.id && y.status === 'checking'));
      if (free) {
        Object.assign(s, { status: 'checking', by: free.id, at: now().getTime(), claimedReal: real });
        changed = true;
      }
    } else if (s.status === 'checking' && s.by !== me && real - (s.claimedReal || real) > SWEEP_CHECK_S * 1000) {
      Object.assign(s, { status: 'clear', at: now().getTime(), chips: 0 });
      changed = true;
    }
  }
  if (changed) persist();
}

/**
 * Einsätze beobachten. cb({ alarms, staffState, staffPos }) bei jeder Änderung und jede Sekunde.
 * me = eigene Mitarbeiter-ID: dein Alarm wartet auf dich (60 s), Kollegen nehmen von selbst an.
 * Ohne me (Skischule) wird nur zugeschaut.
 */
export function watchAlarms(cb, { me = null } = {}) {
  let stopped = false;
  const send = () => {
    if (stopped || !state) return;
    const staffPos = Object.fromEntries(staffList.map((s) => [s.id, staffPosition(s.id)]));
    // Schicht-Protokoll: jeder sieht nur seine eigenen Pausen
    const shift = me ? (state.staffLog || []).filter((e) => e.id === me) : [];
    cb({
      alarms: state.alarms, staffState: state.staffState, staffSince: state.staffSince || {}, shift, staffPos,
      shiftInfo: state.shiftInfo || {}, teamLog: state.staffLog || [], feed: state.feed || [], sweep: state.sweep || null,
    });
  };
  const off = on('ops:changed', send);
  let timer = 0;
  ready().then(() => {
    if (stopped) return;
    // Dienstbeginn macht der Mitarbeiter selbst (Station wählen) – siehe startShift
    send();
    timer = setInterval(() => {
      // „Server“ läuft nur im Bergbahn-Tab – sonst nehmen Skischul- oder Gäste-Tabs Alarme an
      if (me) {
        simulate(me);
        simulateSweep(me);
      }
      send();
    }, 1000);
  });
  return () => {
    stopped = true;
    off();
    clearInterval(timer);
  };
}

/** „Der Server“: Kollegen reagieren, Helfer kommen an, nicht angenommene Alarme gehen weiter. */
function simulate(me) {
  const t = now().getTime();
  const since = (at) => (t - Math.max(at, t - (Date.now() - tickStart))) / 1000; // Zeit seit at, frühestens ab Seitenstart
  // Beispiel-Alarm kurz nach dem Login (einmal pro Tag)
  if (state.incoming && !state.incomingDone && me && (Date.now() - tickStart) / 1000 > state.incoming.afterSec) {
    state.incomingDone = true;
    const { afterSec, ...data } = state.incoming;
    createAlarm(data);
    return;
  }
  for (const a of state.alarms) {
    if (a.status === 'new' && a.staff) {
      const waited = since(a.offeredAt);
      if (a.staff === me) {
        if (waited > OFFER_S) updateAlarm(a.id, 'timeout');
      } else if (waited > COLLEAGUE_ACCEPT_S) {
        updateAlarm(a.id, 'accept');
      }
    } else if (a.status === 'new' && !a.staff) {
      // Alle waren beschäftigt – nochmal versuchen
      const next = nearestFree(a.pos, []);
      if (next) updateAlarm(a.id, 'pass');
    } else if (a.status === 'accepted' && a.staff !== me && staffPosition(a.staff).f >= 1) {
      updateAlarm(a.id, 'onsite');
    } else if (a.status === 'onsite' && a.staff !== me && a.type === 'sos' && a.source === 'chip' && since(a.onsiteAt) > COLLEAGUE_DONE_S) {
      updateAlarm(a.id, 'done', { outcome: 'treated' });
    }
  }
}

// --- Chip nachschlagen (Suchauftrag) ---------------------------------------------------

/**
 * Chip per Chip-Nummer oder Mietbeleg finden – nur bei genauer Eingabe, damit niemand durch alle Chips blättert.
 * Gibt nur Stammdaten zurück, KEINE Position.
 */
export async function findChip(query) {
  await ready();
  const q = query.trim().toUpperCase().replace(/^CHIP-?/, '');
  if (!q) return null;
  const c = chipList.find((x) => x.rental.toUpperCase() === q || x.id.toUpperCase() === `CHIP-${q.padStart(4, '0')}`);
  return c ? { id: c.id, rental: c.rental, kind: c.kind, point: c.point, since: c.since } : null;
}

/** „Der Server“ ortet einen Chip – nur für einen Suchauftrag. Fake: Start-Position des Simulators. */
function locate(chip) {
  let found = null;
  const sim = simulateChip({ seed: hash(chip) }, (p) => {
    found ??= p;
  });
  sim.stop();
  return { pos: [found.lat, found.lng], battery: found.battery };
}

// --- Skikurs ----------------------------------------------------------------------------

const recalls = new Map(); // chip → Zeitpunkt „angepiepst“

/** Vibration am Chip. Fake: Ein Kind, das hinterherhängt, kommt danach zurück. */
export function signal(chips) {
  chips.forEach((c) => recalls.set(c, Date.now()));
  emit('ops:signal', chips);
}

/**
 * Skikurs live: Lehrer fährt, Kinder fahren in einer Schlange hinterher (gleiche Spur, etwas versetzt).
 * Ein Kind (drifter) fällt nach einer Weile zurück – bis es angepiepst wird.
 * cb({ teacher, kids: [{ chip, lat, lng, … }], others: { gruppenId: { lat, lng, … } } })
 */
export function watchCourse(school, groupId, cb) {
  const group = school.groups[groupId];
  const history = []; // Positionen des Lehrers, eine pro Sekunde
  let teacher = null;
  const others = {};
  const started = Date.now();
  const lag = new Map(group.kids.map((k, i) => [k.chip, 0.25 + i * 0.12])); // Abstand in Sekunden-Schritten

  const sims = [simulateChip({ seed: hash(group.teacherChip), start: nearestNode(group.start), mode: group.mode }, (p) => {
    teacher = { chip: group.teacherChip, ...p };
    history.push(teacher);
    if (history.length > 40) history.shift();
  })];
  for (const [id, g] of Object.entries(school.groups)) {
    if (id === groupId) continue;
    sims.push(simulateChip({ seed: hash(g.teacherChip), start: nearestNode(g.start), mode: g.mode }, (p) => {
      others[id] = { chip: g.teacherChip, ...p };
    }));
  }

  function kidAt(kid, i) {
    // Hängt das Kind hinterher? Nach 35 s fällt der „drifter“ zurück, nach dem Anpiepsen holt er auf.
    let l = lag.get(kid.chip) ?? 0.25 + i * 0.12; // später dazugekommene Kinder (Lehrer trägt sie selbst ein)
    const target = kid.drifter && (Date.now() - started) / 1000 > 35 && !(recalls.get(kid.chip) > started + 35000)
      ? 8.5
      : 0.25 + i * 0.12;
    l += (target - l) * (target > l ? 0.06 : 0.12);
    lag.set(kid.chip, l);
    // Position auf der Spur des Lehrers, l Schritte zurück
    const idx = Math.max(0, history.length - 1 - l);
    const a = history[Math.floor(idx)];
    const b = history[Math.min(history.length - 1, Math.floor(idx) + 1)];
    const f = idx - Math.floor(idx);
    const t = Date.now() / 1000;
    // Jedes Kind hat seinen Platz in der Gruppe (bis ~35 m daneben) und wackelt etwas hin und her
    const angle = i * 2.4;
    const wob = [
      Math.sin(angle) * 0.00022 + Math.sin(t * 0.7 + i * 1.9) * 0.00006,
      Math.cos(angle) * 0.0003 + Math.cos(t * 0.6 + i * 2.3) * 0.00008,
    ];
    return {
      chip: kid.chip,
      lat: a.lat + (b.lat - a.lat) * f + wob[0],
      lng: a.lng + (b.lng - a.lng) * f + wob[1],
      alt: Math.round(a.alt + (b.alt - a.alt) * f),
      speed: a.speed,
      kind: a.kind,
      ref: a.ref,
      time: teacher.time,
      battery: 60 + (Math.abs(hash(kid.chip)) % 38),
    };
  }

  const timer = setInterval(() => {
    if (!teacher) return;
    cb({ teacher, kids: group.kids.map(kidAt), others: { ...others } });
  }, 1000);
  return () => {
    clearInterval(timer);
    sims.forEach((s) => s.stop());
  };
}

function hash(text) {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

// --- Skikurs: Anwesenheit, Übergabe, Fortschritt, Nachrichten (Lehrer ↔ Schüler) ----------------
// Liegt im localStorage – so sieht der Lehrer-Tab, was die Schülerin im anderen Tab meldet.
//   checkin:  { gruppe: { chip: 'here' | 'absent' } }     am Sammelplatz abgehakt
//   handover: { gruppe: { chip: Zeitpunkt } }             Kind an Eltern übergeben (Aufsichtspflicht)
//   progress: { chip: Stufe (Index in group.levels) }     vom Lehrer gesetzt
//   status:   { chip: { state: 'late'|'behind'|'absent', at } }  vom Schüler gemeldet
//   msgs:     [{ at, group, from: 'teacher'|'student', chip?, name, text }]

const courseKey = () => `course-v1-${isoDay()}`;
const emptyCourse = () => ({ checkin: {}, handover: {}, progress: {}, status: {}, msgs: [], seeded: {} });

addEventListener('storage', (e) => {
  if (e.key === `skitag.${courseKey()}`) emit('course:changed');
});

function courseState(group) {
  const c = { ...emptyCourse(), ...load(courseKey(), {}) };
  // Begrüßung des Lehrers aus school.json einmal pro Tag übernehmen
  if (group && !c.seeded[group.id] && group.messages?.length) {
    const t = now().getTime();
    group.messages.forEach((m) => c.msgs.push({ at: t - m.ago * 60000, group: group.id, from: 'teacher', name: group.teacher, text: m.text }));
    c.seeded[group.id] = true;
    save(courseKey(), c);
  }
  return c;
}

/** group = { id, teacher, messages } (aus school.json) */
export function watchCourseInfo(group, cb) {
  const send = () => {
    const c = courseState(group);
    cb({
      checkin: c.checkin[group.id] || {},
      handover: c.handover[group.id] || {},
      progress: c.progress,
      status: c.status,
      msgs: c.msgs.filter((m) => m.group === group.id).sort((a, b) => a.at - b.at),
    });
  };
  send();
  return on('course:changed', send);
}

export function courseAction(groupId, action, data) {
  const c = courseState();
  const t = now().getTime();
  if (action === 'checkin') {
    const g = (c.checkin[groupId] ??= {});
    if (data.value) g[data.chip] = data.value;
    else delete g[data.chip];
  } else if (action === 'handover') {
    const g = (c.handover[groupId] ??= {});
    if (data.value) g[data.chip] = t;
    else delete g[data.chip];
  } else if (action === 'progress') {
    c.progress[data.chip] = data.level;
  } else if (action === 'status') {
    if (data.state) c.status[data.chip] = { state: data.state, at: t };
    else delete c.status[data.chip];
    if (data.text) c.msgs.push({ at: t, group: groupId, from: 'student', chip: data.chip, name: data.name, text: data.text });
  } else if (action === 'msg') {
    c.msgs.push({ at: t, group: groupId, from: data.from, chip: data.chip || null, name: data.name, text: data.text });
  }
  save(courseKey(), c);
  emit('course:changed');
}
