// =============================================================================
// screens/formulier.js — invoeren én bewerken van:
//   - een meting  (1-3 keer boven/onder/hartslag + klachten + notitie)
//   - een klacht  (alleen klachten, zonder meting)
//   - een weging  (gewicht in kg + notitie)
//
// Volgorde bij "Opslaan":
//   1. controleren (validation.js) → fouten? toon ze bovenaan en stop
//   2. waarschuwingen? vraag "Klopt dit?"
//   3. opslaan (db.js)
//   4. zo nodig de vaste verwijzing naar huisarts/112 tonen
// =============================================================================

import { haalEntry, alleEntries, bewaarEntry, verwijderEntry } from '../db.js';
import { alleKlachtKeuzes, GEEN_KLACHTEN, EIGEN_PREFIX, wisselKlacht } from '../klachten.js';
import { instellingen } from '../settings.js';
import { voegEigenKlachtToe } from '../eigen-klachten.js';
import { gemiddeldeReadings } from '../stats.js';
import {
  valideerMeting,
  valideerGewicht,
  valideerKlacht,
  valideerTijdstip,
  heeftVerwijzing,
  VERWIJZING_TEKST,
} from '../validation.js';
import { wanneerTekst, naarDatumInput, naarTijdInput, uitInputs, formatKg, esc } from '../format.js';
import { sectieLabel, toonDialoog, bevestig, toast, icoon } from '../ui.js';

const TITELS = {
  meting: { nieuw: 'Nieuwe <em>meting</em>', bewerk: 'Meting <em>bewerken</em>', naam: 'meting' },
  klacht: { nieuw: 'Klacht <em>noteren</em>', bewerk: 'Klacht <em>bewerken</em>', naam: 'klacht' },
  gewicht: { nieuw: 'Gewicht <em>noteren</em>', bewerk: 'Weging <em>bewerken</em>', naam: 'weging' },
};

