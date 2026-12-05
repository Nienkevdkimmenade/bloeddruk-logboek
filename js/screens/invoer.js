// =============================================================================
// screens/invoer.js — het startscherm.
// Laat de laatste meting zien en de grote knoppen om iets in te voeren.
// =============================================================================

import { alleEntries } from '../db.js';
import { instellingen } from '../settings.js';
import { gemiddeldeReadings } from '../stats.js';
import { groet, wanneerTekst, esc } from '../format.js';
import { pilKnop, sectieLabel, icoon } from '../ui.js';

export async function render(el) {
  const entries = await alleEntries();
  const laatste = entries.find((e) => e.type === 'meting');
  const { gewichtAan, naam } = instellingen();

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

    ${laatsteMetingKaart(laatste)}

    <p class="disclaimer">Dit is een logboek, geen medisch hulpmiddel.</p>
  `;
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
