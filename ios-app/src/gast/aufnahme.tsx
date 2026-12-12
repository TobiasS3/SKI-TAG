import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { farbe } from '@/theme';

/** Roter Punkt, der langsam pulsiert: Aufzeichnung läuft */
export function Aufnahme({ groesse = 8 }: { groesse?: number }) {
  const o = useSharedValue(1);
  useEffect(() => {
    const id = setInterval(() => {
      o.value = withSequence(withTiming(0.25, { duration: 700 }), withTiming(1, { duration: 700 }));
    }, 1400);
    return () => clearInterval(id);
  }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: groesse, height: groesse, borderRadius: groesse / 2, backgroundColor: farbe.sos }, st]} />;
}

