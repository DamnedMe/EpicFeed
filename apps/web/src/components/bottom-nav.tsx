import Link from 'next/link';
import { Icon } from '@/features/feed/icons';

/**
 * Barra in basso del design approvato: Feed · Ripasso · Libri · Io (ADR 0015,
 * punto 7). Ripasso (M4) contiene anche l'Esame (ADR 0017); Libri (M7,
 * ADR 0022) è la libreria personale. Senza `active` (durante il caricamento di una pagina)
 * nessuna voce è evidenziata. Solo icone: i nomi delle voci restano per i
 * lettori di schermo (`sr-only`) ma non si vedono, perché su mobile le
 * etichette sotto le icone appesantivano la barra.
 */
export function BottomNav({ active }: { active?: 'feed' | 'review' | 'library' | 'profile' }) {
  return (
    <nav className="ef-nav" aria-label="Sezioni">
      <Link
        href="/"
        className={active === 'feed' ? 'on' : ''}
        aria-current={active === 'feed' ? 'page' : undefined}
      >
        <Icon name="feed" />
        <span className="sr-only">Feed</span>
      </Link>
      <Link
        href="/review"
        className={active === 'review' ? 'on' : ''}
        aria-current={active === 'review' ? 'page' : undefined}
      >
        <Icon name="review" />
        <span className="sr-only">Ripasso</span>
      </Link>
      <Link
        href="/library"
        className={active === 'library' ? 'on' : ''}
        aria-current={active === 'library' ? 'page' : undefined}
      >
        <Icon name="books" />
        <span className="sr-only">Libri</span>
      </Link>
      <Link
        href="/profile"
        className={active === 'profile' ? 'on' : ''}
        aria-current={active === 'profile' ? 'page' : undefined}
      >
        <Icon name="user" />
        <span className="sr-only">Io</span>
      </Link>
    </nav>
  );
}
