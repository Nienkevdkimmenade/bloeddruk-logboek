// =============================================================================
// backup.js — back-up maken en terugzetten (het REKENWERK, zonder scherm).
//
// Een back-up is een JSON-bestand met alle entries en de instellingen:
//   { app: 'bloeddruk-logboek', formaat: 1, gemaakt: '2026-12-05T10:00:00Z',
//     entries: [...], instellingen: {...} }
// Het bestand is NIET versleuteld (bewuste keuze: een vergeten wachtwoord =
// alles kwijt). Stuur het daarom alleen naar je eigen mail.
//
// Terugzetten = SAMENVOEGEN op id: niets op het toestel wordt gewist.
// Staat een entry al op het toestel, dan wint de versie die het laatst is
// gewijzigd (updatedAt).
//
// Pure functies, getest in tests/backup.test.js. De knoppen en het delen
// staan in backup-acties.js.
// =============================================================================

import { BEREIK, GEWICHT } from './validation.js';

export const APP_NAAM = 'bloeddruk-logboek';
export const BACKUP_FORMAAT = 1;

// Herinnering: na hoeveel dagen zonder back-up?
export const HERINNERING_DAGEN = 30;
// Nog nooit een back-up gemaakt: herinner zodra de oudste meting zo oud is.
export const EERSTE_HERINNERING_DAGEN = 7;
// "Later" getikt: zo lang niet opnieuw vragen.
export const UITSTEL_DAGEN = 7;

const SOORTEN = ['meting', 'klacht', 'gewicht'];
const DAG_MS = 24 * 60 * 60 * 1000;

/** Het back-up-object (wordt daarna met JSON.stringify een bestand). */
export function maakBackup(entries, instellingen, nu = new Date()) {
  return {
    app: APP_NAAM,
    formaat: BACKUP_FORMAAT,
    gemaakt: nu.toISOString(),
    entries,
    instellingen,
  };
}

/** Bestandsnaam met datum, bijv. 'bloeddruk-backup-2026-12-05.json'. */
export function bestandsnaam(voorvoegsel, extensie, nu = new Date()) {
  const twee = (n) => String(n).padStart(2, '0');
  return `${voorvoegsel}-${nu.getFullYear()}-${twee(nu.getMonth() + 1)}-${twee(nu.getDate())}.${extensie}`;
}

// --- Inlezen en controleren -------------------------------------------------------

/** Een fout met een melding die je moeder kan lezen. */
export class BackupFout extends Error {}

const isTekst = (x, max = 2000) => typeof x === 'string' && x.length <= max;
const binnen = (x, { min, max }) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;

/**
 * Controleert één entry uit een back-up en neemt alleen de bekende velden over
 * (zo komt er nooit iets vreemds in de database). Geeft null als de entry niet klopt.
 */
export function schoonEntry(e) {
  if (!e || typeof e !== 'object') return null;
  if (!isTekst(e.id, 100) || !e.id) return null;
  if (!SOORTEN.includes(e.type)) return null;
  if (!isTekst(e.datetime, 40) || Number.isNaN(Date.parse(e.datetime))) return null;

  const complaints = e.complaints ?? [];
  if (!Array.isArray(complaints) || !complaints.every((c) => isTekst(c, 100))) return null;

  const schoon = {
    id: e.id,
    type: e.type,
    datetime: e.datetime,
    complaints,
    complaintText: isTekst(e.complaintText) ? e.complaintText : '',
    note: isTekst(e.note) ? e.note : '',
    source: isTekst(e.source, 30) ? e.source : 'handmatig',
    createdAt: isTekst(e.createdAt, 40) ? e.createdAt : e.datetime,
    updatedAt: isTekst(e.updatedAt, 40) ? e.updatedAt : e.datetime,
    schemaVersion: Number.isInteger(e.schemaVersion) ? e.schemaVersion : 1,
  };

  if (e.type === 'meting') {
    const r = e.readings;
    if (!Array.isArray(r) || r.length < 1 || r.length > 3) return null;
    const goed = r.every((m) => m && binnen(m.sys, BEREIK.sys) && binnen(m.dia, BEREIK.dia) && binnen(m.pulse, BEREIK.pulse));
    if (!goed) return null;
    schoon.readings = r.map((m) => ({ sys: m.sys, dia: m.dia, pulse: m.pulse }));
  }
  if (e.type === 'gewicht') {
    if (!binnen(e.weightKg, GEWICHT)) return null;
    schoon.weightKg = e.weightKg;
  }
  return schoon;
}

