// Was Tobis Browser-Code (src/kern/) vom Browser erwartet, hier fürs iPhone nachgebaut.
// Muss als ERSTES geladen werden (src/app/_layout.tsx), vor jeder Datei aus src/kern/.
//
//  localStorage  aus expo-sqlite (bleibt nach dem Schließen der App erhalten)
//  fetch('data/…') liefert die mitgebauten JSON-Dateien aus src/kern/data/
//  EventSource   über XMLHttpRequest (React Native hat keins)

import 'expo-sqlite/localStorage/install';

const DATEN: Record<string, () => unknown> = {
  'data/fake/alarms.json': () => require('./kern/data/fake/alarms.json'),
  'data/fake/chips.json': () => require('./kern/data/fake/chips.json'),
  'data/fake/codes.json': () => require('./kern/data/fake/codes.json'),
  'data/fake/friends.json': () => require('./kern/data/fake/friends.json'),
  'data/fake/groups.json': () => require('./kern/data/fake/groups.json'),
  'data/fake/lift-status.json': () => require('./kern/data/fake/lift-status.json'),
  'data/fake/piste-status.json': () => require('./kern/data/fake/piste-status.json'),
  'data/fake/school.json': () => require('./kern/data/fake/school.json'),
  'data/fake/staff.json': () => require('./kern/data/fake/staff.json'),
  'data/fake/weather.json': () => require('./kern/data/fake/weather.json'),
  'data/skimap/kitzski.json': () => require('./kern/data/skimap/kitzski.json'),
  'data/skimap/media.json': () => require('./kern/data/skimap/media.json'),
  'data/skimap/parking.json': () => require('./kern/data/skimap/parking.json'),
};

const g = globalThis as any;
const echtesFetch = g.fetch.bind(g);
g.fetch = (eingabe: any, init?: any) => {
  const url = typeof eingabe === 'string' ? eingabe : String(eingabe?.url ?? '');
  const schluessel = url.replace(/^\.?\//, '').replace(/\?.*$/, '');
  const laden = DATEN[schluessel];
  if (laden) {
    // Tiefe Kopie: die App darf die Daten ändern, ohne dass die Vorlage leidet
    const daten = JSON.parse(JSON.stringify(laden()));
    return Promise.resolve({ ok: true, status: 200, json: async () => daten, text: async () => JSON.stringify(daten) });
  }
  return echtesFetch(eingabe, init);
};

/** Kleines EventSource: onmessage, onerror, close. Neu verbinden macht der Aufrufer (wie im Browser-Code). */
class KleinesEventSource {
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onopen: (() => void) | null = null;
  readyState = 0;
  private xhr: XMLHttpRequest;
  private zu = false;

  constructor(url: string) {
    const xhr = new XMLHttpRequest();
    this.xhr = xhr;
    let gelesen = 0;
    let rest = '';
    xhr.open('GET', url);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.onreadystatechange = () => {
      if (xhr.readyState === 2 && this.readyState === 0) {
        this.readyState = 1;
        this.onopen?.();
      }
    };
    xhr.onprogress = () => {
      const text = xhr.responseText ?? '';
      rest += text.slice(gelesen);
      gelesen = text.length;
      const teile = rest.split('\n\n');
      rest = teile.pop() ?? '';
      for (const teil of teile) {
        const daten = teil.split('\n').filter((z) => z.startsWith('data:')).map((z) => z.slice(5).trimStart()).join('\n');
        if (daten) this.onmessage?.({ data: daten });
      }
    };
    const fehler = (e: unknown) => {
      if (this.zu) return;
      this.readyState = 2;
      this.onerror?.(e);
    };
    xhr.onerror = fehler;
    xhr.onload = fehler;
    xhr.send();
  }

  close() {
    this.zu = true;
    this.readyState = 2;
    this.xhr.abort();
  }
}
if (!g.EventSource) g.EventSource = KleinesEventSource;
