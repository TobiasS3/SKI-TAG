// Notruf aus der App, mit denselben drei Sicherungen wie im Browser (keine Fehlalarme):
//   1. Knopf 3 Sekunden halten (Loslassen = abgebrochen)
//   2. 5 Sekunden Countdown mit großem „Abbrechen“
//   3. Erst dann geht der Alarm an den nächsten Mitarbeiter
// Danach: Karte mit Helfer, Ankunftszeit, Notrufnummern und „Mir geht’s gut“.

import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { farbe, schrift } from '@/theme';
import { useGast, type Notruf } from './gast';
import { abstand, config, getLang, himmelsrichtung, richtung, strecke, t, uhr } from './kern';

const HALTEN_MS = 3000;
const COUNTDOWN_S = 5;
const AnimCircle = Animated.createAnimatedComponent(Circle);

/** Wo ist der Helfer gerade? (Testdaten: fährt in der berechneten Zeit zum Gast) */
export function helferStand(a: Notruf, jetzt = Date.now()) {
  const vergangen = ((jetzt - a.sentAt) / 1000) * (config.fakeData ? config.simSpeed : 1);
  const f = Math.min(1, vergangen / a.eta);
  return {
    f,
    pos: [a.staffStart[0] + (a.pos[0] - a.staffStart[0]) * f, a.staffStart[1] + (a.pos[1] - a.staffStart[1]) * f] as [number, number],
    rest: Math.max(0, a.eta - vergangen),
  };
}

/** Der runde SOS-Knopf unten rechts auf der Karte */
export function SosKnopf({ unten }: { unten: number }) {
  const { notruf, notrufSenden, melden } = useGast();
  const f = useSharedValue(0);
  const [zahl, setZahl] = useState<number | null>(null);
  const [tipp, setTipp] = useState<string | null>(null);
  const [phase, setPhase] = useState<'aus' | 'countdown' | 'senden' | 'fehler'>('aus');
  const start = useRef(0);
  const takt = useRef<ReturnType<typeof setInterval> | null>(null);
  const tippTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const geschafft = () => {
    aufhoeren();
    setPhase('countdown');
  };

  function aufhoeren() {
    if (takt.current) clearInterval(takt.current);
    takt.current = null;
    start.current = 0;
    setZahl(null);
  }

  function los() {
    if (notruf || start.current) return;
    start.current = Date.now();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setTipp(t('sos.keepHolding'));
    setZahl(3);
    f.value = withTiming(1, { duration: HALTEN_MS, easing: Easing.linear }, (fertig) => {
      if (fertig) runOnJS(geschafft)();
    });
    takt.current = setInterval(() => {
      const rest = Math.ceil((HALTEN_MS - (Date.now() - start.current)) / 1000);
      if (rest > 0) {
        setZahl(rest);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      }
    }, 1000);
  }

  function loslassen() {
    if (!start.current) return;
    const gehalten = Date.now() - start.current;
    cancelAnimation(f);
    f.value = withTiming(0, { duration: 200 });
    aufhoeren();
    if (gehalten < HALTEN_MS) {
      // Kurz angetippt: erklären statt auslösen
      setTipp(t('sos.holdHint'));
      if (tippTimer.current) clearTimeout(tippTimer.current);
      tippTimer.current = setTimeout(() => setTipp(null), 2600);
    }
  }

  useEffect(() => () => aufhoeren(), []);

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: 2 * Math.PI * 34 * (1 - f.value) }));
  const knopfStil = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.12 * f.value }] }));

  async function senden() {
    setPhase('senden');
    const ok = await notrufSenden();
    if (ok) {
      setPhase('aus');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } else setPhase('fehler');
  }

  if (notruf) return null;
  return (
    <>
      <View style={[styles.wrap, { bottom: unten }]} pointerEvents="box-none">
        {tipp ? (
          <Animated.View entering={FadeIn} exiting={FadeOut} style={styles.tipp}>
            <Text style={styles.tippText}>{tipp}</Text>
          </Animated.View>
        ) : null}
        <Pressable onPressIn={los} onPressOut={loslassen} accessibilityRole="button" accessibilityLabel={t('sos.button')} hitSlop={8}>
          <Animated.View style={[styles.knopf, knopfStil]}>
            <Svg width={80} height={80} style={StyleSheet.absoluteFill}>
              <Circle cx={40} cy={40} r={34} stroke="rgba(255,255,255,0.35)" strokeWidth={4} fill="none" />
              <AnimCircle
                cx={40}
                cy={40}
                r={34}
                stroke="#fff"
                strokeWidth={4}
                fill="none"
                strokeLinecap="round"
                strokeDasharray={[2 * Math.PI * 34, 2 * Math.PI * 34]}
                animatedProps={ringProps}
                rotation={-90}
                origin="40, 40"
              />
            </Svg>
            <Text style={styles.sos}>{zahl ?? 'SOS'}</Text>
            {zahl == null ? <Text style={styles.sub}>{t('sos.hold')}</Text> : null}
          </Animated.View>
        </Pressable>
      </View>
      <Modal visible={phase !== 'aus'} animationType="fade" transparent={false} presentationStyle="fullScreen" onRequestClose={() => {}}>
        {phase === 'countdown' ? (
          <Countdown
            onAbbrechen={() => {
              setPhase('aus');
              melden(t('sos.cancelled'), 'checkmark');
            }}
            onSenden={senden}
          />
        ) : phase === 'senden' ? (
          <Senden />
        ) : (
          <Fehler onZu={() => setPhase('aus')} />
        )}
      </Modal>
    </>
  );
}