/**
 * Leest de tekst van een back-upbestand.
 * Geeft { gemaakt, entries, instellingen, overgeslagen } of gooit een BackupFout.
 * overgeslagen = aantal entries dat niet klopte en dus niet wordt teruggezet.
 */
export function leesBackup(tekst) {
  let data;
  try {
    data = JSON.parse(String(tekst).replace(/^﻿/, ''));
  } catch {
    throw new BackupFout('Dit bestand is geen back-up van deze app.');
  }
  if (!data || data.app !== APP_NAAM || !Array.isArray(data.entries)) {
    throw new BackupFout('Dit bestand is geen back-up van deze app.');
  }
  if (!Number.isInteger(data.formaat) || data.formaat > BACKUP_FORMAAT) {
    throw new BackupFout('Deze back-up is gemaakt met een nieuwere versie van de app. Open de app eerst met internet, zodat hij wordt bijgewerkt.');
  }
  const entries = data.entries.map(schoonEntry).filter(Boolean);
  const gemaakt = Number.isNaN(Date.parse(data.gemaakt)) ? null : data.gemaakt;
  const instellingen = data.instellingen && typeof data.instellingen === 'object' ? data.instellingen : {};
  return { gemaakt, entries, instellingen, overgeslagen: data.entries.length - entries.length };
}

/** Telt per soort: { meting: 3, klacht: 1, gewicht: 0 }. */
export function telSoorten(entries) {
  const telling = { meting: 0, klacht: 0, gewicht: 0 };
  for (const e of entries) telling[e.type]++;
  return telling;
}

/**
 * Bepaalt wat er bij terugzetten gebeurt.
 * Geeft { nieuw, bijgewerkt, gelijk, teBewaren } — teBewaren gaat naar de database.
 */
export function samenvoegPlan(opToestel, uitBackup) {
  const bestaand = new Map(opToestel.map((e) => [e.id, e]));
  const plan = { nieuw: 0, bijgewerkt: 0, gelijk: 0, teBewaren: [] };
  for (const e of uitBackup) {
    const huidig = bestaand.get(e.id);
    if (!huidig) {
      plan.nieuw++;
      plan.teBewaren.push(e);
    } else if ((e.updatedAt ?? '') > (huidig.updatedAt ?? '')) {
      plan.bijgewerkt++;
      plan.teBewaren.push(e);
    } else {
      plan.gelijk++;
    }
  }
  return plan;
}

/**
 * Instellingen samenvoegen. Regel: een instelling die op dit toestel nog op de
 * standaardwaarde staat, krijgt de waarde uit de back-up (handig op een nieuwe
 * telefoon). Eigen klachten worden samengevoegd.
 */
export function voegInstellingenSamen(huidig, uitBackup, standaard) {
  const resultaat = { ...huidig };
  for (const sleutel of Object.keys(standaard)) {
    if (sleutel === 'eigenKlachten') continue;
    const waarde = uitBackup[sleutel];
    if (waarde === undefined || typeof waarde !== typeof standaard[sleutel]) continue;
    if (huidig[sleutel] === standaard[sleutel]) resultaat[sleutel] = waarde;
  }
  const eigen = Array.isArray(uitBackup.eigenKlachten) ? uitBackup.eigenKlachten.filter((c) => isTekst(c, 100)) : [];
  resultaat.eigenKlachten = [...new Set([...(huidig.eigenKlachten ?? []), ...eigen])];
  return resultaat;
}

/**
 * Moet de back-upherinnering op het startscherm verschijnen?
 * laatsteBackup / uitgesteldTot: ISO-tekst of null. entries: alle entries.
 */
export function herinneringNodig({ laatsteBackup, uitgesteldTot, entries, nu = new Date() }) {
  if (entries.length === 0) return false;
  if (uitgesteldTot && Date.parse(uitgesteldTot) > nu.getTime()) return false;
  if (laatsteBackup) return nu.getTime() - Date.parse(laatsteBackup) >= HERINNERING_DAGEN * DAG_MS;
  const oudste = Math.min(...entries.map((e) => Date.parse(e.createdAt ?? e.datetime)));
  return nu.getTime() - oudste >= EERSTE_HERINNERING_DAGEN * DAG_MS;
}

/** Datum tot wanneer de herinnering na "Later" weg blijft. */
export function uitstelTot(nu = new Date()) {
  return new Date(nu.getTime() + UITSTEL_DAGEN * DAG_MS).toISOString();
}
