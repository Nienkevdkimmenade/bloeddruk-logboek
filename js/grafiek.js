// =============================================================================
// grafiek.js — lijngrafieken met Chart.js (vendor/chart.umd.min.js).
//
// Regels die we hier volgen (voor leesbaarheid):
//   - Eén y-as per grafiek. Bloeddruk (mmHg), hartslag (slagen/min) en
//     gewicht (kg) krijgen daarom elk een EIGEN grafiek.
//   - Kleuren zijn gecontroleerd op kleurenblindheid. Omdat oranje en
//     turquoise weinig contrast hebben met wit, staat aan het eind van elke
//     lijn de naam + laatste waarde, en boven de grafiek een legenda.
//   - Dunne lijnen (2 px), punten met een witte rand, rustige rasterlijnen.
// Documentatie Chart.js: https://www.chartjs.org/docs/latest/
// =============================================================================

import { formatTijd, formatKg } from './format.js';
import { klachtLabel, echteKlachten } from './klachten.js';
import { groepeerPerPeriode, periodeBegin, volgendeBegin, uurVanDag } from './stats.js';

// Kleur per grootheid. Verander je er een, houd dan de volgorde/contrast in de gaten.
export const KLEUREN = {
  sys: '#257de0', // bovendruk — blauw
  dia: '#f47230', // onderdruk — oranje
  pulse: '#00b894', // hartslag — turquoise
  gewicht: '#6a4ce2', // gewicht — violet
  klacht: '#0f2744', // klachtmarkering — donkerblauw (tekstkleur)
  richtwaarde: '#7a8796', // stippellijn 135/85
  raster: '#e3e9f0',
  tekst: '#0f2744',
  tekstZacht: '#3c4f66',
};

const DAG_MS = 24 * 60 * 60 * 1000;
const datumKort = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' });
const datumLang = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });

/** Laadt Chart.js één keer, pas als het Trends-scherm opent (start blijft snel). */
let chartBelofte = null;
export function laadChartJs() {
  if (!chartBelofte) {
    chartBelofte = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'vendor/chart.umd.min.js';
      script.onload = () => resolve(window.Chart);
      script.onerror = () => reject(new Error('Chart.js kon niet laden'));
      document.head.append(script);
    });
  }
  return chartBelofte;
}

/** Lettergrootte voor in de grafiek: groeit mee met de instelling, maar begrensd. */
function grafiekLetter() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Math.round(Math.min(Math.max(rem * 0.75, 14), 20));
}

/**
 * Plugin: schrijft aan het eind van elke lijn de naam + laatste waarde,
 * bijv. "Boven 138". Datasets doen mee als ze `eindLabel: 'Boven'` hebben.
 */
const eindLabels = {
  id: 'eindLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const letter = grafiekLetter();
    ctx.save();
    ctx.font = `700 ${letter}px 'Atkinson Hyperlegible', sans-serif`;
    ctx.fillStyle = KLEUREN.tekst;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const gebruikt = [];
    chart.data.datasets.forEach((ds, i) => {
      if (!ds.eindLabel || !ds.data.length) return;
      const punt = chart.getDatasetMeta(i).data.at(-1);
      if (!punt) return;
      const laatste = ds.data.at(-1).y;
      const tekst = `${ds.eindLabel} ${ds.formatteer ? ds.formatteer(laatste) : laatste}`;
      // Label boven het laatste punt; schuif op als het een ander label zou raken.
      let y = punt.y - letter * 1.1;
      for (const ander of gebruikt) if (Math.abs(ander - y) < letter * 1.2) y = ander + letter * 1.25;
      gebruikt.push(y);
      const x = Math.min(punt.x + 4, chart.chartArea.right);
      // Witte rand om de letters, zodat het label leesbaar blijft boven de lijn.
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(tekst, x, y);
      ctx.fillText(tekst, x, y);
    });
    ctx.restore();
  },
};

