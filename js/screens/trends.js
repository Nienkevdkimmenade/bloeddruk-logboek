// =============================================================================
// screens/trends.js — grafieken en statistieken over een gekozen periode.
//
// Opbouw van het scherm:
//   periodeknoppen (7 dagen / 30 dagen / 90 dagen / Alles)
//   1. Bloeddrukgrafiek (+ stippellijnen 135/85 en klachten als driehoekjes)
//   2. Hartslaggrafiek
//   3. Tabel gemiddeld / laagst / hoogst
//   4. Ochtend en avond
//   5. Klachten in deze periode
//   6. Gewicht (alleen als dat in Instellingen aanstaat)
// Het rekenwerk staat in stats.js, de grafieken in grafiek.js.
// =============================================================================

import { alleEntries } from '../db.js';
import { instellingen } from '../settings.js';
import {
  PERIODES,
  OCHTEND_TOT,
  AVOND_VANAF,
  filterPeriode,
  samenvatting,
  ochtendAvond,
  grafiekPunten,
  klachtTelling,
  gewichtSamenvatting,
} from '../stats.js';
import { klachtLabel, echteKlachten } from '../klachten.js';
import { formatKg, esc } from '../format.js';
import { sectieLabel } from '../ui.js';
import { KLEUREN, RICHTWAARDE, laadChartJs, tijdVenster, bloeddrukGrafiek, hartslagGrafiek, gewichtGrafiek } from '../grafiek.js';

// Gekozen periode blijft bewaard zolang de app open is.
let gekozenPeriode = '30';
// Actieve grafieken; die ruimen we op voordat we nieuwe tekenen.
let grafieken = [];

export async function render(el) {
  const entries = await alleEntries();
  const periode = PERIODES.find((p) => p.code === gekozenPeriode);
  const inPeriode = filterPeriode(entries, periode.dagen);
  const metingen = inPeriode.filter((e) => e.type === 'meting');
  const wegingen = instellingen().gewichtAan ? inPeriode.filter((e) => e.type === 'gewicht') : [];

  el.innerHTML = `
    ${sectieLabel('01', 'Trends')}
    <h1 class="kop">Uw <em>trends</em></h1>

    <div class="periodes" role="radiogroup" aria-label="Periode">
      ${PERIODES.map((p) => `<button type="button" class="keuze" role="radio" data-periode="${p.code}"
          aria-checked="${p.code === gekozenPeriode}">${p.label}</button>`).join('')}
    </div>

    ${metingen.length === 0 ? legeStaat(periode, entries.length > 0) : metingenKaarten(metingen, inPeriode)}
    ${wegingen.length ? gewichtKaart(wegingen) : ''}
  `;

  el.querySelectorAll('[data-periode]').forEach((knop) =>
    knop.addEventListener('click', async () => {
      gekozenPeriode = knop.dataset.periode;
      const naTonen = await render(el); // scherm opnieuw opbouwen met de nieuwe periode
      naTonen();
    })
  );

  // Grafieken pas tekenen als het scherm zichtbaar is (Chart.js moet de maat weten).
  return async () => {
    grafieken.forEach((g) => g.destroy());
    grafieken = [];
    if (metingen.length === 0 && wegingen.length === 0) return;

    let Chart;
    try {
      Chart = await laadChartJs();
    } catch {
      el.querySelectorAll('.grafiek').forEach((g) => (g.innerHTML = '<p>De grafiek kon niet worden geladen.</p>'));
      return;
    }
    Chart.defaults.font.family = "'Atkinson Hyperlegible', system-ui, sans-serif";
    Chart.defaults.color = KLEUREN.tekstZacht;

    if (metingen.length) {
      const punten = grafiekPunten(metingen);
      const venster = tijdVenster(punten.map((p) => p.t), periode.dagen);
      grafieken.push(bloeddrukGrafiek(Chart, el.querySelector('#grafiek-bloeddruk'), { punten, klachten: klachtPunten(inPeriode), venster }));
      grafieken.push(hartslagGrafiek(Chart, el.querySelector('#grafiek-hartslag'), { punten, venster }));
    }
    if (wegingen.length) {
      const venster = tijdVenster(wegingen.map((w) => new Date(w.datetime).getTime()), periode.dagen);
      grafieken.push(gewichtGrafiek(Chart, el.querySelector('#grafiek-gewicht'), { wegingen, venster }));
    }
  };
}

// --- Onderdelen ------------------------------------------------------------------

function legeStaat(periode, heeftIetsOoit) {
  const tekst = !heeftIetsOoit
    ? 'Zodra u metingen invoert, ziet u hier hoe uw bloeddruk en hartslag verlopen.'
    : periode.dagen
      ? `Geen metingen in de afgelopen ${periode.dagen} dagen. Kies hierboven een langere periode.`
      : 'Er zijn nog geen metingen.';
  return `<section class="kaart kaart--zacht"><h2 class="kaart__titel">Nog geen gegevens</h2><p>${tekst}</p></section>`;
}

