-- Stessa difesa in profondità delle migrazioni precedenti per i libri (M7):
-- `anon` senza privilegi, `authenticated` in sola lettura delle proprie righe
-- (RLS). Le scrive e le cancella solo l'API sul server.
REVOKE ALL ON "books" FROM anon;--> statement-breakpoint
REVOKE ALL ON "book_chapters" FROM anon;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "books" FROM authenticated;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "book_chapters" FROM authenticated;--> statement-breakpoint
GRANT SELECT ON "books" TO authenticated;--> statement-breakpoint
GRANT SELECT ON "book_chapters" TO authenticated;
