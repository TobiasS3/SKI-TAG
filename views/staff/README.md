# views/staff/ – Bergbahn-Ansicht

**Eine Ansicht für alle Mitarbeiter** (Pistenrettung, Liftpersonal, Pistendienst), am Handy, mit Handschuhen.
Leitfrage: **Was muss ich jetzt tun?** Aussehen: Familie der Gast-App – navy Kopf mit Pistenlinien, weiße Flächen,
navy Rand für das Wichtige, Orange = Aktion, Rot = Notruf, Grün = frei, Gelb = Warnung. Schrift Barlow.

1. **Schichtbeginn** nach dem Login: Aufgabe und Station per Antippen (`shift-start.js`). Station = Ausgangspunkt
   für „Alarm an den nächsten freien Mitarbeiter“.
2. **Kopf** (immer): Zustand (Dienst / Pause / Einsatz), Station (antippen = wechseln), Uhr, **Zahnrad** (Einstellungen).
3. **Fünf Tabs** (`pages.js`) – 11.11. nach Nutzer-Wunsch:

| Tab | Inhalt |
|---|---|
| **Start** | rote Leiste, solange ein Einsatz offen ist (antippen = Liste der Einsätze), Pause-Knopf, Schlusskontrolle, Wetter in einer Zeile, **wer im Dienst ist und wer nicht** |
| **Arbeitstag** | meine Schicht, Arbeitsplatz + Wechseln, Vermisste Person, Meldung an alle, meine Einsätze heute, „Was passiert“ |
| **Karte** | mit Liften. **Ebenen** ein/aus: Lift-Status, Wind, Lawinengefahr, markierte Gebiete (Auswahl merkt sich das Handy). **Markieren**: Ecken antippen → Gesperrt / Lawinengefahr / Achtung – alle sehen es bis Tagesende. Einsätze immer an. |
| **Skigebiet** | Unterknöpfe **Lifte · Pisten · Wetter · Wind · Lawinen**. Lift-/Pisten-Knöpfe erst nach Antippen. Wind und Lawinen mit „Auf der Karte zeigen“ |
| **Protokoll** | **Meine · Alle Einsätze · Andere** (Schichten der Kollegen, Schlusskontrolle, Markierungen), PDF. Ganz unten **Monatsbericht** (letzte 30 Tage: wo, was, Abtransport, Uhrzeit, je Tag – aktuell Testdaten) |

**Zahnrad** (wenig): Alarmton an/aus, Arbeitsplatz wechseln, Testen, Sprache, Abmelden.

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
Die Bergbahn sieht **keine Gäste-Chips** – nur Chips mit offenem SOS oder Suchauftrag. Kollegen nur in der Liste (Start),
auf der Karte nur unterwegs zu einem Einsatz – deshalb gibt es keine Ebene „Kollegen“. Nach dem Abschluss bleibt nur der Ort als Text.
Durchgesetzt in `js/services/api.js` (`privacy()`), nicht nur in der Ansicht.

| Datei | Inhalt |
|---|---|
| `staff-view.js` | Gerüst: Kopf, 4 Tabs (Arbeitstag · Einsätze · Karte · Skigebiet), Live-Daten, Zahnrad |
| `hero.js` | Kopf (Anthrazit): Dienst-Status antippen = umschalten · Arbeitsplatz · Zahnrad, eine Zeile Wetter, rote Leiste nur wenn etwas zu tun ist |
| `pages.js` | Tab-Leiste + Seiten + Unterseiten (Einsätze, Vermisste Person, Monatsbericht) |
| `team.js` | Kollegen im Dienst / nicht im Dienst (im Arbeitstag) |
| `workday.js` | Tab „Arbeitstag“: Vermisste Person, Meldung an alle, Schlusskontrolle, Kollegen, Was passiert – nichts, was oben schon steht |
| `map-layers.js` | Tab „Karte“: Ebenen, Lift-Status, Wind, Lawinen, Gebiete markieren |
| `sweep.js` | Schlusskontrolle (auf Start) |
| `alarm-list.js` / `alarm-detail.js` | Einsätze, ein Einsatz aufgeklappt, Vollbild „Notruf für Sie“ |
| `finish.js` | Einsatzbericht beim Abschließen |
| `report.js` / `month-report.js` | Protokoll (Meine/Alle/Andere, PDF) / Monatsbericht |
| `chip-list.js` | Vermisste Person: Mietbeleg → Suchauftrag |
| `lift-control.js` | Tab „Skigebiet“: Lifte · Pisten · Wetter (Wind und Lawinen stehen im Wetter) |
| `weather-card.js` / `lift-wind.js` / `lift-art.js` | Wetter/Wind/Lawinen (je ein Teil), Wind je Lift, gezeichnete Lifte |
| `ticker.js` | „Was passiert“ + Meldung an alle (im Arbeitstag) |
| `shift-start.js` | Schichtbeginn / Station wechseln |
| `staff.css` → `tool.css` → `lage.css` → `tabs.css` | Grundaussehen → Bergbahn-Look → Lage/Bericht → Tabs, Karte, Monatsbericht; `look.css` zuletzt: Farben (Anthrazit, flach) |

**Zum Testen** (Code `BERG27`): Nach ~14 s kommt ein Notruf für Sie. Zahnrad → „Testen“: Alarm auslösen,
„Test: Schlusskontrolle“. Gast-SOS in einem zweiten Tab (Code `K7M2X9`) landet ebenfalls hier.
