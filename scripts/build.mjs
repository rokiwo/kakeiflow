import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');

const template = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
const css = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
const jsFiles = ['cardBilling.js', 'investments.js', 'loans.js', 'store.js', 'app.js'];
const jsBundle = jsFiles
  .map((f) => `/* --- ${f} --- */\n` + fs.readFileSync(path.join(srcDir, f), 'utf8'))
  .join('\n\n');

const outputHtml = template
  .replace('/* __INLINE_CSS__ */', () => css)
  .replace('/* __INLINE_JS__ */', () => jsBundle);

// Write root index.html and KakeiFlow/index.html mirror
fs.writeFileSync(path.join(rootDir, 'index.html'), outputHtml, 'utf8');
const mirrorDir = path.join(rootDir, 'KakeiFlow');
fs.mkdirSync(mirrorDir, { recursive: true });
fs.writeFileSync(path.join(mirrorDir, 'index.html'), outputHtml, 'utf8');

// Sync receipt-gas-sync.js to KakeiFlow/receipt-gas-sync.js
const gasSyncPath = path.join(rootDir, 'receipt-gas-sync.js');
if (fs.existsSync(gasSyncPath)) {
  fs.copyFileSync(gasSyncPath, path.join(mirrorDir, 'receipt-gas-sync.js'));
}

console.log(`Built index.html (${outputHtml.length.toLocaleString()} bytes) and synced KakeiFlow/ mirror.`);
