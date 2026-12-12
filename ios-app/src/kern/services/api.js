// AUS DER BROWSER-APP KOPIERT (js/services/api.js) mit tools/kern-holen.mjs. Nicht hier ändern.
// Die EINZIGE Stelle, die weiß, woher die Daten kommen: Fake-Dateien oder echter Server.
// Wenn der Chip-Server fertig ist, wird nur diese Datei angepasst.

import { config } from '../config.js';
import { load, save, remove } from '../core/storage.js';
import { on } from '../core/events.js';

/** Echter Server: Token vom Login mitschicken (Authorization: Bearer …). Lokale Dateien bekommen keins. */
function authHeaders(path) {
  const token = load('session')?.token;
  return token && path.startsWith(config.serverUrl) ? { Authorization: `Bearer ${token}` } : {};
}

async function getJSON(path) {
  const res = await fetch(path, { headers: authHeaders(path) });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

/** Name säubern: „  noah   b “ → „Noah B“ */
const cleanName = (s) => s.trim().replace(/\s+/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase());

// Fake-Chips brauchen das Pistennetz – erst laden, wenn wirklich gebraucht.
const fakeChip = () => import('./fake-chip.js');
const fakeSims = new Map(); // chipId → laufender Fake-Chip
const fakeLast = new Map(); // chipId → letzte Position (für Fake-Kinder, die jemandem hinterherfahren)
const fakeOps = () => import('./fake-ops.js'); // Fake-Server für Bergbahn und Skischule
const fakeSchool = () => import('./fake-school.js'); // Fake-Server für Gruppen, Schüler, Chip-Bestand, Ausleihe
const fakeRoutes = () => import('./fake-routes.js'); // Fake-Server für „Route nachfahren“

/** An den Server schicken (JSON rein, JSON raus). Fehler kommen als { ok: false, error: 'Text' } zurück. */
async function send(method, path, body) {
  const url = `${config.serverUrl}${path}`;
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...authHeaders(url) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, ...data } : { ok: false, error: data.error || `Fehler ${res.status}` };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/** Der Server sagt „teacher“, die App-Ansicht dafür heißt „school“ (Skilehrer). */
const VIEW_OF_ROLE = { teacher: 'school' };

/** Server liefert Schüler als „students“, die Ansichten arbeiten mit „kids“ – beides gleich aufbereiten. */
function withKids(school) {
  if (!school) return school;
  for (const g of Object.values(school.groups || {})) {
    g.kids = g.kids || g.students || [];
    g.pickup ||= { time: config.resort.liftsClose, place: '' }; // Gruppe ohne Abholung: Liftschluss
    g.plan ||= [];
  }
  return school;
}

/**
 * Live-Strom vom Server (Server-Sent Events). EventSource kann keinen Header schicken – darum erst ein
 * kurzlebiges Ticket holen (POST /stream-ticket) und das in die Adresse schreiben, nie das Token selbst.
 */
function stream(path, cb) {
  let source = null;
  let stopped = false;
  (async () => {
    const res = await send('POST', '/stream-ticket', {});
    if (stopped || !res.ok) return;
    source = new EventSource(`${config.serverUrl}${path}?ticket=${encodeURIComponent(res.ticket)}`);
    source.onmessage = (msg) => cb(JSON.parse(msg.data));
  })();
  return () => {
    stopped = true;
    source?.close();
  };
}

/** Nur Positionen mit Koordinaten (ein Chip ohne Empfang hat noch keine) */
const located = (list) => (list || []).filter((p) => p && p.lat != null);

const hhmm = (ms) => (ms ? new Date(ms).toTimeString().slice(0, 5) : '');

/** Leihe vom Server ({ outAt, dueAt, chips: [{ chip, back, student }] }) → Format der App */
function loanOf(l, myChip) {
  return {
    ...l,
    since: hhmm(l.outAt),
    returnBy: hhmm(l.dueAt),
    chips: l.chips.map((c) => ({
      chip: c.chip,
      role: c.chip === myChip ? 'teacher' : undefined,
      student: c.student?.id,
      name: c.student?.name,
      returned: c.back ? hhmm(c.back) : null,
    })),
  };
}

/** Login beim echten Server → Benutzer, 'name' (Name passt nicht zum Code) oder null */
async function serverLogin(code, name) {
  try {
    const res = await fetch(`${config.serverUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name }),
    });
    if (res.status === 403) return 'name';
    if (!res.ok) return null;
    const user = await res.json();
    // Schüler und Eltern haben keinen App-Zugang (Entscheidung 6.12.2026) – solche Codes gelten hier als unbekannt
    if (user.role === 'parent') return null;
    return { ...user, role: VIEW_OF_ROLE[user.role] || user.role };
  } catch {
    return null; // Server nicht erreichbar
  }
}

export const api = {
  /**
   * Code + Name prüfen → { role, name, chip, group }, 'name' (Code gibt's, Name passt nicht) oder null
   */
  async login(code, name) {
    if (config.hybrid) config.fakeData = true; // jede Anmeldung fängt bei den Test-Codes an
    if (config.fakeData) {
      const codes = await getJSON('data/fake/codes.json');
      const user = codes.find((c) => c.code === code);
      // Test-Codes nehmen jeden Namen – so heißt man beim Testen, wie man will (z. B. „Noah B“).
      // Der echte Server prüft den Namen gegen den Mietbeleg.
      if (user) return { ...user, name: cleanName(name) };
      if (!config.hybrid) return null;
      // Testgelände: kein Test-Code → beim echten Server fragen; passt er, bleibt die Sitzung dort
      const echt = await serverLogin(code, name);
      if (echt && echt !== 'name') config.fakeData = false;
      return echt && echt !== 'name' ? { ...echt, echt: true } : echt;
    }
    return serverLogin(code, name);
  },

  /** Pisten, Lifte, Hütten + Netz (aus OpenStreetMap, siehe tools/build-skimap.py) */
  getSkimap: () => getJSON('data/skimap/kitzski.json'),

  /** Parkplätze an den Talstationen (aus OpenStreetMap, gebaut mit tools/build-parking.py) */
  getParking: () => getJSON('data/skimap/parking.json'),

  /**
   * Wetter: live von Open-Meteo, Lawinen live vom Lawinenwarndienst Tirol.
   * Ohne Internet → Fake-Wetter mit Hinweis „Beispieldaten“.
   */
  async getWeather() {
    if (config.liveWeather) {
      try {
        const { loadLiveWeather, loadAvalanche } = await import('./weather.js');
        const [weather, avalanche] = await Promise.all([
          loadLiveWeather(),
          loadAvalanche().catch(() => null),
        ]);
        return { ...weather, avalanche };
      } catch {
        /* weiter mit Fake-Daten */
      }
    }
    const fake = await getJSON('data/fake/weather.json');
    return { ...fake, fallback: true };
  },

  async getGroup(id) {
    if (config.fakeData) {
      const group = (await getJSON('data/fake/groups.json'))[id];
      if (!group) return null;
      // Unterwegs dazugekommene Freunde (im Browser gespeichert)
      return { ...group, members: [...group.members, ...load(`gextra-${id}`, [])] };
    }
    return getJSON(`${config.serverUrl}/groups/${id}`);
  },

  /** Eigener Freundes-Code (4 Ziffern) – den gibt man weiter, wenn man sich am Berg trifft */
  async getFriendCode(chipId) {
    if (config.fakeData) {
      const codes = await getJSON('data/fake/friends.json');
      return Object.keys(codes).find((c) => codes[c].chip === chipId) || String(1000 + (Math.abs(hash(chipId)) % 9000));
    }
    return (await getJSON(`${config.serverUrl}/chips/${chipId}/friend-code`)).code;
  },

  /**
   * Freund per Code zur Gruppe holen. → { ok, member } oder { ok: false, error: 'unknown' | 'already' }
   * Echt: Der andere muss die Anfrage am eigenen Handy/Chip bestätigen.
   */
  async addFriend(groupId, code, members) {
    if (config.fakeData) {
      await wait(900);
      const found = (await getJSON('data/fake/friends.json'))[code];
      if (!found) return { ok: false, error: 'unknown' };
      if (members.some((m) => m.chip === found.chip)) return { ok: false, error: 'already' };
      const extra = load(`gextra-${groupId}`, []);
      save(`gextra-${groupId}`, [...extra, found]);
      return { ok: true, member: found };
    }
    const res = await fetch(`${config.serverUrl}/groups/${groupId}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ code }),
    });
    return res.ok ? { ok: true, member: await res.json() } : { ok: false, error: res.status === 409 ? 'already' : 'unknown' };
  },

  /**
   * Position eines Chips laufend verfolgen. cb({ lat, lng, speed, kind, time })
   * Gibt eine Funktion zum Beenden zurück.
   */
  watchChip(chipId, cb, options = {}) {
    if (config.fakeData) {
      let sim = null;
      let stopped = false;
      Promise.all([fakeChip(), getJSON('data/fake/groups.json')]).then(([{ simulateChip, simulateFollower }, groups]) => {
        if (stopped) return;
        const emit = (p) => {
          fakeLast.set(chipId, p);
          cb(p);
        };
        // In groups.json z. B. "fake": { "follows": "CHIP-0042" } → fährt dieser Person hinterher
        const follows = Object.values(groups).flatMap((g) => g.members).find((m) => m.chip === chipId)?.fake?.follows;
        sim = follows
          ? simulateFollower({ seed: hash(chipId), lead: () => fakeLast.get(follows) }, emit)
          : simulateChip({ seed: hash(chipId), ...options }, emit);
        fakeSims.set(chipId, sim);
      });
      return () => {
        stopped = true;
        sim?.stop();
        if (fakeSims.get(chipId) === sim) fakeSims.delete(chipId);
      };
    }
    // Später: Server-Sent Events oder WebSocket vom Server
    return stream(`/chips/${chipId}/stream`, cb);
  },

  /** Mitarbeiter der Bergbahn mit Position */
  getStaff: () =>
    config.fakeData ? getJSON('data/fake/staff.json') : getJSON(`${config.serverUrl}/staff`),

  /**
   * NOTRUF absetzen. Der Server schickt den Alarm an den nächsten Mitarbeiter.
   * Ergebnis: { id, sentAt, staff: { name, role, station, lat, lng }, distance (m), eta (s) }
   */
  async sendSOS(chipId, pos) {
    if (config.fakeData) {
      // Landet im Fake-Einsatz-Speicher → ein Bergbahn-Tab im selben Browser bekommt den Alarm
      const { createAlarm } = await fakeOps();
      const { alarm, staff } = await createAlarm({ type: 'sos', source: 'app', chip: chipId, pos });
      await wait(900); // Server braucht kurz
      const distance = staff ? (await import('../map/geo.js')).distance(pos, [staff.lat, staff.lng]) : 0;
      return {
        id: alarm.id,
        sentAt: Date.now(),
        staff,
        distance,
        // Pistenrettung mit Skidoo/Ski: ca. 20 km/h + 2 min Start
        eta: 120 + distance / 5.5,
      };
    }
    const res = await fetch(`${config.serverUrl}/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ chip: chipId, lat: pos[0], lng: pos[1] }),
    });
    if (!res.ok) throw new Error('SOS fehlgeschlagen');
    return res.json();
  },

  /** Notruf zurücknehmen („Mir geht's gut“). */
  async cancelSOS(id) {
    if (config.fakeData) {
      const { updateAlarm } = await fakeOps();
      await updateAlarm(id, 'done', { outcome: 'cancelled' });
      await wait(400);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/sos/${id}`, { method: 'DELETE', headers: authHeaders(config.serverUrl) });
    return { ok: res.ok };
  },

  /**
   * Navigation läuft zu diesem Ziel (Knoten im Pistennetz), null = beendet.
   * Echter Chip: nichts zu tun – der Gast fährt selbst. Fake-Chip: fährt jetzt dorthin.
   */
  guide(chipId, node, mode = 'fast', via = null) {
    if (config.fakeData) fakeSims.get(chipId)?.goTo(node, mode, via);
  },

  /**
   * Liftstatus: je Lift Öffnungszeiten und ob er läuft.
   * { updatedAt, default: { open, close }, lifts: { "Name": { open?, close?, status?, reason?, note? } } }
   * status: fehlt = nach Uhrzeit, "hold" = kurz gestoppt, "closed" = heute zu
   */
  async getLiftStatus() {
    if (!config.fakeData) return getJSON(`${config.serverUrl}/lifts`);
    // Von der Bergbahn umgeschaltete Lifte (im Browser gespeichert) gehen vor
    const status = await getJSON('data/fake/lift-status.json');
    const lifts = { ...status.lifts };
    for (const [name, entry] of Object.entries(load('lift-override', {}))) lifts[name] = { ...lifts[name], ...entry };
    return { ...status, lifts };
  },

  /**
   * Bergbahn schaltet einen Lift um: { status: 'hold' | 'closed', reason } oder null = läuft normal.
   */
  async setLiftStatus(name, entry) {
    if (config.fakeData) {
      const changed = load('lift-override', {});
      // null = läuft wieder normal nach Uhrzeit
      changed[name] = entry ? { ...entry, by: 'staff' } : { status: null, reason: null, by: 'staff' };
      save('lift-override', changed);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/lifts/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify(entry),
    });
    return { ok: res.ok };
  },

  /**
   * Treffpunkt der Gruppe: { name, pos, node, time ("12:30" oder null), by (Name) } oder null.
   * Fake: im Browser gespeichert. Später: Server verteilt ihn an alle in der Gruppe.
   */
  async getMeeting(groupId) {
    if (config.fakeData) return load(`meet-${groupId}`, null);
    return getJSON(`${config.serverUrl}/groups/${groupId}/meeting`);
  },

  async setMeeting(groupId, meeting) {
    if (config.fakeData) {
      if (meeting) save(`meet-${groupId}`, meeting);
      else remove(`meet-${groupId}`);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/groups/${groupId}/meeting`, {
      method: meeting ? 'PUT' : 'DELETE',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: meeting ? JSON.stringify(meeting) : undefined,
    });
    return { ok: res.ok };
  },

  /**
   * Pistenstatus: { updatedAt, groomedAt, pistes: { "Name": { status?, reason?, groomed?, note? } } }
   * Pisten ohne Eintrag: offen und präpariert. status "closed" = zu (reason: race | snow | season | wind)
   * note: moguls (Buckelpiste) | route (Skiroute, nicht präpariert) | icy (eisig)
   */
  getPisteStatus: () =>
    config.fakeData ? getJSON('data/fake/piste-status.json') : getJSON(`${config.serverUrl}/pistes`),

  /** Bilder/Logos zu Hütten und Bahnen (siehe tools/fetch-place-media.py) */
  getMedia: () => getJSON('data/skimap/media.json').catch(() => ({})),

  /** Vibrationssignal an die Chips der Gruppe (kein Notruf!) */
  async signalGroup(groupId, chipId) {
    if (config.fakeData) return { ok: true };
    const res = await fetch(`${config.serverUrl}/groups/${groupId}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ chip: chipId }),
    });
    return { ok: res.ok };
  },

  // --- Bergbahn & Skischule ------------------------------------------------------------

  /** Alle vermieteten Chips heute: [{ id, rental, kind: 'adult' | 'kid', point, since }] */
  getChips: () =>
    config.fakeData ? getJSON('data/fake/chips.json') : getJSON(`${config.serverUrl}/chips`),

  /** Alle Chips am Berg live. cb([{ chip, lat, lng, alt, speed, kind, ref, battery, time }]) */
  watchFleet(chips, cb) {
    if (config.fakeData) return stopLater(fakeOps().then(({ watchFleet }) => watchFleet(chips, cb)));
    return stream(`/chips/stream`, cb);
  },

  /**
   * Einsätze (SOS + Suchaufträge) live. cb({ alarms, staffState, staffPos })
   * alarm: { id, type: 'sos' | 'search', source, chip, pos, at, status: 'new' | 'accepted' | 'onsite' | 'done',
   *          staff, offered, offeredAt, acceptedAt, onsiteAt, doneAt, eta (s), outcome, log: [{ at, key, vars }] }
   */
  watchAlarms(cb, options = {}) {
    if (config.fakeData) return stopLater(fakeOps().then(({ watchAlarms }) => watchAlarms(cb, options)));
    const s = load('session');
    if (s?.role === 'staff') return stream(`/alarms/stream`, cb);
    // Skischule sieht nur die Einsätze ihrer Schüler – die stehen bei der Schule
    const path = `/schools/${s?.school}`;
    const poll = async () => {
      const d = await getJSON(`${config.serverUrl}${path}`).catch(() => null);
      if (d) cb({ alarms: d.alarms || [] });
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => clearInterval(timer);
  },

  /** Einsatz weiterbringen: action = 'accept' | 'pass' | 'onsite' | 'done' | 'note' */
  async alarmAction(id, action, extra = {}) {
    if (config.fakeData) {
      const { updateAlarm } = await fakeOps();
      await wait(250);
      return updateAlarm(id, action, extra);
    }
    const res = await fetch(`${config.serverUrl}/alarms/${id}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify(extra),
    });
    return res.ok ? res.json() : null;
  },

  /**
   * Skischule bittet die Bergbahn, ein Kind zu suchen. Kein Notruf – ein Suchauftrag (orange).
   * data: { chip, name, pos, by, phone, group }
   */
  async requestSearch(data) {
    if (config.fakeData) {
      const { createAlarm } = await fakeOps();
      return (await createAlarm({ type: 'search', source: 'school', ...data })).alarm;
    }
    const res = await fetch(`${config.serverUrl}/alarms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ type: 'search', ...data }),
    });
    return res.ok ? res.json() : null;
  },

  /** Mitarbeiter im Dienst oder in Pause ('free' | 'break') – in Pause bekommt man keine Alarme */
  async setStaffState(id, value) {
    if (config.fakeData) return (await fakeOps()).setStaffState(id, value);
    return fetch(`${config.serverUrl}/staff/${id}/state`, { method: 'PUT', headers: authHeaders(config.serverUrl), body: value });
  },

  /** Vibrationssignal an einzelne Chips (Skischule: „Anpiepsen“, Bergbahn: Chip finden) */
  async signalChips(chips) {
    if (config.fakeData) {
      (await fakeOps()).signal(chips);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/chips/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ chips }),
    });
    return { ok: res.ok };
  },

  /** Skischule mit Gruppen, Kindern, Tagesplan */
  async getSchool(id) {
    if (config.fakeData) return (await fakeSchool()).getSchool(id);
    return withKids({ id, ...(await getJSON(`${config.serverUrl}/schools/${id}`)) });
  },

  /**
   * Skischule hat sich geändert (Gruppenwechsel, neuer Schüler, Chip zurückgegeben …). cb(school)
   * Fake: sofort, auch aus anderen Tabs. Echt: alle 15 s neu laden.
   */
  watchSchool(id, cb) {
    if (config.fakeData) {
      return on('school:changed', async () => cb(await (await fakeSchool()).getSchool(id)));
    }
    const timer = setInterval(async () => cb(await api.getSchool(id).catch(() => null)), 15000);
    return () => clearInterval(timer);
  },

  /** Ganze Skischule live fürs Büro: cb({ gruppenId: { teacher, kids: [{ chip, student, lat, lng, … }] } }) */
  watchSchoolLive(school, cb) {
    if (config.fakeData) return stopLater(fakeOps().then(({ watchSchoolLive }) => watchSchoolLive(school, cb)));
    return stream(`/schools/${school.id}/stream`, (data) => {
      const groups = {};
      for (const [id, g] of Object.entries(data.groups || {})) {
        if (g?.teacher?.lat != null) groups[id] = { ...g, kids: located(g.kids || g.students) };
      }
      cb(groups);
    });
  },

  // --- Skischul-Büro ---------------------------------------------------------------------

  /** Chip-Bestand: [{ chip, status: 'assigned' | 'charging' | 'free' | 'lost', battery, station, student, name, group, teacher }] */
  async getSchoolChips(id) {
    if (config.fakeData) return (await fakeSchool()).getChips(id);
    const list = await getJSON(`${config.serverUrl}/schools/${id}/chips`);
    return list.map((c) => ({
      ...c, student: c.student?.id, name: c.student?.name, group: c.student?.group, teacher: c.teacher?.name,
    }));
  },

  /** Ladestationen: [{ id, name, place, slots, chips: [{ chip, battery, full }] }] */
  async getStations(id) {
    if (config.fakeData) return (await fakeSchool()).getStations(id);
    const [stations, stock] = await Promise.all([getJSON(`${config.serverUrl}/schools/${id}/stations`), api.getSchoolChips(id)]);
    return stations.map((st) => ({
      ...st,
      chips: stock.filter((c) => c.station === st.id).map((c) => ({ chip: c.chip, battery: c.battery, full: c.battery >= 95 })),
    }));
  },

  /** Neuer Schüler → { ok, student } */
  async addStudent(schoolId, data) {
    if (config.fakeData) return (await fakeSchool()).addStudent(schoolId, data);
    const res = await send('POST', `/schools/${schoolId}/students`, data);
    return res.ok ? { ok: true, student: res.student || res } : res;
  },

  /** Gruppenwechsel (nur normale Skischulen) → { ok } oder { ok: false, error } */
  async moveStudent(sid, group) {
    if (config.fakeData) return (await fakeSchool()).moveStudent(sid, group);
    return send('POST', `/students/${sid}/move`, { group });
  },

  /** Chip tauschen, chip = null nimmt ihn ab */
  async setStudentChip(sid, chip) {
    if (config.fakeData) return (await fakeSchool()).setStudentChip(sid, chip);
    return send('PUT', `/students/${sid}/chip`, { chip });
  },

  // --- Privatlehrer: Ausleihe ---------------------------------------------------------------

  /** Ausleihen des Lehrers: [{ id, since, place, returnBy, status, chips: [{ chip, role?, student?, name?, returned? }] }] */
  async getLoans(schoolId, teacher) {
    if (config.fakeData) return (await fakeSchool()).getLoans(schoolId);
    const s = load('session');
    const list = await getJSON(`${config.serverUrl}/loans?teacher=${encodeURIComponent(s?.teacher || teacher)}`);
    return list.map((l) => loanOf(l, s?.chip));
  },

  /** Schüler auf einen geliehenen Chip setzen: data { name, age, level, parent, chip } */
  async loanAddStudent(schoolId, loanId, data) {
    if (config.fakeData) return (await fakeSchool()).loanAddStudent(schoolId, loanId, data);
    return send('POST', `/loans/${loanId}/students`, data);
  },

  /** Chips zurückgeben → { ok, status: 'open' | 'partly' | 'returned', open: [chips] } */
  async returnChips(schoolId, loanId, chips) {
    if (config.fakeData) return (await fakeSchool()).returnChips(schoolId, loanId, chips);
    const res = await send('POST', `/loans/${loanId}/return`, { chips });
    if (!res.ok) return res;
    return { ok: true, status: res.status, open: res.chips.filter((c) => !c.back).map((c) => c.chip) };
  },

  /** Skikurs live: cb({ teacher, kids: [...], others: { gruppe: pos } }) */
  watchCourse(school, groupId, cb) {
    if (config.fakeData) return stopLater(fakeOps().then(({ watchCourse }) => watchCourse(school, groupId, cb)));
    return stream(`/schools/groups/${groupId}/stream`, (data) => {
      if (data.teacher?.lat == null) return; // Lehrer-Chip noch ohne Empfang
      cb({ ...data, kids: located(data.kids || data.students), others: data.others || {} });
    });
  },

  // --- Route nachfahren (Lehrer fährt vor, Kinder fahren nach, Rangliste nach Genauigkeit) --------------
  // Route: { id, group, name, status: 'recording' | 'ready', startAt, length, drop, seconds, line: [[lat, lng, alt]],
  //   sofar?, runs: [{ id, startAt, endAt, open, results: [{ name, color, state, place, deviation, corridor, … }] }] }

  /** Routen einer Gruppe, neueste zuerst (ohne Linie) */
  async listRoutes(groupId) {
    if (config.fakeData) return (await fakeRoutes()).listRoutes(groupId);
    return getJSON(`${config.serverUrl}/schools/groups/${groupId}/routes`);
  },

  /** Aufnahme starten (Chip des Lehrers) → { ok, ...Route } */
  async startRoute(schoolId, groupId, name) {
    if (config.fakeData) return (await fakeRoutes()).startRoute(schoolId, groupId, name);
    return send('POST', `/schools/groups/${groupId}/routes`, { name });
  },

  /** Eine Route mit Linie und Rangliste(n) → Route oder null */
  async getRoute(id) {
    if (config.fakeData) return (await fakeRoutes()).getRoute(id);
    return getJSON(`${config.serverUrl}/routes/${id}`).catch(() => null);
  },

  /** Aufnahme beenden → { ok, ...Route } oder { ok: false, error } (z. B. zu kurz) */
  async stopRoute(id) {
    if (config.fakeData) return (await fakeRoutes()).stopRoute(id);
    return send('POST', `/routes/${id}/stop`, {});
  },

  /** Nachfahren starten / beenden → { ok, ...Route } */
  async startRun(id) {
    if (config.fakeData) return (await fakeRoutes()).startRun(id);
    return send('POST', `/routes/${id}/runs`, {});
  },
  async stopRun(id, runId) {
    if (config.fakeData) return (await fakeRoutes()).stopRun(id, runId);
    return send('POST', `/routes/${id}/runs/${runId}/stop`, {});
  },

  async deleteRoute(id) {
    if (config.fakeData) return (await fakeRoutes()).deleteRoute(id);
    return send('DELETE', `/routes/${id}`);
  },

  /** Nachricht an alle Eltern der Gruppe (SMS/Push) */
  async messageParents(groupId, text, by = '') {
    if (config.fakeData) {
      await wait(700);
      return (await fakeSchool()).addMessage(groupId, text, by);
    }
    const res = await fetch(`${config.serverUrl}/schools/groups/${groupId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(config.serverUrl) },
      body: JSON.stringify({ text }),
    });
    return { ok: res.ok };
  },
};

/** Für Fake-Module, die erst geladen werden: Stopp-Funktion sofort zurückgeben, Stopp später ausführen. */
function stopLater(promise) {
  let stop = null;
  let stopped = false;
  promise.then((fn) => {
    if (stopped) fn();
    else stop = fn;
  });
  return () => {
    stopped = true;
    stop?.();
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function hash(text) {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}
