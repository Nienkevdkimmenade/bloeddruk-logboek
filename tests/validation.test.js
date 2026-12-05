// Tests voor js/validation.js — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  leesGetal,
  valideerMeting,
  valideerGewicht,
  valideerKlacht,
  valideerTijdstip,
  heeftVerwijzing,
} from '../js/validation.js';

const leeg = { sys: '', dia: '', pulse: '' };

test('leesGetal: leeg, komma, onzin', () => {
  assert.equal(leesGetal(''), null);
  assert.equal(leesGetal('  '), null);
  assert.equal(leesGetal('120'), 120);
  assert.equal(leesGetal('72,5'), 72.5);
  assert.ok(Number.isNaN(leesGetal('12a')));
  assert.ok(Number.isNaN(leesGetal('-5')));
});

test('één geldige meting wordt geaccepteerd', () => {
  const r = valideerMeting([{ sys: '135', dia: '85', pulse: '70' }, leeg, leeg]);
  assert.deepEqual(r.fouten, []);
  assert.deepEqual(r.waarschuwingen, []);
  assert.deepEqual(r.readings, [{ sys: 135, dia: 85, pulse: 70 }]);
});

test('drie geldige metingen worden alle drie bewaard', () => {
  const r = valideerMeting([
    { sys: '140', dia: '90', pulse: '72' },
    { sys: '136', dia: '88', pulse: '70' },
    { sys: '134', dia: '86', pulse: '69' },
  ]);
  assert.equal(r.fouten.length, 0);
  assert.equal(r.readings.length, 3);
});

test('eerste meting is verplicht', () => {
  const r = valideerMeting([leeg, leeg, leeg]);
  assert.equal(r.fouten.length, 1);
  assert.equal(r.fouten[0].rij, 1);
});

test('half ingevulde rij 2 geeft een fout, lege rij 2 niet', () => {
  const r = valideerMeting([{ sys: '130', dia: '80', pulse: '70' }, { sys: '130', dia: '', pulse: '' }, leeg]);
  assert.equal(r.fouten.length, 2); // onderdruk en hartslag ontbreken
  assert.ok(r.fouten.every((f) => f.rij === 2));
});

test('bovendruk moet hoger zijn dan onderdruk (omgewisseld)', () => {
  const r = valideerMeting([{ sys: '80', dia: '130', pulse: '70' }]);
  assert.equal(r.fouten.length, 1);
  assert.match(r.fouten[0].tekst, /omgewisseld/);
});

test('onmogelijke waarden en decimalen geven een fout', () => {
  assert.equal(valideerMeting([{ sys: '1200', dia: '80', pulse: '70' }]).fouten.length, 1);
  assert.equal(valideerMeting([{ sys: '120', dia: '80', pulse: '7' }]).fouten.length, 1);
  assert.equal(valideerMeting([{ sys: '120,5', dia: '80', pulse: '70' }]).fouten.length, 1);
});

test('ongewone maar mogelijke waarde geeft een waarschuwing, geen fout', () => {
  const r = valideerMeting([{ sys: '215', dia: '100', pulse: '70' }]);
  assert.equal(r.fouten.length, 0);
  assert.equal(r.waarschuwingen.length, 1);
  assert.equal(r.readings.length, 1);
});

test('grote spreiding tussen metingen geeft een waarschuwing', () => {
  const r = valideerMeting([
    { sys: '120', dia: '80', pulse: '70' },
    { sys: '160', dia: '82', pulse: '70' },
  ]);
  assert.equal(r.fouten.length, 0);
  assert.equal(r.waarschuwingen.length, 1);
  assert.match(r.waarschuwingen[0], /120 tot 160/);
});

test('gewicht: komma, afronding, grenzen', () => {
  assert.equal(valideerGewicht('72,46').kg, 72.5);
  assert.equal(valideerGewicht('').fouten.length, 1);
  assert.equal(valideerGewicht('abc').fouten.length, 1);
  assert.equal(valideerGewicht('7').fouten.length, 1);
  assert.equal(valideerGewicht('300').fouten.length, 1);
});

test('gewicht: groot verschil met vorige weging geeft waarschuwing', () => {
  assert.equal(valideerGewicht('72', 71).waarschuwingen.length, 0);
  const r = valideerGewicht('82', 72);
  assert.equal(r.fouten.length, 0);
  assert.equal(r.waarschuwingen.length, 1);
  assert.match(r.waarschuwingen[0], /72,0 kg/);
});

test('losse klacht: minimaal één klacht of tekst', () => {
  assert.equal(valideerKlacht([], '').length, 1);
  assert.equal(valideerKlacht(['geen'], '  ').length, 1);
  assert.equal(valideerKlacht(['duizelig'], '').length, 0);
  assert.equal(valideerKlacht([], 'Steken in mijn zij').length, 0);
});

test('tijdstip: ongeldig of in de toekomst', () => {
  const nu = new Date(2026, 11, 5, 12, 0);
  assert.equal(valideerTijdstip(new Date(NaN), nu).length, 1);
  assert.equal(valideerTijdstip(new Date(2026, 11, 5, 12, 5), nu).length, 0); // klok-marge
  assert.equal(valideerTijdstip(new Date(2026, 11, 6, 8, 0), nu).length, 1);
  assert.equal(valideerTijdstip(new Date(2026, 11, 1, 8, 0), nu).length, 0);
});

test('verwijzing bij hoog gemiddelde of alarmklacht, niet anders', () => {
  const normaal = { readings: [{ sys: 140, dia: 90, pulse: 70 }], complaints: ['moe'] };
  assert.equal(heeftVerwijzing(normaal), false);
  // Eén hoge meting, maar gemiddelde onder 180 → geen verwijzing
  assert.equal(heeftVerwijzing({ readings: [{ sys: 185, dia: 90, pulse: 70 }, { sys: 165, dia: 88, pulse: 70 }] }), false);
  assert.equal(heeftVerwijzing({ readings: [{ sys: 182, dia: 95, pulse: 70 }] }), true);
  assert.equal(heeftVerwijzing({ readings: [{ sys: 150, dia: 112, pulse: 70 }] }), true);
  assert.equal(heeftVerwijzing({ readings: [], complaints: ['pijn-op-de-borst'] }), true);
});
