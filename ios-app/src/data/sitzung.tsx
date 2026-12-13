// Wer ist angemeldet? Bleibt im Schlüsselbund des iPhones (SecureStore) bis Mitternacht, wie beim Server-Token.

import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setSitzung } from './api';
import type { Sitzung } from './types';

const KEY = 'skitag.sitzung';

type Wert = {
  sitzung: Sitzung | null;
  geladen: boolean;
  anmelden: (s: Sitzung) => Promise<void>;
  abmelden: () => Promise<void>;
};

const Ctx = createContext<Wert | null>(null);

export function SitzungProvider({ children }: { children: ReactNode }) {
  const [sitzung, setS] = useState<Sitzung | null>(null);
  const [geladen, setGeladen] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((roh) => {
        const s = roh ? (JSON.parse(roh) as Sitzung) : null;
        if (s && Date.now() < s.expiresAt) {
          setSitzung(s);
          setS(s);
        }
      })
      .catch(() => {})
      .finally(() => setGeladen(true));
  }, []);

  const anmelden = useCallback(async (s: Sitzung) => {
    // Neue Anmeldung: Gast wählt wieder die Ansicht und sieht den Chip verbinden (wie im Browser)
    globalThis.localStorage?.removeItem('skitag.gastFertig');
    setSitzung(s);
    setS(s);
    await SecureStore.setItemAsync(KEY, JSON.stringify(s)).catch(() => {});
  }, []);

  const abmelden = useCallback(async () => {
    setSitzung(null);
    setS(null);
    await SecureStore.deleteItemAsync(KEY).catch(() => {});
    // Stack.Protected sollte von selbst zum Login wechseln. Aus einem Tab heraus blieb die App aber stehen,
    // darum zusätzlich ausdrücklich hin (kurz warten, bis der Wächter umgestellt hat)
    setTimeout(() => {
      try {
        router.replace('/login');
      } catch {
        /* schon dort */
      }
    }, 60);
  }, []);

  const wert = useMemo(() => ({ sitzung, geladen, anmelden, abmelden }), [sitzung, geladen, anmelden, abmelden]);
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useSitzung() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSitzung außerhalb von SitzungProvider');
  return v;
}

/** In Ansichten nach dem Login: Sitzung ist sicher da */
export function useAngemeldet(): Sitzung {
  const { sitzung } = useSitzung();
  // Beim Abmelden sind die Ansichten noch kurz da, bis der Login kommt. Statt eines Fehlers (der das
  // Abmelden mittendrin anhielt) bekommen sie so lange die letzte Sitzung.
  if (sitzung) letzte = sitzung;
  if (!letzte) throw new Error('nicht angemeldet');
  return letzte;
}

let letzte: Sitzung | null = null;
