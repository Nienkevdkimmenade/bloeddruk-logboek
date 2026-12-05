// =============================================================================
// ui.js — herbruikbare schermonderdelen: dialoogvensters, meldingen, iconen.
// =============================================================================

import { esc } from './format.js';

/**
 * Toont een venster en wacht op de keuze van de gebruiker.
 * knoppen: [{ label, waarde, stijl: 'primair' | 'secundair' | 'gevaar' }]
 * Geeft de `waarde` van de gekozen knop terug (of null bij sluiten met 'terug').
 */
export function toonDialoog({ titel, tekst = '', lijst = [], knoppen, soort = 'normaal' }) {
  return new Promise((resolve) => {
    const dialoog = document.createElement('dialog');
    dialoog.className = `dialoog dialoog--${soort}`;
    dialoog.innerHTML = `
      <h2 class="dialoog__titel">${titel}</h2>
      ${tekst ? `<p class="dialoog__tekst">${tekst}</p>` : ''}
      ${lijst.length ? `<ul class="dialoog__lijst">${lijst.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      <div class="dialoog__knoppen">
        ${knoppen.map((k, i) => `<button type="button" class="knop knop--${k.stijl ?? 'secundair'}" data-i="${i}">${esc(k.label)}</button>`).join('')}
      </div>`;

    dialoog.addEventListener('click', (e) => {
      const knop = e.target.closest('button[data-i]');
      if (!knop) return;
      dialoog.close();
      resolve(knoppen[Number(knop.dataset.i)].waarde);
    });
    // Android-terugknop of Esc: sluit zonder keuze.
    dialoog.addEventListener('cancel', () => resolve(null));
    dialoog.addEventListener('close', () => dialoog.remove());

    document.body.append(dialoog);
    dialoog.showModal();
  });
}

/**
 * Venster met één tekstveld. Geeft de ingetypte tekst terug, of null bij annuleren.
 * controleer(tekst) mag een foutmelding (tekst) teruggeven; dan blijft het
 * venster open en staat de melding eronder.
 */
export function vraagTekst({ titel, label, placeholder = '', maxlength = 50, ok = 'Toevoegen', controleer = () => null }) {
  return new Promise((resolve) => {
    const dialoog = document.createElement('dialog');
    dialoog.className = 'dialoog';
    dialoog.innerHTML = `
      <form method="dialog" novalidate>
        <h2 class="dialoog__titel">${titel}</h2>
        <label class="veld">${esc(label)}
          <input name="tekst" autocomplete="off" enterkeyhint="done" maxlength="${maxlength}" placeholder="${esc(placeholder)}" autofocus>
        </label>
        <p class="veldfout" role="alert" hidden></p>
        <div class="dialoog__knoppen">
          <button type="submit" class="knop knop--primair">${esc(ok)}</button>
          <button type="button" class="knop knop--secundair" data-annuleer>Annuleren</button>
        </div>
      </form>`;

    const veld = dialoog.querySelector('input');
    const foutVak = dialoog.querySelector('.veldfout');
    let resultaat = null;

    dialoog.querySelector('form').addEventListener('submit', (e) => {
      const fout = controleer(veld.value);
      if (fout) {
        e.preventDefault(); // venster open laten
        foutVak.textContent = fout;
        foutVak.hidden = false;
        veld.setAttribute('aria-invalid', 'true');
        veld.focus();
        return;
      }
      resultaat = veld.value;
    });
    veld.addEventListener('input', () => {
      foutVak.hidden = true;
      veld.removeAttribute('aria-invalid');
    });
    dialoog.querySelector('[data-annuleer]').addEventListener('click', () => dialoog.close());
    dialoog.addEventListener('close', () => {
      dialoog.remove();
      resolve(resultaat);
    });

    document.body.append(dialoog);
    dialoog.showModal();
  });
}

/** Ja/nee-vraag. Geeft true bij "ja". */
export async function bevestig({ titel, tekst, ja = 'Ja', nee = 'Nee', gevaar = false }) {
  const keuze = await toonDialoog({
    titel,
    tekst,
    knoppen: [
      { label: ja, waarde: true, stijl: gevaar ? 'gevaar' : 'primair' },
      { label: nee, waarde: false, stijl: 'secundair' },
    ],
  });
  return keuze === true;
}

/** Korte melding onderin beeld, verdwijnt vanzelf. */
export function toast(tekst) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = tekst;
  document.body.append(el);
  setTimeout(() => el.classList.add('toast--weg'), 2600);
  setTimeout(() => el.remove(), 3200);
}

// Eenvoudige lijn-iconen (SVG), zodat we geen icoon-bibliotheek nodig hebben.
const PADEN = {
  pijl: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  hart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  lijst: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  grafiek: '<path d="M4 19V5M4 19h16M7 15l4-5 3 3 5-7"/>',
  tandwiel: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  klacht: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>',
  weegschaal: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9.5a4 4 0 0 1 6 0M12 9.5l1.2-1.5"/>',
  terug: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  prullenbak: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
};

/** Geeft een icoon als SVG-tekst. Decoratief, dus verborgen voor schermlezers. */
export function icoon(naam, klasse = 'icoon') {
  return `<svg class="${klasse}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PADEN[naam] ?? ''}</svg>`;
}

/** Pilvormige knop met rond pijl-icoon (zoals in het ontwerp). Geeft HTML-tekst. */
export function pilKnop({ label, href, stijl = 'primair', ikoon = 'pijl', extra = '' }) {
  return `<a class="pil pil--${stijl}" href="${href}" ${extra}>
      <span class="pil__label">${label}</span>
      <span class="pil__rond">${icoon(ikoon)}</span>
    </a>`;
}

/** Sectielabel in de stijl '01 — Wanneer'. */
export function sectieLabel(nummer, tekst) {
  return `<p class="sectielabel"><span>${nummer}</span><span class="sectielabel__lijn"></span>${tekst}</p>`;
}
