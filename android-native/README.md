# Ski Tag für Android (nativ)

Die Android-App, neu geschrieben in Kotlin mit Jetpack Compose und Material 3.
Sie steht neben der Browser-App (Repo-Wurzel) und der iPhone-App; deren Code wird hier nicht verwendet.
Was sie braucht, holt sie sich beim Bauen aus dem Repo: `data/fake`, `data/skimap/kitzski.json`
und Tobis Winterkarte aus `assets/terrain`.

## Was schon geht

- Login mit Vorname und Code in sechs Kästchen. Der Code bestimmt die Rolle.
  Test-Codes aus `data/fake/codes.json` gehen ohne Netz, alle anderen fragt die App beim Server (`/login`).
- Gast (`K7M2X9`):
  - Karte mit Winterkacheln, Pisten nach Farbe, Liften, eigener Position und Gruppe (MapLibre).
  - Tabs Karte, Gruppe, Mein Tag und Wetter. Das Wetter kommt live von Open-Meteo, ohne Netz aus `weather.json`.
  - Chip-Menü als Bottom Sheet, „Tracking starten“ und „Tag beenden“ stehen ganz unten.
  - SOS: 3 Sekunden halten, dann 5 Sekunden Countdown mit Abbrechen. Mit Test-Code geht nichts an die Bergbahn.
  - Gruppe vibrieren lassen, jede Person einzeln oder alle auf einmal.
  - „Mein Tag“ bleibt beim Neustart der App erhalten (DataStore), bis der Code abläuft.
- Bergbahn-Leitstand (`BERG27`), wie `views/staff` in der Browser-App:
  - Karte mit Einsätzen als rote Punkte (Suche orange), allen Miet-Chips, den Kollegen
    und gestrichelten Linien zum Einsatz. Für den eigenen Einsatz zeigt sie die Route über Pisten und Lifte.
  - Tabs Einsätze, Team, Lifte und Chips im Bottom Sheet.
  - Einsatz-Detail: Annehmen oder Weitergeben, Bin vor Ort, Einsatz abschließen mit Ausgang,
    fremde Einsätze selbst übernehmen, Verlauf, Koordinaten kopieren, 140 anrufen.
  - Ein neuer Alarm für Sie kommt als rotes Vollbild mit Vibration und 60-Sekunden-Ring.
    Ohne Antwort geht er an den nächsten freien Kollegen.
  - Dienst oder Pause, Lifte auf Läuft, Stopp oder Zu stellen (mit Grund), Chip suchen und Suchauftrag starten.
  - Die Einsätze kommen aus einem Fake-Server in der App (`data/Einsaetze.kt`, nachgebaut nach `fake-ops.js`).
    Etwa 14 Sekunden nach dem Öffnen kommt ein Beispiel-Alarm.
- Skilehrer (`SKUL38`, `SKUL39`) und Privatlehrer (`PRIV55`), wie `views/school`:
  - Karte mit der eigenen Gruppe, dem Kreis „beisammen“ und den Lehrern der anderen Gruppen.
    Die Karte folgt dem Lehrer, bis man selbst schiebt. Der blaue Knopf schaltet das Folgen wieder ein.
  - Hängt ein Kind länger als 6 Sekunden außerhalb des Kreises, erscheint oben ein oranger Hinweis mit Anpiepsen.
    Im Fake fällt Felix nach etwa 35 Sekunden zurück und kommt nach dem Anpiepsen wieder.
  - Tab Gruppe: Durchzählen, Alle anpiepsen, Kinder mit Hinweis (Allergie rot), Eltern anrufen,
    Bergbahn um Suche bitten, Gruppe wechseln.
  - Tab Kurs: Abholung mit Countdown, Tagesplan, Nachricht an die Eltern, Anwesenheitsliste als CSV zum Teilen.
  - Tab Route: Route vorfahren, Kinder fahren nach, Rangliste nach mittlerer Abweichung
    (gleiche Rechnung wie `route-score.js`). Antippen zeigt die Spur des Kindes auf der Karte.
  - Tab Skischule (Gruppen heute, Unfall-Hilfe) oder beim Privatlehrer Tab Ausleihe:
    Schüler auf einen freien Chip eintragen, Chips einzeln oder alle zurückgeben.
- Skischul-Büro (`BURO42`), wie `views/office`: alle Gruppen auf der Karte, Tabs Gruppen
  (mit letzter Route-Rangliste), Schüler (Suche, neuer Schüler als Bottom Sheet, Gruppe wechseln, Chip tauschen)
  und Chips (am Berg, lädt, frei, vermisst, Ladestationen).
