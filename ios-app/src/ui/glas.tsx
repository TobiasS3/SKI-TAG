// Glasfläche über der Karte: auf iOS 26 echtes Liquid Glass, davor ein heller Weichzeichner.

import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { rund } from '@/theme';

const glas = isLiquidGlassAvailable();

export function Glas({ children, style, interaktiv = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; interaktiv?: boolean }) {
  if (glas) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interaktiv} style={[styles.form, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[styles.form, styles.rand, style]}>
      <BlurView intensity={70} tint="systemChromeMaterialLight" style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { borderRadius: rund.l, borderCurve: 'continuous', overflow: 'hidden' },
  rand: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.6)' },
});
