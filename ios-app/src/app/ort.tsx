// Ein Ort als Blatt (Hütte, Lift, Piste, Parkplatz, Person): Foto oder Farbfläche mit Logo, geöffnet
// oder geschlossen, Fakten, Anrufen und Webseite, „Route anzeigen“ und für Gruppen „Hier treffen“.

import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAngemeldet } from '@/data/sitzung';
import { useGast } from '@/gast/gast';
import { abstand, config, heuteUm, isRunning, jetzt, liftState, pisteState, strecke, t, uhr, zahl } from '@/gast/kern';
import { DIFF_FARBE } from '@/gast/route-ansicht';
import { useRoute, type Ort } from '@/gast/route';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schattenKarte, schrift } from '@/theme';
import { openingState } from '@/kern/utils/hours.js';

const MEDIEN: Record<string, { website?: string; phone?: string; photo?: string; logo?: string }> = require('@/kern/data/skimap/media.json');
const BILDER = 'https://tobiass3.github.io/SKI-TAG/';
const ART_SYMBOL: Record<string, SFSymbol> = { hut: 'house.fill', lift: 'cablecar.fill', piste: 'figure.skiing.downhill', parking: 'parkingsign', person: 'person.fill' };
const ART_FARBE: Record<string, [string, string]> = {
  hut: ['#8a4b1f', '#e5450d'], lift: ['#0b1226', '#2f6dff'], parking: ['#1f66d1', '#5b8cff'], person: ['#2f6dff', '#16b46b'],
};

export default function OrtBlatt() {
  const { ort } = useRoute();
  if (!ort) return null;
  return <OrtKarte ort={ort} />;
}

