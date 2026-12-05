// =============================================================================
// db.js — ALLE opslag van de app loopt via dit bestand.
//
// De data staat in IndexedDB: een database in de browser op het toestel zelf.
// Er gaat niets naar internet. De rest van de app gebruikt alleen de functies
// die hieronder worden ge-export-eerd; wil je later synchroniseren met een
// backend, dan pas je (alleen) dit bestand aan.
//
// Twee "tabellen" (object stores):
//   entries — metingen, losse klachten en wegingen (één record per keer)
//   meta    — losse instellingen, bijv. { key: 'instellingen', value: {...} }
// =============================================================================

const DB_NAAM = 'bloeddruk-logboek';
const DB_VERSIE = 1; // ophogen als je stores of indexen toevoegt (zie onupgradeneeded)
export const SCHEMA_VERSIE = 1; // versie van het formaat van één entry

let dbBelofte = null;

/**
 * Een uniek id voor een nieuwe entry.
 * crypto.randomUUID() bestaat alleen op https of localhost. Test je via wifi op
 * http://<ip-van-pc>:8000, dan maken we het id zelf van willekeurige bytes.
 */
function nieuwId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Opent de database (één keer; daarna wordt dezelfde verbinding hergebruikt). */
function openDb() {
  if (!dbBelofte) {
    dbBelofte = new Promise((resolve, reject) => {
      const verzoek = indexedDB.open(DB_NAAM, DB_VERSIE);
      // Wordt alleen uitgevoerd bij de allereerste keer of na een hogere DB_VERSIE.
      verzoek.onupgradeneeded = () => {
        const db = verzoek.result;
        if (!db.objectStoreNames.contains('entries')) {
          const entries = db.createObjectStore('entries', { keyPath: 'id' });
          entries.createIndex('datetime', 'datetime');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      verzoek.onsuccess = () => resolve(verzoek.result);
      verzoek.onerror = () => reject(verzoek.error);
    });
  }
  return dbBelofte;
}

/** Hulpje: voert één handeling uit op een store en wacht tot die klaar is. */
async function metStore(storeNaam, modus, handeling) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transactie = db.transaction(storeNaam, modus);
    const verzoek = handeling(transactie.objectStore(storeNaam));
    transactie.oncomplete = () => resolve(verzoek?.result);
    transactie.onerror = () => reject(transactie.error);
    transactie.onabort = () => reject(transactie.error);
  });
}

// --- Entries (metingen, klachten, wegingen) ----------------------------------

/** Alle entries, nieuwste eerst. */
export async function alleEntries() {
  const lijst = await metStore('entries', 'readonly', (store) => store.getAll());
  return lijst.sort((a, b) => b.datetime.localeCompare(a.datetime));
}

/** Eén entry op id (of undefined). */
export function haalEntry(id) {
  return metStore('entries', 'readonly', (store) => store.get(id));
}

/**
 * Bewaart een nieuwe of gewijzigde entry. Vult id, createdAt, updatedAt en
 * schemaVersion zelf in. Geeft de bewaarde entry terug.
 */
export async function bewaarEntry(entry) {
  const nu = new Date().toISOString();
  const compleet = {
    source: 'handmatig',
    ...entry,
    id: entry.id ?? nieuwId(),
    createdAt: entry.createdAt ?? nu,
    updatedAt: nu,
    schemaVersion: SCHEMA_VERSIE,
  };
  await metStore('entries', 'readwrite', (store) => store.put(compleet));
  return compleet;
}

/** Bewaart veel entries in één keer, ongewijzigd (gebruikt bij back-up terugzetten). */
export async function bewaarEntriesOngewijzigd(entries) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transactie = db.transaction('entries', 'readwrite');
    const store = transactie.objectStore('entries');
    for (const entry of entries) store.put(entry);
    transactie.oncomplete = () => resolve(entries.length);
    transactie.onerror = () => reject(transactie.error);
  });
}

export function verwijderEntry(id) {
  return metStore('entries', 'readwrite', (store) => store.delete(id));
}

// --- Meta (instellingen e.d.) -------------------------------------------------

export async function haalMeta(key, standaard = null) {
  const rij = await metStore('meta', 'readonly', (store) => store.get(key));
  return rij ? rij.value : standaard;
}

export function bewaarMeta(key, value) {
  return metStore('meta', 'readwrite', (store) => store.put({ key, value }));
}

/** Alle meta-rijen, voor de back-up. */
export function alleMeta() {
  return metStore('meta', 'readonly', (store) => store.getAll());
}
