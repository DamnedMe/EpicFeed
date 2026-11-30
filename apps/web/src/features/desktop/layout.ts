'use client';

import { useSyncExternalStore } from 'react';
import type { Preferences } from '../feed/storage';
import { preferences, useLocalValue } from '../feed/local-state';

/**
 * Modalità desktop (M9): quando l'app è aperta da un computer passa da sola
 * a un layout per schermi grandi. Conta lo schermo, non il browser: finestra
 * larga e puntatore preciso (mouse o trackpad). Un tablet usato con il dito
 * resta nel layout del telefono. In *Io* la scelta si può forzare.
 */

/** Schermo da computer: finestra larga almeno 1024 px e puntatore preciso. */
export const DESKTOP_QUERY = '(min-width: 1024px) and (pointer: fine)';

/** Finestra abbastanza larga da tenere aperto il pannello della lezione. */
export const WIDE_QUERY = '(min-width: 1280px)';

/**
 * Decide la disposizione dalla scelta in *Io* e dallo schermo.
 *
 * @param choice - Scelta dello studente.
 * @param desktopScreen - `true` se lo schermo risponde a {@link DESKTOP_QUERY}.
 * @returns `true` per il layout desktop.
 */
export function isDesktopLayout(choice: Preferences['layout'], desktopScreen: boolean): boolean {
  if (choice === 'desktop') return true;
  if (choice === 'phone') return false;
  return desktopScreen;
}

/**
 * Dice se il pannello della lezione è aperto: la scelta fatta a mano vale
 * sempre; senza scelta è aperto solo nelle finestre larghe.
 *
 * @param choice - Ultima scelta a mano (`null` se mai fatta).
 * @param wide - `true` se la finestra risponde a {@link WIDE_QUERY}.
 * @returns `true` se il pannello va mostrato aperto.
 */
export function isLessonPanelOpen(choice: boolean | null, wide: boolean): boolean {
  return choice ?? wide;
}

/**
 * Segue una media query. Sul server e al primo render vale `false`, così
 * l'idratazione non cambia; poi React passa al valore vero.
 *
 * @param query - Media query.
 * @returns `true` se la query è soddisfatta.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', listener);
      return () => {
        list.removeEventListener('change', listener);
      };
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * Disposizione attuale, aggiornata se la finestra cambia misura o se cambia
 * la scelta in *Io*.
 *
 * @returns `true` per il layout desktop.
 */
export function useDesktopLayout(): boolean {
  const prefs = useLocalValue(preferences);
  const screen = useMediaQuery(DESKTOP_QUERY);
  return isDesktopLayout(prefs.layout, screen);
}

/**
 * Stato del pannello della lezione e il comando per aprirlo o chiuderlo.
 * La scelta resta sul dispositivo per le volte successive.
 *
 * @returns `[aperto, apri o chiudi]`.
 */
export function useLessonPanel(): readonly [boolean, () => void] {
  const prefs = useLocalValue(preferences);
  const wide = useMediaQuery(WIDE_QUERY);
  const open = isLessonPanelOpen(prefs.lessonPanel, wide);
  const toggle = () => {
    preferences.set((previous) => ({ ...previous, lessonPanel: !open }));
  };
  return [open, toggle] as const;
}
