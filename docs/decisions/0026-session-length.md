# ADR 0026: Durata della sessione di studio a scelta

- Stato: accettata
- Data: 02/12/2026
- Estende: [ADR 0015](0015-study-feed-m3.md)

## Contesto
Le sessioni del feed duravano 5 minuti fissi: utili per cominciare, troppo brevi per un blocco di studio vero, che spezzava il ritmo con il riepilogo.

## Decisione
1. In *Io › Studio* la riga **Durata della sessione** offre 5, 10, 15, 20, 25 o 30 minuti. La durata predefinita è **20 minuti**, un blocco alla pomodoro.
2. Le regole stanno nel pacchetto del feed: `SESSION_MINUTES`, `DEFAULT_SESSION_MINUTES` e `sessionMs(minuti)`, che riporta a 20 un valore fuori elenco.
3. La scelta è una preferenza come le altre (`ef:preferences`, campo `sessionMinutes`): resta sul dispositivo e non viaggia nella copia cifrata, come lingua, disposizione e animazioni ([ADR 0003](0003-results-on-device.md)).
4. Anello in alto, momento del riepilogo e pulsante **Altri N minuti** usano la durata scelta. Cambiarla a sessione avviata vale subito: l'anello si ricalcola e il riepilogo arriva alla prima scheda dopo la nuova durata.

## Conseguenze
- Chi aveva già usato l'app passa da 5 a 20 minuti senza fare nulla; chi preferisce i 5 minuti li riprende da *Io*.
- Telefono e PC possono avere durate diverse.
