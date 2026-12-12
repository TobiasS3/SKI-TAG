import { isLiquidGlassAvailable } from 'expo-glass-effect';

import { farbe, schrift } from '@/theme';

/**
 * Ab iOS 26 macht das System den Übergang unter der Kopfleiste selbst (Scroll-Edge-Effekt).
 * Ein eigener Weichzeichner darüber würde doppelt wirken, darum nur auf älteren iPhones.
 */
const glas = isLiquidGlassAvailable();

/** Nativer Stack mit großem Titel, der beim Scrollen in die Leiste wandert, und Wischen zum Zurückgehen */
export const stapelOptionen = {
  headerLargeTitle: true,
  headerTransparent: true,
  ...(glas ? {} : { headerBlurEffect: 'systemChromeMaterialLight' as const }),
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: { fontFamily: schrift.titel, color: farbe.text },
  headerTitleStyle: { fontFamily: schrift.halbfett, color: farbe.text },
  headerTintColor: farbe.orange,
  contentStyle: { backgroundColor: farbe.flaeche },
  headerBackButtonDisplayMode: 'minimal' as const,
};
