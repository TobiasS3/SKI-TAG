# Funktionen: Browser-App und native Android-App

Was die Browser-App (`views/`, `js/`) kann und wie weit die native App ist.
✓ vorhanden · ◐ teilweise · ✗ fehlt. Stand 18.12.2026.

## Sicherheit
| Funktion (Browser-Datei) | Nativ | Anmerkung |
|---|---|---|
| SOS halten 3 s, Countdown, Abbrechen (`guest/sos.js`) | ✓ | Bedienung unverändert |
| Gast-SOS landet im Leitstand (`fake-ops.js`) | ✓ | gemeinsame Datei im Gerät, Gast beendet → „cancelled“ |
| Notruf-Vollbild für Mitarbeiter mit Ton und Countdown (`staff/alarm-detail.js`) | ✓ | |
| Alarm an nächsten freien Mitarbeiter, 60 s Weitergabe | ✓ | |
| Reichweiten-Alarm unterm Radar (`guest/range-alarm.js`) | ✓ | Gruppe-Tab, Schieber + Personen |
| Letzter Lift: wann Richtung Tal (`guest/last-lift.js`) | ✓ | Hinweis unter der Kopfleiste, tippen = Route ins Tal |
| Meldung oben mit Knopf und × (`guest/top-note.js`) | ✓ | im Browser nur für den Tracking-Hinweis genutzt, nativ genauso |

## Login
| Funktion | Nativ | Anmerkung |
|---|---|---|
| Vorname + Code, sechs Felder, Fehlertexte | ✓ | |
| Startfilm über die Skikarte (`login/hero-film.js`) | ✓ | |
| Skifahrer carvt, Iris (`login/login-view.js`) | ✓ | Gäste: Iris, dann Ansicht-Auswahl |
| Anzeigetafel Lifte/Temperatur/Schnee | ✓ | |
| Sprache Englisch (`core/i18n.js`) | ✓ | `values-en`, erzeugt mit `werkzeuge/texte-englisch.js` |
| Zugang läuft um Mitternacht aus (`core/session.js`) | ✓ | |

## Gast
| Funktion | Nativ | Anmerkung |
|---|---|---|
| Drei Ansichten + Umschalten im Chip-Menü (`guest-mode.js`) | ✓ | |
| Tracking starten / Tag beenden, Hinweis mit Pfeil (`day-coach.js`) | ✓ | |
| Mein Tag: Zahlen, Höhenprofil, Abfahrten (`tracking.js`, `day-stats.js`) | ✓ | |
| Abzeichen, Challenges, Hüttenpass (`day-challenges.js`) | ✓ | `Erlebnisse.kt`, `GastErlebnisse.kt` |
| Gruppe: Karten, Vibrieren, Ganze Gruppe rufen (`group-panel.js`) | ✓ | |
| Radar (`group-panel.js`) | ✓ | `GastGruppeExtra.kt`, antippen zeigt die Person |
| Rangliste der Gruppe (`group-race.js`) | ✓ | mit Gruppen-Rekord, Familien-Ziel in Mein Tag |
| Wetter + Lawinenbericht (`weather-panel.js`) | ✓ | Lawinenstufe live vom Lawinenwarndienst Tirol |
| Route-Tab mit Wegbeschreibung (`slopes-panel.js`) | ✓ | `RouteSuche.kt`, `GastRoute.kt`, vier Routenarten |
| Lift- und Pistenstatus oben (`lifts-panel.js`) | ✓ | `LiftBlatt.kt` |
| Suche: Hütten, Lifte, Pisten, „Die 10 nächsten“ (`search.js`) | ✓ | im Route-Tab |
| Chip verbinden nach dem Login (`chip-connect.js`) | ✓ | `ChipVerbinden.kt` |
| Tag starten wie am Drehkreuz (`day-start.js`) | ✓ | `DrehkreuzStart` in Chip-Menü und Mein Tag |
| Rückfrage „Tag beenden?“ mit Zahlen (`day-stop.js`) | ✓ | `TagBeendenFrage`: Navy-Kopf mit Zahlen, oranger Knopf |
| Tagesende-Seite (`day-end.js`, `day-summary.js`) | ✓ | `TagesEnde.kt`: Intro, Zahlen, Chip-Rückgabe, Profil, Abzeichen, Abfahrten |
| Tagesfilm als MP4 + Teilen (`day-film.js`, `film-report.js`) | ✓ | `TagesFilm.kt`: MediaCodec H.264, 20 s, Galerie (Filme/SkiTag) und Teilen-Menü |
| Freund mit 4-stelligem Code dazuholen (`group-panel.js`) | ✓ | `FreundKarte` im Gruppen-Tab, eigener Code oben |
| Treffpunkt der Gruppe mit Uhrzeit (`group-panel.js`, `slopes-panel.js`) | ✓ | „Hier treffen“ bei Hütte/Lift, Karte im Gruppen-Tab mit Ankunft je Person |
| Testgelände-Codes (echter Server) | ✓ | Gruppe/Positionen per SSE, SOS und Zurücknehmen, Lifte, Freund, Treffpunkt |

## Bergbahn-Leitstand (`views/staff`)
| Funktion | Nativ | Anmerkung |
|---|---|---|
| Karte mit Chips, Mitarbeitern, Einsätzen | ✓ | |
| Einsätze, Ablauf, Verlauf | ✓ | |
| Protokoll als CSV (`alarm-list.js`) | ✓ | Einsätze-Tab unten, übers Teilen-Menü |
| Team: Dienst/Pause | ✓ | |
| Lifte umschalten | ✓ | |
| Chips suchen, anpiepsen, Suche starten | ✓ | |
| Testgelände-Codes (echter Server) | ✓ | `/alarms/stream` und `/chips/stream` per SSE, Aktionen, Pause, Lifte, Suche (`EinsaetzeServer.kt`) |

## Skischule, Privatlehrer, Büro
| Funktion | Nativ | Anmerkung |
|---|---|---|
| Gruppe, Durchzählen, anpiepsen | ✓ | |
| Kurs, Tagesplan, Anwesenheit als CSV | ✓ | |
| Nachricht an alle Eltern (SMS) | ✓ | über den Server wie im Browser, zusätzlich „als SMS öffnen“ mit allen Eltern-Nummern |
| Skischule-Tab, Ausleihe | ✓ | |
| Route vorfahren und Rangliste | ✓ | |
| Büro: Gruppen, Schüler, Chips | ✓ | |
| Testgelände-Codes (echter Server) | ✓ | Schule, Bestand, Ausleihe, Gruppen-Strom, Routen, Gruppenwechsel, Nachricht (`SchulServer.kt`) |

## Allgemein
| Funktion | Nativ | Anmerkung |
|---|---|---|
| Demo-Uhr (Fake-Zeit 11:00) | ✓ | `Uhr` in `GastLive.kt` |
| Winterkarte | ✓ | eigener Stil |
