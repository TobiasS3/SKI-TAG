// Anmelden mit Vorname und Code, wie auf dem Mietbeleg. Der Code bestimmt die Ansicht.
// Test-Codes (SKUL38 …) laufen mit Beispieldaten im Handy, alle anderen Codes fragt die App beim Server.

import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, type LoginFehler } from '@/data/api';
import { useSitzung } from '@/data/sitzung';
import { Druck, Knopf } from '@/ui/bausteine';
import { farbe, rund, schrift } from '@/theme';

const TEST = [
  { code: 'SKUL38', wer: 'Skilehrerin' },
  { code: 'PRIV55', wer: 'Privatlehrer' },
  { code: 'BURO42', wer: 'Skischul-Büro' },
  { code: 'K7M2X9', wer: 'Gast' },
  { code: 'BERG27', wer: 'Bergbahn' },
];

const FEHLER: Record<LoginFehler, string> = {
  unbekannt: 'Diesen Code kennen wir nicht. Bitte prüfen Sie den Mietbeleg.',
  name: 'Der Code stimmt, aber der Vorname passt nicht dazu.',
  gesperrt: 'Zu viele Versuche. Bitte warten Sie ein paar Minuten.',
  offline: 'Keine Verbindung zum Server. Ist das Handy im Internet?',
};

export default function Login() {
  const { anmelden } = useSitzung();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const codeFeld = useRef<ComponentRef<typeof TextInput>>(null);
  const wackeln = useSharedValue(0);
  const wackelStil = useAnimatedStyle(() => ({ transform: [{ translateX: wackeln.value }] }));

  async function los() {
    if (!name.trim() || code.trim().length < 4) {
      setFehler('Bitte Vorname und Code eingeben.');
      schuetteln();
      return;
    }
    setLaedt(true);
    setFehler(null);
    const r = await api.login(code, name);
    setLaedt(false);
    if (typeof r === 'string') {
      setFehler(FEHLER[r]);
      schuetteln();
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await anmelden(r);
  }

  function schuetteln() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    wackeln.value = withSequence(
      withTiming(-10, { duration: 50 }),
      withTiming(9, { duration: 70 }),
      withTiming(-6, { duration: 70 }),
      withTiming(3, { duration: 70 }),
      withTiming(0, { duration: 60 }),
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: farbe.nacht }}>
      <LinearGradient colors={['#1c2b57', farbe.nacht, '#05091a']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <Schnee />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View entering={FadeIn.duration(700)} style={{ marginBottom: 28, paddingHorizontal: 4 }}>
            <Text style={styles.marke}>SkiTag</Text>
            <Text style={styles.unter}>Notruf und Ortung am Berg. Melden Sie sich mit Vorname und Code an, wie auf dem Mietbeleg.</Text>
          </Animated.View>

          {/* Einblenden außen, Wackeln innen: sonst überschreibt die Einblende-Animation das transform vom Wackeln */}
          <Animated.View entering={FadeInDown.delay(120).springify().damping(18)}>
          <Animated.View style={[styles.blatt, wackelStil]}>
            <Text style={styles.label}>Vorname</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="z. B. Anna"
              placeholderTextColor={farbe.text3}
              style={styles.feld}
              autoCapitalize="words"
              autoComplete="given-name"
              textContentType="givenName"
              returnKeyType="next"
              onSubmitEditing={() => codeFeld.current?.focus()}
            />
            <Text style={[styles.label, { marginTop: 14 }]}>Code</Text>
            <TextInput
              ref={codeFeld}
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              placeholder="6 Zeichen"
              placeholderTextColor={farbe.text3}
              style={[styles.feld, styles.codeFeld]}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              returnKeyType="go"
              onSubmitEditing={los}
            />
            {fehler ? (
              <Animated.Text entering={FadeIn.duration(200)} style={styles.fehler}>
                {fehler}
              </Animated.Text>
            ) : null}
            <Knopf titel="Anmelden" onPress={los} laedt={laedt} style={{ marginTop: 18 }} />
          </Animated.View>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(260).springify().damping(18)} style={{ marginTop: 22 }}>
            <Text style={styles.testTitel}>Zum Ausprobieren (Beispieldaten im Handy)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
              {TEST.map((t) => (
                <Druck
                  key={t.code}
                  haptik="auswahl"
                  onPress={() => {
                    setCode(t.code);
                    setFehler(null);
                  }}
                  style={[styles.test, code === t.code && styles.testAktiv]}
                >
                  <Text style={styles.testCode}>{t.code}</Text>
                  <Text style={styles.testWer}>{t.wer}</Text>
                </Druck>
              ))}
            </ScrollView>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Leiser Schneefall im Hintergrund. Bei „Bewegung reduzieren“ bleibt er stehen. */
function Schnee() {
  const flocken = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        x: (i * 137) % 100,
        groesse: 2 + ((i * 7) % 4),
        dauer: 9000 + ((i * 1733) % 7000),
        start: (i * 0.37) % 1,
        drift: ((i % 5) - 2) * 9,
      })),
    [],
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flocken.map((f, i) => (
        <Flocke key={i} {...f} />
      ))}
    </View>
  );
}

function Flocke({ x, groesse, dauer, start, drift }: { x: number; groesse: number; dauer: number; start: number; drift: number }) {
  const h = Dimensions.get('window').height;
  const weniger = useReducedMotion();
  const t = useSharedValue(start);
  useEffect(() => {
    if (weniger) return;
    t.value = withSequence(
      withTiming(1, { duration: dauer * (1 - start), easing: Easing.linear }),
      withRepeat(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: dauer, easing: Easing.linear })), -1),
    );
  }, [t, dauer, start, weniger]);
  const stil = useAnimatedStyle(() => ({
    transform: [{ translateY: -20 + t.value * (h + 40) }, { translateX: Math.sin(t.value * Math.PI * 2) * drift }],
    opacity: 0.15 + 0.45 * Math.sin(t.value * Math.PI),
  }));
  return <Animated.View style={[{ position: 'absolute', left: `${x}%`, width: groesse, height: groesse, borderRadius: groesse, backgroundColor: '#fff' }, stil]} />;
}

const styles = StyleSheet.create({
  marke: { fontFamily: schrift.titel, fontSize: 52, color: '#fff', letterSpacing: -1.5 },
  unter: { color: 'rgba(255,255,255,0.72)', fontSize: 16, lineHeight: 23, marginTop: 8, maxWidth: 340 },
  blatt: { backgroundColor: '#fff', borderRadius: rund.xl, borderCurve: 'continuous', padding: 20 },
  label: { fontSize: 13, fontWeight: '600', color: farbe.text2, marginBottom: 6 },
  feld: {
    height: 52,
    borderRadius: rund.m,
    borderCurve: 'continuous',
    backgroundColor: farbe.flaeche,
    paddingHorizontal: 16,
    fontSize: 17,
    color: farbe.text,
  },
  codeFeld: { fontFamily: schrift.halbfett, letterSpacing: 4, fontSize: 20 },
  fehler: { color: farbe.sos, marginTop: 12, fontSize: 14, lineHeight: 19 },
  testTitel: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginBottom: 8, paddingHorizontal: 4 },
  test: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: rund.m,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  testAktiv: { backgroundColor: 'rgba(255,255,255,0.2)', borderColor: 'rgba(255,255,255,0.4)' },
  testCode: { color: '#fff', fontFamily: schrift.halbfett, fontSize: 15, letterSpacing: 1.5 },
  testWer: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 2 },
});
