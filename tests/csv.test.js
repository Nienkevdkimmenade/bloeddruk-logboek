// Tests voor js/csv.js — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakCsv, csvCel, BOM, KOLOMMEN } from '../js/csv.js';

// Lokale tijd, zodat de test in elke tijdzone hetzelfde datum/tijd-veld geeft.
const iso = (j, m, d, u, min) => new Date(j, m - 1, d, u, min).toISOString();

const meting = {
  id: 'a', type: 'meting', datetime: iso(2026, 12, 5, 8, 5),
  readings: [{ sys: 140, dia: 90, pulse: 70 }, { sys: 136, dia: 86, pulse: 68 }],
  complaints: ['hoofdpijn', 'eigen:Misselijk'], complaintText: '', note: 'na koffie; "sterk"',
};
const klacht = { id: 'b', type: 'klacht', datetime: iso(2026, 12, 4, 21, 30), complaints: ['duizelig'], complaintText: 'bij opstaan', note: '' };
const weging = { id: 'c', type: 'gewicht', datetime: iso(2026, 12, 6, 7, 0), weightKg: 72.5, complaints: [] };

const regels = (csv) => csv.slice(BOM.length).trimEnd().split('\r\n').map((r) => r.split(';'));

test('CSV begint met BOM en kopregel', () => {
  const csv = maakCsv([meting]);
  assert.ok(csv.startsWith(BOM));
  assert.deepEqual(regels(csv)[0], KOLOMMEN);
});

test('CSV: oudste eerst, gemiddelde en lege 3e meting', () => {
  const [, eerste, tweede] = regels(maakCsv([meting, klacht]));
  assert.equal(eerste[2], 'klacht');
  assert.equal(tweede[0], '2026-12-05');
  assert.equal(tweede[1], '08:05');
  assert.deepEqual(tweede.slice(3, 6), ['140', '90', '70']);
  assert.deepEqual(tweede.slice(9, 12), ['', '', '']); // geen 3e meting
  assert.deepEqual(tweede.slice(12, 16), ['138', '88', '69', '2']); // gemiddelde + aantal
  assert.equal(tweede[17], 'Hoofdpijn, Misselijk');
});

test('CSV: gewicht met decimale komma, en weglaten kan', () => {
  const metGewicht = regels(maakCsv([weging]));
  assert.equal(metGewicht[1][16], '72,5');
  assert.equal(regels(maakCsv([weging], { metGewicht: false })).length, 1); // alleen kopregel
});

test('csvCel: puntkomma en aanhalingstekens, en geen formules', () => {
  assert.equal(csvCel('na koffie; "sterk"'), '"na koffie; ""sterk"""');
  assert.equal(csvCel('=1+1'), "'=1+1");
  assert.equal(csvCel(null), '');
  assert.equal(csvCel(140), '140');
});
