// Liste der Kinder einer Gruppe: wer ist wie weit vom Lehrer weg, Akku, Anpiepsen direkt in der Zeile.

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { api } from '@/data/api';
import { meter } from '@/data/geo';
import { useLive } from '@/data/live';
import { usePunkte } from '@/data/punkte';
import { Akku, Druck, Karte, Knopf, Punkt, Ueberschrift } from './bausteine';
import { farbe, rund, schrift } from '@/theme';

export function KinderListe({ gid }: { gid: string }) {
  const { schule } = useLive();
  const { punkte } = usePunkte();
  const g = schule?.groups[gid];
  const [ruft, setRuft] = useState(false);
  if (!g) return null;

  const pos = new Map(punkte.filter((p) => p.gid === gid).map((p) => [p.chip, p]));
  const kinder = [...g.kids].sort((a, b) => {
    const wa = pos.get(a.chip || '')?.zuWeit ? 1 : 0;
    const wb = pos.get(b.chip || '')?.zuWeit ? 1 : 0;
    return wb - wa || a.name.localeCompare(b.name, 'de');
  });
  const chips = g.kids.map((k) => k.chip).filter(Boolean) as string[];

  async function alleRufen() {
    setRuft(true);
    const r = await api.anpiepsen(chips);
    setRuft(false);
    Haptics.notificationAsync(r.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  }

  return (
    <View style={{ gap: 12 }}>
      <Karte style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[styles.farbe, { backgroundColor: g.color || farbe.blau }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.gruppe}>{g.name}</Text>
            <Text style={styles.klein}>
              {[g.level, g.teacher ? `mit ${g.teacher}` : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        {g.pickup?.time ? (
          <View style={styles.zeile}>
            <SymbolView name="clock" size={16} tintColor={farbe.text3} />
            <Text style={styles.klein}>
              Abholung {g.pickup.time}
              {g.pickup.place ? `, ${g.pickup.place}` : ''}
            </Text>
          </View>
        ) : null}
        <Knopf titel="Ganze Gruppe anpiepsen" symbol="bell.and.waves.left.and.right" art="orange" laedt={ruft} onPress={alleRufen} disabled={!chips.length} />
      </Karte>

      <Ueberschrift>{kinder.length} Kinder</Ueberschrift>
      <View style={styles.liste}>
        {kinder.map((k, i) => {
          const p = pos.get(k.chip || '');
          return (
            <Animated.View key={k.student} entering={FadeInDown.delay(i * 35).springify().damping(20)} layout={LinearTransition.springify().damping(20)}>
              <Druck
                tief={0.98}
                haptik="auswahl"
                onPress={() => k.chip && router.push({ pathname: '/person/[chip]', params: { chip: k.chip } })}
                style={[styles.reihe, i > 0 && styles.trenn]}
              >
                <Punkt name={k.name} color={k.color} groesse={42} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.name}>{k.name}</Text>
                    {k.note ? <SymbolView name="cross.case.fill" size={13} tintColor={farbe.sos} /> : null}
                  </View>
                  <Text style={styles.klein} numberOfLines={1}>
                    {[k.age ? `${k.age} Jahre` : null, k.level].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  {!k.chip ? (
                    <Text style={styles.klein}>kein Chip</Text>
                  ) : p?.weg != null ? (
                    <Text style={[styles.weg, p.zuWeit && styles.wegWarn]}>{meter(p.weg)}</Text>
                  ) : (
                    <Text style={styles.klein}>ohne Empfang</Text>
                  )}
                  <Akku prozent={p?.akku ?? k.battery} />
                </View>
                <SymbolView name="chevron.right" size={13} tintColor={farbe.text3} />
              </Druck>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  farbe: { width: 12, height: 40, borderRadius: 6 },
  gruppe: { fontFamily: schrift.halbfett, fontSize: 19, color: farbe.text },
  klein: { color: farbe.text2, fontSize: 14 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  reihe: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 66, backgroundColor: farbe.karte },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  name: { fontSize: 17, fontWeight: '600', color: farbe.text },
  weg: { fontSize: 15, fontWeight: '600', color: farbe.text, fontVariant: ['tabular-nums'] },
  wegWarn: { color: farbe.orange },
});
