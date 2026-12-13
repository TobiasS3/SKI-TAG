// Bergbahn, Tab „Chips“, wie in der Browser-App: alle Miet-Chips am Berg, Suche nach Chip-Nummer oder
// Mietbeleg (z. B. Eltern an der Kassa). Ausgewählter Chip: wo, Tempo, Höhe, Akku, Spur, anpiepsen,
// mitfahren auf der Karte und Suchauftrag. Miet-Chips haben keine Namen.

import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { chipOrt, t, tempo, zahl } from '@/gast/kern';
import type { LivePos } from '@/schule/schule';
import { Druck } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useBergbahn, type MietChip } from './bergbahn';

const WENIG = 20;

export function ChipsBergbahn() {
  const b = useBergbahn();
  const [suche, setSuche] = useState('');
  const q = suche.trim().toLowerCase().replace(/^chip-?/, '');
  const liste = b.chips.filter((c) => !q || c.id.toLowerCase().includes(q) || c.rental.toLowerCase().includes(q));
  const alle = Object.values(b.flotte);
  const gewaehlt = b.chipAuswahl ? b.chips.find((c) => c.id === b.chipAuswahl) : null;

  const woText = (p?: LivePos) => {
    if (!p) return t('ops.chips.noSignal');
    const ort = (b.bereit && chipOrt(p)) || t('ops.offPiste');
    if (p.kind === 'lift') return t('ops.chips.onLift', { place: ort });
    return (p.speed ?? 0) > 1 ? `${ort} · ${tempo(p.speed ?? 0)}` : `${ort} · ${t('day.standing')}`;
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.zahlen}>
        <Zahl wert={String(alle.length)} text={t('ops.chips.onMountain')} />
        <Zahl wert={String(b.chips.filter((c) => c.kind === 'kid').length)} text={t('ops.chips.kids')} />
        <Zahl wert={String(alle.filter((p) => (p.battery ?? 100) < WENIG).length)} text={t('ops.chips.low')} warn={alle.some((p) => (p.battery ?? 100) < WENIG)} />
      </View>
      <View style={styles.suche}>
        <SymbolView name="magnifyingglass" size={16} tintColor={farbe.text3} />
        <TextInput value={suche} onChangeText={setSuche} placeholder={t('ops.chips.filter')} placeholderTextColor={farbe.text3} style={styles.sucheFeld} clearButtonMode="while-editing" autoCorrect={false} autoCapitalize="characters" />
      </View>
      {gewaehlt ? <Detail c={gewaehlt} woText={woText} /> : null}
      <Animated.View layout={LinearTransition.springify()} style={styles.liste}>
        {liste.length ? (
          liste.map((c, i) => {
            const p = b.flotte[c.id];
            const an = c.id === b.chipAuswahl;
            return (
              <Druck key={c.id} tief={0.98} haptik="auswahl" style={[styles.zeile, i > 0 && styles.trenn, an && { backgroundColor: 'rgba(47,109,255,0.06)' }]}
                onPress={() => {
                  b.setChipAuswahl(c.id);
                  setSuche('');
                  if (p) b.zeige([p.lat, p.lng]);
                }}>
                <View style={[styles.punkt, { backgroundColor: c.kind === 'kid' ? '#8a5cf6' : farbe.blau }]} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.nr}>{c.id}</Text>
                    <View style={styles.marke}>
                      <Text style={styles.markeText}>{t(`ops.kind.${c.kind}`)}</Text>
                    </View>
                  </View>
                  <Text style={styles.klein} numberOfLines={1}>{woText(p)}</Text>
                </View>
                <Text style={[styles.akku, (p?.battery ?? 100) < WENIG && { color: '#d56a00' }]}>{p ? `${p.battery}%` : '–'}</Text>
              </Druck>
            );
          })
        ) : (
          <Text style={[styles.klein, { padding: 16 }]}>{t('ops.chips.none')}</Text>
        )}
      </Animated.View>
    </View>
  );
}

