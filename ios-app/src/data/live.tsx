// Ein gemeinsamer Live-Stand für alle Tabs: Karte, Liste und Personen-Blatt lesen dieselben Positionen.
// So läuft je Anmeldung nur ein Strom zum Server, egal wie viele Ansichten offen sind.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api } from './api';
import { useSitzung } from './sitzung';
import type { Einsatz, KursLive, Mitglied, Position, Skischule } from './types';

type Live = {
  schule: Skischule | null;
  /** Gruppe, die diese Person führt (Lehrer, Privatlehrer). Büro: null */
  meineGruppe: string | null;
  /** Gruppe → Lehrer und Kinder mit Position */
  kurse: Record<string, KursLive>;
  /** Gast: Leute in der eigenen Gruppe */
  gruppe: { name: string; members: Mitglied[] } | null;
  leute: Position[];
  /** Bergbahn */
  flotte: Position[];
  einsaetze: Einsatz[];
  /** Skischule neu laden (nach Gruppenwechsel) */
  neuLaden: () => void;
  /** Ist der Live-Strom da? false = noch keine Daten oder Verbindung weg */
  verbunden: boolean;
};

const Ctx = createContext<Live | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const [schule, setSchule] = useState<Skischule | null>(null);
  const [kurse, setKurse] = useState<Record<string, KursLive>>({});
  const [gruppe, setGruppe] = useState<Live['gruppe']>(null);
  const [leute, setLeute] = useState<Position[]>([]);
  const [flotte, setFlotte] = useState<Position[]>([]);
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([]);
  const [zuletzt, setZuletzt] = useState(0);
  const [jetzt, setJetzt] = useState(Date.now());
  const zaehler = useRef(0);

  const role = sitzung?.role;
  const sid = sitzung?.school;
  const meineGruppe =
    role === 'teacher' ? sitzung?.group || null : role === 'private' ? sitzung?.group || Object.keys(schule?.groups || {})[0] || null : null;

  const neuLaden = useCallback(() => {
    if (!sid) return;
    const nr = ++zaehler.current;
    api.schule(sid).then((s) => nr === zaehler.current && setSchule(s)).catch(() => {});
  }, [sid]);

  // Skischule laden und alle 15 s auffrischen (Gruppenwechsel aus dem Büro kommen so an)
  useEffect(() => {
    setSchule(null);
    setKurse({});
    if (!sid || !role || !['teacher', 'private', 'office'].includes(role)) return;
    neuLaden();
    const id = setInterval(neuLaden, 15000);
    return () => clearInterval(id);
  }, [sid, role, neuLaden, sitzung?.token]);

  // Live-Positionen je nach Rolle
  useEffect(() => {
    if (!sitzung) return;
    const da = () => setZuletzt(Date.now());
    if (role === 'teacher' && sitzung.group) {
      const g = sitzung.group;
      return api.kurs(g, (k) => {
        setKurse({ [g]: k });
        da();
      });
    }
    if ((role === 'office' || role === 'private') && sid) {
      return api.schuleLive(sid, (alle) => {
        setKurse(alle);
        da();
      });
    }
    if (role === 'guest' && sitzung.group) {
      let stop = () => {};
      let aus = false;
      api.gaesteGruppe(sitzung.group).then((g) => {
        if (aus || !g) return;
        setGruppe(g);
        stop = api.gaesteLive(g.members, (p) => {
          setLeute(p);
          da();
        });
      }).catch(() => {});
      return () => {
        aus = true;
        stop();
      };
    }
    if (role === 'staff') {
      const a = api.flotte((p) => {
        setFlotte(p);
        da();
      });
      const b = api.einsaetze(setEinsaetze);
      return () => {
        a();
        b();
      };
    }
  }, [sitzung, role, sid]);

  // Verbindung gilt als weg, wenn 12 s nichts kam
  useEffect(() => {
    const id = setInterval(() => setJetzt(Date.now()), 4000);
    return () => clearInterval(id);
  }, []);

  const wert = useMemo<Live>(
    () => ({ schule, meineGruppe, kurse, gruppe, leute, flotte, einsaetze, neuLaden, verbunden: jetzt - zuletzt < 12000 }),
    [schule, meineGruppe, kurse, gruppe, leute, flotte, einsaetze, neuLaden, jetzt, zuletzt],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useLive() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLive außerhalb von LiveProvider');
  return v;
}

/** Wo ist dieser Chip gerade, und zu welcher Gruppe gehört er? */
export function usePosition(chip?: string | null) {
  const { kurse, leute, flotte } = useLive();
  if (!chip) return null;
  for (const [gid, k] of Object.entries(kurse)) {
    if (k.teacher?.chip === chip) return { pos: k.teacher, gid, lehrer: k.teacher };
    const p = k.kids.find((x) => x.chip === chip);
    if (p) return { pos: p, gid, lehrer: k.teacher };
  }
  const p = leute.find((x) => x.chip === chip) || flotte.find((x) => x.chip === chip);
  return p ? { pos: p, gid: null, lehrer: null } : null;
}
