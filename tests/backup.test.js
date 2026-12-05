// Tests voor js/backup.js — draai met: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  maakBackup, leesBackup, samenvoegPlan, voegInstellingenSamen, herinneringNodig,
  telSoorten, bestandsnaam, BackupFout, uitstelTot,
} from '../js/backup.js';

const meting = {
  id: 'm1', type: 'meting', datetime: '2026-12-05T07:05:00.000Z',
  readings: [{ sys: 140, dia: 90, pulse: 70 }], complaints: ['geen'], complaintText: '', note: '',
  source: 'handmatig', createdAt: '2026-12-05T07:06:00.000Z', updatedAt: '2026-12-05T07:06:00.000Z', schemaVersion: 1,
};
const weging = { ...meting, id: 'w1', type: 'gewicht', readings: undefined, weightKg: 72.5, complaints: [] };
delete weging.readings;
const instellingen = { lettergrootte: 'groot', gewichtAan: true, naam: 'Test', eigenKlachten: ['eigen:Misselijk'] };
const STANDAARD = { lettergrootte: 'normaal', gewichtAan: false, naam: '', eigenKlachten: [] };

test('back-up heen en terug geeft dezelfde gegevens', () => {
  const tekst = JSON.stringify(maakBackup([meting, weging], instellingen, new Date('2026-12-05T10:00:00Z')));
  const terug = leesBackup(tekst);
  assert.deepEqual(terug.entries, [meting, weging]);
  assert.deepEqual(terug.instellingen, instellingen);
  assert.equal(terug.gemaakt, '2026-12-05T10:00:00.000Z');
  assert.equal(terug.overgeslagen, 0);
});

test('leesBackup weigert vreemde bestanden met een leesbare melding', () => {
  assert.throws(() => leesBackup('geen json'), BackupFout);
  assert.throws(() => leesBackup('{"app":"iets anders","entries":[]}'), BackupFout);
  assert.throws(() => leesBackup('{"app":"bloeddruk-logboek","formaat":99,"entries":[]}'), /nieuwere versie/);
});

test('leesBackup slaat kapotte entries over en laat onbekende velden weg', () => {
  const kapot = { ...meting, id: 'x', readings: [{ sys: 999, dia: 90, pulse: 70 }] };
  const metExtra = { ...meting, id: 'y', '<script>': 'boe' };
  const r = leesBackup(JSON.stringify(maakBackup([kapot, metExtra, { id: 'z' }], {})));
  assert.equal(r.entries.length, 1);
  assert.equal(r.overgeslagen, 2);
  assert.equal('<script>' in r.entries[0], false);
});

test('samenvoegPlan: nieuw, nieuwer en gelijk', () => {
  const ouder = { ...meting, updatedAt: '2026-12-01T00:00:00.000Z' };
  const plan = samenvoegPlan([ouder, weging], [meting, weging, { ...meting, id: 'm2' }]);
  assert.equal(plan.nieuw, 1);
  assert.equal(plan.bijgewerkt, 1);
  assert.equal(plan.gelijk, 1);
  assert.deepEqual(plan.teBewaren.map((e) => e.id), ['m1', 'm2']);
});

test('instellingen: standaardwaarden worden aangevuld, eigen keuzes blijven', () => {
  const nieuweTelefoon = voegInstellingenSamen(STANDAARD, instellingen, STANDAARD);
  assert.deepEqual(nieuweTelefoon, instellingen);
  const alIngesteld = voegInstellingenSamen({ ...STANDAARD, lettergrootte: 'maximaal', eigenKlachten: ['eigen:Jeuk'] }, instellingen, STANDAARD);
  assert.equal(alIngesteld.lettergrootte, 'maximaal');
  assert.deepEqual(alIngesteld.eigenKlachten, ['eigen:Jeuk', 'eigen:Misselijk']);
});

test('herinnering: na 30 dagen, of na 7 dagen als er nooit een back-up was', () => {
  const nu = new Date('2026-12-31T12:00:00Z');
  const entries = [meting]; // aangemaakt op 5 december
  assert.equal(herinneringNodig({ entries: [], nu }), false);
  assert.equal(herinneringNodig({ entries, nu }), true); // nooit, en 26 dagen oud
  assert.equal(herinneringNodig({ entries, laatsteBackup: '2026-12-20T00:00:00Z', nu }), false);
  assert.equal(herinneringNodig({ entries, laatsteBackup: '2026-11-20T00:00:00Z', nu }), true);
  assert.equal(herinneringNodig({ entries, nu: new Date('2026-12-08T12:00:00Z') }), false); // nog geen 7 dagen
  assert.equal(herinneringNodig({ entries, uitgesteldTot: uitstelTot(nu), nu }), false); // "Later" getikt
});

test('telSoorten en bestandsnaam', () => {
  assert.deepEqual(telSoorten([meting, meting, weging]), { meting: 2, klacht: 0, gewicht: 1 });
  assert.equal(bestandsnaam('bloeddruk-backup', 'json', new Date(2026, 0, 9)), 'bloeddruk-backup-2026-01-09.json');
});
