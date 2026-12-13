// Die EINZIGE Stelle, die weiß, ob die Daten aus der Demo im Handy oder vom echten Server kommen.
// Wie js/services/api.js der Browser-App: Test-Codes laufen mit Beispieldaten, alle anderen Codes gegen den Server.

import { demo, demoCodes, demoSchule } from './demo/demo';
import { hole, sende, serverLogin, setToken, strom } from './server';
import type { Antwort, Einsatz, Gruppe, KursLive, Mitglied, Position, Rolle, Route, Schueler, Sitzung, Skischule } from './types';

let sitzung: Sitzung | null = null;
export const setSitzung = (s: Sitzung | null) => {
  sitzung = s;
  setToken(s?.token ?? null);
};
const istDemo = () => sitzung?.demo !== false;

/** Name säubern: „  noah   b “ → „Noah B“ */
const sauber = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/** Server liefert Schüler als „students“, die App arbeitet mit „kids“ */
type ServerGruppe = Omit<Gruppe, 'kids'> & { kids?: Schueler[]; students?: Schueler[] };
function mitKids(s: Omit<Skischule, 'groups'> & { groups?: Record<string, ServerGruppe> }): Skischule {
  const groups: Record<string, Gruppe> = {};
  for (const [id, g] of Object.entries(s.groups || {})) groups[id] = { ...g, id, kids: g.kids || g.students || [] };
  return { ...s, groups };
}

/** Nur Positionen mit Koordinaten (ein Chip ohne Empfang hat noch keine) */
const mitOrt = (list?: Position[]) => (list || []).filter((p) => p && p.lat != null);

