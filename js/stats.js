// =============================================================================
// stats.js — rekenwerk op metingen: gemiddelden, periodes, ochtend/avond.
//
// Alleen "pure" functies: geen scherm, geen database. Daardoor zijn ze in Node
// te testen (zie tests/stats.test.js), net als functies in R los van een app.
//
// Afspraak: één METING = één meetmoment (sessie) met 1-3 metingen. Voor de
// grafiek en de statistieken gebruiken we het gemiddelde per meetmoment.
// =============================================================================

// Welke periodes kun je kiezen op het Trends-scherm? (dagen: null = alles)
export const PERIODES = [
  { code: '7', label: '7 dagen', dagen: 7 },
  { code: '30', label: '30 dagen', dagen: 30 },
  { code: '90', label: '90 dagen', dagen: 90 },
  { code: 'alles', label: 'Alles', dagen: null },
];

// Grenzen voor ochtend en avond (uur van de dag, lokale tijd).
// Metingen tussen 12:00 en 18:00 tellen bij geen van beide.
export const OCHTEND_TOT = 12; // ochtend = vóór 12:00
export const AVOND_VANAF = 18; // avond   = vanaf 18:00

const DAG_MS = 24 * 60 * 60 * 1000;

/**
 * Gemiddelde van de 1-3 metingen in één sessie, afgerond op hele getallen.
 * readings: [{ sys, dia, pulse }, ...]
 * Geeft null terug als er geen metingen zijn.
 */
export function gemiddeldeReadings(readings) {
  if (!readings || readings.length === 0) return null;
  const gem = (veld) => Math.round(readings.reduce((som, r) => som + r[veld], 0) / readings.length);
  return { sys: gem('sys'), dia: gem('dia'), pulse: gem('pulse') };
}

/**
 * Houdt alleen entries over die binnen de laatste `dagen` dagen vallen.
 * dagen = null → alles. "7 dagen" = vanaf nu min 7×24 uur.
 */
export function filterPeriode(entries, dagen, nu = new Date()) {
  if (dagen == null) return entries;
  const vanaf = nu.getTime() - dagen * DAG_MS;
  return entries.filter((e) => new Date(e.datetime).getTime() >= vanaf);
}

/** 'ochtend', 'middag' of 'avond' voor een tijdstip. */
export function dagdeel(datum) {
  const uur = datum.getHours();
  if (uur < OCHTEND_TOT) return 'ochtend';
  if (uur >= AVOND_VANAF) return 'avond';
  return 'middag';
}

/**
 * Gemiddelde, laagste en hoogste waarde over een reeks meetmomenten.
 * metingen: entries van type 'meting'. Elk meetmoment telt één keer mee
 * (met het gemiddelde van zijn 1-3 metingen).
 * Geeft null als er geen metingen zijn.
 */
export function samenvatting(metingen) {
  const punten = metingen.map((m) => gemiddeldeReadings(m.readings)).filter(Boolean);
  if (punten.length === 0) return null;
  const velden = ['sys', 'dia', 'pulse'];
  const gem = {};
  const min = {};
  const max = {};
  for (const v of velden) {
    const waarden = punten.map((p) => p[v]);
    gem[v] = Math.round(waarden.reduce((a, b) => a + b, 0) / waarden.length);
    min[v] = Math.min(...waarden);
    max[v] = Math.max(...waarden);
  }
  return { aantal: punten.length, gem, min, max };
}

/**
 * Vergelijkt ochtend- en avondmetingen.
 * Geeft { ochtend, avond, verschil } — verschil = avond min ochtend, of null
 * als één van beide ontbreekt.
 */
export function ochtendAvond(metingen) {
  const ochtend = samenvatting(metingen.filter((m) => dagdeel(new Date(m.datetime)) === 'ochtend'));
  const avond = samenvatting(metingen.filter((m) => dagdeel(new Date(m.datetime)) === 'avond'));
  const verschil =
    ochtend && avond
      ? {
          sys: avond.gem.sys - ochtend.gem.sys,
          dia: avond.gem.dia - ochtend.gem.dia,
          pulse: avond.gem.pulse - ochtend.gem.pulse,
        }
      : null;
  return { ochtend, avond, verschil };
}

