// Android-Brücke: läuft in der Android-App vor der Browser-App (siehe tools/web-kopieren.mjs).
//
// Die Android-WebView kann zwei Dinge nicht, die die Browser-App braucht:
// 1. navigator.share mit Dateien (Tagesfilm teilen),
// 2. Downloads über <a download href="blob:…"> (Tagesfilm speichern, CSV-Protokolle).
// Beides geht hier über die Capacitor-Plugins Filesystem und Share: Die Datei landet im Cache der App,
// danach öffnet sich das Teilen-Menü von Android. Dort kann man sie in „Dateien“, Drive, WhatsApp usw. ablegen.
// Im normalen Browser ist window.Capacitor nicht da, dann macht diese Datei nichts.
(function () {
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;

  const nativ = (plugin, methode, optionen) => cap.nativePromise(plugin, methode, optionen);

  function alsBase64(blob) {
    return new Promise((fertig, fehler) => {
      const r = new FileReader();
      r.onload = () => fertig(String(r.result).split(',')[1] || '');
      r.onerror = () => fehler(r.error);
      r.readAsDataURL(blob);
    });
  }

  function sichererName(name) {
    return (name || 'skitag-datei').replace(/[^\w.\-äöüÄÖÜß ]+/g, '_');
  }

  async function dateiTeilen(blob, name, titel) {
    const data = await alsBase64(blob);
    const { uri } = await nativ('Filesystem', 'writeFile', {
      path: `teilen/${Date.now()}-${sichererName(name)}`,
      data,
      directory: 'CACHE',
      recursive: true,
    });
    try {
      await nativ('Share', 'share', { title: titel || name, files: [uri], dialogTitle: titel || name });
    } catch (err) {
      // Teilen-Menü ohne Auswahl geschlossen: wie im Browser als AbortError melden
      if (/cancel/i.test(String(err && err.message))) throw new DOMException('Abgebrochen', 'AbortError');
      throw err;
    }
  }

  // 1. Teilen mit Dateien
  const altesTeilen = navigator.share ? navigator.share.bind(navigator) : null;
  navigator.canShare = (daten) => !!daten && (Array.isArray(daten.files) ? daten.files.length > 0 : !!(daten.url || daten.text || daten.title));
  navigator.share = async (daten = {}) => {
    if (daten.files && daten.files.length) {
      const datei = daten.files[0];
      return dateiTeilen(datei, datei.name, daten.title);
    }
    if (altesTeilen) return altesTeilen(daten);
    return nativ('Share', 'share', { title: daten.title, text: daten.text, url: daten.url });
  };

  // 2. Downloads: Klick auf <a download href="blob:…"> abfangen
  const altesKlicken = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const href = this.href || '';
    if (this.hasAttribute('download') && (href.startsWith('blob:') || href.startsWith('data:'))) {
      const name = this.getAttribute('download') || 'skitag-datei';
      fetch(href)
        .then((r) => r.blob())
        .then((blob) => dateiTeilen(blob, name, name))
        .catch((err) => { if (!err || err.name !== 'AbortError') console.warn('Android-Brücke: Speichern fehlgeschlagen', err); });
      return;
    }
    return altesKlicken.call(this);
  };

  // 3. Statusleiste: Uhrzeit und Akku hell auf dunklen Bildschirmen (Login, „Wie fahren Sie heute?“), sonst dunkel.
  // SystemBars-Stil: 'DARK' = helle Symbole für dunklen Hintergrund, 'LIGHT' = dunkle Symbole für hellen.
  const DUNKEL = '.login, .mode-choice';
  let stil = '';
  let geplant = false;
  function leistePruefen() {
    geplant = false;
    const neu = document.querySelector(DUNKEL) ? 'DARK' : 'LIGHT';
    if (neu === stil) return;
    stil = neu;
    nativ('SystemBars', 'setStyle', { style: neu, bar: 'StatusBar' }).catch(() => { stil = ''; });
  }
  function leisteSpaeter() {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(leistePruefen);
  }
  window.addEventListener('hashchange', leisteSpaeter);
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(leisteSpaeter).observe(document.body, { childList: true, subtree: true });
    leisteSpaeter();
  });

  document.documentElement.classList.add('android-app');
})();