- Skischul-Daten kommen aus einem Fake-Server in der App (`data/Skischule.kt` nach `fake-school.js`,
  `data/Skikurs.kt` nach dem Skikurs in `fake-ops.js` und `fake-routes.js`). Stand pro Tag im Gerät,
  „Test: Skischule zurücksetzen“ im Menü holt den Morgen zurück.
- Hell und dunkel, je nach Systemeinstellung. Farben aus `css/base/variables.css`, keine dynamischen Farben.

Mit Test-Codes bewegen sich die Chips über die echten Pisten und Lifte, wie in der Browser-App
(gleiche Zufallsfolge, achtfaches Tempo, Uhr startet um 11:00).

## Bauen

Android Studio öffnen, den Ordner `android-native` wählen, auf Run drücken.

Ohne Android Studio, in PowerShell:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\android-native\gradlew.bat -p android-native assembleDebug
```

Die APK liegt dann unter `android-native/app/build/outputs/apk/debug/app-debug.apk`.
Ist das Android SDK nicht gefunden, eine `local.properties` mit `sdk.dir=...` daneben legen.

Bei jedem Push baut GitHub die APK auch selbst (`.github/workflows/android-native-apk.yml`,
Artefakt `skitag-android-native-apk`).

## Aufbau

```
app/src/main/java/at/skitag/android/
  MainActivity.kt        Start, Navigation zwischen Login, Gast, Bergbahn, Skischule und Büro
  data/                  Login, Sitzung (DataStore), Skikarte, Chip-Simulation, Live-Daten, Wetter, Mein Tag,
                         Einsätze (Fake-Server), Liftstatus, Skischule und Skikurs (Fake-Server)
  ui/Theme.kt            Farben, Formen, Schrift
  ui/login/              Anmeldung
  ui/karte/              MapLibre-Karte mit Winterkacheln
  ui/gast/               Gast-Ansicht mit Tabs, Chip-Menü und SOS
  ui/bergbahn/           Leitstand: Karte, Tabs, Alarm-Vollbild
  ui/schule/             Skilehrer, Privatlehrer und Büro
  ui/rolle/              Platzhalter für die anderen Rollen
```

Texte stehen in `res/values/strings.xml`, übernommen aus `js/core/i18n.js` (Sie-Form).

Design: Die App sieht aus wie die Browser-App. Die Werte kommen aus deren CSS (`css/base/variables.css` und die Ansichten):
Farben, Rundungen, Schatten, Tab-Leiste mit gleitendem Feld, Kopfkarte mit großer Zahl. Die Bausteine dafür stehen in
`ui/JsStil.kt` (`Papier`, `TabLeiste`, `Kopfkarte`, `KartenPille`, `PillenKnopf`, `StatKachel` …).
Die Symbole sind die Strich-Icons aus `js/components/icons.js`, umgewandelt in Vector Drawables (`ic_*`, `ic_js_*`).
Die Gast-Ansicht nutzt die Schrift Bricolage Grotesque aus `assets/fonts` (`res/font/bricolage.ttf`, OFL) und die Gast-Farben
Dunkelblau und Orange (`GastFarben`). Mitarbeiter-Ansichten bleiben bei der Systemschrift, große Zahlen schmal wie `--font-display`.
Rot nur für Notfälle, keine dynamischen Farben. Material 3 (Compose 1.5.0) bleibt die Grundlage für Dialoge, Blatt und Bewegung.

Gast: Nach dem Login wählt man „Solo-Fahrt“, „Familie & Gruppe“ oder „Alles im Blick“. Die Wahl bestimmt, welche Tabs im Blatt
stehen, und lässt sich im Chip-Menü oben rechts jederzeit ändern. Eine Route für Gäste gibt es nativ noch nicht.

## Was noch fehlt

- Skischule mit echtem Server (`/schools/...`, `/routes/...`). Elternnachricht und CSV sind bisher nur Fake.
- Kinder im Fake folgen dem Lehrer immer auf jeder Piste. Den Modus „nur leichte Pisten“ kennt die Kotlin-Wegsuche noch nicht.
- Leitstand mit echtem Server: Einsätze, Lifte und Chips laufen bisher nur über den Fake-Server.
  Das SOS eines Gastes kommt dort noch nicht an.
- Sirene beim Alarm (bisher nur Vibration) und Alarm bei gesperrtem Bildschirm (Push)
- Lawinenwarnstufe, Abzeichen, Hüttenpass, Suche
- Tagesfilm (MP4)
- Ablauf um Mitternacht, solange die App offen ist
