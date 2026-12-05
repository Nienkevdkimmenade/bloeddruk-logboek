// =============================================================================
// validation.js — controleert wat je moeder invult, vóór het wordt opgeslagen.
//
// Twee soorten meldingen:
//   - FOUTEN:         opslaan kan niet (leeg veld, onmogelijke waarde, ...).
//   - WAARSCHUWINGEN: opslaan mag wel, maar we vragen "Klopt dit?" om typfouten
//                     op te vangen. Bewust neutraal geformuleerd: de app zegt
//                     nooit of een waarde "goed" of "slecht" is.
//
// Alle grenzen staan bovenaan als constanten, zodat je ze makkelijk kunt
// aanpassen. Pure functies → getest in tests/validation.test.js.
// =============================================================================

import { gemiddeldeReadings } from './stats.js';
import { formatKg } from './format.js';
import { echteKlachten } from './klachten.js';

// Fysiek mogelijke grenzen (min/max) en "ongewoon, dus even checken"-grenzen.
export const BEREIK = {
  sys: { naam: 'bovendruk', min: 60, max: 260, gewoonMin: 80, gewoonMax: 200 },
  dia: { naam: 'onderdruk', min: 30, max: 160, gewoonMin: 40, gewoonMax: 120 },
  pulse: { naam: 'hartslag', min: 30, max: 220, gewoonMin: 40, gewoonMax: 150 },
};
const VELDEN = ['sys', 'dia', 'pulse'];

// Verschillen de metingen binnen één sessie meer dan dit (mmHg)? Dan even checken.
export const MAX_SPREIDING = 25;

export const GEWICHT = { min: 30, max: 250, maxVerschil: 3 };

// Wanneer tonen we de vaste verwijzing naar huisarts/112?
export const VERWIJZING = { sys: 180, dia: 110, klachten: ['pijn-op-de-borst', 'benauwd'] };
export const VERWIJZING_TEKST =
  'Maakt u zich zorgen of houden de klachten aan? Neem contact op met uw huisarts. ' +
  'Bij acute pijn op de borst of ernstige benauwdheid: bel 112.';

// Richtwaarde thuismeting: de stippellijnen in de grafiek. Instelbaar in
// Instellingen (bijv. als de huisarts een andere waarde noemt).
export const STANDAARD_RICHTWAARDE = { sys: 135, dia: 85 };
export const RICHTWAARDE_BEREIK = { sys: { min: 100, max: 200 }, dia: { min: 50, max: 130 } };

/**
 * Controleert een ingevulde richtwaarde. Geeft { sys, dia } of { fout }.
 */
export function valideerRichtwaarde(sysTekst, diaTekst) {
  const sys = leesGetal(sysTekst);
  const dia = leesGetal(diaTekst);
  const { sys: bs, dia: bd } = RICHTWAARDE_BEREIK;
  if (sys == null || dia == null || Number.isNaN(sys) || Number.isNaN(dia) || !Number.isInteger(sys) || !Number.isInteger(dia)) {
    return { fout: 'Vul bij boven en onder een heel getal in.' };
  }
  if (sys < bs.min || sys > bs.max) return { fout: `Bovendruk moet tussen ${bs.min} en ${bs.max} liggen.` };
  if (dia < bd.min || dia > bd.max) return { fout: `Onderdruk moet tussen ${bd.min} en ${bd.max} liggen.` };
  if (sys <= dia) return { fout: 'De bovendruk moet hoger zijn dan de onderdruk.' };
  return { sys, dia };
}

// Hoe ver in de toekomst mag een tijdstip liggen (klok van het toestel kan iets afwijken)?
const TOEKOMST_MARGE_MS = 10 * 60 * 1000;

/**
 * Leest een getal uit een invoerveld. Komma mag ('72,5').
 * Geeft null bij een leeg veld en NaN bij onzin ('12a').
 */
export function leesGetal(waarde) {
  if (waarde === null || waarde === undefined) return null;
  if (typeof waarde === 'number') return Number.isFinite(waarde) ? waarde : NaN;
  const tekst = String(waarde).trim().replace(',', '.');
  if (tekst === '') return null;
  if (!/^\d+(\.\d+)?$/.test(tekst)) return NaN;
  return Number(tekst);
}

/**
 * Controleert de 1-3 metingen van één sessie.
 * rijen: [{ sys, dia, pulse }, ...] — waarden mogen tekst zijn (uit de invoervelden).
 * Rij 1 is verplicht; rij 2 en 3 mogen helemaal leeg blijven.
 *
 * Geeft terug: { fouten: [{rij, veld, tekst}], waarschuwingen: [tekst], readings: [{sys,dia,pulse}] }
 */
