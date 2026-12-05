// =============================================================================
// sw.js — de "service worker": zorgt dat de app ook zonder internet opent.
//
// Strategie: "eerst netwerk, anders cache".
//   - Online: altijd de nieuwste versie van de bestanden (en die wordt bewaard).
//   - Offline: de laatst bewaarde versie.
// Voordeel voor jou als onderhouder: na een update hoef je hier NIETS aan te
// passen; je moeder krijgt de nieuwe versie zodra ze online de app opent.
//
// Let op: dit gaat alleen over de app-bestanden. De metingen zelf staan in
// IndexedDB (zie js/db.js) en worden hier nooit aangeraakt.
// =============================================================================

const CACHE = 'bloeddruk-app';

// Bestanden die bij installatie meteen worden bewaard, zodat de app de
// allereerste keer al offline werkt.
const BESTANDEN = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/backup.js',
  './js/backup-acties.js',
  './js/csv.js',
  './js/delen.js',
  './js/pdf.js',
  './js/db.js',
  './js/eigen-klachten.js',
  './js/format.js',
  './js/grafiek.js',
  './vendor/chart.umd.min.js',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './js/klachten.js',
  './js/settings.js',
  './js/stats.js',
  './js/ui.js',
  './js/validation.js',
  './js/screens/formulier.js',
  './js/screens/instellingen.js',
  './js/screens/invoer.js',
  './js/screens/overzicht.js',
  './js/screens/trends.js',
  './vendor/fonts/atkinson-hyperlegible-latin-400-normal.woff2',
  './vendor/fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  './vendor/fonts/fraunces-latin-500-normal.woff2',
  './vendor/fonts/fraunces-latin-500-italic.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(BESTANDEN.map((b) => new Request(b, { cache: 'no-cache' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const verzoek = event.request;
  // Alleen eigen bestanden ophalen (de app praat met geen enkele andere server).
  if (verzoek.method !== 'GET' || new URL(verzoek.url).origin !== self.location.origin) return;

  event.respondWith(
    // cache: 'no-cache' = altijd even bij de server navragen of er een nieuwe versie is.
    // Zonder dit gebruikt de browser tot 10 minuten een oude kopie (zo staat
    // GitHub Pages ingesteld), en zie je een update dus niet meteen.
    fetch(verzoek.url, { cache: 'no-cache' })
      .then((antwoord) => {
        if (antwoord.ok) {
          const kopie = antwoord.clone();
          caches.open(CACHE).then((cache) => cache.put(verzoek, kopie));
        }
        return antwoord;
      })
      .catch(async () => (await caches.match(verzoek, { ignoreSearch: true })) ?? caches.match('./index.html'))
  );
});
