# Acchiappa tutto

Gioco per due bambine (4 e 9 anni), giocabile senza leggere. Si muove il personaggio con un dito e si prendono stelle, cuori, fragole e caramelle. Fulmini e fango sono da evitare.

## Come si gioca
- Facile (arcobaleno): lento, niente game over, i cattivi non tolgono nulla. Coriandoli ogni 10 prese; a 30 il cattivo scappa e poi torna.
- Sfida (stella): 3 cuori, sempre piu veloce, i cattivi tolgono un cuore, combo per i punti. Il record e salvato sul dispositivo.
- Scappa! (la protagonista che corre col cattivo dietro): corsa laterale, un tocco = salto, secondo tocco in aria = doppio salto. Si scelgono prima la protagonista e poi Facile (arcobaleno: lenta, nessun game over, il cattivo si avvicina ma non la prende) o Sfida (stella: 3 cuori, sempre piu veloce, finisce quando il cattivo la prende; record in metri salvato a parte nella chiave `acchiappa-tutto:record-scappa`). Stelle da raccogliere, cuori che allontanano il cattivo. Regole in `logica-corsa.js`, disegno in `corsa.js`. Nella corsa i personaggi corrono "a marionetta": le immagini (in `img/`) non vengono ridisegnate, `corsa.js` le taglia ai fianchi e muove le gambe in controfase (tabella `FIANCHI` ricavata con `node strumenti/fianchi.mjs`, anteprima con `node strumenti/anteprima-marionetta.mjs`); se l'immagine non e caricata resta il segnaposto.
- Si trascina il dito in orizzontale ovunque sullo schermo. Pulsante pausa e casa sempre visibili.

## Aggiungere alla Home (iPad / iPhone)
1. Aprire il sito in Safari.
2. Tasto Condividi, poi "Aggiungi alla schermata Home".
3. Aprirlo dall'icona: funziona anche offline dopo la prima apertura.

## Aggiornare dopo una modifica
In `sw.js` cambiare la costante `VERSIONE` (ora e `'v3'`; la prossima sara `'v4'`): la vecchia cache viene cancellata e i file nuovi scaricati.

## Prove
`node --test test/*.test.mjs` (Node 22; senza dipendenze).

## Immagini
`img/personaggio-a.png`, `personaggio-b.png`, `cattivo.png`, `icona-180/192/512.png`. Se mancano il gioco disegna segnaposto colorati.
