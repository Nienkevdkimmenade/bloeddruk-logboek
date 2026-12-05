// =============================================================================
// screens/instellingen.js — lettergrootte, gewicht aan/uit, export & back-up
// (stap 3) en informatie over de app.
// =============================================================================

import { instellingen, wijzigInstelling, LETTERGROOTTES, MAX_NAAM_LENGTE } from '../settings.js';
import { esc } from '../format.js';
import { klachtLabel } from '../klachten.js';
import { voegEigenKlachtToe, verwijderEigenKlacht } from '../eigen-klachten.js';
import { sectieLabel, toast, icoon } from '../ui.js';

export async function render(el) {
  const inst = instellingen();

  el.innerHTML = `
    ${sectieLabel('01', 'Instellingen')}
    <h1 class="kop">Uw <em>instellingen</em></h1>

    <section class="kaart">
      <h2 class="kaart__titel">Uw naam</h2>
      <label class="veld">Naam voor de begroeting
        <input name="naam" autocomplete="given-name" enterkeyhint="done" maxlength="${MAX_NAAM_LENGTE}"
          value="${esc(inst.naam)}" placeholder="Bijv. Rianne">
      </label>
      <p class="hint">Op het startscherm staat dan bijvoorbeeld: "Goedemorgen Rianne".</p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Lettergrootte</h2>
      <div class="keuzes" role="radiogroup" aria-label="Lettergrootte">
        ${LETTERGROOTTES.map((l) => `<button type="button" class="keuze" role="radio" data-grootte="${l.code}"
            aria-checked="${inst.lettergrootte === l.code}">${l.label}</button>`).join('')}
      </div>
      <p class="voorbeeldtekst">Zo ziet de tekst eruit. <strong>135/85</strong></p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Gewicht</h2>
      <button type="button" class="schakelaar" role="switch" aria-checked="${inst.gewichtAan}" data-gewicht>
        <span class="schakelaar__tekst">Gewicht bijhouden</span>
        <span class="schakelaar__baan" aria-hidden="true"><span class="schakelaar__bol"></span></span>
      </button>
      <p class="hint">Als dit aan staat, kunt u op het startscherm ook uw gewicht noteren.</p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Eigen klachten</h2>
      <div data-eigen-lijst>${eigenLijstHtml(inst.eigenKlachten)}</div>
      <button type="button" class="knop knop--secundair knop--breed" data-actie="klacht-toevoegen">${icoon('plus')} Klacht toevoegen</button>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Export en back-up</h2>
      <p>Hier kunt u straks een overzicht voor de huisarts maken en een back-up van uw gegevens bewaren.</p>
    </section>

    <section class="kaart kaart--zacht">
      <h2 class="kaart__titel">Over deze app</h2>
      <p><strong>Dit is een logboek, geen medisch hulpmiddel.</strong> De app geeft geen advies over uw gezondheid.</p>
      <p>Al uw gegevens staan alleen op dit toestel. Er wordt niets via internet verstuurd.</p>
    </section>
  `;

  // Naam: bewaren zodra het veld wordt verlaten of op "Klaar" wordt getikt.
  const naamVeld = el.querySelector('[name="naam"]');
  naamVeld.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') naamVeld.blur();
  });
  naamVeld.addEventListener('change', async () => {
    const naam = naamVeld.value.trim().slice(0, MAX_NAAM_LENGTE);
    naamVeld.value = naam;
    await wijzigInstelling('naam', naam);
    toast(naam ? 'Naam bewaard' : 'Naam verwijderd');
  });

  // Lettergrootte: direct toepassen, zodat ze meteen ziet wat het doet.
  el.querySelectorAll('[data-grootte]').forEach((knop) => {
    knop.addEventListener('click', async () => {
      await wijzigInstelling('lettergrootte', knop.dataset.grootte);
      el.querySelectorAll('[data-grootte]').forEach((k) => k.setAttribute('aria-checked', String(k === knop)));
    });
  });

  // Eigen klachten toevoegen / weghalen; daarna de lijst opnieuw tekenen.
  const eigenLijst = el.querySelector('[data-eigen-lijst]');
  const tekenEigenLijst = () => {
    eigenLijst.innerHTML = eigenLijstHtml(instellingen().eigenKlachten);
  };
  el.querySelector('[data-actie="klacht-toevoegen"]').addEventListener('click', async () => {
    if (await voegEigenKlachtToe()) tekenEigenLijst();
  });
  eigenLijst.addEventListener('click', async (e) => {
    const knop = e.target.closest('[data-weghalen]');
    if (knop && (await verwijderEigenKlacht(knop.dataset.weghalen))) {
      tekenEigenLijst();
      toast('Weggehaald');
    }
  });

  const schakelaar = el.querySelector('[data-gewicht]');
  schakelaar.addEventListener('click', async () => {
    const aan = schakelaar.getAttribute('aria-checked') !== 'true';
    await wijzigInstelling('gewichtAan', aan);
    schakelaar.setAttribute('aria-checked', String(aan));
    toast(aan ? 'Gewicht bijhouden staat aan' : 'Gewicht bijhouden staat uit');
  });
}

/** De lijst met eigen klachten, elk met een knop "Weghalen". */
function eigenLijstHtml(codes) {
  if (codes.length === 0) {
    return `<p>U heeft nog geen eigen klachten. Voeg er hieronder een toe, of tik bij het invoeren op
      <strong>+ Andere klacht</strong>.</p>`;
  }
  return `<ul class="eigenlijst">
      ${codes.map((code) => `<li>
          <span class="eigenlijst__naam">${esc(klachtLabel(code))}</span>
          <button type="button" class="knop knop--gevaar-rand knop--klein" data-weghalen="${esc(code)}">Weghalen</button>
        </li>`).join('')}
    </ul>`;
}
