// =============================================================================
// backup-acties.js — wat er gebeurt als je moeder op een knop tikt bij
// "Export en back-up" (en bij de herinnering op het startscherm).
//
// Het rekenwerk staat in backup.js / csv.js / pdf.js; hier zitten de
// vensters, het delen en het bewaren in de database.
// =============================================================================

import { alleEntries, bewaarEntriesOngewijzigd, haalMeta, bewaarMeta } from './db.js';
import { instellingen, vervangInstellingen, richtwaarde, STANDAARD } from './settings.js';
import { maakBackup, leesBackup, samenvoegPlan, voegInstellingenSamen, telSoorten, bestandsnaam, BackupFout, uitstelTot } from './backup.js';
import { maakCsv } from './csv.js';
import { PERIODES, filterPeriode } from './stats.js';
import { deelOfDownload, deelbaarTekstBestand } from './delen.js';
import { toonDialoog, toast } from './ui.js';
import { esc } from './format.js';

// Sleutels in de meta-store (zie db.js).
export const META_LAATSTE_BACKUP = 'laatsteBackup';
export const META_UITGESTELD = 'backupUitgesteldTot';

const datumLang = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

/** Datum van de laatste back-up als tekst, of null. */
export async function laatsteBackupTekst() {
  const iso = await haalMeta(META_LAATSTE_BACKUP);
  return iso ? datumLang.format(new Date(iso)) : null;
}

// --- Back-up maken ---------------------------------------------------------------

/** Maakt een back-up en opent het deelmenu. Geeft true als het gelukt is. */
export async function maakBackupActie() {
  const entries = await alleEntries();
  if (entries.length === 0) {
    toast('Er is nog niets om te bewaren');
    return false;
  }
  const tekst = JSON.stringify(maakBackup(entries, instellingen()), null, 1);
  const bestand = deelbaarTekstBestand(tekst, bestandsnaam('bloeddruk-backup', 'json'));
  const resultaat = await deelOfDownload(bestand, { titel: 'Back-up bloeddruk-logboek' });
  if (resultaat === 'geannuleerd') return false;

  await bewaarMeta(META_LAATSTE_BACKUP, new Date().toISOString());
  await bewaarMeta(META_UITGESTELD, null);
  toast(resultaat === 'gedownload' ? 'Back-up opgeslagen in Downloads' : 'Back-up gemaakt');
  return true;
}

/** "Later" bij de herinnering: een week niet meer vragen. */
export function stelHerinneringUit() {
  return bewaarMeta(META_UITGESTELD, uitstelTot());
}

// --- Back-up terugzetten -----------------------------------------------------------

/**
 * Leest een gekozen bestand, laat zien wat erin zit en voegt het na
 * bevestiging toe. Geeft true als er iets is teruggezet.
 */
