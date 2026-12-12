// Datenformen, wie sie der Server liefert (server/API.md in skitag-software) und wie die Demo sie nachbaut.

export type Rolle = 'guest' | 'staff' | 'office' | 'teacher' | 'private';

export interface Sitzung {
  role: Rolle;
  name: string;
  token?: string;
  chip?: string;
  group?: string;
  school?: string;
  schoolName?: string;
  staff?: string;
  teacher?: string;
  /** true = Test-Code, alles läuft mit Beispieldaten im Handy */
  demo: boolean;
  /** Ablauf der Anmeldung (ms). Server-Token gelten bis Mitternacht. */
  expiresAt: number;
}

export interface Position {
  chip: string;
  lat: number;
  lng: number;
  alt?: number;
  speed?: number;
  kind?: string;
  battery?: number;
  time?: number;
  student?: string;
}

export interface Schueler {
  student: string;
  chip?: string | null;
  name: string;
  age?: number;
  level?: string;
  color?: string;
  battery?: number;
  note?: string;
  parent?: { name?: string; phone?: string };
}

export interface Gruppe {
  id: string;
  name: string;
  level?: string;
  teacher?: string;
  teacherChip?: string;
  phone?: string;
  color?: string;
  start?: [number, number];
  radius?: number;
  pickup?: { time?: string; place?: string };
  plan?: { time: string; kind: string; text: string }[];
  kids: Schueler[];
}

export interface Skischule {
  id: string;
  name: string;
  type?: 'school' | 'private';
  phone?: string;
  office?: string;
  groups: Record<string, Gruppe>;
}

/** Live-Stand eines Skikurses: Lehrer und Kinder mit Position */
export interface KursLive {
  teacher: Position | null;
  kids: Position[];
}

export interface Ergebnis {
  student: string;
  name: string;
  color?: string;
  chip?: string;
  state: 'finished' | 'riding' | 'waiting';
  place?: number | null;
  progress?: number;
  deviation?: number | null;
  corridor?: number | null;
  seconds?: number | null;
  path?: [number, number][];
}

export interface Durchgang {
  id: string;
  startAt: number;
  endAt?: number | null;
  open?: boolean;
  results: Ergebnis[];
}

export interface Route {
  id: string;
  group: string;
  name: string;
  teacher?: string;
  status: 'recording' | 'ready';
  startAt: number;
  endAt?: number | null;
  length?: number;
  drop?: number;
  seconds?: number;
  line?: [number, number, number?][];
  sofar?: [number, number][];
  runs: Durchgang[];
}

export interface Mitglied {
  chip: string;
  name: string;
  color?: string;
  kid?: boolean;
}

export interface Einsatz {
  id: string;
  type: 'sos' | 'search';
  chip: string;
  name?: string;
  pos?: [number, number];
  at: number;
  status: 'new' | 'accepted' | 'onsite' | 'done';
  staff?: string;
  school?: string;
}

export type Antwort<T = object> = ({ ok: true } & T) | { ok: false; error: string };
