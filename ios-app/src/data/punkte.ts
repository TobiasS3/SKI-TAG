// Aus dem Live-Stand die Punkte für Karte und Listen machen: wer, wo, welche Farbe, wie weit vom Lehrer.

import { abstandM } from './geo';
import { useLive } from './live';
import { useAngemeldet } from './sitzung';
import type { Position, Schueler } from './types';
import { farbe } from '@/theme';

export interface KartenPunkt {
  chip: string;
  lat: number;
  lng: number;
  name: string;
  farbe: string;
  lehrer?: boolean;
  gid?: string | null;
  /** Meter bis zum eigenen Lehrer */
  weg?: number | null;
  /** weiter weg als der Radius der Gruppe */
  zuWeit?: boolean;
  akku?: number;
  einsatz?: boolean;
}

export function usePunkte(): { punkte: KartenPunkt[]; titel: string; status: string; warnung: boolean } {
  const s = useAngemeldet();
  const live = useLive();
  const { schule, kurse, meineGruppe } = live;

  const kindInfo = (chip: string): (Schueler & { gid: string }) | null => {
    for (const [gid, g] of Object.entries(schule?.groups || {})) {
      const k = g.kids.find((x) => x.chip === chip);
      if (k) return { ...k, gid };
    }
    return null;
  };

  const ausKurs = (gid: string, nurMeine: boolean): KartenPunkt[] => {
    const k = kurse[gid];
    const g = schule?.groups[gid];
    if (!k) return [];
    const radius = g?.radius || 150;
    const out: KartenPunkt[] = [];
    if (k.teacher) out.push({ chip: k.teacher.chip, lat: k.teacher.lat, lng: k.teacher.lng, name: g?.teacher || 'Lehrer', farbe: nurMeine ? farbe.nacht : g?.color || farbe.nacht, lehrer: true, gid });
    for (const p of k.kids) {
      const info = kindInfo(p.chip);
      const weg = k.teacher ? abstandM(p, k.teacher) : null;
      out.push({
        chip: p.chip, lat: p.lat, lng: p.lng, name: info?.name || p.chip, farbe: nurMeine ? info?.color || farbe.blau : g?.color || farbe.blau,
        gid, weg, zuWeit: weg != null && weg > radius, akku: p.battery ?? info?.battery,
      });
    }
    return out;
  };

  if (s.role === 'teacher' || s.role === 'private') {
    const gid = meineGruppe;
    const punkte = gid ? ausKurs(gid, true) : [];
    const kinder = punkte.filter((p) => !p.lehrer);
    const weit = kinder.filter((p) => p.zuWeit).sort((a, b) => (b.weg ?? 0) - (a.weg ?? 0));
    const g = gid ? schule?.groups[gid] : null;
    return {
      punkte,
      titel: g?.name || 'Meine Gruppe',
      status: !kinder.length ? 'Warte auf die Chips …' : weit.length ? `${weit[0].name} ist ${Math.round(weit[0].weg ?? 0)} m weg` : `Alle ${kinder.length} Kinder in der Nähe`,
      warnung: weit.length > 0,
    };
  }
  if (s.role === 'office') {
    const punkte = Object.keys(kurse).flatMap((gid) => ausKurs(gid, false));
    const weit = punkte.filter((p) => p.zuWeit).length;
    return {
      punkte,
      titel: schule?.name || 'Skischule',
      status: `${Object.keys(kurse).length} Gruppen unterwegs${weit ? `, ${weit} Kinder abseits` : ''}`,
      warnung: weit > 0,
    };
  }
  if (s.role === 'guest') {
    const m = live.gruppe?.members || [];
    const punkte = live.leute.map((p: Position) => {
      const wer = m.find((x) => x.chip === p.chip);
      return { chip: p.chip, lat: p.lat, lng: p.lng, name: wer?.name || p.chip, farbe: wer?.color || farbe.blau, akku: p.battery, lehrer: p.chip === s.chip };
    });
    return { punkte, titel: live.gruppe?.name || 'Meine Gruppe', status: `${punkte.length} von ${m.length} auf der Karte`, warnung: false };
  }
  // Bergbahn
  const offen = live.einsaetze.filter((e) => e.status !== 'done');
  const punkte: KartenPunkt[] = live.flotte.map((p) => ({ chip: p.chip, lat: p.lat, lng: p.lng, name: p.chip.replace('CHIP-', ''), farbe: farbe.blau }));
  for (const e of offen) {
    if (!e.pos) continue;
    punkte.push({ chip: `einsatz-${e.id}`, lat: e.pos[0], lng: e.pos[1], name: e.type === 'sos' ? 'SOS' : 'Suche', farbe: e.type === 'sos' ? farbe.sos : farbe.orange, einsatz: true });
  }
  return { punkte, titel: 'Bergbahn', status: `${live.flotte.length} Chips am Berg${offen.length ? `, ${offen.length} offene Einsätze` : ''}`, warnung: offen.length > 0 };
}
