# views/school/ – Skischule (Lehrer-Ansicht)

Neu gebaut am 2.12.2026, **am 11.12.2026 ruhiger gemacht** (Nutzer: „zu voll, Neon, KI-Look, kein Wetter“).
Familie der Gast-App (Nachtblau, Eisblau), aber ohne Glühen und Verläufe; Orange nur für den aktiven Tab.
Die Seite heißt `main.guest.school` und erbt Leiste, Pillen und Menü aus `views/guest/guest.css`.

**Ein Code für alle Skilehrer.** Ob registrierte Skischule oder privat, wird **nie gefragt**: Skischulen haben
ihre Chips in einer Datenbank, der Server erkennt den Chip automatisch; ist er nicht drin, ist der Lehrer privat.
Was erkannt wurde, steht als kleines Schild über „Ihre Gruppe“ („Erkannt: Skischule Hahnenkamm“ / „Privat-Skilehrer“).
**Keine Kursart mehr** (Kinder, Erwachsene, Privatstunde) – alles ist einfach eine **Gruppe** mit **Teilnehmern**. Im Test kommt nach dem Code `SKUL52` die Frage **„Welchen Chip testen?“**
(Skischul-Chip `CHIP-0204` oder privater Chip `CHIP-0301`) – nur im Testmodus (`school-choice.js`, `api.identifyTeacherChip`).

**Schüler** haben einen eigenen Code (`KURS41`) und sehen nur die eingeschränkte Gast-App mit Tab „Kurs“.
Kinder-Chips haben keinen Login-Code.

## Ablauf
1. Login → Chip wird erkannt (im Test: „Welchen Chip testen?“) (`school-choice.js`).
2. **Ihre Gruppe** (kommt nach jedem Login): oben Name der Gruppe (freiwillig, z. B. „Bambini 2“ – steht dann im Tab
   „Gruppe“ als Überschrift), darunter **Leute hinzufügen:** Chip-Nummer (hinten auf dem Chip, „K-417“) + Vorname, Notnummer freiwillig (`school-setup.js`).
3. **Kurze Einführung?** Ja / Überspringen – einmal pro Kurstag gefragt, 5 Schritte mit Licht auf dem echten Knopf,
   im Menü wiederholbar (`school-tour.js`).
4. Kurstag mit 3 Tabs, am Ende **Kurstag beenden** → Übergabe (wer abgeholt ist / geht) → **Ihr Kurstag**
   (eigene Strecke + km, Ereignisse) (`school-end.js`).

## Aufbau
- **Leiste oben (fest):** „7/8“ groß (grün = alle da, rot = jemand zu weit weg) · Wetter (Zustand + Grad, immer da) ·
  **Rettung** (rot, immer da) · eigener Chip (Menü: Sprache, Einführung, Abmelden)
- Darunter nur bei Bedarf die rote Meldung „… ist zu weit weg“ mit Anpiepsen.
- **Gruppe:** Durchzählen (ein Tipp, Zeilen haken sich ab), Liste in einer weißen Fläche – je Kind Anpiepsen + Zeigen
  als Symbol, antippen klappt Chip, Akku, Notnummer, Übergabe, Pistenrettung auf. Darunter Dazunehmen · Gruppe teilen ·
  Alle anpiepsen (`group-tab.js`)
- **Karte:** eigener Tab, **nicht dauerhaft im Hintergrund**. Oben rechts Lupe + „Alle zeigen“, unten eine Reihe mit
  allen Kindern (`map-tab.js`, Lupe `school-search.js`)
- **Kurs:** drei Kacheln (Kursende · Noch · Teilnehmer), Treffpunkt und Dienst als je eine Zeile mit Knopf,
  Kollegen als Kacheln, Notruf 140/144/112 + Büro als Kachel, „Heute“, **Kurstag beenden** (`course-tab.js`)
- **Kollegen sehen anders aus als Teilnehmer:** Kollegen = Mütze im nachtblauen Quadrat (Liste, Suche, Karte),
  Teilnehmer = bunter Kreis mit Anfangsbuchstabe.

**Keine Fehlalarme:** Ist jemand zu weit weg, vibriert zuerst nur der **Chip des Lehrers** (Chip-Knopf wackelt, rote
Meldung oben mit Anpiepsen). Pistenrettung: erst „Für wen?“, dann 2 Sekunden halten (`school-rescue.js`).
Keine Challenges, keine Abzeichen – Strecke und km gibt es nur am Tagesende.

| Datei | Inhalt |
|---|---|
| `school-view.js` | Hauptseite: Karte, Kopf, Menü, Live-Daten, Meldungen, Ablauf beim Start |
| `school-store.js` | Kurstag (Teilnehmer, Teilung, Ereignisse, Stempeln, Treffpunkt, Strecke) – im Test localStorage |
| `school-choice.js` | Chip erkennen (Skischule oder privat), im Test „Welchen Chip testen?“ |
| `school-setup.js` | Kinder eintragen / scannen |
| `group-tab.js` · `map-tab.js` · `course-tab.js` | die drei Tabs |
| `school-rescue.js` · `school-search.js` · `school-tour.js` · `school-end.js` | Pistenrettung, Lupe, Einführung, Tagesende |
| `school.css` | Aussehen nur dieser Ansicht |

**Zum Testen** (Login-Seite → Test-Codes):
- `SKUL52` – Skilehrer (danach Test-Frage: Skischul-Chip mit Kollegen Anna, Jakob, Lisa – oder privater Chip)
- Beim Eintragen: „Test: Beispielgruppe einfügen“. Nach gut einer Minute fällt das dritte Kind zurück → Meldung,
  Anpiepsen holt es zurück. Am Ende „Test: neuen Kurstag beginnen“.
- `KURS41` – Skischülerin (Gast-App mit Tab „Kurs“, unverändert)
