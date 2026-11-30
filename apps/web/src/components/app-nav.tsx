'use client';

import { BottomNav } from './bottom-nav';
import { useDesktopLayout } from '@/features/desktop/layout';
import { TopNav } from '@/features/desktop/top-nav';

type Section = 'feed' | 'review' | 'library' | 'profile';

/**
 * Navigazione tra le sezioni: la barra in basso sul telefono, la barra in
 * alto con i nomi delle sezioni in modalità desktop (M9). Sul server e al
 * primo render è sempre la barra del telefono, poi React passa a quella
 * giusta per lo schermo.
 *
 * @param props.active - Sezione aperta (nessuna durante il caricamento).
 */
export function AppNav({ active }: { active?: Section }) {
  const desktop = useDesktopLayout();
  if (!desktop) return active ? <BottomNav active={active} /> : <BottomNav />;
  return active ? <TopNav active={active} /> : <TopNav />;
}