function OrtKarte({ ort }: { ort: Ort }) {
  const s = useAngemeldet();
  const g = useGast();
  const r = useRoute();
  const m = MEDIEN[ort.name];
  const unter = ({ piste: () => t(`diff.${ort.diff}`), lift: () => ort.sub || '', parking: () => t('search.parking'), person: () => t('search.person') } as Record<string, () => string>)[ort.type]?.() ?? t('search.hut');
  const web = ort.hut?.website || ort.lift?.website || m?.website;
  const tel = ort.hut?.phone || m?.phone;
  const pos = g.ich ? ([g.ich.lat, g.ich.lng] as [number, number]) : null;

  const fakten: [SFSymbol, string][] = [];
  if (pos) fakten.push(['figure.walk', t('place.away', { dist: strecke(abstand(pos, ort.pos)) })]);
  const hoehe = ort.type === 'parking' ? null : ort.hut?.ele ?? (ort.node != null ? g.skimap?.ele?.[ort.node] : null);
  if (hoehe) fakten.push(['mountain.2.fill', `${zahl(hoehe)} m`]);
  if (ort.hut?.hours) fakten.push(['clock', ort.hut.hours]);
  const park = ort.parking;
  if (park) {
    if (park.fee != null) fakten.push(['parkingsign', t(park.fee ? 'park.fee' : 'park.free')]);
    fakten.push(['cablecar.fill', t('park.toStation', { dist: strecke(park.walk), name: park.station })]);
    if (park.kind && park.kind !== 'surface') fakten.push(['parkingsign', t(`park.kind.${park.kind}`)]);
    if (park.capacity) fakten.push(['person.2.fill', t('park.spaces', { n: park.capacity })]);
  }
  const plaetze = Number(ort.lift?.occupancy);
  if (plaetze) fakten.push(['person.2.fill', t(plaetze === 1 ? 'place.seat' : 'place.seats', { n: plaetze })]);
  const proStunde = Number(ort.lift?.capacity);
  if (proStunde) fakten.push(['gauge.with.dots.needle.67percent', t('place.perHour', { n: proStunde.toLocaleString('de-AT') })]);

  const zustand = ortZustand(ort, g.liftStatus, g.pisteStatus);
  const farben = ort.type === 'piste' ? ([DIFF_FARBE[ort.diff || 'easy'] || farbe.blau, '#0b1226'] as [string, string]) : ART_FARBE[ort.type] || ART_FARBE.lift;

  return (
    <ScrollView style={{ backgroundColor: farbe.flaeche }} contentContainerStyle={{ padding: 14, paddingTop: 22, gap: 12, paddingBottom: 50 }}>
      <View style={styles.titelbild}>
        {m?.photo ? (
          <Image source={{ uri: BILDER + m.photo }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <LinearGradient colors={farben} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        )}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} style={StyleSheet.absoluteFill} />
        <View style={styles.logo}>
          {m?.logo ? (
            <Image source={{ uri: BILDER + m.logo }} style={{ width: 40, height: 40 }} resizeMode="contain" />
          ) : ort.type === 'piste' && ort.ref ? (
            <Text style={[styles.ref, { color: DIFF_FARBE[ort.diff || 'easy'] }]}>{ort.ref}</Text>
          ) : (
            <SymbolView name={ART_SYMBOL[ort.type] || 'mappin'} size={24} tintColor={farbe.text} />
          )}
        </View>
        <View style={styles.titelText}>
          <Text style={styles.unter}>{unter}</Text>
          <Text style={styles.name}>{ort.name}</Text>
        </View>
      </View>

      {zustand ? (
        <View style={styles.zustand}>
          <View style={[styles.zustandPunkt, { backgroundColor: zustand.offen ? farbe.gut : farbe.sos }]} />
          <Text style={styles.zustandText}>{t(zustand.offen ? 'status.open' : 'status.closed')}</Text>
          {zustand.detail ? <Text style={styles.leise}>{zustand.detail}</Text> : null}
        </View>
      ) : null}

      {fakten.length ? (
        <View style={styles.karte}>
          {fakten.map(([sym, text], i) => (
            <View key={i} style={styles.fakt}>
              <SymbolView name={sym} size={16} tintColor={farbe.text2} />
              <Text style={styles.faktText}>{text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {tel || web ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {tel ? (
            <Druck onPress={() => Linking.openURL(`tel:${tel.replace(/[^\d+]/g, '')}`)} style={styles.aktion}>
              <SymbolView name="phone.fill" size={18} tintColor={farbe.gut} />
              <Text style={styles.aktionTitel}>{t('place.call')}</Text>
              <Text style={styles.leise} numberOfLines={1}>{tel}</Text>
            </Druck>
          ) : null}
          {web ? (
            <Druck onPress={() => Linking.openURL(web.startsWith('http') ? web : `https://${web}`)} style={styles.aktion}>
              <SymbolView name="globe" size={18} tintColor={farbe.blau} />
              <Text style={styles.aktionTitel}>{t('place.website')}</Text>
              <Text style={styles.leise} numberOfLines={1}>{web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</Text>
            </Druck>
          ) : null}
        </View>
      ) : null}

      <Druck
        haptik="mittel"
        onPress={() => {
          r.setZiel(ort);
          router.dismissAll();
          setTimeout(() => router.navigate('/route'), 50);
        }}
        style={styles.start}
      >
        <SymbolView name="point.topleft.down.to.point.bottomright.curvepath" size={18} tintColor="#fff" />
        <Text style={styles.startText}>{t('route.show')}</Text>
      </Druck>

      {s.group && (ort.type === 'hut' || ort.type === 'lift') && g.modus !== 'solo' ? <Treffen ort={ort} /> : null}
    </ScrollView>
  );
}

/** Geöffnet / Geschlossen – für Lift, Piste und Hütte (wie in der Browser-App) */
function ortZustand(ort: Ort, liftStatus: any, pisteStatus: any): { offen: boolean; detail?: string } | null {
  const n = jetzt();
  const lifteOffen = n >= heuteUm(config.resort.liftsOpen) && n < heuteUm(config.resort.liftsClose);
  if (ort.type === 'lift' && liftStatus) {
    const st = liftState(liftStatus, ort.lift?.name || ort.name, n);
    const warum = st.reason ? t(`lifts.reason.${st.reason}`) : undefined;
    if (isRunning(st)) return { offen: true, detail: t('status.until', { time: st.close }) };
    if (st.state === 'later') return { offen: false, detail: t('status.opensAt', { time: st.open }) };
    if (st.state === 'hold') return { offen: false, detail: warum || t('lifts.state.hold') };
    return { offen: false, detail: warum || t('status.today') };
  }
  if (ort.type === 'piste' && ort.piste) {
    const ps = pisteState(pisteStatus, ort.piste);
    if (!ps.open) return { offen: false, detail: ps.reason ? t(`pistes.reason.${ps.reason}`) : undefined };
    if (!lifteOffen) return { offen: false, detail: t('status.withLifts', { from: config.resort.liftsOpen, to: config.resort.liftsClose }) };
    return { offen: true, detail: t('status.until', { time: config.resort.liftsClose }) };
  }
  if (ort.type === 'hut') {
    const o = (openingState as (h: string | undefined, d: Date) => any)(ort.hut?.hours, n);
    if (o.known) {
      if (o.open) return { offen: true, detail: t('status.until', { time: o.until }) };
      return { offen: false, detail: o.from ? t('status.opensAt', { time: o.from }) : t('status.today') };
    }
    return lifteOffen
      ? { offen: true, detail: t('status.hutTypical', { time: config.resort.liftsClose }) }
      : { offen: false, detail: t('status.hutTypicalClosed') };
  }
  return null;
}

/** „Hier treffen“: Uhrzeit aus vier Vorschlägen, ohne Uhrzeit oder eigene */
function Treffen({ ort }: { ort: Ort }) {
  const r = useRoute();
  const [waehlen, setWaehlen] = useState(false);
  const [eigene, setEigene] = useState('');
  const m = r.treffpunkt;
  const schritt = 30 * 60000;
  const erste = Math.ceil((jetzt().getTime() + 15 * 60000) / schritt) * schritt;
  const vorschlaege = [0, 1, 2, 3].map((k) => uhr(new Date(erste + k * schritt)));
  const nimm = async (zeit: string | null) => {
    setWaehlen(false);
    await r.setTreffpunkt(ort, zeit);
  };

  if (m && m.name === ort.name && !waehlen) {
    return (
      <View style={[styles.karte, styles.treff]}>
        <SymbolView name="flag.fill" size={18} tintColor={farbe.orange} />
        <View style={{ flex: 1 }}>
          <Text style={styles.aktionTitel}>{t('meet.isHere')}</Text>
          <Text style={styles.leise}>{m.time ? t('meet.at', { time: m.time }) : t('meet.noTime')}</Text>
        </View>
        <Druck onPress={() => setWaehlen(true)} style={styles.chip}>
          <Text style={styles.chipText}>{t('meet.change')}</Text>
        </Druck>
        <Druck onPress={() => r.setTreffpunkt(null)} accessibilityLabel={t('meet.delete')} style={[styles.chip, { paddingHorizontal: 10 }]}>
          <SymbolView name="xmark" size={12} tintColor={farbe.text} />
        </Druck>
      </View>
    );
  }
  if (!waehlen) {
    return (
      <Druck onPress={() => setWaehlen(true)} style={[styles.karte, styles.treff, { justifyContent: 'center' }]}>
        <SymbolView name="flag.fill" size={16} tintColor={farbe.orange} />
        <Text style={styles.aktionTitel}>{t('meet.setHere')}</Text>
      </Druck>
    );
  }
  return (
    <View style={[styles.karte, { gap: 10 }]}>
      <Text style={styles.leise}>{t('meet.when')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {vorschlaege.map((z) => (
          <Druck key={z} haptik="auswahl" onPress={() => nimm(z)} style={styles.chip}>
            <Text style={styles.chipText}>{z}</Text>
          </Druck>
        ))}
        <Druck haptik="auswahl" onPress={() => nimm(null)} style={styles.chip}>
          <Text style={styles.chipText}>{t('meet.noTime')}</Text>
        </Druck>
      </View>
      <Text style={styles.leise}>{t('meet.ownTime')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={eigene}
          onChangeText={(v) => setEigene(v.replace(/[^\d:]/g, '').slice(0, 5))}
          placeholder={vorschlaege[0]}
          keyboardType="numbers-and-punctuation"
          style={styles.eingabe}
        />
        <Druck onPress={() => /^\d{1,2}:\d{2}$/.test(eigene) && nimm(eigene.padStart(5, '0'))} style={[styles.chip, { backgroundColor: farbe.nacht }]}>
          <Text style={[styles.chipText, { color: '#fff' }]}>{t('meet.ok')}</Text>
        </Druck>
      </View>
      <Druck onPress={() => setWaehlen(false)} style={{ alignSelf: 'flex-start' }}>
        <Text style={[styles.leise, { fontWeight: '600' }]}>{t('cancel')}</Text>
      </Druck>
    </View>
  );
}

const styles = StyleSheet.create({
  titelbild: { height: 190, borderRadius: rund.l, overflow: 'hidden', justifyContent: 'flex-end', ...schattenKarte },
  logo: { position: 'absolute', top: 14, left: 14, width: 52, height: 52, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  ref: { fontWeight: '900', fontSize: 18 },
  titelText: { padding: 16 },
  unter: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  name: { color: '#fff', fontFamily: schrift.titel, fontSize: 28, letterSpacing: -0.4 },
  zustand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  zustandPunkt: { width: 9, height: 9, borderRadius: 5 },
  zustandText: { fontSize: 15, fontWeight: '800', color: farbe.text },
  leise: { fontSize: 13, color: farbe.text3 },
  karte: { backgroundColor: farbe.karte, borderRadius: rund.l, padding: 14, gap: 10, ...schattenKarte },
  fakt: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  faktText: { fontSize: 15, color: farbe.text, flex: 1 },
  aktion: { flex: 1, backgroundColor: farbe.karte, borderRadius: 18, padding: 14, gap: 3, ...schattenKarte },
  aktionTitel: { fontSize: 16, fontWeight: '700', color: farbe.text },
  start: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 18, backgroundColor: farbe.orange },
  startText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  treff: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: farbe.flaeche, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700', color: farbe.text },
  eingabe: { flex: 1, height: 40, borderRadius: 12, backgroundColor: farbe.flaeche, paddingHorizontal: 12, fontSize: 16, fontVariant: ['tabular-nums'], color: farbe.text },
});
