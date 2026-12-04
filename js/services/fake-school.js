// Fake-Server für Skischulen: Gruppen, Schüler, Chip-Bestand, Ladestationen, Ausleihe der Privatlehrer,
// Nachrichten an die Eltern. Wird NUR von api.js benutzt. Sobald der echte Server läuft, fällt diese Datei weg.
//
// Alles liegt im Browser (localStorage, ein Stand pro Tag) – so sieht ein zweiter Tab die Änderungen:
// Büro schiebt Emma in Gruppe Rot (Tab 1) → Annas Gruppe hat ein Kind weniger, Jakobs eins mehr (Tab 2).
//
// Zwei Arten von Skischulen:
//  type 'school'  – normale Skischule (z. B. Element3): hat eigene Chips und Ladestationen, behält sie.
//                   Schüler können zwischen den Gruppen wechseln.
//  type 'private' – Privatlehrer: leiht Chips am Automaten aus und muss sie am Abend zurückgeben.

import { load, save } from '../core/storage.js';
import { emit } from '../core/events.js';
import { isoDay, clock } from '../utils/time.js';

const key = () => `school-${isoDay()}`;
let state = null; // { schools: { id: school }, messages: { gruppe: [...] }, nextCode }

async function ready() {
  if (!state) state = load(key(), null);
  if (!state) {
    const schools = await fetch('data/fake/school.json').then((r) => r.json());
    state = { schools, messages: {}, codes: {} };
    persist(false);
  }
  return state;
}

function persist(notify = true) {
  save(key(), state);
  if (notify) emit('school:changed');
}

// Anderer Tab hat etwas geändert → neu laden
addEventListener('storage', (e) => {
  if (e.key !== `skitag.${key()}`) return;
  state = load(key(), state);
  emit('school:changed');
});

const copy = (x) => JSON.parse(JSON.stringify(x));

/** Für den Fake-Skikurs (fake-ops.js): aktuelle Kinder einer Gruppe, ohne zu warten. */
export const rosterNow = (schoolId, groupId) => state?.schools[schoolId]?.groups[groupId]?.kids || null;

export async function getSchool(id) {
  const s = (await ready()).schools[id];
  return s ? { ...copy(s), id } : null;
}

/** Wo ist dieser Schüler gerade eingeteilt? → { school, schoolId, groupId, group, kid } */
function findStudent(sid) {
  for (const [schoolId, school] of Object.entries(state.schools)) {
    for (const [groupId, group] of Object.entries(school.groups)) {
      const kid = (group.kids || []).find((k) => k.student === sid);
      if (kid) return { school, schoolId, groupId, group, kid };
    }
  }
  return null;
}

// --- Schüler -------------------------------------------------------------------------------

/**
 * Gruppenwechsel (nur normale Skischulen). Der Chip geht mit – er gehört ja der Skischule.
 * → { ok, from, to } oder { ok: false, error }
 */
export async function moveStudent(sid, toGroup) {
  await ready();
  const found = findStudent(sid);
  if (!found) return { ok: false, error: 'Schüler nicht gefunden' };
  if (found.school.type === 'private') return { ok: false, error: 'Privatlehrer haben nur eine Gruppe' };
  const target = found.school.groups[toGroup];
  if (!target) return { ok: false, error: 'Gruppe nicht gefunden' };
  if (found.groupId === toGroup) return { ok: true, from: toGroup, to: toGroup };
  found.group.kids = found.group.kids.filter((k) => k.student !== sid);
  target.kids = [...(target.kids || []), { ...found.kid, movedAt: Date.now(), movedFrom: found.groupId }];
  persist();
  return { ok: true, from: found.groupId, to: toGroup };
}

/**
 * Neuer Schüler (Büro). data: { name, age, level, note, parent: { name, phone }, group, chip }
 * → { ok, student } mit student.parentCode (6 Zeichen, für die Eltern-Ansicht)
 */
