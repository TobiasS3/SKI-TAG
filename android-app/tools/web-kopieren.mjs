// Holt die Browser-App aus dem Hauptordner nach www/ (das packt Capacitor in die Android-App).
// An Tobis Code wird nichts geändert: nur index.html bekommt vor der App die Android-Brücke (bruecke/).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hier = dirname(dirname(fileURLToPath(import.meta.url)));
const app = dirname(hier);
const www = join(hier, 'www');

// Was die App zum Laufen braucht. docs/, tools/, ios-app/ und Bilder fremder Hütten-Seiten bleiben draußen.
const TEILE = ['index.html', 'manifest.json', 'css', 'js', 'views', 'data', 'lib', 'assets'];
const WEG = [join('assets', 'places', 'web')];

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
for (const teil of TEILE) {
  const quelle = join(app, teil);
  if (!existsSync(quelle)) throw new Error(`${teil} fehlt im App-Ordner`);
  cpSync(quelle, join(www, teil), {
    recursive: true,
    filter: (pfad) => !WEG.some((w) => pfad.startsWith(join(app, w))) && !pfad.endsWith('.DS_Store'),
  });
}
cpSync(join(hier, 'bruecke'), join(www, 'bruecke'), { recursive: true });

const index = join(www, 'index.html');
const html = readFileSync(index, 'utf8');
const marke = '<script type="module" src="js/app.js"></script>';
if (!html.includes(marke)) throw new Error('index.html: Zeile mit js/app.js nicht gefunden, Brücke nicht eingebaut');
writeFileSync(index, html.replace(marke, `<script src="bruecke/bruecke.js"></script>\n  ${marke}`));

console.log(`Browser-App nach ${www} kopiert (mit Android-Brücke).`);