export async function zetBackupTerugActie(bestand) {
  let backup;
  try {
    backup = leesBackup(await bestand.text());
  } catch (fout) {
    await toonDialoog({
      titel: 'Dit bestand kan niet worden teruggezet',
      tekst: esc(fout instanceof BackupFout ? fout.message : 'Het bestand kon niet worden gelezen.'),
      knoppen: [{ label: 'Sluiten', waarde: null, stijl: 'primair' }],
    });
    return false;
  }

  const plan = samenvoegPlan(await alleEntries(), backup.entries);
  const n = telSoorten(backup.entries);
  const inhoud = [
    `${n.meting} meting${n.meting === 1 ? '' : 'en'}`,
    `${n.klacht} losse klacht${n.klacht === 1 ? '' : 'en'}`,
    ...(n.gewicht ? [`${n.gewicht} weging${n.gewicht === 1 ? '' : 'en'}`] : []),
  ];
  const wanneer = backup.gemaakt ? `gemaakt op ${datumLang.format(new Date(backup.gemaakt))} en ` : '';
  const teDoen = plan.nieuw + plan.bijgewerkt;

  if (teDoen === 0) {
    await toonDialoog({
      titel: 'Alles staat er al',
      tekst: `Deze back-up is ${wanneer}bevat ${inhoud.join(', ')}. Dat staat allemaal al op dit toestel.`,
      knoppen: [{ label: 'Sluiten', waarde: null, stijl: 'primair' }],
    });
    await zetInstellingenTerug(backup.instellingen);
    return false;
  }

  const ja = await toonDialoog({
    titel: 'Back-up terugzetten?',
    tekst: `Deze back-up is ${wanneer}bevat ${inhoud.join(', ')}.
      <br><br><strong>${teDoen}</strong> daarvan ${teDoen === 1 ? 'wordt' : 'worden'} toegevoegd of bijgewerkt.
      Wat nu al op dit toestel staat, blijft bewaard.
      ${backup.overgeslagen ? `<br><br>${backup.overgeslagen} regel(s) in het bestand waren onleesbaar en worden overgeslagen.` : ''}`,
    knoppen: [
      { label: 'Ja, terugzetten', waarde: true, stijl: 'primair' },
      { label: 'Annuleren', waarde: false, stijl: 'secundair' },
    ],
  });
  if (ja !== true) return false;

  await bewaarEntriesOngewijzigd(plan.teBewaren);
  await zetInstellingenTerug(backup.instellingen);
  toast(`Teruggezet: ${teDoen} ${teDoen === 1 ? 'regel' : 'regels'}`);
  return true;
}

async function zetInstellingenTerug(uitBackup) {
  await vervangInstellingen(voegInstellingenSamen(instellingen(), uitBackup, STANDAARD));
}

// --- Export (PDF en CSV) -----------------------------------------------------------

/** Vraagt welke periode. Geeft een item uit PERIODES of null. */
async function kiesPeriode(titel) {
  const code = await toonDialoog({
    titel,
    tekst: 'Over welke periode?',
    knoppen: [
      ...PERIODES.map((p) => ({ label: p.label, waarde: p.code, stijl: 'secundair' })),
      { label: 'Annuleren', waarde: null, stijl: 'secundair' },
    ],
  });
  return PERIODES.find((p) => p.code === code) ?? null;
}

/** Haalt de entries in een periode op, of meldt dat er niets is. */
async function entriesIn(periode) {
  const inPeriode = filterPeriode(await alleEntries(), periode.dagen);
  if (inPeriode.length === 0) {
    toast(periode.dagen ? `Niets ingevoerd in de afgelopen ${periode.dagen} dagen` : 'Er is nog niets ingevoerd');
    return null;
  }
  return inPeriode;
}

export async function exportPdfActie() {
  const periode = await kiesPeriode('Overzicht voor de huisarts');
  if (!periode) return;
  const inPeriode = await entriesIn(periode);
  if (!inPeriode) return;

  toast('PDF wordt gemaakt…');
  let blob;
  try {
    const { maakPdf } = await import('./pdf.js'); // pas laden als het nodig is
    const { naam, gewichtAan } = instellingen();
    blob = await maakPdf({ inPeriode, periode, naam, metGewicht: gewichtAan, richtwaarde: richtwaarde() });
  } catch (fout) {
    console.error(fout);
    toast('De PDF kon niet worden gemaakt');
    return;
  }
  const bestand = new File([blob], bestandsnaam('bloeddruk-export', 'pdf'), { type: 'application/pdf' });
  const resultaat = await deelOfDownload(bestand, { titel: 'Bloeddruk-overzicht' });
  if (resultaat === 'gedownload') toast('PDF opgeslagen in Downloads');
}

export async function exportCsvActie() {
  const periode = await kiesPeriode('Gegevens als tabel (CSV)');
  if (!periode) return;
  const inPeriode = await entriesIn(periode);
  if (!inPeriode) return;
  const csv = maakCsv(inPeriode, { metGewicht: instellingen().gewichtAan });
  const bestand = new File([csv], bestandsnaam('bloeddruk-export', 'csv'), { type: 'text/csv' });
  const resultaat = await deelOfDownload(bestand, { titel: 'Bloeddruk-gegevens' });
  if (resultaat === 'gedownload') toast('CSV opgeslagen in Downloads');
}
