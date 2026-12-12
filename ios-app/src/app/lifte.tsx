// Lift- und Pistenstatus als Blatt: oben Lifte | Pisten, darunter Alle / Offen / Zu,
// Lifte nach Sektor und Liftnummer wie auf dem KitzSki-Pistenplan, Pisten nach Gebiet und Nummer.

import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { useGast } from '@/gast/gast';
import { dauer, heuteUm, isRunning, jetzt, liftList, liftState, pisteList, pisteState, strecke, t, uhr } from '@/gast/kern';
import { pisteName } from '@/gast/mein-tag';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';

const SEKTOREN: Record<string, string> = {
  A: 'Hahnenkamm',
  B: 'Fleckalm · Ehrenbachhöhe',
  C: 'Steinbergkogel',
  D: 'Pengelstein · Aschau',
  E: 'Gaisberg · Reith',
  F: 'Jochberg · Wagstätt',
  G: 'Resterhöhe · Pass Thurn',
  H: 'Kitzbüheler Horn',
};
const DIFF_FARBE: Record<string, string> = { easy: '#1f66d1', intermediate: '#d7263d', advanced: '#15191e', expert: '#15191e', freeride: '#f08a24' };
type Filter = 'all' | 'open' | 'closed';

const sektor = (l: any) => {
  const b = String(l.code || '').charAt(0).toUpperCase();
  return SEKTOREN[b] ? b : null;
};

export default function Lifte() {
  const g = useGast();
  const [art, setArt] = useState<'lifts' | 'pistes'>('lifts');
  const [filter, setFilter] = useState<Filter>('all');

  const lifte = useMemo(
    () => (g.skimap ? [...new Map(liftList(g.skimap).map((x) => [x.lift.code || x.lift.name + x.area, x])).values()] : []),
    [g.skimap],
  );
  const pisten = useMemo(() => (g.skimap ? pisteList(g.skimap) : []), [g.skimap]);

  const umschalter = (
    <View style={styles.seg}>
      {(['lifts', 'pistes'] as const).map((m) => (
        <Druck key={m} haptik="auswahl" onPress={() => { setArt(m); setFilter('all'); }} style={[styles.segKnopf, art === m && styles.segAn]}>
          <SymbolView name={m === 'lifts' ? 'cablecar.fill' : 'figure.skiing.downhill'} size={15} tintColor={art === m ? farbe.text : farbe.text3} />
          <Text style={[styles.segText, art === m && { color: farbe.text }]}>{t(`status.${m}`)}</Text>
        </Druck>
      ))}
    </View>
  );

  const filterReihe = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['all', 'open', 'closed'] as Filter[]).map((f) => (
        <Druck key={f} haptik="auswahl" onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipAn]}>
          <Text style={[styles.chipText, filter === f && { color: '#fff' }]}>{t(`lifts.filter.${f}`)}</Text>
        </Druck>
      ))}
    </View>
  );

  let inhalt: React.ReactNode;
  if (art === 'lifts') {
    if (!g.liftStatus) inhalt = <Leer text={t('lifts.unavailable')} />;
    else {
      const n = jetzt();
      const zeilen = lifte.map((x) => ({ ...x, s: liftState(g.liftStatus, x.lift.name, n) }));
      const laufen = zeilen.filter((r) => isRunning(r.s)).length;
      const sichtbar = zeilen.filter((r) => filter === 'all' || (filter === 'open' ? isRunning(r.s) : !isRunning(r.s)));
      inhalt = (
        <>
          <Kopf titel={t('lifts.title')} unter={t('lifts.updated', { time: uhr(new Date(g.liftStatus.updatedAt)) })} offen={laufen} alle={zeilen.length} />
          {filterReihe}
          {[...Object.keys(SEKTOREN), null].map((b) => {
            const liste = sichtbar
              .filter((r) => sektor(r.lift) === b)
              .sort((x, y) => String(x.lift.code || 'ZZ').localeCompare(String(y.lift.code || 'ZZ'), 'de', { numeric: true }) || x.lift.name.localeCompare(y.lift.name, 'de'));
            if (!liste.length) return null;
            return (
              <Animated.View key={b ?? 'x'} layout={LinearTransition.springify().damping(20)} entering={FadeIn} style={styles.karte}>
                <Text style={styles.karteTitel}>{b ? SEKTOREN[b] : t('lifts.other')}</Text>
                {liste.map((r) => (
                  <View key={r.lift.code || r.lift.name} style={styles.zeile}>
                    <View style={styles.code}>
                      {r.lift.code ? <Text style={styles.codeText}>{r.lift.code}</Text> : <SymbolView name="cablecar.fill" size={14} tintColor="#fff" />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{r.lift.name}</Text>
                      <Text style={styles.leise}>{`${r.lift.typeName} · ${r.s.open}–${r.s.close}`}</Text>
                    </View>
                    <Zustand s={r.s} />
                  </View>
                ))}
              </Animated.View>
            );
          })}
          <Text style={[styles.leise, { textAlign: 'center' }]}>{t('lifts.source')}</Text>
        </>
      );
    }
  } else if (!g.pisteStatus) inhalt = <Leer text={t('pistes.unavailable')} />;
  else {
    const zeilen = pisten.map((x) => ({ ...x, s: pisteState(g.pisteStatus, x.piste) }));
    const offen = zeilen.filter((r) => r.s.open).length;
    const sichtbar = zeilen.filter((r) => filter === 'all' || (filter === 'open' ? r.s.open : !r.s.open));
    inhalt = (
      <>
        <Kopf titel={t('pistes.title')} unter={t('pistes.groomed', { time: g.pisteStatus.groomedAt || '–' })} offen={offen} alle={zeilen.length} />
        {filterReihe}
        {(g.skimap?.areas || []).map((gebiet: string, a: number) => {
          const liste = sichtbar
            .filter((r) => r.area === a)
            .sort((x, y) => (parseInt(x.piste.ref, 10) || 999) - (parseInt(y.piste.ref, 10) || 999) || String(x.piste.ref || x.piste.name).localeCompare(String(y.piste.ref || y.piste.name), 'de', { numeric: true }));
          if (!liste.length) return null;
          return (
            <Animated.View key={gebiet} layout={LinearTransition.springify().damping(20)} entering={FadeIn} style={styles.karte}>
              <Text style={styles.karteTitel}>{gebiet}</Text>
              {liste.map((r, i) => {
                const halt = r.s.note === 'moguls' || r.s.note === 'icy' || r.s.note === 'route';
                const text = !r.s.open
                  ? r.s.reason ? t(`pistes.reason.${r.s.reason}`) : t('lifts.state.closed')
                  : r.s.note ? t(`pistes.note.${r.s.note}`) : t('pistes.groomedShort');
                return (
                  <View key={`${r.piste.name}${r.piste.ref}${i}`} style={styles.zeile}>
                    <View style={[styles.scheibe, { backgroundColor: DIFF_FARBE[r.piste.diff] || farbe.blau }]}>
                      <Text style={styles.codeText}>{r.piste.ref || ''}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{r.piste.name || pisteName(r.piste)}</Text>
                      <Text style={styles.leise}>{`${t(`diff.${r.piste.diff}`)} · ${strecke(r.len)}`}</Text>
                    </View>
                    <Text style={[styles.zustand, { color: !r.s.open ? farbe.sos : halt ? '#b7791f' : farbe.gut }]}>{text}</Text>
                  </View>
                );
              })}
            </Animated.View>
          );
        })}
        <Text style={[styles.leise, { textAlign: 'center' }]}>{t('lifts.source')}</Text>
      </>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: farbe.flaeche }} contentContainerStyle={{ padding: 14, paddingTop: 22, gap: 14, paddingBottom: 60 }}>
      {umschalter}
      {inhalt}
    </ScrollView>
  );
}

