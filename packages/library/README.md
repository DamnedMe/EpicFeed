# @epicfeed/library

Libri personali in PDF o EPUB senza DRM, trasformati in feed da Claude Desktop ([ADR 0005](../../docs/decisions/0005-books-section.md), [ADR 0022](../../docs/decisions/0022-books-m7.md)). Il file resta sul PC: qui arrivano la scheda del libro, i capitoli e il feed generato, visibili solo al proprietario.

Dipende da `shared` e `feed` (schemi di schede, domande e concetti, regole del feed delle lezioni) e, solo in `infrastructure`, da `db`.

## Struttura

```
src/
├─ domain/          book (libro, capitoli, avanzamento, filtri), chapter-feed (idea, passaggi, schede e regole del capitolo), cover (copertina tipografica)
├─ application/     books.ts (CreateBook, ListBooks, GetBook, UpdateBook, DeleteBook, GetChapterFeed, ListBooksToProcess, SaveChapterFeed, ReportChapterError, porta BookRepository)
├─ contracts/       books.ts (richieste della web app e di Claude Desktop, feed del capitolo)
├─ infrastructure/  book-repository.ts (Drizzle, export `@epicfeed/library/infrastructure`)
└─ index.ts
```

Comandi: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`.
