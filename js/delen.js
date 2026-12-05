// =============================================================================
// delen.js — een bestand (back-up, PDF, CSV) via het deelmenu van Android
// versturen, of anders downloaden.
//
// Het deelmenu ("Web Share API") opent dezelfde lijst als bij een foto delen:
// Gmail, WhatsApp, Drive, ... Werkt dat niet (bijv. op een pc zonder
// deelfunctie), dan wordt het bestand gewoon gedownload.
// =============================================================================

import { toonDialoog } from './ui.js';

/**
 * Probeert te delen; anders downloaden.
 * Geeft 'gedeeld', 'gedownload' of 'geannuleerd' terug.
 */
export async function deelOfDownload(bestand, { titel }) {
  if (!navigator.canShare?.({ files: [bestand] })) {
    download(bestand);
    return 'gedownload';
  }
  try {
    await navigator.share({ files: [bestand], title: titel });
    return 'gedeeld';
  } catch (fout) {
    if (fout.name === 'AbortError') return 'geannuleerd'; // deelmenu weggetikt
    if (fout.name === 'NotAllowedError') {
      // Delen mag alleen direct na een tik. Duurde het maken te lang (bijv. een
      // grote PDF), dan vragen we om nog één tik.
      return vraagOmTeDelen(bestand, titel);
    }
    download(bestand);
    return 'gedownload';
  }
}

async function vraagOmTeDelen(bestand, titel) {
  const keuze = await toonDialoog({
    titel: 'Het bestand is klaar',
    tekst: 'Tik op <strong>Versturen</strong> om het te mailen of op te slaan.',
    knoppen: [
      { label: 'Versturen', waarde: 'delen', stijl: 'primair' },
      { label: 'Opslaan op dit toestel', waarde: 'download', stijl: 'secundair' },
      { label: 'Annuleren', waarde: null, stijl: 'secundair' },
    ],
  });
  if (keuze === 'download') {
    download(bestand);
    return 'gedownload';
  }
  if (keuze !== 'delen') return 'geannuleerd';
  try {
    await navigator.share({ files: [bestand], title: titel });
    return 'gedeeld';
  } catch {
    return 'geannuleerd';
  }
}

/** Downloadt een bestand (komt op Android in de map "Downloads"). */
export function download(bestand) {
  const url = URL.createObjectURL(bestand);
  const a = document.createElement('a');
  a.href = url;
  a.download = bestand.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Maakt een bestand dat gedeeld kan worden. Chrome op Android deelt geen
 * .json-bestanden; dan proberen we hetzelfde bestand als .txt (de inhoud is
 * gewoon tekst, en terugzetten accepteert beide).
 */
export function deelbaarTekstBestand(tekst, naamJson) {
  const json = new File([tekst], naamJson, { type: 'application/json' });
  if (!navigator.canShare || navigator.canShare({ files: [json] })) return json;
  const txt = new File([tekst], naamJson.replace(/\.json$/, '.txt'), { type: 'text/plain' });
  return navigator.canShare({ files: [txt] }) ? txt : json;
}
