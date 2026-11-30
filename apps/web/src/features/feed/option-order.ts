/**
 * Ordine in cui mostrare le opzioni di una domanda a scelta multipla.
 *
 * Le domande generate tendono a mettere la risposta giusta sempre nelle
 * stesse posizioni: l'app le mescola, sempre nello stesso modo per la stessa
 * domanda (seme = chiave della domanda), così l'ordine non cambia tra una
 * visita e l'altra e tastiera e tocco restano d'accordo. Gli indici salvati
 * (risposte, correzioni) restano quelli originali: cambia solo la posizione
 * sullo schermo. Con due opzioni (vero/falso) l'ordine resta quello naturale.
 *
 * @param seed - Chiave stabile della domanda.
 * @param count - Numero di opzioni.
 * @returns Gli indici originali nell'ordine in cui mostrarli.
 */
export function optionOrder(seed: string, count: number): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  if (count <= 2) return order;
  const random = mulberry32(fnv1a(seed));
  // Fisher-Yates con il generatore deterministico.
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  return order;
}

/** Impronta FNV-1a a 32 bit di una stringa: il seme del generatore. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Generatore pseudo-casuale piccolo e deterministico (mulberry32). */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
