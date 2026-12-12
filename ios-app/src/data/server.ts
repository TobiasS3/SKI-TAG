// Gespräch mit dem echten Server (server/API.md in skitag-software).
// Eine native App schickt keinen Origin-Kopf, darum braucht der Server für sie kein appOrigin.

import { config } from '@/config';
import type { Antwort } from './types';

let token: string | null = null;
export const setToken = (t: string | null) => {
  token = t;
};

/** Fehler, die beim Nutzer landen: kurz und auf Deutsch */
const OFFLINE = 'Keine Verbindung zum Server. Ist das Handy im Internet?';

export async function hole<T>(path: string): Promise<T> {
  const res = await fetch(`${config.serverUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function sende<T = object>(method: string, path: string, body?: unknown): Promise<Antwort<T>> {
  try {
    const res = await fetch(`${config.serverUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? ({ ok: true, ...data } as Antwort<T>) : { ok: false, error: data.error || `Fehler ${res.status}` };
  } catch {
    return { ok: false, error: OFFLINE };
  }
}

/** POST /login → Antwort des Servers, 'name' (Code stimmt, Name nicht), 'gesperrt', 'offline' oder null */
export async function serverLogin(code: string, name: string) {
  try {
    const res = await fetch(`${config.serverUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name }),
    });
    if (res.status === 403) return 'name' as const;
    if (res.status === 429) return 'gesperrt' as const;
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown> & { role: string; name: string; token: string };
  } catch {
    return 'offline' as const;
  }
}

/**
 * Live-Strom (Server-Sent Events). React Native hat kein EventSource, darum liest ein XMLHttpRequest die Antwort
 * Stück für Stück mit. Erst ein kurzlebiges Ticket holen (POST /stream-ticket), nie das Token in die Adresse.
 * Reißt die Verbindung ab, verbindet er sich nach 3 s neu (so wie es der Server mit „retry: 3000“ vorschlägt).
 */
export function strom<T>(path: string, cb: (data: T) => void): () => void {
  let stop = false;
  let xhr: XMLHttpRequest | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const verbinden = async () => {
    if (stop) return;
    const t = await sende<{ ticket: string }>('POST', '/stream-ticket', {});
    if (stop) return;
    if (!t.ok) {
      timer = setTimeout(verbinden, 5000);
      return;
    }
    let gelesen = 0;
    let rest = '';
    xhr = new XMLHttpRequest();
    xhr.open('GET', `${config.serverUrl}${path}?ticket=${encodeURIComponent(t.ticket)}`);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.onprogress = () => {
      const text = xhr?.responseText ?? '';
      rest += text.slice(gelesen);
      gelesen = text.length;
      const teile = rest.split('\n\n');
      rest = teile.pop() ?? '';
      for (const teil of teile) {
        const daten = teil
          .split('\n')
          .filter((z) => z.startsWith('data:'))
          .map((z) => z.slice(5).trimStart())
          .join('\n');
        if (!daten) continue;
        try {
          cb(JSON.parse(daten) as T);
        } catch {
          /* halbe Nachricht, kommt mit dem nächsten Stück */
        }
      }
    };
    const neu = () => {
      if (!stop) timer = setTimeout(verbinden, 3000);
    };
    xhr.onerror = neu;
    xhr.onload = neu; // Server hat den Strom beendet (z. B. Mitternacht)
    xhr.send();
  };
  verbinden();

  return () => {
    stop = true;
    if (timer) clearTimeout(timer);
    xhr?.abort();
  };
}
