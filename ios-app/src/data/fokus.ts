// „Auf der Karte zeigen“: Liste oder Blatt sagt der Karte, wohin sie fliegen soll.

type Hoerer = (chip: string) => void;
const hoerer = new Set<Hoerer>();
let offen: string | null = null;

export function zeigeAufKarte(chip: string) {
  if (hoerer.size) hoerer.forEach((h) => h(chip));
  else offen = chip;
}

/** Karte meldet sich an. Kam der Wunsch, bevor die Karte da war, bekommt sie ihn sofort. */
export function aufFokus(h: Hoerer) {
  hoerer.add(h);
  if (offen) {
    h(offen);
    offen = null;
  }
  return () => {
    hoerer.delete(h);
  };
}

export const fokusErledigt = () => {
  offen = null;
};