// --- De x-as -------------------------------------------------------------------------
// xas (zie stats.XAS_KEUZES):
//   'meting'   elk meetmoment op zijn eigen datum en tijd
//   'dag' | 'week' | 'maand'   één punt per dag/week/maand (het gemiddelde)
//   'tijdstip' x-as van 0:00 tot 24:00 (alle dagen over elkaar heen)

const GEGROEPEERD = ['dag', 'week', 'maand'];

// Hoe breed is de x-as minstens (in dagen), zodat de punten niet tegen de rand staan?
export const MIN_VENSTER_DAGEN = { meting: 2, dag: 2, week: 21, maand: 92 };

const maandJaar = new Intl.DateTimeFormat('nl-NL', { month: 'short', year: 'numeric' });
const maandLang = new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric' });

/**
 * Bepaalt het tijdvenster van de x-as: van de eerste tot de laatste meting
 * (of tot `eind`, meestal nu), met aan beide kanten wat ruimte, zodat de punten
 * niet tegen de rand plakken. Het venster begint nooit vóór `begin` (het begin
 * van de gekozen periode), maar ook niet weken vóór de eerste meting.
 * Weinig metingen dicht bij elkaar komen in het midden te staan.
 */
export function tijdVenster(tijden, { begin = -Infinity, eind = Date.now(), minDagen = MIN_VENSTER_DAGEN.meting } = {}) {
  const eerste = Math.max(Math.min(...tijden), begin);
  const laatste = Math.max(...tijden, eind);
  const marge = Math.max((laatste - eerste) * 0.05, DAG_MS / 4); // 5% ruimte, minstens 6 uur
  const minBreedte = minDagen * DAG_MS;
  if (laatste - eerste + 2 * marge < minBreedte) {
    const midden = (eerste + laatste) / 2;
    return { xMin: midden - minBreedte / 2, xMax: midden + minBreedte / 2 };
  }
  return { xMin: eerste - marge, xMax: laatste + marge };
}

/** Het venster voor een x-as-keuze. bereik: { begin, eind } van de gekozen periode. */
function vensterVoor(xas, tijden, bereik) {
  if (xas === 'tijdstip') return { xMin: 0, xMax: 24 };
  return tijdVenster(tijden, { ...bereik, minDagen: MIN_VENSTER_DAGEN[xas] ?? MIN_VENSTER_DAGEN.meting });
}

/**
 * De streepjes met datums op de x-as. We beginnen bij de eenheid van de
 * keuze (dag/week/maand) en gaan een stap grover als er te veel zijn.
 * Geeft { waarden: [ms, ...], eenheid }.
 */
export function datumStreepjes(xMin, xMax, xas, maxAantal = 5) {
  const volgorde = ['dag', 'week', 'maand'];
  let i = Math.max(0, volgorde.indexOf(xas === 'meting' ? 'dag' : xas));
  for (;;) {
    const eenheid = volgorde[i];
    const waarden = [];
    let t = periodeBegin(xMin, eenheid);
    if (t < xMin) t = volgendeBegin(t, eenheid);
    for (; t <= xMax && waarden.length < 500; t = volgendeBegin(t, eenheid)) waarden.push(t);
    if (waarden.length <= maxAantal * 3 || i === volgorde.length - 1) {
      const stap = Math.ceil(waarden.length / maxAantal); // te veel? sla er een paar over
      return { waarden: waarden.filter((_, n) => n % stap === 0), eenheid };
    }
    i++;
  }
}

/** Hoeveel labels passen er naast elkaar op de x-as? (labelbreedte ≈ lettergrootte × tekens) */
function pastAantal(chart, letter, tekens) {
  const breedte = chart.width - letter * 3; // min de ruimte voor de y-as
  return Math.max(2, Math.min(6, Math.floor(breedte / (letter * tekens * 0.62 + 12))));
}

