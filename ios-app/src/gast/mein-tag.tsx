// „Mein Tag“: vor dem Start eine Einladung, während der Fahrt die Live-Werte mit Höhenprofil, Farben,
// Abzeichen, Challenges, Vergleich, Entdecker, Hüttenpass und Abfahrten. Am Ende die Übersicht.
// Die Zahlen rechnet Tobis Code (src/kern/gast/), hier wird nur gezeichnet.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Polygon, Polyline, Stop } from 'react-native-svg';

import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import { useGast } from './gast';
import { Aufnahme } from './karte-gast';
import {
  ABZEICHEN, CHALLENGES, FAMILIEN_ZIEL, VERGLEICHE, abstand, config, dauer, gruppenAbfahrten, heuteUm, jetzt, strecke, t, zahl,
  type Tag,
} from './kern';

const DIFF_FARBE: Record<string, string> = { easy: '#1f66d1', intermediate: '#d7263d', advanced: '#15191e', freeride: '#f08a24' };
const CH_SYMBOL: Record<string, SFSymbol> = {
  piste: 'figure.skiing.downhill', arrowDown: 'arrow.down', layers: 'square.3.layers.3d', gondola: 'cablecar.fill',
  hut: 'house.fill', mountain: 'mountain.2.fill', flag: 'flag.fill',
};

export function pisteName(p: any) {
  if (p.name && p.ref) return `${p.ref} ${p.name}`;
  return p.name || (p.ref ? `Piste ${p.ref}` : t(`piste.unnamed.${p.diff}`));
}

/** Die ganze Ansicht, scrollbar. Im Tab mit großem Titel, im Blatt ohne. */
export function MeinTag({ imBlatt = false }: { imBlatt?: boolean }) {
  const g = useGast();
  const insets = useSafeAreaInsets();
  const d = g.tag;
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: farbe.flaeche }}
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 90, paddingTop: imBlatt ? 22 : 8 }}
    >
      {imBlatt ? <Text style={styles.blattTitel}>{t('tab.day')}</Text> : null}
      {d.status === 'idle' ? <Einladung /> : d.status === 'running' ? <Live /> : <Uebersicht />}
    </ScrollView>
  );
}

function LifteSchliessen() {
  const links = Math.floor((+heuteUm(config.resort.liftsClose) - +jetzt()) / 60000) * 60;
  if (links <= 0) return null;
  return <Text style={styles.leise}>{t('day.liftsLeft', { time: dauer(links) })}</Text>;
}

function Einladung() {
  const { tagStarten } = useGast();
  const schritt = (sym: SFSymbol, titel: string, text: string, ende = false) => (
    <View style={styles.schritt}>
      <View style={[styles.schrittSymbol, ende && { backgroundColor: farbe.nacht }]}>
        <SymbolView name={sym} size={16} tintColor="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.schrittTitel}>{titel}</Text>
        <Text style={styles.schrittText}>{text}</Text>
      </View>
    </View>
  );
  return (
    <>
      <Animated.View entering={FadeInDown.springify().damping(18)} style={[styles.karte, styles.held]}>
        <Text style={styles.heldTitel}>{t('day.title')}</Text>
        <Text style={styles.heldText}>{t('day.lead')}</Text>
        <Druck onPress={tagStarten} haptik="mittel" style={styles.start}>
          <SymbolView name="play.fill" size={18} tintColor="#fff" />
          <Text style={styles.startText}>{t('day.start')}</Text>
        </Druck>
        <LifteSchliessen />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(80).springify().damping(18)} style={[styles.karte, { gap: 14 }]}>
        {schritt('play.fill', t('day.step1'), t('day.step1Text'))}
        {schritt('figure.skiing.downhill', t('day.step2'), t('day.step2Text'))}
        {schritt('stop.fill', t('day.step3'), t('day.step3Text'), true)}
      </Animated.View>
    </>
  );
}