export function valideerMeting(rijen) {
  const fouten = [];
  const waarschuwingen = [];
  const readings = [];

  rijen.forEach((rij, index) => {
    const nr = index + 1;
    const waarden = {};
    for (const veld of VELDEN) waarden[veld] = leesGetal(rij?.[veld]);

    const allesLeeg = VELDEN.every((veld) => waarden[veld] === null);
    if (allesLeeg) {
      if (nr === 1) {
        fouten.push({ rij: 1, veld: 'sys', tekst: 'Vul bij de 1e meting de bovendruk, onderdruk en hartslag in.' });
      }
      return; // rij 2 of 3 leeg laten is prima
    }

    let rijGoed = true;
    for (const veld of VELDEN) {
      const b = BEREIK[veld];
      const w = waarden[veld];
      if (w === null) {
        fouten.push({ rij: nr, veld, tekst: `De ${b.naam} bij de ${nr}e meting is nog leeg.` });
        rijGoed = false;
      } else if (Number.isNaN(w) || !Number.isInteger(w)) {
        fouten.push({ rij: nr, veld, tekst: `De ${b.naam} bij de ${nr}e meting is geen heel getal. Gebruik alleen cijfers, bijvoorbeeld 120.` });
        rijGoed = false;
      } else if (w < b.min || w > b.max) {
        fouten.push({ rij: nr, veld, tekst: `Een ${b.naam} van ${w} kan niet kloppen (${nr}e meting). Kijk nog eens op de meter.` });
        rijGoed = false;
      } else if (w < b.gewoonMin || w > b.gewoonMax) {
        waarschuwingen.push(`U vulde bij de ${nr}e meting een ${b.naam} van ${w} in.`);
      }
    }

    if (rijGoed && waarden.sys <= waarden.dia) {
      fouten.push({
        rij: nr,
        veld: 'dia',
        tekst: `Bij de ${nr}e meting is de onderdruk (${waarden.dia}) niet lager dan de bovendruk (${waarden.sys}). Zijn ze misschien omgewisseld?`,
      });
      rijGoed = false;
    }

    if (rijGoed) readings.push({ sys: waarden.sys, dia: waarden.dia, pulse: waarden.pulse });
  });

  // Grote verschillen tussen de metingen van één sessie wijzen vaak op een typfout.
  if (fouten.length === 0 && readings.length > 1) {
    for (const veld of ['sys', 'dia']) {
      const lijst = readings.map((r) => r[veld]);
      const laagste = Math.min(...lijst);
      const hoogste = Math.max(...lijst);
      if (hoogste - laagste > MAX_SPREIDING) {
        waarschuwingen.push(`De ${BEREIK[veld].naam} verschilt veel tussen uw metingen (van ${laagste} tot ${hoogste}).`);
      }
    }
  }

  return { fouten, waarschuwingen, readings };
}

/**
 * Controleert een gewicht. vorigeKg = de vorige weging (of null).
 * Geeft terug: { fouten: [tekst], waarschuwingen: [tekst], kg }
 */
export function valideerGewicht(waarde, vorigeKg = null) {
  const kg = leesGetal(waarde);
  if (kg === null) return { fouten: ['Vul uw gewicht in.'], waarschuwingen: [], kg: null };
  if (Number.isNaN(kg)) return { fouten: ['Het gewicht is geen getal. Schrijf het bijvoorbeeld zo: 72,5'], waarschuwingen: [], kg: null };
  if (kg < GEWICHT.min || kg > GEWICHT.max) {
    return { fouten: [`Een gewicht van ${formatKg(kg)} kg kan niet kloppen.`], waarschuwingen: [], kg: null };
  }

  const afgerond = Math.round(kg * 10) / 10;
  const waarschuwingen = [];
  if (vorigeKg !== null && Math.abs(afgerond - vorigeKg) > GEWICHT.maxVerschil) {
    waarschuwingen.push(`U vulde ${formatKg(afgerond)} kg in. De vorige keer was dat ${formatKg(vorigeKg)} kg.`);
  }
  return { fouten: [], waarschuwingen, kg: afgerond };
}

/** Bij "Alleen klacht" moet er een klacht gekozen óf beschreven zijn. */
export function valideerKlacht(complaints, complaintText) {
  if (echteKlachten(complaints).length === 0 && !String(complaintText ?? '').trim()) {
    return ['Kies een klacht, of beschrijf uw klacht bij Toelichting.'];
  }
  return [];
}

/** Het tijdstip moet geldig zijn en mag niet in de toekomst liggen. */
export function valideerTijdstip(datum, nu = new Date()) {
  if (!(datum instanceof Date) || Number.isNaN(datum.getTime())) {
    return ['De datum of tijd is niet goed ingevuld.'];
  }
  if (datum.getTime() - nu.getTime() > TOEKOMST_MARGE_MS) {
    return ['De datum en tijd liggen in de toekomst. Pas ze aan.'];
  }
  return [];
}

/**
 * Moet de vaste, neutrale verwijzing (huisarts/112) getoond worden?
 * Ja bij een gemiddelde ≥ 180 boven of ≥ 110 onder, of bij bepaalde klachten.
 */
export function heeftVerwijzing(entry) {
  const gem = gemiddeldeReadings(entry.readings);
  if (gem && (gem.sys >= VERWIJZING.sys || gem.dia >= VERWIJZING.dia)) return true;
  return (entry.complaints ?? []).some((c) => VERWIJZING.klachten.includes(c));
}
