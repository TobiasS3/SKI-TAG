# SkiTag iPhone-App (Expo)

Eigene native App fürs iPhone, gebaut mit React Native und Expo. Die Browser-App im Hauptordner bleibt, wie sie ist, und läuft weiter auf GitHub Pages. Beide sprechen mit demselben Server (`server/API.md` in skitag-software), der Server braucht für diese App keine Änderung.

Stand 12.12.2026: Expo SDK 58, Expo Router, getestet mit TypeScript und einem iOS-Export. Auf einem echten iPhone ist sie noch nicht gelaufen.

## Am iPhone starten (ohne App Store)

1. Am iPhone aus dem App Store **Expo Go** laden.
2. Am PC Node.js (LTS) installieren, dann im Ordner `ios-app`:

   ```
   npm install
   npx expo start
   ```

   PC und iPhone müssen dafür im selben WLAN sein. Fragt die Windows-Firewall beim ersten Start, „Zulassen“ wählen (privates Netzwerk).
3. Den QR-Code im Terminal mit der iPhone-Kamera scannen. Die App öffnet sich in Expo Go.

Sind PC und iPhone in verschiedenen Netzen, geht es über einen Tunnel. Der braucht ein kostenloses Expo-Konto: einmal `npx expo login`, danach `npx expo start --tunnel`.

Änderungen am Code landen beim Speichern sofort am Handy. Ein Mac ist dafür nicht nötig.

## Anmelden

Wie in der Browser-App mit Vorname und Code. Die Test-Codes laufen mit Beispieldaten im Handy, ohne Server:

| Code | Ansicht |
|---|---|
| SKUL38 | Skilehrerin Anna, Gruppe Bambini Blau |
| PRIV55 | Privatlehrer Max |
| BURO42 | Skischul-Büro |
| K7M2X9 | Gast, Familie Strobl |
| BERG27 | Bergbahn |

Jeder andere Code geht an den Server am NAS (`src/config.ts`), zum Beispiel ein Code aus dem Simulator oder vom Automaten im Testgelände.

## Was drin ist

- Login mit Schneefall im Hintergrund, Wackeln und Vibration bei falschem Code.
- Karte mit allen Chips der Gruppe, auf der Winterkarte der Browser-App (vorgemalte Kacheln von Tobis GitHub Pages, Pisten und Lifte aus `data/skimap/kitzski.json`, gebaut mit `tools/pisten.py`). Kinder, die weiter weg sind als der Radius der Gruppe, pulsieren orange.
- Kinder-Liste mit Abstand zum Lehrer und Akku, „Ganze Gruppe anpiepsen“.
- Blatt pro Kind (natives iOS-Sheet): Anpiepsen, auf der Karte zeigen, Eltern anrufen, Gruppe wechseln, Bergbahn um Suche bitten (gedrückt halten, kein Notruf).
- Route nachfahren: aufnehmen, beenden, Kinder fahren nach, Rangliste sortiert sich live um.
- Büro: alle Gruppen, Detail mit Wisch-zurück. Gast: eigene Gruppe. Bergbahn: Chips am Berg und Einsätze.

Native Teile: Tableiste und Stack von iOS (Expo Router, react-native-screens), Sheets mit zwei Höhen, Haptik (expo-haptics), SF Symbols (expo-symbols), Liquid Glass auf iOS 26 (expo-glass-effect), Animationen mit Reanimated. „Bewegung reduzieren“ in den iOS-Einstellungen stoppt Schnee und Pulsieren.

## Aufbau

- `src/app/`: Bildschirme (jede Datei eine Route). `(app)/` sind die Tabs, `person/[chip]` und `neue-route` die Sheets.
- `src/data/api.ts`: die einzige Stelle, die weiß, ob Daten aus der Demo oder vom Server kommen.
- `src/data/server.ts`: Anfragen an den Server und Live-Strom (Server-Sent Events über XMLHttpRequest, mit Ticket über `POST /stream-ticket`).
- `src/data/live.tsx`: ein gemeinsamer Live-Stand für alle Tabs, damit je Anmeldung nur ein Strom läuft.
- `src/data/demo/`: Beispieldaten (Kopien aus `data/fake/`) und die Demo-Fahrten. `strecken.json` baut `tools/demo-strecken.py` aus `data/skimap/kitzski.json`.
- `src/theme.ts`: Farben und Maße aus `DESIGN.md`. Schrift Bricolage Grotesque (OFL), als zwei feste Schnitte in `assets/fonts/`.

## Später in den App Store

Dafür braucht es einen Apple-Developer-Account (99 € im Jahr). Dann baut `npx eas-cli build -p ios` die App in der Cloud, auch ohne Mac, und `eas submit` schickt sie zu TestFlight.
