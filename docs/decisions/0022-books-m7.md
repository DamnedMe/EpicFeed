# ADR 0022: Libri (M7)

- Stato: accettata
- Data: 29/11/2026
- Decisa da: Damian (scelte una alla volta sulla proposta, 29/11)
- Completa: [ADR 0005](0005-books-section.md) (sezione Libri), [ADR 0011](0011-bilingual-study-it-en.md) (studio IT+EN), [ADR 0018](0018-encrypted-progress-sync.md) (progressi cifrati), [ADR 0021](0021-study-assistant-m6.md) (assistente)

## Contesto
L'ADR 0005 fissa la direzione: PDF o EPUB senza DRM, modalità *Studiare* o *Solo leggere*, catalogo personale con copertine, trasformazione con Claude Desktop, feed in un'area privata del server. Il mockup della libreria è approvato. Restavano quattro scelte che cambiano l'uso della sezione.

## Decisione

### 1. Un libro si aggiunge dall'app o da Claude Desktop (scelta C)
- **Dall'app sul PC**: il foglio *Nuovo libro* (dal 03/12/2026 l'app carica anche il file, vedi [ADR 0027](0027-book-file-on-server.md)) del mockup. Il browser legge in locale titolo, pagine, capitoli e copertina e calcola lo SHA-256 del file; sul server arrivano solo la scheda del libro, la copertina e l'impronta, mai il file. In Claude Desktop «elabora i miei libri di EpicFeed»: il server MCP ritrova il file con la stessa impronta in `Documenti\EpicFeed\Libri` o in Download e, se non c'è, chiede dov'è.
- **Da Claude Desktop**: «aggiungi a EpicFeed il libro Downloads\algoritmi.pdf, da studiare». Il server MCP legge il file, crea il libro e lo elabora.
- Le due strade usano lo stesso strumento `importa_libro`. Dal telefono il pulsante + spiega come aggiungere il libro dal PC.

### 2. Feed dei libri sempre in italiano e in inglese (scelta A)
Come le lezioni: ogni testo è una coppia `{ it, en }` generata nella stessa passata e il pulsante della lingua funziona ovunque. Le citazioni restano nella lingua del libro: il testo originale è salvato a parte e la coppia ne contiene la traduzione.

### 3. I libri si studiano dentro Libri (scelta A)
Si apre il libro dalla libreria e si scorre il suo feed, con le stesse schede a battute, quiz e serie del feed delle lezioni. Il Feed principale resta sulle lezioni Epicode. I concetti sbagliati dei libri entrano nel Ripasso, filtrabile per *Epicode* o *Libri*.

### 4. Pagina mostra riferimento e contesto (scelta A)
Nel lettore *Pagina* apre un pannello con capitolo, pagina (PDF) e il paragrafo intero da cui viene il passaggio, salvato con il feed. Funziona uguale su ogni dispositivo; il file non serve.

## Come è fatto
- **Pacchetto** `@epicfeed/library` (dominio, casi d'uso, contratti, repository). Riusa da `@epicfeed/feed` gli schemi di domande e concetti, così il lettore usa gli stessi componenti del feed.
- **Tabelle** `books` e `book_chapters` (migrazioni `0020`, `0021`): RLS in sola lettura per il proprietario, scritture solo dall'API. Il feed di un capitolo sta nella riga del capitolo. Un file si aggiunge una volta per studente (impronta unica).
- **Copertine** nella tabella privata `book_covers` (JPEG fino a 300 KB, largo 480 pixel; migrazioni `0022`, `0023`), servite da `GET /api/books/{id}/cover` con ETag e cache privata. Le carica il foglio *Nuovo libro* (prima pagina del PDF o copertina dell'EPUB, ridisegnate nel browser), *Cambia copertina* e `importa_libro` dal PC. Un bucket di Storage con link firmati era la prima idea: per immagini così piccole una tabella con RLS è più semplice e non aggiunge un servizio. Senza copertina l'app disegna una copertina tipografica con il colore scelto dal titolo.
- **Capitoli**: EPUB dall'indice, PDF dai segnalibri; se mancano, Claude propone i capitoli dai titoli delle pagine.
- **Feed di un capitolo**: l'idea chiave del capitolo e i passaggi (citazione originale, traduzione, idea, pagina, paragrafo intero) in entrambe le modalità; in *Studiare* anche schede, domande e concetti. *Studia* su un libro in lettura lo rimette in coda per Claude Desktop in modalità studio.
- **Strumenti MCP**: `importa_libro`, `libri_da_elaborare`, `leggi_capitolo`, `salva_feed_capitolo`, `segnala_capitolo` (capitolo non elaborabile) e il prompt `elabora_libri`, con il token "genera" che lo studente ha già.
- **Progressi** di lettura e ripasso sul dispositivo e nella copia cifrata dell'ADR 0018, come per le lezioni. Le risposte dei libri hanno la materia `book:{id}`; il punto di lettura viaggia nel campo facoltativo `reading` della copia (la versione resta 1: un'app precedente lo ignora). I passaggi salvati restano sul dispositivo.
- **Limiti**: file fino a 200 MB, 200 capitoli, 300 libri per studente. I PDF senza testo vengono segnalati («serve OCR», fase successiva); i file protetti da DRM vengono rifiutati.

## Come si realizza (5 PR)
1. Questo ADR, dominio e contratti bilingui del libro, tabelle e API.
2. Server MCP: `importa_libro` (metadati, capitoli, lingua), ricerca del file sul PC, lettura dei capitoli, salvataggio del feed, prompt di elaborazione; nuovo `epicfeed.mcpb`.
3. Libreria nell'app: voce Libri nella barra, catalogo, foglio *Nuovo libro*, copertine (caricate dall'app e da `importa_libro`).
4. Lettore e studio del libro: idea, schede e domande, passaggi con *Salva*, *Chiedi*, *Pagina* e *Studia*, punto di lettura sul dispositivo.
5. Ripasso con filtro per fonte, progressi dei libri nella copia cifrata, documentazione e chiusura di M7.

## Conseguenze
- Il server vede titolo, capitoli, copertina e il feed generato (citazioni comprese), mai il file.
- Il Ripasso diventa multi-fonte: le chiavi dei concetti dei libri hanno il prefisso del libro per non scontrarsi con quelle delle lezioni.
- Generare in due lingue richiede circa il doppio del tempo di Claude Desktop per capitolo.
