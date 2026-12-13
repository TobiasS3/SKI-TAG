// Skilehrer und Privatlehrer, wie in der Browser-App: eigene Gruppe live, Kreis um den Lehrer, wer hinten hängt,
// SOS und Suchaufträge der eigenen Kinder, Durchzählen, Anpiepsen, Gruppenwechsel, Nachricht an die Eltern.
// Gerechnet wird mit Tobis Code aus src/kern/ (Test-Codes im Handy, echte Codes beim Server).

import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { config as appConfig } from '@/config';
import { useSitzung } from '@/data/sitzung';
import { abstand, api, aufMeldung, chipOrt, config, loadSkimap, on, save, t, type Pos } from '@/gast/kern';

/** So lange außerhalb des Kreises, bis ein Kind als „hängt hinten“ gilt (wie im Browser) */
const WEG_NACH_S = 6;

export interface Kind {
  chip: string;
  name: string;
  age?: number;
  level?: string;
  color?: string;
  note?: string;
  student?: string;
  parent: { name: string; phone: string };
}

export interface Gruppe {
  name: string;
  level?: string;
  teacher: string;
  teacherChip?: string;
  color?: string;
  start?: Pos;
  radius: number;
  phone?: string;
  loan?: string;
  size?: number;
  pickup: { time: string; place: string };
  plan?: { time: string; kind: string; text: string }[];
  kids: Kind[];
}

export interface Schule {
  id: string;
  name: string;
  phone: string;
  office?: string;
  type?: string;
  returnAt?: string[];
  groups: Record<string, Gruppe>;
}

export interface LivePos {
  chip: string;
  lat: number;
  lng: number;
  alt?: number;
  speed?: number;
  kind?: string;
  ref?: number | null;
  battery?: number;
  time?: number;
}

export interface Alarm {
  id: string;
  type: 'sos' | 'search';
  chip: string;
  pos?: Pos;
  status: 'new' | 'accepted' | 'onsite' | 'done';
}

export interface Zaehlung {
  at: number;
  present: number;
  total: number;
  missing: string[];
}

type Meldung = { id: number; text: string; icon?: string };

type Wert = {
  aktiv: boolean;
  privat: boolean;
  schule: Schule | null;
  gid: string | null;
  gruppe: Gruppe | null;
  kinder: Kind[];
  live: Record<string, LivePos>;
  lehrer: LivePos | null;
  andere: Record<string, LivePos>;
  alarme: Alarm[];
  zaehlungen: Zaehlung[];
  istWeg: (chip: string) => boolean;
  abstandZu: (chip: string) => number | null;
  wo: (p?: LivePos | null) => string;
  anpiepsen: (kinder: Kind[]) => Promise<void>;
  alleSammeln: () => Promise<void>;
  sucheAnfragen: (k: Kind) => Promise<void>;
  wechseln: (k: Kind, zu: string) => Promise<void>;
  nachricht: (text: string) => Promise<void>;
  gezaehlt: (z: Zaehlung) => void;
  meldungen: Meldung[];
  melden: (text: string, icon?: string) => void;
  /** Liste → Karte: dorthin fliegen */
  ziel: { chip: string; n: number } | null;
  zeige: (chip: string) => void;
  /** Aufgeklapptes Kind in der Liste (Antippen auf der Karte klappt es auf) */
  offen: string | null;
  setOffen: (chip: string | null) => void;
  sprache: number;
};

const Ctx = createContext<Wert | null>(null);

