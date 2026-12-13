// „Wie fahren Sie heute?“ nach dem Login als Gast. Ein Skifahrer carvt von Box zu Box: An jedem Schwung
// staubt Schnee und die Box klappt genau dort auf. Antippen → Symbol wächst, dann kommt der Chip.

import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { MODI, MODUS_FARBE, MODUS_SYMBOL, useGast, type Modus } from '@/gast/gast';
import { t } from '@/gast/kern';
import { Skifahrer, glatteSpur } from '@/gast/skifahrer';
import { farbe, schrift } from '@/theme';

const AnimPath = Animated.createAnimatedComponent(Path);
const DAUER = 2500;

export default function ModusWahl() {
  const { setModus, weiter } = useGast();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const ruhig = useReducedMotion();
  const [liste, setListe] = useState<LayoutRectangle | null>(null);
  const [boxen, setBoxen] = useState<(LayoutRectangle | null)[]>([null, null, null]);
  const [offen, setOffen] = useState<boolean[]>([false, false, false]);
  const [flocken, setFlocken] = useState<{ id: number; x: number; y: number; seite: number }[]>([]);
  const [gewaehlt, setGewaehlt] = useState<Modus | null>(null);
  const [gefahren, setGefahren] = useState(false);
  const kopf = useSharedValue(0);

  useEffect(() => {
    kopf.value = withDelay(150, withTiming(1, { duration: 600 }));
  }, [kopf]);

  // Spur aus den Boxen: von rechts herein, Schwung rechts an Box 1, links an Box 2, rechts an Box 3, unten raus
  const spur = useMemo(() => {
    if (!liste || boxen.some((b) => !b)) return null;
    const r = boxen.map((b) => ({ top: liste.y + b!.y, h: b!.height }));
    const rand = Math.min(34, W * 0.08);
    const spitzen = r.map((b, i): [number, number] => [i % 2 ? rand : W - rand, b.top + b.h * 0.5]);
    const s = glatteSpur([[W + 50, r[0].top - 20], ...spitzen, [W * 0.3, Math.min(H + 80, r[2].top + r[2].h + 140)]]);
    // Wo auf der Spur liegen die Schwünge?
    const bei = spitzen.map(([ax, ay]) => {
      let best = 0;
      let bestD = Infinity;
      s.xs.forEach((x, i) => {
        const dd = (x - ax) ** 2 + (s.ys[i] - ay) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = s.len[i];
        }
      });
      return best;
    });
    return { ...s, spitzen, bei };
  }, [liste, boxen, W, H]);

  const fortschritt = useSharedValue(0);

  const oeffne = useCallback(
    (i: number) => {
      setOffen((o) => (o[i] ? o : o.map((v, k) => (k === i ? true : v))));
      if (!spur) return;
      const [x, y] = spur.spitzen[i];
      const seite = i % 2 ? -1 : 1;
      const neu = Array.from({ length: 14 }, (_, k) => ({ id: Date.now() + k + i * 100, x, y, seite }));
      setFlocken((f) => [...f, ...neu]);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    },
    [spur],
  );

  // Losfahren, sobald die Boxen vermessen sind
  useEffect(() => {
    if (!spur) return;
    if (ruhig) {
      setOffen([true, true, true]);
      setGefahren(true);
      return;
    }
    fortschritt.value = withTiming(1, { duration: DAUER, easing: Easing.linear }, (fertig) => {
      if (fertig) runOnJS(setGefahren)(true);
    });
  }, [spur, ruhig, fortschritt]);

  useEffect(() => {
    if (gefahren) setOffen([true, true, true]);
  }, [gefahren]);

  // Erst anschieben, dann gleichmäßig carven, unten auslaufen
  const laenge = (x: number) => {
    'worklet';
    const e = 0.4 * x + 0.6 * (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
    return e * (spur ? spur.total : 0);
  };

  const geoeffnet = useSharedValue(0);
  useAnimatedReaction(
    () => laenge(fortschritt.value),
    (len) => {
      if (!spur) return;
      for (let i = 0; i < 3; i += 1) {
        const bit = 1 << i;
        if (!(geoeffnet.value & bit) && len >= spur.bei[i] - 8) {
          geoeffnet.value |= bit;
          runOnJS(oeffne)(i);
        }
      }
    },
    [spur, oeffne],
  );

  const spurProps = useAnimatedProps(() => {
    const total = spur ? spur.total : 1;
    return { strokeDashoffset: total - laenge(fortschritt.value) };
  });

  const fahrerStil = useAnimatedStyle(() => {
    if (!spur) return { opacity: 0 };
    const len = laenge(fortschritt.value);
    const L = spur.len;
    let i = 1;
    while (i < L.length - 1 && L[i] < len) i += 1;
    const j = Math.min(L.length - 1, i + 2);
    const x = spur.xs[i];
    const y = spur.ys[i];
    const dx = spur.xs[j] - x;
    const dy = spur.ys[j] - y;
    const blick = dx > 0 ? -1 : 1; // Skifahrer schaut im Bild nach links
    const neigung = (Math.atan2(dy, Math.abs(dx) + 0.001) * 180) / Math.PI;
    const kipp = Math.max(-28, Math.min(28, neigung * 0.45)) * (blick === 1 ? -1 : 1);
    return {
      opacity: fortschritt.value > 0 && fortschritt.value < 1 ? 1 : 0,
      transform: [{ translateX: x - 30 }, { translateY: y - 52 }, { rotate: `${kipp}deg` }, { scaleX: blick }],
    };
  });

  const kopfStil = useAnimatedStyle(() => ({ opacity: kopf.value, transform: [{ translateY: (1 - kopf.value) * -10 }] }));
  const spurStil = useAnimatedStyle(() => ({ opacity: withTiming(gefahren ? 0.35 : 1, { duration: 900 }) }));

  function waehle(m: Modus) {
    if (gewaehlt) return;
    setGewaehlt(m);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setModus(m);
    setTimeout(weiter, ruhig ? 0 : 850);
  }

  return (
    <View style={{ flex: 1, backgroundColor: farbe.nacht }}>
      <LinearGradient colors={['#0b1226', '#14214a', '#0b1226']} style={StyleSheet.absoluteFill} />
      {spur ? (
        <Animated.View style={[StyleSheet.absoluteFill, spurStil]} pointerEvents="none">
          <Svg width={W} height={H}>
            <AnimPath d={spur.d} stroke="#fff" strokeWidth={20} strokeOpacity={0.16} fill="none" strokeLinecap="round" strokeDasharray={[spur.total, spur.total]} animatedProps={spurProps} />
            <AnimPath d={spur.d} stroke="#fff" strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={[spur.total, spur.total]} animatedProps={spurProps} />
          </Svg>
        </Animated.View>
      ) : null}

      <View style={[styles.inhalt, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <Animated.View style={[styles.kopf, kopfStil, gewaehlt && { opacity: 0 }]}>
          <Text style={styles.titel}>{t('mode.title')}</Text>
          <ChipHinweis />
        </Animated.View>
        <View style={{ gap: 14 }} onLayout={(e) => setListe(e.nativeEvent.layout)}>
          {MODI.map((m, i) => (
            <Box
              key={m}
              modus={m}
              offen={offen[i]}
              seite={i % 2 ? -1 : 1}
              spitze={spur?.spitzen[i]}
              liste={liste}
              gewaehlt={gewaehlt}
              onLayout={(r) => setBoxen((b) => b.map((x, k) => (k === i ? r : x)))}
              onPress={() => waehle(m)}
            />
          ))}
        </View>
      </View>

      {flocken.map((f) => (
        <Flocke key={f.id} {...f} onEnde={() => setFlocken((l) => l.filter((x) => x.id !== f.id))} />
      ))}
      <Animated.View style={[styles.fahrer, fahrerStil]} pointerEvents="none">
        <Skifahrer />
      </Animated.View>
    </View>
  );
}

/** „Jederzeit änderbar“ mit dem Stück Kopfleiste (Wetter + Chip-Knopf), der Chip-Knopf orange umrandet */
function ChipHinweis() {
  return (
    <View style={styles.hinweis}>
      <View style={{ flex: 1 }}>
        <Text style={styles.hinweisTitel}>{t('mode.hintTitle')}</Text>
        <Text style={styles.hinweisText}>{t('mode.hint')}</Text>
      </View>
      <View style={styles.leiste}>
        <View style={styles.pille}>
          <Text style={styles.pilleKlein}>{t('tab.weather')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <SymbolView name="cloud.fill" size={13} tintColor="#fff" />
            <Text style={styles.pilleWert}>5°</Text>
          </View>
        </View>
        <View style={[styles.pille, styles.chipPille]}>
          <View style={styles.akku}>
            <View style={[styles.akkuFuell, { width: '90%' }]} />
          </View>
          <SymbolView name="arrow.up.left.and.arrow.down.right" size={11} tintColor="#fff" />
        </View>
      </View>
    </View>
  );
}

function Box({
  modus, offen, seite, spitze, liste, gewaehlt, onLayout, onPress,
}: {
  modus: Modus;
  offen: boolean;
  seite: number;
  spitze?: [number, number];
  liste: LayoutRectangle | null;
  gewaehlt: Modus | null;
  onLayout: (r: LayoutRectangle) => void;
  onPress: () => void;
}) {
  const auf = useSharedValue(0);
  const druck = useSharedValue(1);
  const weg = useSharedValue(0);
  const symbol = useSharedValue(1);
  const [r, setR] = useState<LayoutRectangle | null>(null);

  useEffect(() => {
    if (offen) auf.value = withSpring(1, { damping: 16, stiffness: 140, mass: 0.9 });
  }, [offen, auf]);

  useEffect(() => {
    if (!gewaehlt) return;
    if (gewaehlt === modus) {
      symbol.value = withSpring(1.35, { damping: 9, stiffness: 160 });
      weg.value = withDelay(420, withTiming(1, { duration: 380 }));
    } else {
      weg.value = withTiming(1, { duration: 260 });
    }
  }, [gewaehlt, modus, symbol, weg]);

  // Box wächst aus dem Schwung heraus (Ursprung = Stelle des Schwungs)
  const ursprung = useMemo(() => {
    if (!r || !spitze || !liste) return '50% 50%';
    const ox = Math.min(Math.max(spitze[0] - (liste.x + r.x), 0), r.width);
    const oy = Math.min(Math.max(spitze[1] - (liste.y + r.y), 0), r.height);
    return `${ox}px ${oy}px`;
  }, [r, spitze, liste]);

  const stil = useAnimatedStyle(() => ({
    opacity: Math.min(1, auf.value * 3) * (1 - weg.value),
    transform: [
      { scale: (0.06 + 0.94 * auf.value) * druck.value * (1 - 0.06 * weg.value) },
      { rotate: `${seite * 5 * (1 - auf.value)}deg` },
    ],
  }));
  const symbolStil = useAnimatedStyle(() => ({ transform: [{ scale: symbol.value }] }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => (druck.value = withSpring(0.975, { damping: 20, stiffness: 400 }))}
      onPressOut={() => (druck.value = withSpring(1, { damping: 14, stiffness: 300 }))}
      onLayout={(e) => {
        setR(e.nativeEvent.layout);
        onLayout(e.nativeEvent.layout);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${t(`mode.${modus}`)}. ${t(`mode.${modus}.what`)}`}
    >
      <Animated.View style={[styles.box, { borderColor: MODUS_FARBE[modus], transformOrigin: ursprung }, stil]}>
        <Animated.View style={[styles.symbol, { backgroundColor: MODUS_FARBE[modus] }, symbolStil]}>
          <SymbolView name={MODUS_SYMBOL[modus]} size={28} tintColor="#fff" />
        </Animated.View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>{t(`mode.${modus}`)}</Text>
          <Text style={styles.lead}>{t(`mode.${modus}.lead`)}</Text>
          <Text style={styles.was}>{t(`mode.${modus}.what`)}</Text>
        </View>
        <SymbolView name="chevron.right" size={18} tintColor="#182650" weight="semibold" />
      </Animated.View>
    </Pressable>
  );
}

/** Schneestaub am Schwung: eine Flocke fliegt nach außen weg, einmal */
function Flocke({ x, y, seite, onEnde }: { x: number; y: number; seite: number; onEnde: () => void }) {
  const p = useSharedValue(0);
  const ziel = useMemo(() => {
    const a = ((-110 + Math.random() * 140) * Math.PI) / 180;
    const d = 26 + Math.random() * 52;
    return { tx: Math.cos(a) * d * seite, ty: Math.sin(a) * d, s: 0.5 + Math.random() * 0.9, ms: 520 + Math.random() * 380 };
  }, [seite]);
  useEffect(() => {
    p.value = withTiming(1, { duration: ziel.ms, easing: Easing.bezier(0.16, 1, 0.3, 1) }, (f) => {
      if (f) runOnJS(onEnde)();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stil = useAnimatedStyle(() => ({
    opacity: 0.95 * (1 - p.value),
    transform: [{ translateX: x - 3.5 + ziel.tx * p.value }, { translateY: y - 3.5 + ziel.ty * p.value }, { scale: ziel.s * (1 - 0.6 * p.value) }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.flocke, stil]} />;
}

const styles = StyleSheet.create({
  inhalt: { flex: 1, paddingHorizontal: 16, justifyContent: 'center', gap: 24 },
  kopf: { gap: 14 },
  titel: { fontFamily: schrift.titel, fontSize: 34, lineHeight: 37, color: '#fff', letterSpacing: -0.6 },
  hinweis: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)' },
  hinweisTitel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  hinweisText: { color: 'rgba(255,255,255,0.75)', fontSize: 14, marginTop: 1 },
  leiste: { flexDirection: 'row', gap: 6 },
  pille: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, alignItems: 'center', justifyContent: 'center' },
  pilleKlein: { color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '600' },
  pilleWert: { color: '#fff', fontWeight: '700', fontSize: 14 },
  chipPille: { flexDirection: 'row', gap: 6, borderWidth: 2, borderColor: farbe.spur },
  akku: { width: 22, height: 11, borderRadius: 3, borderWidth: 1.5, borderColor: '#fff', padding: 1 },
  akkuFuell: { height: '100%', borderRadius: 1, backgroundColor: farbe.gut },
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 108, paddingVertical: 18, paddingLeft: 18, paddingRight: 16,
    borderRadius: 24, backgroundColor: '#fff', borderWidth: 3,
    shadowColor: '#000', shadowOpacity: 0.42, shadowRadius: 18, shadowOffset: { width: 0, height: 16 },
  },
  symbol: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: schrift.titel, fontSize: 22, color: farbe.text, letterSpacing: -0.2 },
  lead: { fontSize: 15, fontWeight: '700', color: '#182650' },
  was: { fontSize: 14, lineHeight: 19, color: farbe.text2, marginTop: 3 },
  fahrer: { position: 'absolute', left: 0, top: 0, width: 60, height: 60, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 6 } },
  flocke: { position: 'absolute', left: 0, top: 0, width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
});
