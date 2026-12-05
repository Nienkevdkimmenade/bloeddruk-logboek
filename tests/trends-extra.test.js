// Tests voor klachten bij metingen, richtwaarde en het tijdvenster — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { klachtVerband, opOfBovenRichtwaarde } from '../js/stats.js';
import { valideerRichtwaarde } from '../js/validation.js';
import { tijdVenster, MIN_VENSTER_DAGEN } from '../js/grafiek.js';

const UUR = 3600e3;
const DAG = 24 * UUR;
const t0 = Date.parse('2026-12-01T08:00:00Z');
const meting = (uurNa, sys, dia, pulse, complaints = []) => ({
  type: 'meting', datetime: new Date(t0 + uurNa * UUR).toISOString(), readings: [{ sys, dia, pulse }], complaints,
});
const klacht = (uurNa, complaints) => ({ type: 'klacht', datetime: new Date(t0 + uurNa * UUR).toISOString(), complaints });

test('klachtVerband: gemiddelde per klacht en zonder klachten', () => {
  const entries = [
    meting(0, 150, 95, 80, ['hoofdpijn']),
    meting(24, 140, 90, 76, ['hoofdpijn', 'duizelig']),
    meting(48, 120, 80, 66, ['geen']),
    meting(72, 124, 78, 64),
  ];
  const { perKlacht, zonder } = klachtVerband(entries);
  assert.equal(perKlacht[0].code, 'hoofdpijn');
  assert.equal(perKlacht[0].keer, 2);
  assert.deepEqual(perKlacht[0].metingen.gem, { sys: 145, dia: 93, pulse: 78 });
  assert.equal(perKlacht[1].code, 'duizelig');
  assert.equal(perKlacht[1].metingen.aantal, 1);
  assert.equal(zonder.aantal, 2);
  assert.equal(zonder.gem.sys, 122);
});

test('klachtVerband: losse klacht binnen 2 uur telt bij de meting, verder weg niet', () => {
  const entries = [meting(0, 150, 95, 80), klacht(1.5, ['duizelig']), klacht(10, ['moe'])];
  const { perKlacht, zonder } = klachtVerband(entries);
  const duizelig = perKlacht.find((k) => k.code === 'duizelig');
  const moe = perKlacht.find((k) => k.code === 'moe');
  assert.equal(duizelig.metingen.gem.sys, 150);
  assert.equal(moe.keer, 1);
  assert.equal(moe.metingen, null); // geen meting in de buurt
  assert.equal(zonder, null);
});

test('opOfBovenRichtwaarde telt boven OF onder op/boven de grens', () => {
  const m = [meting(0, 135, 70, 60), meting(1, 120, 85, 60), meting(2, 134, 84, 60)];
  assert.deepEqual(opOfBovenRichtwaarde(m, { sys: 135, dia: 85 }), { aantal: 2, totaal: 3 });
  assert.deepEqual(opOfBovenRichtwaarde(m, { sys: 140, dia: 90 }), { aantal: 0, totaal: 3 });
});

test('valideerRichtwaarde', () => {
  assert.deepEqual(valideerRichtwaarde('140', '90'), { sys: 140, dia: 90 });
  assert.ok(valideerRichtwaarde('', '90').fout);
  assert.ok(valideerRichtwaarde('135,5', '85').fout);
  assert.ok(valideerRichtwaarde('250', '85').fout);
  assert.ok(valideerRichtwaarde('100', '100').fout);
});

test('tijdVenster: punten niet tegen de rand, geen lege weken links', () => {
  const nu = t0 + 30 * DAG;
  // Twee metingen vandaag, periode 30 dagen
  const v = tijdVenster([nu - 2 * UUR, nu - UUR], 30, nu);
  assert.ok(v.xMax > nu, 'ruimte rechts van de laatste meting');
  assert.ok(v.xMax - v.xMin >= MIN_VENSTER_DAGEN * DAG - 1);
  assert.ok(v.xMax - v.xMin < 3 * DAG, 'niet 30 dagen leeg');
  // Metingen over 60 dagen, periode 30 → begint rond 30 dagen terug
  const lang = tijdVenster([nu - 60 * DAG, nu - DAG], 30, nu);
  assert.ok(lang.xMin < nu - 30 * DAG && lang.xMin > nu - 33 * DAG);
});
