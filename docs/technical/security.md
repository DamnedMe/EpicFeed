# Sicurezza: controlli e audit

Riepilogo delle difese di EpicFeed e dell'audit di M8 (29/11/2026). Le scelte di
fondo sono in [architecture.md](../architecture.md) e negli ADR; qui c'è cosa è
stato verificato, dove sta nel codice e cosa resta da fare nelle impostazioni.

## Superficie

| Ingresso | Autenticazione | Difese |
| --- | --- | --- |
| Pagine della web app | Sessione Supabase nei cookie (`getClaims`, firma ES256 verificata in locale) | `src/proxy.ts` manda a `/login` chi non ha sessione; ogni pagina chiama `requireUser`/`getCurrentUser`, che controlla anche `ALLOWED_EMAILS` |
| `/api/*` con sessione (libri, domande, correzioni, progressi, esame) | Sessione | Scritture solo con `Origin` uguale all'host (`isSameOrigin`, contro CSRF oltre a `SameSite=Lax`); corpo letto con limite (`readLimited`); id validati con zod; limiti per utente nei casi d'uso (libri, domande in attesa, correzioni) |
| `/api/generation/*` (Claude Desktop) | Token `sfg_` nell'header `Authorization` | `authorize` in `server/generation-api.ts`: token verificato per hash, limite di frequenza per utente, corpo con limite, errori senza dettagli interni |
| `/api/import` (estensione) | Token `sfi_` | Limite di frequenza, corpo con limite, validazione della forma canonica |
| Creazione e revoca dei token | Sessione verificata sul server (`getUser`) | `isSameOrigin`; il token in chiaro esce una volta sola, nel database c'è solo l'hash SHA-256 |
| Database (PostgREST con la chiave pubblicabile) | JWT di Supabase | RLS su tutte le tabelle di `public`, solo `SELECT` ai ruoli `authenticated`, nessun permesso ad `anon`; l'app scrive con la connessione del server |

## Browser

- **CSP con nonce** per ogni richiesta (`src/proxy.ts`): script solo con nonce e
  `strict-dynamic`, stili con nonce, `connect-src` limitato all'app, a Supabase e
  ai fornitori dell'assistente, `frame-ancestors 'none'`, `object-src 'none'`.
- **Header fissi** (`next.config.ts`): HSTS, `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy` senza camera, microfono e posizione.
- Il worker di Python ha una CSP propria: niente rete fuori dall'app,
  WebAssembly solo lì.
- Nessun `dangerouslySetInnerHTML` né `eval`; i testi dei libri e dei feed sono
  mostrati come testo da React. Le copertine escono come `image/jpeg` con `nosniff`.
- Dati di studio, chiave dell'assistente e copie dei libri restano sul
  dispositivo (IndexedDB e `localStorage`); i progressi viaggiano solo cifrati
  con la password del Ripasso. I cookie `ef-*` portano solo un `1`.

## Estensione e Claude Desktop

- L'estensione accetta il collegamento solo dall'origine della web app
  (`externally_connectable` e controllo di `sender.origin`), e solo se
  `apiBaseUrl` coincide con chi lo invia. Permessi: `storage` e gli host necessari.
- Il server MCP manda il token solo all'origine configurata, in HTTPS (HTTP solo
  verso `localhost`), senza seguire redirect; token e password stanno nel
  portachiavi del sistema (`sensitive` nel manifest).

## Dipendenze e repository

- `pnpm audit` in CI su ogni PR; Dependabot settimanale per npm e GitHub Actions;
  `minimumReleaseAge` per non installare versioni appena pubblicate.
- Workflow con `contents: read`; le migrazioni partono solo a mano e solo da
  `main`, con `DATABASE_URL` nei segreti del repository.
- Nessun segreto nella repo (`.env.example` ha solo valori pubblici o vuoti).

## Esito dell'audit (M8)

Corretto:

- L'estensione, compilata senza `WXT_APP_ORIGIN`, si fidava di un indirizzo
  predefinito che non è quello dell'app pubblicata: ora il valore predefinito è
  `https://study-feed-steel.vercel.app`.

Impostazioni (non sono nel codice), stato al 30/11/2026:

| Dove | Cosa | Stato |
| --- | --- | --- |
| Supabase › Authentication › Attack Protection | Protezione dalle password trapelate (HaveIBeenPwned) | Non disponibile sul piano Free: resta spenta; compensa il minimo di 12 caratteri della password |
| Supabase › Authentication › Sign In / Providers | Nuove iscrizioni disattivate | Fatto. Per far entrare un nuovo studente: aggiungerlo ad `ALLOWED_EMAILS` e invitarlo da Supabase › Authentication › Users (oppure riaprire le iscrizioni per il tempo del primo accesso) |
| GitHub › Settings › Environments | Ambiente `production` con `DATABASE_URL`, ristretto a `main` | Fatto; il workflow *Migrazioni database* lo usa (`environment: production`) |

Aggiunto dopo l'audit: registri di import e generazione cancellati dopo 90
giorni e *Elimina account* in *Io* (server action `deleteAccount`: sessione
verificata con Supabase, parola di conferma, cancellazione in cascata, poi
pulizia di IndexedDB, archivi locali, cache e cookie sul dispositivo).

Rischi accettati:

- Una sessione chiusa da un altro dispositivo resta valida qui fino alla
  scadenza del token (al massimo un'ora): è il costo di `getClaims` (ADR 0016).
- *Esci* chiude la sessione ma lascia sul dispositivo i dati di studio e la
  chiave dell'assistente, così si riprende da dove si era: su un computer
  condiviso vanno cancellati da *Io* (chiave) o dalle impostazioni del browser.
