# views/staff/ – Bergbahn-Ansicht (Leitstand)

Für Bergbahn-Mitarbeiter. **Reagieren statt Beobachten.** Eigener **Werkzeug-Look** (Klasse `tool`, `tool.css`):
oben eine dunkle **Tafel** wie an der Talstation (Leuchtpunkte, große Ziffern), darunter weiß wie der
**Alarmplan-Aushang** – Haarlinien statt Karten, Farbe nur mit Bedeutung: Rot = Notruf, Grün = frei / vor Ort,
Gelb = Warnung (Wind, Pause), Orange = Suchauftrag. Kein Leuchten, kein Pulsieren, keine Verläufe.

1. **Schichtbeginn** nach dem Login: Name, Aufgabe (Pistenrettung, Liftpersonal …) und Station per Antippen.
   Die Station zählt für „Alarm an den nächsten freien Mitarbeiter“. Später: Station in der Tafel antippen.
2. **Tafel oben** (immer): Leuchtpunkt + Zustand (Dienst / Pause / Einsatz), Station, Uhr, Menü.
   Auf der Lage zusätzlich drei Anzeigen: **Notrufe · Kollegen frei · Böen** – jede führt zur passenden Seite.
3. **Seiten:** Lage · Meldungen · Team · Lifte · Mehr. Tab-Leiste unten am Handy, oben am großen Bildschirm.
4. **Lage passt auf einen Bildschirm:** nur die Einsätze, jeder mit den Schritten **1 Angenommen · 2 Vor Ort ·
   3 Erledigt** (zwischen 1 und 2 füllt sich die Anfahrt). Unten „Pause“ / „Pause beenden“ und „Karte“.
5. **Meldungen** = „Was passiert“ + „Meldung an alle“. **Mehr** = Wetter & Lawinen · Suche · Protokoll.
6. **Karte nur auf Knopfdruck** – im Vollbild, ohne Hütten, mit Einsatz-Leiste unten.

**Datenschutz:** Die Bergbahn sieht **keine Gäste-Chips** – nur Chips mit offenem SOS oder Suchauftrag.
Kollegen stehen nur in der Liste (Team), auf der Karte nur, wenn sie zu einem Einsatz unterwegs sind.
Nach dem Abschluss wird die Position gelöscht, im Protokoll bleibt nur der Ort als Text.
Durchgesetzt in `js/services/api.js` (`privacy()`), nicht nur in der Ansicht.
Mitarbeiter haben **keinen Chip** – ihr Standort kommt vom Handy-GPS, in der Pause gar nicht.

| Datei | Inhalt |
|---|---|
| `staff-view.js` | Hauptseite: Tafel oben, Seiten (Mehr mit Umschalter), Karte im Vollbild, Einsatz-Leiste |
| `pages.js` | Tab-Leiste + Seiten |
| `shift-start.js` | Schichtbeginn / Station wechseln: Aufgabe und Station per Antippen, jeder Lift über die Suche |
| `ticker.js` | Tab „Meldungen“: „Was passiert“ + „Meldung an alle“ (Art antippen, Ort, kurzer Satz) |
| `weather-card.js` | Mehr → Wetter & Lawinen (Temperatur, Wind/Böen mit Warnung, Neuschnee, Sicht, Lawinenstufe) |
| `situation.js` | Lage: die drei Anzeigen in der Tafel und die Knöpfe unten (Pause / Karte) |
| `alarm-list.js` | Lage: „Ihr Einsatz“ ganz oben, weitere Einsätze – jeder mit Schritten 1-2-3 |
| `alarm-detail.js` | Ein Einsatz (Ablauf, Ort, Aktionen, an den Chip senden) + Vollbild „Notruf für Sie“ mit Ton und Countdown |
| `team-panel.js` | Tab „Team“: Dienst/Pause, Kollegen frei / im Einsatz / Pause |
| `lift-control.js` | Tab „Lifte“: Lifte umschalten (läuft / Wind-Stopp / zu) – Gäste sehen es sofort |
| `report.js` | Mehr → Protokoll: Meine Schicht (Beginn, Pausen), Einsatzberichte mit Zeiten + Notiz, PDF über Drucken |
| `chip-list.js` | Mehr → Suche: Mietbeleg genau eingeben → nur Beleg-Angaben → Suchauftrag anlegen (ortet nur diesen Chip) |
| `staff.css` | Grund-Aussehen (auch Listen-Bausteine, die die Skischule mitbenutzt) |
| `tool.css` | Werkzeug-Look der Bergbahn (nur `.staff.tool`) – überschreibt staff.css |

**Karte mit eigenem Einsatz (Handy):** unten eine Leiste mit Ort, Restzeit, Entfernung und dem nächsten Schritt
(„Bin vor Ort“ / „Abschließen“) – man muss nicht zurück zur Lage.

**Ablauf eines Einsatzes:** Eingang → Angenommen → Vor Ort → Abgeschlossen
(Abtransport / vor Ort versorgt / kein Notfall). Suchaufträge sind **orange**, kein Notruf.

**An den Chip senden** (Mitarbeiter haben keinen Chip, sie senden an den des Gastes):
- **Hilfe kommt** – Chip vibriert. Passiert beim Annehmen automatisch, damit auch ein Gast ohne App Bescheid weiß.
- **Anpiepsen** – Chip piepst, um die Person in der Nähe zu finden.
- **Verstärkung** – der nächste freie Kollege kommt dazu (zählt dann auch als „im Einsatz“).

Alles landet mit Uhrzeit im Verlauf des Einsatzes.

**Protokoll** füllt sich von selbst: Reaktionszeit (Eingang → angenommen), Anfahrt (angenommen → vor Ort),
Dauer, Helfer, Ergebnis per Tipp, Verlauf. Notizen nur für die Übergabe, keine Gesundheitsdaten.
„Tagesprotokoll als PDF“ öffnet das Drucken (dort „Als PDF sichern“) – nur das Blatt `.print-sheet` wird gedruckt.

**Zum Testen** (Code `BERG27`): Nach ~14 s kommt ein Notruf für dich. Im Menü: „Test: Alarm auslösen“.
Gast-SOS in einem zweiten Tab (Code `K7M2X9`) landet ebenfalls hier.
