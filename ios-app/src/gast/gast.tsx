// Alles, was ein Gast am Berg hat, an einer Stelle: eigener Chip (Position, Akku), Mein Tag, Ansicht,
// Wetter, Lift- und Pistenstatus, Gruppe und Notruf. Gerechnet wird mit Tobis Code aus src/kern/,
// damit Browser-App und iPhone-App dieselben Zahlen zeigen.

import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useSitzung } from '@/data/sitzung';
import { config as appConfig } from '@/config';
import {
  api, aufMeldung, loadSkimap, challengesPruefen, config, isoDay, leererTag, load, on, punktDazu, remove, save, t,
  type Signal, type Tag,
} from './kern';

export type Modus = 'solo' | 'group' | 'all';
export const MODI: Modus[] = ['solo', 'group', 'all'];
export const MODUS_TABS: Record<Modus, ('day' | 'route' | 'group')[]> = { solo: ['day', 'route'], group: ['group', 'route'], all: ['day', 'route', 'group'] };
export const MODUS_FARBE: Record<Modus, string> = { solo: '#ff5b22', group: '#2f6dff', all: '#182650' };
export const MODUS_SYMBOL = { solo: 'figure.skiing.downhill', group: 'person.2.fill', all: 'square.3.layers.3d' } as const;

/** Wo steht der Gast nach dem Login: Ansicht wählen → Chip verbinden → App */
export type Phase = 'wahl' | 'chip' | 'fertig';

export interface Notruf {
  id: string;
  sentAt: number;
  staff: { name: string; role: string; station: string; lat: number; lng: number };
  eta: number;
  pos: [number, number];
  staffStart: [number, number];
}

export interface Meldung {
  id: number;
  text: string;
  icon?: string;
}

type Wert = {
  aktiv: boolean;
  phase: Phase;
  weiter: () => void;
  modus: Modus;
  setModus: (m: Modus) => void;
  skimap: any;
  ich: Signal | null;
  tag: Tag;
  tagStarten: () => void;
  tagBeenden: () => void;
  tagNeu: () => void;
  wetter: any;
  liftStatus: any;
  pisteStatus: any;
  gruppe: { name?: string; members: { chip: string; name: string; color?: string; kid?: boolean }[] } | null;
  /** Gruppe neu holen (nach „Freund dazuholen“) */
  gruppeNeu: () => void;
  notruf: Notruf | null;
  notrufSenden: () => Promise<boolean>;
  notrufBeenden: () => Promise<void>;
  meldungen: Meldung[];
  melden: (text: string, icon?: string) => void;
  /** Sprache gewechselt → neu zeichnen */
  sprache: number;
  /** Tipp „Tracking starten“ schon gesehen? */
  coachGesehen: boolean;
  coachWeg: () => void;
};

const Ctx = createContext<Wert | null>(null);

const dayKey = (chip?: string) => `day-${isoDay()}${chip ? `-${chip}` : ''}`;

