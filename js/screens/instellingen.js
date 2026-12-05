// =============================================================================
// screens/instellingen.js — naam, lettergrootte, gewicht aan/uit, eigen
// klachten, back-up, overzicht (PDF/CSV) en informatie over de app.
// =============================================================================

import { instellingen, wijzigInstelling, LETTERGROOTTES, MAX_NAAM_LENGTE } from '../settings.js';
import { esc } from '../format.js';
import { STANDAARD_RICHTWAARDE, valideerRichtwaarde } from '../validation.js';
import { klachtLabel } from '../klachten.js';
import { voegEigenKlachtToe, verwijderEigenKlacht } from '../eigen-klachten.js';
import { sectieLabel, toast, icoon } from '../ui.js';
import { maakBackupActie, zetBackupTerugActie, exportPdfActie, exportCsvActie, laatsteBackupTekst } from '../backup-acties.js';

export async function render(el) {
  const inst = instellingen();
  const laatsteBackup = await laatsteBackupTekst();

  el.innerHTML = `
    ${sectieLabel('01', 'Instellingen')}
    <h1 class="kop">Uw <em>instellingen</em></h1>

    <section class="kaart">
      <h2 class="kaart__titel">Uw naam</h2>
      <label class="veld">Naam voor de begroeting
        <input name="naam" autocomplete="given-name" enterkeyhint="done" maxlength="${MAX_NAAM_LENGTE}"
          value="${esc(inst.naam)}" placeholder="Bijv. Anna">
      </label>
      <p class="hint">Op het startscherm staat dan bijvoorbeeld: "Goedemorgen Anna".</p>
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
      <h2 class="kaart__titel">Richtwaarde thuis</h2>
      <p>De stippellijnen in de grafiek. Standaard is dat ${STANDAARD_RICHTWAARDE.sys}/${STANDAARD_RICHTWAARDE.dia}.
        Heeft uw huisarts een andere waarde genoemd? Vul die hier in.</p>
      <div class="richtvelden">
        <label class="veld">Boven
          <input name="richtSys" inputmode="numeric" enterkeyhint="next" maxlength="3" value="${inst.richtSys}">
        </label>
        <label class="veld">Onder
          <input name="richtDia" inputmode="numeric" enterkeyhint="done" maxlength="3" value="${inst.richtDia}">
        </label>
      </div>
      <p class="veldfout" role="alert" data-richtfout hidden></p>
      <button type="button" class="knop knop--secundair knop--breed" data-actie="richt-standaard"
        ${inst.richtSys === STANDAARD_RICHTWAARDE.sys && inst.richtDia === STANDAARD_RICHTWAARDE.dia ? 'hidden' : ''}>Terug naar ${STANDAARD_RICHTWAARDE.sys}/${STANDAARD_RICHTWAARDE.dia}</button>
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

    <section class="kaart" id="backup">
      <h2 class="kaart__titel">Back-up</h2>
      <p>Uw gegevens staan alleen op deze telefoon. Raakt u de telefoon kwijt, dan bent u ze kwijt.
        Maak daarom elke maand een back-up en stuur die naar <strong>uw eigen</strong> e-mail.</p>
      <p class="backupstatus" data-backupstatus>${backupStatus(laatsteBackup)}</p>
      <div class="knoppenstapel">
        <button type="button" class="knop knop--primair knop--breed" data-actie="backup">Back-up maken</button>
        <button type="button" class="knop knop--secundair knop--breed" data-actie="terugzetten">Back-up terugzetten</button>
      </div>
      <input type="file" accept=".json,.txt,application/json,text/plain" data-bestand hidden>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Overzicht maken</h2>
      <div class="knoppenstapel">
        <button type="button" class="knop knop--secundair knop--breed" data-actie="pdf">Overzicht voor de huisarts (PDF)</button>
        <button type="button" class="knop knop--secundair knop--breed" data-actie="csv">Gegevens als tabel (CSV)</button>
      </div>
      <p class="hint">De PDF bevat een samenvatting, de grafiek en al uw metingen. De CSV opent in Excel.</p>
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

  // Richtwaarde: bewaren zodra een veld wordt verlaten, maar alleen als beide kloppen.
  const richtSys = el.querySelector('[name="richtSys"]');
  const richtDia = el.querySelector('[name="richtDia"]');
  const richtFout = el.querySelector('[data-richtfout]');
  const standaardKnop = el.querySelector('[data-actie="richt-standaard"]');
  const bewaarRichtwaarde = async (sys, dia) => {
    await wijzigInstelling('richtSys', sys);
    await wijzigInstelling('richtDia', dia);
    standaardKnop.hidden = sys === STANDAARD_RICHTWAARDE.sys && dia === STANDAARD_RICHTWAARDE.dia;
    toast(`Richtwaarde is nu ${sys}/${dia}`);
  };
  const controleerRichtwaarde = async () => {
    const r = valideerRichtwaarde(richtSys.value, richtDia.value);
    richtFout.hidden = !r.fout;
    richtFout.textContent = r.fout ?? '';
    if (r.fout) return;
    const inst2 = instellingen();
    if (r.sys !== inst2.richtSys || r.dia !== inst2.richtDia) await bewaarRichtwaarde(r.sys, r.dia);
  };
  richtSys.addEventListener('change', controleerRichtwaarde);
  richtDia.addEventListener('change', controleerRichtwaarde);
  richtSys.addEventListener('keydown', (e) => e.key === 'Enter' && richtDia.focus());
  richtDia.addEventListener('keydown', (e) => e.key === 'Enter' && richtDia.blur());
  standaardKnop.addEventListener('click', async () => {
    richtSys.value = STANDAARD_RICHTWAARDE.sys;
    richtDia.value = STANDAARD_RICHTWAARDE.dia;
    richtFout.hidden = true;
    await bewaarRichtwaarde(STANDAARD_RICHTWAARDE.sys, STANDAARD_RICHTWAARDE.dia);
  });

  // Back-up en overzicht. De knop staat uit zolang de actie bezig is (geen dubbele tik).
  const bezig = (actie) => async (e) => {
    const knop = e.currentTarget;
    knop.disabled = true;
    try {
      await actie();
    } finally {
      knop.disabled = false;
    }
  };
  const bestandKiezer = el.querySelector('[data-bestand]');
  el.querySelector('[data-actie="backup"]').addEventListener('click', bezig(async () => {
    if (await maakBackupActie()) {
      el.querySelector('[data-backupstatus]').innerHTML = backupStatus(await laatsteBackupTekst());
    }
  }));
  el.querySelector('[data-actie="terugzetten"]').addEventListener('click', () => bestandKiezer.click());
  bestandKiezer.addEventListener('change', async () => {
    const bestand = bestandKiezer.files[0];
    bestandKiezer.value = ''; // zodat hetzelfde bestand nog eens gekozen kan worden
    if (bestand && (await zetBackupTerugActie(bestand))) render(el); // scherm bijwerken (naam, klachten)
  });
  el.querySelector('[data-actie="pdf"]').addEventListener('click', bezig(exportPdfActie));
  el.querySelector('[data-actie="csv"]').addEventListener('click', bezig(exportCsvActie));

  const schakelaar = el.querySelector('[data-gewicht]');
  schakelaar.addEventListener('click', async () => {
    const aan = schakelaar.getAttribute('aria-checked') !== 'true';
    await wijzigInstelling('gewichtAan', aan);
    schakelaar.setAttribute('aria-checked', String(aan));
    toast(aan ? 'Gewicht bijhouden staat aan' : 'Gewicht bijhouden staat uit');
  });
}

function backupStatus(datum) {
  return datum ? `Laatste back-up: <strong>${datum}</strong>` : 'U heeft nog <strong>geen</strong> back-up gemaakt.';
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
