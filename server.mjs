// =============================================================================
// server.mjs — kleine webserver om de app op je eigen pc te testen.
// Starten:  npm start     (of: node server.mjs)
// Openen:   http://localhost:8000
//
// Alleen voor ontwikkelen. Online zetten gaat via GitHub Pages (zie README).
// Gebruikt alleen wat standaard in Node zit, dus geen `npm install` nodig.
// =============================================================================

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAP = fileURLToPath(new URL('.', import.meta.url));
const POORT = Number(process.env.PORT) || 8000;

const SOORTEN = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

createServer(async (verzoek, antwoord) => {
  let pad = decodeURIComponent(new URL(verzoek.url, 'http://x').pathname);
  if (pad.endsWith('/')) pad += 'index.html';
  const bestand = normalize(join(MAP, pad));
  // Veiligheid: nooit bestanden buiten de projectmap uitserveren.
  if (!bestand.startsWith(MAP.endsWith(sep) ? MAP : MAP + sep)) {
    antwoord.writeHead(403).end();
    return;
  }
  try {
    const inhoud = await readFile(bestand);
    antwoord.writeHead(200, {
      'Content-Type': SOORTEN[extname(bestand)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    antwoord.end(inhoud);
  } catch {
    antwoord.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Niet gevonden');
  }
}).listen(POORT, () => {
  console.log(`Bloeddruk-logboek draait op http://localhost:${POORT}  (stoppen: Ctrl+C)`);
});
