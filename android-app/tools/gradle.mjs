// Startet Gradle im Ordner android/ (Windows: gradlew.bat, sonst ./gradlew), z. B. node tools/gradle.mjs assembleDebug
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const android = join(dirname(dirname(fileURLToPath(import.meta.url))), 'android');
const windows = process.platform === 'win32';
// Voller Pfad: Windows sucht sonst je nach Einstellung (NoDefaultCurrentDirectoryInExePath) nicht im Ordner selbst
const befehl = windows ? `"${join(android, 'gradlew.bat')}"` : './gradlew';
const r = spawnSync(befehl, process.argv.slice(2), { cwd: android, stdio: 'inherit', shell: windows });
if (r.status !== 0) process.exit(r.status ?? 1);

const apk = join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
if (existsSync(apk)) console.log(`\nFertig: ${apk}`);
