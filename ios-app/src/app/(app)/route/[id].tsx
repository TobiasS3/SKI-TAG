// Eine Route: Linie auf der Karte, Knöpfe für die vier Schritte und die Rangliste, die sich live umsortiert.

import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import Animated, { FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { api } from '@/data/api';
import { meter, region } from '@/data/geo';
import { useRoute } from '@/data/routen';
import type { Ergebnis, Route } from '@/data/types';
import { Druck, Knopf, Leer, Puls, Punkt, Ueberschrift } from '@/ui/bausteine';
import { KARTE_ZOOM, Pisten, insGebiet } from '@/ui/pisten';
import { farbe, feder, rund, schrift } from '@/theme';

const MEDAILLE = ['#e7b416', '#a8b3c4', '#c8793c'];

export default function RouteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { daten: r, geladen, setDaten } = useRoute(id);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [jetzt, setJetzt] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!r) return geladen ? <Leer symbol="questionmark.circle" titel="Route nicht gefunden" /> : null;

  const lauf = r.runs[r.runs.length - 1];
  const offen = lauf && !lauf.endAt;
  const linie = r.status === 'recording' ? r.sofar || [] : (r.line || []).map((p) => [p[0], p[1]] as [number, number]);
  const auswahl = lauf?.results.find((e) => e.student === gewaehlt);

  async function schritt(fn: () => Promise<{ ok: true } & Route | { ok: false; error: string }>) {
    setLaedt(true);
    const res = await fn();
    setLaedt(false);
    if (!res.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Ging nicht', res.error);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const { ok, ...route } = res;
    setDaten(route as Route);
  }

  function loeschen() {
    Alert.alert('Route löschen?', `„${r!.name}“ mit allen Durchgängen.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          await api.routeLoeschen(r!.id);
          router.back();
        },
      },
    ]);
  }

  const sek = r.status === 'recording' ? Math.max(0, Math.round((jetzt - r.startAt) / 1000)) : r.seconds;

  return (
    <>
      <Stack.Screen options={{ title: r.name, headerLargeTitle: false }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="trash" onPress={loeschen} />
      </Stack.Toolbar>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}>
        <RoutenKarte linie={linie} aufnahme={r.status === 'recording'} spur={auswahl?.path} spurFarbe={auswahl?.color} />

        <View style={styles.zahlen}>
          <Zahl titel="Länge" wert={r.length ? meter(r.length) : linie.length > 1 ? '…' : '–'} />
          <Zahl titel="Höhenmeter" wert={r.drop != null ? `${r.drop}` : '–'} />
          <Zahl titel="Dauer" wert={sek != null ? `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, '0')}` : '–'} />
        </View>

        {r.status === 'recording' ? (
          <Animated.View entering={FadeIn} style={{ gap: 10 }}>
            <View style={styles.hinweis}>
              <Puls color={farbe.sos} groesse={9} />
              <Text style={styles.hinweisText}>Aufnahme läuft. Fahren Sie die Strecke ab, im Ziel beenden.</Text>
            </View>
            <Knopf titel="Aufnahme beenden" symbol="stop.fill" art="nacht" laedt={laedt} onPress={() => schritt(() => api.routeBeenden(r.id))} />
          </Animated.View>
        ) : offen ? (
          <Knopf titel="Nachfahren beenden" symbol="flag.checkered" art="nacht" laedt={laedt} onPress={() => schritt(() => api.nachfahrenBeenden(r.id, lauf.id))} />
        ) : (
          <Knopf
            titel={r.runs.length ? 'Nochmal nachfahren' : 'Nachfahren starten'}
            symbol="figure.skiing.downhill"
            art="orange"
            laedt={laedt}
            onPress={() => schritt(() => api.nachfahrenStarten(r.id))}
          />
        )}

        {lauf ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Ueberschrift>{offen ? 'Live-Rangliste' : `Ergebnis Durchgang ${r.runs.length}`}</Ueberschrift>
              {offen ? <Puls color={farbe.gut} groesse={8} /> : null}
            </View>
            <View style={styles.liste}>
              {lauf.results.map((e, i) => (
                <Animated.View key={e.student} layout={LinearTransition.springify().damping(18).stiffness(160)} entering={FadeInDown.delay(i * 40).springify()}>
                  <Platz e={e} erster={i === 0} gewaehlt={gewaehlt === e.student} onPress={() => setGewaehlt(gewaehlt === e.student ? null : e.student)} />
                </Animated.View>
              ))}
            </View>
            <Text style={styles.fein}>
              Gewertet wird die mittlere Abweichung zur Linie, kleiner ist besser. Unter 3 bis 5 m Unterschied entscheidet eher das GPS als das Kind.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

function RoutenKarte({ linie, aufnahme, spur, spurFarbe }: { linie: [number, number][]; aufnahme: boolean; spur?: [number, number][]; spurFarbe?: string }) {
  const karte = useRef<MapView>(null);
  const koords = linie.map(([latitude, longitude]) => ({ latitude, longitude }));
  const spurK = (spur || []).map(([latitude, longitude]) => ({ latitude, longitude }));
  const zuletzt = useRef(0);

  useEffect(() => {
    // Während der Aufnahme folgt die Karte dem Ende der Linie, sonst einmal alles einpassen
    if (!koords.length) return;
    if (aufnahme) {
      karte.current?.animateCamera({ center: koords[koords.length - 1], zoom: 16 }, { duration: 800 });
    } else if (zuletzt.current !== koords.length + spurK.length) {
      zuletzt.current = koords.length + spurK.length;
      karte.current?.fitToCoordinates([...koords, ...spurK], { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: true });
    }
  }, [koords.length, spurK.length, aufnahme]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={styles.karte}>
      <MapView
        ref={karte}
        style={StyleSheet.absoluteFill}
        initialRegion={koords.length ? region(koords) : undefined}
        showsPointsOfInterests={false}
        showsCompass={false}
        userInterfaceStyle="light"
        {...KARTE_ZOOM}
        onRegionChangeComplete={(reg) => insGebiet(karte, reg)}
      >
        <Pisten />
        {koords.length > 1 ? (
          <>
            <Polyline coordinates={koords} strokeColor="#ffffff" strokeWidth={9} lineCap="round" lineJoin="round" />
            <Polyline coordinates={koords} strokeColor={farbe.orange} strokeWidth={5} lineCap="round" lineJoin="round" lineDashPattern={aufnahme ? [2, 10] : undefined} />
          </>
        ) : null}
        {spurK.length > 1 ? (
          <>
            <Polyline coordinates={spurK} strokeColor="#ffffff" strokeWidth={7} lineCap="round" />
            <Polyline coordinates={spurK} strokeColor={spurFarbe || farbe.blau} strokeWidth={3.5} lineCap="round" />
          </>
        ) : null}
        {koords.length ? (
          <Marker coordinate={koords[0]} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.flagge, { backgroundColor: farbe.nacht }]}>
              <Text style={styles.flaggeText}>S</Text>
            </View>
          </Marker>
        ) : null}
        {koords.length > 1 && !aufnahme ? (
          <Marker coordinate={koords[koords.length - 1]} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.flagge, { backgroundColor: farbe.gelb }]}>
              <SymbolView name="flag.checkered" size={13} tintColor={farbe.nacht} />
            </View>
          </Marker>
        ) : null}
      </MapView>
      {koords.length < 2 ? (
        <View style={styles.warte}>
          <Text style={{ color: farbe.text2 }}>Warte auf die ersten Punkte vom Chip …</Text>
        </View>
      ) : null}
    </View>
  );
}

function Platz({ e, erster, gewaehlt, onPress }: { e: Ergebnis; erster: boolean; gewaehlt: boolean; onPress: () => void }) {
  const anteil = useSharedValue(e.progress ?? 0);
  useEffect(() => {
    anteil.value = withSpring(e.progress ?? 0, feder);
  }, [e.progress, anteil]);
  const fortschritt = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.02, anteil.value) }] }));
  const medaille = e.place && e.place <= 3 ? MEDAILLE[e.place - 1] : null;
  return (
    <Druck tief={0.98} haptik="auswahl" onPress={onPress} style={[styles.reihe, !erster && styles.trenn, gewaehlt && { backgroundColor: 'rgba(47,109,255,0.07)' }]}>
      <View style={[styles.platz, medaille ? { backgroundColor: medaille } : null]}>
        <Text style={[styles.platzText, medaille ? { color: '#fff' } : null]}>{e.place ?? '·'}</Text>
      </View>
      <Punkt name={e.name} color={e.color} groesse={34} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.name}>{e.name}</Text>
        {e.state === 'riding' ? (
          <View style={styles.balken}>
            <Animated.View style={[styles.balkenVoll, { backgroundColor: e.color || farbe.blau }, fortschritt]} />
          </View>
        ) : (
          <Text style={styles.klein}>{e.state === 'waiting' ? 'noch nicht am Start' : e.corridor != null ? `${e.corridor} % im 10-m-Band` : 'im Ziel'}</Text>
        )}
      </View>
      <Text style={[styles.wert, e.state !== 'finished' && { color: farbe.text3 }]}>
        {e.deviation != null ? `${String(e.deviation).replace('.', ',')} m` : '–'}
      </Text>
    </Druck>
  );
}

function Zahl({ titel, wert }: { titel: string; wert: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
      <Text style={styles.zahlTitel}>{titel}</Text>
      <Text style={styles.zahl}>{wert}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  karte: { height: 280, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: farbe.linie },
  warte: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(237,242,250,0.6)' },
  flagge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: '#fff' },
  flaggeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  zahlen: { flexDirection: 'row', backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', paddingVertical: 14 },
  zahlTitel: { fontSize: 12, color: farbe.text3, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  zahl: { fontFamily: schrift.halbfett, fontSize: 21, color: farbe.text, fontVariant: ['tabular-nums'] },
  hinweis: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  hinweisText: { flex: 1, color: farbe.text2, fontSize: 15 },
  liste: { backgroundColor: farbe.karte, borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  reihe: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 60, backgroundColor: farbe.karte },
  trenn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farbe.linie },
  platz: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: farbe.flaeche },
  platzText: { fontFamily: schrift.halbfett, fontSize: 14, color: farbe.text2 },
  name: { fontSize: 16, fontWeight: '600', color: farbe.text },
  klein: { color: farbe.text2, fontSize: 13 },
  balken: { height: 5, borderRadius: 3, backgroundColor: farbe.flaeche, overflow: 'hidden' },
  balkenVoll: { height: 5, borderRadius: 3, width: '100%', transformOrigin: 'left' },
  wert: { fontFamily: schrift.halbfett, fontSize: 17, color: farbe.text, fontVariant: ['tabular-nums'], minWidth: 58, textAlign: 'right' },
  fein: { color: farbe.text3, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
