# Libri (M7)

Il tab **Libri** della barra in basso è la tua libreria personale di PDF ed EPUB senza DRM. Ogni libro diventa un feed, un capitolo alla volta, creato da Claude Desktop sul PC. Decisioni e motivi nell'[ADR 0022](../decisions/0022-books-m7.md).

## Aggiungere un libro
Hai due strade, con lo stesso risultato:

- **Dall'app**, anche dal telefono: tocca **+** e scegli il file. L'app lo legge sul dispositivo (titolo, autore, capitoli, lingua, copertina). Scegli:
  - **Studiare**: clip per concetto, quiz a fine capitolo e ripasso degli errori.
  - **Solo leggere**: passaggi chiave del libro, senza quiz né ripasso.
  - quali **capitoli** includere e quanto lunghe le **clip** (breve, media, lunga).
  Con *Crea il feed* l'app carica anche il file sul server di EpicFeed, dove resta solo finché Claude Desktop non ha elaborato tutti i capitoli, poi si cancella ([ADR 0027](../decisions/0027-book-file-on-server.md)). Poi in Claude Desktop scrivi «elabora i miei libri di EpicFeed»: il server MCP cerca il file sul PC dalla sua impronta e, se non c'è, lo scarica da EpicFeed e lo salva in `Documenti\EpicFeed\Libri`. I file oltre 50 MB non si caricano: tienili sul PC, in `Documenti\EpicFeed\Libri` o in Download.
- **Da Claude Desktop**: «aggiungi a EpicFeed il libro <file>, da studiare». Serve per i PDF senza segnalibri: Claude propone i capitoli dai titoli delle pagine.

Non entrano: file oltre 200 MB, PDF con password, PDF senza testo (scansioni, serve l'OCR) ed EPUB con DRM. Ogni messaggio dice il motivo.

## La libreria
- Filtri **Tutti**, **Studio**, **Lettura**.
- Ogni libro mostra la copertina (dal libro, oppure disegnata dal titolo), il formato e l'avanzamento: *nuovo*, *3 di 12 capitoli*, *pronto*.
- Un avviso ricorda quanti libri aspettano Claude Desktop e cosa scrivergli.

## La scheda del libro
- **Cambia copertina** con un'immagine JPEG, PNG o WebP.
- Stato di ogni capitolo: pronto, da elaborare, non riuscito o escluso, con la pagina d'inizio per i PDF.
- **Modalità**: passare da *Studiare* a *Solo leggere* (o il contrario) chiede conferma e rimette in coda tutti i capitoli.
- Finché ci sono capitoli da elaborare, l'avviso in alto dice se il file è sul server. Se non c'è (per esempio un libro aggiunto prima di questa funzione), **Carica il file** lo manda a EpicFeed: va scelto lo stesso file del libro.
- **Elimina libro** toglie libro, feed, copertina e l'eventuale copia del file da EpicFeed; il file sul PC resta.

Il libro è visibile solo a te.

## Leggere e studiare
**Leggi** (o **Studia**, o **Riprendi** dal punto in cui eri) apre il lettore, un capitolo alla volta e una schermata per volta, come il feed. Toccando un capitolo pronto nella scheda del libro lo apri direttamente.

- In alto: copertina, titolo, capitolo e pagina, la lingua (IT/EN) e la barra di avanzamento del capitolo.
- Prima schermata: l'**idea chiave** del capitolo.
- In *Studiare*: le **schede a battute** con la parola da indovinare e le **domande** (vero/falso con lo swipe, scelta multipla). Le risposte entrano nel ripasso del libro.
- Poi i **passaggi chiave**: la citazione nella lingua del libro, la traduzione se il libro è in un'altra lingua e perché il passaggio conta. A destra:
  - **Salva**: il passaggio finisce in *Salvati*, nella scheda del libro;
  - **Chiedi**: *Chiedi a Claude* sul passaggio, con la tua chiave API;
  - **Pagina**: capitolo, pagina e paragrafo intero, con la citazione evidenziata;
  - **Studia** (solo per un libro in lettura): passa il libro in modalità studio e lo rimette in coda per Claude Desktop.
- In fondo: **Capitolo successivo**, se è già pronto.

Le risposte alle domande dei libri entrano nel **Ripasso**, con il filtro **Libri** in alto ([Ripasso](review.md)). Il punto di lettura e i capitoli letti viaggiano con la copia cifrata dei progressi, quindi riprendi dallo stesso punto sul telefono e sul PC; i passaggi salvati restano sul dispositivo. Un capitolo già aperto si rilegge anche senza rete. La libreria mostra **Continua** con l'ultimo libro aperto e, per i libri pronti, la percentuale letta.

## Dal computer (M9)
Con il layout desktop il lettore ha tre colonne, come il feed:

- **A sinistra** il libro (titolo, autore, *Scheda del libro*) e l'elenco dei capitoli: quello aperto in evidenza, quelli letti segnati, quelli non ancora pronti spenti. Un clic apre il capitolo. Si chiude in una striscia con il pulsante o con **[**.
- **Al centro** le schermate del capitolo.
- **A destra** due schede: **Chiedi**, la conversazione con Claude sulla schermata visibile (con la tua chiave API), e **Pagina**, il paragrafo intero del passaggio con la citazione evidenziata. I pulsanti *Chiedi* e *Pagina* accanto al passaggio portano lì invece di aprire un foglio; **C** porta il cursore nella domanda.
