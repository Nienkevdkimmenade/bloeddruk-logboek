// Tests voor js/format.js en js/klachten.js — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatKg, dagLabel, uitInputs, naarDatumInput, naarTijdInput, esc, pdfTekst } from '../js/format.js';
import { wisselKlacht, maakEigenKlacht, klachtLabel, alleKlachtKeuzes } from '../js/klachten.js';

test('formatKg gebruikt een komma', () => {
  assert.equal(formatKg(72.5), '72,5');
  assert.equal(formatKg(80), '80,0');
});

test('dagLabel: vandaag, gisteren, anders', () => {
  const nu = new Date(2026, 11, 5, 9, 0);
  assert.equal(dagLabel(new Date(2026, 11, 5, 7, 0), nu), 'Vandaag');
  assert.equal(dagLabel(new Date(2026, 11, 4, 22, 0), nu), 'Gisteren');
  assert.match(dagLabel(new Date(2026, 11, 1, 8, 0), nu), /1 dec/);
  assert.match(dagLabel(new Date(2025, 11, 1, 8, 0), nu), /2025/);
});

test('datum/tijd-velden heen en terug', () => {
  const d = new Date(2026, 0, 7, 8, 5);
  assert.equal(naarDatumInput(d), '2026-01-07');
  assert.equal(naarTijdInput(d), '08:05');
  assert.equal(uitInputs('2026-01-07', '08:05').getTime(), d.getTime());
  assert.ok(Number.isNaN(uitInputs('', '08:05').getTime()));
});

test('esc maakt tekst veilig voor HTML', () => {
  assert.equal(esc('<b>"hoi"</b>'), '&lt;b&gt;&quot;hoi&quot;&lt;/b&gt;');
  assert.equal(esc(null), '');
});

test('wisselKlacht: "Geen klachten" sluit andere klachten uit', () => {
  assert.deepEqual(wisselKlacht([], 'moe'), ['moe']);
  assert.deepEqual(wisselKlacht(['moe'], 'moe'), []);
  assert.deepEqual(wisselKlacht(['moe', 'duizelig'], 'geen'), ['geen']);
  assert.deepEqual(wisselKlacht(['geen'], 'moe'), ['moe']);
});

test('eigen klacht: opschonen en hoofdletter', () => {
  assert.deepEqual(maakEigenKlacht('  misselijk  '), { code: 'eigen:Misselijk', bestondAl: false });
  assert.equal(maakEigenKlacht('pijn   in  rug').code, 'eigen:Pijn in rug');
  assert.equal(klachtLabel('eigen:Misselijk'), 'Misselijk');
});

test('eigen klacht: leeg of te lang geeft een melding', () => {
  assert.ok(maakEigenKlacht('   ').fout);
  assert.ok(maakEigenKlacht('x'.repeat(26)).fout);
});

test('eigen klacht: bestaande klacht wordt hergebruikt, geen dubbele knop', () => {
  assert.deepEqual(maakEigenKlacht('hoofdpijn'), { code: 'hoofdpijn', bestondAl: true });
  assert.deepEqual(maakEigenKlacht('MISSELIJK', ['eigen:Misselijk']), { code: 'eigen:Misselijk', bestondAl: true });
});

test('alleKlachtKeuzes zet eigen klachten achter de vaste', () => {
  const keuzes = alleKlachtKeuzes(['eigen:Misselijk']);
  assert.equal(keuzes.at(-1).label, 'Misselijk');
  assert.equal(keuzes.at(-1).eigen, true);
});

test('pdfTekst houdt West-Europese tekens en vervangt de rest', () => {
  assert.equal(pdfTekst('Café – ëüé €5'), 'Café – ëüé €5');
  assert.equal(pdfTekst('Moe 😴'), 'Moe ?');
  assert.equal(pdfTekst('regel 1\nregel 2'), 'regel 1 regel 2');
  assert.equal(pdfTekst(null), '');
});
