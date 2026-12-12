// Bergbahn (Leitstand), wie in der Browser-App: alle Chips, Mitarbeiter und Einsätze live. Neuer Alarm für mich
// kommt als Vollbild mit 60 Sekunden zum Annehmen, sonst geht er an den nächsten freien Mitarbeiter.
// Gerechnet wird mit Tobis Code aus src/kern/.

import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { config as appConfig } from '@/config';
import { useSitzung } from '@/data/sitzung';
import { api, aufMeldung, config, load, loadSkimap, on, pistennetz, placeLabel, save, t, type Pos } from '@/gast/kern';
import type { LivePos } from '@/schule/schule';

export type Mitarbeiter = { id: string; name: string; role: string; station: string; lat: number; lng: number; phone: string };
export type MietChip = { id: string; rental: string; kind: 'adult' | 'kid'; point: string; since: string };
export type Einsatz = {
  id: string; type: 'sos' | 'search'; source: string; chip: string; pos: Pos; battery?: number; at: number;
  status: 'new' | 'accepted' | 'onsite' | 'done'; staff: string | null; offeredAt?: number; acceptedAt?: number | null;
  onsiteAt?: number | null; doneAt?: number | null; outcome?: string | null; eta?: number; name?: string; by?: string; phone?: string;
  log: { at: number; key: string; vars: Record<string, string> }[];
};
type Meldung = { id: number; text: string; icon?: string };

export const istOffen = (a: Einsatz) => a.status !== 'done';

type Wert = {
  aktiv: boolean;
  bereit: boolean;
  ich: Mitarbeiter | null;
  team: Mitarbeiter[];
  chips: MietChip[];
  einsaetze: Einsatz[];
  dienst: Record<string, string>;
  teamPos: Record<string, { pos: Pos; f?: number }>;
  flotte: Record<string, LivePos>;
  spuren: Record<string, Pos[]>;
  wind: { speed: number; gusts: number; dir: string } | null;
  meinePos: () => Pos;
  name: (id: string | null) => string;
  wo: (pos: Pos) => string;
  chipInfo: (id: string) => MietChip | undefined;
  annehmen: (a: Einsatz) => Promise<void>;
  weitergeben: (a: Einsatz) => Promise<void>;
  vorOrt: (a: Einsatz) => Promise<void>;
  erledigt: (a: Einsatz, ergebnis: string) => Promise<void>;
  anpiepsen: (chip: string) => Promise<void>;
  sucheStarten: (c: MietChip) => Promise<void>;
  setDienst: (v: 'free' | 'break') => Promise<void>;
  testAlarm: () => Promise<void>;
  leise: boolean;
  setLeise: (v: boolean) => void;
  meldungen: Meldung[];
  melden: (text: string, icon?: string) => void;
  /** ausgewählter Einsatz / Chip, Karte fliegt hin */
  auswahl: string | null;
  setAuswahl: (id: string | null) => void;
  chipAuswahl: string | null;
  setChipAuswahl: (id: string | null) => void;
  ziel: { pos: Pos; pos2?: Pos; n: number } | null;
  zeige: (pos: Pos, pos2?: Pos) => void;
  sprache: number;
};

const Ctx = createContext<Wert | null>(null);