function Countdown({ onAbbrechen, onSenden }: { onAbbrechen: () => void; onSenden: () => void }) {
  const [rest, setRest] = useState(COUNTDOWN_S);
  const ring = useSharedValue(1);
  const tick = useSharedValue(1);
  const gesendet = useRef(false);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    ring.value = withTiming(0, { duration: COUNTDOWN_S * 1000, easing: Easing.linear });
    const id = setInterval(() => {
      setRest((r) => {
        const n = r - 1;
        tick.value = withSequence(withTiming(1.25, { duration: 90 }), withSpring(1));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        if (n <= 0 && !gesendet.current) {
          gesendet.current = true;
          clearInterval(id);
          setTimeout(onSenden, 0);
        }
        return Math.max(n, 0);
      });
    }, 1000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const r = 92;
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: 2 * Math.PI * r * (1 - ring.value) }));
  const zahlStil = useAnimatedStyle(() => ({ transform: [{ scale: tick.value }] }));

  return (
    <View style={[styles.voll, { backgroundColor: '#c5121b' }]}>
      <Animated.View entering={FadeInDown.springify().damping(18)} style={{ alignItems: 'center', gap: 14 }}>
        <View style={styles.kicker}>
          <SymbolView name="exclamationmark.triangle.fill" size={16} tintColor="#fff" />
          <Text style={styles.kickerText}>{t('sos.countdownKicker')}</Text>
        </View>
        <Text style={styles.vollTitel}>{t('sos.countdownTitle')}</Text>
        <View style={{ width: 210, height: 210, alignItems: 'center', justifyContent: 'center', marginVertical: 10 }}>
          <Svg width={210} height={210} style={StyleSheet.absoluteFill}>
            <Circle cx={105} cy={105} r={r} stroke="rgba(255,255,255,0.25)" strokeWidth={8} fill="none" />
            <AnimCircle cx={105} cy={105} r={r} stroke="#fff" strokeWidth={8} fill="none" strokeLinecap="round"
              strokeDasharray={[2 * Math.PI * r, 2 * Math.PI * r]} animatedProps={ringProps} rotation={-90} origin="105, 105" />
          </Svg>
          <Animated.Text style={[styles.count, zahlStil]}>{rest}</Animated.Text>
        </View>
        <Text style={styles.vollText}>{t('sos.countdownText')}</Text>
      </Animated.View>
      <Pressable onPress={onAbbrechen} style={({ pressed }) => [styles.abbrechen, pressed && { transform: [{ scale: 0.97 }] }]}>
        <SymbolView name="xmark" size={20} tintColor="#c5121b" weight="bold" />
        <Text style={styles.abbrechenText}>{t('sos.cancel')}</Text>
      </Pressable>
      <Pressable onPress={() => !gesendet.current && ((gesendet.current = true), onSenden())} hitSlop={12}>
        <Text style={styles.sofort}>{t('sos.sendNow')}</Text>
      </Pressable>
    </View>
  );
}

