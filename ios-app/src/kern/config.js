// AUS DER BROWSER-APP KOPIERT (js/config.js) mit tools/kern-holen.mjs. Nicht hier ändern.
// Einstellungen der App – hier wird nur umgeschaltet, nicht programmiert.

export const config = {
  // true = Daten aus data/fake/, false = echter Server
  fakeData: true,
  // Testgelände: Codes, die es in den Fake-Daten nicht gibt (z. B. vom Automaten oder der Ausgabe-Seite),
  // prüft die App beim echten Server. Passt er, läuft die ganze Sitzung gegen den Server und man sieht den
  // simulierten Chip. Die Test-Codes bleiben bei den Fake-Daten.
  hybrid: true,
  serverUrl: 'https://skitag.tailde7e0d.ts.net:8443',

  // Wetter und Lawinenbericht live aus dem Internet (auch wenn die Chips noch Fake sind)
  liveWeather: true,

  // Simulierter Chip: so viel schneller als echt läuft die Zeit (1 = Echtzeit)
  simSpeed: 8,

  // Test-Uhr (nur mit fakeData): App startet um diese Uhrzeit, z. B. '11:00'. null = echte Zeit.
  demoTime: '11:00',

  // Skigebiet
  resort: {
    name: 'KitzSki',
    center: [47.428, 12.372],
    zoom: 13,
    liftsOpen: '08:30',
    liftsClose: '16:30',
  },

  // Kartenkacheln. Später auf eigenem Server (DSGVO).
  tiles: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    maxZoom: 17,
    attribution: 'Karte © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Stil © <a href="https://opentopomap.org">OpenTopoMap</a>',
  },

  defaultLang: 'de',
};

// Sitzung vom echten Server (Testgelände): nach dem Neuladen gleich wieder gegen den Server
try {
  const s = JSON.parse(localStorage.getItem('skitag.session') || 'null');
  if (config.hybrid && s?.echt && Date.now() < s.expiresAt) config.fakeData = false;
} catch {
  /* ohne Speicher: Fake-Daten */
}