export function BergbahnProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const aktiv = sitzung?.role === 'staff';
  const key = sitzung && aktiv ? `${sitzung.staff}|${sitzung.name}|${sitzung.expiresAt}` : '';
  const [bereit, setBereit] = useState(false);
  const [team, setTeam] = useState<Mitarbeiter[]>([]);
  const [chips, setChips] = useState<MietChip[]>([]);
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([]);
  const [dienst, setDienstS] = useState<Record<string, string>>({});
  const [teamPos, setTeamPos] = useState<Wert['teamPos']>({});
  const [flotte, setFlotte] = useState<Record<string, LivePos>>({});
  const [spuren, setSpuren] = useState<Record<string, Pos[]>>({});
  const [wind, setWind] = useState<Wert['wind']>(null);
  const [leise, setLeiseS] = useState(false);
  const [meldungen, setMeldungen] = useState<Meldung[]>([]);
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [chipAuswahl, setChipAuswahl] = useState<string | null>(null);
  const [ziel, setZiel] = useState<Wert['ziel']>(null);
  const [sprache, setSprache] = useState(0);
  const nr = useRef(0);
  const vorher = useRef(new Map<string, Einsatz>());
  const angekommen = useRef(new Set<string>());
  const teamRef = useRef<Mitarbeiter[]>([]);
  teamRef.current = team;

  const ich = useMemo(() => team.find((s) => s.id === sitzung?.staff) || team[0] || null, [team, sitzung?.staff]);
  const ichRef = useRef<Mitarbeiter | null>(null);
  ichRef.current = ich;

  const melden = useCallback((text: string, icon?: string) => {
    const id = ++nr.current;
    setMeldungen((m) => [...m.slice(-2), { id, text, icon }]);
    setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 4500);
  }, []);
  useEffect(() => (aktiv ? aufMeldung((text, o) => melden(text, o?.icon)) : undefined), [aktiv, melden]);
  useEffect(() => on('lang', () => setSprache((n) => n + 1)), []);
  const name = useCallback((id: string | null) => teamRef.current.find((s) => s.id === id)?.name ?? '–', []);

  useEffect(() => {
    setBereit(false);
    setTeam([]);
    setChips([]);
    setEinsaetze([]);
    setFlotte({});
    setSpuren({});
    vorher.current = new Map();
    if (!aktiv || !sitzung) return;
    config.serverUrl = appConfig.serverUrl;
    config.fakeData = sitzung.demo;
    config.hybrid = false;
    save('session', { ...sitzung, startedAt: Date.now() });
    setLeiseS(!!load('opsMuted', false));
    let aus = false;
    Promise.all([loadSkimap(), api.getStaff(), api.getChips()])
      .then(([, s, c]: [unknown, Mitarbeiter[], MietChip[]]) => {
        if (aus) return;
        setTeam(s);
        setChips(c);
        setBereit(true);
      })
      .catch(() => {});
    api.getWeather().then((w: any) => !aus && setWind(w?.wind || null)).catch(() => {}); // eslint-disable-line @typescript-eslint/no-explicit-any
    return () => {
      aus = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Alle Chips am Berg
  useEffect(() => {
    if (!bereit) return;
    const stop = api.watchFleet(chips, (liste: LivePos[]) => {
      setFlotte((alt) => {
        const n = { ...alt };
        for (const p of liste) n[p.chip] = p;
        return n;
      });
      setSpuren((alt) => {
        const n = { ...alt };
        for (const p of liste) n[p.chip] = [...(n[p.chip] || []).slice(-149), [p.lat, p.lng]];
        return n;
      });
    });
    return () => stop?.();
  }, [bereit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Einsätze live
  useEffect(() => {
    if (!bereit || !ich) return;
    const stop = api.watchAlarms(
      ({ alarms, staffState, staffPos }: { alarms: Einsatz[]; staffState: Record<string, string>; staffPos: Wert['teamPos'] }) => {
        const alt = vorher.current;
        const me = ichRef.current!.id;
        for (const a of alarms) {
          const o = alt.get(a.id);
          if (!o) {
            if (alt.size && a.staff !== me) melden(t('ops.toast.new', { id: a.id, name: name(a.staff) }), 'light.beacon.max.fill');
            continue;
          }
          if (o.status === a.status && o.staff === a.staff) continue;
          if (a.status === 'new' && o.staff === me && a.staff !== me) melden(t('ops.toast.timeout', { name: name(a.staff) }), 'arrowshape.turn.up.right.fill');
          else if (a.staff !== me && a.status === 'onsite') melden(t('ops.toast.onsite', { name: name(a.staff), id: a.id }), 'checkmark');
          else if (a.status === 'done' && a.outcome === 'cancelled') melden(t('ops.toast.cancelled', { id: a.id }), 'checkmark');
        }
        vorher.current = new Map(alarms.map((a) => [a.id, a]));
        const meiner = alarms.find((a) => a.staff === me && a.status === 'accepted');
        if (meiner && (staffPos?.[me]?.f ?? 0) >= 1 && !angekommen.current.has(meiner.id)) {
          angekommen.current.add(meiner.id);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          melden(t('ops.arrived.toast'), 'flag.fill');
        }
        setEinsaetze(alarms);
        setDienstS(staffState || {});
        setTeamPos(staffPos || {});
      },
      { me: ich.id },
    );
    return () => stop?.();
  }, [bereit, ich?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const meinePos = useCallback((): Pos => {
    const me = ichRef.current;
    if (!me) return [appConfig.resort.center.latitude, appConfig.resort.center.longitude];
    return teamPos[me.id]?.pos || [me.lat, me.lng];
  }, [teamPos]);

  const wo = useCallback((pos: Pos) => (bereit ? placeLabel(pos) || t('ops.offPiste') : '–'), [bereit]);
  const chipInfo = useCallback((id: string) => chips.find((c) => c.id === id), [chips]);
  const zeige = useCallback((pos: Pos, pos2?: Pos) => setZiel((z) => ({ pos, pos2, n: (z?.n || 0) + 1 })), []);

  const annehmen = useCallback(
    async (a: Einsatz) => {
      await api.alarmAction(a.id, 'accept', { staff: ichRef.current?.id });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('ops.accepted.toast'), 'checkmark');
      setAuswahl(a.id);
    },
    [melden],
  );
  const weitergeben = useCallback(
    async (a: Einsatz) => {
      await api.alarmAction(a.id, 'pass');
      melden(t('ops.passed.toast'), 'arrowshape.turn.up.right.fill');
    },
    [melden],
  );
  const vorOrt = useCallback(
    async (a: Einsatz) => {
      await api.alarmAction(a.id, 'onsite');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('ops.onsite.toast'), 'flag.fill');
    },
    [melden],
  );
  const erledigt = useCallback(
    async (a: Einsatz, ergebnis: string) => {
      await api.alarmAction(a.id, 'done', { outcome: ergebnis });
      setAuswahl(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('ops.done.toast', { id: a.id }), 'checkmark.seal.fill');
    },
    [melden],
  );
  const anpiepsen = useCallback(
    async (chip: string) => {
      await api.signalChips([chip]);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      melden(t('ops.signal.toast', { chip }), 'iphone.radiowaves.left.and.right');
    },
    [melden],
  );
  const sucheStarten = useCallback(
    async (c: MietChip) => {
      const p = flotte[c.id];
      if (!p) return;
      await api.requestSearch({ chip: c.id, name: t(`ops.kind.${c.kind}`), pos: [p.lat, p.lng], by: ichRef.current?.name, battery: p.battery });
      melden(t('ops.chips.search.toast'), 'magnifyingglass');
    },
    [flotte, melden],
  );
  const setDienst = useCallback(
    async (v: 'free' | 'break') => {
      if (!ichRef.current) return;
      await api.setStaffState(ichRef.current.id, v);
      setDienstS((d) => ({ ...d, [ichRef.current!.id]: v }));
      Haptics.selectionAsync().catch(() => {});
      melden(t(v === 'break' ? 'ops.duty.breakToast' : 'ops.duty.freeToast'), v === 'break' ? 'pause.fill' : 'shield.fill');
    },
    [melden],
  );
  const testAlarm = useCallback(async () => {
    const sk = pistennetz();
    const kanten = sk.edges.filter((e: any) => e.kind === 'piste' && sk.nodeArea[e.a] === 0 && e.len > 300); // eslint-disable-line @typescript-eslint/no-explicit-any
    const e = kanten[Math.floor(Math.random() * kanten.length)];
    const chip = chips[Math.floor(Math.random() * chips.length)].id;
    await api.sendSOS(chip, e.coords[Math.floor(e.coords.length / 2)]);
  }, [chips]);
  const setLeise = useCallback((v: boolean) => {
    setLeiseS(v);
    save('opsMuted', v);
  }, []);

  const wert = useMemo<Wert>(
    () => ({
      aktiv, bereit, ich, team, chips, einsaetze, dienst, teamPos, flotte, spuren, wind, meinePos, name, wo, chipInfo,
      annehmen, weitergeben, vorOrt, erledigt, anpiepsen, sucheStarten, setDienst, testAlarm, leise, setLeise, meldungen, melden,
      auswahl, setAuswahl, chipAuswahl, setChipAuswahl, ziel, zeige, sprache,
    }),
    [aktiv, bereit, ich, team, chips, einsaetze, dienst, teamPos, flotte, spuren, wind, meinePos, name, wo, chipInfo,
      annehmen, weitergeben, vorOrt, erledigt, anpiepsen, sucheStarten, setDienst, testAlarm, leise, setLeise, meldungen, melden,
      auswahl, chipAuswahl, ziel, zeige, sprache],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useBergbahn() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBergbahn außerhalb von BergbahnProvider');
  return v;
}

/** „gerade eben“ / „4 min“ / „1 h 05“ */
export function seitText(at: number, jetztMs: number) {
  const s = (jetztMs - at) / 1000;
  if (s < 60) return t('ops.justNow');
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
