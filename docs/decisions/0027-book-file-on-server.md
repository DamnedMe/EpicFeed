# ADR 0027: File del libro sul server finché Claude Desktop non l'ha elaborato

- Stato: accettata
- Data: 03/12/2026
- Modifica: [ADR 0022](0022-books-m7.md), scelta 1 («sul server arrivano solo la scheda, la copertina e l'impronta, mai il file»)

## Contesto
Un libro aggiunto dall'app sul telefono compariva in Claude Desktop, ma `leggi_capitolo` non poteva elaborarlo: il server MCP legge il testo solo da un file sul PC, ritrovato dall'impronta, e il file era rimasto sul telefono. Aggiungere un libro dal telefono serviva solo a metterlo in lista.

## Decisione
1. **L'app carica il file** dopo *Crea il feed*, e dalla scheda del libro con **Carica il file** finché ci sono capitoli da elaborare (per i libri aggiunti prima). Nella scheda il file scelto deve avere la stessa dimensione e la stessa impronta del libro.
2. **Dove sta**: nella tabella privata `book_file_parts` (migrazioni `0025`, `0026`), in parti da 4 MB, perché ogni richiesta alle funzioni Vercel resta sotto 4,5 MB. RLS in sola lettura per il proprietario, scritture solo dall'API. Come per le copertine, una tabella evita un servizio in più (bucket di Storage e chiave di servizio sul server).
3. **Limite**: 50 MB per file sul server (13 parti). Oltre, il libro si aggiunge come prima e il file va tenuto sul PC.
4. **Caricamento**: `PUT /api/books/{id}/file/{parte}` per ogni parte (dimensione esatta controllata dal dominio, la parte 0 ricomincia da capo), poi `POST /api/books/{id}/file` controlla numero di parti e dimensione totale e segna `books.file_uploaded_at`. Prima di quel momento il file non si legge.
5. **Claude Desktop**: `leggi_capitolo` cerca il file sul PC come prima; se non lo trova e il libro ha `fileOnServer`, scarica le parti da `GET /api/generation/books/{id}/file/{parte}` con il token "genera", controlla dimensione e SHA-256 e lo salva in `Documenti\EpicFeed\Libri`, così resta sul PC per una nuova elaborazione. Serve il server MCP **0.6.0**.
6. **Cancellazione**: quando l'ultimo capitolo incluso diventa pronto, `SaveChapterFeed` cancella le parti e azzera `file_uploaded_at`. Eliminare il libro cancella tutto (chiave esterna in cascata).

## Conseguenze
- Un libro aggiunto dal telefono si elabora con «elabora i miei libri di EpicFeed» senza copiare nulla a mano.
- Il server conserva il file del libro solo durante l'elaborazione; poi restano scheda, copertina e feed, come prima. Un libro con un capitolo non riuscito tiene la copia finché il capitolo non viene elaborato o il libro eliminato.
- Le parti occupano spazio nel database solo per pochi giorni: con il limite di 50 MB il piano gratuito di Supabase regge.
- I libri importati dal PC con `importa_libro` non passano dal server.
