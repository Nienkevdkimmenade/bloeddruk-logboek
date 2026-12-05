// =============================================================================
// settings.js — instellingen van je moeder: lettergrootte en gewicht aan/uit.
//
// Ze worden bewaard in de 'meta'-store (zie db.js), dus ze gaan ook mee in de
// back-up. De rest van de app leest ze via `instellingen()`.
// =============================================================================

import { haalMeta, bewaarMeta } from './db.js';
import { STANDAARD_RICHTWAARDE } from './validation.js';

// px = lettergrootte van gewone tekst. Alles in de app is in `rem` opgemaakt,
// dus knoppen en velden groeien vanzelf mee.
export const LETTERGROOTTES = [
  { code: 'normaal', label: 'Normaal', px: 20 },
  { code: 'groot', label: 'Groot', px: 23 },
  { code: 'extra-groot', label: 'Extra groot', px: 26 },
  { code: 'maximaal', label: 'Maximaal', px: 30 },
];

// naam: voor de groet op het startscherm. Staat alleen op het toestel, niet in
// de code (die is openbaar op GitHub).
// eigenKlachten: zelf toegevoegde klachtknoppen, bijv. ['eigen:Misselijk'] (zie klachten.js).
// richtSys/richtDia: de stippellijnen in de bloeddrukgrafiek (zie validation.js).
export const STANDAARD = {
  lettergrootte: 'normaal',
  gewichtAan: false,
  naam: '',
  eigenKlachten: [],
  richtSys: STANDAARD_RICHTWAARDE.sys,
  richtDia: STANDAARD_RICHTWAARDE.dia,
};
export const MAX_NAAM_LENGTE = 30;

let huidige = { ...STANDAARD };

/** De huidige instellingen (na `laadInstellingen`). */
export function instellingen() {
  return huidige;
}

/** De ingestelde richtwaarde als { sys, dia }. */
export function richtwaarde() {
  return { sys: huidige.richtSys, dia: huidige.richtDia };
}

/** Leest de instellingen uit de database en past de lettergrootte toe. */
export async function laadInstellingen() {
  huidige = { ...STANDAARD, ...(await haalMeta('instellingen', {})) };
  pasLettergrootteToe(huidige.lettergrootte);
  return huidige;
}

/** Wijzigt één instelling en bewaart direct. */
export async function wijzigInstelling(sleutel, waarde) {
  huidige = { ...huidige, [sleutel]: waarde };
  await bewaarMeta('instellingen', huidige);
  if (sleutel === 'lettergrootte') pasLettergrootteToe(waarde);
}

/** Vervangt alle instellingen in één keer (gebruikt bij back-up terugzetten). */
export async function vervangInstellingen(nieuw) {
  huidige = { ...STANDAARD, ...nieuw };
  await bewaarMeta('instellingen', huidige);
  pasLettergrootteToe(huidige.lettergrootte);
}

/**
 * Zet de basis-lettergrootte van de pagina. We gebruiken een percentage van
 * 16 px (de browserstandaard), zodat de tekstgrootte die in Android zelf is
 * ingesteld óók blijft meetellen.
 */
export function pasLettergrootteToe(code) {
  const keuze = LETTERGROOTTES.find((l) => l.code === code) ?? LETTERGROOTTES[0];
  document.documentElement.style.fontSize = `${(keuze.px / 16) * 100}%`;
}