function xAs(xas, xMin, xMax, letter) {
  const basis = { type: 'linear', min: xMin, max: xMax, grid: { display: false }, border: { color: '#b8c6d6' } };
  const stijl = { color: KLEUREN.tekstZacht, font: { size: letter }, maxRotation: 0, autoSkip: false };
  if (xas === 'tijdstip') {
    return {
      ...basis,
      ticks: { ...stijl, stepSize: 6, callback: (uur) => `${uur}:00` },
      // Elke 6 uur als het past, anders elke 12 uur.
      afterBuildTicks: (as) => {
        const stap = pastAantal(as.chart, letter, 5) >= 5 ? 6 : 12;
        as.ticks = [0, 6, 12, 18, 24].filter((u) => u % stap === 0).map((value) => ({ value }));
      },
    };
  }
  let tickEenheid = 'dag';
  return {
    ...basis,
    ticks: {
      ...stijl,
      stepSize: (xMax - xMin) / 4, // wordt hieronder vervangen door nette datums
      callback: (t) => (tickEenheid === 'maand' ? maandJaar.format(t) : datumKort.format(t)),
    },
    afterBuildTicks: (as) => {
      const { waarden, eenheid } = datumStreepjes(as.min, as.max, xas, pastAantal(as.chart, letter, 8));
      tickEenheid = eenheid;
      as.ticks = waarden.map((value) => ({ value }));
    },
  };
}

/** Titel boven de uitleg als je op een punt tikt. */
function tooltipTitel(raw, xas) {
  if (!raw?.t) return '';
  if (raw.begin != null) {
    if (xas === 'dag') return datumLang.format(raw.begin);
    if (xas === 'week') return `Week van ${datumLang.format(raw.begin)}`;
    if (xas === 'maand') return maandLang.format(raw.begin);
  }
  return `${datumLang.format(raw.t)} ${formatTijd(new Date(raw.t))}`;
}

/** Gezamenlijke instellingen voor alle grafieken. */
function basisOpties({ xMin, xMax, yMin, yMax, eenheid, xas }) {
  const letter = grafiekLetter();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    layout: { padding: { top: xas === 'tijdstip' ? 8 : letter * 2.4, right: 8 } }, // ruimte voor eindlabels
    interaction: { mode: 'nearest', axis: 'x', intersect: false }, // tik ergens → dichtstbijzijnde moment
    plugins: {
      legend: { display: false }, // eigen HTML-legenda boven de grafiek
      tooltip: {
        backgroundColor: '#ffffff',
        titleColor: KLEUREN.tekst,
        bodyColor: KLEUREN.tekst,
        footerColor: KLEUREN.tekstZacht,
        borderColor: '#b8c6d6',
        borderWidth: 1,
        padding: 12,
        titleFont: { size: letter, weight: '700' },
        bodyFont: { size: letter },
        footerFont: { size: letter, weight: '400' },
        boxPadding: 6,
        filter: (item) => !item.dataset.geenTooltip,
        callbacks: {
          title: (items) => tooltipTitel(items[0]?.raw, xas),
          label: (item) => (item.dataset.tooltipTekst ? item.dataset.tooltipTekst(item) : `${item.dataset.label}: ${item.formattedValue} ${eenheid}`),
          footer: (items) => {
            const raw = items.find((i) => i.raw?.begin != null)?.raw;
            return raw ? `Gemiddelde van ${raw.aantal} keer` : '';
          },
        },
      },
    },
    scales: {
      x: xAs(xas, xMin, xMax, letter),
      y: {
        min: yMin,
        max: yMax,
        grid: { color: KLEUREN.raster },
        border: { display: false },
        ticks: { color: KLEUREN.tekstZacht, font: { size: letter }, maxTicksLimit: 5 },
      },
    },
  };
}

/**
 * Zet punten [{ t, ...waarden }] om voor de gekozen x-as: groeperen per
 * dag/week/maand, of het tijdstip van de dag als x. Elk punt krijgt een `x`.
 */
