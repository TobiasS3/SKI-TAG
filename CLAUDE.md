# Ski Tag – App

Projekt von Tobias Strobl (früher "Projekt LVS"). Kommunikation auf Deutsch, locker.

## Worum es geht
Dieser Ordner ist **nur die App-Entwicklung**. Geschäftsplan, Zeitplan, Partner, Chip-Hardware und Kosten
liegen im eigenen Plan-Projekt (`Ski Tag Plan.html`) – hier nicht wieder anlegen.

Die App gehört zum Ski-Tag-Miet-Chip (SOS-Knopf + Ortung übers Skigebiet) – für Gäste, Bergbahn-Mitarbeiter
und Skischulen. Notruf + Ortung, keine cm-genaue Suche.

- Gäste brauchen keine App – der Chip allein reicht
- Bergbahn-Mitarbeiter müssen die App haben
- **Keine Fehlalarme** – SOS muss sauber abgesichert sein
- Geht jemand verloren: zuerst nur **Vibrationssignal an die eigene Gruppe**, kein sofortiger Notruf
- **Keine Pisten-Statistik** für die Bergbahn (nicht jeder hat einen Chip)
- App spricht Gäste und Mitarbeiter mit **„Sie“** an (deutsche Texte in `js/core/i18n.js`)
- **Keine Tempo-Abzeichen** („60 km/h geknackt“) – passt nicht zu Sicherheit; Abzeichen belohnen Erlebnisse
  (erste Abfahrt, schwarze Piste, Streif, lange Abfahrt …)

## Die App
Eine App für alle, Zugang per **Vorname + Code** (wie auf dem Mietbeleg) – der Code bestimmt die Ansicht.
Die App ist nur ein Werkzeug fürs Mieten: **Zugang läuft am Tagesende aus**,
der Tag wird als **Datei zum Herunterladen, Anschauen und Teilen** gespeichert –
als **MP4-Video** („Übersicht downloaden“), weil das auf iPhone, Samsung und PC aufgeht (kein GPX/JSON).

**Gäste-Ansicht (optional):** eigenes Tracking, Wetter, Strecken/Pisten, Freunde/Gruppe
(z. B. Eltern sehen, wo das Kind ist).

**Mitarbeiter-Ansicht (Bergbahn / Skischule):** SOS-Alarme als **roter Punkt** auf der Karte,
Alarm geht an den **nächsten Mitarbeiter**.

Kartendaten aktuell: Skigebiet KitzSki (`data/skimap/kitzski.json`).

## Technik
- **PWA** (Progressive Web App) mit **reinem HTML, CSS, JavaScript** – keine Frameworks, kein CMS
- Für die Stores später mit **Capacitor** als native App verpackt (Push, Hintergrund-GPS, Vibration) –
  **zuerst iOS**, danach Android. Web-Code bleibt derselbe.
- Karten: **Leaflet + OpenStreetMap** (2D, nur Winter-Stil), später auf eigenen Servern gehostet
- DSGVO-freundlich: keine externen Fonts, keine Google-Dienste
- Positionsdaten kommen später vom Server als JSON (Chip → Empfänger → Server → App)
- **Aktuell: Fake-Daten**, bis die Chip-Technik steht
- Entwicklung auf MacBook Pro, VS Code, lokal mit Live Server

## Ordnerstruktur
- `index.html`, `manifest.json`, `service-worker.js` – Einstieg + PWA (Service Worker muss im Root liegen)
- `views/login|staff|guest/` – **alles, was nur eine Ansicht betrifft** (JS + CSS zusammen)
- `css/` – gemeinsames Aussehen: `main.css` importiert alles; `base/` (Variablen, Reset), `components/`
- `js/` – gemeinsame Logik (ES-Module), Start in `app.js`
  - `core/` – Router, Code-Login (`auth`), Ablauf am Tagesende (`session`), State, Events, Storage
  - `services/` – Datenquellen; **nur `api.js` weiß, ob Fake-JSON oder echter Server**
  - `map/` – Leaflet-Karte, Marker, Pisten-Layer, Distanz/nächster Mitarbeiter (`geo`)
  - `components/` – wiederverwendbare UI (Modal, Toast, Nav, Panel)
  - `utils/` – kleine Helfer ohne App-Wissen