export function GastProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const aktiv = sitzung?.role === 'guest';
  const chip = sitzung?.chip;
  const sitzungKey = sitzung ? `${sitzung.chip}|${sitzung.name}|${sitzung.expiresAt}` : '';

  const [phaseFuer, setPhaseFuer] = useState<{ key: string; phase: Phase }>({ key: '', phase: 'fertig' });
  // Gleich beim ersten Zeichnen richtig, sonst blitzt nach dem Login kurz die Karte auf
  const phase: Phase = !aktiv ? 'fertig' : phaseFuer.key === sitzungKey ? phaseFuer.phase : load<string | null>('gastFertig', null) === sitzungKey ? 'fertig' : 'wahl';
  const [modus, setModusS] = useState<Modus>('all');
  const [skimap, setSkimap] = useState<any>(null);
  const [ich, setIch] = useState<Signal | null>(null);
  const [tag, setTag] = useState<Tag>(leererTag());
  const [wetter, setWetter] = useState<any>(null);
  const [liftStatus, setLiftStatus] = useState<any>(null);
  const [pisteStatus, setPisteStatus] = useState<any>(null);
  const [gruppe, setGruppe] = useState<Wert['gruppe']>(null);
  const [notruf, setNotruf] = useState<Notruf | null>(null);
  const [meldungen, setMeldungen] = useState<Meldung[]>([]);
  const [sprache, setSprache] = useState(0);
  const [coachGesehen, setCoachGesehen] = useState(true);
  const tagRef = useRef(tag);
  const ichRef = useRef<Signal | null>(null);
  const zuletztGespeichert = useRef(0);
  const meldungNr = useRef(0);

  const melden = useCallback((text: string, icon?: string) => {
    const id = ++meldungNr.current;
    setMeldungen((m) => [...m.slice(-2), { id, text, icon }]);
    setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 3800);
  }, []);

  // Tobis Code (Challenges) meldet sich über toast()
  useEffect(() => aufMeldung((text, o) => melden(text, o?.icon)), [melden]);
  useEffect(() => on('lang', () => setSprache((n) => n + 1)), []);

  // Anmeldung → Tobis Code einstellen. Test-Codes rechnen alles im Handy, echte Codes fragen den Server.
  useEffect(() => {
    if (!aktiv || !sitzung) return;
    config.serverUrl = appConfig.serverUrl;
    config.fakeData = sitzung.demo;
    config.hybrid = false;
    save('session', { ...sitzung, startedAt: Date.now() });
    const m = load<string>('guestMode', 'all');
    setModusS((['solo', 'group', 'all'] as string[]).includes(m) ? (m as Modus) : 'all');
    setCoachGesehen(!!load('coachSeen', false));
    const gespeichert = load<Partial<Tag>>(dayKey(chip), {});
    const t0 = { ...leererTag(), ...gespeichert } as Tag;
    tagRef.current = Array.isArray(t0.runs) ? t0 : leererTag();
    setTag(tagRef.current);
    setNotruf(load<Notruf | null>('sos', null));
  }, [aktiv, sitzungKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pistennetz, Wetter, Lifte, Gruppe
  useEffect(() => {
    if (!aktiv || !sitzung) return;
    let aus = false;
    loadSkimap()
      .then((s: any) => !aus && setSkimap(s))
      .catch(() => {});
    api.getWeather().then((w: any) => !aus && setWetter(w)).catch(() => {});
    api.getLiftStatus().then((s: any) => !aus && setLiftStatus(s)).catch(() => {});
    api.getPisteStatus().then((s: any) => !aus && setPisteStatus(s)).catch(() => {});
    if (sitzung.group) api.getGroup(sitzung.group).then((g: any) => !aus && setGruppe(g)).catch(() => {});
    else setGruppe(null);
    return () => {
      aus = true;
    };
  }, [aktiv, sitzungKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Eigener Chip: jedes Signal → Position, und wenn der Tag läuft, in die Tageswerte
  useEffect(() => {
    if (!aktiv || !chip || !skimap) return;
    const tal = skimap.edges.find((e: any) => e.kind === 'lift' && skimap.lifts[e.ref].name === 'Hahnenkammbahn');
    return api.watchChip(
      chip,
      (p: Signal) => {
        ichRef.current = p;
        setIch(p);
        const d = tagRef.current;
        if (d.status !== 'running') return;
        const neu = punktDazu(d, p, skimap);
        neu.forEach((id) => {
          melden(t('badge.unlocked', { name: t(`badge.${id}`) }), 'rosette');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        });
        if (challengesPruefen(d)) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const next = { ...d };
        tagRef.current = next;
        setTag(next);
        if (Date.now() - zuletztGespeichert.current > 8000) {
          zuletztGespeichert.current = Date.now();
          save(dayKey(chip), next);
        }
      },
      { start: tal?.a },
    );
  }, [aktiv, chip, skimap, melden]);

  const weiter = useCallback(() => {
    if (phase === 'wahl') {
      setPhaseFuer({ key: sitzungKey, phase: 'chip' });
      return;
    }
    save('gastFertig', sitzungKey);
    setPhaseFuer({ key: sitzungKey, phase: 'fertig' });
  }, [phase, sitzungKey]);

  const setModus = useCallback((m: Modus) => {
    save('guestMode', m);
    setModusS(m);
  }, []);

  const tagSpeichern = (d: Tag) => {
    tagRef.current = d;
    setTag(d);
    save(dayKey(chip), d);
  };

  const tagStarten = useCallback(() => {
    const d = { ...leererTag(), status: 'running' as const, startedAt: Date.now() };
    tagSpeichern(d);
    save('coachSeen', true);
    setCoachGesehen(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [chip]); // eslint-disable-line react-hooks/exhaustive-deps

  const tagBeenden = useCallback(() => {
    tagSpeichern({ ...tagRef.current, status: 'done', endedAt: Date.now() });
  }, [chip]); // eslint-disable-line react-hooks/exhaustive-deps

  const tagNeu = useCallback(() => tagSpeichern(leererTag()), [chip]); // eslint-disable-line react-hooks/exhaustive-deps

  const coachWeg = useCallback(() => {
    save('coachSeen', true);
    setCoachGesehen(true);
  }, []);

  const notrufSenden = useCallback(async () => {
    const pos: [number, number] = ichRef.current ? [ichRef.current.lat, ichRef.current.lng] : (config.resort.center as [number, number]);
    try {
      const r = await api.sendSOS(chip, pos);
      const staff = r.staff || { name: 'Bergbahn', role: '', station: '', lat: pos[0], lng: pos[1] };
      const a: Notruf = { ...r, staff, eta: r.eta ?? 300, sentAt: r.sentAt ?? Date.now(), pos, staffStart: [staff.lat, staff.lng] };
      save('sos', a);
      setNotruf(a);
      if (sitzung?.group) setTimeout(() => melden(t('sos.groupInformed'), 'person.2.fill'), 1600);
      return true;
    } catch {
      return false;
    }
  }, [chip, sitzung?.group, melden]);

  const notrufBeenden = useCallback(async () => {
    const a = load<Notruf | null>('sos', null);
    if (a) await api.cancelSOS(a.id).catch(() => {});
    remove('sos');
    setNotruf(null);
    melden(t('sos.ended'), 'checkmark');
  }, [melden]);

  // Beim Abmelden: Tag sichern
  useEffect(() => () => {
    if (chip) save(dayKey(chip), tagRef.current);
  }, [chip]);

  const gruppeNeu = useCallback(() => {
    if (sitzung?.group) api.getGroup(sitzung.group).then((x: any) => setGruppe(x)).catch(() => {});
  }, [sitzung?.group]);

  const wert = useMemo<Wert>(
    () => ({
      aktiv, phase, weiter, modus, setModus, skimap, ich, tag, tagStarten, tagBeenden, tagNeu, wetter, liftStatus, pisteStatus,
      gruppe, gruppeNeu, notruf, notrufSenden, notrufBeenden, meldungen, melden, sprache, coachGesehen, coachWeg,
    }),
    [aktiv, phase, weiter, modus, setModus, skimap, ich, tag, tagStarten, tagBeenden, tagNeu, wetter, liftStatus, pisteStatus,
      gruppe, gruppeNeu, notruf, notrufSenden, notrufBeenden, meldungen, melden, sprache, coachGesehen, coachWeg],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useGast() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGast außerhalb von GastProvider');
  return v;
}
