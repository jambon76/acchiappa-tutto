# Acchiappa tutto

Gioco per due bambine (4 e 9 anni), giocabile senza leggere. Si muove il personaggio con un dito e si prendono stelle, cuori, fragole e caramelle. Fulmini e fango sono da evitare.

## Come si gioca
- Facile (arcobaleno): lento, niente game over, i cattivi non tolgono nulla. Coriandoli ogni 10 prese; a 30 il cattivo scappa e poi torna.
- Sfida (stella): 3 cuori, sempre piu veloce, i cattivi tolgono un cuore, combo per i punti. Il record e salvato sul dispositivo.
- Scappa! (la protagonista che corre col cattivo dietro): corsa laterale, un tocco = salto, secondo tocco in aria = doppio salto. Si scelgono prima la protagonista e poi Facile (arcobaleno: lenta, nessun game over, il cattivo si avvicina ma non la prende) o Sfida (stella: 3 cuori, sempre piu veloce, finisce quando il cattivo la prende; record in metri salvato a parte nella chiave `acchiappa-tutto:record-scappa`). Stelle da raccogliere, cuori che allontanano il cattivo. Regole in `logica-corsa.js`, disegno in `corsa.js`. Nella corsa i personaggi corrono "a marionetta": le immagini (in `img/`) non vengono ridisegnate, `corsa.js` le taglia ai fianchi e muove le gambe in controfase (tabella `FIANCHI` ricavata con `node strumenti/fianchi.mjs`, anteprima con `node strumenti/anteprima-marionetta.mjs`); se l'immagine non e caricata resta il segnaposto.
- 1, 2, 3 stella (bottone turchese con il cattivo scuro di spalle): il cattivo sta in fondo e conta "1... 2... 3..." (numeri grandi e suoni, in piu la voce italiana se il dispositivo ce l'ha), poi si gira ("stella!", occhi e raggi rossi, bordo rosso). Si tiene il dito premuto in un punto qualsiasi: la protagonista cammina (gambe a marionetta come in Scappa!); si alza il dito e si ferma. Se si muove mentre lui guarda (passato il margine di reazione) fa la smorfia e scivola indietro. Vince chi lo tocca per primo; in Solo si vede il tempo e il record per livello (tempo piu basso = meglio, chiavi `acchiappa-tutto:record-stella-facile` e `-sfida`). Facile: preavviso lungo (3-5 s), margine 0,45 s, passo indietro piccolo (12% della pista). Sfida: preavviso 1,4-3 s, margine 0,12 s, passo indietro grande (60%). Numeri in `MODALITA_STELLA` di `logica-stella.js`, disegno e ciclo in `stella.js`. Niente testo da leggere.
- Si trascina il dito in orizzontale ovunque sullo schermo. Pulsante pausa e casa sempre visibili.

## In due (online, due dispositivi)
- Serve internet (se manca, il gioco lo mostra subito). Dalla Home: bottone "In due" (i due personaggi). Uno preme Crea e vede un codice di 4 cifre grandi; l'altro preme Entra e lo digita sul tastierino. Poi, nella stanza: chi ha creato sceglie il gioco (Acchiappa, Scappa! o 1, 2, 3 stella), ognuno sceglie personaggio (anche lo stesso: si distingue per il colore e la freccia, blu = tu, arancione = l'altro) e livello (Facile o Sfida), poi il tasto "pronti". Conto alla rovescia 3-2-1 sincronizzato e partita a tempo (90 secondi). A fine partita: punteggi, vincitore (coppa) o pareggio, rivincita o casa.
- Acchiappa in due: stesso campo, stessi oggetti, vince il punto chi li prende per primo; chi crea fa da arbitro. Cosa buona +1, cosa cattiva = 1 secondo di stordimento in Sfida e 0,4 s in Facile (nessun punto perso). In Facile l'area di presa e piu grande del 40%.
- Scappa! in due: stessa pista (stesso seme) per entrambi, ognuno corre sul proprio dispositivo e vede l'altro come secondo corridore trasparente. Nessuna eliminazione: un colpo avvicina il cattivo e costa metri. Punteggio = metri + stelle x 10.
- 1, 2, 3 stella in due: stesso seme, quindi il cattivo si gira negli stessi momenti sui due dispositivi (il copione dipende solo da seme e tempo di gioco). Ognuno giudica in locale, senza penalita di lag, con il proprio livello (cambia solo margine e passo indietro), e manda la propria posizione a 10 volte al secondo: l'altro la vede come seconda protagonista trasparente. Chi arriva comunica il proprio tempo di gioco; chi ha creato fa da arbitro (stesso tempo = pareggio, chi non arriva perde, limite 90 s con confronto sul progresso).
- Servizio usato: PeerJS (libreria in `vendor/peerjs.min.js`, licenza MIT, testo in `vendor/LICENSE-peerjs.txt`) con il suo servizio pubblico di abbinamento (`0.peerjs.com`). Il servizio vede il codice stanza e l'indirizzo IP dei due dispositivi; poi i dati di gioco passano direttamente da un dispositivo all'altro (WebRTC). I messaggi non contengono dati personali: solo personaggio, livello e stato di gioco. La libreria si carica solo quando si entra in "In due".
- Struttura: `rete.js` (trasporto PeerJS dietro un'interfaccia "canale"), `due.js` (stanza, protocollo, sincronizzazione), `logica-due.js` (regole e messaggi, puri), `schermate-due.js` (layout e disegno). Le prove usano un canale in memoria: niente rete.

## Aggiungere alla Home (iPad / iPhone)
1. Aprire il sito in Safari.
2. Tasto Condividi, poi "Aggiungi alla schermata Home".
3. Aprirlo dall'icona: funziona anche offline dopo la prima apertura.

## Aggiornare dopo una modifica
In `sw.js` cambiare la costante `VERSIONE` (ora e `'v5'`; la prossima sara `'v6'`): la vecchia cache viene cancellata e i file nuovi scaricati.

## Prove
`node --test test/*.test.mjs` (Node 22; senza dipendenze).

## Immagini
`img/personaggio-a.png`, `personaggio-b.png`, `cattivo.png`, `icona-180/192/512.png`. Se mancano il gioco disegna segnaposto colorati.