function metingenKaarten(metingen, inPeriode) {
  const s = samenvatting(metingen);
  const oa = ochtendAvond(metingen);
  const telling = klachtTelling(inPeriode);

  return `
    <section class="kaart">
      <h2 class="kaart__titel">Bloeddruk</h2>
      <ul class="legenda" aria-label="Legenda">
        <li><span class="legenda__lijn" style="background:${KLEUREN.sys}"></span>Bovendruk</li>
        <li><span class="legenda__lijn" style="background:${KLEUREN.dia}"></span>Onderdruk</li>
        <li><span class="legenda__stippel"></span>Richtwaarde thuis ${RICHTWAARDE.sys}/${RICHTWAARDE.dia}</li>
        <li><span class="legenda__driehoek" aria-hidden="true">▲</span>Klacht</li>
      </ul>
      <div class="grafiek grafiek--groot">
        <canvas id="grafiek-bloeddruk" role="img"
          aria-label="Grafiek van boven- en onderdruk. Gemiddeld ${s.gem.sys} over ${s.gem.dia}."></canvas>
      </div>
      <p class="hint">Tik op de grafiek om de waarden van een meting te zien.</p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Hartslag</h2>
      <div class="grafiek">
        <canvas id="grafiek-hartslag" role="img" aria-label="Grafiek van de hartslag. Gemiddeld ${s.gem.pulse} slagen per minuut."></canvas>
      </div>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Gemiddeld, laagst en hoogst</h2>
      <p class="kaart__voet kaart__voet--boven">Over ${s.aantal} meetmoment${s.aantal === 1 ? '' : 'en'}. Per meetmoment telt het gemiddelde van uw metingen.</p>
      <table class="cijfertabel">
        <thead><tr><th scope="col"></th><th scope="col">Gem.</th><th scope="col">Laagst</th><th scope="col">Hoogst</th></tr></thead>
        <tbody>
          ${rij('Boven', s, 'sys')}
          ${rij('Onder', s, 'dia')}
          ${rij('Hartslag', s, 'pulse')}
        </tbody>
      </table>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Ochtend en avond</h2>
      ${ochtendAvondInhoud(oa)}
      <p class="kaart__voet">Ochtend = vóór ${OCHTEND_TOT}:00 uur, avond = vanaf ${AVOND_VANAF}:00 uur.</p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Klachten in deze periode</h2>
      ${telling.length
        ? `<ul class="telling">${telling.map((t) => `<li><span class="minichip">${esc(klachtLabel(t.code))}</span> ${t.aantal}×</li>`).join('')}</ul>`
        : '<p>Geen klachten genoteerd.</p>'}
    </section>`;
}

function rij(naam, s, veld) {
  return `<tr><th scope="row">${naam}</th><td><strong>${s.gem[veld]}</strong></td><td>${s.min[veld]}</td><td>${s.max[veld]}</td></tr>`;
}

function ochtendAvondInhoud({ ochtend, avond, verschil }) {
  const blok = (naam, s) =>
    `<div class="dagdeel">
      <p class="dagdeel__naam">${naam}</p>
      ${s
        ? `<p class="dagdeel__waarde">${s.gem.sys}/${s.gem.dia}</p>
           <p class="dagdeel__sub">hartslag ${s.gem.pulse}</p>
           <p class="dagdeel__sub">${s.aantal} keer gemeten</p>`
        : '<p class="dagdeel__sub">geen metingen</p>'}
    </div>`;
  const teken = (n) => (n > 0 ? `+${n}` : `${n}`);
  return `
    <div class="dagdelen">${blok('Ochtend', ochtend)}${blok('Avond', avond)}</div>
    ${verschil
      ? `<p class="verschil">Avond ten opzichte van ochtend: boven <strong>${teken(verschil.sys)}</strong>, onder <strong>${teken(verschil.dia)}</strong>, hartslag <strong>${teken(verschil.pulse)}</strong></p>`
      : '<p>Voor een vergelijking zijn zowel ochtend- als avondmetingen nodig.</p>'}`;
}

function gewichtKaart(wegingen) {
  const g = gewichtSamenvatting(wegingen);
  const teken = g.verschil > 0 ? '+' : '';
  return `
    <section class="kaart">
      <h2 class="kaart__titel">Gewicht</h2>
      <div class="grafiek">
        <canvas id="grafiek-gewicht" role="img" aria-label="Grafiek van het gewicht. Gemiddeld ${formatKg(g.gem)} kilo."></canvas>
      </div>
      <table class="cijfertabel">
        <thead><tr><th scope="col">Gem.</th><th scope="col">Laagst</th><th scope="col">Hoogst</th></tr></thead>
        <tbody><tr><td><strong>${formatKg(g.gem)}</strong></td><td>${formatKg(g.min)}</td><td>${formatKg(g.max)}</td></tr></tbody>
      </table>
      <p class="kaart__voet">In kg, over ${g.aantal} weging${g.aantal === 1 ? '' : 'en'}.
        ${g.aantal > 1 ? `Verschil eerste en laatste weging: <strong>${teken}${formatKg(g.verschil)} kg</strong>.` : ''}</p>
    </section>`;
}

/** Elk moment met een klacht (bij een meting óf los) wordt een driehoekje. */
function klachtPunten(entries) {
  return entries
    .map((e) => {
      const labels = echteKlachten(e.complaints).map(klachtLabel);
      if (e.complaintText) labels.push(e.complaintText.length > 40 ? `${e.complaintText.slice(0, 40)}…` : e.complaintText);
      return { t: new Date(e.datetime).getTime(), labels };
    })
    .filter((k) => k.labels.length > 0);
}
