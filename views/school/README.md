# views/school/ – Skischul-Ansicht

Für Skilehrer: die eigene Kursgruppe live. Jedes Kind trägt einen Chip, der Kreis um den Lehrer heißt
„Gruppe beisammen“. Wer länger draußen ist, wird orange gemeldet – zuerst nur **anpiepsen** (Vibration
am Chip), erst danach die Bergbahn um eine **Suche** bitten. Kein Notruf aus Versehen.

| Datei | Inhalt |
|---|---|
| `school-view.js` | Hauptseite: Karte (Lehrer, Kreis, Kinder, andere Gruppen), Kopfleiste „7/8“, Banner |
| `kids-panel.js` | Tab „Gruppe“: Durchzählen, alle anpiepsen, Kinder mit Eltern-Telefon und Hinweisen |
| `course-panel.js` | Tab „Kurs“: Abholung, Tagesplan, Nachricht an alle Eltern, Anwesenheitsliste (CSV) |
| `school-panel.js` | Tab „Skischule“: alle Gruppen live, Büro anrufen, Unfall-Hinweis |
| `route-panel.js` | Tab „Route“: Lehrer fährt eine Route vor, Kinder fahren nach, Rangliste nach Genauigkeit |
| `loan-panel.js` | Tab „Ausleihe“ (nur Privatlehrer): geliehene Chips, Schüler eintragen, Rückgabe bis … |
| `school.css` | Aussehen nur dieser Ansicht |

**Zum Testen** (Code `SKUL38`): Nach ~35 s fällt Felix zurück – Banner oben, „Anpiepsen“ holt ihn zurück.

**Zwei Arten von Lehrern:**
- **Normale Skischule** (z. B. Element3, Code `SKUL38` Anna, `SKUL39` Jakob): Die Skischule hat eigene Chips und
  Ladestationen. Kinder können die **Gruppe wechseln** (Kind aufklappen → „Gruppe wechseln“, oder im Büro).
  Kommt ein Kind dazu oder geht es weg, merkt die Ansicht das sofort (Meldung oben).
- **Privatlehrer** (Code `PRIV55` Max, Rolle `private`): einzelner Lehrer, leiht die Chips am Automaten und
  **muss sie zurückgeben**. Statt „Skischule“ gibt es den Tab „Ausleihe“.

Zum Testen des Gruppenwechsels zwei Tabs öffnen: Büro (`BURO42`) und Lehrer (`SKUL38`).

**Route nachfahren** (Tab „Route“): „Aufnahme starten“, die Route fahren, „Aufnahme beenden“. Dann „Nachfahren
starten“, die Kinder fahren los, die Rangliste läuft live mit. Gewertet wird die mittlere Abweichung zur Linie des
Lehrers in Metern (kleiner ist besser, Abkürzen kostet). Ein Kind antippen zeigt seine Spur auf der Karte.
Mit Test-Codes fahren die Fake-Kinder die Route selbst nach (`js/services/fake-routes.js`).
