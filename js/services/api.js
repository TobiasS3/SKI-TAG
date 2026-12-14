// Die EINZIGE Stelle, die weiß, woher die Daten kommen: Fake-Dateien oder echter Server.
// Wenn der Chip-Server fertig ist, wird nur diese Datei angepasst.

import { config } from '../config.js';
import { load, save, remove } from '../core/storage.js';

async function getJSON(path) {
  const res = await fetch(path);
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

export const api = {
  /**
   * Code + Name prüfen → { role, name, chip, group }, 'name' (Code gibt's, Name passt nicht) oder null
   */
  async login(code, name) {
    if (config.fakeData) {
      const codes = await getJSON('data/fake/codes.json');
      const user = codes.find((c) => c.code === code);
      // Test-Codes nehmen jeden Namen – so heißt man beim Testen, wie man will (z. B. „Noah B“).
      // Der echte Server prüft den Namen gegen den Mietbeleg.
      return user ? { ...user, name: cleanName(name) } : null;
    }
    const res = await fetch(`${config.serverUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name }),
    });
    if (res.status === 403) return 'name';
    return res.ok ? res.json() : null;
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
      headers: { 'Content-Type': 'application/json' },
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
      let lead = null; // Skikurs: Lehrer, dem der Teilnehmer hinterherfährt
      Promise.all([fakeChip(), getJSON('data/fake/groups.json'), getJSON('data/fake/school.json'), import('./slopes.js')])
        .then(([{ simulateChip, simulateFollower }, groups, schools, { nearestNode }]) => {
          if (stopped) return;
          const emit = (p) => {
            fakeLast.set(chipId, p);
            cb(p);
          };
          // In groups.json z. B. "fake": { "follows": "CHIP-0042" } → fährt dieser Person hinterher
          let follows = Object.values(groups).flatMap((g) => g.members).find((m) => m.chip === chipId)?.fake?.follows;
          // Skikurs-Teilnehmer fährt mit seiner Gruppe: gleicher Lehrer-Simulator wie in fake-ops.watchCourse
          const course = Object.values(schools).flatMap((sc) => Object.values(sc.groups)).find((g) => g.kids?.some((k) => k.chip === chipId));
          if (!follows && course) {
            lead = simulateChip({ seed: hash(course.teacherChip), start: nearestNode(course.start), mode: course.mode }, (p) => fakeLast.set(course.teacherChip, p));
            follows = course.teacherChip;
          }
          sim = follows
            ? simulateFollower({ seed: hash(chipId), lead: () => fakeLast.get(follows) }, emit)
            : simulateChip({ seed: hash(chipId), ...options }, emit);
          fakeSims.set(chipId, sim);
        });
      return () => {
        stopped = true;
        sim?.stop();
        lead?.stop();
        if (fakeSims.get(chipId) === sim) fakeSims.delete(chipId);
      };
    }
    // Später: Server-Sent Events oder WebSocket vom Server
    const source = new EventSource(`${config.serverUrl}/chips/${chipId}/stream`);
    source.onmessage = (msg) => cb(JSON.parse(msg.data));
    return () => source.close();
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`${config.serverUrl}/sos/${id}`, { method: 'DELETE' });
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
  async setLiftStatus(name, entry, who = null) {
    if (config.fakeData) {
      const changed = load('lift-override', {});
      // null = läuft wieder normal nach Uhrzeit
      changed[name] = entry ? { ...entry, by: 'staff' } : { status: null, reason: null, by: 'staff' };
      save('lift-override', changed);
      // Steht im Ticker „Was passiert“ der Kollegen
      await (await fakeOps()).postFeed({ kind: 'lift', lift: name, status: entry?.status || 'open', reason: entry?.reason || null, by: who });
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/lifts/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
      body: meeting ? JSON.stringify(meeting) : undefined,
    });
    return { ok: res.ok };
  },

  /**
   * Pistenstatus: { updatedAt, groomedAt, pistes: { "Name": { status?, reason?, groomed?, note? } } }
   * Pisten ohne Eintrag: offen und präpariert. status "closed" = zu (reason: race | snow | season | wind)
   * note: moguls (Buckelpiste) | route (Skiroute, nicht präpariert) | icy (eisig)
   */
  async getPisteStatus() {
    if (!config.fakeData) return getJSON(`${config.serverUrl}/pistes`);
    // Von der Bergbahn gesperrte / geöffnete Pisten (im Browser gespeichert) gehen vor
    const status = await getJSON('data/fake/piste-status.json');
    const pistes = { ...status.pistes };
    for (const [name, entry] of Object.entries(load('piste-override', {}))) pistes[name] = { ...pistes[name], ...entry };
    return { ...status, pistes };
  },

  /**
   * Bergbahn sperrt eine Piste: { status: 'closed', reason } oder null = wieder offen.
   * Gäste sehen das sofort, ihre Routen meiden gesperrte Pisten.
   */
  async setPisteStatus(name, entry, who = null) {
    if (config.fakeData) {
      const changed = load('piste-override', {});
      changed[name] = entry ? { ...entry, by: 'staff' } : { status: null, reason: null, by: 'staff' };
      save('piste-override', changed);
      await (await fakeOps()).postFeed({ kind: 'piste', piste: name, status: entry?.status || 'open', reason: entry?.reason || null, by: who });
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/pistes/${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    return { ok: res.ok };
  },

  /** Bilder/Logos zu Hütten und Bahnen (siehe tools/fetch-place-media.py) */
  getMedia: () => getJSON('data/skimap/media.json').catch(() => ({})),

  /** Vibrationssignal an die Chips der Gruppe (kein Notruf!) */
  async signalGroup(groupId, chipId) {
    if (config.fakeData) return { ok: true };
    const res = await fetch(`${config.serverUrl}/groups/${groupId}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chip: chipId }),
    });
    return { ok: res.ok };
  },

  // --- Bergbahn & Skischule ------------------------------------------------------------

  // DATENSCHUTZ: Die Bergbahn sieht KEINE Gäste-Chips am Berg. Positionen gibt es nur für Chips mit offenem
  // Einsatz (SOS oder Suchauftrag). Darum gibt es hier absichtlich keine Liste aller Chips mit Position.

  /**
   * Chip per Chip-Nummer oder Mietbeleg nachschlagen (z. B. Eltern an der Kassa) – nur bei genauer Eingabe.
   * → { id, rental, kind: 'adult' | 'kid', point, since } oder null. Ohne Position!
   */
  async findChip(query) {
    if (config.fakeData) return (await fakeOps()).findChip(query);
    const res = await fetch(`${config.serverUrl}/chips/lookup?q=${encodeURIComponent(query.trim())}`);
    return res.ok ? res.json() : null;
  },

  /**
   * Einsätze (SOS + Suchaufträge) live. cb({ alarms, staffState, staffSince, shift, staffPos })
   * staffSince: { id: Zeitpunkt } – seit wann jemand im Dienst bzw. in Pause ist
   * shift: eigenes Schicht-Protokoll [{ at, value: 'start' | 'break' | 'free' }] (nur die eigenen Einträge)
   * alarm: { id, type: 'sos' | 'search', source, chip, pos, at, status: 'new' | 'accepted' | 'onsite' | 'done',
   *          place (Ort als Text), person: { kind, rental, point, since },
   *          staff, offered, offeredAt, acceptedAt, onsiteAt, doneAt, eta (s), outcome, log: [{ at, key, vars }] }
   * Abgeschlossene Einsätze haben KEINE Position mehr (pos = null), nur noch den Ort als Text.
   */
  watchAlarms(cb, options = {}) {
    const send = (data) => cb(privacy(data));
    if (config.fakeData) return stopLater(fakeOps().then(({ watchAlarms }) => watchAlarms(send, options)));
    const source = new EventSource(`${config.serverUrl}/alarms/stream`);
    source.onmessage = (msg) => send(JSON.parse(msg.data));
    return () => source.close();
  },

  /**
   * Einsatz weiterbringen: action = 'accept' | 'pass' | 'onsite' | 'done' | 'note'
   *   | 'help' (Chip vibriert „Hilfe kommt“ – passiert beim Annehmen auch automatisch)
   *   | 'beep' (Chip piepst, um die Person in der Nähe zu finden) | 'backup' (Verstärkung: nächster freier Kollege)
   * Alles landet im Verlauf des Einsatzes (Protokoll).
   */
  async alarmAction(id, action, extra = {}) {
    if (config.fakeData) {
      const { updateAlarm } = await fakeOps();
      await wait(250);
      return updateAlarm(id, action, extra);
    }
    const res = await fetch(`${config.serverUrl}/alarms/${id}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(extra),
    });
    return res.ok ? res.json() : null;
  },

  /**
   * Suchauftrag (orange, kein Notruf) – nur dieser eine Chip wird geortet, bis er gefunden ist.
   * Skischule: data: { chip, name, pos, by, phone, group } – sie kennt die Position ihrer Kinder.
   * Bergbahn: data: { chip, name, by } ohne pos – der Server ortet den Chip.
   */
  async requestSearch(data) {
    if (config.fakeData) {
      const { createAlarm } = await fakeOps();
      return (await createAlarm({ type: 'search', source: 'school', ...data })).alarm;
    }
    const res = await fetch(`${config.serverUrl}/alarms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'search', ...data }),
    });
    return res.ok ? res.json() : null;
  },

  /** Schichtbeginn / Station wechseln: { role, station, pos } – pos = Ausgangspunkt für die Alarm-Verteilung */
  async startShift(id, info) {
    if (config.fakeData) return (await fakeOps()).startShift(id, info);
    return fetch(`${config.serverUrl}/staff/${id}/shift`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info) });
  },

  /**
   * Schlusskontrolle am Abend: action = 'start' | 'claim' | 'clear', data = { sector, staff }.
   * Der Server zählt die Miet-Chips je Abschnitt – die App bekommt nur die Zahl, nie Positionen.
   */
  async sweepAction(action, data = {}) {
    if (config.fakeData) return (await fakeOps()).sweepAction(action, data);
    const res = await fetch(`${config.serverUrl}/sweep/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    return res.ok ? res.json() : null;
  },

  /** Meldung an alle Mitarbeiter (Ticker): { tag, text, place, by } */
  async postMessage(entry) {
    if (config.fakeData) return (await fakeOps()).postFeed({ kind: 'msg', ...entry });
    return fetch(`${config.serverUrl}/feed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) });
  },

  /** Mitarbeiter im Dienst oder in Pause ('free' | 'break') – in Pause bekommt man keine Alarme */
  async setStaffState(id, value) {
    if (config.fakeData) return (await fakeOps()).setStaffState(id, value);
    return fetch(`${config.serverUrl}/staff/${id}/state`, { method: 'PUT', body: value });
  },

  /** Vibrationssignal an einzelne Chips (Skischule: „Anpiepsen“, Bergbahn: Chip finden) */
  async signalChips(chips) {
    if (config.fakeData) {
      (await fakeOps()).signal(chips);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/chips/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chips }),
    });
    return { ok: res.ok };
  },

  /**
   * Zu welcher Skischule gehört der Chip eines Skilehrers? Skischulen tragen ihre Chips in die Datenbank ein.
   * → { school, group } oder null (dann ist der Lehrer privat unterwegs). Gefragt wird der Lehrer nie.
   */
  async identifyTeacherChip(chip) {
    if (config.fakeData) {
      const schools = await getJSON('data/fake/school.json');
      for (const [school, s] of Object.entries(schools)) {
        const hit = Object.entries(s.groups || {}).find(([, g]) => g.teacherChip === chip);
        if (hit) return { school, group: hit[0] };
      }
      return null;
    }
    const res = await fetch(`${config.serverUrl}/teacher-chips/${encodeURIComponent(chip)}`);
    return res.ok ? res.json() : null;
  },

  /** Skischule mit Gruppen, Kindern, Tagesplan */
  async getSchool(id) {
    if (config.fakeData) return (await getJSON('data/fake/school.json'))[id] || null;
    return getJSON(`${config.serverUrl}/schools/${id}`);
  },

  /** Skikurs live: cb({ teacher, kids: [...], others: { gruppe: pos } }) */
  watchCourse(school, groupId, cb) {
    if (config.fakeData) return stopLater(fakeOps().then(({ watchCourse }) => watchCourse(school, groupId, cb)));
    const source = new EventSource(`${config.serverUrl}/schools/groups/${groupId}/stream`);
    source.onmessage = (msg) => cb(JSON.parse(msg.data));
    return () => source.close();
  },

  /**
   * Skikurs-Tag live (Lehrer und Schüler sehen dasselbe): cb({ checkin, handover, progress, status, msgs })
   * group = Gruppe aus getSchool() mit id
   */
  watchCourseInfo(group, cb) {
    if (config.fakeData) return stopLater(fakeOps().then((m) => m.watchCourseInfo(group, cb)));
    const source = new EventSource(`${config.serverUrl}/schools/groups/${group.id}/day`);
    source.onmessage = (msg) => cb(JSON.parse(msg.data));
    return () => source.close();
  },

  /**
   * Etwas am Kurstag ändern: action = 'checkin' | 'handover' | 'progress' | 'status' | 'msg'
   * (Anwesenheit, Übergabe an Eltern, Lernstufe, Schüler meldet „komme später“, Nachricht)
   */
  async courseAction(groupId, action, data) {
    if (config.fakeData) return (await fakeOps()).courseAction(groupId, action, data);
    return fetch(`${config.serverUrl}/schools/groups/${groupId}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  },

  /**
   * Skischule: Kinder an einen Kollegen übergeben – der Kollege bestätigt in seiner App.
   * → { ok: true } sobald er übernommen hat
   */
  async handOverKids(fromGroup, toGroup, chips) {
    if (config.fakeData) {
      await wait(1600); // Kollege tippt auf „Übernehmen“
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/schools/groups/${fromGroup}/handover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: toGroup, chips }),
    });
    return { ok: res.ok };
  },

  /** Nachricht an alle Eltern der Gruppe (SMS/Push) */
  async messageParents(groupId, text) {
    if (config.fakeData) {
      await wait(700);
      return { ok: true };
    }
    const res = await fetch(`${config.serverUrl}/schools/groups/${groupId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    return { ok: res.ok };
  },
};

/**
 * Datenschutz-Sperre für alles, was aus der Einsatz-Leitung kommt – egal ob Fake oder echter Server:
 * - abgeschlossene Einsätze: Position weg, nur der Ort als Text bleibt fürs Protokoll
 * - Mitarbeiter in Pause: kein Standort
 */
function privacy({ alarms, staffState, staffSince = {}, shift = [], staffPos, shiftInfo = {}, teamLog = [], feed = [], sweep = null }) {
  return {
    // Schlusskontrolle: nur Zahlen je Abschnitt – Positionen einzelner Chips gibt es hier nie
    sweep: sweep && { ...sweep, sectors: sweep.sectors.map(({ id, name, pos, chips, status, by, at }) => ({ id, name, pos, chips, status, by, at })) },
    shift,
    shiftInfo,
    teamLog,
    feed,
    alarms: alarms.map((a) => (a.status === 'done' && a.pos ? { ...a, pos: null } : a)),
    staffState,
    staffSince,
    staffPos: Object.fromEntries(Object.entries(staffPos || {}).filter(([id]) => staffState[id] !== 'break')),
  };
}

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
