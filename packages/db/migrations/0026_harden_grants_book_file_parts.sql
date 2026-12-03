-- Stessa difesa in profondità delle migrazioni precedenti per la copia
-- temporanea dei file dei libri (ADR 0027): `anon` senza privilegi,
-- `authenticated` in sola lettura delle proprie righe (RLS). Le scrive e le
-- cancella solo l'API sul server.
REVOKE ALL ON "book_file_parts" FROM anon;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON "book_file_parts" FROM authenticated;--> statement-breakpoint
GRANT SELECT ON "book_file_parts" TO authenticated;
