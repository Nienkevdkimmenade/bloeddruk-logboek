// =============================================================================
// format.js — datums, tijden en getallen netjes in het Nederlands tonen.
// Pure functies, getest in tests/format.test.js.
// =============================================================================

const getalOpmaak = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const tijdOpmaak = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit' });
const datumLangOpmaak = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
const datumKortOpmaak = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
const datumMetJaarOpmaak = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });

/** 72.5 → '72,5' */
export function formatKg(kg) {
  return getalOpmaak.format(kg);
}

/** Date → '08:05' */
export function formatTijd(datum) {
  return tijdOpmaak.format(datum);
}

/** Date → 'dinsdag 3 december' */
export function formatDatumLang(datum) {
  return datumLangOpmaak.format(datum);
}

/** Zelfde kalenderdag? (in de tijdzone van het toestel) */
export function zelfdeDag(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 'Vandaag', 'Gisteren', 'di 3 dec.' of — in een ander jaar — '3 dec. 2025'. */
export function dagLabel(datum, nu = new Date()) {
  if (zelfdeDag(datum, nu)) return 'Vandaag';
  const gisteren = new Date(nu);
  gisteren.setDate(nu.getDate() - 1);
  if (zelfdeDag(datum, gisteren)) return 'Gisteren';
  if (datum.getFullYear() !== nu.getFullYear()) return datumMetJaarOpmaak.format(datum);
  return datumKortOpmaak.format(datum);
}

/** 'Vandaag om 08:05', 'Gisteren om 21:30', ... */
export function wanneerTekst(datum, nu = new Date()) {
  return `${dagLabel(datum, nu)} om ${formatTijd(datum)}`;
}

/** Groet bij het tijdstip van de dag. */
export function groet(nu = new Date()) {
  const uur = nu.getHours();
  if (uur >= 6 && uur < 12) return 'Goedemorgen';
  if (uur >= 12 && uur < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

// --- Omzetten van/naar <input type="date"> en <input type="time"> -----------
// Die velden werken met tekst als '2026-12-05' en '08:05' in LOKALE tijd.

const tweeCijfers = (n) => String(n).padStart(2, '0');

export function naarDatumInput(datum) {
  return `${datum.getFullYear()}-${tweeCijfers(datum.getMonth() + 1)}-${tweeCijfers(datum.getDate())}`;
}

export function naarTijdInput(datum) {
  return `${tweeCijfers(datum.getHours())}:${tweeCijfers(datum.getMinutes())}`;
}

/** '2026-12-05' + '08:05' → Date (lokale tijd). Ongeldig → Invalid Date. */
export function uitInputs(datumTekst, tijdTekst) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datumTekst || '');
  const t = /^(\d{2}):(\d{2})/.exec(tijdTekst || '');
  if (!d || !t) return new Date(NaN);
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
}

/**
 * Maakt tekst geschikt voor de PDF. Het standaardlettertype van de PDF kent
 * alleen West-Europese tekens (é, ë, ü, €, ...). Andere tekens, zoals emoji,
 * worden een vraagteken in plaats van onleesbare tekens.
 */
const PDF_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
export function pdfTekst(tekst) {
  return [...String(tekst ?? '')]
    .map((t) => {
      const c = t.codePointAt(0);
      if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || PDF_EXTRA.includes(t)) return t;
      if (t === '\n' || t === '\r' || t === '\t') return ' ';
      return '?';
    })
    .join('');
}

/** Maakt tekst veilig om in HTML te zetten (bijv. een notitie van je moeder). */
export function esc(tekst) {
  return String(tekst ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
