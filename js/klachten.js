// =============================================================================
// klachten.js — de vaste lijst met snelkeuze-klachten.
//
// Wil je een klacht toevoegen of hernoemen? Doe dat alleen hier.
// Let op: verander nooit de `code` van een bestaande klacht, want die staat
// opgeslagen in de metingen. Alleen het `label` (wat je moeder ziet) mag je
// vrij aanpassen.
// =============================================================================

export const GEEN_KLACHTEN = 'geen';

export const KLACHTEN = [
  { code: GEEN_KLACHTEN, label: 'Geen klachten' },
  { code: 'duizelig', label: 'Duizelig' },
  { code: 'hoofdpijn', label: 'Hoofdpijn' },
  { code: 'benauwd', label: 'Benauwd' },
  { code: 'hartkloppingen', label: 'Hartkloppingen' },
  { code: 'moe', label: 'Moe' },
  { code: 'pijn-op-de-borst', label: 'Pijn op de borst' },
];

// --- Eigen klachten -------------------------------------------------------------
// Je moeder kan zelf klachten toevoegen (bijv. "Misselijk"). De code daarvan is
// 'eigen:' + de tekst, dus 'eigen:Misselijk'. Zo staat het label altijd in de
// code zelf, en blijft een oude meting leesbaar, ook als de knop later uit
// Instellingen verwijderd wordt.
export const EIGEN_PREFIX = 'eigen:';
export const MAX_KLACHT_LENGTE = 25;

/** Geeft het leesbare label bij een code, bijv. 'pijn-op-de-borst' → 'Pijn op de borst'. */
export function klachtLabel(code) {
  if (code.startsWith(EIGEN_PREFIX)) return code.slice(EIGEN_PREFIX.length);
  const klacht = KLACHTEN.find((k) => k.code === code);
  return klacht ? klacht.label : code;
}

/**
 * Maakt van ingetypte tekst een eigen klacht.
 * bestaandeEigen: codes van de eigen klachten die er al zijn.
 * Geeft { code } terug, of { fout } met een melding in gewone taal.
 * Bestaat de klacht al (ook als standaardknop)? Dan komt die code terug.
 */
export function maakEigenKlacht(tekst, bestaandeEigen = []) {
  const opgeschoond = String(tekst ?? '').trim().replace(/\s+/g, ' ');
  if (!opgeschoond) return { fout: 'Typ eerst welke klacht u wilt toevoegen.' };
  if (opgeschoond.length > MAX_KLACHT_LENGTE) {
    return { fout: `Houd het kort: maximaal ${MAX_KLACHT_LENGTE} letters. Een toelichting kunt u in het tekstveld kwijt.` };
  }
  const label = opgeschoond[0].toLocaleUpperCase('nl-NL') + opgeschoond.slice(1);
  const zelfde = (l) => l.toLocaleLowerCase('nl-NL') === label.toLocaleLowerCase('nl-NL');

  const standaard = KLACHTEN.find((k) => zelfde(k.label));
  if (standaard) return { code: standaard.code, bestondAl: true };
  const eigen = bestaandeEigen.find((c) => zelfde(klachtLabel(c)));
  if (eigen) return { code: eigen, bestondAl: true };
  return { code: EIGEN_PREFIX + label, bestondAl: false };
}

/** Alle knoppen: de vaste klachten plus de eigen klachten. */
export function alleKlachtKeuzes(eigenCodes = []) {
  return [...KLACHTEN, ...eigenCodes.map((code) => ({ code, label: klachtLabel(code), eigen: true }))];
}

/**
 * Zet een klacht aan of uit en geeft een NIEUWE lijst terug.
 * 'Geen klachten' sluit de andere klachten uit (en andersom).
 */
export function wisselKlacht(gekozen, code) {
  if (gekozen.includes(code)) {
    return gekozen.filter((c) => c !== code);
  }
  if (code === GEEN_KLACHTEN) {
    return [GEEN_KLACHTEN];
  }
  return [...gekozen.filter((c) => c !== GEEN_KLACHTEN), code];
}

/** Echte klachten, dus zonder 'Geen klachten'. */
export function echteKlachten(complaints = []) {
  return complaints.filter((c) => c !== GEEN_KLACHTEN);
}
