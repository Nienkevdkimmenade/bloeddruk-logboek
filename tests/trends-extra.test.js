// Tests voor klachten bij metingen, richtwaarde en het tijdvenster — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { klachtVerband, opOfBovenRichtwaarde, groepeerPerPeriode, periodeBegin, filterBereik, uurVanDag } from '../js/stats.js';
import { valideerRichtwaarde } from '../js/validation.js';
import { tijdVenster, datumStreepjes } from '../js/grafiek.js';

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

test('tijdVenster: punten niet tegen de rand, weinig metingen in het midden', () => {
  const nu = t0 + 30 * DAG;
  // Twee metingen vandaag, periode 30 dagen
  const v = tijdVenster([nu - 2 * UUR, nu - UUR], { begin: nu - 30 * DAG, eind: nu });
  assert.ok(v.xMax > nu, 'ruimte rechts van de laatste meting');
  assert.ok(Math.abs(v.xMax - v.xMin - 2 * DAG) < 1, 'twee dagen breed');
  assert.ok(Math.abs((v.xMin + v.xMax) / 2 - (nu - UUR)) < UUR, 'metingen in het midden');
  // Metingen over 60 dagen, periode 30 → begint rond 30 dagen terug
  const lang = tijdVenster([nu - 60 * DAG, nu - DAG], { begin: nu - 30 * DAG, eind: nu });
  assert.ok(lang.xMin < nu - 30 * DAG && lang.xMin > nu - 33 * DAG);
  // Zelf gekozen periode in het verleden: eindigt bij de laatste meting, niet bij vandaag
  const oud = tijdVenster([nu - 20 * DAG, nu - 15 * DAG], { begin: nu - 21 * DAG, eind: nu - 14 * DAG });
  assert.ok(oud.xMax < nu - 13 * DAG);
});

test('periodeBegin: dag, week (maandag) en maand', () => {
  const woensdag = new Date(2026, 11, 2, 15, 30).getTime(); // wo 2 dec 2026
  assert.equal(periodeBegin(woensdag, 'dag'), new Date(2026, 11, 2).getTime());
  assert.equal(periodeBegin(woensdag, 'week'), new Date(2026, 10, 30).getTime()); // ma 30 nov
  assert.equal(periodeBegin(woensdag, 'maand'), new Date(2026, 11, 1).getTime());
});

test('groepeerPerPeriode middelt per dag en telt het aantal', () => {
  const p = (d, u, sys) => ({ t: new Date(2026, 11, d, u).getTime(), sys, dia: 80, pulse: 70 });
  const g = groepeerPerPeriode([p(1, 8, 140), p(1, 20, 130), p(2, 8, 120)], 'dag', ['sys', 'dia', 'pulse']);
  assert.equal(g.length, 2);
  assert.deepEqual([g[0].sys, g[0].aantal, g[1].sys], [135, 2, 120]);
  assert.equal(g[0].t, new Date(2026, 11, 1, 12).getTime()); // midden van de dag
  const kg = groepeerPerPeriode([{ t: g[0].t, kg: 72.4 }, { t: g[0].t, kg: 72.7 }], 'week', ['kg'], 1);
  assert.equal(kg[0].kg, 72.6);
});

test('filterBereik en uurVanDag', () => {
  const e = (d) => ({ datetime: new Date(2026, 11, d, 12).toISOString() });
  const lijst = [e(1), e(5), e(10)];
  assert.equal(filterBereik(lijst, new Date(2026, 11, 2).getTime(), new Date(2026, 11, 10, 23, 59).getTime()).length, 2);
  assert.equal(uurVanDag(new Date(2026, 11, 1, 8, 30).getTime()), 8.5);
});

test('datumStreepjes: niet te veel, en grover bij een lange periode', () => {
  const begin = new Date(2026, 0, 1).getTime();
  const kort = datumStreepjes(begin, begin + 3 * DAG, 'meting');
  assert.equal(kort.eenheid, 'dag');
  const lang = datumStreepjes(begin, begin + 365 * DAG, 'meting');
  assert.equal(lang.eenheid, 'maand');
  assert.ok(lang.waarden.length <= 6);
  assert.ok(datumStreepjes(begin, begin + 60 * DAG, 'week').waarden.every((t) => new Date(t).getDay() === 1 || new Date(t).getDate() === 1));
});
