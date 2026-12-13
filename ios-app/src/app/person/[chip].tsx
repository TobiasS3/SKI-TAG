// Blatt von unten (natives iOS-Sheet mit zwei Höhen): ein Kind oder eine Person mit allem, was man am Berg braucht.

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

import { api } from '@/data/api';
import { zeigeAufKarte } from '@/data/fokus';
import { meter } from '@/data/geo';
import { useLive, usePosition } from '@/data/live';
import { useAngemeldet } from '@/data/sitzung';
import { Akku, HalteKnopf, Knopf, Punkt } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';
import { abstandM } from '@/data/geo';

export default function Person() {
  const { chip } = useLocalSearchParams<{ chip: string }>();
  const s = useAngemeldet();
  const { schule, gruppe, neuLaden } = useLive();
  const wo = usePosition(chip);
  const [gerufen, setGerufen] = useState(false);
  const [gesucht, setGesucht] = useState(false);

  // Wer ist das? Kind einer Skischul-Gruppe, Lehrer oder jemand aus der Gäste-Gruppe
  let kind = null as null | (NonNullable<typeof schule>['groups'][string]['kids'][number] & { gid: string });
  let lehrerVon: string | null = null;
  for (const [gid, g] of Object.entries(schule?.groups || {})) {
    const k = g.kids.find((x) => x.chip === chip);
    if (k) kind = { ...k, gid };
    if (g.teacherChip === chip) lehrerVon = gid;
  }
  const mitglied = gruppe?.members.find((m) => m.chip === chip);
  const g = kind ? schule?.groups[kind.gid] : lehrerVon ? schule?.groups[lehrerVon] : null;
  const name = kind?.name || (lehrerVon ? g?.teacher : null) || mitglied?.name || chip;
  const color = kind?.color || mitglied?.color || (lehrerVon ? farbe.nacht : farbe.blau);
  const weg = wo?.pos && wo.lehrer && !lehrerVon ? abstandM(wo.pos, wo.lehrer) : null;
  const zuWeit = weg != null && weg > (g?.radius || 150);
  const darfWechseln = (s.role === 'office' || s.role === 'teacher') && schule?.type !== 'private' && kind;

  async function rufen() {
    const r = await api.anpiepsen([chip]);
    if (r.ok) {
      setGerufen(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => setGerufen(false), 2600);
    } else Alert.alert('Anpiepsen ging nicht', r.error);
  }

  async function suchen() {
    if (!wo?.pos || !kind) return;
    const r = await api.sucheAnfragen({ chip, name: kind.name, pos: [wo.pos.lat, wo.pos.lng], group: kind.gid });
    if (r.ok) setGesucht(true);
    else Alert.alert('Suchauftrag ging nicht raus', r.error);
  }

  function wechseln() {
    if (!kind || !schule) return;
    const ziele = Object.values(schule.groups).filter((x) => x.id !== kind!.gid);
    const los = async (zu: string) => {
      const r = await api.gruppeWechseln(kind!.student, zu);
      if (!r.ok) return Alert.alert('Wechsel ging nicht', r.error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      neuLaden();
      router.back();
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: `${kind.name} in eine andere Gruppe`, options: [...ziele.map((z) => `${z.name} (${z.teacher})`), 'Abbrechen'], cancelButtonIndex: ziele.length },
        (i) => i < ziele.length && los(ziele[i].id),
      );
    } else {
      Alert.alert('Gruppe wechseln', undefined, [...ziele.map((z) => ({ text: z.name, onPress: () => los(z.id) })), { text: 'Abbrechen', style: 'cancel' as const }]);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 16, paddingBottom: 40 }}>
      <Animated.View entering={FadeIn.duration(250)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Animated.View entering={ZoomIn.springify().damping(14)}>
          <Punkt name={name} color={color} groesse={60} lehrer={!!lehrerVon} />
        </Animated.View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.klein}>
            {lehrerVon
              ? `Lehrer · ${g?.name}`
              : [kind?.age ? `${kind.age} Jahre` : null, kind?.level, g?.name].filter(Boolean).join(' · ') || chip}
          </Text>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(60).springify().damping(20)} style={styles.zahlen}>
        <Zahl titel="Abstand" wert={weg != null ? meter(weg) : lehrerVon ? '–' : '?'} warn={zuWeit} />
        <View style={styles.strich} />
        <Zahl titel="Höhe" wert={wo?.pos.alt != null ? `${Math.round(wo.pos.alt)} m` : '?'} />
        <View style={styles.strich} />
        <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <Text style={styles.zahlTitel}>Akku</Text>
          <Akku prozent={wo?.pos.battery ?? kind?.battery} />
        </View>
      </Animated.View>

      {kind?.note ? (
        <Animated.View entering={FadeInDown.delay(100).springify().damping(20)} style={styles.hinweis}>
          <SymbolView name="cross.case.fill" size={18} tintColor={farbe.sos} />
          <Text style={{ flex: 1, color: farbe.text, fontSize: 15, lineHeight: 21 }}>{kind.note}</Text>
        </Animated.View>
      ) : null}

      <Animated.View entering={FadeInDown.delay(140).springify().damping(20)} style={{ gap: 10 }}>
        {gerufen ? (
          <Animated.View entering={ZoomIn.springify()} style={[styles.ok]}>
            <SymbolView name="checkmark.circle.fill" size={20} tintColor={farbe.gut} />
            <Text style={{ color: farbe.gut, fontWeight: '600', fontSize: 16 }}>Chip vibriert</Text>
          </Animated.View>
        ) : (
          <Knopf titel="Anpiepsen" symbol="bell.and.waves.left.and.right" art="orange" onPress={rufen} />
        )}
        <Knopf
          titel="Auf der Karte zeigen"
          symbol="location.fill"
          art="still"
          disabled={!wo}
          onPress={() => {
            zeigeAufKarte(chip);
            router.back();
            router.navigate('/karte');
          }}
        />
        {kind?.parent?.phone ? (
          <Knopf titel={`${kind.parent.name || 'Eltern'} anrufen`} symbol="phone.fill" art="still" onPress={() => Linking.openURL(`tel:${kind!.parent!.phone!.replace(/\s/g, '')}`)} />
        ) : null}
        {darfWechseln ? <Knopf titel="In andere Gruppe" symbol="arrow.left.arrow.right" art="still" onPress={wechseln} /> : null}
        {kind && s.role !== 'staff' ? (
          gesucht ? (
            <Animated.View entering={ZoomIn.springify()} style={styles.ok}>
              <SymbolView name="checkmark.circle.fill" size={20} tintColor={farbe.orange} />
              <Text style={{ color: farbe.orange, fontWeight: '600', fontSize: 16 }}>Bergbahn sucht mit</Text>
            </Animated.View>
          ) : (
            <HalteKnopf titel="Bergbahn um Suche bitten" symbol="magnifyingglass" onFertig={suchen} />
          )
        ) : null}
        {kind && !gesucht ? <Text style={styles.fein}>Gedrückt halten. Das ist kein Notruf, die Bergbahn bekommt einen Suchauftrag mit der letzten Position.</Text> : null}
      </Animated.View>
    </ScrollView>
  );
}

function Zahl({ titel, wert, warn }: { titel: string; wert: string; warn?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <Text style={styles.zahlTitel}>{titel}</Text>
      <Text style={[styles.zahl, warn && { color: farbe.orange }]}>{wert}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: schrift.titel, fontSize: 28, color: farbe.text, letterSpacing: -0.5 },
  klein: { color: farbe.text2, fontSize: 15, marginTop: 2 },
  zahlen: { flexDirection: 'row', backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', paddingVertical: 14, alignItems: 'center' },
  strich: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: farbe.linie },
  zahlTitel: { fontSize: 12, color: farbe.text3, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  zahl: { fontFamily: schrift.halbfett, fontSize: 20, color: farbe.text, fontVariant: ['tabular-nums'] },
  hinweis: { flexDirection: 'row', gap: 10, backgroundColor: 'rgba(255,45,45,0.07)', borderRadius: rund.m, padding: 14, alignItems: 'flex-start' },
  ok: { minHeight: 50, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: rund.m, backgroundColor: farbe.karte },
  fein: { color: farbe.text3, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
