# ADR 0024: Il punto del feed si sincronizza tra telefono e PC

- Stato: accettata
- Data: 02/12/2026
- Modifica: [ADR 0003](0003-results-on-device.md) e [ADR 0015](0015-study-feed-m3.md) (la posizione nel feed non resta più solo sul dispositivo), estende [ADR 0018](0018-encrypted-progress-sync.md)

## Contesto
Posizione (`position:<materia>`) e avanzamento per lezione (`progress:<materia>`) stavano solo in `localStorage`. Aprendo il feed sul PC si ripartiva dalla prima lezione anche se sul telefono si era molto più avanti, con lo stesso account.

## Decisione
1. Il punto del feed viaggia nella **copia cifrata dei progressi** (campo facoltativo `feed`, come `reading` dei libri): per ogni materia la scheda da cui riprendere, il punto più avanti, l'ultimo elemento di ogni lezione e la data dell'ultimo spostamento. Il server continua a non poterlo leggere.
2. **Vince lo spostamento più recente**, su qualunque dispositivo. Le lezioni che il più recente non ha restano quelle dell'altro.
3. Conta solo uno **spostamento vero** (scorrere, indice, *Torna dov'ero rimasto*), segnato in `ef:feed-moves`. Aprire il feed non conta: un PC che parte dalla prima scheda non cancella il punto del telefono.
4. Se il punto arriva mentre il feed è già aperto e qui non ci si è ancora mossi, il feed salta lì. Se ci si è già mossi resta dov'è; il punto più avanti è comunque in *Indice › Torna dov'ero rimasto*.
5. Ogni spostamento fa partire la sincronizzazione come una risposta: dopo 20 secondi o quando l'app va in secondo piano.

## Conseguenze
- Funziona solo con la chiave dei progressi sul dispositivo (password dell'app), come il resto della sincronizzazione.
- I dispositivi con l'app precedente non conoscono il campo e, se riscrivono la copia, lo perdono: torna al primo spostamento su un dispositivo aggiornato.
- Al primo aggiornamento serve spostarsi almeno una volta sul dispositivo più avanti, perché prima non c'era la data dello spostamento.
