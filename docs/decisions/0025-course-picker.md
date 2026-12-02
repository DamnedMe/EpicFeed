# ADR 0025: Scelta del corso nel feed

- Stato: accettata
- Data: 02/12/2026
- Estende: [ADR 0015](0015-study-feed-m3.md), [ADR 0024](0024-feed-position-sync.md)

## Contesto
Il feed scarica e mostra una materia alla volta (un corso del portale), con punto di ripresa e avanzamento già tenuti per materia. Mancava un modo di scegliere il corso: si apriva sempre l'ultimo, o il primo con lezioni pronte.

## Decisione
1. Nella barra del feed un **pulsante con la sigla del corso** (iniziali delle parole importanti, per esempio *DSA*) apre il foglio **Cosa studi oggi?** con tutti i corsi: edizione, lezioni pronte, parte vista e punto di ripresa. Scelta tra tre mockup (indice con pillole, pulsante con foglio, schermata dei corsi all'avvio): il pulsante tiene il corso sempre in vista senza aggiungere un passaggio all'apertura.
2. Scegliere un corso salva la preferenza (`ef:subject`) e ricarica il feed: parte dalla copia sul dispositivo se c'è, altrimenti dal server. Non servono nuove API né nuovi dati: si usano `GET /api/feed/subjects` e le chiavi per materia già esistenti.
3. Parte vista e ripresa si calcolano sul dispositivo dalla copia del corso; un corso mai scaricato mostra *Si scarica quando lo apri*.
4. Per far spazio al pulsante la serie compare solo da 2 risposte giuste di fila, e il pulsante dell'indice mostra solo la lezione (capitolo e lezione restano per i lettori di schermo).
5. In desktop il corso sta in cima al pannello della lezione e il foglio si apre al centro, largo, con i corsi affiancati (un popover sotto il pannello restava troppo stretto su schermi bassi); con il pannello chiuso il pulsante torna nella barra del feed.

## Conseguenze
- Il corso scelto resta per dispositivo: telefono e PC possono studiare corsi diversi, ognuno dal suo punto sincronizzato.
- Offline l'elenco dei corsi è quello dell'ultima risposta del server e si possono scegliere solo i corsi già scaricati.
