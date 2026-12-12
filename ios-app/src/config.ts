// Einstellungen der iPhone-App. Hier wird nur umgeschaltet, nicht programmiert.

export const config = {
  /** Server am NAS (dieselbe Adresse wie in js/config.js der Browser-App) */
  serverUrl: 'https://lukasnas.tailde7e0d.ts.net:8443',

  /** Skigebiet für die Karte */
  resort: {
    name: 'KitzSki',
    center: { latitude: 47.428, longitude: 12.372 },
    liftsClose: '16:30',
  },

  /** So oft fragt die App Routen und Skischule nach, wenn kein Live-Strom läuft (ms) */
  pollMs: 3000,
} as const;
