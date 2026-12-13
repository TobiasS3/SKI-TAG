// Routen laden und auffrischen: schnell, solange etwas läuft (Aufnahme oder Nachfahren), sonst gemächlich.

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from './api';
import type { Route } from './types';

export const laeuft = (r?: Route | null) => !!r && (r.status === 'recording' || r.runs?.some((x) => x.open && !x.endAt));

function useAbfrage<T>(holen: () => Promise<T>, schnell: (d: T | null) => boolean, deps: unknown[]) {
  const [daten, setDaten] = useState<T | null>(null);
  const [geladen, setGeladen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aktiv = useRef(true);

  const laden = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    let d: T | null = null;
    try {
      d = await holen();
      if (aktiv.current) setDaten(d);
    } catch {
      /* nächster Versuch beim nächsten Takt */
    }
    if (aktiv.current) {
      setGeladen(true);
      timer.current = setTimeout(laden, schnell(d) ? 1500 : 8000);
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  // Nur abfragen, solange der Bildschirm sichtbar ist
  useFocusEffect(
    useCallback(() => {
      aktiv.current = true;
      laden();
      return () => {
        aktiv.current = false;
        if (timer.current) clearTimeout(timer.current);
      };
    }, [laden]),
  );
  useEffect(() => () => {
    aktiv.current = false;
  }, []);

  return { daten, geladen, neu: laden, setDaten };
}

export function useRouten(gid: string | null) {
  return useAbfrage(() => (gid ? api.routen(gid) : Promise.resolve([] as Route[])), (d) => !!d?.some(laeuft), [gid]);
}

export function useRoute(id: string) {
  return useAbfrage(() => api.route(id), (d) => laeuft(d), [id]);
}
