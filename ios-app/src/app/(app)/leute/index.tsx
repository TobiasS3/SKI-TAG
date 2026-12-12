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
import { KinderListe } from '@/ui/kinder';
import { farbe, rund, schrift } from '@/theme';

export default function Leute() {
  const s = useAngemeldet();
  const { meineGruppe } = useLive();
  const titel = s.role === 'staff' ? 'Einsätze' : s.role === 'office' ? 'Gruppen' : s.role === 'guest' ? 'Gruppe' : 'Kinder';
  return (
    <>
      <Stack.Screen options={{ title: titel }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {(s.role === 'teacher' || s.role === 'private') && meineGruppe ? <KinderListe gid={meineGruppe} /> : null}
        {(s.role === 'teacher' || s.role === 'private') && !meineGruppe ? <Leer symbol="person.2.slash" titel="Noch keine Gruppe" text="Sobald Ihnen das Büro eine Gruppe zuteilt, steht sie hier." /> : null}
        {s.role === 'office' ? <Gruppen /> : null}
        {s.role === 'guest' ? <Familie /> : null}
        {s.role === 'staff' ? <Einsaetze /> : null}
      </ScrollView>
    </>
  );
}

function Gruppen() {
  const { schule, kurse } = useLive();
  const { punkte } = usePunkte();
  if (!schule) return <Leer symbol="hourglass" titel="Lade Skischule …" />;
  return (
    <View style={{ gap: 12 }}>
      {Object.values(schule.groups).map((g, i) => {
        const weit = punkte.filter((p) => p.gid === g.id && p.zuWeit).length;
        const live = !!kurse[g.id]?.teacher;
        return (
          <Animated.View key={g.id} entering={FadeInDown.delay(i * 50).springify().damping(20)}>
            <Link href={{ pathname: '/leute/gruppe/[gid]', params: { gid: g.id } }} asChild>
              <Druck tief={0.98} haptik="auswahl" style={styles.gruppenKarte}>
                <View style={[styles.streifen, { backgroundColor: g.color || farbe.blau }]} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.gruppe}>{g.name}</Text>
                  <Text style={styles.klein}>
                    {g.teacher} · {g.kids.length} Kinder{g.pickup?.time ? ` · Abholung ${g.pickup.time}` : ''}
                  </Text>
                  {weit ? <Text style={[styles.klein, { color: farbe.orange, fontWeight: '600' }]}>{weit} abseits</Text> : null}
                </View>
                {live ? <View style={styles.live}><Text style={styles.liveText}>live</Text></View> : null}
                <SymbolView name="chevron.right" size={14} tintColor={farbe.text3} />
              </Druck>
            </Link>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Familie() {
  const { gruppe, leute } = useLive();
  const s = useAngemeldet();
  if (!gruppe) return <Leer symbol="person.2" titel="Keine Gruppe" text="Ihr Chip gehört zu keiner Gruppe." />;
  return (
    <View style={{ gap: 12 }}>
      <Ueberschrift>{gruppe.name}</Ueberschrift>
      <View style={styles.liste}>
        {gruppe.members.map((m, i) => {
          const p = leute.find((x) => x.chip === m.chip);
          return (
            <Druck
              key={m.chip}
              tief={0.98}
              haptik="auswahl"
              onPress={() => {
                zeigeAufKarte(m.chip);
                router.navigate('/karte');
              }}
              style={[styles.reihe, i > 0 && styles.trenn]}
            >
              <Punkt name={m.name} color={m.color} groesse={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>
                  {m.name}
                  {m.chip === s.chip ? ' (Sie)' : ''}
                </Text>
                <Text style={styles.klein}>{p ? (p.kind === 'lift' ? 'im Lift' : 'auf der Piste') : 'ohne Empfang'}</Text>
              </View>
              <Akku prozent={p?.battery} />
              <SymbolView name="location.fill" size={16} tintColor={farbe.orange} />
            </Druck>
          );
        })}
      </View>
    </View>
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
