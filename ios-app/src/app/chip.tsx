// Einmal nach der Ansicht-Wahl: Der Miet-Chip verbindet sich. Dunkler Bildschirm, Chip in der Mitte,
// das Symbol der gewählten Ansicht landet auf ihm, Statuszeilen haken sich ab, dann öffnet sich die Karte.

import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useAngemeldet } from '@/data/sitzung';
import { MODUS_FARBE, MODUS_SYMBOL, useGast } from '@/gast/gast';
import { t } from '@/gast/kern';
import { farbe, schrift } from '@/theme';

const SCHRITT_MS = 380;
const HALTEN_MS = 650;

export default function ChipVerbinden() {
  const s = useAngemeldet();
  const { ich, modus, weiter, gruppe } = useGast();
  const [zeilen, setZeilen] = useState<[string, string][]>([]);
  const [verbunden, setVerbunden] = useState(false);
  const ichRef = useRef(ich);
  ichRef.current = ich;

  const chip = useSharedValue(0);
  const flieger = useSharedValue(0);
  const ring = useSharedValue(0);
  const haken = useSharedValue(0);

  useEffect(() => {
    // Symbol der Ansicht schwebt herein und landet, dann springt der Chip
    flieger.value = withSequence(withSpring(1, { damping: 14, stiffness: 120 }), withDelay(120, withTiming(2, { duration: 320 })));
    chip.value = withDelay(520, withSpring(1, { damping: 11, stiffness: 160 }));
    ring.value = withDelay(600, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1));

    const timer: ReturnType<typeof setTimeout>[] = [];
    timer.push(
      setTimeout(() => {
        const p = ichRef.current;
        const liste: [string, string][] = [[t('chip.step.signal'), '▮▮▮▮']];
        liste.push([t('chip.step.gps'), p ? `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : '…']);
        liste.push([t('chip.battery'), p?.battery != null ? `${p.battery} %` : '…']);
        if (modus !== 'solo' && (gruppe || s.group)) liste.push([t('chip.step.group'), t('group.title')]);
        liste.push([t('chip.step.sos'), t('chip.step.ready')]);
        liste.forEach((z, k) =>
          timer.push(
            setTimeout(() => {
              setZeilen((alt) => [...alt, z]);
              Haptics.selectionAsync().catch(() => {});
            }, k * SCHRITT_MS),
          ),
        );
        timer.push(
          setTimeout(() => {
            setVerbunden(true);
            haken.value = withSpring(1, { damping: 12, stiffness: 180 });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            timer.push(setTimeout(weiter, HALTEN_MS));
          }, liste.length * SCHRITT_MS + 150),
        );
      }, 900),
    );
    return () => timer.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fliegerStil = useAnimatedStyle(() => ({
    opacity: flieger.value < 1 ? flieger.value : 2 - flieger.value,
    transform: [{ translateY: (1 - Math.min(flieger.value, 1)) * 260 }, { scale: flieger.value < 1 ? 1.1 : 1.1 - 0.5 * (flieger.value - 1) }],
  }));
  const chipStil = useAnimatedStyle(() => ({ opacity: Math.min(1, chip.value * 2), transform: [{ scale: 0.4 + 0.6 * chip.value }] }));
  const ringStil = (verzug: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => {
      const v = (ring.value + verzug) % 1;
      return { opacity: chip.value * (1 - v) * 0.5, transform: [{ scale: 1 + v * 1.6 }] };
    });
  const r1 = ringStil(0);
  const r2 = ringStil(0.33);
  const r3 = ringStil(0.66);
  const hakenStil = useAnimatedStyle(() => ({ opacity: haken.value, transform: [{ scale: 0.5 + 0.5 * haken.value }] }));

  return (
    <View style={styles.grund}>
      <View style={styles.buehne}>
        {[r1, r2, r3].map((st, i) => (
          <Animated.View key={i} style={[styles.ring, st]} />
        ))}
        <Animated.View style={[styles.chip, chipStil]}>
          <View style={[styles.led, verbunden && { backgroundColor: farbe.gut }]} />
          <View style={styles.sos}>
            <Text style={styles.sosText}>SOS</Text>
          </View>
          <Animated.View style={[styles.haken, hakenStil]}>
            <SymbolView name="checkmark" size={18} tintColor="#fff" weight="bold" />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.flieger, { backgroundColor: MODUS_FARBE[modus] }, fliegerStil]}>
          <SymbolView name={MODUS_SYMBOL[modus]} size={44} tintColor="#fff" />
        </Animated.View>
      </View>
      <Text style={styles.id}>{s.chip}</Text>
      <Text style={styles.status}>{verbunden ? t('chip.connected') : t('chip.connecting')}</Text>
      <View style={styles.zeilen}>
        {zeilen.map(([a, b]) => (
          <Animated.View key={a} entering={FadeInDown.springify().damping(16)} style={styles.zeile}>
            <SymbolView name="checkmark.circle.fill" size={18} tintColor={farbe.gut} />
            <Text style={styles.zeileText}>{a}</Text>
            <Text style={styles.zeileWert}>{b}</Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grund: { flex: 1, backgroundColor: '#05080f', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  buehne: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 112, height: 112, borderRadius: 36, borderWidth: 2, borderColor: '#fff' },
  chip: {
    width: 112, height: 112, borderRadius: 34, backgroundColor: '#1a2340', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.18)', shadowColor: farbe.blau, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
  led: { position: 'absolute', top: 14, width: 8, height: 8, borderRadius: 4, backgroundColor: farbe.gelb },
  sos: { width: 54, height: 54, borderRadius: 27, backgroundColor: farbe.sos, alignItems: 'center', justifyContent: 'center' },
  sosText: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.5 },
  haken: { position: 'absolute', right: -8, bottom: -8, width: 32, height: 32, borderRadius: 16, backgroundColor: farbe.gut, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#05080f' },
  flieger: { position: 'absolute', width: 112, height: 112, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  id: { marginTop: 8, color: 'rgba(255,255,255,0.6)', fontSize: 14, fontVariant: ['tabular-nums'], letterSpacing: 1 },
  status: { marginTop: 6, color: '#fff', fontFamily: schrift.titel, fontSize: 24 },
  zeilen: { marginTop: 22, alignSelf: 'stretch', gap: 10, minHeight: 190 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zeileText: { color: 'rgba(255,255,255,0.85)', fontSize: 16, flex: 1 },
  zeileWert: { color: '#fff', fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