function puntenVoorXas(punten, xas, velden, decimalen = 0) {
  if (GEGROEPEERD.includes(xas)) return groepeerPerPeriode(punten, xas, velden, decimalen).map((p) => ({ ...p, x: p.t }));
  if (xas === 'tijdstip') return punten.map((p) => ({ ...p, x: uurVanDag(p.t) })).sort((a, b) => a.x - b.x);
  return [...punten].sort((a, b) => a.t - b.t).map((p) => ({ ...p, x: p.t }));
}

/** Datapunten voor één lijn: x, y en (voor de uitleg) het echte tijdstip en aantal. */
const reeks = (punten, veld) => punten.map((p) => ({ x: p.x, y: p[veld], t: p.t, begin: p.begin, aantal: p.aantal }));

/** Een lijn-dataset in de huisstijl. Bij veel punten worden de bolletjes kleiner. */
function lijn(label, kleur, punten, extra = {}) {
  return {
    label,
    data: punten,
    borderColor: kleur,
    backgroundColor: kleur,
    borderWidth: 2,
    pointRadius: punten.length > 40 ? 3 : 4,
    pointHoverRadius: 7,
    pointBorderColor: '#ffffff', // witte ring rond elk punt
    pointBorderWidth: 2,
    pointHitRadius: 14, // groter tikgebied dan het punt zelf
    tension: 0.25,
    ...extra,
  };
}

/** Bij 'tijdstip' alleen losse punten (geen lijn), en geen eindlabels. */
const losOfLijn = (xas) => (xas === 'tijdstip' ? { showLine: false, eindLabel: undefined } : {});
const plugins = (xas) => (xas === 'tijdstip' ? [] : [eindLabels]);

/** Een horizontale stippellijn (richtwaarde). */
function stippellijn(waarde, xMin, xMax) {
  return {
    label: `Richtwaarde ${waarde}`,
    data: [{ x: xMin, y: waarde }, { x: xMax, y: waarde }],
    borderColor: KLEUREN.richtwaarde,
    borderWidth: 1.5,
    borderDash: [6, 5],
    pointRadius: 0,
    pointHoverRadius: 0, // geen bolletje als je in de buurt tikt
    pointHitRadius: 0,
    geenTooltip: true,
  };
}

/**
 * Bloeddrukgrafiek: boven- en onderdruk, stippellijnen op de richtwaarde
 * (instelbaar, standaard 135/85) en klachten als driehoekjes onderaan.
 * punten:   [{ t, sys, dia, pulse, aantal }]   (uit stats.grafiekPunten)
 * klachten: [{ t, labels: ['Hoofdpijn'] }]
 * bereik:   { begin, eind } van de gekozen periode (ms)
 * xas:      zie bovenaan dit blok
 * richtwaarde: { sys, dia }
 */
