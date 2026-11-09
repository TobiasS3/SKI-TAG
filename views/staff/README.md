# views/staff/ – Bergbahn-Ansicht (Leitstand)

Für Bergbahn-Mitarbeiter. **Reagieren statt Beobachten**, Aussehen wie die Gast-Ansicht (Nachtblau, Orange als
Aktion, Rot nur für Notrufe, gemalte Winterkarte – die Seite trägt dafür auch die Klasse `guest`).

1. **Schichtbeginn** nach dem Login: Name, Aufgabe (Pistenrettung, Liftpersonal …) und Station per Antippen.
   Die Station zählt für „Alarm an den nächsten freien Mitarbeiter“. Später über „Station wechseln“ änderbar.
2. **Seiten statt Karte:** Lage · Team · Lifte · Suche · Protokoll. Tab-Leiste unten am Handy, oben am großen Bildschirm.
3. **Lage:** Status (Dienst/Pause, Station), Einsätze (im Einsatz: „Ihr Einsatz“ ganz oben), **Was passiert**
   (Ticker mit Einsätzen, Liften, Kollegen und Meldungen), **Wetter & Lawinen**, Kollegen / Lifte / Protokoll.
   Am großen Bildschirm zweispaltig.
4. **Karte nur auf Knopfdruck** – im Vollbild, ohne Hütten, mit Einsatz-Leiste unten.

**Datenschutz:** Die Bergbahn sieht **keine Gäste-Chips** – nur Chips mit offenem SOS oder Suchauftrag.
Kollegen stehen nur in der Liste (Team), auf der Karte nur, wenn sie zu einem Einsatz unterwegs sind.
Nach dem Abschluss wird die Position gelöscht, im Protokoll bleibt nur der Ort als Text.
Durchgesetzt in `js/services/api.js` (`privacy()`), nicht nur in der Ansicht.
Mitarbeiter haben **keinen Chip** – ihr Standort kommt vom Handy-GPS, in der Pause gar nicht.

| Datei | Inhalt |
|---|---|
| `staff-view.js` | Hauptseite: Kopfleiste (Einsätze, Böen, Karte), Seiten, Karte im Vollbild, Einsatz-Leiste |
| `pages.js` | Tab-Leiste + Seiten (ersetzt hier den Ausziehbereich der Gast-Ansicht) |
| `shift-start.js` | Schichtbeginn / Station wechseln: Aufgabe und Station per Antippen, jeder Lift über die Suche |
| `ticker.js` | Lage → „Was passiert“ + „Meldung an alle“ (Art antippen, Ort, kurzer Satz) |
| `weather-card.js` | Lage → Wetter & Lawinen (Temperatur, Wind/Böen mit Warnung, Neuschnee, Sicht, Lawinenstufe) |
| `situation.js` | Tab „Lage“: nachtblaue Status-Karte (Dienst / Pause, Station), unten Kollegen, Lifte, Protokoll |
| `alarm-list.js` | Tab „Lage“ dazwischen: „Ihr Einsatz“ (aufgeklappt, ganz oben – der Status-Block fällt dann weg), weitere Einsätze |
| `alarm-detail.js` | Ein Einsatz (Ablauf, Ort, Aktionen, an den Chip senden) + Vollbild „Notruf für Sie“ mit Ton und Countdown |
| `team-panel.js` | Tab „Team“: Dienst/Pause, Kollegen frei / im Einsatz / Pause |
| `lift-control.js` | Tab „Lifte“: Lifte umschalten (läuft / Wind-Stopp / zu) – Gäste sehen es sofort |
| `report.js` | Tab „Protokoll“: Meine Schicht (Beginn, Pausen), Einsatzberichte mit Zeiten + Notiz, PDF über Drucken |
| `chip-list.js` | Tab „Suche“: Mietbeleg genau eingeben → nur Beleg-Angaben → Suchauftrag anlegen (ortet nur diesen Chip) |
| `staff.css` | Aussehen (auch Listen-Bausteine, die die Skischule mitbenutzt) |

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
