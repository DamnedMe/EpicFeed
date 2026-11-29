import type { BookFormat } from '@epicfeed/library';
import { typographicCover } from '@epicfeed/library';

/**
 * Copertina di un libro: l'immagine salvata (prima pagina del PDF, copertina
 * dell'EPUB o scelta dallo studente) oppure quella tipografica, con il titolo
 * su un fondo che dipende dal titolo stesso (ADR 0005).
 */
export function BookCover({
  title,
  format,
  src,
  detail,
  badge,
  size = 'grid',
}: {
  title: string;
  format: BookFormat;
  /** Indirizzo dell'immagine, oppure `null` per la copertina tipografica. */
  src: string | null;
  /** Riga in basso, es. «PDF · 312 P.». */
  detail?: string;
  /** Etichetta in alto a destra, es. «studio». */
  badge?: string;
  size?: 'grid' | 'small' | 'mini' | 'tiny';
}) {
  const colors = typographicCover(title);
  return (
    <div
      className={`ef-cover ef-cover-${size}`}
      style={src ? undefined : { background: colors.background, color: colors.foreground }}
    >
      {src ? (
        // Copertina personale dietro la sessione: niente ottimizzazione di next/image.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="ef-cover-title">{title}</span>
      )}
      {badge ? <span className="ef-cover-badge">{badge}</span> : null}
      {size === 'grid' && !src ? (
        <span className="ef-cover-detail">{detail ?? format.toUpperCase()}</span>
      ) : null}
    </div>
  );
}