- `data/fake/` – Fake-Daten bis der Chip steht
- `lib/leaflet/` – Leaflet selbst gehostet (DSGVO, kein CDN)
- `assets/` – Icons, Bilder, Sounds (SOS-Ton); `docs/` – Datenformat, Changelog, Bildnachweis

## Aktueller Stand
- Alle drei Ansichten laufen mit Fake-Daten: **Gast** (`views/guest/`), **Bergbahn-Leitstand** (`views/staff/`),
  **Skischule** (`views/school/`)
- **Gast-Ansicht ist fertig** (Stand 8.11.2026, vom Nutzer abgenommen) – nur noch Fehler beheben, nichts Großes umbauen
- **10.11.2026 (Zweig `gast-modi`):** Gast-App war zu kompliziert → drei Ansichten nach dem Login
  (Skifahrer klappt drei Boxen auf): **Solo-Fahrt** (Tracking vorn, keine Gruppe), **Familie & Gruppe**
  (Gruppe vorn, „Mein Tag“ als Knopf oben neben der Suche), **Alles im Blick** (bisherige Ansicht, für Geübte).
  Umschalten im Chip-Menü, Daten bleiben erhalten (`views/guest/guest-mode.js`, `mode.css`). Design sonst unverändert.
  Nach Feedback: Skifahrer carvt von Box zu Box (Schnee am Schwung), gewähltes Symbol fliegt und wird zum Chip,
  Umschalten mit Bestätigung in der Mitte. Radius-Hinweis („Auf wen soll der Alarm aufpassen?“) entfernt,
  stattdessen gleich nach dem Einloggen oben „Tracking starten nicht vergessen“.
  Tabs klappen beim Umschalten wie eine Anzeigetafel um. „Tiefenmeter“ heißt jetzt „Höhenmeter“.
  Suche: „Alle Hütten“ mit Filter „Die 10 nächsten“.
  **Tracking starten / Tag beenden** liegt ganz unten im Chip-Menü (Akku oben rechts), nicht mehr unten in „Mein Tag“
  (dort nur eine navy Karte, die ins Menü führt). „Mein Tag“ hat keinen Vollbild-Modus mehr. Überall „Tracking starten“, nie „Tag starten“.
  Nach dem Einloggen fliegt eine Info mit Pfeil auf den Chip-Knopf herein (`views/guest/day-coach.js`):
  Jetzt starten / Jetzt nicht → „Später hier oben“; nach dem Start → „Am Abend hier beenden“.
  „Test: alles zurücksetzen“ ist aus dem Menü raus (geht noch auf der Übersicht nach „Tag beenden“).
  Neue Route: Karte zeigt sie 3 s (vorher 4).
  **Tagesfilm** (MP4 für die Galerie, ~15–25 s): Fahrt mit Zahlen → Endkarte → „Ihr Tag im Detail“ scrollt automatisch
  durch (Höhenprofil, Pisten nach Farbe, Hüttenpass, Abfahrten, Abzeichen, Lifte) → Ski Tag (`day-film.js`, `film-report.js`).
- **10.11.2026 (Zweig `bergbahn-ansicht`, noch nicht in main, noch nicht auf GitHub):** Bergbahn + Skischule grundlegend neu.
  **Bergbahn = eine Ansicht für alle**, 4 Tabs: Lage (Was muss ich jetzt tun?) · Einsätze · Berg (Lifte|Pisten|Wetter) ·
  Team (Meldungen|Kollegen). Neu: Einsatzbericht beim Abschließen (Unfallart, Abtransport, Polizei – keine Gesundheitsdaten),
  Notrufnummern 140/144/133, **Schlusskontrolle** am Abend (Abschnitte frei melden, nur Anzahl der Chips je Abschnitt).
  **Skischule:** Lehrer (Anwesenheit, Übergabe an Eltern, Lernstufen, Pistenrettung rufen, Navy statt Schwarz) und
  **Schüler** = Gast-App mit Tab „Kurs“ (`views/guest/course.js`, Code `KURS41`; Lehrer dazu `SKUL52`). Siehe READMEs in
  `views/staff/` und `views/school/`. Wartet auf Abnahme durch den Nutzer.
