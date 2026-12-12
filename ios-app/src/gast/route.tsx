// Route für Gäste: Ziel, Einstellung (Schnellste, Schwarze meiden …), Ergebnis, laufende Route mit
// aktuellem Schild, dazu der Treffpunkt der Gruppe und der Ort, der gerade offen ist.
// Gerechnet wird mit Tobis Pistennetz (src/kern/services/slopes.js), wie in der Browser-App.

import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useSitzung } from '@/data/sitzung';
import { route as kernRoute, routeToAny as kernRouteToAny, routeVia as kernRouteVia, nearestNode as kernNearest } from '../kern/services/slopes.js';
import { useGast } from './gast';
import { abstand, api, t, type Pos } from './kern';

export type RoutenModus = 'fast' | 'avoidBlack' | 'preferBlack' | 'easyOnly';
export const ROUTEN_MODI: RoutenModus[] = ['fast', 'avoidBlack', 'preferBlack', 'easyOnly'];

export interface Ort {
  type: 'hut' | 'lift' | 'piste' | 'parking' | 'person' | string;
  name: string;
  pos: Pos;
  node?: number;
  nodes?: number[];
  viaEdges?: number[];
  sub?: string;
  ref?: string;
  diff?: string;
  hut?: any;
  lift?: any;
  piste?: any;
  parking?: any;
  course?: Pos[][];
  lines?: Pos[][];
  loPos?: Pos;
  loNode?: number;
  sections?: { name: string; at: number; pos: Pos }[];
  member?: any;
  [k: string]: any;
}

export interface Schritt {
  key?: string;
  kind: 'lift' | 'piste';
  len: number;
  time: number;
  coords: Pos[];
  item: any;
}

export interface Ergebnis {
  steps: Schritt[];
  time: number;
  dist: number;
  up: number;
  down: number;
  coords: Pos[];
  pistes: number;
  lifts: number;
  blacks: number;
  unreachable?: string | false;
  area?: string;
}

export interface Treffpunkt {
  type: string;
  name: string;
  pos: Pos;
  node?: number;
  sub?: string | null;
  time: string | null;
  by?: string;
}

export const route = kernRoute as (from: Pos, to: number, mode?: string) => Ergebnis;
const routeToAny = kernRouteToAny as (from: Pos, nodes: number[], goal: Pos, mode?: string) => Ergebnis;
const routeVia = kernRouteVia as (from: Pos, to: number, via: number[], mode?: string) => Ergebnis;
export const naechsterKnoten = kernNearest as (pos: Pos) => number;

const ANKUNFT_M = 45;
const NEBEN_M = 120;

type Wert = {
  ziel: Ort | null;
  modus: RoutenModus;
  ergebnis: Ergebnis | null;
  /** zählt hoch bei jedem neuen Ziel: Karte fliegt hin */
  neu: number;
  laeuft: { cur: number; idx: number } | null;
  setZiel: (o: Ort | null) => void;
  setModus: (m: RoutenModus) => void;
  starten: () => void;
  beenden: (angekommen?: boolean) => void;
  /** Ort, der gerade im Blatt offen ist */
  ort: Ort | null;
  zeigeOrt: (o: Ort | null) => void;
  treffpunkt: Treffpunkt | null;
  setTreffpunkt: (o: Ort | null, zeit?: string | null) => Promise<void>;
};

const Ctx = createContext<Wert | null>(null);

