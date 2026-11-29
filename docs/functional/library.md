# Libri (M7)

Il tab **Libri** della barra in basso è la tua libreria personale di PDF ed EPUB senza DRM. Ogni libro diventa un feed, un capitolo alla volta, creato da Claude Desktop sul PC. Decisioni e motivi nell'[ADR 0022](../decisions/0022-books-m7.md).

## Aggiungere un libro
Hai due strade, con lo stesso risultato:

- **Dall'app**: tocca **+** e scegli il file. L'app lo legge sul dispositivo (titolo, autore, capitoli, lingua, copertina) e il file non viene caricato. Scegli:
  - **Studiare**: clip per concetto, quiz a fine capitolo e ripasso degli errori.
  - **Solo leggere**: passaggi chiave del libro, senza quiz né ripasso.
  - quali **capitoli** includere e quanto lunghe le **clip** (breve, media, lunga).
  Poi, sul PC, tieni il file in `Documenti\EpicFeed\Libri` o in Download e in Claude Desktop scrivi «elabora i miei libri di EpicFeed»: il server MCP ritrova il file dalla sua impronta.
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
- **Elimina libro** toglie libro, feed e copertina da EpicFeed; il file sul PC resta.

Il libro è visibile solo a te. Lettore, pannello *Pagina* e ripasso dei libri arrivano con l'ultima parte di M7.
