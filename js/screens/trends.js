// =============================================================================
// screens/trends.js — grafieken en statistieken over een gekozen periode.
//
// Opbouw van het scherm:
//   periodeknoppen (7 dagen / 30 dagen / 90 dagen / Alles / Zelf kiezen)
//   keuze voor de x-as (elke meting, per dag/week/maand, tijdstip van de dag)
//   1. Bloeddrukgrafiek (+ stippellijnen richtwaarde en klachten als driehoekjes)
//   2. Hartslaggrafiek
//   3. Tabel gemiddeld / laagst / hoogst
//   4. Ochtend en avond
//   5. Klachten: hoe vaak, en welke bloeddruk/hartslag erbij hoorde
//   6. Gewicht (alleen als dat in Instellingen aanstaat)
// Het rekenwerk staat in stats.js, de grafieken in grafiek.js.
// =============================================================================

import { alleEntries } from '../db.js';
import { instellingen, richtwaarde } from '../settings.js';
import {
  PERIODES,
  XAS_KEUZES,
  OCHTEND_TOT,
  AVOND_VANAF,
  filterBereik,
  samenvatting,
  ochtendAvond,
  grafiekPunten,
  klachtVerband,
  opOfBovenRichtwaarde,
  KLACHT_KOPPEL_UREN,
  gewichtSamenvatting,
} from '../stats.js';
import { klachtLabel } from '../klachten.js';
import { formatKg, esc, naarDatumInput, uitInputs } from '../format.js';
import { sectieLabel } from '../ui.js';
import { KLEUREN, laadChartJs, klachtPunten, bloeddrukGrafiek, hartslagGrafiek, gewichtGrafiek } from '../grafiek.js';

const DAG_MS = 24 * 60 * 60 * 1000;
const EIGEN = 'eigen'; // code voor "Zelf kiezen"
const datumMetJaar = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });

// Keuzes blijven bewaard zolang de app open is.
let gekozenPeriode = '30';
let gekozenXas = 'meting';
let eigenVan = naarDatumInput(new Date(Date.now() - 30 * DAG_MS)); // 'jjjj-mm-dd'
let eigenTot = naarDatumInput(new Date());
// Actieve grafieken; die ruimen we op voordat we nieuwe tekenen.
let grafieken = [];

/**
 * Het gekozen bereik in ms.
 * filter: welke entries tellen mee. grafiek: begin/eind van de x-as.
 */
function gekozenBereik(nu = Date.now()) {
  if (gekozenPeriode === EIGEN) {
    const begin = uitInputs(eigenVan, '00:00').getTime();
    const eind = uitInputs(eigenTot, '00:00').getTime() + DAG_MS - 1; // t/m het einde van die dag
    return { filter: { begin, eind }, grafiek: { begin, eind: Math.min(eind, nu) } };
  }
  const dagen = PERIODES.find((p) => p.code === gekozenPeriode).dagen;
  const begin = dagen == null ? -Infinity : nu - dagen * DAG_MS;
  return { filter: { begin, eind: Infinity }, grafiek: { begin, eind: nu } };
}

