// =============================================================================
// screens/invoer.js — het startscherm.
// Laat de laatste meting zien en de grote knoppen om iets in te voeren, en zo
// nodig een herinnering om een back-up te maken.
// =============================================================================

import { alleEntries, haalMeta } from '../db.js';
import { instellingen } from '../settings.js';
import { gemiddeldeReadings } from '../stats.js';
import { groet, wanneerTekst, esc } from '../format.js';
import { pilKnop, sectieLabel, icoon } from '../ui.js';
import { herinneringNodig } from '../backup.js';
import { maakBackupActie, stelHerinneringUit, META_LAATSTE_BACKUP, META_UITGESTELD } from '../backup-acties.js';

export async function render(el) {
  const entries = await alleEntries();
  const laatste = entries.find((e) => e.type === 'meting');
  const { gewichtAan, naam } = instellingen();
  const laatsteBackup = await haalMeta(META_LAATSTE_BACKUP);
  const toonHerinnering = herinneringNodig({ laatsteBackup, uitgesteldTot: await haalMeta(META_UITGESTELD), entries });

  el.innerHTML = `
    <section class="welkom">
      ${sectieLabel('01', 'Vandaag')}
      <h1 class="kop kop--groot">${groet()}${naam ? ` ${esc(naam)}` : ''},<br><em>hoe gaat het?</em></h1>
    </section>

    <section class="knoppenrij" aria-label="Iets invoeren">
      ${pilKnop({ label: 'Meting invoeren', href: '#meting', stijl: 'primair', ikoon: 'plus' })}
      ${pilKnop({ label: 'Alleen klacht', href: '#klacht', stijl: 'creme' })}
      ${gewichtAan ? pilKnop({ label: 'Gewicht', href: '#gewicht', stijl: 'creme' }) : ''}
    </section>

    ${toonHerinnering ? herinneringKaart(laatsteBackup) : ''}

    ${laatsteMetingKaart(laatste)}

    <p class="disclaimer">Dit is een logboek, geen medisch hulpmiddel.</p>
  `;

  const herinnering = el.querySelector('[data-herinnering]');
  herinnering?.querySelector('[data-actie="backup"]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    if (await maakBackupActie()) herinnering.remove();
    else e.currentTarget.disabled = false;
  });
  herinnering?.querySelector('[data-actie="later"]').addEventListener('click', async () => {
    await stelHerinneringUit();
    herinnering.remove();
  });
}

/** Vriendelijke herinnering: maak een back-up (met de knop "Later" om weg te tikken). */
function herinneringKaart(laatsteBackup) {
  const tekst = laatsteBackup
    ? `Uw laatste back-up is van ${esc(new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long' }).format(new Date(laatsteBackup)))}.`
    : 'U heeft nog geen back-up gemaakt.';
  return `<section class="kaart kaart--herinnering" data-herinnering aria-label="Herinnering back-up">
      <h2 class="kaart__titel">Tijd voor een back-up</h2>
      <p>${tekst} Uw metingen staan alleen op deze telefoon. Stuur een back-up naar uw eigen e-mail, dan raakt u niets kwijt.</p>
      <div class="knoppenstapel">
        <button type="button" class="knop knop--primair knop--breed" data-actie="backup">Back-up maken</button>
        <button type="button" class="knop knop--secundair knop--breed" data-actie="later">Later</button>
      </div>
    </section>`;
}

function laatsteMetingKaart(meting) {
  if (!meting) {
    return `<section class="kaart kaart--zacht">
        <h2 class="kaart__titel">Nog geen metingen</h2>
        <p>Tik op <strong>Meting invoeren</strong> om uw eerste meting te noteren.</p>
      </section>`;
  }
  const gem = gemiddeldeReadings(meting.readings);
  const aantal = meting.readings.length;
  return `<section class="kaart">
      ${sectieLabel('02', 'Laatste meting')}
      <p class="grootgetal">
        <span class="grootgetal__waarde">${gem.sys}/${gem.dia}</span>
        <span class="grootgetal__eenheid">mmHg</span>
      </p>
      <p class="hartslag">${icoon('hart', 'icoon icoon--hart')} Hartslag <strong>${gem.pulse}</strong></p>
      <p class="kaart__voet">${esc(wanneerTekst(new Date(meting.datetime)))}${aantal > 1 ? ` · gemiddelde van ${aantal} metingen` : ''}</p>
    </section>`;
}