function Kopf({ titel, unter, offen, alle }: { titel: string; unter: string; offen: number; alle: number }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{titel}</Text>
          <Text style={styles.leise}>{unter}</Text>
        </View>
        <Text style={styles.zahl}>
          {offen}
          <Text style={styles.leise}>{` ${t('lifts.ofOpen', { n: alle })}`}</Text>
        </Text>
      </View>
      <View style={styles.meter}>
        <View style={[styles.meterFuell, { width: `${(offen / Math.max(1, alle)) * 100}%` }]} />
      </View>
    </View>
  );
}

function Zustand({ s }: { s: { state: string; close: string; open: string; reason?: string } }) {
  let text: string;
  if (s.state === 'closing') text = t('lifts.state.closing', { time: dauer((+heuteUm(s.close) - +jetzt()) / 1000) });
  else if (s.state === 'later') text = t('lifts.state.later', { time: s.open });
  else if (s.state === 'hold' || s.state === 'closed') text = s.reason ? t(`lifts.reason.${s.reason}`) : t(`lifts.state.${s.state}`);
  else text = t(`lifts.state.${s.state}`);
  const c = s.state === 'open' ? farbe.gut : s.state === 'closing' || s.state === 'hold' || s.state === 'later' ? '#b7791f' : farbe.sos;
  return <Text style={[styles.zustand, { color: c }]}>{text}</Text>;
}

function Leer({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 10, padding: 30 }}>
      <SymbolView name="cablecar" size={36} tintColor={farbe.text3} />
      <Text style={styles.leise}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', backgroundColor: 'rgba(11,18,38,0.07)', borderRadius: 14, padding: 3 },
  segKnopf: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 38, borderRadius: 11 },
  segAn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  segText: { fontSize: 15, fontWeight: '700', color: farbe.text3 },
  titel: { fontFamily: schrift.titel, fontSize: 26, color: farbe.text, letterSpacing: -0.3 },
  zahl: { fontFamily: schrift.titel, fontSize: 30, color: farbe.text, fontVariant: ['tabular-nums'] },
  meter: { height: 8, borderRadius: 4, backgroundColor: farbe.linie, overflow: 'hidden' },
  meterFuell: { height: '100%', backgroundColor: farbe.gut, borderRadius: 4 },
  chip: { paddingHorizontal: 16, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  chipAn: { backgroundColor: farbe.nacht },
  chipText: { fontSize: 14, fontWeight: '700', color: farbe.text },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 14, gap: 12, ...schattenKarte },
  karteTitel: { fontFamily: schrift.halbfett, fontSize: 16, color: farbe.text2 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  code: { minWidth: 36, height: 30, paddingHorizontal: 4, borderRadius: 9, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center' },
  scheibe: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  codeText: { color: '#fff', fontWeight: '800', fontSize: 12, fontVariant: ['tabular-nums'] },
  name: { fontSize: 15, fontWeight: '700', color: farbe.text },
  leise: { fontSize: 13, color: farbe.text3 },
  zustand: { fontSize: 13, fontWeight: '700', maxWidth: 110, textAlign: 'right' },
});
