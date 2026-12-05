// =============================================================================
// screens/trends.js — grafiek en statistieken. Wordt gebouwd in stap 2.
// =============================================================================

import { sectieLabel } from '../ui.js';

export async function render(el) {
  el.innerHTML = `
    ${sectieLabel('01', 'Trends')}
    <h1 class="kop">Uw <em>trends</em></h1>
    <section class="kaart kaart--zacht">
      <h2 class="kaart__titel">Binnenkort</h2>
      <p>Hier komt de grafiek van uw bloeddruk, hartslag en klachten.</p>
    </section>`;
}