- **10.11.2026 abends (Zweig `bergbahn-ansicht`):** Nutzer fand Bergbahn „unübersichtlich, viel zu voll“, Skischule „schwach“ →
  **Bergbahn nur noch 2 Tabs** (Einsätze · Berg), Vermisste Person / Team & Meldungen / Protokoll im Menü, Lift-Knöpfe erst nach Antippen,
  Lage-Varianten A/B/C entfernt. **Skischul-Lehrer: Liste vorn** („5 von 5 da“), Karte nur auf Knopfdruck, morgens nur Anwesenheit,
  unten Karte + Alle anpiepsen, Rest im Menü. Gast-Ansicht unverändert. Wartet auf Abnahme.
- **11.11.2026 (Zweig `bergbahn-ansicht`):** Nutzer will nur noch Bergbahn besprechen (Skischule ruht). Bergbahn jetzt
  **5 Tabs**: Start (rote Einsatz-Leiste, Pause, Wetter-Zeile, wer im Dienst ist / wer nicht) · Arbeitstag (mein Tag) ·
  Karte (Ebenen Lift-Status/Wind/Lawinen/Gebiete ein-aus, Gebiete markieren) · Skigebiet (Lifte|Pisten|Wetter|Wind|Lawinen) ·
  Protokoll (Meine|Alle Einsätze|Andere, unten Monatsbericht). Zahnrad oben mit wenigen Einstellungen. Siehe `views/staff/README.md`.
  Monatsbericht nur aus Einsatzberichten (keine Pisten-Statistik der Gäste). Wartet auf Abnahme.
- **24.11.2026 (Zweig `bergbahn-ansicht`):** Nutzer: „das Blau, KI-Farben mit Neon, vieles doppelt, so einfach wie möglich“ →
  Bergbahn **Anthrazit statt Blau**, flach (feine Linien statt weicher Schatten, kleinere Rundungen, Schrift ≥7:1), kein Neon.
  Jede Info nur einmal: Kopf = Dienst-Status (antippen = umschalten) · Arbeitsplatz · Zahnrad + eine Zeile Wetter;
  keine Uhr; rote Leiste nur bei Notruf ohne Helfer oder eigenem Einsatz. Skigebiet: Lifte · Pisten · Wetter (Wind/Lawinen drin).
  Arbeitstag ohne Dienst-Knöpfe/Arbeitsplatz-Karte/Zahlenleiste. Wartet auf Abnahme.
- **2.12.2026 (Zweig `bergbahn-ansicht`, Bergbahn ruht):** **Skischule komplett neu im Gast-Look** (`views/school/README.md`).
  Login → Kursart (Kinderkurs/Erwachsenenkurs/Privatstunde, Skilehrer carvt mit Kindern) → Kinder eintragen (Chip-Nr. „K-417“
  + Vorname, Notnummer freiwillig) → Einführung (freiwillig, einmal) → 3 Tabs **Gruppe · Karte · Kurs**. Kopf „7/8“, Rettung
  immer oben (erst „Für wen?“, dann halten), Lupe klein. Durchzählen per Entfernung, Gruppe teilen (A/B), zu weit weg = Chip
  des Lehrers vibriert + rote Meldung. Registrierte Skischule (Code) zusätzlich: Kollegen, Kinder übergeben, Stempeln.
  Privat: Code `PRIV63`. Keine Challenges; Strecke + km nur in „Ihr Kurstag“ am Ende. Wartet auf Abnahme.
