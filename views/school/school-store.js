// Kurstag des Skilehrers – alles, was der Lehrer heute einrichtet, liegt hier (im Test im localStorage).
// Später kommt das vom Server; die Ansicht merkt davon nichts.
//
//   kids     [{ chip: 'K-417', name: 'Emma', phone: '+43 …' | '', color }]   – Chips ohne Login-Code
//   part     { chip: 'B' }       Gruppe geteilt: wer in Teil B ist (alle anderen = Teil A)
//   events   [{ at, type, text }] was heute passiert ist (für „Ihr Kurstag“)
//   counts   [{ at, here, total, missing: [Namen] }]  Durchzählen
//   punch    { in, out }         Stempeln (nur registrierte Skischule)
//   meet     { name, pos }       Treffpunkt
//   track    [[lat, lng], …]     eigene Strecke (nur für die Übersicht am Abend)
//   km       gefahrene Kilometer
//   end      '15:30'             Kursende
//   handover { chip: Zeit }      abgeholt (Kinderkurs, am Tagesende)
//   endedAt  Kurstag beendet

import { load, save, remove } from '../../js/core/storage.js';
import { emit } from '../../js/core/events.js';
import { isoDay } from '../../js/utils/time.js';

export const KID_COLORS = ['#e8457a', '#1f9d6b', '#7a4dff', '#f08a24', '#0f8fd6', '#c2410c', '#0e7490', '#a21caf', '#65a30d', '#b45309', '#db2777', '#4f46e5'];

const key = (session) => `skDay.${session.code}.${session.chip}`;

function blank() {
  return {
    day: isoDay(), kids: [], part: {}, events: [], counts: [], punch: null, meet: null,
    track: [], km: 0, end: null, handover: {}, endedAt: null,
  };
}

/** Heutiger Kurstag (gestern Eingerichtetes zählt nicht mehr) */
export function loadDay(session) {
  const d = load(key(session));
  return d && d.day === isoDay() ? { ...blank(), ...d } : blank();
}

export function createStore(session) {
  let day = loadDay(session);
  const write = () => {
    save(key(session), day);
    emit('sk:changed', day);
  };
  return {
    get: () => day,
    set(patch) {
      day = { ...day, ...patch };
      write();
    },
    log(type, text) {
      day.events = [...day.events, { at: Date.now(), type, text }];
      write();
    },
    /** Strecke leise mitschreiben – nur alle paar Sekunden in den Speicher */
    track(pos, addKm) {
      day.track.push(pos);
      day.km += addKm;
      if (day.track.length % 6 === 0) save(key(session), day);
    },
    reset() {
      remove(key(session));
      day = blank();
      emit('sk:changed', day);
    },
  };
}

/** Chip-Nummer säubern: „k417“, „K 417“, „417“ → „K-417“ */
export function normalizeChip(raw) {
  const digits = String(raw).replace(/\D/g, '').slice(0, 4);
  return digits.length >= 3 ? `K-${digits}` : null;
}

export const nextColor = (kids) => KID_COLORS.find((c) => !kids.some((k) => k.color === c)) || KID_COLORS[kids.length % KID_COLORS.length];