function Detail({ c, woText }: { c: MietChip; woText: (p?: LivePos) => string }) {
  const b = useBergbahn();
  const p = b.flotte[c.id];
  const suche = () =>
    Alert.alert(t('ops.chips.search.title'), t('ops.chips.search.text'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('ops.chips.search'), onPress: () => b.sucheStarten(c) },
    ]);
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.detail}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.punkt, { width: 18, height: 18, borderRadius: 9, backgroundColor: c.kind === 'kid' ? '#8a5cf6' : farbe.blau }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{c.id}</Text>
          <Text style={styles.klein}>{t(`ops.person.${c.kind}`, { rental: c.rental, point: c.point, since: c.since })}</Text>
        </View>
        <Druck style={styles.zu} onPress={() => b.setChipAuswahl(null)} accessibilityLabel={t('cancel')}>
          <SymbolView name="xmark" size={13} tintColor={farbe.text2} weight="bold" />
        </Druck>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <SymbolView name="mappin.and.ellipse" size={15} tintColor={farbe.blau} />
        <Text style={[styles.name, { flex: 1 }]}>{woText(p)}</Text>
      </View>
      {p ? (
        <View style={styles.zahlen}>
          <Zahl wert={tempo(p.speed ?? 0)} text={t('day.speed')} klein />
          <Zahl wert={`${zahl(p.alt || 0)} m`} text={t('ops.fact.ele')} klein />
          <Zahl wert={`${p.battery}%`} text={t('ops.fact.battery')} warn={(p.battery ?? 100) < WENIG} klein />
          <Zahl wert={t(`ops.chips.kind.${p.kind}`)} text={t('ops.chips.mode')} klein />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Werkzeug symbol="iphone.radiowaves.left.and.right" titel={t('ops.signal')} onPress={() => b.anpiepsen(c.id)} />
        <Werkzeug symbol="map.fill" titel={t('ops.chips.follow')} onPress={() => { if (p) b.zeige([p.lat, p.lng]); router.navigate('/karte'); }} />
        <Werkzeug symbol="magnifyingglass" titel={t('ops.chips.search')} orange onPress={suche} />
      </View>
      <Text style={styles.klein}>{t('ops.chips.privacy')}</Text>
    </Animated.View>
  );
}

function Zahl({ wert, text, warn, klein }: { wert: string; text: string; warn?: boolean; klein?: boolean }) {
  return (
    <View style={[styles.zahlBox, klein && { backgroundColor: farbe.flaeche }]}>
      <Text style={[styles.zahl, klein && { fontSize: 16 }, warn && { color: '#d56a00' }]} numberOfLines={1}>{wert}</Text>
      <Text style={styles.zahlText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function Werkzeug({ symbol, titel, onPress, orange }: { symbol: Parameters<typeof SymbolView>[0]['name']; titel: string; onPress: () => void; orange?: boolean }) {
  return (
    <Druck onPress={onPress} haptik="mittel" style={[styles.werkzeug, orange && { backgroundColor: 'rgba(255,138,0,0.14)' }]}>
      <SymbolView name={symbol} size={17} tintColor={orange ? '#d56a00' : farbe.text} />
      <Text style={[styles.werkzeugText, orange && { color: '#b35900' }]} numberOfLines={2}>{titel}</Text>
    </Druck>
  );
}

const styles = StyleSheet.create({
  zahlen: { flexDirection: 'row', gap: 8 },
  zahlBox: { flex: 1, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 4, borderRadius: 16, backgroundColor: farbe.karte },
  zahl: { fontFamily: schrift.titel, fontSize: 22, color: farbe.text, fontVariant: ['tabular-nums'] },
  zahlText: { fontSize: 11.5, fontWeight: '700', color: farbe.text2 },
  suche: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 14, paddingHorizontal: 12, backgroundColor: farbe.karte },
  sucheFeld: { flex: 1, fontSize: 16, color: farbe.text },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  punkt: { width: 10, height: 10, borderRadius: 5 },
  nr: { fontSize: 15, fontWeight: '800', color: farbe.text, fontVariant: ['tabular-nums'] },
  marke: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: farbe.flaeche },
  markeText: { fontSize: 11, fontWeight: '700', color: farbe.text2 },
  klein: { fontSize: 13.5, color: farbe.text2, lineHeight: 18 },
  akku: { fontSize: 14, fontWeight: '700', color: farbe.text3, fontVariant: ['tabular-nums'] },
  detail: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', padding: 16, gap: 12, borderWidth: 2, borderColor: 'rgba(47,109,255,0.35)' },
  titel: { fontFamily: schrift.titel, fontSize: 20, color: farbe.text },
  name: { fontSize: 15, fontWeight: '700', color: farbe.text },
  zu: { width: 32, height: 32, borderRadius: 16, backgroundColor: farbe.flaeche, alignItems: 'center', justifyContent: 'center' },
  werkzeug: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 11, paddingHorizontal: 4, borderRadius: 16, backgroundColor: 'rgba(11,18,38,0.06)' },
  werkzeugText: { fontSize: 12.5, fontWeight: '700', color: farbe.text, textAlign: 'center' },
});