function Senden() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1);
  }, [p]);
  const welle = (v: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => {
      const x = (p.value + v) % 1;
      return { opacity: 1 - x, transform: [{ scale: 0.6 + x * 1.6 }] };
    });
  const w = [welle(0), welle(0.33), welle(0.66)];
  return (
    <View style={[styles.voll, { backgroundColor: '#c5121b' }]}>
      <View style={{ width: 160, height: 160, alignItems: 'center', justifyContent: 'center' }}>
        {w.map((st, i) => (
          <Animated.View key={i} style={[styles.welle, st]} />
        ))}
        <SymbolView name="antenna.radiowaves.left.and.right" size={44} tintColor="#fff" />
      </View>
      <Text style={styles.vollTitel}>{t('sos.sending')}</Text>
      <Text style={styles.vollText}>{t('sos.sendingText')}</Text>
    </View>
  );
}

function Fehler({ onZu }: { onZu: () => void }) {
  return (
    <View style={[styles.voll, { backgroundColor: farbe.nacht }]}>
      <Text style={styles.vollTitel}>{t('sos.failed')}</Text>
      <Text style={styles.vollText}>{t('sos.failedText')}</Text>
      <Pressable onPress={() => Linking.openURL('tel:140')} style={[styles.abbrechen, { backgroundColor: farbe.sos }]}>
        <SymbolView name="phone.fill" size={20} tintColor="#fff" />
        <Text style={[styles.abbrechenText, { color: '#fff' }]}>{t('sos.call140')}</Text>
      </Pressable>
      <Pressable onPress={onZu} hitSlop={12}>
        <Text style={styles.sofort}>{t('cancel')}</Text>
      </Pressable>
    </View>
  );
}

