// =============================================================================
// pdf.js — een overzicht voor de huisarts als PDF.
//
// Gebruikt jsPDF + de plugin AutoTable (vendor/), die pas worden geladen als
// er echt een PDF wordt gemaakt. Inhoud:
//   1. kop met naam (als ingesteld) en periode
//   2. samenvatting: gemiddeld / laagst / hoogst, en ochtend vs. avond
//   3. de bloeddrukgrafiek (als plaatje)
//   4. klachten: hoe vaak, en de gemiddelde bloeddruk/hartslag erbij
//   5. tabel met alle meetmomenten en klachten
//   6. (als gewicht aan staat) tabel met wegingen
//   onderaan elke pagina: "Dit is een logboek, geen medisch hulpmiddel."
// Documentatie: https://artskydj.github.io/jsPDF/docs/  en
//               https://github.com/simonbengtsson/jsPDF-AutoTable
// =============================================================================

import { samenvatting, ochtendAvond, grafiekPunten, gemiddeldeReadings, gewichtSamenvatting, klachtVerband, opOfBovenRichtwaarde, OCHTEND_TOT, AVOND_VANAF, KLACHT_KOPPEL_UREN } from './stats.js';
import { klachtLabel, echteKlachten } from './klachten.js';
import { formatKg, formatTijd, pdfTekst } from './format.js';
import { laadChartJs, klachtPunten, bloeddrukGrafiek, KLEUREN } from './grafiek.js';

const DISCLAIMER = 'Dit is een logboek, geen medisch hulpmiddel. Waarden zijn thuis gemeten.';
const MARGE = 15; // mm
const NACHTBLAUW = [15, 39, 68];
const LICHT = [238, 243, 248];
const datum = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
const datumKort = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' });

/** Laadt een script uit vendor/ één keer. */
const geladen = new Map();
function laadScript(pad) {
  if (!geladen.has(pad)) {
    geladen.set(pad, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = pad;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`${pad} kon niet laden`));
      document.head.append(s);
    }));
  }
  return geladen.get(pad);
}

async function laadJsPdf() {
  await laadScript('vendor/jspdf.umd.min.js');
  await laadScript('vendor/jspdf.plugin.autotable.min.js'); // hangt zich aan jsPDF
  return window.jspdf.jsPDF;
}

/**
 * Tekent de bloeddrukgrafiek buiten beeld en geeft hem als PNG-plaatje terug.
 * Breedte : hoogte = 2 : 1, op dubbele resolutie zodat hij scherp afdrukt.
 */
async function grafiekPlaatje(metingen, inPeriode, dagen, richtwaarde) {
  const Chart = await laadChartJs();
  Chart.defaults.font.family = "'Atkinson Hyperlegible', system-ui, sans-serif";
  const houder = document.createElement('div');
  Object.assign(houder.style, { position: 'fixed', left: '-10000px', top: '0', width: '900px', height: '450px' });
  const canvas = document.createElement('canvas');
  houder.append(canvas);
  document.body.append(houder);
  try {
    const punten = grafiekPunten(metingen);
    const nu = Date.now();
    const bereik = { begin: dagen == null ? -Infinity : nu - dagen * 864e5, eind: nu };
    const grafiek = bloeddrukGrafiek(Chart, canvas, {
      punten,
      klachten: klachtPunten(inPeriode),
      bereik,
      richtwaarde,
      extraOpties: { devicePixelRatio: 2, events: [] },
    });
    await new Promise((r) => requestAnimationFrame(r));
    const png = grafiek.toBase64Image('image/png');
    grafiek.destroy();
    return png;
  } finally {
    houder.remove();
  }
}

/** Klachten, toelichting en notitie van één entry als één tekst. */
function klachtenTekst(e) {
  const delen = echteKlachten(e.complaints).map(klachtLabel);
  if (e.complaintText) delen.push(e.complaintText);
  if (e.note) delen.push(`Notitie: ${e.note}`);
  return pdfTekst(delen.join('; '));
}

/**
 * Maakt de PDF en geeft hem terug als Blob.
 * inPeriode: alle entries in de gekozen periode. periode: { label, dagen }.
 */
