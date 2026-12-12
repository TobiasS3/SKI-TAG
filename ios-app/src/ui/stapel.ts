import { farbe, schrift } from '@/theme';

/** Nativer Stack mit großem Titel, der beim Scrollen in die Leiste wandert, und Wischen zum Zurückgehen */
export const stapelOptionen = {
  headerLargeTitle: true,
  headerTransparent: true,
  headerBlurEffect: 'systemChromeMaterialLight',
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: { fontFamily: schrift.titel, color: farbe.text },
  headerTitleStyle: { fontFamily: schrift.halbfett, color: farbe.text },
  headerTintColor: farbe.orange,
  contentStyle: { backgroundColor: farbe.flaeche },
  headerBackButtonDisplayMode: 'minimal',
} as const;

