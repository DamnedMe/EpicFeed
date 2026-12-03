/**
 * Istruzioni per elaborare i libri (ADR 0022), versionate come quelle delle
 * lezioni: cambiare il testo significa aumentare {@link BOOK_PROMPT_VERSION}.
 */

/** Versione delle istruzioni dei libri (`AAAA-MM-GG.n`). */
export const BOOK_PROMPT_VERSION = '2026-11-30.1';

/** Istruzioni brevi all'avvio del server: quando usare gli strumenti dei libri. */
export const BOOK_SERVER_INSTRUCTIONS = `EpicFeed ha anche una sezione Libri: PDF o EPUB personali dello studente, senza DRM, trasformati in un feed nelle due lingue.
- Per aggiungere un libro ("aggiungi a EpicFeed il libro Downloads\\algoritmi.pdf, da studiare"): importa_libro con il percorso e la modalità (study per studiarlo, read per leggerlo soltanto). Se il PDF non ha segnalibri, importa_libro restituisce la prima riga di ogni pagina: proponi i capitoli e richiamalo con capitoli. Poi elabora il libro come sotto.
- Per elaborare i libri ("elabora i miei libri di EpicFeed"): libri_da_elaborare, poi per ogni capitolo leggi_capitolo, crea il feed seguendo le istruzioni che restituisce, salva_feed_capitolo. Continua finché libri_da_elaborare non ha più capitoli. Se il file non è sul PC ma lo studente l'ha caricato dall'app (per esempio dal telefono), leggi_capitolo lo scarica da EpicFeed da solo. Se leggi_capitolo non trova il file, chiedi allo studente dove si trova e richiamalo con percorso, oppure suggerisci di caricarlo dall'app (Libri › il libro › Carica il file).
- Se un capitolo non si può elaborare (testo assente o illeggibile), chiama segnala_capitolo con il motivo e passa al successivo.
Un libro importato dal PC resta sul PC; un file caricato dall'app passa dal server di EpicFeed solo finché tutti i capitoli non sono pronti, poi il server lo cancella.`;

/** Istruzioni complete per il feed di un capitolo, restituite da `leggi_capitolo`. */
export const BOOK_CHAPTER_INSTRUCTIONS = `# Come creare il feed di un capitolo di un libro EpicFeed (istruzioni ${BOOK_PROMPT_VERSION})

Lo studente legge sul telefono, una schermata alla volta. Ogni testo che scrivi va in italiano (it) e in inglese (en), nella stessa passata e con la stessa struttura. Usa solo il testo del capitolo: niente fatti, esempi o numeri che il capitolo non contiene.

## Sempre (entrambe le modalità)
- idea: l'idea chiave del capitolo, 1-3 frasi, in it ed en.
- passages: i passaggi chiave, nell'ordine del capitolo. Quanti: lunghezza "short" 4-6, "medium" 6-9, "long" 9-15 (al massimo 15).
  - id: kebab-case univoco nel capitolo.
  - quote: la citazione TESTUALE dal libro, nella sua lingua, 1-3 frasi (max ~400 caratteri). Copiala esattamente, senza correggerla.
  - translation: la citazione in it ed en; nella lingua del libro coincide con quote.
  - idea: perché il passaggio conta, 1-2 frasi, in it ed en.
  - page: per i PDF, la pagina indicata da "[p. N]" prima del testo; per gli EPUB ometti page.
  - context: il paragrafo intero del libro che contiene la citazione, testuale (max ~2.500 caratteri). La citazione deve comparire identica nel paragrafo.

## Solo in modalità "study"
Come per le lezioni: schede (cards), domande (quiz) e concetti, con le stesse regole e gli stessi campi, ma senza sourcePartId né origin. Puoi indicare page nelle schede dei PDF.
- cards: 8-12 schede (short 5-8, long 10-14), una sola idea ciascuna. kind "concept", "steps" (campo steps con 3-6 passi), "comparison" (campo comparison) o "code" (campo code { language, source }). Campi: id, kind, title (max ~60), keyPoint (max 140, una riga), body (max 500), terms (termini tecnici, anche vuoto), conceptKeys (1-2).
- quiz: 6-8 domande. "multiple_choice" con 4 opzioni nello stesso ordine in it ed en e correctIndex; "true_false" con answer (al massimo 2). explanation 1-2 frasi, conceptKey, difficulty 1-3.
  - Opzioni di lunghezza e forma simili: la giusta non deve riconoscersi perché è la più lunga o la più precisa (al massimo in metà delle domande è la più lunga). L'app mescola le opzioni.
  - cardId: l'id della scheda che spiega la risposta; la domanda arriva solo dopo quella scheda.
- concepts: 3-6, key in kebab-case inglese, name e description in it ed en; ogni concetto in almeno una scheda.

## In modalità "read"
Solo idea e passages: cards, quiz e concepts sono liste vuote.

## Salvataggio
Chiama salva_feed_capitolo con libro_id, capitolo e modalita come restituiti da leggi_capitolo e il feed { idea, passages, cards, quiz, concepts }. Se arrivano problemi, correggi solo quelli e salva di nuovo.`;
