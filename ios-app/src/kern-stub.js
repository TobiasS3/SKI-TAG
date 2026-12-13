// Ersatz für die Browser-Bausteine (h, icon, toast …), die Tobis Gast-Dateien importieren.
// In der iPhone-App zeichnen eigene Ansichten. Nur toast wird gebraucht: geschaffte Challenges melden sich so.

const hoerer = new Set();

/** Meldung „oben kurz einblenden“ – die App hört mit onToast zu */
export function toast(text, opts = {}) {
  hoerer.forEach((fn) => fn(text, opts));
}
export function onToast(fn) {
  hoerer.add(fn);
  return () => hoerer.delete(fn);
}

export const h = () => null;
export const replace = () => {};
export const icon = () => null;
export const liftIcon = () => null;
export const placeLogo = () => null;
export const reducedMotion = () => false;
export const confirmModal = async () => false;
export const infoModal = () => () => {};
