// Skischul-Büro, wie in der Browser-App: alle Gruppen live, Schüler anlegen und einteilen, Chips und
// Ladestationen im Blick. Gerechnet wird mit Tobis Code aus src/kern/.

import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActionSheetIOS } from 'react-native';

import { config as appConfig } from '@/config';
import { useSitzung } from '@/data/sitzung';
import { api, aufMeldung, chipOrt, config, loadSkimap, on, save, t } from '@/gast/kern';
import type { Alarm, Kind, LivePos, Schule } from '@/schule/schule';

export type Schueler = Kind & { group: string };
export type GruppeLive = { teacher: LivePos; kids: LivePos[] };
export type BestandChip = { chip: string; status: 'assigned' | 'charging' | 'free' | 'lost'; battery?: number; station?: string; student?: string; name?: string; group?: string; teacher?: string; note?: string };
type Meldung = { id: number; text: string; icon?: string };

type Wert = {
  aktiv: boolean;
  schule: Schule | null;
  live: Record<string, GruppeLive>;
  pos: Record<string, LivePos>;
  alarme: Alarm[];
  schueler: Schueler[];
  wo: (p?: LivePos | null) => string;
  wechseln: (k: Schueler) => void;
  freieChips: () => Promise<BestandChip[]>;
  chipTauschen: (k: Schueler) => Promise<void>;
  melden: (text: string, icon?: string) => void;
  meldungen: Meldung[];
  /** Gruppe auf der Karte zeigen / in der Liste aufklappen */
  ziel: { gid?: string; chip?: string; pos?: [number, number]; n: number } | null;
  zeige: (z: { gid?: string; chip?: string; pos?: [number, number] }) => void;
  offen: string | null;
  setOffen: (gid: string | null) => void;
  bestandNeu: number;
  sprache: number;
};

const Ctx = createContext<Wert | null>(null);

