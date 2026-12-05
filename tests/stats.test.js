// Tests voor js/stats.js — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gemiddeldeReadings,
  filterPeriode,
  dagdeel,
  samenvatting,
  ochtendAvond,
  grafiekPunten,
  klachtTelling,
  gewichtSamenvatting,
} from '../js/stats.js';

// Hulpje: maak een meting op een lokale datum/tijd.
const meting = (dag, uur, ...readings) => ({
  type: 'meting',
  datetime: new Date(2026, 11, dag, uur, 0).toISOString(),
  readings: readings.map(([sys, dia, pulse]) => ({ sys, dia, pulse })),
  complaints: [],
});

test('gemiddeldeReadings rondt af op hele getallen', () => {
  assert.deepEqual(gemiddeldeReadings([{ sys: 140, dia: 90, pulse: 70 }, { sys: 135, dia: 87, pulse: 71 }]), { sys: 138, dia: 89, pulse: 71 });
  assert.equal(gemiddeldeReadings([]), null);
});

test('filterPeriode: laatste 7 dagen, en alles', () => {
  const nu = new Date(2026, 11, 20, 12, 0);
  const lijst = [meting(19, 8, [130, 80, 70]), meting(14, 8, [130, 80, 70]), meting(1, 8, [130, 80, 70])];
  assert.equal(filterPeriode(lijst, 7, nu).length, 2);
  assert.equal(filterPeriode(lijst, null, nu).length, 3);
});

test('dagdeel: grenzen 12:00 en 18:00', () => {
  assert.equal(dagdeel(new Date(2026, 0, 1, 11, 59)), 'ochtend');
  assert.equal(dagdeel(new Date(2026, 0, 1, 12, 0)), 'middag');
  assert.equal(dagdeel(new Date(2026, 0, 1, 17, 59)), 'middag');
  assert.equal(dagdeel(new Date(2026, 0, 1, 18, 0)), 'avond');
});

test('samenvatting: elk meetmoment telt één keer (met zijn gemiddelde)', () => {
  const s = samenvatting([
    meting(1, 8, [140, 90, 70], [130, 84, 66]), // gemiddeld 135/87, 68
    meting(2, 8, [125, 81, 62]),
  ]);
  assert.equal(s.aantal, 2);
  assert.deepEqual(s.gem, { sys: 130, dia: 84, pulse: 65 });
  assert.deepEqual(s.min, { sys: 125, dia: 81, pulse: 62 });
  assert.deepEqual(s.max, { sys: 135, dia: 87, pulse: 68 });
  assert.equal(samenvatting([]), null);
});

test('ochtendAvond: verschil = avond min ochtend; middag telt niet mee', () => {
  const r = ochtendAvond([
    meting(1, 8, [130, 80, 70]),
    meting(2, 9, [134, 82, 72]),
    meting(1, 20, [140, 86, 68]),
    meting(2, 14, [180, 110, 90]), // middag: genegeerd
  ]);
  assert.equal(r.ochtend.gem.sys, 132);
  assert.equal(r.avond.gem.sys, 140);
  assert.deepEqual(r.verschil, { sys: 8, dia: 5, pulse: -3 });
});

test('ochtendAvond: geen verschil als avondmetingen ontbreken', () => {
  const r = ochtendAvond([meting(1, 8, [130, 80, 70])]);
  assert.equal(r.avond, null);
  assert.equal(r.verschil, null);
});

test('grafiekPunten staan op volgorde van tijd', () => {
  const p = grafiekPunten([meting(3, 8, [130, 80, 70]), meting(1, 8, [120, 75, 65])]);
  assert.equal(p[0].sys, 120);
  assert.ok(p[0].t < p[1].t);
});

test('klachtTelling telt per klacht en negeert "geen klachten"', () => {
  const t = klachtTelling([
    { complaints: ['moe', 'duizelig'] },
    { complaints: ['moe'] },
    { complaints: ['geen'] },
    { complaints: ['eigen:Misselijk'] },
  ]);
  assert.deepEqual(t[0], { code: 'moe', aantal: 2 });
  assert.equal(t.length, 3);
});

test('gewichtSamenvatting: gemiddelde, min, max en verschil eerste→laatste', () => {
  const w = (dag, kg) => ({ type: 'gewicht', datetime: new Date(2026, 11, dag, 8).toISOString(), weightKg: kg });
  const s = gewichtSamenvatting([w(3, 71.2), w(1, 72.4), w(2, 71.9)]);
  assert.equal(s.aantal, 3);
  assert.equal(s.gem, 71.8);
  assert.equal(s.min, 71.2);
  assert.equal(s.max, 72.4);
  assert.equal(s.verschil, -1.2);
  assert.equal(gewichtSamenvatting([]), null);
});
