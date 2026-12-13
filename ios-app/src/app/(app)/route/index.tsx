// Tab „Route“: Lehrer fährt vor, Kinder fahren nach, die App zeigt, wer am genauesten war.

import { Link, Stack, router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { meter } from '@/data/geo';
import { useLive } from '@/data/live';
import { useAngemeldet } from '@/data/sitzung';
import { t } from '@/gast/kern';
import { RouteGast } from '@/gast/route-ansicht';
import { laeuft, useRouten } from '@/data/routen';
import type { Route } from '@/data/types';
import { Druck, Karte, Knopf, Leer, Puls, Ueberschrift } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';

export default function Routen() {
  const s = useAngemeldet();
  if (s.role === 'guest') {
    return (
      <>
        <Stack.Screen options={{ title: t('tab.route') }} />
        <RouteGast />
      </>
    );
  }
  return <RoutenLehrer />;
}

function RoutenLehrer() {
  const { meineGruppe } = useLive();
  const { daten, geladen } = useRouten(meineGruppe);
  const routen = daten || [];
  const aktiv = routen.find(laeuft);

  return (
    <>
      <Stack.Screen options={{ title: 'Route' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}>
        {aktiv ? (
          <AktivKarte r={aktiv} />
        ) : (
          <Animated.View entering={FadeInDown.springify().damping(20)}>
            <Karte style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={styles.icon}>
                  <SymbolView name="point.topleft.down.to.point.bottomright.curvepath" size={22} tintColor={farbe.orange} />
                </View>
                <Text style={styles.gross}>Route nachfahren</Text>
              </View>
              <Text style={styles.text}>
                Sie fahren eine Strecke vor, Ihr Chip zeichnet sie auf. Dann fahren die Kinder nach, und die App zeigt, wer am genauesten auf Ihrer Linie geblieben ist.
              </Text>
              <Knopf titel="Neue Route aufnehmen" symbol="record.circle" art="orange" disabled={!meineGruppe} onPress={() => router.push('/neue-route')} />
            </Karte>
          </Animated.View>
        )}

        {routen.length ? <Ueberschrift>Heute</Ueberschrift> : null}
        {routen.map((r, i) => (
          <Animated.View key={r.id} entering={FadeInDown.delay(i * 40).springify().damping(20)} layout={LinearTransition.springify()}>
            <Link href={{ pathname: '/route/[id]', params: { id: r.id } }} asChild>
              <Druck tief={0.98} haptik="auswahl" style={styles.zeile}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.name}>{r.name}</Text>
                  <Text style={styles.klein}>
                    {r.status === 'recording'
                      ? 'Aufnahme läuft'
                      : [r.length ? meter(r.length) : null, r.drop ? `${r.drop} Hm` : null, `${r.runs.length} ${r.runs.length === 1 ? 'Durchgang' : 'Durchgänge'}`].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {laeuft(r) ? <Puls color={r.status === 'recording' ? farbe.sos : farbe.gut} groesse={9} /> : null}
                <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
              </Druck>
            </Link>
          </Animated.View>
        ))}
        {geladen && !routen.length && !meineGruppe ? <Leer symbol="person.2.slash" titel="Keine Gruppe" /> : null}
      </ScrollView>
    </>
  );
}

function AktivKarte({ r }: { r: Route }) {
  const aufnahme = r.status === 'recording';
  return (
    <Animated.View entering={FadeInDown.springify().damping(20)}>
      <Link href={{ pathname: '/route/[id]', params: { id: r.id } }} asChild>
        <Druck tief={0.98} style={[styles.aktiv, { backgroundColor: farbe.nacht }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Puls color={aufnahme ? farbe.sos : farbe.gut} groesse={9} />
            <Text style={styles.aktivLabel}>{aufnahme ? 'Aufnahme läuft' : 'Kinder fahren nach'}</Text>
          </View>
          <Text style={styles.aktivName}>{r.name}</Text>
          <Text style={styles.aktivText}>Antippen für Karte und Rangliste</Text>
        </Druck>
      </Link>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(229,69,13,0.1)', alignItems: 'center', justifyContent: 'center' },
  gross: { fontFamily: schrift.halbfett, fontSize: 20, color: farbe.text },
  text: { color: farbe.text2, fontSize: 15, lineHeight: 22 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', padding: 16, minHeight: 70 },
  name: { fontSize: 17, fontWeight: '600', color: farbe.text },
  klein: { color: farbe.text2, fontSize: 14 },
  aktiv: { borderRadius: rund.l, borderCurve: 'continuous', padding: 20, gap: 6 },
  aktivLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 14, fontWeight: '600' },
  aktivName: { fontFamily: schrift.titel, fontSize: 28, color: '#fff', letterSpacing: -0.5 },
  aktivText: { color: 'rgba(255,255,255,0.55)', fontSize: 14 },
});
