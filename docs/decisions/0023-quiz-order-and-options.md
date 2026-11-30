# ADR 0023: Domande dopo la loro scheda, opzioni di lunghezza simile

- Stato: accettata
- Data: 30/11/2026
- Decisa da: Damian (revisione di qualità, 30/11: «regola e poi rigenera»)
- Modifica: [ADR 0007](0007-generation-via-mcp-and-login.md) e [ADR 0013](0013-generation-m2-details.md) (vale il primo feed), [ADR 0015](0015-study-feed-m3.md) (ordine del feed)

## Contesto
La revisione dei 247 quiz del corso DSA ha trovato due problemi:
- **Domande in anticipo**: il feed metteva una domanda dopo la prima scheda del suo concetto, ma i concetti sono ampi (es. `array-operations` su cinque schede). Più di metà delle domande arrivava prima di una scheda che ne trattava ancora l'argomento, a volte prima di quella con la risposta.
- **Risposta riconoscibile**: la giusta era quasi sempre nella stessa posizione (risolto mescolando le opzioni a video) e in circa una domanda su dieci era nettamente più lunga delle altre.

## Decisione
1. **Ogni domanda indica la sua scheda** (`cardId`, obbligatorio nei feed nuovi). Il feed la propone solo dopo quella scheda. Nei feed precedenti, senza `cardId`, aspetta l'ultima scheda del suo concetto.
2. **Opzioni di lunghezza simile**: le istruzioni lo chiedono e `checkLessonFeed` rifiuta una risposta giusta più lunga del 30% (e di oltre 12 caratteri) della sbagliata più lunga, o la più lunga in più di metà delle domande della lezione. Vale anche per i libri.
3. **Rigenerazione**: `MIN_FEED_PROMPT_VERSION` (2026-11-30.1). Le lezioni con un feed precedente tornano *da aggiornare* in `lezioni_da_generare`, e il nuovo feed sostituisce quello vecchio, eccezione alla regola «vale il primo». `leggi_lezione` mostra gli id del feed precedente: riusarli mantiene il ripasso sulle stesse domande e schede.

## Conseguenze
- Serve l'estensione EpicFeed 0.5.0 in Claude Desktop: le versioni precedenti non leggono le nuove risposte dell'API.
- Una lezione da aggiornare resta studiabile con il feed vecchio finché non viene rigenerata.
- Le domande e le schede con un id nuovo ripartono da zero nel ripasso; i concetti, che hanno chiavi stabili, no.