function mitternacht() {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export type LoginFehler = 'unbekannt' | 'name' | 'gesperrt' | 'offline';

export const api = {
  /** Vorname + Code → Sitzung oder Fehlergrund */
  async login(codeRoh: string, nameRoh: string): Promise<Sitzung | LoginFehler> {
    const code = codeRoh.trim().toUpperCase();
    const name = sauber(nameRoh);
    const test = demoCodes.find((c) => c.code === code);
    if (test) {
      // Test-Codes nehmen jeden Namen, so heißt man beim Testen, wie man will
      const role = (test.role === 'school' ? 'teacher' : test.role) as Rolle;
      return { ...test, role, name: name || test.name, demo: true, expiresAt: mitternacht() };
    }
    const res = await serverLogin(code, name);
    if (res === 'name' || res === 'gesperrt' || res === 'offline') return res;
    if (!res || !['guest', 'staff', 'office', 'teacher', 'private'].includes(res.role)) return 'unbekannt';
    const { role, token, ...rest } = res;
    return { ...(rest as object), role: role as Rolle, name: res.name, token, demo: false, expiresAt: mitternacht() } as Sitzung;
  },

  // --- Skischule -----------------------------------------------------------------------------------------

  async schule(id: string): Promise<Skischule | null> {
    if (istDemo()) return demoSchule(id);
    return mitKids({ id, ...(await hole<Omit<Skischule, 'id'>>(`/schools/${id}`)) });
  },

  /** Skikurs live: Lehrer und Kinder */
  kurs(gid: string, cb: (k: KursLive) => void) {
    if (istDemo()) return demo.kurs(gid, cb);
    return strom<{ teacher: Position | null; kids?: Position[]; students?: Position[] }>(`/schools/groups/${gid}/stream`, (d) =>
      cb({ teacher: d.teacher?.lat != null ? d.teacher : null, kids: mitOrt(d.kids || d.students) }),
    );
  },

  /** Ganze Schule live (Büro und Privatlehrer) */
  schuleLive(sid: string, cb: (g: Record<string, KursLive>) => void) {
    if (istDemo()) return demo.schuleLive(sid, cb);
    return strom<{ groups?: Record<string, { teacher: Position | null; kids?: Position[]; students?: Position[] } | null> }>(`/schools/${sid}/stream`, (d) => {
      const out: Record<string, KursLive> = {};
      for (const [id, g] of Object.entries(d.groups || {})) if (g) out[id] = { teacher: g.teacher?.lat != null ? g.teacher : null, kids: mitOrt(g.kids || g.students) };
      cb(out);
    });
  },

  /** Chips vibrieren lassen (Skischule: „Anpiepsen“) */
  async anpiepsen(chips: string[]): Promise<Antwort> {
    if (istDemo()) return demo.anpiepsen(chips);
    return sende('POST', '/chips/signal', { chips });
  },

  /** Bergbahn bitten, ein Kind zu suchen (kein Notruf, ein Suchauftrag) */
  async sucheAnfragen(data: { chip: string; name: string; pos: [number, number]; group: string }): Promise<Antwort> {
    if (istDemo()) return { ok: true };
    return sende('POST', '/alarms', { type: 'search', ...data, by: sitzung?.name });
  },

  async gruppeWechseln(student: string, zu: string): Promise<Antwort> {
    if (istDemo()) return demo.gruppeWechseln(sitzung?.school || '', student, zu);
    return sende('POST', `/students/${student}/move`, { group: zu });
  },

  // --- Route nachfahren ----------------------------------------------------------------------------------

  async routen(gid: string): Promise<Route[]> {
    if (istDemo()) return demo.routen(gid);
    return hole<Route[]>(`/schools/groups/${gid}/routes`);
  },
  async route(id: string): Promise<Route | null> {
    if (istDemo()) return demo.route(id);
    return hole<Route>(`/routes/${id}`).catch(() => null);
  },
  async routeStarten(gid: string, name?: string): Promise<Antwort<Route>> {
    if (istDemo()) return demo.routeStarten(gid, name);
    return sende<Route>('POST', `/schools/groups/${gid}/routes`, { name });
  },
  async routeBeenden(id: string): Promise<Antwort<Route>> {
    if (istDemo()) return demo.routeBeenden(id);
    return sende<Route>('POST', `/routes/${id}/stop`, {});
  },
  async nachfahrenStarten(id: string): Promise<Antwort<Route>> {
    if (istDemo()) return demo.nachfahrenStarten(id);
    return sende<Route>('POST', `/routes/${id}/runs`, {});
  },
  async nachfahrenBeenden(id: string, runId: string): Promise<Antwort<Route>> {
    if (istDemo()) return demo.nachfahrenBeenden(id, runId);
    return sende<Route>('POST', `/routes/${id}/runs/${runId}/stop`, {});
  },
  async routeLoeschen(id: string): Promise<Antwort> {
    if (istDemo()) return demo.routeLoeschen(id);
    return sende('DELETE', `/routes/${id}`);
  },

  // --- Gast --------------------------------------------------------------------------------------------

  async gaesteGruppe(id: string): Promise<{ name: string; members: Mitglied[] } | null> {
    if (istDemo()) return demo.gaesteGruppe(id);
    return hole(`/groups/${id}`);
  },
  /** Positionen aller in der Gruppe. Echt: ein Strom je Chip (der Server erlaubt fünf je Anmeldung). */
  gaesteLive(members: Mitglied[], cb: (p: Position[]) => void) {
    if (istDemo()) return demo.gaesteLive(members, cb);
    const stand = new Map<string, Position>();
    const stopps = members.slice(0, 5).map((m) =>
      strom<Position>(`/chips/${m.chip}/stream`, (p) => {
        if (p.lat == null) return;
        stand.set(m.chip, { ...p, chip: m.chip });
        cb([...stand.values()]);
      }),
    );
    return () => stopps.forEach((s) => s());
  },

  // --- Bergbahn ------------------------------------------------------------------------------------------

  flotte(cb: (p: Position[]) => void) {
    if (istDemo()) return demo.flotte(cb);
    return strom<Position[]>(`/chips/stream`, (d) => cb(mitOrt(d)));
  },
  einsaetze(cb: (a: Einsatz[]) => void) {
    if (istDemo()) {
      cb(demo.einsaetze());
      return () => {};
    }
    return strom<{ alarms: Einsatz[] }>(`/alarms/stream`, (d) => cb(d.alarms || []));
  },
  async einsatzAktion(id: string, action: 'accept' | 'onsite' | 'done'): Promise<Antwort> {
    if (istDemo()) return { ok: true };
    return sende('POST', `/alarms/${id}/${action}`, action === 'done' ? { outcome: 'found' } : {});
  },
};