export async function addStudent(schoolId, data) {
  await ready();
  const school = state.schools[schoolId];
  const group = school?.groups[data.group];
  if (!group) return { ok: false, error: 'Gruppe nicht gefunden' };
  if (data.chip && chipHolder(school, data.chip)) return { ok: false, error: 'Chip ist schon vergeben' };
  const nr = String(Math.max(300, ...allStudents(school).map((k) => +k.student.slice(2) || 0)) + 1).padStart(4, '0');
  const colors = ['#e8457a', '#f2a33a', '#16b46b', '#8a5cf6', '#00a3a3', '#d24f00', '#c03fd1', '#5a7d1a'];
  const student = {
    student: `S-${nr}`,
    chip: data.chip || null,
    name: data.name.trim(),
    age: +data.age || null,
    level: data.level || '',
    color: colors[(group.kids || []).length % colors.length],
    parent: data.parent,
    note: data.note || undefined,
  };
  group.kids = [...(group.kids || []), student];
  const code = parentCode(student);
  state.codes[code] = { role: 'parent', school: schoolId, student: student.student, name: student.name };
  if (data.chip) setStock(school, data.chip, { status: 'assigned', station: null });
  persist();
  return { ok: true, student: { ...student, parentCode: code } };
}

/** Chip tauschen oder abnehmen (chip = null). Alter Chip geht in die Ladestation. */
export async function setStudentChip(sid, chip) {
  await ready();
  const found = findStudent(sid);
  if (!found) return { ok: false, error: 'Schüler nicht gefunden' };
  if (chip && chipHolder(found.school, chip)) return { ok: false, error: 'Chip ist schon vergeben' };
  const old = found.kid.chip;
  found.kid.chip = chip;
  if (old) setStock(found.school, old, { status: 'charging', station: found.school.stations?.[0]?.id || null });
  if (chip) setStock(found.school, chip, { status: 'assigned', station: null });
  persist();
  return { ok: true };
}

/** Eltern-Code für einen Schüler (Test: aus Name + Nummer, echt vergibt ihn der Server). */
function parentCode(student) {
  const base = `${student.name.replace(/[^a-z]/gi, '').toUpperCase()}XXX`.slice(0, 3);
  return `${base}${student.student.slice(-3)}`;
}

/** Login mit einem Eltern-Code, den das Büro heute vergeben hat */
export async function codeLogin(code) {
  const c = (await ready()).codes[code];
  return c ? { ...c } : null;
}

export async function getStudent(sid) {
  await ready();
  const found = findStudent(sid);
  if (!found) return null;
  const { school, schoolId, groupId, group, kid } = found;
  return {
    ...copy(kid),
    school: { id: schoolId, name: school.name, phone: school.phone, office: school.office, type: school.type },
    groupId,
    group: { name: group.name, level: group.level, radius: group.radius, teacher: group.teacher, teacherChip: group.teacherChip, phone: group.phone, color: group.color, pickup: group.pickup, plan: group.plan || [] },
    messages: state.messages[groupId] || [],
  };
}

const allStudents = (school) => Object.values(school.groups).flatMap((g) => g.kids || []);
const chipHolder = (school, chip) => allStudents(school).find((k) => k.chip === chip);

// --- Chip-Bestand und Ladestationen (normale Skischulen) ----------------------------------

function setStock(school, chip, patch) {
  if (!school.chips) return;
  let c = school.chips.find((x) => x.chip === chip);
  if (!c) {
    c = { chip };
    school.chips.push(c);
  }
  Object.assign(c, patch);
}

/**
 * Bestand: [{ chip, status: 'assigned' | 'charging' | 'free' | 'lost', battery, station, student, name, group, teacher }]
 * Lehrer-Chips und Schüler-Chips gelten als „assigned“.
 */