export async function maakPdf({ inPeriode, periode, naam, metGewicht, richtwaarde, nu = new Date() }) {
  const JsPdf = await laadJsPdf();
  const doc = new JsPdf({ unit: 'mm', format: 'a4' });
  const breedte = doc.internal.pageSize.getWidth();
  const metingen = inPeriode.filter((e) => e.type === 'meting');
  const wegingen = metGewicht ? inPeriode.filter((e) => e.type === 'gewicht') : [];
  const tabelStijl = {
    theme: 'grid',
    margin: { left: MARGE, right: MARGE, bottom: 20 },
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 1.8, lineColor: [200, 210, 222], textColor: [15, 39, 68] },
    headStyles: { fillColor: NACHTBLAUW, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: LICHT },
  };

  // 1. Kop
  let y = MARGE + 5;
  doc.setTextColor(...NACHTBLAUW);
  doc.setFont('helvetica', 'bold').setFontSize(20);
  doc.text(pdfTekst(naam ? `Bloeddruk-logboek van ${naam}` : 'Bloeddruk-logboek'), MARGE, y);
  y += 8;
  doc.setFont('helvetica', 'normal').setFontSize(11);
  const tijden = inPeriode.map((e) => Date.parse(e.datetime));
  const van = periode.dagen ? new Date(nu.getTime() - periode.dagen * 864e5) : new Date(Math.min(...tijden));
  doc.text(`Periode: ${datum.format(van)} t/m ${datum.format(nu)} (${periode.label.toLowerCase()})   -   gemaakt op ${datum.format(nu)}`, MARGE, y);
  y += 8;

  // 2. Samenvatting
  const s = samenvatting(metingen);
  if (s) {
    doc.setFont('helvetica', 'bold').setFontSize(13);
    doc.text('Samenvatting bloeddruk', MARGE, y);
    y += 2;
    doc.autoTable({
      ...tabelStijl,
      startY: y,
      tableWidth: 120,
      head: [['', 'Gemiddeld', 'Laagst', 'Hoogst']],
      body: [
        ['Bovendruk (mmHg)', s.gem.sys, s.min.sys, s.max.sys],
        ['Onderdruk (mmHg)', s.gem.dia, s.min.dia, s.max.dia],
        ['Hartslag (per min)', s.gem.pulse, s.min.pulse, s.max.pulse],
      ],
      columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    });
    y = doc.lastAutoTable.finalY + 5;
    doc.setFont('helvetica', 'normal').setFontSize(10);
    const boven = opOfBovenRichtwaarde(metingen, richtwaarde);
    const regels = [
      `Over ${s.aantal} meetmoment${s.aantal === 1 ? '' : 'en'}. Per meetmoment telt het gemiddelde van 1 tot 3 metingen.`,
      `Op of boven de richtwaarde thuis (${richtwaarde.sys}/${richtwaarde.dia}): ${boven.aantal} van de ${boven.totaal} meetmomenten.`,
    ];
    const oa = ochtendAvond(metingen);
    const dagdeel = (naamDeel, d) => (d ? `${naamDeel} ${d.gem.sys}/${d.gem.dia}, hartslag ${d.gem.pulse} (${d.aantal}x gemeten)` : `${naamDeel} geen metingen`);
    regels.push(`${dagdeel(`Ochtend (voor ${OCHTEND_TOT}:00):`, oa.ochtend)}.   ${dagdeel(`Avond (vanaf ${AVOND_VANAF}:00):`, oa.avond)}.`);
    const lijnen = doc.splitTextToSize(regels.join('\n'), breedte - 2 * MARGE);
    doc.text(lijnen, MARGE, y);
    y += lijnen.length * 4.5 + 3;

    // 3. Grafiek
    try {
      const png = await grafiekPlaatje(metingen, inPeriode, periode.dagen, richtwaarde);
      const w = breedte - 2 * MARGE;
      doc.addImage(png, 'PNG', MARGE, y, w, w / 2, undefined, 'FAST'); // FAST = gecomprimeerd (klein bestand)
      y += w / 2 + 5;
      legenda(doc, y, richtwaarde);
      y += 9;
    } catch (fout) {
      console.warn('Grafiek niet in PDF', fout);
    }
  } else {
    doc.setFontSize(11).text('Geen bloeddrukmetingen in deze periode.', MARGE, y);
    y += 8;
  }

  // 4. Klachten met de bloeddruk en hartslag erbij
  const { perKlacht, zonder } = klachtVerband(inPeriode);
  if (perKlacht.length) {
    if (y > 240) {
      doc.addPage();
      y = MARGE + 5;
    }
    doc.setTextColor(...NACHTBLAUW).setFont('helvetica', 'bold').setFontSize(13);
    doc.text('Klachten', MARGE, y);
    const waarden = (sv) => (sv ? [`${sv.gem.sys}/${sv.gem.dia}`, sv.gem.pulse, sv.aantal] : ['-', '-', 0]);
    doc.autoTable({
      ...tabelStijl,
      startY: y + 2,
      tableWidth: 150,
      head: [['Klacht', 'Keer genoteerd', 'Gem. bloeddruk', 'Gem. hartslag', 'Metingen']],
      body: [
        ...perKlacht.map((k) => [pdfTekst(klachtLabel(k.code)), k.keer, ...waarden(k.metingen)]),
        ...(zonder ? [['Zonder klachten', '-', ...waarden(zonder)]] : []),
      ],
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    });
    doc.setFont('helvetica', 'normal').setFontSize(9);
    y = doc.lastAutoTable.finalY + 5;
    doc.text(`Gemiddelde van de metingen waarbij de klacht is genoteerd (of een losse klacht binnen ${KLACHT_KOPPEL_UREN} uur).`, MARGE, y);
    y += 9;
  }

  // 5. Alle meetmomenten en klachten (oudste eerst)
  const regels = inPeriode
    .filter((e) => e.type !== 'gewicht')
    .sort((a, b) => a.datetime.localeCompare(b.datetime))
    .map((e) => {
      const d = new Date(e.datetime);
      const g = e.type === 'meting' ? gemiddeldeReadings(e.readings) : null;
      return [datumKort.format(d), formatTijd(d), g?.sys ?? '-', g?.dia ?? '-', g?.pulse ?? '-', g ? e.readings.length : '-', klachtenTekst(e)];
    });
  if (regels.length) {
    doc.setTextColor(...NACHTBLAUW).setFont('helvetica', 'bold').setFontSize(13);
    if (y > 260) {
      doc.addPage();
      y = MARGE + 5;
    }
    doc.text('Alle metingen en klachten', MARGE, y);
    doc.autoTable({
      ...tabelStijl,
      startY: y + 2,
      head: [['Datum', 'Tijd', 'Boven', 'Onder', 'Hartslag', 'Aantal', 'Klachten en notities']],
      body: regels,
      columnStyles: {
        0: { cellWidth: 30 }, 1: { cellWidth: 13 },
        2: { halign: 'right', cellWidth: 15 }, 3: { halign: 'right', cellWidth: 15 },
        4: { halign: 'right', cellWidth: 18 }, 5: { halign: 'right', cellWidth: 15 },
      },
    });
    doc.setFont('helvetica', 'normal').setFontSize(9);
    y = doc.lastAutoTable.finalY + 5;
    doc.text('Boven/Onder/Hartslag: gemiddelde van het aantal metingen in de kolom "Aantal".', MARGE, y);
    y += 8;
  }

  // 6. Gewicht
  if (wegingen.length) {
    const gs = gewichtSamenvatting(wegingen);
    if (y > 250) {
      doc.addPage();
      y = MARGE + 5;
    }
    doc.setTextColor(...NACHTBLAUW).setFont('helvetica', 'bold').setFontSize(13);
    doc.text('Gewicht (kg)', MARGE, y);
    doc.setFont('helvetica', 'normal').setFontSize(10);
    doc.text(`Gemiddeld ${formatKg(gs.gem)}, laagst ${formatKg(gs.min)}, hoogst ${formatKg(gs.max)}, verschil eerste en laatste ${gs.verschil > 0 ? '+' : ''}${formatKg(gs.verschil)}.`, MARGE, y + 6);
    doc.autoTable({
      ...tabelStijl,
      startY: y + 9,
      tableWidth: 100,
      head: [['Datum', 'Tijd', 'Gewicht']],
      body: [...wegingen]
        .sort((a, b) => a.datetime.localeCompare(b.datetime))
        .map((w) => [datumKort.format(new Date(w.datetime)), formatTijd(new Date(w.datetime)), formatKg(w.weightKg)]),
      columnStyles: { 2: { halign: 'right' } },
    });
  }

  // Voettekst op elke pagina
  const aantal = doc.getNumberOfPages();
  for (let p = 1; p <= aantal; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(60, 79, 102);
    const h = doc.internal.pageSize.getHeight();
    doc.text(DISCLAIMER, MARGE, h - 10);
    doc.text(`Pagina ${p} van ${aantal}`, breedte - MARGE, h - 10, { align: 'right' });
  }

  return doc.output('blob');
}

/** Legenda onder de grafiek: gekleurde streepjes met uitleg. */
function legenda(doc, y, richtwaarde) {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let x = MARGE;
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...NACHTBLAUW);
  const item = (tekst, teken) => {
    teken(x, y);
    doc.text(tekst, x + 9, y + 1.2);
    x += 9 + doc.getTextWidth(tekst) + 7;
  };
  const streep = (kleur, stippel = false) => (lx, ly) => {
    doc.setDrawColor(...hex(kleur)).setLineWidth(0.8);
    if (stippel) doc.setLineDashPattern([1.5, 1.2], 0);
    doc.line(lx, ly, lx + 7, ly);
    doc.setLineDashPattern([], 0);
  };
  item('Bovendruk', streep(KLEUREN.sys));
  item('Onderdruk', streep(KLEUREN.dia));
  item(`Richtwaarde thuis ${richtwaarde.sys}/${richtwaarde.dia}`, streep(KLEUREN.richtwaarde, true));
  item('Klacht', (lx, ly) => {
    doc.setFillColor(...hex(KLEUREN.klacht));
    doc.triangle(lx + 2, ly + 1.5, lx + 6, ly + 1.5, lx + 4, ly - 1.8, 'F');
  });
}