export async function render(el) {
  const entries = await alleEntries();
  const bereik = gekozenBereik();
  const inPeriode = filterBereik(entries, bereik.filter.begin, bereik.filter.eind);
  const metingen = inPeriode.filter((e) => e.type === 'meting');
  const wegingen = instellingen().gewichtAan ? inPeriode.filter((e) => e.type === 'gewicht') : [];
  const vandaag = naarDatumInput(new Date());

  el.innerHTML = `
    ${sectieLabel('01', 'Trends')}
    <h1 class="kop">Uw <em>trends</em></h1>

    <div class="periodes" role="radiogroup" aria-label="Periode">
      ${[...PERIODES, { code: EIGEN, label: 'Zelf kiezen' }].map((p) => `<button type="button" class="keuze" role="radio" data-periode="${p.code}"
          aria-checked="${p.code === gekozenPeriode}">${p.label}</button>`).join('')}
    </div>

    <div class="datumfilter" ${gekozenPeriode === EIGEN ? '' : 'hidden'}>
      <label class="veld">Van
        <input type="date" name="van" value="${eigenVan}" max="${vandaag}">
      </label>
      <label class="veld">Tot en met
        <input type="date" name="tot" value="${eigenTot}" max="${vandaag}">
      </label>
    </div>

    <label class="veld xaskeuze">Grafiek tonen als
      <select name="xas">
        ${XAS_KEUZES.map((k) => `<option value="${k.code}" ${k.code === gekozenXas ? 'selected' : ''}>${k.label}</option>`).join('')}
      </select>
    </label>

    ${metingen.length === 0 ? legeStaat(entries.length > 0) : metingenKaarten(metingen, inPeriode)}
    ${wegingen.length ? gewichtKaart(wegingen) : ''}
  `;

  // Scherm opnieuw opbouwen na een andere keuze.
  const opnieuw = async () => {
    const naTonen = await render(el);
    naTonen();
  };
  el.querySelectorAll('[data-periode]').forEach((knop) =>
    knop.addEventListener('click', () => {
      gekozenPeriode = knop.dataset.periode;
      opnieuw();
    })
  );
  el.querySelector('[name="xas"]').addEventListener('change', (e) => {
    gekozenXas = e.target.value;
    opnieuw();
  });
  const van = el.querySelector('[name="van"]');
  const tot = el.querySelector('[name="tot"]');
  const datumGewijzigd = () => {
    if (!van.value || !tot.value) return; // half ingevuld: nog even wachten
    // Omgedraaid ingevuld? Dan wisselen we ze om.
    [eigenVan, eigenTot] = van.value <= tot.value ? [van.value, tot.value] : [tot.value, van.value];
    opnieuw();
  };
  van.addEventListener('change', datumGewijzigd);
  tot.addEventListener('change', datumGewijzigd);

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

    const gemeen = { bereik: bereik.grafiek, xas: gekozenXas };
    if (metingen.length) {
      const punten = grafiekPunten(metingen);
      grafieken.push(bloeddrukGrafiek(Chart, el.querySelector('#grafiek-bloeddruk'), { ...gemeen, punten, klachten: klachtPunten(inPeriode), richtwaarde: richtwaarde() }));
      grafieken.push(hartslagGrafiek(Chart, el.querySelector('#grafiek-hartslag'), { ...gemeen, punten }));
    }
    if (wegingen.length) {
      grafieken.push(gewichtGrafiek(Chart, el.querySelector('#grafiek-gewicht'), { ...gemeen, wegingen }));
    }
  };
}

// --- Onderdelen ------------------------------------------------------------------

/** Korte uitleg onder de bloeddrukgrafiek, passend bij de gekozen x-as. */
function xasUitleg() {
  if (gekozenXas === 'tijdstip') return 'Alle dagen over elkaar: elk bolletje is een meting, links vroeg op de dag, rechts laat. Tik op een bolletje voor de datum.';
  if (gekozenXas === 'meting') return 'Tik op de grafiek om de waarden van een meting te zien.';
  return `Elk bolletje is het gemiddelde van een ${gekozenXas}. Tik erop om te zien over hoeveel metingen.`;
}

function legeStaat(heeftIetsOoit) {
  let tekst = 'Zodra u metingen invoert, ziet u hier hoe uw bloeddruk en hartslag verlopen.';
  if (heeftIetsOoit && gekozenPeriode === EIGEN) {
    tekst = `Geen metingen van ${datumMetJaar.format(uitInputs(eigenVan, '00:00'))} tot en met ${datumMetJaar.format(uitInputs(eigenTot, '00:00'))}. Kies andere datums.`;
  } else if (heeftIetsOoit && gekozenPeriode !== 'alles') {
    tekst = `Geen metingen in de afgelopen ${gekozenPeriode} dagen. Kies hierboven een langere periode.`;
  }
  return `<section class="kaart kaart--zacht"><h2 class="kaart__titel">Nog geen gegevens</h2><p>${tekst}</p></section>`;
}

