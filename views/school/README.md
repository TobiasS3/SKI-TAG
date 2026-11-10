# views/school/ – Skischule (Lehrer-Ansicht)

Für Skilehrer: die eigene Kursgruppe live. Jeder Teilnehmer trägt einen Chip, der Kreis um den Lehrer heißt
„Gruppe beisammen“. Wer länger draußen ist, wird orange gemeldet – zuerst nur **anpiepsen** (Vibration am Chip),
erst danach die Bergbahn um eine **Suche** bitten. Bei einem Unfall: **Pistenrettung rufen** (SOS wie vom Chip).

Zwei Kursarten (aus `data/fake/school.json`, `adult: true`):
- **Kinderkurs**: Eltern-Telefon, wer abholen darf, **Übergabe an die Eltern** abhaken (Aufsichtspflicht).
- **Erwachsenenkurs**: Teilnehmer haben die App – sie sehen ihren Kurs im Tab „Kurs“ der Gast-Ansicht
  (`views/guest/course.js`) und melden „Komme später / Bin hinterher / Heute nicht dabei“. Kommt hier an.

Aussehen: Familie der Gast-App – Navy statt Schwarz, Orange für Überschriften und Aktionen.

| Datei | Inhalt |
|---|---|
| `school-view.js` | Hauptseite: Karte (Lehrer, Kreis, Teilnehmer, andere Gruppen), Kopfleiste „7/8“, Banner, Kurstag live |
| `kids-panel.js` | Tab „Gruppe“: Durchzählen, alle anpiepsen, Teilnehmer mit Telefon, Hinweisen, **Lernstufe**, Pistenrettung |
| `course-panel.js` | Tab „Kurs“: **Anwesenheit** am Sammelplatz, Tagesplan, **Übergabe**, Nachrichten (mit Antworten der Teilnehmer), Anwesenheitsliste (CSV) |
| `school-panel.js` | Tab „Skischule“: alle Gruppen live, Büro anrufen, Unfall-Hinweis |
| `school.css` | Aussehen nur dieser Ansicht |

Der Kurstag (Anwesenheit, Übergabe, Lernstufen, Nachrichten) liegt beim Server (`api.watchCourseInfo` /
`api.courseAction`); im Test im localStorage – so sehen Lehrer- und Schüler-Tab dasselbe.

**Zum Testen** (Login-Seite zeigt nur Skilehrer + Skischüler):
- `SKUL52` – Skilehrer Max, „Carving Erwachsene“. Im zweiten Tab mit `KURS41` (Skischülerin Julia) einloggen und „Komme später“ drücken.
- `SKUL38` – Anna, Kinderkurs „Bambini Blau“ (nicht mehr in der Liste, Code geht noch). Nach ~35 s fällt Felix zurück.
