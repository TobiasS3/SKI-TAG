// Kleine Bausteine, die überall vorkommen: Knopf mit Federung und Haptik, Punkt mit Anfangsbuchstabe, Akku.

import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { farbe, feder, rund, schattenKarte, schrift } from '@/theme';

const AnimPressable = Animated.createAnimatedComponent(Pressable);

/** Alles Drückbare sinkt leicht ein und federt zurück, wie ein echter Knopf */
export function Druck({
  children,
  style,
  tief = 0.96,
  haptik = 'leicht',
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; tief?: number; haptik?: 'leicht' | 'mittel' | 'auswahl' | null; children: ReactNode }) {
  const s = useSharedValue(1);
  const stil = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimPressable
      {...rest}
      onPressIn={(e) => {
        s.value = withSpring(tief, feder);
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, feder);
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptik === 'leicht') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (haptik === 'mittel') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        if (haptik === 'auswahl') Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={[style, stil]}
    >
      {children}
    </AnimPressable>
  );
}

type KnopfArt = 'nacht' | 'orange' | 'still' | 'gefahr';

export function Knopf({
  titel,
  symbol,
  art = 'nacht',
  laedt = false,
  disabled,
  onPress,
  style,
}: {
  titel: string;
  symbol?: SFSymbol;
  art?: KnopfArt;
  laedt?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const grund = { nacht: farbe.nacht, orange: farbe.orange, still: farbe.karte, gefahr: farbe.karte }[art];
  const text = { nacht: '#fff', orange: '#fff', still: farbe.text, gefahr: farbe.sos }[art];
  return (
    <Druck
      onPress={onPress}
      disabled={disabled || laedt}
      haptik={art === 'still' ? 'leicht' : 'mittel'}
      accessibilityRole="button"
      accessibilityLabel={titel}
      style={[
        styles.knopf,
        { backgroundColor: grund, opacity: disabled ? 0.45 : 1 },
        art === 'still' || art === 'gefahr' ? styles.knopfRand : null,
        style,
      ]}
    >
      {laedt ? (
        <ActivityIndicator color={text} />
      ) : (
        <>
          {symbol ? <SymbolView name={symbol} size={18} tintColor={text} weight="semibold" /> : null}
          <Text style={[styles.knopfText, { color: text }]}>{titel}</Text>
        </>
      )}
    </Druck>
  );
}

/**
 * Halten statt tippen, für Schritte mit Folgen (Suchauftrag an die Bergbahn).
 * Der Knopf füllt sich in 1,2 s, mit leichter Haptik am Anfang und kräftiger am Ende.
 */
export function HalteKnopf({ titel, symbol, onFertig, farbeFuell = farbe.orange }: { titel: string; symbol?: SFSymbol; onFertig: () => void; farbeFuell?: string }) {
  const f = useSharedValue(0);
  const stil = useAnimatedStyle(() => ({ width: `${f.value * 100}%` }));
  const fertig = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onFertig();
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${titel} (gedrückt halten)`}
      onPressIn={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        f.value = withTiming(1, { duration: 1200, easing: Easing.linear }, (ok) => {
          if (ok) {
            runOnJS(fertig)();
            f.value = withTiming(0, { duration: 400 });
          }
        });
      }}
      onPressOut={() => {
        if (f.value < 1) {
          cancelAnimation(f);
          f.value = withSpring(0, feder);
        }
      }}
      style={[styles.knopf, styles.knopfRand, { backgroundColor: farbe.karte, overflow: 'hidden' }]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: farbeFuell, opacity: 0.18 }, stil]} />
      {symbol ? <SymbolView name={symbol} size={18} tintColor={farbeFuell} weight="semibold" /> : null}
      <Text style={[styles.knopfText, { color: farbeFuell }]}>{titel}</Text>
    </Pressable>
  );
}

/** Farbiger Punkt mit Anfangsbuchstabe, wie auf der Karte */
export function Punkt({ name, color = farbe.blau, groesse = 40, lehrer = false }: { name: string; color?: string; groesse?: number; lehrer?: boolean }) {
  return (
    <View
      style={{
        width: groesse,
        height: groesse,
        borderRadius: lehrer ? groesse * 0.3 : groesse / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2.5,
        borderColor: '#fff',
        ...schattenKarte,
        shadowOpacity: 0.18,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      <Text style={{ color: '#fff', fontFamily: schrift.titel, fontSize: groesse * 0.42 }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function Akku({ prozent }: { prozent?: number }) {
  if (prozent == null) return null;
  const sym: SFSymbol = prozent > 75 ? 'battery.100' : prozent > 45 ? 'battery.75' : prozent > 20 ? 'battery.50' : 'battery.25';
  const c = prozent <= 20 ? farbe.sos : farbe.text3;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <SymbolView name={sym} size={16} tintColor={c} />
      <Text style={{ color: c, fontSize: 13, fontVariant: ['tabular-nums'] }}>{prozent} %</Text>
    </View>
  );
}

/** Pulsierender Ring, z. B. „Aufnahme läuft“ oder „live“ */
export function Puls({ color = farbe.sos, groesse = 10 }: { color?: string; groesse?: number }) {
  const weniger = useReducedMotion();
  const s = useSharedValue(0);
  useEffect(() => {
    if (weniger) return;
    s.value = withRepeat(withSequence(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 0 })), -1);
  }, [s, weniger]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - s.value), transform: [{ scale: 1 + s.value * 1.6 }] }));
  return (
    <View style={{ width: groesse, height: groesse, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: groesse, height: groesse, borderRadius: groesse, backgroundColor: color }, ring]} />
      <View style={{ width: groesse, height: groesse, borderRadius: groesse, backgroundColor: color }} />
    </View>
  );
}

export function Karte({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.karte, style]}>{children}</View>;
}

export function Ueberschrift({ children }: { children: ReactNode }) {
  return <Text style={styles.ueberschrift}>{children}</Text>;
}

export function Leer({ symbol, titel, text }: { symbol: SFSymbol; titel: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32, gap: 10 }}>
      <SymbolView name={symbol} size={34} tintColor={farbe.text3} />
      <Text style={{ fontFamily: schrift.halbfett, fontSize: 18, color: farbe.text }}>{titel}</Text>
      {text ? <Text style={{ color: farbe.text2, textAlign: 'center', lineHeight: 21 }}>{text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  knopf: {
    minHeight: 50,
    borderRadius: rund.m,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderCurve: 'continuous',
  },
  knopfRand: { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: farbe.linie },
  knopfText: { fontSize: 16, fontWeight: '600' },
  karte: {
    backgroundColor: farbe.karte,
    borderRadius: rund.l,
    borderCurve: 'continuous',
    padding: 16,
    ...schattenKarte,
  },
  ueberschrift: {
    fontSize: 13,
    fontWeight: '600',
    color: farbe.text3,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 8,
  },
});