export function RouteProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const g = useGast();
  const [ziel, setZielS] = useState<Ort | null>(null);
  const [modus, setModusS] = useState<RoutenModus>('fast');
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null);
  const [neu, setNeu] = useState(0);
  const [laeuft, setLaeuft] = useState<{ cur: number; idx: number } | null>(null);
  const [ort, setOrt] = useState<Ort | null>(null);
  const [treffpunkt, setTP] = useState<Treffpunkt | null>(null);
  const flach = useRef<{ c: Pos; k: number }[]>([]);
  const ichRef = useRef(g.ich);
  ichRef.current = g.ich;

  const rechnen = useCallback((z: Ort | null, m: RoutenModus) => {
    const ich = ichRef.current;
    if (!z || !ich) return null;
    const pos: Pos = [ich.lat, ich.lng];
    try {
      if (z.nodes) return routeToAny(pos, z.nodes, z.pos, m);
      if (z.viaEdges) return routeVia(pos, z.node!, z.viaEdges, 'fast');
      if (z.node == null) return null;
      return route(pos, z.node, m);
    } catch {
      return null;
    }
  }, []);

  const setZiel = useCallback(
    (z: Ort | null) => {
      if (laeuft) api.guide(sitzung?.chip, null);
      setLaeuft(null);
      setZielS(z);
      setErgebnis(rechnen(z, modus));
      if (z) setNeu((n) => n + 1);
    },
    [laeuft, modus, rechnen, sitzung?.chip],
  );

  const setModus = useCallback(
    (m: RoutenModus) => {
      setModusS(m);
      setErgebnis(rechnen(ziel, m));
      setNeu((n) => n + 1);
    },
    [ziel, rechnen],
  );

  // Position kommt erst nach dem Ziel? Dann jetzt rechnen
  useEffect(() => {
    if (ziel && !ergebnis && g.ich) setErgebnis(rechnen(ziel, modus));
  }, [g.ich, ziel, ergebnis, modus, rechnen]);

  const starten = useCallback(() => {
    if (!ergebnis || ergebnis.unreachable || !ziel) return;
    flach.current = ergebnis.steps.flatMap((st, k) => st.coords.map((c) => ({ c, k })));
    setLaeuft({ cur: 0, idx: 0 });
    // Test-Chip fährt die Route ab, ein echter Chip fährt mit dem Gast
    api.guide(sitzung?.chip, ziel.node, ziel.viaEdges ? 'fast' : modus, ziel.viaEdges || null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [ergebnis, ziel, modus, sitzung?.chip]);

  const beenden = useCallback(
    (angekommen = false) => {
      if (!ziel) return;
      api.guide(sitzung?.chip, null);
      g.melden(angekommen ? t('route.arrived', { name: ziel.name }) : t('route.stopped'), angekommen ? 'flag.checkered' : 'point.topleft.down.to.point.bottomright.curvepath');
      setLaeuft(null);
      setZielS(null);
      setErgebnis(null);
    },
    [ziel, sitzung?.chip, g],
  );

  // Laufende Route: welcher Schritt ist dran, angekommen?
  useEffect(() => {
    if (!laeuft || !g.ich || !ziel || !ergebnis) return;
    const pos: Pos = [g.ich.lat, g.ich.lng];
    const ende = ziel.viaEdges && ergebnis.coords.length ? ergebnis.coords[ergebnis.coords.length - 1] : ziel.pos;
    if (abstand(pos, ende) < ANKUNFT_M) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      beenden(true);
      return;
    }
    let best = laeuft.idx;
    let bestD = Infinity;
    for (let i = laeuft.idx; i < flach.current.length; i += 1) {
      const d = abstand(pos, flach.current[i].c);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (bestD > NEBEN_M) return;
    const cur = flach.current[best]?.k ?? laeuft.cur;
    if (cur !== laeuft.cur) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (cur !== laeuft.cur || best !== laeuft.idx) setLaeuft({ cur, idx: best });
  }, [g.ich]); // eslint-disable-line react-hooks/exhaustive-deps

  // Treffpunkt der Gruppe
  useEffect(() => {
    setTP(null);
    if (!g.aktiv || !sitzung?.group) return;
    api.getMeeting(sitzung.group).then((m: Treffpunkt | null) => setTP(m)).catch(() => {});
  }, [g.aktiv, sitzung?.group, sitzung?.token]);

  const setTreffpunkt = useCallback(
    async (o: Ort | null, zeit: string | null = null) => {
      if (!sitzung?.group) return;
      const m: Treffpunkt | null = o && { type: o.type, name: o.name, pos: o.pos, node: o.node, sub: o.sub ?? null, time: zeit, by: sitzung.name };
      await api.setMeeting(sitzung.group, m);
      setTP(m);
      g.melden(m ? t('meet.set', { name: m.name }) : t('meet.cleared'), 'flag.fill');
    },
    [sitzung?.group, sitzung?.name, g],
  );

  // Abmelden: alles weg
  useEffect(() => {
    if (sitzung) return;
    setZielS(null);
    setErgebnis(null);
    setLaeuft(null);
    setOrt(null);
  }, [sitzung]);

  const wert = useMemo<Wert>(
    () => ({ ziel, modus, ergebnis, neu, laeuft, setZiel, setModus, starten, beenden, ort, zeigeOrt: setOrt, treffpunkt, setTreffpunkt }),
    [ziel, modus, ergebnis, neu, laeuft, setZiel, setModus, starten, beenden, ort, treffpunkt, setTreffpunkt],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useRoute() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRoute außerhalb von RouteProvider');
  return v;
}

/** Wie in der Browser-App: Treffpunkt wieder zu einem Ort machen (für Route und Ortsblatt) */
export function treffpunktAlsOrt(m: Treffpunkt, skimap: any): Ort {
  return {
    type: m.type,
    name: m.name,
    pos: m.pos,
    node: m.node,
    sub: m.sub ?? undefined,
    hut: m.type === 'hut' ? skimap?.huts.find((x: any) => x.name === m.name) : undefined,
    lift: m.type === 'lift' ? skimap?.lifts.find((x: any) => x.name === m.name) : undefined,
  };
}