/** Aktiver Notruf: Karte unten mit Helfer, Ankunft, Nummern. Läuft jede Sekunde weiter. */
export function NotrufKarte({ unten }: { unten: number }) {
  const { notruf, notrufBeenden } = useGast();
  const [, setTick] = useState(0);
  const [klein, setKlein] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!notruf) return null;
  const s = helferStand(notruf);
  const weg = abstand(s.pos, notruf.pos);
  const da = s.f >= 1;
  const dir = himmelsrichtung(richtung(notruf.pos, notruf.staffStart), getLang());

  const beenden = () =>
    Alert.alert(t('sos.end.title'), t('sos.end.text'), [
      { text: t('sos.end.keep'), style: 'cancel' },
      { text: t('sos.end.ok'), style: 'destructive', onPress: () => notrufBeenden() },
    ]);

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={[styles.aktiv, { bottom: unten }]}>
      <Pressable onPress={() => setKlein((k) => !k)} style={styles.aktivKopf}>
        <View style={styles.live}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{t('sos.active')}</Text>
        </View>
        <Text style={styles.aktivId}>{notruf.id}</Text>
        <SymbolView name={klein ? 'chevron.up' : 'chevron.down'} size={14} tintColor="rgba(255,255,255,0.8)" />
      </Pressable>
      <Text style={styles.aktivTitel}>{da ? t('sos.arrived', { name: notruf.staff.name }) : t('sos.onTheWay')}</Text>
      <View style={styles.helfer}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{notruf.staff.name[0]}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.helferName}>{notruf.staff.name}</Text>
          <Text style={styles.helferRolle}>{[notruf.staff.role, notruf.staff.station].filter(Boolean).join(', ')}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.eta}>{da ? '0' : String(Math.max(1, Math.round(s.rest / 60)))}</Text>
          <Text style={styles.etaMin}>min</Text>
        </View>
      </View>
      <View style={styles.balken}>
        <View style={[styles.balkenFuell, { width: `${s.f * 100}%` }]} />
      </View>
      {!klein ? (
        <>
          <View style={styles.meta}>
            <Text style={styles.metaText}>{t('sos.distance', { dist: strecke(weg), dir })}</Text>
            <Text style={styles.metaText}>{t('sos.sentAt', { time: uhr(new Date(notruf.sentAt)) })}</Text>
          </View>
          <Text style={styles.rat}>{t('sos.stay')}</Text>
          <Text style={styles.koord}>{`${notruf.pos[0].toFixed(5)}, ${notruf.pos[1].toFixed(5)}`}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => Linking.openURL('tel:140')} style={[styles.ruf, { flex: 1.4, backgroundColor: '#fff' }]}>
              <SymbolView name="phone.fill" size={16} tintColor={farbe.sos} />
              <Text style={[styles.rufText, { color: farbe.sos }]}>{t('sos.call140')}</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL('tel:112')} style={[styles.ruf, { flex: 1 }]}>
              <SymbolView name="phone.fill" size={16} tintColor="#fff" />
              <Text style={styles.rufText}>112</Text>
            </Pressable>
          </View>
          <Pressable onPress={beenden} style={styles.gut}>
            <SymbolView name="checkmark" size={15} tintColor="rgba(255,255,255,0.9)" />
            <Text style={styles.gutText}>{t('sos.imOk')}</Text>
          </Pressable>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 8 },
  knopf: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: farbe.sos, alignItems: 'center', justifyContent: 'center',
    shadowColor: farbe.sos, shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 },
  },
  sos: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 0.5, fontVariant: ['tabular-nums'] },
  sub: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '700', marginTop: -2, textTransform: 'uppercase' },
  tipp: { backgroundColor: farbe.nacht, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 220 },
  tippText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  voll: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 },
  kicker: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  kickerText: { color: '#fff', fontWeight: '800', fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
  vollTitel: { color: '#fff', fontFamily: schrift.titel, fontSize: 30, textAlign: 'center', letterSpacing: -0.4 },
  vollText: { color: 'rgba(255,255,255,0.9)', fontSize: 17, lineHeight: 24, textAlign: 'center', maxWidth: 320 },
  count: { color: '#fff', fontSize: 96, fontWeight: '800', fontVariant: ['tabular-nums'] },
  abbrechen: { marginTop: 18, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 22, height: 64, alignSelf: 'stretch' },
  abbrechenText: { color: '#c5121b', fontSize: 20, fontWeight: '800' },
  sofort: { color: 'rgba(255,255,255,0.85)', fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  welle: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: '#fff' },
  aktiv: {
    position: 'absolute', left: 12, right: 12, backgroundColor: '#c5121b', borderRadius: 26, padding: 16, gap: 10,
    shadowColor: '#7a0a10', shadowOpacity: 0.4, shadowRadius: 20, shadowOffset: { width: 0, height: 10 },
  },
  aktivKopf: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontWeight: '800', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.8 },
  aktivId: { color: 'rgba(255,255,255,0.75)', fontSize: 13, fontVariant: ['tabular-nums'] },
  aktivTitel: { color: '#fff', fontFamily: schrift.titel, fontSize: 24 },
  helfer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#c5121b', fontWeight: '800', fontSize: 18 },
  helferName: { color: '#fff', fontWeight: '700', fontSize: 17 },
  helferRolle: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
  eta: { color: '#fff', fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  etaMin: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: -4 },
  balken: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  balkenFuell: { height: '100%', backgroundColor: '#fff', borderRadius: 3 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  metaText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, flexShrink: 1 },
  rat: { color: '#fff', fontSize: 15, lineHeight: 21, fontWeight: '600' },
  koord: { color: 'rgba(255,255,255,0.75)', fontSize: 13, fontVariant: ['tabular-nums'] },
  ruf: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 48, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.22)' },
  rufText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  gut: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  gutText: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', fontSize: 15 },
});