function metingenKaarten(metingen, inPeriode) {
  const s = samenvatting(metingen);
  const oa = ochtendAvond(metingen);
  const verband = klachtVerband(inPeriode);
  const rw = richtwaarde();
  const boven = opOfBovenRichtwaarde(metingen, rw);

  return `
    <section class="kaart">
      <h2 class="kaart__titel">Bloeddruk</h2>
      <ul class="legenda" aria-label="Legenda">
        <li><span class="legenda__lijn legenda__lijn--sys"></span>Bovendruk</li>
        <li><span class="legenda__lijn legenda__lijn--dia"></span>Onderdruk</li>
        <li><span class="legenda__stippel"></span>Richtwaarde thuis ${rw.sys}/${rw.dia}</li>
        <li><span class="legenda__driehoek" aria-hidden="true">▲</span>Klacht</li>
      </ul>
      <div class="grafiek grafiek--groot">
        <canvas id="grafiek-bloeddruk" role="img"
          aria-label="Grafiek van boven- en onderdruk. Gemiddeld ${s.gem.sys} over ${s.gem.dia}."></canvas>
      </div>
      <p class="hint">${xasUitleg()}</p>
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
      <p class="kaart__voet">Op of boven de richtwaarde (${rw.sys}/${rw.dia}): <strong>${boven.aantal} van de ${boven.totaal}</strong> meetmomenten.</p>
    </section>

    <section class="kaart">
      <h2 class="kaart__titel">Ochtend en avond</h2>
      ${ochtendAvondInhoud(oa)}
      <p class="kaart__voet">Ochtend = vóór ${OCHTEND_TOT}:00 uur, avond = vanaf ${AVOND_VANAF}:00 uur.</p>
    </section>

    ${klachtenKaart(verband)}`;
}

/**
 * Klachten: hoe vaak genoteerd, en het gemiddelde van de metingen waarbij de
 * klacht hoorde. Ter vergelijking onderaan de metingen zonder klachten.
 */
function klachtenKaart({ perKlacht, zonder }) {
  if (perKlacht.length === 0) {
    return `<section class="kaart">
        <h2 class="kaart__titel">Klachten</h2>
        <p>Geen klachten genoteerd in deze periode.</p>
      </section>`;
  }
  const waarden = (s) => (s ? `<td>${s.gem.sys}/${s.gem.dia}</td><td>${s.gem.pulse}</td>` : '<td>–</td><td>–</td>');
  return `<section class="kaart">
      <h2 class="kaart__titel">Klachten</h2>
      <p class="kaart__voet kaart__voet--boven">Hoe vaak u een klacht noteerde, en uw gemiddelde bloeddruk en hartslag bij die metingen.</p>
      <table class="cijfertabel cijfertabel--klachten">
        <thead><tr><th scope="col">Klacht</th><th scope="col">Keer</th><th scope="col">Bloed&shy;druk</th><th scope="col">Hart&shy;slag</th></tr></thead>
        <tbody>
          ${perKlacht.map((k) => `<tr><th scope="row">${esc(klachtLabel(k.code))}</th><td>${k.keer}</td>${waarden(k.metingen)}</tr>`).join('')}
          ${zonder ? `<tr class="cijfertabel__vergelijk"><th scope="row">Zonder klachten</th><td>${zonder.aantal}</td>${waarden(zonder)}</tr>` : ''}
        </tbody>
      </table>
      <p class="kaart__voet">Een losse klacht telt mee bij een meting als die binnen ${KLACHT_KOPPEL_UREN} uur ervoor of erna is gedaan.
        Een streepje betekent: geen meting bij deze klacht. Bij weinig metingen zegt een gemiddelde nog niet veel.</p>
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
