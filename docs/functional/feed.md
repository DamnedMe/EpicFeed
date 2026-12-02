# Feed di studio (M3)

Il feed è la home dell'app: si apre su `/` e porta la materia sul telefono una scheda per schermata. Decisioni e motivi nell'[ADR 0015](../decisions/0015-study-feed-m3.md); come funziona dentro in [web.md](../technical/web.md#feed-di-studio-m3).

## Primo avvio
Una schermata spiega i quattro gesti con piccole animazioni e si chiude con **Ho capito, iniziamo**. Si rivede dal foglio delle azioni (*Rivedi i gesti*) o da **Io**.

## Cosa si vede
- In alto a sinistra la **sigla del corso** (per esempio *DSA*): un tocco apre *Cosa studi oggi?*, vedi [Scegliere il corso](#scegliere-il-corso).
- Accanto, la **lezione** (un tocco apre l'indice: ogni lezione riprende da dove la si era lasciata, con *Da capo* per ricominciarla; in cima *Torna dov'ero rimasto* riporta al punto più avanti raggiunto nel feed, e dopo un salto indietro lo stesso pulsante compare anche sopra la scheda finché non lo si raggiunge), i **punti** della sessione, la **serie** di risposte giuste (compare da 2 in su), l'**anello della sessione** e il pulsante **IT/EN** della scheda.
- Sotto, la **barra delle battute**: un trattino per ogni battuta della scheda, come nelle storie dei social.
- In basso, la barra **Feed · Ripasso · Libri · Io**, solo con icone (i nomi restano per i lettori di schermo; Libri è *in arrivo* e spento; Ripasso contiene anche l'Esame, vedi [review.md](review.md)).

## Le schede a battute
| Tipo | Battute |
|---|---|
| Concetto | titolo, frase chiave, poi una frase della spiegazione alla volta |
| Passo passo | titolo, frase chiave con il contesto, poi un passo alla volta con il numero grande |
| Confronto | duello *A VS B* con il titolo, frase chiave, una riga del confronto alla volta, la spiegazione alla fine |
| Codice | titolo, frase chiave, poi una frase alla volta con le righe di codice di cui parla illuminate |

Le frasi già lette restano sopra, attenuate. I termini del glossario sono evidenziati. L'etichetta in alto dice da dove viene la scheda (video, lettura, slide), il **minuto** del video quando è noto e se è **salvata**.

**Parola da indovinare**: nella frase chiave un termine è coperto da un riquadro con il punto di domanda. Si prova a ricordarlo e si tocca (il riquadro o la parte destra dello schermo) per scoprirlo: vale **2 punti**. Il termine coperto è il più lungo del glossario della scheda che compare nella frase; se non ce n'è uno, una complessità (`O(log N)`), un pezzo di codice (`cur.next`) o un numero. Sulle schede in italiano capita più spesso che manchi, perché i termini del glossario sono nella forma inglese del corso (sulle prime lezioni DSA: circa 3 schede su 4 in italiano, più di 4 su 5 in inglese).

## Gesti
| Gesto | Azione |
|---|---|
| Tocco a destra | battuta dopo (all'ultima, scheda dopo) |
| Tocco sul terzo sinistro | battuta prima (alla prima, scheda prima) |
| Scorrimento in su / in giù | scheda dopo / prima |
| Doppio tocco | salva la scheda (non la toglie: si toglie dalle azioni o da *Salvati*) |
| Tieni premuto (mezzo secondo) | foglio delle azioni |

Il tocco singolo aspetta un attimo (230 ms) per capire se arriva un secondo tocco. Da tastiera: frecce destra/sinistra o spazio per le battute, frecce su/giù per le schede, **S** salva, **A** apre le azioni. Con un lettore di schermo ogni scheda ha i pulsanti *Battuta precedente*, *Battuta successiva*, *Salva la scheda* e *Altre azioni*, invisibili finché non ricevono il fuoco.

## Scegliere il corso
Il feed mostra un corso alla volta. Il pulsante con la sigla del corso, in alto a sinistra, apre **Cosa studi oggi?**: i corsi importati, ognuno con edizione, lezioni pronte, quanto se n'è visto e il punto da cui riprende (*Riprendi da Linked Lists · 3/7*). Il corso nel feed è segnato *in studio*.

- Toccando un altro corso il feed passa a quello e riparte dal punto in cui lo si era lasciato; tornando al primo si ritrova la sua scheda. Indice, *Torna dov'ero rimasto* e sincronizzazione del punto tra telefono e PC valgono per ogni corso separatamente.
- Un corso senza lezioni generate si vede ma non si può scegliere (*generale con Claude Desktop*). Un corso mai aperto su questo dispositivo si scarica quando lo si sceglie; senza connessione si possono scegliere solo i corsi già scaricati.
- In fondo, *Importa un altro corso dal portale* porta alla pagina dell'estensione.
- L'app riapre l'ultimo corso scelto su quel dispositivo.
- Dal computer il corso sta in cima al pannello della lezione e il foglio si apre al centro, largo, con i corsi affiancati; con il pannello chiuso la sigla torna nella barra del feed.

## Dal computer (M9)
Aperta da un computer (finestra larga almeno 1024 px e mouse o trackpad) l'app passa da sola al layout desktop; in *Io › Studio › Disposizione* si sceglie *Auto*, *Telefono* o *Desktop*.

- **In alto** le sezioni con il nome: Feed, Lezioni, Ripasso, Libri, Io, e il pulsante *Tasti*.
- **A sinistra** il pannello della lezione: titolo e capitolo, *Guarda sul portale* (al minuto della scheda), scheda *n di m* con *Capitoli*, i concetti della lezione con in evidenza quelli della scheda, le parti sul portale. Si chiude in una striscia con il pulsante o con **[**; l'app ricorda la scelta. Senza una scelta è aperto solo con finestre di almeno 1280 px.
- **Al centro** il feed, con le stesse schede a battute.
- **A destra** *Chiedi a Claude* sempre aperto sulla scheda visibile; cambiando scheda la conversazione riparte. **C** porta il cursore nella domanda.

I tasti prendono il posto dei gesti: **↓**/**J** e **↑**/**K** per le schede, **Spazio**/**→** e **←** per le battute (Spazio rivela anche la parola), **1**–**4** per rispondere, **→**/**←** per Vero/Falso, **S** salva, **A** azioni, **?** l'elenco dei tasti, che compare anche alla prima apertura al posto della spiegazione dei gesti. Gli inviti nelle schede parlano di tasti invece che di tocchi. I fogli (azioni, capitoli, segnala errore) si aprono al centro come finestre.

Anche le altre sezioni (Lezioni, Ripasso, Libri, Io, e le pagine Estensione e Claude Desktop) usano la barra in alto al posto di quella in basso, con il contenuto più largo; in *Io* la riga *Rivedi i tasti* riapre l'elenco dei tasti. Il lettore dei libri ha lo stesso schema: vedi [Libri](library.md#dal-computer-m9).

Nelle domande a scelta multipla le opzioni compaiono in un ordine mescolato, sempre uguale per la stessa domanda: la risposta giusta non sta più quasi sempre nella stessa posizione. Le lettere che vedi sono quelle che legge anche *Chiedi a Claude*.

## Foglio delle azioni
- **Salva** / **Rimuovi dai salvati**;
- **Ascolta**: la voce del dispositivo legge tutta la scheda nella sua lingua; si ferma cambiando scheda;
- **Leggi in inglese / in italiano**;
- **Guarda sul portale**: apre sul portale Epicode la parte video della scheda e dice a che minuto cercare (*cerca il minuto 4:12 nel player*); se la scheda non ha un minuto apre la lezione;
- **Fonte**: la parte da cui viene la scheda (per le slide si apre la lezione, perché le slide non hanno una pagina loro sul portale);
- **Segnala errore**: corregge la scheda (vedi sotto);
- **Chiedi a Claude**: in arrivo con l'assistente di studio (M6);
- **Rivedi i gesti**.

Anche sulle domande, *tieni premuto* (o il pulsante *Altre azioni* per chi usa il lettore di schermo) apre il foglio con **Segnala errore**.

## Segnala errore (M5)
Il foglio si apre con la frase che si stava leggendo già pronta da correggere; le frecce ‹ › passano alle altre frasi della scheda (titolo, frase chiave, passi, righe del confronto, spiegazione, righe di codice). Si sceglie un motivo (*contenuto sbagliato*, *traduzione*, *codice*, *poco chiaro*) e si tocca **Salva correzione**. Per le domande si può anche indicare **qual è la risposta giusta**.

- La correzione si vede subito, con il segno *corretta da te* sulla scheda, anche senza rete: parte verso il server quando torna la connessione e vale su tutti i propri dispositivi. Le correzioni sono **solo personali**.
- Si corregge la lingua che si vede: l'altra la allinea Claude su Claude Desktop, alla fine della prossima generazione oppure chiedendo **"sistema le mie segnalazioni di EpicFeed"**. Claude controlla la correzione con i riassunti: se non torna, la segna *da ricontrollare* con una nota.
- Se la correzione cambia un solo **termine** che compare anche in altre schede della materia (es. «Big 0» → «Big O»), il foglio chiede se correggerlo **in tutte** o **solo in questa**. Il termine si sostituisce come parola intera, nelle due lingue, mai dentro il codice.
- **Non so la correzione: rifalla da capo** chiede a Claude di riscrivere la scheda dai riassunti.
- Se una domanda aveva la risposta giusta sbagliata e la si era data "giusta", nel ripasso conta come risposta giusta: il concetto non torna più presto per colpa dell'errore.

Le correzioni restano anche quando la lezione viene rigenerata: si ritrovano cercando la frase originale. Se la frase non c'è più, la correzione diventa *da ricontrollare*.

### Le mie segnalazioni
In *Io → I tuoi dati sul dispositivo → Le mie segnalazioni* c'è l'elenco delle correzioni, dalla più recente, con lo stato:
- **Applicata** (anche *in tutta la materia* per i termini; *altra lingua in attesa di Claude* finché Claude non l'ha allineata);
- **In attesa di Claude** per le schede da rifare;
- **Da inviare** se non è ancora arrivata al server;
- **Da ricontrollare** se la lezione è cambiata e la frase non c'è più, oppure se Claude non trova riscontro nei riassunti (con la sua nota e il passaggio del riassunto). La correzione resta applicata finché non la si annulla.

**Annulla** toglie la correzione da tutti i dispositivi.

## Domande
Dopo ogni 3 schede arriva un gruppo di **fino a 3 domande** della stessa lezione. Una domanda arriva solo dopo la scheda che spiega la risposta: prima quelle sulle schede appena lette, poi quelle rimaste indietro. In alto a destra la domanda dice la sua posizione nel gruppo (*1/3*, *2/3*, …). Alla fine della lezione arrivano, a gruppi, tutte le domande rimaste. Nelle lezioni generate prima del 30/11 la domanda aspetta l'ultima scheda del suo argomento, quindi molte si concentrano a fine lezione finché la lezione non viene rigenerata.
- **Vero o falso**: si trascina la carta a destra (vero) o a sinistra (falso), oppure si usano i due pulsanti.
- **Scelta multipla**: un tocco sull'opzione.

La risposta mostra subito quella giusta e la spiegazione. Una risposta giusta vale **10 punti**, più **2 per ogni risposta giusta di fila** oltre la prima (fino a +8). Da M4 ogni risposta entra nel **ripasso** del suo concetto ([review.md](review.md)).

## Sessioni di studio
La durata si sceglie in *Io › Studio › Durata della sessione*: 5, 10, 15, 20, 25 o 30 minuti, **20 di base** come un pomodoro ([ADR 0026](../decisions/0026-session-length.md)). L'anello in alto si riempie in quel tempo. Passata la durata, alla scheda successiva compare il riepilogo: punti, minuti, schede viste, risposte giuste e serie migliore, e la sessione si conta tra quelle completate. **Altri N minuti** riparte con la stessa durata, **Basta per ora** porta a *Io*.

## Lingua
Le schede partono nella **lingua di studio** e le domande nella **lingua delle domande** (inglese di base, perché l'esame è in inglese), scelte in *Io*. **IT/EN** in alto cambia la lingua della scheda o della domanda che si sta guardando.

## Io
- **Aspetto**: tema scuro, chiaro o automatico e uno dei 5 accenti; valgono subito e restano per le visite successive.
- **Studio**: lingua di studio, lingua delle domande, punti e serie, vibrazione, animazioni (si spengono da sole se il sistema chiede di ridurle), avanzamento automatico alla velocità di lettura, durata della sessione (5-30 minuti, 20 di base), disposizione, *Rivedi i gesti*.
- **I tuoi dati sul dispositivo**: *Salvati* (un tocco riapre il feed su quella scheda), *Le mie segnalazioni*, punti totali, serie migliore, sessioni completate.
- **Contenuti**: Le mie lezioni, Estensione, Claude Desktop. In cima, *Verifica aggiornamenti* scarica l'ultima versione dell'app e la ricarica (utile quando l'app installata sul telefono resta sulla versione precedente). *Studio › Disposizione* ha il testo sopra e le tre scelte sotto. *Esci da EpicFeed* è l'ultima voce di *Account*, sotto *Elimina account*.

## Cosa resta sul telefono
Punti, serie, schede salvate, preferenze e la copia della materia restano **solo su questo dispositivo** ([ADR 0003](../decisions/0003-results-on-device.md)). Il **punto nel feed** invece segue lo studente tra telefono e PC, cifrato insieme ai progressi del ripasso ([ADR 0024](../decisions/0024-feed-position-sync.md)): si riprende da dove ci si è spostati per ultimo, su qualunque dispositivo; se il feed è già aperto e non ci si è ancora mossi, salta lì da solo. tema e accento stanno in un cookie per colorare la pagina già al primo caricamento. Il feed riparte dall'ultima scheda vista (anche quella aperta da *Salvati*), anche dopo essere passati da *Io* o aver chiuso l'app. Si apre subito dalla copia salvata, senza aspettare la rete; intanto controlla se ci sono lezioni nuove o aggiornate e, se ci sono, le aggiunge restando sulla stessa scheda. Se la connessione manca, il feed usa la copia salvata e lo dice in alto.

## Installare l'app e usarla senza rete
EpicFeed si installa come un'app: su Android, Chrome propone *Installa app* (o dal menu ⋮ → *Aggiungi a schermata Home*); su iPhone, in Safari, *Condividi → Aggiungi alla schermata Home*. Si apre a schermo intero con la sua icona.

Alla prima apertura su un telefono la prima lezione arriva già pronta con la pagina, e il resto della materia si aggiunge da solo pochi istanti dopo. Dopo la prima apertura con la rete, l'app si apre anche **senza connessione**: mostra l'ultima materia scaricata con l'avviso *offline*, e punti, salvati e posizione funzionano come sempre. Le lezioni generate nel frattempo arrivano alla prima apertura con la rete. Dopo *Esci* la copia offline della pagina si cancella alla visita successiva con la rete.