/** Punten voor de bloeddrukgrafiek, oudste eerst: [{ t (ms), sys, dia, pulse, aantal }]. */
export function grafiekPunten(metingen) {
  return metingen
    .map((m) => ({ t: new Date(m.datetime).getTime(), aantal: m.readings.length, ...gemiddeldeReadings(m.readings) }))
    .sort((a, b) => a.t - b.t);
}

/** Hoe vaak kwam elke klacht voor? Geeft [{ code, aantal }], meest voorkomend eerst. */
export function klachtTelling(entries, negeer = ['geen']) {
  const teller = new Map();
  for (const e of entries) {
    for (const code of e.complaints ?? []) {
      if (negeer.includes(code)) continue;
      teller.set(code, (teller.get(code) ?? 0) + 1);
    }
  }
  return [...teller.entries()].map(([code, aantal]) => ({ code, aantal })).sort((a, b) => b.aantal - a.aantal);
}

/**
 * Samenvatting van wegingen: gemiddelde, min, max en het verschil tussen de
 * eerste en de laatste weging in de periode (op 0,1 kg afgerond).
 */
export function gewichtSamenvatting(wegingen) {
  if (wegingen.length === 0) return null;
  const opVolgorde = [...wegingen].sort((a, b) => a.datetime.localeCompare(b.datetime));
  const kgs = opVolgorde.map((w) => w.weightKg);
  const rond = (x) => Math.round(x * 10) / 10;
  return {
    aantal: kgs.length,
    gem: rond(kgs.reduce((a, b) => a + b, 0) / kgs.length),
    min: Math.min(...kgs),
    max: Math.max(...kgs),
    eerste: kgs[0],
    laatste: kgs[kgs.length - 1],
    verschil: rond(kgs[kgs.length - 1] - kgs[0]),
  };
}

// --- Klachten en metingen ------------------------------------------------------------

// Een losse klacht telt mee bij een meting als ze binnen zoveel tijd van elkaar liggen.
export const KLACHT_KOPPEL_UREN = 2;

/**
 * Welke bloeddruk en hartslag horen bij welke klacht?
 * Per klacht: hoe vaak genoteerd (`keer`, alle entries) en het gemiddelde van de
 * metingen waarbij die klacht hoorde (`metingen` = samenvatting of null).
 * Een klacht hoort bij een meting als hij bij de meting is aangevinkt, of als
 * losse klacht binnen KLACHT_KOPPEL_UREN van de meting is genoteerd.
 * Geeft { perKlacht: [...] (vaakst eerst), zonder: samenvatting van metingen zonder klacht }.
 *
 * Let op: dit laat alleen zien wat er SAMEN voorkwam, niet wat de oorzaak is.
 */
export function klachtVerband(entries, negeer = ['geen']) {
  const echt = (e) => (e.complaints ?? []).filter((c) => !negeer.includes(c));
  const metingen = entries.filter((e) => e.type === 'meting');
  const losse = entries.filter((e) => e.type === 'klacht');
  const marge = KLACHT_KOPPEL_UREN * 60 * 60 * 1000;

  // Per meting: alle klachten die erbij horen.
  const klachtenBij = new Map(
    metingen.map((m) => {
      const t = Date.parse(m.datetime);
      const set = new Set(echt(m));
      for (const k of losse) if (Math.abs(Date.parse(k.datetime) - t) <= marge) echt(k).forEach((c) => set.add(c));
      return [m, set];
    })
  );

  const perKlacht = klachtTelling(entries, negeer).map(({ code, aantal }) => ({
    code,
    keer: aantal,
    metingen: samenvatting(metingen.filter((m) => klachtenBij.get(m).has(code))),
  }));
  const zonder = samenvatting(metingen.filter((m) => klachtenBij.get(m).size === 0));
  return { perKlacht, zonder };
}

/**
 * Hoeveel meetmomenten lagen op of boven de richtwaarde (boven ≥ sys OF onder ≥ dia)?
 * Geeft { aantal, totaal }.
 */
export function opOfBovenRichtwaarde(metingen, richtwaarde) {
  const punten = metingen.map((m) => gemiddeldeReadings(m.readings)).filter(Boolean);
  return {
    aantal: punten.filter((p) => p.sys >= richtwaarde.sys || p.dia >= richtwaarde.dia).length,
    totaal: punten.length,
  };
}
