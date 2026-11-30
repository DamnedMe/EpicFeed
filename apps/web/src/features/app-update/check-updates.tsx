'use client';

import { useState } from 'react';

type Phase = 'idle' | 'checking' | 'reloading';

/** Attesa massima dell'attivazione del nuovo service worker. */
const ACTIVATION_TIMEOUT_MS = 4000;

/**
 * Aspetta che un service worker appena scaricato diventi attivo
 * (`sw.js` chiama `skipWaiting`, quindi di solito basta un attimo).
 *
 * @param worker - Service worker in installazione, se c'è.
 */
function waitForActivation(worker: ServiceWorker | null): Promise<void> {
  if (!worker || worker.state === 'activated') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ACTIVATION_TIMEOUT_MS);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });
}

/**
 * Scarica la versione più recente della web app: chiede al browser di
 * ricontrollare il service worker, scarta le pagine conservate per l'uso
 * offline (i file statici hanno l'impronta nel nome e si rinnovano da soli)
 * e ricarica. Funziona anche senza service worker: in quel caso ricarica e basta.
 */
async function refreshApp(): Promise<void> {
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) {
      await registration.update();
      await waitForActivation(registration.installing ?? registration.waiting);
    }
  }
  if ('caches' in window) {
    for (const key of await caches.keys()) {
      if (key.startsWith('epicfeed-shell-')) await caches.delete(key);
    }
  }
  window.location.reload();
}

/** Voce *Verifica aggiornamenti* in cima a *Io*. */
export function CheckUpdates() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState(false);

  const run = async () => {
    setPhase('checking');
    setError(false);
    try {
      await refreshApp();
      setPhase('reloading');
    } catch {
      // Senza rete l'aggiornamento non arriva: si resta sulla versione attuale.
      setPhase('idle');
      setError(true);
    }
  };

  const label =
    phase === 'checking'
      ? 'Controllo in corso…'
      : phase === 'reloading'
        ? 'Ricarico l’app…'
        : 'Verifica aggiornamenti';
  return (
    <button
      type="button"
      className="ef-row-link"
      disabled={phase !== 'idle'}
      aria-live="polite"
      onClick={() => {
        void run();
      }}
    >
      <span>
        {label}
        <small className="ef-row-note">
          {error
            ? 'Non riesco a controllare: serve la connessione'
            : 'Scarica l’ultima versione e ricarica'}
        </small>
      </span>
      <small>↻</small>
    </button>
  );
}
