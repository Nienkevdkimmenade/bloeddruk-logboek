// =============================================================================
// stats.js — rekenwerk op metingen (gemiddelden e.d.).
//
// Alleen "pure" functies: geen scherm, geen database. Daardoor zijn ze in Node
// te testen (zie tests/stats.test.js). In stap 2 komen hier de trendberekeningen
// bij (periodefilter, min/max, ochtend/avond).
// =============================================================================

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