function Live() {
  const g = useGast();
  const d = g.tag;
  const ich = g.ich;
  const taetigkeit = (() => {
    if (!ich || !g.skimap) return t('day.standing');
    if (ich.kind === 'lift' && ich.ref != null) return ich.speed > 0.5 ? t('day.onLift', { name: g.skimap.lifts[ich.ref].name }) : t('day.waiting');
    if (ich.kind === 'piste' && ich.ref != null && ich.speed > 0.5) return t('day.onPiste', { name: pisteName(g.skimap.pistes[ich.ref]) });
    return t('day.standing');
  })();

  const beenden = () =>
    Alert.alert(t('day.stop.title'), t('day.stop.short'), [
      { text: t('day.stop.keep'), style: 'cancel' },
      { text: t('day.stop'), style: 'destructive', onPress: g.tagBeenden },
    ]);

  return (
    <>
      <View style={[styles.karte, styles.panel]}>
        <View style={styles.rec}>
          <Aufnahme />
          <Text style={styles.recText}>{t('day.started')}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Gross label={t('day.runs')} wert={String(d.runs.length)} />
          <Gross label={t('day.descent')} wert={zahl(d.descent)} einheit="m" />
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Klein label={t('day.km')} wert={zahl(d.km, 1)} einheit="km" />
          <Klein label={t('day.lifts')} wert={String(d.lifts)} />
          <Klein label={t('day.time')} wert={dauer(d.elapsed || 0)} />
        </View>
        <View style={styles.jetzt}>
          <Text style={styles.jetztWas} numberOfLines={1}>{taetigkeit}</Text>
          <Text style={styles.jetztZahl}>
            {[ich ? `${Math.round(ich.speed * 3.6)} km/h` : null, ich?.alt ? `${zahl(ich.alt)} m` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      <Karte titel={t('day.profile')}>
        <Hoehenprofil punkte={d.points} />
      </Karte>
      <Farben tag={d} />
      {d.badges.length ? (
        <Karte titel={t('day.badges')}>
          <Abzeichen tag={d} nurErreicht />
        </Karte>
      ) : null}
      <Challenges tag={d} />
      <Vergleich tag={d} />
      {g.gruppe ? <Familie tag={d} /> : null}
      <Entdecker tag={d} />
      <Huettenpass tag={d} />
      {d.runs.length ? (
        <Karte titel={t('day.runList')}>
          <Abfahrten tag={d} grenze={5} />
        </Karte>
      ) : null}

      <Druck onPress={beenden} style={[styles.karte, styles.stopp]}>
        <View style={styles.stoppSymbol}>
          <SymbolView name="stop.fill" size={16} tintColor="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.schrittTitel}>{t('day.stop')}</Text>
          <Text style={styles.schrittText}>{t('day.stopWhere')}</Text>
        </View>
        <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
      </Druck>
      <LifteSchliessen />
    </>
  );
}

function Uebersicht() {
  const g = useGast();
  const d = g.tag;
  const von = d.startedAt ? new Date(d.startedAt).toTimeString().slice(0, 5) : '–';
  const bis = d.endedAt ? new Date(d.endedAt).toTimeString().slice(0, 5) : '–';
  return (
    <>
      <View style={[styles.karte, styles.ende]}>
        <Text style={styles.endeKlein}>{`${t('day.recap')} · ${von}–${bis}`}</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Gross label={t('day.runs')} wert={String(d.runs.length)} hell />
          <Gross label={t('day.descent')} wert={zahl(d.descent)} einheit="m" hell />
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Klein label={t('day.km')} wert={zahl(d.km, 1)} einheit="km" hell />
          <Klein label={t('day.lifts')} wert={String(d.lifts)} hell />
          <Klein label={t('day.maxAlt')} wert={zahl(d.maxAlt)} einheit="m" hell />
        </View>
        <Hoehenprofil punkte={d.points} dunkel />
      </View>
      <Farben tag={d} />
      <Karte titel={t('day.badges')}>
        <Abzeichen tag={d} />
      </Karte>
      {d.runs.length ? (
        <Karte titel={t('day.runList')}>
          <Abfahrten tag={d} />
        </Karte>
      ) : null}
      {config.fakeData ? (
        <Druck onPress={() => { g.tagNeu(); g.tagStarten(); }} style={styles.start}>
          <SymbolView name="arrow.clockwise" size={17} tintColor="#fff" />
          <Text style={styles.startText}>{t('day.again')}</Text>
        </Druck>
      ) : null}
    </>
  );
}

function Karte({ titel, rechts, children }: { titel: string; rechts?: string; children: React.ReactNode }) {
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={styles.karte}>
      <View style={styles.karteKopf}>
        <Text style={styles.karteTitel}>{titel}</Text>
        {rechts ? <Text style={styles.karteRechts}>{rechts}</Text> : null}
      </View>
      {children}
    </Animated.View>
  );
}

function Gross({ label, wert, einheit, hell }: { label: string; wert: string; einheit?: string; hell?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.grossWert, hell && { color: '#fff' }]}>
        {wert}
        {einheit ? <Text style={[styles.grossEinheit, hell && { color: 'rgba(255,255,255,0.7)' }]}> {einheit}</Text> : null}
      </Text>
      <Text style={[styles.label, hell && { color: 'rgba(255,255,255,0.7)' }]}>{label}</Text>
    </View>
  );
}