export function SchuleProvider({ children }: { children: ReactNode }) {
  const { sitzung } = useSitzung();
  const aktiv = sitzung?.role === 'teacher' || sitzung?.role === 'private';
  const privat = sitzung?.role === 'private';
  const key = sitzung && aktiv ? `${sitzung.school}|${sitzung.name}|${sitzung.expiresAt}` : '';

  const [schule, setSchule] = useState<Schule | null>(null);
  const [gid, setGid] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, LivePos>>({});
  const [lehrer, setLehrer] = useState<LivePos | null>(null);
  const [andere, setAndere] = useState<Record<string, LivePos>>({});
  const [alarme, setAlarme] = useState<Alarm[]>([]);
  const [zaehlungen, setZaehlungen] = useState<Zaehlung[]>([]);
  const [meldungen, setMeldungen] = useState<Meldung[]>([]);
  const [ziel, setZiel] = useState<Wert['ziel']>(null);
  const [sprache, setSprache] = useState(0);
  const [offen, setOffen] = useState<string | null>(null);
  const [kartenBereit, setKartenBereit] = useState(false);
  const weg = useRef(new Map<string, number>());
  const meldungNr = useRef(0);
  const schuleRef = useRef<Schule | null>(null);
  schuleRef.current = schule;

  const melden = useCallback((text: string, icon?: string) => {
    const id = ++meldungNr.current;
    setMeldungen((m) => [...m.slice(-2), { id, text, icon }]);
    setTimeout(() => setMeldungen((m) => m.filter((x) => x.id !== id)), 4200);
  }, []);

  useEffect(() => (aktiv ? aufMeldung((text, o) => melden(text, o?.icon)) : undefined), [aktiv, melden]);
  useEffect(() => on('lang', () => setSprache((n) => n + 1)), []);

  // Anmeldung: Tobis Code einstellen, Pistennetz und Skischule laden
  useEffect(() => {
    setSchule(null);
    setGid(null);
    setLive({});
    setLehrer(null);
    setAndere({});
    setAlarme([]);
    setZaehlungen([]);
    weg.current.clear();
    if (!aktiv || !sitzung) return;
    config.serverUrl = appConfig.serverUrl;
    config.fakeData = sitzung.demo;
    config.hybrid = false;
    save('session', { ...sitzung, role: 'school', startedAt: Date.now() });
    let aus = false;
    loadSkimap().then(() => !aus && setKartenBereit(true)).catch(() => {});
    api
      .getSchool(sitzung.school)
      .then((s: Schule) => {
        if (aus || !s) return;
        // Privatlehrer: der Server legt je Ausleihe eine Gruppe an, die neueste mit Ausleihe nehmen
        const ids = Object.keys(s.groups);
        const g = sitzung.group && s.groups[sitzung.group] ? sitzung.group : ids.filter((id) => !privat || s.groups[id].loan).pop() || ids[0];
        setSchule(s);
        setGid(g || null);
      })
      .catch(() => {});
    return () => {
      aus = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kurs live: Lehrer, Kinder, andere Gruppen
  useEffect(() => {
    if (!schule || !gid) return;
    const stop = api.watchCourse(schule, gid, ({ teacher, kids, others }: { teacher: LivePos; kids: LivePos[]; others: Record<string, LivePos> }) => {
      const radius = schuleRef.current?.groups[gid]?.radius || 150;
      const tp: Pos = [teacher.lat, teacher.lng];
      let neuWeg = false;
      for (const p of kids) {
        const draussen = abstand([p.lat, p.lng], tp) > radius;
        if (draussen && !weg.current.has(p.chip)) weg.current.set(p.chip, Date.now());
        if (!draussen) weg.current.delete(p.chip);
        const seit = weg.current.get(p.chip);
        if (seit && Date.now() - seit > WEG_NACH_S * 1000 && Date.now() - seit < WEG_NACH_S * 1000 + 2500) neuWeg = true;
      }
      if (neuWeg) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setLehrer(teacher);
      setAndere(others || {});
      setLive((alt) => {
        const n = { ...alt };
        for (const p of kids) n[p.chip] = p;
        return n;
      });
    });
    return () => stop?.();
  }, [schule?.id, gid]); // eslint-disable-line react-hooks/exhaustive-deps

  // SOS und Suchaufträge der eigenen Kinder
  useEffect(() => {
    if (!schule || !gid) return;
    const stop = api.watchAlarms(({ alarms }: { alarms: Alarm[] }) => {
      const chips = new Set((schuleRef.current?.groups[gid]?.kids || []).map((k) => k.chip));
      setAlarme((alarms || []).filter((a) => chips.has(a.chip) && a.status !== 'done'));
    });
    return () => stop?.();
  }, [schule?.id, gid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kinderliste live: Gruppenwechsel, neue Schüler, zurückgegebene Chips
  useEffect(() => {
    if (!schule || !gid) return;
    const stop = api.watchSchool(schule.id, (frisch: Schule | null) => {
      const g = frisch?.groups[gid];
      if (!frisch || !g) return;
      const vorher = schuleRef.current?.groups[gid]?.kids || [];
      const vor = new Set(vorher.map((k) => k.student));
      const nach = new Set(g.kids.map((k) => k.student));
      const neu = g.kids.filter((k) => !vor.has(k.student));
      const fort = vorher.filter((k) => !nach.has(k.student));
      setSchule({ ...frisch, id: frisch.id || schule.id });
      if (neu.length) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        melden(t('school.joined', { names: neu.map((k) => k.name).join(', ') }), 'person.2.fill');
      }
      if (fort.length) {
        for (const k of fort) weg.current.delete(k.chip);
        setLive((alt) => {
          const n = { ...alt };
          for (const k of fort) delete n[k.chip];
          return n;
        });
        if (!privat) {
          const zu = fort.map((k) => Object.values(frisch.groups).find((x) => x.kids.some((y) => y.student === k.student))?.name).filter(Boolean)[0];
          melden(t('school.left', { names: fort.map((k) => k.name).join(', '), group: zu || '–' }), 'person.2.fill');
        }
      }
    });
    return () => stop?.();
  }, [schule?.id, gid]); // eslint-disable-line react-hooks/exhaustive-deps

  const gruppe = schule && gid ? schule.groups[gid] : null;
  const kinder = useMemo(() => gruppe?.kids || [], [gruppe]);

  const istWeg = useCallback((chip: string) => {
    const seit = weg.current.get(chip);
    return !!seit && Date.now() - seit > WEG_NACH_S * 1000;
  }, []);
  const abstandZu = useCallback(
    (chip: string) => {
      const p = live[chip];
      return p && lehrer ? abstand([p.lat, p.lng], [lehrer.lat, lehrer.lng]) : null;
    },
    [live, lehrer],
  );
  const wo = useCallback((p?: LivePos | null) => (p && kartenBereit ? chipOrt(p) || t('ops.offPiste') : '–'), [kartenBereit]);

  const anpiepsen = useCallback(
    async (ks: Kind[]) => {
      await api.signalChips(ks.map((k) => k.chip));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      melden(ks.length > 1 ? t('school.beeped.many', { n: ks.length }) : t('school.beeped', { name: ks[0].name }), 'iphone.radiowaves.left.and.right');
    },
    [melden],
  );
  const alleSammeln = useCallback(async () => {
    await api.signalChips(kinder.map((k) => k.chip));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    melden(t('school.gathered'), 'iphone.radiowaves.left.and.right');
  }, [kinder, melden]);

  const sucheAnfragen = useCallback(
    async (k: Kind) => {
      const p = live[k.chip];
      if (!p || !gruppe || !schule || !sitzung) return;
      await api.requestSearch({
        chip: k.chip, name: k.name, pos: [p.lat, p.lng], by: `${sitzung.name} (${gruppe.name})`,
        phone: gruppe.phone || schule.phone, battery: p.battery,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('school.search.sent'), 'magnifyingglass');
    },
    [live, gruppe, schule, sitzung, melden],
  );

  const wechseln = useCallback(
    async (k: Kind, zu: string) => {
      if (!k.student || !schule) return;
      const r = await api.moveStudent(k.student, zu);
      if (!r.ok) {
        melden(r.error || t('error.generic'), 'exclamationmark.triangle.fill');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('school.moved', { name: k.name, group: schule.groups[zu]?.name || zu }), 'checkmark');
      // Test-Codes: Tobis Code meldet die Änderung über ein Ereignis, echte Server erst beim nächsten Laden
      if (!config.fakeData) api.getSchool(schule.id).then((s: Schule) => s && setSchule(s)).catch(() => {});
    },
    [schule, melden],
  );

  const nachricht = useCallback(
    async (text: string) => {
      if (!gid || !gruppe || !sitzung) return;
      await api.messageParents(gid, text, `${sitzung.name} (${gruppe.name})`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      melden(t('school.msg.sent', { n: kinder.length }), 'message.fill');
    },
    [gid, gruppe, sitzung, kinder.length, melden],
  );

  const gezaehlt = useCallback((z: Zaehlung) => setZaehlungen((a) => [...a, z]), []);
  const zeige = useCallback((chip: string) => setZiel((z) => ({ chip, n: (z?.n || 0) + 1 })), []);

  const wert = useMemo<Wert>(
    () => ({
      aktiv, privat, schule, gid, gruppe, kinder, live, lehrer, andere, alarme, zaehlungen, istWeg, abstandZu, wo,
      anpiepsen, alleSammeln, sucheAnfragen, wechseln, nachricht, gezaehlt, meldungen, melden, ziel, zeige, offen, setOffen, sprache,
    }),
    [aktiv, privat, schule, gid, gruppe, kinder, live, lehrer, andere, alarme, zaehlungen, istWeg, abstandZu, wo,
      anpiepsen, alleSammeln, sucheAnfragen, wechseln, nachricht, gezaehlt, meldungen, melden, ziel, zeige, offen, sprache],
  );
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useSchule() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSchule außerhalb von SchuleProvider');
  return v;
}
