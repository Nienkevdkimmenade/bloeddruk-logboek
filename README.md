# Mijn bloeddruk — logboek-app

Een eenvoudige app (PWA) om bloeddruk, hartslag, klachten en eventueel gewicht bij te houden.
Alle gegevens blijven op het toestel. Er is geen server, geen account en geen login.

> Dit is een logboek, geen medisch hulpmiddel.

## Lokaal draaien

Je hebt alleen Node.js nodig (al geïnstalleerd). Er hoeven geen pakketten geïnstalleerd te worden.

```
npm start        # start de app op http://localhost:8000
npm test         # draait de tests van validatie en rekenwerk
```

Open http://localhost:8000 in Chrome. Met F12 en het telefoon-icoon (Ctrl+Shift+M) zie je de app op telefoonformaat.

## Waar zit wat?

| Bestand | Wat het doet |
|---|---|
| `index.html` | De schil: kopbalk, plek voor de schermen en de tabbalk |
| `css/style.css` | De vormgeving. Kleuren staan bovenaan als variabelen. |
| `js/app.js` | Navigatie tussen de schermen (via `#...` in het adres) |
| `js/db.js` | **Alle** opslag (IndexedDB op het toestel) |
| `js/validation.js` | Controle van invoer: grenzen, foutmeldingen en de verwijzing naar huisarts/112 |
| `js/stats.js` | Rekenwerk (gemiddelden) |
| `js/klachten.js` | De lijst met snelkeuze-klachten |
| `js/settings.js` | Lettergrootte en gewicht aan/uit |
| `js/screens/*.js` | De schermen: start, formulier, overzicht, trends, instellingen |
| `sw.js` | Maakt de app installeerbaar en offline bruikbaar |
| `vendor/` | Meegeleverde lettertypen en bibliotheken (met licenties) |
| `tests/` | Tests, met de ingebouwde test-runner van Node |

_Online zetten (GitHub Pages via GitHub Desktop) en de app op de telefoon installeren: volgt in stap 4._
