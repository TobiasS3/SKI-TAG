// Holt die Logik der Browser-App (js/) in die iPhone-App (src/kern/), damit beide gleich rechnen:
// Fake-Chip, Fake-Server, Pistennetz und Wege, Lift-Status, Wetter, Texte (i18n), Uhr.
// Aufruf im Ordner ios-app:  node tools/kern-holen.mjs
// Danach nichts in src/kern/ von Hand ändern, sondern hier einen Ersatz eintragen und neu holen.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = dirname(fileURLToPath(import.meta.url));
const QUELLE = join(hier, '..', '..', 'js');
const ZIEL = join(hier, '..', 'src', 'kern');

const DATEIEN = [
  'config.js',
  'core/events.js', 'core/storage.js', 'core/i18n.js', 'core/session.js', 'core/auth.js',
  'utils/time.js', 'utils/format.js', 'utils/hours.js',
  'map/geo.js',
  'services/api.js', 'services/slopes.js', 'services/fake-chip.js', 'services/fake-ops.js',
  'services/fake-school.js', 'services/fake-routes.js', 'services/route-score.js',
  'services/lift-status.js', 'services/weather.js',
  // Rechnen für „Mein Tag“ (Abfahrten, Abzeichen, Challenges). Die Anzeige-Teile darin bleiben ungenutzt.
  ['gast/day-stats.js', '../views/guest/day-stats.js'],
  ['gast/day-challenges.js', '../views/guest/day-challenges.js'],
  // Ziele für „Wohin möchten Sie?“ und die Gruppen der Suche (Talabfahrten, Pisten, Lifte, Parkplätze, Hütten)
  ['gast/search.js', '../views/guest/search.js'],
];

// Stellen, die es nur im Browser gibt. [Datei oder '*', suchen, ersetzen]
const ERSATZ = [
  ['*', "addEventListener('storage'", "globalThis.addEventListener?.('storage'"],
  ['core/i18n.js', 'document.documentElement.lang = lang;', "if (typeof document !== 'undefined') document.documentElement.lang = lang;"],
  ['core/i18n.js', "navigator.language?.startsWith('de')", "(globalThis.navigator?.language ?? 'de').startsWith('de')"],
  // Gast-Dateien: Browser-Bausteine (h, icon, toast …) kommen aus src/kern-stub.js
  ['gast/*', "'../../js/utils/dom.js'", "'../../kern-stub.js'"],
  ['gast/*', "'../../js/components/icons.js'", "'../../kern-stub.js'"],
  ['gast/*', "'../../js/components/toast.js'", "'../../kern-stub.js'"],
  ['gast/*', "'../../js/components/modal.js'", "'../../kern-stub.js'"],
  ['gast/*', "'./place-media.js'", "'../../kern-stub.js'"],
  ['gast/*', "'../../js/", "'../"],
  ['gast/day-challenges.js', 'const CHALLENGES', 'export const CHALLENGES'],
  ['gast/day-challenges.js', 'const LANDMARKS', 'export const LANDMARKS'],
  ['gast/day-challenges.js', 'function groupRuns', 'export function groupRuns'],
  ['gast/day-challenges.js', 'const FAMILY_GOAL', 'export const FAMILY_GOAL'],
  ['gast/search.js', 'const plain =', 'export const plain ='],
  ['gast/search.js', 'function routeTarget(', 'export function routeTarget('],
  ['gast/search.js', 'export function destinations(', `/** iPhone-App: Gruppen fürs leere Suchfeld (gleiche Liste wie createSearch) */
export function suggestionGroups({ getPos, rental }) {
  indexed ||= searchIndex().map((item) => ({ ...item, key: plain(item.name + ' ' + (item.ref || '')) }));
  return cached(indexed, getPos, rental).groups;
}

/** iPhone-App: Treffer für einen Suchbegriff (gleiche Reihenfolge wie im Browser) */
export function findPlaces(query) {
  indexed ||= searchIndex().map((item) => ({ ...item, key: plain(item.name + ' ' + (item.ref || '')) }));
  const q = plain(query.trim());
  if (!q) return [];
  const scored = [];
  for (const item of indexed) {
    let score = -1;
    if (item.type === 'piste' && item.ref && plain(item.ref) === q) score = 0;
    else if (item.key.startsWith(q)) score = 1;
    else if (item.key.split(/\s+/).some((w) => w.startsWith(q))) score = 2;
    else if (item.key.includes(q)) score = 3;
    if (score >= 0) scored.push([score, item]);
  }
  const order = { hut: 0, lift: 1, piste: 2, parking: 3 };
  scored.sort((a, b) => a[0] - b[0] || (order[a[1].type] ?? 9) - (order[b[1].type] ?? 9) || a[1].name.localeCompare(b[1].name));
  return scored.slice(0, MAX).map(([, item]) => item);
}

export function destinations(`],
];

let n = 0;
for (const eintrag of DATEIEN) {
  const [f, quelle] = Array.isArray(eintrag) ? eintrag : [eintrag, eintrag];
  let text = readFileSync(join(QUELLE, quelle), 'utf8');
  for (const [datei, suchen, ersetzen] of ERSATZ) {
    const passt = datei === '*' || datei === f || (datei === 'gast/*' && f.startsWith('gast/'));
    if (!passt) continue;
    if (datei === 'gast/*' && !text.includes(suchen)) continue;
    if (datei !== '*' && datei !== 'gast/*' && !text.includes(suchen)) throw new Error(`${f}: „${suchen}“ nicht gefunden, Ersatz anpassen`);
    text = text.split(suchen).join(ersetzen);
  }
  // Pfade wie '../core/x.js?v=3' gibt es in den Diensten nicht, aber sicher ist sicher
  text = text.replace(/(from '[^']+\.js)\?v=\d+'/g, "$1'");
  const kopf = `// AUS DER BROWSER-APP KOPIERT (${quelle.startsWith('../') ? quelle.slice(3) : `js/${quelle}`}) mit tools/kern-holen.mjs. Nicht hier ändern.\n`;
  mkdirSync(dirname(join(ZIEL, f)), { recursive: true });
  writeFileSync(join(ZIEL, f), kopf + text);
  n += 1;
}
// Daten, die die Browser-App per fetch('data/…') lädt. src/kern-umgebung.ts liefert sie aus diesen Kopien.
const DATEN = ['fake/alarms.json', 'fake/chips.json', 'fake/codes.json', 'fake/friends.json', 'fake/groups.json',
  'fake/lift-status.json', 'fake/piste-status.json', 'fake/school.json', 'fake/staff.json', 'fake/weather.json',
  'skimap/kitzski.json', 'skimap/media.json', 'skimap/parking.json'];
for (const f of DATEN) {
  mkdirSync(dirname(join(ZIEL, 'data', f)), { recursive: true });
  writeFileSync(join(ZIEL, 'data', f), readFileSync(join(hier, '..', '..', 'data', f)));
}
console.log(`${n} Dateien und ${DATEN.length} Datensätze nach src/kern/ geholt`);
