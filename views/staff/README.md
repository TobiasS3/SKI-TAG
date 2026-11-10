# views/staff/ – Bergbahn-Ansicht

**Eine Ansicht für alle Mitarbeiter** (Pistenrettung, Liftpersonal, Pistendienst), am Handy, mit Handschuhen.
Leitfrage: **Was muss ich jetzt tun?** Aussehen: Familie der Gast-App – navy Kopf mit Pistenlinien, weiße Flächen,
navy Rand für das Wichtige, Orange = Aktion, Rot = Notruf, Grün = frei, Gelb = Warnung. Schrift Barlow.

1. **Schichtbeginn** nach dem Login: Aufgabe und Station per Antippen (`shift-start.js`). Station = Ausgangspunkt
   für „Alarm an den nächsten freien Mitarbeiter“.
2. **Kopf** (immer): Zustand (Dienst / Pause / Einsatz), Station (antippen = wechseln), Uhr, Menü.
3. **Vier Tabs** (`pages.js`), unten am Handy, oben am großen Bildschirm:

| Tab | Inhalt |
|---|---|
| **Lage** | Status + Pause-Knopf, **Ihr Einsatz** (mit direktem nächsten Schritt), **Schlusskontrolle** (ab 30 min vor Betriebsschluss), offene Einsätze, **Heute am Berg** (Betriebszeit, Lawinen, Böen, Lifte, Pisten), neueste Meldungen |
| **Einsätze** | alle offenen Einsätze mit Schritten 1-2-3, Vermisste Person (Mietbeleg), **Protokoll** + PDF |
| **Berg** | Umschalter **Lifte \| Pisten \| Wetter** – Gäste sehen Änderungen sofort |
| **Team** | Umschalter **Meldungen \| Kollegen** („Was passiert“, Meldung an alle, wer ist frei) |

**Karte nur auf Knopfdruck** – im Vollbild, mit Einsatz-Leiste unten.

## Einsatz
Eingang → **Notruf für Sie** (Vollbild, Ton, 60 s) → Angenommen (Chip vibriert „Hilfe kommt“) → Vor Ort →
**Einsatzbericht** in drei Tipps (`finish.js`): Was ist passiert (Sturz, Zusammenstoß, Anprall, Sonstiges, kein Notfall)
· Wie geht es weiter (selbst, Akja, Skidoo, Hubschrauber) · bei Zusammenstoß Polizei (verständigt / nicht nötig /
Unfallgegner weitergefahren). Zeiten, Ort und Helfer schreibt die App selbst. **Keine Gesundheitsdaten.**
Im Einsatz: Anrufen **140** (Alpin-Notruf), **144** (Rettung/Hubschrauber), **133** (Polizei).
Grund: Die Bergbahn muss im Streitfall belegen, dass ihre Pistenrettung sauber gearbeitet hat (WKO-Leitfaden 2026).

## Schlusskontrolle (`sweep.js`)
Am Abend jeden Abschnitt abfahren und frei melden. Die App zeigt **nur die Anzahl** der Miet-Chips je Abschnitt –
keine Namen, keine Positionen. Bleibt am Ende ein Chip übrig: Kassa gleicht mit den Mietbelegen ab, ggf. Suchauftrag.

## Datenschutz
Die Bergbahn sieht **keine Gäste-Chips** – nur Chips mit offenem SOS oder Suchauftrag. Kollegen nur in der Liste,
auf der Karte nur unterwegs zu einem Einsatz. Nach dem Abschluss bleibt nur der Ort als Text.
Durchgesetzt in `js/services/api.js` (`privacy()`), nicht nur in der Ansicht.

| Datei | Inhalt |
|---|---|
| `staff-view.js` | Gerüst: Kopf, Tabs, Karte im Vollbild, Einsatz-Leiste, Live-Daten |
| `pages.js` | Tab-Leiste + Seiten |
| `lage.js` | Tab „Lage“ |
| `sweep.js` | Schlusskontrolle (Karte auf der Lage) |
| `alarm-list.js` / `alarm-detail.js` | Einsätze, ein Einsatz aufgeklappt, Vollbild „Notruf für Sie“ |
| `finish.js` | Einsatzbericht beim Abschließen |
| `report.js` | Protokoll: Schicht, Einsatzberichte, PDF über Drucken |
| `chip-list.js` | Vermisste Person: Mietbeleg → Suchauftrag |
| `lift-control.js` | Tab „Berg“: Lifte, Pisten, Wetter umschalten |
| `weather-card.js` / `lift-wind.js` / `lift-art.js` | Wetter & Lawinen, Wind je Lift, gezeichnete Lifte |
| `team.js` / `ticker.js` | Tab „Team“: Kollegen, „Was passiert“ + Meldung an alle |
| `shift-start.js` | Schichtbeginn / Station wechseln |
| `staff.css` → `tool.css` → `lage.css` | Grundaussehen → Bergbahn-Look → neue Teile (Lage, Schlusskontrolle, Bericht) |

**Zum Testen** (Code `BERG27`): Nach ~14 s kommt ein Notruf für Sie. Menü: „Test: Alarm auslösen“,
„Test: Schlusskontrolle“. Gast-SOS in einem zweiten Tab (Code `K7M2X9`) landet ebenfalls hier.