export function BueroProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const aktiv = sitzung?.role === 'office';
  const key = sitzung && aktiv ? `${sitzung.school}|${sitzung.name}|${sitzung.expiresAt}` : '';
  const [schule, setSchule] = useState<Schule | null>(null);
  const [live, setLive] = useState<Record<string, GruppeLive>>({});
  const [pos, setPos] = useState<Record<string, LivePos>>({});
  const [alarme, setAlarme] = useState<Alarm[]>([]);
  const [meldungen, setMeldungen] = useState<Meldung[]>([]);
  const [ziel, setZiel] = useState<Wert['ziel']>(null);
  const [offen, setOffen] = useState<string | null>(null);
  const [kartenBereit, setKartenBereit] = useState(false);
  const [bestandNeu, setBestandNeu] = useState(0);
  const [sprache, setSprache] = useState(0);
  const nr = useRef(0);
  const schuleRef = useRef<Schule | null>(null);
  schuleRef.current = schule;

  const melden = useCallback((text: string, icon?: string) => {
    const id = ++nr.current;
    setMeldungen((m) => [...m.slice(-2), { id, text, icon }]);
    setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 4200);
  }, []);
  useEffect(() => (aktiv ? aufMeldung((text, o) => melden(text, o?.icon)) : undefined), [aktiv, melden]);
  useEffect(() => on('lang', () => setSprache((n) => n + 1)), []);

  useEffect(() => {
    setSchule(null);
    setLive({});
    setPos({});
    setAlarme([]);
    if (!aktiv || !sitzung) return;
    config.serverUrl = appConfig.serverUrl;
    config.fakeData = sitzung.demo;
    config.hybrid = false;
    save('session', { ...sitzung, startedAt: Date.now() });
    let aus = false;
    loadSkimap().then(() => !aus && setKartenBereit(true)).catch(() => {});
    api.getSchool(sitzung.school).then((s: Schule) => !aus && s && setSchule(s)).catch(() => {});
    return () => {
      aus = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!schule) return;
    const stop1 = api.watchSchoolLive(schule, (alle: Record<string, GruppeLive>) => {
      setLive(alle);
      setPos((alt) => {
        const n = { ...alt };
        for (const g of Object.values(alle)) for (const p of g.kids) n[p.chip] = p;
        return n;
      });
    });
    const stop2 = api.watchSchool(schule.id, (frisch: Schule | null) => {
      if (!frisch) return;
      setSchule({ ...frisch, id: frisch.id || schule.id });
      setBestandNeu((n) => n + 1);
    });
    const stop3 = api.watchAlarms(({ alarms }: { alarms: Alarm[] }) => {
      const chips = new Set(Object.values(schuleRef.current?.groups || {}).flatMap((g) => g.kids.map((k) => k.chip)));
      setAlarme((alarms || []).filter((a) => chips.has(a.chip) && a.status !== 'done'));
    });
    return () => {
      stop1?.();
      stop2?.();
      stop3?.();
    };
  }, [schule?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const schueler = useMemo<Schueler[]>(
    () => Object.entries(schule?.groups || {}).flatMap(([gid, g]) => g.kids.map((k) => ({ ...k, group: gid }))),
    [schule],
  );
  const wo = useCallback((p?: LivePos | null) => (p && kartenBereit ? chipOrt(p) || t('ops.offPiste') : '–'), [kartenBereit]);

  const nachLaden = useCallback(() => {
    if (!config.fakeData && schuleRef.current) api.getSchool(schuleRef.current.id).then((s: Schule) => s && setSchule(s)).catch(() => {});
    setBestandNeu((n) => n + 1);
  }, []);

  const wechseln = useCallback(
    (k: Schueler) => {
      const s = schuleRef.current;
      if (!s || !k.student) return;
      const ziele = Object.entries(s.groups).filter(([id]) => id !== k.group);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t('school.move.title', { name: k.name }),
          message: t('school.move.text'),
          options: [...ziele.map(([, g]) => `${g.name} · ${g.teacher}`), t('cancel')],
          cancelButtonIndex: ziele.length,
        },
        async (i) => {
          if (i >= ziele.length) return;
          const zu = ziele[i][0];
          const r = await api.moveStudent(k.student, zu);
          if (!r.ok) return melden(r.error || t('error.generic'), 'exclamationmark.triangle.fill');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          melden(t('school.moved', { name: k.name, group: s.groups[zu].name }), 'checkmark');
          nachLaden();
        },
      );
    },
    [melden, nachLaden],
  );

  const freieChips = useCallback(async () => {
    const s = schuleRef.current;
    if (!s) return [];
    const bestand: BestandChip[] = await api.getSchoolChips(s.id);
    return bestand.filter((c) => c.status === 'free' || c.status === 'charging').sort((a, b) => (b.battery || 0) - (a.battery || 0));
  }, []);

  const chipTauschen = useCallback(
    async (k: Schueler) => {
      const frei = await freieChips();
      const optionen = frei.map((c) => `${c.chip} · ${c.battery ?? '–'}% · ${c.status === 'charging' ? t('office.stock.charging') : t('office.stock.free')}`);
      if (k.chip) optionen.push(t('office.chip.remove'));
      optionen.push(t('cancel'));
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t('office.chip.title', { name: k.name }),
          message: t('office.chip.text'),
          options: optionen,
          cancelButtonIndex: optionen.length - 1,
          destructiveButtonIndex: k.chip ? optionen.length - 2 : undefined,
        },
        async (i) => {
          if (i === optionen.length - 1) return;
          const chip = i < frei.length ? frei[i].chip : null;
          const r = await api.setStudentChip(k.student, chip);
          melden(r.ok ? t('office.chip.done', { name: k.name }) : r.error || t('error.generic'), r.ok ? 'checkmark' : 'exclamationmark.triangle.fill');
          if (r.ok) nachLaden();
        },
      );
    },
    [freieChips, melden, nachLaden],
  );

  const zeige = useCallback((z: { gid?: string; chip?: string; pos?: [number, number] }) => setZiel((alt) => ({ ...z, n: (alt?.n || 0) + 1 })), []);

  const wert = useMemo<Wert>(
    () => ({ aktiv, schule, live, pos, alarme, schueler, wo, wechseln, freieChips, chipTauschen, melden, meldungen, ziel, zeige, offen, setOffen, bestandNeu, sprache }),
    [aktiv, schule, live, pos, alarme, schueler, wo, wechseln, freieChips, chipTauschen, melden, meldungen, ziel, zeige, offen, bestandNeu, sprache],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useBuero() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBuero außerhalb von BueroProvider');
  return v;
}
