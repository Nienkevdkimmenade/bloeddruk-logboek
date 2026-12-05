// =============================================================================
// screens/overzicht.js — lijst van alles wat is ingevoerd, nieuwste bovenaan,
// gegroepeerd per dag. Tikken op een regel opent hem om te bewerken/verwijderen.
// =============================================================================

import { alleEntries } from '../db.js';
import { instellingen } from '../settings.js';
import { gemiddeldeReadings } from '../stats.js';
import { klachtLabel, echteKlachten } from '../klachten.js';
import { dagLabel, formatTijd, formatKg, esc } from '../format.js';
import { sectieLabel, icoon } from '../ui.js';

export async function render(el) {
  let entries = await alleEntries();
  if (!instellingen().gewichtAan) entries = entries.filter((e) => e.type !== 'gewicht');

  if (entries.length === 0) {
    el.innerHTML = `
      ${sectieLabel('01', 'Overzicht')}
      <h1 class="kop">Uw <em>overzicht</em></h1>
      <section class="kaart kaart--zacht">
        <h2 class="kaart__titel">Nog niets ingevoerd</h2>
        <p>Tik onderaan op <strong>Invoeren</strong> om te beginnen.</p>
      </section>`;
    return;
  }

  // Groepeer per dag (de lijst is al gesorteerd: nieuwste eerst).
  const groepen = [];
  for (const entry of entries) {
    const label = dagLabel(new Date(entry.datetime));
    const laatsteGroep = groepen[groepen.length - 1];
    if (laatsteGroep && laatsteGroep.label === label) laatsteGroep.items.push(entry);
    else groepen.push({ label, items: [entry] });
  }

  el.innerHTML = `
    ${sectieLabel('01', 'Overzicht')}
    <h1 class="kop">Uw <em>overzicht</em></h1>
    <p class="hint">Tik op een regel om hem te bekijken, te wijzigen of te verwijderen.</p>
    ${groepen
      .map(
        (g) => `<section class="daggroep">
          <h2 class="daggroep__kop">${esc(g.label)}</h2>
          <ul class="regels">${g.items.map(regel).join('')}</ul>
        </section>`
      )
      .join('')}`;
}

function regel(entry) {
  const tijd = formatTijd(new Date(entry.datetime));
  const klachten = echteKlachten(entry.complaints).map(klachtLabel);
  if (entry.complaintText) klachten.push(entry.complaintText);

  let waarde;
  let sub = '';
  if (entry.type === 'meting') {
    const g = gemiddeldeReadings(entry.readings);
    waarde = `${g.sys}/${g.dia}`;
    sub = `hartslag ${g.pulse}${entry.readings.length > 1 ? ` · ${entry.readings.length} metingen` : ''}`;
  } else if (entry.type === 'gewicht') {
    waarde = `${formatKg(entry.weightKg)} kg`;
  } else {
    waarde = 'Klacht';
  }

  return `<li>
      <a class="regel regel--${entry.type}" href="#${entry.type}/${encodeURIComponent(entry.id)}">
        <span class="regel__tijd">${tijd}</span>
        <span class="regel__inhoud">
          <span class="regel__waarde">${esc(waarde)}</span>
          ${sub ? `<span class="regel__sub">${esc(sub)}</span>` : ''}
          ${klachten.length ? `<span class="regel__klachten">${klachten.map((k) => `<span class="minichip">${esc(k)}</span>`).join('')}</span>` : ''}
          ${entry.note ? `<span class="regel__notitie">${esc(entry.note)}</span>` : ''}
        </span>
        <span class="regel__pijl">${icoon('pijl')}</span>
      </a>
    </li>`;
}
