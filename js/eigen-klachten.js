// =============================================================================
// eigen-klachten.js — zelf klachtknoppen toevoegen en verwijderen.
// Wordt gebruikt door het invoerformulier (knop "+ Andere klacht") en door
// het scherm Instellingen.
// =============================================================================

import { instellingen, wijzigInstelling } from './settings.js';
import { maakEigenKlacht, klachtLabel, MAX_KLACHT_LENGTE } from './klachten.js';
import { esc } from './format.js';
import { vraagTekst, bevestig, toast } from './ui.js';

/**
 * Vraagt welke klacht er bij moet en bewaart die als vaste knop.
 * Geeft de code terug (ook als de klacht al bestond), of null bij annuleren.
 */
export async function voegEigenKlachtToe() {
  const bestaande = instellingen().eigenKlachten;
  const tekst = await vraagTekst({
    titel: 'Klacht <em>toevoegen</em>',
    label: 'Welke klacht wilt u toevoegen?',
    placeholder: 'Bijv. Misselijk',
    maxlength: MAX_KLACHT_LENGTE,
    controleer: (t) => maakEigenKlacht(t, bestaande).fout ?? null,
  });
  if (tekst === null) return null;

  const { code, bestondAl } = maakEigenKlacht(tekst, bestaande);
  if (!bestondAl) {
    await wijzigInstelling('eigenKlachten', [...bestaande, code]);
    toast(`"${klachtLabel(code)}" toegevoegd`);
  }
  return code;
}

/** Haalt een eigen klachtknop weg (na bevestiging). Eerdere metingen blijven ongewijzigd. */
export async function verwijderEigenKlacht(code) {
  const zeker = await bevestig({
    titel: `"${esc(klachtLabel(code))}" weghalen?`,
    tekst: 'De knop verdwijnt. Eerdere metingen met deze klacht blijven gewoon bewaard.',
    ja: 'Ja, weghalen',
    nee: 'Nee, laten staan',
    gevaar: true,
  });
  if (!zeker) return false;
  await wijzigInstelling('eigenKlachten', instellingen().eigenKlachten.filter((c) => c !== code));
  return true;
}
