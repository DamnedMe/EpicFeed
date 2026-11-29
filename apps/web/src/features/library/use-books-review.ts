'use client';

import { useEffect, useState } from 'react';
import type { ReviewCatalog } from '../review/catalog';
import { buildBooksReviewCatalog } from './review-catalog';
import { loadBookReviewSources } from './review-sources';

/**
 * Catalogo del Ripasso dei libri, scaricato solo quando serve (filtro
 * *Libri* scelto).
 *
 * @param bookIds - Libri studiati, oppure `null` se il filtro non è attivo.
 * @returns Il catalogo, oppure `null` finché arriva.
 */
export function useBooksReview(bookIds: readonly string[] | null): ReviewCatalog | null {
  const [loaded, setLoaded] = useState<{ key: string; catalog: ReviewCatalog } | null>(null);
  // Una chiave stabile: lo stesso elenco di libri non riscarica niente.
  const key = bookIds ? [...bookIds].sort().join(',') : null;

  useEffect(() => {
    if (key === null) return;
    let active = true;
    void loadBookReviewSources(key ? key.split(',') : []).then((sources) => {
      if (active) setLoaded({ key, catalog: buildBooksReviewCatalog(sources) });
    });
    return () => {
      active = false;
    };
  }, [key]);

  return loaded && loaded.key === key ? loaded.catalog : null;
}
