'use client';

import { useDesktopLayout } from '@/features/desktop/layout';
import { TopNav, type TopNavSection } from '@/features/desktop/top-nav';

/**
 * Barra in alto delle pagine con la cornice `Shell` (Lezioni, Estensione,
 * Claude Desktop), solo in modalità desktop (M9): sul telefono queste pagine
 * tengono la loro intestazione.
 *
 * @param props.active - Sezione aperta, se è una della barra.
 */
export function DesktopTop({ active }: { active?: TopNavSection }) {
  const desktop = useDesktopLayout();
  if (!desktop) return null;
  return active ? <TopNav active={active} /> : <TopNav />;
}
