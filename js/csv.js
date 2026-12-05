// =============================================================================
// csv.js — gegevens als tabel (CSV) voor Excel of R.
//
// Formaat (Nederlandse Excel opent het direct goed):
//   - scheidingsteken ;   en decimale komma (72,5)
//   - een "BOM" aan het begin, zodat Excel weet dat het UTF-8 is (é, ë)
//   - één regel per meetmoment / klacht / weging, oudste eerst
//
// In R:   d <- read.csv2("bloeddruk-export-2026-12-05.csv", fileEncoding = "UTF-8-BOM")
//
// Pure functies, getest in tests/csv.test.js.
// =============================================================================

import { gemiddeldeReadings } from './stats.js';
import { klachtLabel, echteKlachten } from './klachten.js';

export const BOM = '﻿';
const SCHEIDING = ';';
const REGELEINDE = '\r\n';

export const KOLOMMEN = [
  'datum', 'tijd', 'soort',
  'boven_1', 'onder_1', 'hartslag_1',
  'boven_2', 'onder_2', 'hartslag_2',
  'boven_3', 'onder_3', 'hartslag_3',
  'boven_gem', 'onder_gem', 'hartslag_gem', 'aantal_metingen',
  'gewicht_kg', 'klachten', 'toelichting', 'notitie',
];

const tweeCijfers = (n) => String(n).padStart(2, '0');

/**
 * Maakt één cel veilig:
 *  - tekst met ; " of een regeleinde komt tussen aanhalingstekens
 *  - tekst die met = + - @ begint krijgt een ' ervoor, zodat Excel het niet
 *    als formule uitvoert (bijv. een notitie "=1+1")
 */
export function csvCel(waarde) {
  if (waarde == null) return '';
  let tekst = String(waarde);
  if (/^[=+\-@\t\r]/.test(tekst)) tekst = `'${tekst}`;
  if (/[";\r\n]/.test(tekst)) tekst = `"${tekst.replaceAll('"', '""')}"`;
  return tekst;
}

/** 72.5 → '72,5' (geen duizendtallen-punt, zodat R en Excel het als getal lezen). */
function decimaal(getal) {
  return getal == null ? '' : String(getal).replace('.', ',');
}

/** Eén entry → de waarden voor één regel (in de volgorde van KOLOMMEN). */
function regelWaarden(e) {
  const d = new Date(e.datetime);
  const r = e.readings ?? [];
  const gem = e.type === 'meting' ? gemiddeldeReadings(r) : null;
  const meting = (i, veld) => r[i]?.[veld] ?? '';
  return [
    `${d.getFullYear()}-${tweeCijfers(d.getMonth() + 1)}-${tweeCijfers(d.getDate())}`,
    `${tweeCijfers(d.getHours())}:${tweeCijfers(d.getMinutes())}`,
    e.type,
    meting(0, 'sys'), meting(0, 'dia'), meting(0, 'pulse'),
    meting(1, 'sys'), meting(1, 'dia'), meting(1, 'pulse'),
    meting(2, 'sys'), meting(2, 'dia'), meting(2, 'pulse'),
    gem?.sys ?? '', gem?.dia ?? '', gem?.pulse ?? '', gem ? r.length : '',
    e.type === 'gewicht' ? decimaal(e.weightKg) : '',
    echteKlachten(e.complaints).map(klachtLabel).join(', '),
    e.complaintText ?? '',
    e.note ?? '',
  ];
}

/**
 * Alle entries als CSV-tekst (inclusief BOM), oudste eerst.
 * metGewicht = false → wegingen worden overgeslagen.
 */
export function maakCsv(entries, { metGewicht = true } = {}) {
  const regels = [...entries]
    .filter((e) => metGewicht || e.type !== 'gewicht')
    .sort((a, b) => a.datetime.localeCompare(b.datetime))
    .map((e) => regelWaarden(e).map(csvCel).join(SCHEIDING));
  return BOM + [KOLOMMEN.join(SCHEIDING), ...regels].join(REGELEINDE) + REGELEINDE;
}
