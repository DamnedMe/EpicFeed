import { eq } from 'drizzle-orm';
import { authUsers } from 'drizzle-orm/supabase';
import type { Database } from '@epicfeed/db';

/**
 * Cancellazione dell'account dalla sezione *Io* (informativa privacy, M8).
 * Toglie l'utente da Supabase Auth: tutte le tabelle con `user_id` lo
 * seguono in cascata (token, registri, libri, segnalazioni, domande, risposte
 * d'esame, copia cifrata dei progressi). Il catalogo comune delle lezioni
 * resta, senza più legami con l'utente. Solo lato server.
 */
export class AccountDeletion {
  /** @param db - Database con permessi sullo schema `auth` (connessione del server). */
  constructor(private readonly db: Database) {}

  /**
   * Cancella l'account e tutti i dati personali sul server.
   *
   * @param userId - Utente autenticato che chiede la cancellazione.
   * @returns `true` se l'account esisteva ed è stato cancellato.
   */
  async delete(userId: string): Promise<boolean> {
    const rows = await this.db
      .delete(authUsers)
      .where(eq(authUsers.id, userId))
      .returning({ id: authUsers.id });
    return rows.length > 0;
  }
}