- **11.12.2026 (Zweig `bergbahn-ansicht`):** Skischule nach Kritik („zu voll, Neon, KI-Look, kein Wetter, zu viel am Anfang“)
  ruhiger gemacht: **ein Code für alle Skilehrer**, privat/Skischule erkennt der Server am Chip (nie fragen);
  Schüler mit eigenem Code (`KURS41`). Start nur Kursart → Kinder hinzufügen → „Kurze Einführung?“ (einmal pro Kurstag).
  **Feste Leiste oben** (Anzahl · Wetter · Rettung · Chip), **Karte nur im eigenen Tab**, Knöpfe flach nachtblau,
  kein Glühen, Einstempeln-Fenster weg (steht im Tab „Kurs“). Danach: nur noch **ein Test-Code `SKUL52`** (PRIV63 weg),
  im Test Frage „Welchen Chip testen?“ (Skischul-Chip / privater Chip), dann „Was steht heute an?“ mit dem erkannten
  Ergebnis („Ihr Chip gehört zur …“ / „… als Privat-Skilehrer unterwegs“).
  Dann (Nutzer: „zu viel Text, zu wenig Form, Kollegen und Kinder sehen gleich aus“): **keine Kursart mehr**, nur
  **„Gruppe“ mit Teilnehmern** – Login → Chip erkannt → „Ihre Gruppe“ (Schild „Erkannt: …“ / „Privat-Skilehrer“) →
  Leute hinzufügen → los (Gruppenname oben, freiwillig; „Ihre Gruppe“ kommt nach jedem Login). Weniger Text (keine Untertitel/Erklärzeilen), Tab „Kurs“ aus Kacheln und Zeilen mit Knopf.
  **Kollegen = Mütze im nachtblauen Quadrat**, Teilnehmer = bunter Kreis. Wartet auf Abnahme.
- Lehre aus der Gast-Ansicht: keine Effekte, die dauernd laufen oder bei jedem Bild neu zeichnen (Akku/Lag am iPhone);
  Änderungen immer mit iPhone-Simulation + Touch testen, nicht nur mit Mausklicks
- Fake-Server für Einsätze/Chips/Skikurs: `js/services/fake-ops.js` (Einsätze im localStorage → Tabs teilen sie)
- **Bergbahn-Ansicht** (Zweig `bergbahn-ansicht`, noch nicht in main): am 9.11.2026 neu gestaltet im eigenen
  **Werkzeug-Look** (`views/staff/tool.css`, Klasse `tool` statt `guest`): dunkle Tafel oben mit Leuchtpunkten,
  darunter weiß wie der Alarmplan-Aushang, Farbe nur mit Bedeutung. Lage auf einen Bildschirm (Tafel mit
  Notrufe/Kollegen frei/Böen, Einsätze mit Schritten 1-2-3, unten Pause + Karte). Seiten: Lage · Meldungen · Team ·
  Lifte · Mehr (Wetter, Suche, Protokoll). Dazu: Schichtbeginn mit Station, Karte nur auf Knopfdruck, Datenschutz-Sperre
  in `api.js` (nur Chips mit SOS/Suchauftrag), Chip-Signale, automatisches Protokoll mit PDF.
  Später am 9.11. nach Nutzer-Feedback umgebaut: Tabs Start · Einsätze · Infos (Filter/Sortierung/Suche) · Wetter
  (Bergprofil, Windrose, Lawinenskala) · Lifte (gezeichnete Lifte, Wind je Lift). Balken mit Notrufe/Team frei/Böen immer oben.
  Look: grauer Grund, weiße Karten, blauer Kopf mit Pistenlinien, Schrift Barlow, **gewölbt = antippbar, flach = Info**,
  nie Blau auf Blau. Schichtbeginn: „Arbeitsplatz“ statt Kassa. Wartet auf Abnahme.

## Arbeitsweise
- Lieber bestehenden Code schrittweise erweitern statt alles neu schreiben
- Neue Konzepte (JSON, Service Worker usw.) kurz und mit konkretem Beispiel erklären
