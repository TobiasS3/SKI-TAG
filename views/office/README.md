# views/office/ – Skischul-Büro

Für das Büro einer **normalen Skischule** (z. B. Element3). Normale Skischulen bekommen Chips und Ladestationen
und behalten sie – darum gibt es hier einen Bestand statt einer Ausleihe (die haben nur Privatlehrer).

| Datei | Inhalt |
|---|---|
| `office-view.js` | Hauptseite: Karte mit allen Gruppen (Lehrer-Abzeichen, Kinder als Punkte in Gruppenfarbe), SOS-Banner |
| `groups-panel.js` | Tab „Gruppen“: jede Gruppe live (beisammen/gesamt), aufklappen → Kinder, „Gruppe wechseln“ |
| `students-panel.js` | Tab „Schüler“: suchen, neu anlegen (mit Chip und Eltern-Telefon), Gruppe wechseln, Chip tauschen |
| `chips-panel.js` | Tab „Chips“: am Berg / lädt / frei / vermisst, Ladestationen mit Plätzen |
| `office.css` | Aussehen nur dieser Ansicht |

**Zum Testen:** Code `BURO42`. Schüler und Eltern haben keinen App-Zugang – nur Büro, Lehrer, Privatlehrer und Bergbahn sehen Skischul-Chips.