function Klein({ label, wert, einheit, hell }: { label: string; wert: string; einheit?: string; hell?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.kleinWert, hell && { color: '#fff' }]}>
        {wert}
        {einheit ? <Text style={styles.kleinEinheit}> {einheit}</Text> : null}
      </Text>
      <Text style={[styles.label, hell && { color: 'rgba(255,255,255,0.7)' }]}>{label}</Text>
    </View>
  );
}

function Hoehenprofil({ punkte, dunkel = false }: { punkte: Tag['points']; dunkel?: boolean }) {
  const daten = useMemo(() => {
    const pts = punkte.filter((p) => p.alt);
    if (pts.length < 3) return null;
    const schritt = Math.max(1, Math.floor(pts.length / 160));
    const probe = pts.filter((_, i) => i % schritt === 0);
    const min = Math.min(...probe.map((p) => p.alt!));
    const max = Math.max(...probe.map((p) => p.alt!));
    const W = 300;
    const H = 80;
    const span = Math.max(50, max - min);
    const linie = probe.map((p, i) => `${((i / (probe.length - 1)) * W).toFixed(1)},${(4 + (1 - (p.alt! - min) / span) * (H - 8)).toFixed(1)}`).join(' ');
    return { linie, min, max, W, H };
  }, [punkte.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!daten) return <Text style={styles.leise}>{t('day.noProfile')}</Text>;
  const c = dunkel ? '#5b8cff' : farbe.blau;
  return (
    <View>
      <Svg width="100%" height={daten.H} viewBox={`0 0 ${daten.W} ${daten.H}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="hp" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c} stopOpacity={0.45} />
            <Stop offset="1" stopColor={c} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Polygon points={`0,${daten.H} ${daten.linie} ${daten.W},${daten.H}`} fill="url(#hp)" />
        <Polyline points={daten.linie} fill="none" stroke={dunkel ? '#fff' : farbe.text} strokeWidth={1.6} strokeLinejoin="round" />
      </Svg>
      <View style={styles.profilFuss}>
        <Text style={[styles.leise, dunkel && { color: 'rgba(255,255,255,0.7)' }]}>↑ {zahl(daten.max)} m</Text>
        <Text style={[styles.leise, dunkel && { color: 'rgba(255,255,255,0.7)' }]}>↓ {zahl(daten.min)} m</Text>
      </View>
    </View>
  );
}

function Farben({ tag }: { tag: Tag }) {
  const teile = (['easy', 'intermediate', 'advanced', 'freeride'] as const).map((k) => [k, tag.kmByDiff[k] || 0] as const).filter(([, km]) => km > 0.01);
  if (!teile.length) return null;
  return (
    <Karte titel={t('day.byColor')}>
      <View style={styles.farbBalken}>
        {teile.map(([k, km]) => (
          <View key={k} style={{ flex: km, backgroundColor: DIFF_FARBE[k] }} />
        ))}
      </View>
      <View style={{ gap: 6, marginTop: 4 }}>
        {teile.map(([k, km]) => (
          <View key={k} style={styles.legende}>
            <View style={[styles.punkt, { backgroundColor: DIFF_FARBE[k] }]} />
            <Text style={[styles.schrittText, { flex: 1 }]}>{t(`diff.${k}`)}</Text>
            <Text style={styles.wertKlein}>{zahl(km, 1)} km</Text>
          </View>
        ))}
      </View>
    </Karte>
  );
}

function Abzeichen({ tag, nurErreicht = false }: { tag: Tag; nurErreicht?: boolean }) {
  const liste = nurErreicht ? ABZEICHEN.filter((b) => tag.badges.includes(b.id)) : ABZEICHEN;
  return (
    <View style={styles.abzeichen}>
      {liste.map((b) => {
        const da = tag.badges.includes(b.id);
        return (
          <Animated.View key={b.id} entering={FadeInDown.springify()} style={[styles.abz, !da && { opacity: 0.45 }]}>
            <View style={[styles.abzSymbol, { backgroundColor: da ? farbe.gelb : farbe.linie }]}>
              <SymbolView name="trophy.fill" size={15} tintColor={da ? farbe.nacht : farbe.text3} />
            </View>
            <Text style={styles.abzText}>{t(`badge.${b.id}`)}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Balken({ f, farbeWert = farbe.orange }: { f: number; farbeWert?: string }) {
  return (
    <View style={styles.balken}>
      <Animated.View layout={LinearTransition} style={[styles.balkenFuell, { width: `${Math.round(Math.min(1, f) * 100)}%`, backgroundColor: farbeWert }]} />
    </View>
  );
}

function Challenges({ tag }: { tag: Tag }) {
  const offen = CHALLENGES.map((c) => ({ c, v: Math.min(c.value(tag), c.goal) })).sort((a, b) => b.v / b.c.goal - a.v / a.c.goal);
  const fertig = offen.filter((x) => x.v >= x.c.goal).length;
  return (
    <Karte titel={t('ch.title')} rechts={`${fertig}/${CHALLENGES.length}`}>
      <View style={{ gap: 12 }}>
        {offen.map(({ c, v }) => {
          const da = v >= c.goal;
          return (
            <Animated.View key={c.id} layout={LinearTransition.springify()} style={styles.ch}>
              <View style={[styles.chSymbol, da && { backgroundColor: farbe.gut }]}>
                <SymbolView name={da ? 'checkmark' : CH_SYMBOL[c.icon] || 'star.fill'} size={15} tintColor={da ? '#fff' : farbe.text2} weight="semibold" />
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={[styles.chName, da && { color: farbe.text3 }]}>{t(`ch.${c.id}`)}</Text>
                {!c.single ? <Balken f={v / c.goal} farbeWert={da ? farbe.gut : farbe.orange} /> : null}
              </View>
              {!c.single ? (
                <Text style={styles.wertKlein}>
                  {zahl(v)}
                  <Text style={styles.leise}>{` / ${zahl(c.goal)}${c.unit ? ` ${c.unit}` : ''}`}</Text>
                </Text>
              ) : null}
            </Animated.View>
          );
        })}
      </View>
    </Karte>
  );
}

function Vergleich({ tag }: { tag: Tag }) {
  const m = tag.descent;
  const erreicht = [...VERGLEICHE].reverse().find(([, h]) => m >= h);
  const naechst = VERGLEICHE.find(([, h]) => m < h);
  const mal = erreicht ? Math.floor(m / erreicht[1]) : 0;
  return (
    <View style={[styles.karte, { gap: 10 }]}>
      <Text style={styles.vergleich}>{erreicht ? t('cmp.done', { n: mal, name: erreicht[0] }) : t('cmp.start')}</Text>
      {naechst ? (
        <>
          <Balken f={m / naechst[1]} farbeWert={farbe.blau} />
          <Text style={styles.leise}>{t('cmp.next', { m: zahl(Math.ceil(naechst[1] - m)), name: naechst[0] })}</Text>
        </>
      ) : null}
    </View>
  );
}

function Familie({ tag }: { tag: Tag }) {
  const n = gruppenAbfahrten(tag);
  return (
    <Karte titel={t('fam.title')} rechts={`${Math.min(n, FAMILIEN_ZIEL)}/${FAMILIEN_ZIEL}`}>
      <Balken f={n / FAMILIEN_ZIEL} farbeWert={farbe.blau} />
      <Text style={styles.leise}>{t(n >= FAMILIEN_ZIEL ? 'fam.done' : 'fam.text')}</Text>
    </Karte>
  );
}

function Entdecker({ tag }: { tag: Tag }) {
  const { skimap } = useGast();
  if (!skimap) return null;
  const n = Object.keys(tag.liftsUsed).length;
  const alle = skimap.lifts.length;
  return (
    <Karte titel={t('exp.title')} rechts={`${Math.round((n / alle) * 100)} %`}>
      <Balken f={n / alle} farbeWert={farbe.gut} />
      <Text style={styles.leise}>{t('exp.text', { n, total: alle })}</Text>
    </Karte>
  );
}

function Huettenpass({ tag }: { tag: Tag }) {
  const { skimap, ich } = useGast();
  if (!skimap) return null;
  const besucht = (tag.huts || []).map((name: string) => skimap.huts.find((x: any) => x.name === name)).filter(Boolean);
  const pos: [number, number] | null = ich ? [ich.lat, ich.lng] : null;
  const naechste = pos
    ? skimap.huts.filter((x: any) => !besucht.includes(x)).sort((a: any, b: any) => abstand(pos, a.pos) - abstand(pos, b.pos))[0]
    : null;
  const plaetze = [...besucht.slice(-3)];
  while (plaetze.length < 3) plaetze.push(null);
  return (
    <Karte titel={t('pass.title')}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {plaetze.map((h: any, i: number) => (
          <View key={i} style={[styles.stempel, h && styles.stempelDa]}>
            <SymbolView name="house.fill" size={20} tintColor={h ? farbe.orange : farbe.text3} />
            {h ? <Text style={styles.stempelText} numberOfLines={2}>{h.name}</Text> : null}
          </View>
        ))}
      </View>
      {naechste && pos ? (
        <View style={styles.naechste}>
          <SymbolView name="mappin.circle.fill" size={22} tintColor={farbe.orange} />
          <View style={{ flex: 1 }}>
            <Text style={styles.schrittTitel}>{naechste.name}</Text>
            <Text style={styles.schrittText}>{t('pass.next', { dist: strecke(abstand(pos, naechste.pos)) })}</Text>
          </View>
        </View>
      ) : null}
    </Karte>
  );
}

function Abfahrten({ tag, grenze = Infinity }: { tag: Tag; grenze?: number }) {
  const liste = tag.runs.map((r, i) => ({ ...r, n: i + 1 })).reverse().slice(0, grenze);
  return (
    <View style={{ gap: 10 }}>
      {liste.map((r) => (
        <Animated.View key={r.n} entering={FadeInDown.springify()} layout={LinearTransition} style={styles.lauf}>
          <View style={styles.laufNr}>
            <Text style={styles.laufNrText}>{r.n}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.schrittTitel} numberOfLines={1}>{r.pistes.slice(0, 2).join(', ') || t('day.run')}</Text>
            <Text style={styles.schrittText}>
              {`${zahl(r.dist / 1000, 1)} km`}
              {r.endTime ? `, ${dauer((r.endTime - r.startTime) / 1000)}` : `, ${t('day.runNow')}`}
            </Text>
          </View>
          <Text style={styles.wertKlein}>
            {zahl(r.drop)}
            <Text style={styles.leise}> hm</Text>
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** Für die Kartenansicht in „Familie & Gruppe“: Blatt mit Mein Tag */
export function zuMeinTag() {
  router.push('/mein-tag');
}

const styles = StyleSheet.create({
  blattTitel: { fontFamily: schrift.titel, fontSize: 28, color: farbe.text, letterSpacing: -0.4 },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 16, gap: 10, ...schattenKarte },
  karteKopf: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  karteTitel: { fontFamily: schrift.halbfett, fontSize: 17, color: farbe.text },
  karteRechts: { fontSize: 15, fontWeight: '700', color: farbe.text2, fontVariant: ['tabular-nums'] },
  held: { backgroundColor: farbe.nacht, padding: 20, gap: 12 },
  heldTitel: { fontFamily: schrift.titel, fontSize: 28, color: '#fff', letterSpacing: -0.4 },
  heldText: { fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.8)' },
  start: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 18, backgroundColor: farbe.orange, marginTop: 4 },
  startText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  leise: { fontSize: 13, color: farbe.text3 },
  schritt: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  schrittSymbol: { width: 34, height: 34, borderRadius: 11, backgroundColor: farbe.orange, alignItems: 'center', justifyContent: 'center' },
  schrittTitel: { fontSize: 16, fontWeight: '700', color: farbe.text },
  schrittText: { fontSize: 14, color: farbe.text2, lineHeight: 19 },
  panel: { gap: 14 },
  rec: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recText: { fontSize: 13, fontWeight: '800', color: farbe.sos, textTransform: 'uppercase', letterSpacing: 0.6 },
  grossWert: { fontFamily: schrift.titel, fontSize: 40, color: farbe.text, fontVariant: ['tabular-nums'], letterSpacing: -1 },
  grossEinheit: { fontSize: 18, fontFamily: schrift.halbfett, color: farbe.text2 },
  kleinWert: { fontSize: 20, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  kleinEinheit: { fontSize: 13, fontWeight: '600', color: farbe.text3 },
  label: { fontSize: 13, color: farbe.text3, marginTop: 1 },
  jetzt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  jetztWas: { flex: 1, fontSize: 15, fontWeight: '700', color: farbe.text },
  jetztZahl: { fontSize: 14, color: farbe.text2, fontVariant: ['tabular-nums'] },
  profilFuss: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  farbBalken: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 },
  legende: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  punkt: { width: 10, height: 10, borderRadius: 5 },
  wertKlein: { fontSize: 15, fontWeight: '700', color: farbe.text, fontVariant: ['tabular-nums'] },
  abzeichen: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  abz: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: farbe.flaeche, borderRadius: 14, paddingRight: 10, padding: 4 },
  abzSymbol: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  abzText: { fontSize: 13, fontWeight: '600', color: farbe.text },
  balken: { height: 7, borderRadius: 4, backgroundColor: farbe.linie, overflow: 'hidden' },
  balkenFuell: { height: '100%', borderRadius: 4 },
  ch: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chSymbol: { width: 32, height: 32, borderRadius: 11, backgroundColor: farbe.flaeche, alignItems: 'center', justifyContent: 'center' },
  chName: { fontSize: 15, fontWeight: '600', color: farbe.text },
  vergleich: { fontFamily: schrift.halbfett, fontSize: 18, lineHeight: 24, color: farbe.text },
  stempel: { flex: 1, aspectRatio: 1, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: farbe.linie, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6 },
  stempelDa: { borderStyle: 'solid', borderColor: farbe.orange, backgroundColor: '#fff4ee' },
  stempelText: { fontSize: 11, fontWeight: '700', color: farbe.text, textAlign: 'center' },
  naechste: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: farbe.flaeche, borderRadius: 16, padding: 12 },
  lauf: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  laufNr: { width: 30, height: 30, borderRadius: 15, backgroundColor: farbe.flaeche, alignItems: 'center', justifyContent: 'center' },
  laufNrText: { fontWeight: '800', color: farbe.text2, fontVariant: ['tabular-nums'] },
  stopp: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stoppSymbol: { width: 34, height: 34, borderRadius: 11, backgroundColor: farbe.nacht, alignItems: 'center', justifyContent: 'center' },
  ende: { backgroundColor: farbe.nacht, gap: 14 },
  endeKlein: { color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: '600' },
});
