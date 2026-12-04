# views/ – Die Ansichten

Jede Ansicht hat einen eigenen Ordner. Darin liegt **alles, was nur diese Ansicht betrifft** – JavaScript und CSS zusammen.

| Ordner | Wer sieht das? |
|---|---|
| `login/` | Alle – Code eingeben, danach geht's zur richtigen Ansicht |
| `staff/` | Bergbahn-Mitarbeiter (Leitstand) |
| `school/` | Skilehrer – eigene Kursgruppe mit Kinder-Chips. Auch Privatlehrer (mit Tab „Ausleihe“) |
| `office/` | Skischul-Büro – alle Gruppen, Schüler einteilen, Chips und Ladestationen |
| `parent/` | Eltern & Schüler – wo ist das Kind, Abholung, Nachrichten vom Lehrer |
| `guest/` | Gäste (optional – der Chip funktioniert auch ohne App) |

**Gehört hier NICHT rein:** Dinge, die mehrere Ansichten brauchen (z. B. die Karte) → `js/` bzw. `css/`.
