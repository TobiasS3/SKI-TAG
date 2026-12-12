// Kleine Helfer für die Gast-Ansichten: Wetter-Symbole, Station am Berg, Restzeit der Lifte.

import { config, heuteUm, jetzt, t } from './kern';

export const LAWINE_FARBE = ['#d9d9de', '#c8e66d', '#ffe33b', '#ff9a1f', '#f2351e', '#7a1414'];

export const WETTER_SYMBOL: Record<string, string> = {
  sun: 'sun.max.fill',
  partly: 'cloud.sun.fill',
  cloud: 'cloud.fill',
  snow: 'cloud.snow.fill',
  fog: 'cloud.fog.fill',
  rain: 'cloud.rain.fill',
  storm: 'cloud.bolt.fill',
};

/** Station, die als „Am Berg“ gilt (Hahnenkamm), sonst die höchste */
export function bergStation(w: any) {
  return w.stations.find((s: any) => s.id === 'hahnenkamm') || [...w.stations].sort((a: any, b: any) => b.ele - a.ele)[0];
}

/** Kopfleiste links: „Noch offen 5:29 h“, „Öffnet in 12 min“ oder „Lifte zu“ */
export function restzeit() {
  const n = jetzt();
  const auf = heuteUm(config.resort.liftsOpen);
  const zu = heuteUm(config.resort.liftsClose);
  const zustand = n < auf ? 'before' : n < zu ? 'open' : 'after';
  const rest = ((zustand === 'before' ? +auf - +n : +zu - +n) / 60000);
  let wert: string;
  let einheit = '';
  if (zustand === 'after') wert = t('top.closedShort');
  else if (rest >= 60) {
    wert = `${Math.floor(rest / 60)}:${String(Math.floor(rest % 60)).padStart(2, '0')}`;
    einheit = 'h';
  } else {
    wert = String(Math.max(1, Math.ceil(rest)));
    einheit = 'min';
  }
  return { zustand, label: t(`top.left.${zustand}`), wert, einheit };
}
