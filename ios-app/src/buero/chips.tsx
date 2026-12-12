// Büro, Tab „Chips“: Bestand der Skischule (am Berg, lädt, frei, vermisst) als Kacheln zum Filtern,
// Ladestationen mit ihren Fächern, darunter jeder Chip.

import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { api, t } from '@/gast/kern';
import { Druck, Leer } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { useBuero, type BestandChip } from './buero';

const REIHE = ['assigned', 'charging', 'free', 'lost'] as const;
const FARBE: Record<(typeof REIHE)[number], string> = { assigned: farbe.blau, charging: '#16a06a', free: farbe.text2, lost: '#d56a00' };
type Station = { id: string; name: string; place?: string; slots: number; chips: { chip: string; battery: number; full: boolean }[] };

export function ChipsBuero() {
  const b = useBuero();
  const [bestand, setBestand] = useState<BestandChip[] | null>(null);
  const [stationen, setStationen] = useState<Station[]>([]);
  const [filter, setFilter] = useState<(typeof REIHE)[number] | null>(null);

  useEffect(() => {
    if (!b.schule) return;
    Promise.all([api.getSchoolChips(b.schule.id), api.getStations(b.schule.id)])
      .then(([c, s]: [BestandChip[], Station[]]) => {
        setBestand(c);
        setStationen(s);
      })
      .catch(() => setBestand([]));
  }, [b.schule?.id, b.bestandNeu]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!bestand) return <Leer symbol="hourglass" titel="…" />;
  const von = (s: string) => bestand.filter((c) => c.status === s);
  const fehlen = von('lost');
  const gezeigt = (filter ? von(filter) : bestand).slice().sort((a, c) => REIHE.indexOf(a.status) - REIHE.indexOf(c.status) || a.chip.localeCompare(c.chip));

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.kacheln}>
        {REIHE.map((s) => {
          const an = filter === s;
          return (
            <Druck key={s} haptik="auswahl" onPress={() => setFilter(an ? null : s)} style={[styles.kachel, an && { backgroundColor: FARBE[s] }]} accessibilityState={{ selected: an }}>
              <Text style={[styles.kachelZahl, { color: an ? '#fff' : FARBE[s] }]}>{von(s).length}</Text>
              <Text style={[styles.kachelText, an && { color: 'rgba(255,255,255,0.9)' }]} numberOfLines={1}>{t(`office.stock.${s}`)}</Text>
            </Druck>
          );
        })}
      </View>
      {fehlen.length ? (
        <View style={styles.fehlt}>
          <SymbolView name="exclamationmark.triangle.fill" size={16} tintColor="#d56a00" />
          <Text style={styles.fehltText}>{t('office.stock.lostHint', { n: fehlen.length })}</Text>
        </View>
      ) : null}

      <Text style={styles.h}>{t('office.stations')}</Text>
      {stationen.map((s) => {
        const voll = s.chips.filter((c) => c.full).length;
        return (
          <View key={s.id} style={styles.station}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.stationSymbol}>
                <SymbolView name="bolt.fill" size={16} tintColor="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{s.name}</Text>
                <Text style={styles.klein}>{[s.place, t('office.station.fill', { n: s.chips.length, slots: s.slots, full: voll })].filter(Boolean).join(' · ')}</Text>
              </View>
            </View>
            <View style={styles.faecher}>
              {Array.from({ length: s.slots }, (_, i) => {
                const c = s.chips[i];
                return <View key={i} style={[styles.fach, c && { backgroundColor: c.full ? farbe.gut : '#ffc21a' }]} />;
              })}
            </View>
          </View>
        );
      })}

      <Text style={styles.h}>{filter ? t(`office.stock.${filter}`) : t('office.stock.all', { n: bestand.length })}</Text>
      <Animated.View layout={LinearTransition.springify()} style={styles.liste}>
        {gezeigt.map((c, i) => {
          const g = c.group ? b.schule?.groups[c.group] : null;
          const mit = (x: string) => (g ? `${x} · ${g.name}` : x);
          const wer = c.name ? mit(c.name)
            : c.teacher ? mit(`${c.teacher} (${t('office.teacher')})`)
              : c.status === 'charging' ? stationen.find((s) => s.id === c.station)?.name || t('office.stock.charging')
                : c.note || t(`office.stock.${c.status}`);
          const akku = c.battery ?? b.pos[c.chip]?.battery;
          return (
            <Animated.View key={c.chip} entering={FadeIn} style={[styles.zeile, i > 0 && styles.trenn]}>
              <View style={[styles.statusPunkt, { backgroundColor: FARBE[c.status] }]} />
              <Text style={styles.nr}>{c.chip.replace('CHIP-', '')}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{wer}</Text>
                <Text style={styles.klein}>{t(`office.stock.${c.status}`)}</Text>
              </View>
              {akku != null ? <Text style={[styles.akku, akku < 20 && { color: farbe.sos }]}>{akku}%</Text> : null}
            </Animated.View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  kacheln: { flexDirection: 'row', gap: 8 },
  kachel: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 18, borderCurve: 'continuous', backgroundColor: farbe.karte },
  kachelZahl: { fontFamily: schrift.titel, fontSize: 26, fontVariant: ['tabular-nums'] },
  kachelText: { fontSize: 12, fontWeight: '700', color: farbe.text2 },
  fehlt: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,138,0,0.12)' },
  fehltText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#7a4300' },
  h: { fontSize: 13, fontWeight: '700', color: farbe.text3, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6 },
  station: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', padding: 14, gap: 12 },
  stationSymbol: { width: 36, height: 36, borderRadius: 11, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center' },
  faecher: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  fach: { width: 18, height: 26, borderRadius: 5, backgroundColor: farbe.flaeche, borderWidth: 1, borderColor: farbe.linie },
  name: { fontSize: 15, fontWeight: '700', color: farbe.text },
  klein: { fontSize: 13, color: farbe.text2 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  statusPunkt: { width: 8, height: 8, borderRadius: 4 },
  nr: { width: 40, fontFamily: schrift.titel, fontSize: 15, color: farbe.text2, fontVariant: ['tabular-nums'] },
  akku: { fontSize: 14, fontWeight: '700', color: farbe.text3, fontVariant: ['tabular-nums'] },
});
