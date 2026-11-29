-- Stessa difesa in profondità delle migrazioni precedenti per le copertine
-- dei libri (M7): `anon` senza privilegi, `authenticated` in sola lettura delle
-- proprie righe (RLS). Le scrive e le cancella solo l'API sul server.
REVOKE ALL ON "book_covers" FROM anon;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "book_covers" FROM authenticated;--> statement-breakpoint
GRANT SELECT ON "book_covers" TO authenticated;
