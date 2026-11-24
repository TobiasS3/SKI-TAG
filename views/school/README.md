# views/school/ – Skischule (Lehrer-Ansicht)

Für Skilehrer: die eigene Kursgruppe live. Jeder Teilnehmer trägt einen Chip, der Kreis um den Lehrer heißt
„Gruppe beisammen“. Wer länger draußen ist, wird orange gemeldet – zuerst nur **anpiepsen** (Vibration am Chip),
erst danach die Bergbahn um eine **Suche** bitten. Bei einem Unfall: **Pistenrettung rufen** (SOS wie vom Chip).

Zwei Kursarten (aus `data/fake/school.json`, `adult: true`):
- **Kinderkurs**: Eltern-Telefon, wer abholen darf, **Übergabe an die Eltern** abhaken (Aufsichtspflicht).
- **Erwachsenenkurs**: Teilnehmer haben die App – sie sehen ihren Kurs im Tab „Kurs“ der Gast-Ansicht
  (`views/guest/course.js`) und melden „Komme später / Bin hinterher / Heute nicht dabei“. Kommt hier an.

**Aufbau (10.11. abends, Liste statt Karte):** navy Kopf mit „5 von 5 da“ und Zeit bis Kursende ·
darunter **was gerade dran ist** (morgens Anwesenheit abhaken – solange steht nur das da; Kinderkurs ab 45 min vor
Schluss die Übergabe) · dann die **Teilnehmer-Liste** (wer fehlt/SOS hat, steht oben) · unten **[Karte] [Alle anpiepsen]**.
Karte nur auf Knopfdruck, nur die eigene Gruppe. Im Menü: Nachricht, Tagesplan, andere Gruppen, Anwesenheitsliste, Büro.

Aussehen: Familie der Gast-App – Navy statt Schwarz, Orange für Aktionen.

| Datei | Inhalt |
|---|---|
| `school-view.js` | Hauptseite: Kopf „7 von 8 da“, Banner, Liste, Karte auf Knopfdruck, Unterseiten aus dem Menü |
| `kids-panel.js` | Teilnehmer-Liste: Abstand, was er tut; aufgeklappt Lernstufe, Telefon, Anpiepsen, Suche, Pistenrettung |
| `course-panel.js` | Kurstag in Teilen (`part`: now/msg/plan): **Anwesenheit** am Sammelplatz, Tagesplan, **Übergabe**, Nachrichten (mit Antworten der Teilnehmer), Anwesenheitsliste (CSV) |
| `school-panel.js` | Unterseite „Andere Gruppen“: alle Gruppen live, Büro anrufen, Unfall-Hinweis |
| `school.css` | Aussehen nur dieser Ansicht |

Der Kurstag (Anwesenheit, Übergabe, Lernstufen, Nachrichten) liegt beim Server (`api.watchCourseInfo` /
`api.courseAction`); im Test im localStorage – so sehen Lehrer- und Schüler-Tab dasselbe.

**Zum Testen** (Login-Seite zeigt nur Skilehrer + Skischüler):
- `SKUL52` – Skilehrer Max, „Carving Erwachsene“. Im zweiten Tab mit `KURS41` (Skischülerin Julia) einloggen und „Komme später“ drücken.
- `SKUL38` – Anna, Kinderkurs „Bambini Blau“ (nicht mehr in der Liste, Code geht noch). Nach ~35 s fällt Felix zurück.