export async function getChips(schoolId) {
  await ready();
  const school = state.schools[schoolId];
  if (!school) return [];
  const holders = new Map();
  for (const [gid, g] of Object.entries(school.groups)) {
    holders.set(g.teacherChip, { teacher: g.teacher, group: gid });
    for (const k of g.kids || []) if (k.chip) holders.set(k.chip, { student: k.student, name: k.name, group: gid });
  }
  const list = (school.chips || []).map((c) => {
    const h = holders.get(c.chip);
    holders.delete(c.chip);
    return h ? { ...c, ...h, status: 'assigned', station: null } : { ...c, status: c.status === 'assigned' ? 'free' : c.status };
  });
  for (const [chip, h] of holders) list.push({ chip, status: 'assigned', ...h });
  return list.sort((a, b) => a.chip.localeCompare(b.chip));
}

export async function getStations(schoolId) {
  await ready();
  const school = state.schools[schoolId];
  const chips = await getChips(schoolId);
  return (school?.stations || []).map((s) => ({
    ...s,
    chips: chips.filter((c) => c.station === s.id).map((c) => ({ chip: c.chip, battery: c.battery, full: c.battery >= 95 })),
  }));
}

// --- Nachrichten an die Eltern ------------------------------------------------------------

export async function addMessage(groupId, text, by) {
  await ready();
  state.messages[groupId] = [...(state.messages[groupId] || []), { at: Date.now(), time: clock(), text, by }];
  persist();
  return { ok: true };
}

// --- Ausleihe (Privatlehrer) --------------------------------------------------------------

/**
 * Ausleihen eines Lehrers: [{ id, since, place, returnBy, status: 'open' | 'partly' | 'returned',
 *   chips: [{ chip, role?, student?, name?, returned? }] }]
 * Die Ausleihe selbst passiert am Automaten (oder bei der Bergbahn), nicht in der App.
 */
export async function getLoans(schoolId) {
  await ready();
  const school = state.schools[schoolId];
  if (!school?.loans) return [];
  const kids = allStudents(school);
  return copy(school.loans).map((loan) => ({
    ...loan,
    chips: loan.chips.map((c) => {
      const kid = kids.find((k) => k.chip === c.chip);
      return kid ? { ...c, student: kid.student, name: kid.name } : c;
    }),
  }));
}

/** Schüler auf einen geliehenen Chip setzen (Privatlehrer). data: { name, age, level, parent, chip } */
export async function loanAddStudent(schoolId, loanId, data) {
  await ready();
  const school = state.schools[schoolId];
  const loan = school?.loans?.find((l) => l.id === loanId);
  if (!loan) return { ok: false, error: 'Ausleihe nicht gefunden' };
  const c = loan.chips.find((x) => x.chip === data.chip);
  if (!c || c.returned || c.role === 'teacher') return { ok: false, error: 'Chip gehört nicht zu dieser Ausleihe' };
  if (chipHolder(school, data.chip)) return { ok: false, error: 'Chip ist schon vergeben' };
  const groupId = Object.keys(school.groups)[0];
  return addStudent(schoolId, { ...data, group: groupId });
}

/**
 * Chips zurückgeben. Echt bestätigt das der Automat beim Einwerfen – hier sofort.
 * Zurückgegebene Chips verschwinden aus der Gruppe. → { ok, status, open: [chips] }
 */
export async function returnChips(schoolId, loanId, chips) {
  await ready();
  const school = state.schools[schoolId];
  const loan = school?.loans?.find((l) => l.id === loanId);
  if (!loan) return { ok: false, error: 'Ausleihe nicht gefunden' };
  for (const c of loan.chips) {
    if (!chips.includes(c.chip) || c.returned) continue;
    c.returned = clock();
    for (const g of Object.values(school.groups)) {
      const kid = (g.kids || []).find((k) => k.chip === c.chip);
      if (kid) c.name = kid.name; // Name bleibt in der Ausleihe stehen („Clara · zurück um 15:40“)
      g.kids = (g.kids || []).filter((k) => k.chip !== c.chip);
    }
  }
  const open = loan.chips.filter((c) => !c.returned).map((c) => c.chip);
  loan.status = open.length === 0 ? 'returned' : open.length < loan.chips.length ? 'partly' : 'open';
  persist();
  return { ok: true, status: loan.status, open };
}
