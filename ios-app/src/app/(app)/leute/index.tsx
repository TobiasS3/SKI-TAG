// Zweiter Tab, je nach Rolle: Kinder der eigenen Gruppe, alle Gruppen (Büro), die eigene Gruppe (Gast) oder Einsätze (Bergbahn).

import * as Haptics from 'expo-haptics';
import { Link, Stack, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { api } from '@/data/api';
import { zeigeAufKarte } from '@/data/fokus';
import { useLive } from '@/data/live';
import { usePunkte } from '@/data/punkte';
import { useAngemeldet } from '@/data/sitzung';
import type { Einsatz } from '@/data/types';
import { Akku, Druck, Karte, Knopf, Leer, Punkt, Ueberschrift } from '@/ui/bausteine';
import { GruppeGast } from '@/gast/gruppe';
import { KinderSchule } from '@/schule/kinder';
import { GruppenBuero } from '@/buero/gruppen';
import { t } from '@/gast/kern';
import { farbe, rund, schrift } from '@/theme';

export default function Leute() {
  const s = useAngemeldet();
  const titel = s.role === 'staff' ? 'Einsätze' : s.role === 'office' ? t('office.tab.groups') : s.role === 'guest' ? t('tab.group') : t('school.tab.kids');
  return (
    <>
      <Stack.Screen options={{ title: titel }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {s.role === 'teacher' || s.role === 'private' ? <KinderSchule /> : null}
        {s.role === 'office' ? <GruppenBuero /> : null}
        {s.role === 'guest' ? <GruppeGast /> : null}
        {s.role === 'staff' ? <Einsaetze /> : null}
      </ScrollView>
    </>
  );
}

const ART: Record<Einsatz['status'], string> = { new: 'neu', accepted: 'übernommen', onsite: 'vor Ort', done: 'erledigt' };

function Einsaetze() {
  const { einsaetze } = useLive();
  if (!einsaetze.length) return <Leer symbol="checkmark.seal" titel="Keine Einsätze" text="Neue Notrufe und Suchaufträge erscheinen hier sofort." />;
  return (
    <View style={{ gap: 12 }}>
      {einsaetze.map((e) => (
        <Animated.View key={e.id} layout={LinearTransition.springify()} entering={FadeInDown.springify()}>
          <Karte style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.marke, { backgroundColor: e.type === 'sos' ? farbe.sos : farbe.orange }]}>
                <SymbolView name={e.type === 'sos' ? 'sos' : 'magnifyingglass'} size={16} tintColor="#fff" weight="bold" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.gruppe}>{e.type === 'sos' ? 'Notruf' : 'Suchauftrag'}</Text>
                <Text style={styles.klein}>
                  {e.name || e.chip} · {new Date(e.at).toTimeString().slice(0, 5)} · {ART[e.status]}
                </Text>
              </View>
            </View>
            {e.status !== 'done' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Knopf
                  titel="Zeigen"
                  symbol="location.fill"
                  art="still"
                  style={{ flex: 1 }}
                  onPress={() => {
                    zeigeAufKarte(`einsatz-${e.id}`);
                    router.navigate('/karte');
                  }}
                />
                <Knopf
                  titel={e.status === 'new' ? 'Übernehmen' : e.status === 'accepted' ? 'Vor Ort' : 'Erledigt'}
                  art={e.type === 'sos' ? 'nacht' : 'orange'}
                  style={{ flex: 1 }}
                  onPress={async () => {
                    const next = e.status === 'new' ? 'accept' : e.status === 'accepted' ? 'onsite' : 'done';
                    const r = await api.einsatzAktion(e.id, next);
                    Haptics.notificationAsync(r.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
                  }}
                />
              </View>
            ) : null}
          </Karte>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gruppenKarte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: farbe.karte,
    borderRadius: rund.l,
    borderCurve: 'continuous',
    padding: 16,
    minHeight: 84,
  },
  streifen: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  gruppe: { fontFamily: schrift.halbfett, fontSize: 18, color: farbe.text },
  klein: { color: farbe.text2, fontSize: 14 },
  live: { backgroundColor: 'rgba(22,180,107,0.12)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  liveText: { color: farbe.gut, fontSize: 12, fontWeight: '700' },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  reihe: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 66, backgroundColor: farbe.karte },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  name: { fontSize: 17, fontWeight: '600', color: farbe.text },
  marke: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
