// =============================================================================
// app.js — startpunt van de app: navigatie tussen de schermen.
//
// Navigatie werkt met het deel ná de # in het adres, bijv.:
//   #invoeren          startscherm
//   #meting            nieuwe meting          #meting/<id>   meting bewerken
//   #klacht            alleen klacht          #klacht/<id>   klacht bewerken
//   #gewicht           gewicht noteren        #gewicht/<id>  weging bewerken
//   #overzicht  #trends  #instellingen
// Voordeel: de terugknop van Android werkt vanzelf zoals je verwacht.
//
// Elk scherm is een bestand in js/screens/ met een functie
//   render(container, { soort, id })  → vult `container` met het scherm
// en optioneel een functie die terugkomt uit render, die wordt aangeroepen zodra
// het scherm zichtbaar is (nodig voor bijv. grafieken).
// =============================================================================

import { laadInstellingen } from './settings.js';
import * as start from './screens/invoer.js';
import * as formulier from './screens/formulier.js';
import * as overzicht from './screens/overzicht.js';
import * as trends from './screens/trends.js';
import * as instellingenScherm from './screens/instellingen.js';

const SCHERMEN = {
  invoeren: start,
  meting: formulier,
  klacht: formulier,
  gewicht: formulier,
  overzicht,
  trends,
  instellingen: instellingenScherm,
};

// Bij welke tab hoort een scherm (voor de markering in de tabbalk)?
const TAB_VAN = { meting: 'invoeren', klacht: 'invoeren', gewicht: 'invoeren' };

let renderTeller = 0;

async function toonHuidigScherm() {
  const [naam, id] = decodeURIComponent(location.hash.slice(1)).split('/');
  const soort = SCHERMEN[naam] ? naam : 'invoeren';
  const mijnBeurt = ++renderTeller;

  // Bouw het nieuwe scherm eerst "buiten beeld" op...
  const nieuw = document.createElement('div');
  nieuw.className = 'scherm-inhoud';
  let naTonen;
  try {
    naTonen = await SCHERMEN[soort].render(nieuw, { soort, id });
  } catch (fout) {
    console.error(fout);
    nieuw.innerHTML = `<div class="kaart melding melding--fout"><h1 class="kop">Er ging iets <em>mis</em></h1>
      <p>Probeer de app te sluiten en opnieuw te openen.</p></div>`;
  }
  // ...en wissel alleen als er intussen niet al op een andere tab is getikt.
  if (mijnBeurt !== renderTeller) return;

  const main = document.getElementById('scherm');
  main.replaceChildren(nieuw);
  window.scrollTo(0, 0);

  const tab = TAB_VAN[soort] ?? soort;
  document.querySelectorAll('.tabbalk a').forEach((a) => {
    const actief = a.dataset.tab === tab;
    a.classList.toggle('actief', actief);
    if (actief) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  if (typeof naTonen === 'function') naTonen();
}

/**
 * Vraag de browser om de data nooit zomaar op te ruimen (bij weinig opslag).
 * Op Android wordt dit voor een geïnstalleerde app meestal automatisch toegestaan.
 */
async function vraagBlijvendeOpslag() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Niet erg: dan blijft de data gewoon bewaard zoals bij elke website.
  }
}

async function opstarten() {
  await laadInstellingen();
  window.addEventListener('hashchange', toonHuidigScherm);
  await toonHuidigScherm();
  vraagBlijvendeOpslag();

  // De service worker maakt de app installeerbaar en offline bruikbaar.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((f) => console.warn('Service worker niet geregistreerd', f));
  }
}

opstarten();
