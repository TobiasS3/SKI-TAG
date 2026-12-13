// Farben und Maße aus DESIGN.md der Browser-App: Nachtblau und Schnee, Orange für Aktionen, Rot nur für Notruf.

export const farbe = {
  nacht: '#0b1226',
  nacht2: '#16203d',
  flaeche: '#edf2fa',
  karte: '#ffffff',
  linie: '#dde5f2',
  text: '#0b1226',
  text2: '#435070',
  text3: '#5f6c8c',
  orange: '#e5450d',
  spur: '#ff5b22',
  sos: '#ff2d2d',
  gut: '#16b46b',
  gelb: '#ffc21a',
  blau: '#2f6dff',
  schatten: '#1b2a55',
} as const;

export const rund = { s: 10, m: 14, l: 24, xl: 32 } as const;
export const abstand = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32 } as const;

export const schrift = {
  titel: 'Bricolage-ExtraBold',
  halbfett: 'Bricolage-SemiBold',
} as const;

/** Weicher, blau getönter Schatten (nie grau) */
export const schattenKarte = {
  shadowColor: farbe.schatten,
  shadowOpacity: 0.12,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
} as const;

/** Federung für alles, was sich bewegt: weich, ohne Nachwippen */
export const feder = { damping: 22, stiffness: 240, mass: 0.9 } as const;