export function bloeddrukGrafiek(Chart, canvas, { punten, klachten, bereik, xas = 'meting', richtwaarde, extraOpties = {} }) {
  const p = puntenVoorXas(punten, xas, ['sys', 'dia', 'pulse']);
  const venster = vensterVoor(xas, p.map((q) => q.x), bereik);
  const alle = p.flatMap((q) => [q.sys, q.dia]).concat(richtwaarde.sys, richtwaarde.dia);
  const yMin = Math.min(50, Math.floor((Math.min(...alle) - 10) / 10) * 10);
  const yMax = Math.max(170, Math.ceil((Math.max(...alle) + 10) / 10) * 10);
  const klachtY = yMin + (yMax - yMin) * 0.04;
  const klachtX = (t) => (xas === 'tijdstip' ? uurVanDag(t) : t);

  return new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [
        stippellijn(richtwaarde.sys, venster.xMin, venster.xMax),
        stippellijn(richtwaarde.dia, venster.xMin, venster.xMax),
        lijn('Boven', KLEUREN.sys, reeks(p, 'sys'), { eindLabel: 'Boven', ...losOfLijn(xas) }),
        lijn('Onder', KLEUREN.dia, reeks(p, 'dia'), { eindLabel: 'Onder', ...losOfLijn(xas) }),
        {
          label: 'Klacht',
          data: klachten.map((k) => ({ x: klachtX(k.t), y: klachtY, t: k.t, labels: k.labels })),
          showLine: false,
          pointStyle: 'triangle',
          pointRadius: 8,
          pointHoverRadius: 10,
          pointHitRadius: 14,
          backgroundColor: KLEUREN.klacht,
          borderColor: '#ffffff',
          borderWidth: 2,
          tooltipTekst: (item) => `Klacht: ${item.raw.labels.join(', ')}`,
        },
      ],
    },
    options: { ...basisOpties({ ...venster, yMin, yMax, eenheid: 'mmHg', xas }), ...extraOpties },
    plugins: plugins(xas),
  });
}

/** Hartslaggrafiek (eigen y-as in slagen per minuut). */
export function hartslagGrafiek(Chart, canvas, { punten, bereik, xas = 'meting' }) {
  const p = puntenVoorXas(punten, xas, ['sys', 'dia', 'pulse']);
  const venster = vensterVoor(xas, p.map((q) => q.x), bereik);
  const waarden = p.map((q) => q.pulse);
  const yMin = Math.min(50, Math.floor((Math.min(...waarden) - 5) / 10) * 10);
  const yMax = Math.max(100, Math.ceil((Math.max(...waarden) + 5) / 10) * 10);
  return new Chart(canvas, {
    type: 'line',
    data: { datasets: [lijn('Hartslag', KLEUREN.pulse, reeks(p, 'pulse'), { eindLabel: 'Hartslag', ...losOfLijn(xas) })] },
    options: basisOpties({ ...venster, yMin, yMax, eenheid: 'slagen/min', xas }),
    plugins: plugins(xas),
  });
}

/** Gewichtgrafiek (kg, één decimaal). Bij 'tijdstip' gewoon per weging. */
export function gewichtGrafiek(Chart, canvas, { wegingen, bereik, xas = 'meting' }) {
  const eigenXas = xas === 'tijdstip' ? 'meting' : xas;
  const ruw = wegingen.map((w) => ({ t: new Date(w.datetime).getTime(), kg: w.weightKg }));
  const p = puntenVoorXas(ruw, eigenXas, ['kg'], 1);
  const venster = vensterVoor(eigenXas, p.map((q) => q.x), bereik);
  const kgs = p.map((q) => q.kg);
  const yMin = Math.floor(Math.min(...kgs) - 2);
  const yMax = Math.ceil(Math.max(...kgs) + 2);
  const opties = basisOpties({ ...venster, yMin, yMax, eenheid: 'kg', xas: eigenXas });
  opties.plugins.tooltip.callbacks.label = (item) => `Gewicht: ${formatKg(item.parsed.y)} kg`;
  return new Chart(canvas, {
    type: 'line',
    data: { datasets: [lijn('Gewicht', KLEUREN.gewicht, reeks(p, 'kg'), { eindLabel: 'Gewicht', formatteer: (kg) => `${formatKg(kg)} kg` })] },
    options: opties,
    plugins: [eindLabels],
  });
}

/** Elk moment met een klacht (bij een meting óf los) wordt een driehoekje. */
export function klachtPunten(entries) {
  return entries
    .map((e) => {
      const labels = echteKlachten(e.complaints).map(klachtLabel);
      if (e.complaintText) labels.push(e.complaintText.length > 40 ? `${e.complaintText.slice(0, 40)}…` : e.complaintText);
      return { t: new Date(e.datetime).getTime(), labels };
    })
    .filter((k) => k.labels.length > 0);
}