export async function render(el, { soort, id }) {
  const bestaand = id ? await haalEntry(id) : null;
  if (id && !bestaand) {
    el.innerHTML = `<div class="kaart"><h1 class="kop">Niet <em>gevonden</em></h1>
      <p>Deze invoer bestaat niet meer.</p><p><a href="#overzicht">Naar het overzicht</a></p></div>`;
    return;
  }
  if (bestaand) soort = bestaand.type;

  const titel = TITELS[soort];
  const tijdstip = bestaand ? new Date(bestaand.datetime) : new Date();
  let gekozen = [...(bestaand?.complaints ?? [])];

  // Welke klachtknoppen tonen we? De vaste + de eigen klachten.
  const klachtKeuzes = () => {
    const eigen = instellingen().eigenKlachten;
    // Een eigen klacht die in deze meting staat maar inmiddels uit Instellingen
    // is weggehaald, tonen we tóch, anders kan ze hem niet meer uitvinken.
    const weggehaald = gekozen.filter((c) => c.startsWith(EIGEN_PREFIX) && !eigen.includes(c));
    const alle = alleKlachtKeuzes([...eigen, ...weggehaald]);
    // Bij een losse klacht is "Geen klachten" zinloos, dus die knop laten we weg.
    return soort === 'klacht' ? alle.filter((k) => k.code !== GEEN_KLACHTEN) : alle;
  };
  let nr = 1; // nummering van de secties (01, 02, ...)
  const volgende = () => String(nr++).padStart(2, '0');

  el.innerHTML = `
    <button type="button" class="terugknop" data-actie="terug">${icoon('terug')} Terug</button>
    <h1 class="kop">${bestaand ? titel.bewerk : titel.nieuw}</h1>

    <div class="melding melding--fout" data-fouten hidden role="alert" tabindex="-1"></div>

    <form class="formulier" novalidate>
      <section class="kaart">
        ${sectieLabel(volgende(), 'Wanneer')}
        <div class="wanneer">
          <p class="wanneer__tekst" data-wanneer-tekst>${esc(wanneerTekst(tijdstip))}</p>
          <button type="button" class="knop knop--secundair knop--klein" data-actie="wijzig-tijd">Wijzig</button>
        </div>
        <div class="wanneer__velden" data-wanneer-velden hidden>
          <label class="veld">Datum <input type="date" name="datum" value="${naarDatumInput(tijdstip)}"></label>
          <label class="veld">Tijd <input type="time" name="tijd" value="${naarTijdInput(tijdstip)}"></label>
        </div>
      </section>

      ${soort === 'meting' ? metingSectie(volgende(), bestaand) : ''}
      ${soort === 'gewicht' ? gewichtSectie(volgende(), bestaand) : ''}
      ${soort !== 'gewicht' ? klachtenSectie(volgende(), klachtKeuzes(), gekozen, bestaand, soort) : ''}

      ${soort !== 'klacht' ? `
      <section class="kaart">
        ${sectieLabel(volgende(), 'Notitie')}
        <label class="veld">Notitie <span class="veld__optioneel">(mag leeg)</span>
          <textarea name="note" rows="2" placeholder="Bijv. medicijn later ingenomen">${esc(bestaand?.note ?? '')}</textarea>
        </label>
      </section>` : ''}

      <button type="submit" class="knop knop--primair knop--breed" data-opslaan>Opslaan</button>
      ${bestaand ? `<button type="button" class="knop knop--gevaar-rand knop--breed" data-actie="verwijder">${icoon('prullenbak')} Verwijderen</button>` : ''}
    </form>
  `;

  // --- Gedrag ---------------------------------------------------------------
  const form = el.querySelector('form');
  const foutenVak = el.querySelector('[data-fouten]');

  el.querySelector('[data-actie="terug"]').addEventListener('click', gaTerug);

  // Datum/tijd: standaard verborgen ("nu"), tonen na "Wijzig".
  el.querySelector('[data-actie="wijzig-tijd"]').addEventListener('click', (e) => {
    el.querySelector('[data-wanneer-velden]').hidden = false;
    e.currentTarget.hidden = true;
    form.datum.focus();
  });
  const werkWanneerBij = () => {
    const d = uitInputs(form.datum.value, form.tijd.value);
    if (!Number.isNaN(d.getTime())) el.querySelector('[data-wanneer-tekst]').textContent = wanneerTekst(d);
  };
  form.datum.addEventListener('change', werkWanneerBij);
  form.tijd.addEventListener('change', werkWanneerBij);

  // Klachtknoppen aan/uit, en "+ Andere klacht" om zelf een knop toe te voegen.
  const chipsVak = el.querySelector('[data-chips]');
  chipsVak?.addEventListener('click', async (e) => {
    const knop = e.target.closest('button');
    if (!knop) return;

    if (knop.dataset.actie === 'klacht-toevoegen') {
      const code = await voegEigenKlachtToe();
      if (!code) return; // geannuleerd
      if (!gekozen.includes(code)) gekozen = wisselKlacht(gekozen, code); // meteen aangevinkt
      chipsVak.innerHTML = chipsHtml(klachtKeuzes(), gekozen);
      chipsVak.querySelector(`[data-klacht="${CSS.escape(code)}"]`)?.focus();
      return;
    }

    gekozen = wisselKlacht(gekozen, knop.dataset.klacht);
    chipsVak.querySelectorAll('[data-klacht]').forEach((k) => k.setAttribute('aria-pressed', String(gekozen.includes(k.dataset.klacht))));
  });

  // De "Volgende"-toets op het cijfertoetsenbord springt naar het volgende vakje.
  const getalVelden = [...el.querySelectorAll('input[inputmode]')];
  getalVelden.forEach((veld, i) => {
    veld.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (getalVelden[i + 1]) getalVelden[i + 1].focus();
      else veld.blur(); // laatste vakje: toetsenbord dicht
    });
    veld.addEventListener('input', () => {
      veld.removeAttribute('aria-invalid');
      if (soort === 'meting') toonLiveGemiddelde();
    });
  });

  function leesRijen() {
    return [1, 2, 3].map((r) => ({
      sys: form[`sys${r}`].value,
      dia: form[`dia${r}`].value,
      pulse: form[`pulse${r}`].value,
    }));
  }

  // Toon het gemiddelde zodra er 2 of 3 complete metingen staan.
  function toonLiveGemiddelde() {
    const { fouten, readings } = valideerMeting(leesRijen());
    const vak = el.querySelector('[data-gemiddelde]');
    if (fouten.length === 0 && readings.length > 1) {
      const g = gemiddeldeReadings(readings);
      vak.innerHTML = `Gemiddelde: <strong>${g.sys}/${g.dia}</strong> · hartslag <strong>${g.pulse}</strong>`;
    } else {
      vak.textContent = '';
    }
  }
  if (soort === 'meting' && bestaand) toonLiveGemiddelde();

  function toonFouten(teksten) {
    foutenVak.innerHTML = `<p class="melding__titel">Nog niet opgeslagen</p>
      <ul>${teksten.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    foutenVak.hidden = false;
    foutenVak.scrollIntoView({ behavior: 'smooth', block: 'center' });
    foutenVak.focus({ preventScroll: true });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const knop = el.querySelector('[data-opslaan]');
    knop.disabled = true; // voorkomt dubbel opslaan bij twee keer tikken
    try {
      await opslaan();
    } finally {
      knop.disabled = false;
    }
  });

  async function opslaan() {
    foutenVak.hidden = true;
    el.querySelectorAll('[aria-invalid]').forEach((v) => v.removeAttribute('aria-invalid'));

    // Tijdstip: "nu" als het niet gewijzigd is, anders de ingevulde velden.
    const velden = el.querySelector('[data-wanneer-velden]');
    const datum = velden.hidden && !bestaand ? new Date() : uitInputs(form.datum.value, form.tijd.value);

    const fouten = valideerTijdstip(datum);
    let waarschuwingen = [];
    const entry = {
      ...(bestaand ?? {}),
      type: soort,
      datetime: datum.toISOString(),
      readings: [],
      complaints: [],
      complaintText: '',
      note: form.note ? form.note.value.trim() : '',
    };
    delete entry.weightKg;

    if (soort === 'meting') {
      const r = valideerMeting(leesRijen());
      fouten.push(...r.fouten.map((f) => f.tekst));
      r.fouten.forEach((f) => form[`${f.veld}${f.rij}`].setAttribute('aria-invalid', 'true'));
      waarschuwingen = r.waarschuwingen;
      entry.readings = r.readings;
    }
    if (soort === 'meting' || soort === 'klacht') {
      entry.complaints = gekozen;
      entry.complaintText = form.complaintText.value.trim();
    }
    if (soort === 'klacht') {
      fouten.push(...valideerKlacht(entry.complaints, entry.complaintText));
    }
    if (soort === 'gewicht') {
      const r = valideerGewicht(form.gewicht.value, await vorigeWeging(datum, bestaand?.id));
      fouten.push(...r.fouten);
      if (r.fouten.length) form.gewicht.setAttribute('aria-invalid', 'true');
      waarschuwingen = r.waarschuwingen;
      entry.weightKg = r.kg;
    }

    if (fouten.length) {
      toonFouten(fouten);
      return;
    }

    if (waarschuwingen.length) {
      const doorgaan = await toonDialoog({
        titel: 'Klopt dit?',
        tekst: 'Controleer even of u geen typfout heeft gemaakt.',
        lijst: waarschuwingen,
        knoppen: [
          { label: 'Ja, opslaan', waarde: true, stijl: 'primair' },
          { label: 'Aanpassen', waarde: false, stijl: 'secundair' },
        ],
      });
      if (!doorgaan) return;
    }

    await bewaarEntry(entry);

    if (heeftVerwijzing(entry)) {
      await toonDialoog({
        titel: 'Opgeslagen',
        tekst: VERWIJZING_TEKST,
        soort: 'verwijzing',
        knoppen: [{ label: 'Begrepen', waarde: true, stijl: 'primair' }],
      });
    } else {
      toast('Opgeslagen ✓');
    }
    // replace: zodat de terugknop niet terug naar dit formulier gaat.
    location.replace(bestaand ? '#overzicht' : '#invoeren');
  }

  if (bestaand) {
    el.querySelector('[data-actie="verwijder"]').addEventListener('click', async () => {
      const zeker = await bevestig({
        titel: `Deze ${titel.naam} verwijderen?`,
        tekst: 'Dit kan niet ongedaan worden gemaakt.',
        ja: 'Ja, verwijderen',
        nee: 'Nee, bewaren',
        gevaar: true,
      });
      if (!zeker) return;
      await verwijderEntry(bestaand.id);
      toast('Verwijderd');
      location.replace('#overzicht');
    });
  }
}

// --- Stukjes HTML -------------------------------------------------------------

function metingSectie(nummer, bestaand) {
  const r = (i, veld) => bestaand?.readings?.[i]?.[veld] ?? '';
  const rij = (i) => {
    const n = i + 1;
    const laatste = n === 3;
    const veld = (naam, label, hint) =>
      `<input name="${naam}${n}" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off"
        enterkeyhint="${laatste && naam === 'pulse' ? 'done' : 'next'}" aria-label="${label} meting ${n}"
        value="${r(i, naam)}" ${hint ? `placeholder="${hint}"` : ''}>`;
    return `<span class="meetrooster__nr">${n}e</span>
      ${veld('sys', 'Bovendruk')}${veld('dia', 'Onderdruk')}${veld('pulse', 'Hartslag')}`;
  };
  return `<section class="kaart">
      ${sectieLabel(nummer, 'Metingen')}
      <div class="meetrooster" role="group" aria-label="Metingen">
        <span></span><span class="meetrooster__kop">Boven</span><span class="meetrooster__kop">Onder</span><span class="meetrooster__kop">Hartslag</span>
        ${rij(0)}${rij(1)}${rij(2)}
      </div>
      <p class="hint">De 2e en 3e meting mogen leeg blijven.</p>
      <p class="gemiddelde" data-gemiddelde aria-live="polite"></p>
    </section>`;
}

function gewichtSectie(nummer, bestaand) {
  const waarde = bestaand?.weightKg != null ? formatKg(bestaand.weightKg) : '';
  return `<section class="kaart">
      ${sectieLabel(nummer, 'Gewicht')}
      <label class="veld veld--groot">Gewicht
        <span class="veld__met-eenheid">
          <input name="gewicht" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${waarde}" placeholder="72,5">
          <span class="veld__eenheid">kg</span>
        </span>
      </label>
    </section>`;
}

function klachtenSectie(nummer, keuzes, gekozen, bestaand, soort) {
  return `<section class="kaart">
      ${sectieLabel(nummer, soort === 'klacht' ? 'Welke klacht?' : 'Klachten')}
      <div class="chips" data-chips>${chipsHtml(keuzes, gekozen)}</div>
      <label class="veld">Toelichting <span class="veld__optioneel">(mag leeg)</span>
        <textarea name="complaintText" rows="2">${esc(bestaand?.complaintText ?? '')}</textarea>
      </label>
    </section>`;
}

/** De klachtknoppen, met als laatste de knop "+ Andere klacht". */
function chipsHtml(keuzes, gekozen) {
  return (
    keuzes
      .map((k) => `<button type="button" class="chip" data-klacht="${esc(k.code)}" aria-pressed="${gekozen.includes(k.code)}">${esc(k.label)}</button>`)
      .join('') +
    `<button type="button" class="chip chip--toevoegen" data-actie="klacht-toevoegen">${icoon('plus')} Andere klacht</button>`
  );
}

// --- Hulpjes ------------------------------------------------------------------

/** Het gewicht van de weging vlak vóór `datum` (de huidige weging zelf niet meegerekend). */
async function vorigeWeging(datum, eigenId) {
  const entries = await alleEntries(); // nieuwste eerst
  const vorige = entries.find((e) => e.type === 'gewicht' && e.id !== eigenId && new Date(e.datetime) < datum);
  return vorige ? vorige.weightKg : null;
}

function gaTerug() {
  if (history.length > 1) history.back();
  else location.replace('#invoeren');
}
