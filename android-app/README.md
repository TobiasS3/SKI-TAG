# SkiTag für Android

Das ist die Browser-App aus dem Hauptordner, verpackt als Android-App mit [Capacitor](https://capacitorjs.com).
Hier liegt kein zweiter App-Code. Beim Bauen wird die Browser-App (index.html, css, js, views, data, lib, assets)
nach `www/` kopiert und in die APK gepackt. Was Tobias an der Browser-App ändert, ist beim nächsten Bauen auch in der
Android-App drin.

## Warum so und nicht mit der iPhone-App (Expo)

- Die Browser-App kann schon alles: Gast, Lehrer, Privatlehrer, Büro, Bergbahn, Testgelände mit dem NAS-Server,
  Tagesfilm. Android zeigt sie in einer WebView, das ist dasselbe Chrome wie im Browser. Leaflet läuft dort ohne Umbau.
- Die Expo-App in `ios-app/` ist auf das iPhone zugeschnitten (native Tabs, SF Symbols, Glas-Effekt) und wurde
  noch nie auf einem Android-Gerät gestartet. Für Android müsste man sie an vielen Stellen anpassen und alles neu testen.
- `CLAUDE.md` plant Capacitor sowieso schon für die Stores („Web-Code bleibt derselbe“).
- Eine TWA (Chrome-Verknüpfung auf die Pages-Seite) ginge nur mit `assetlinks.json` im Wurzelordner von
  `tobiass3.github.io`, und die App liefe dann nicht ohne Netz an. Capacitor hat beide Probleme nicht.

## Ausprobieren ohne etwas zu installieren

Jeder Push und jeder Pull Request baut die App auf GitHub (Workflow `.github/workflows/android-apk.yml`).
Unter **Actions → Android-APK → der Lauf → Artifacts → skitag-android-apk** liegt eine ZIP mit `app-debug.apk`.

Aufs Handy: APK aufs Telefon schicken, antippen, „Aus dieser Quelle installieren“ erlauben. Im Emulator: die APK
einfach ins Emulator-Fenster ziehen.

## Selbst bauen (PC)

Einmal installieren:

1. **Node 24** oder neuer (Capacitor 9 will das): https://nodejs.org
2. **Android Studio** (bringt Android-SDK, Java 21 und den Emulator mit): https://developer.android.com/studio

Dann im Ordner `android-app`:

```
npm install
npm run sync      # Browser-App nach www/ kopieren und ins Android-Projekt übernehmen
npm run open      # Android Studio öffnen, dort ▶ drücken (Emulator oder Handy per USB)
```

Ohne Android Studio, nur auf der Kommandozeile: `npm run apk`. Die APK liegt danach unter
`android/app/build/outputs/apk/debug/app-debug.apk`. Dafür muss `ANDROID_HOME` auf das SDK zeigen
(Windows meist `%LOCALAPPDATA%\Android\Sdk`).

Nach jeder Änderung an der Browser-App reicht `npm run sync` und neu starten.

## Was hier besonders ist

- **Server und Herkunft:** Die App läuft intern unter `https://tobiass3.github.io` (`server.hostname` in
  `capacitor.config.json`). Der NAS-Server erlaubt diese Herkunft schon für die Pages-Seite (`appOrigin`), deshalb
  klappen Login mit echten Codes und die Live-Streams ohne Änderung am Server. Die Dateien kommen trotzdem aus der
  App selbst, nicht aus dem Netz. Ändert sich die Pages-Adresse, muss beides zusammen geändert werden.
- **Android-Brücke (`bruecke/bruecke.js`):** Die WebView kann keine Dateien teilen und keine `blob:`-Downloads.
  Die Brücke fängt beides ab und öffnet stattdessen das Teilen-Menü von Android (Plugins Filesystem und Share).
  So kommen Tagesfilm und CSV-Protokolle aufs Handy. Im Browser macht die Datei nichts.
- **Vibration:** braucht die Berechtigung `VIBRATE` im `AndroidManifest.xml`, ist eingetragen.
- **Ränder:** Die Browser-App nutzt `env(safe-area-inset-*)`, Capacitor füllt die Werte für Statusleiste und
  Gestenleiste (`SystemBars` mit `insetsHandling: native`).
- **Icon und Startbild:** aus `assets/images/logo.svg` gerendert, Vorlagen in `resources/`. Neu erzeugen mit
  `npx @capacitor/assets generate --android --assetPath resources --iconBackgroundColor '#ffffff' --splashBackgroundColor '#efeff1'`.
- **Größe:** Die APK hat gut 50 MB, fast alles davon sind die Winterkarten-Kacheln aus `assets/terrain`.

## Was noch fehlt

- Push-Nachrichten und GPS im Hintergrund (dafür braucht es später eigene Capacitor-Plugins).
- Eine signierte Release-Version für den Play Store. Bisher gibt es nur die Debug-APK zum Testen.
- Getestet ist bisher nur im Browser mit nachgebauter Brücke. Auf einem echten Android-Gerät lief die App noch nicht.
