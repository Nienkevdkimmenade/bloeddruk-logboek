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

/** Gezamenlijke instellingen voor alle grafieken. */
function basisOpties({ xMin, xMax, yMin, yMax, eenheid }) {
  const letter = grafiekLetter();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    layout: { padding: { top: letter * 2.4, right: 8 } }, // ruimte voor eindlabels
    interaction: { mode: 'nearest', axis: 'x', intersect: false }, // tik ergens → dichtstbijzijnde moment
    plugins: {
      legend: { display: false }, // eigen HTML-legenda boven de grafiek
      tooltip: {
        backgroundColor: '#ffffff',
        titleColor: KLEUREN.tekst,
        bodyColor: KLEUREN.tekst,
        borderColor: '#b8c6d6',
        borderWidth: 1,
        padding: 12,
        titleFont: { size: letter, weight: '700' },
        bodyFont: { size: letter },
        boxPadding: 6,
        filter: (item) => !item.dataset.geenTooltip,
        callbacks: {
          title: (items) => {
            const t = items[0]?.parsed.x;
            return t == null ? '' : `${datumLang.format(t)} ${formatTijd(new Date(t))}`;
          },
          label: (item) => (item.dataset.tooltipTekst ? item.dataset.tooltipTekst(item) : `${item.dataset.label}: ${item.formattedValue} ${eenheid}`),
        },
      },
    },
    scales: {
      x: {
        type: 'linear',
        min: xMin,
        max: xMax,
        grid: { display: false },
        border: { color: '#b8c6d6' },
        // Vaste stappen in hele dagen (1, 2, 7, 14, ... dagen), zodat de datums netjes zijn.
        ticks: {
          color: KLEUREN.tekstZacht,
          font: { size: letter },
          stepSize: dagStap(xMax - xMin),
          maxRotation: 0,
          autoSkip: true,
          callback: (t) => datumKort.format(t),
        },
        afterBuildTicks: (as) => {
          // Chart.js rekent vanaf 1-1-1970 UTC; schuif de streepjes naar lokale middernacht.
          const verschuiving = new Date(as.min).getTimezoneOffset() * 60 * 1000;
          as.ticks = as.ticks.map((t) => ({ value: t.value + verschuiving })).filter((t) => t.value >= as.min && t.value <= as.max);
        },
      },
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

/** Kiest een stapgrootte voor de datums: ongeveer 3 à 4 datums op de as. */
function dagStap(bereikMs) {
  const dagen = bereikMs / DAG_MS;
  const stap = [1, 2, 7, 14, 30, 61, 91, 182, 365].find((s) => dagen / s <= 4) ?? 365;
  return stap * DAG_MS;
}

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

// Het venster is minstens zoveel dagen breed, zodat een paar metingen op één
// dag niet als een streep tegen de rand staan.
export const MIN_VENSTER_DAGEN = 2;

/**
 * Bepaalt het tijdvenster van de x-as: van de eerste tot de laatste meting
 * (of tot nu), met aan beide kanten wat ruimte, zodat de punten niet tegen de
 * rand plakken. Bij een gekozen periode (7/30/90 dagen) begint het venster
 * nooit vóór het begin van die periode, maar ook niet weken vóór de eerste
 * meting: lege ruimte links laten we weg.
 */
export function tijdVenster(tijden, dagen, nu = Date.now()) {
  const periodeBegin = dagen != null ? nu - dagen * DAG_MS : -Infinity;
  const eerste = Math.max(Math.min(...tijden), periodeBegin);
  const eind = Math.max(...tijden, nu);
  const marge = Math.max((eind - eerste) * 0.05, DAG_MS / 4); // 5% ruimte, minstens 6 uur
  const minBreedte = MIN_VENSTER_DAGEN * DAG_MS;
  if (eind - eerste + 2 * marge < minBreedte) {
    // Weinig metingen dicht bij elkaar: zet ze midden in de grafiek.
    const midden = (eerste + eind) / 2;
    return { xMin: midden - minBreedte / 2, xMax: midden + minBreedte / 2 };
  }
  return { xMin: eerste - marge, xMax: eind + marge };
}

/**
 * Bloeddrukgrafiek: boven- en onderdruk, stippellijnen op de richtwaarde
 * (instelbaar, standaard 135/85) en klachten als driehoekjes onderaan.
 * richtwaarde: { sys, dia }
 * punten:  [{ t, sys, dia, aantal }]       (uit stats.grafiekPunten)
 * klachten: [{ t, labels: ['Hoofdpijn'] }]
 */
export function bloeddrukGrafiek(Chart, canvas, { punten, klachten, venster, richtwaarde, extraOpties = {} }) {
  const alle = punten.flatMap((p) => [p.sys, p.dia]).concat(richtwaarde.sys, richtwaarde.dia);
  const yMin = Math.min(50, Math.floor((Math.min(...alle) - 10) / 10) * 10);
  const yMax = Math.max(170, Math.ceil((Math.max(...alle) + 10) / 10) * 10);
  const klachtY = yMin + (yMax - yMin) * 0.04;

  return new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [
        stippellijn(richtwaarde.sys, venster.xMin, venster.xMax),
        stippellijn(richtwaarde.dia, venster.xMin, venster.xMax),
        lijn('Boven', KLEUREN.sys, punten.map((p) => ({ x: p.t, y: p.sys })), { eindLabel: 'Boven' }),
        lijn('Onder', KLEUREN.dia, punten.map((p) => ({ x: p.t, y: p.dia })), { eindLabel: 'Onder' }),
        {
          label: 'Klacht',
          data: klachten.map((k) => ({ x: k.t, y: klachtY, labels: k.labels })),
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
    options: { ...basisOpties({ ...venster, yMin, yMax, eenheid: 'mmHg' }), ...extraOpties },
    plugins: [eindLabels],
  });
}

/** Hartslaggrafiek (eigen y-as in slagen per minuut). */
export function hartslagGrafiek(Chart, canvas, { punten, venster }) {
  const waarden = punten.map((p) => p.pulse);
  const yMin = Math.min(50, Math.floor((Math.min(...waarden) - 5) / 10) * 10);
  const yMax = Math.max(100, Math.ceil((Math.max(...waarden) + 5) / 10) * 10);
  return new Chart(canvas, {
    type: 'line',
    data: { datasets: [lijn('Hartslag', KLEUREN.pulse, punten.map((p) => ({ x: p.t, y: p.pulse })), { eindLabel: 'Hartslag' })] },
    options: basisOpties({ ...venster, yMin, yMax, eenheid: 'slagen/min' }),
    plugins: [eindLabels],
  });
}

/** Gewichtgrafiek (kg, één decimaal). */
export function gewichtGrafiek(Chart, canvas, { wegingen, venster }) {
  const punten = wegingen.map((w) => ({ x: new Date(w.datetime).getTime(), y: w.weightKg })).sort((a, b) => a.x - b.x);
  const kgs = punten.map((p) => p.y);
  const yMin = Math.floor(Math.min(...kgs) - 2);
  const yMax = Math.ceil(Math.max(...kgs) + 2);
  const opties = basisOpties({ ...venster, yMin, yMax, eenheid: 'kg' });
  opties.plugins.tooltip.callbacks.label = (item) => `Gewicht: ${formatKg(item.parsed.y)} kg`;
  return new Chart(canvas, {
    type: 'line',
    data: { datasets: [lijn('Gewicht', KLEUREN.gewicht, punten, { eindLabel: 'Gewicht', formatteer: (kg) => `${formatKg(kg)} kg` })] },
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
