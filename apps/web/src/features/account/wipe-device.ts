import { FEED_COPY_COOKIE, SYNC_KEY_COOKIE, setDeviceFlag } from '../device-flags';

/** Database IndexedDB dell'app (progressi, chiave della sincronizzazione, assistente). */
const KNOWN_DATABASES = ['epicfeed-progress', 'epicfeed-sync', 'epicfeed-assistant'];

/**
 * Cancella tutto ciò che EpicFeed tiene sul dispositivo: database IndexedDB,
 * preferenze e copie in `localStorage`/`sessionStorage`, cache del service
 * worker e cookie-segnale. Si usa dopo la cancellazione dell'account. Ogni
 * passo è indipendente: se uno fallisce gli altri vanno avanti.
 */
export async function wipeDevice(): Promise<void> {
  const names = new Set(KNOWN_DATABASES);
  try {
    // `databases()` manca su alcuni browser: allora bastano i nomi noti.
    for (const db of await indexedDB.databases()) if (db.name) names.add(db.name);
  } catch {
    /* nomi noti */
  }
  await Promise.all([...names].map((name) => deleteDatabase(name)));
  for (const storage of [localStorage, sessionStorage]) {
    try {
      storage.clear();
    } catch {
      /* archivio non disponibile */
    }
  }
  try {
    for (const key of await caches.keys()) await caches.delete(key);
  } catch {
    /* cache non disponibili */
  }
  setDeviceFlag(FEED_COPY_COOKIE, false);
  setDeviceFlag(SYNC_KEY_COOKIE, false);
}

/** Cancella un database IndexedDB; si risolve anche se è bloccato o assente. */
function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => {
        resolve();
      };
      request.onerror = () => {
        resolve();
      };
      request.onblocked = () => {
        resolve();
      };
    } catch {
      resolve();
    }
  });
}
