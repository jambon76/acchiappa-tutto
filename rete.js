// Trasporto per "In due". Il resto del gioco vede solo un "canale":
//   { invia(msg), suMessaggio(fn), suChiusura(fn), chiudi() }
// e un oggetto "rete" con apriStanza / entraStanza. Due implementazioni:
//   - creaRetePeer(win, doc): usa PeerJS (caricato solo quando serve) sul broker pubblico 0.peerjs.com;
//   - creaReteMemoria(): coppia di canali in memoria, usata dai test (niente rete vera).
// Nei messaggi non passa nessun dato personale: solo personaggio, livello e stato di gioco.

import { idStanza } from './logica-due.js';

// Motivi di errore (stringhe stabili, usate da due.js per scegliere icona e testo).
export const ERRORI = {
  OFFLINE: 'offline',
  NON_CARICATO: 'non-caricato',
  ID_OCCUPATO: 'id-occupato',
  NON_TROVATA: 'non-trovata',
  RETE: 'rete',
};

// Un canale a partire da funzioni primitive. Gli errori di consegna non escono mai.
function canaleDa({ manda, chiudiFisico }) {
  let chiuso = false;
  const ascoltatori = [];
  const alChiudere = [];
  const canale = {
    get chiuso() { return chiuso; },
    invia(msg) {
      if (chiuso) return false;
      try { manda(msg); return true; } catch { return false; }
    },
    suMessaggio(fn) { ascoltatori.push(fn); },
    suChiusura(fn) { alChiudere.push(fn); },
    chiudi() {
      if (chiuso) return;
      chiuso = true;
      try { chiudiFisico(); } catch { /* gia' chiuso */ }
      for (const f of alChiudere) { try { f(); } catch { /* un ascoltatore non blocca gli altri */ } }
    },
    // uso interno degli adattatori
    _ricevi(dato) {
      if (chiuso) return;
      for (const f of ascoltatori) { try { f(dato); } catch { /* idem */ } }
    },
    _chiusoDalLontano() {
      if (chiuso) return;
      chiuso = true;
      for (const f of alChiudere) { try { f(); } catch { /* idem */ } }
    },
  };
  return canale;
}

// ---------- Memoria (test) ----------
// Consegna differita: i messaggi restano in coda finche' non si chiama consegna()
// (nei test lo fa il ciclo dei frame). Ogni messaggio fa un giro di JSON come in rete.
export function creaReteMemoria() {
  const stanze = new Map(); // codice -> { cb, aperta, canaleHost }
  const coda = [];
  let nMsg = 0;

  function coppia() {
    let a, b;
    const manda = (verso) => (msg) => { coda.push({ verso, testo: JSON.stringify(msg) }); nMsg++; };
    a = canaleDa({ manda: (m) => manda(() => b)(m), chiudiFisico: () => coda.push({ chiudi: () => b._chiusoDalLontano() }) });
    b = canaleDa({ manda: (m) => manda(() => a)(m), chiudiFisico: () => coda.push({ chiudi: () => a._chiusoDalLontano() }) });
    return { a, b };
  }

  return {
    stanze,
    get messaggi() { return nMsg; },
    // Svuota la coda (anche i messaggi generati durante la consegna). Ritorna quanti ne ha consegnati.
    consegna() {
      let n = 0;
      let giri = 0;
      while (coda.length && giri++ < 1000) {
        const el = coda.shift();
        n++;
        if (el.chiudi) { el.chiudi(); continue; }
        let dato;
        try { dato = JSON.parse(el.testo); } catch { continue; }
        el.verso()._ricevi(dato);
      }
      return n;
    },
    // Per i test: un messaggio non JSON arriva al canale come testo grezzo.
    iniettaGrezzo(canale, testo) {
      let dato;
      try { dato = JSON.parse(testo); } catch { dato = testo; }
      canale._ricevi(dato);
    },
    apriStanza(codice, cb) {
      if (stanze.has(codice)) { cb.suErrore?.(ERRORI.ID_OCCUPATO); return { chiudi() {} }; }
      const stanza = { cb, canale: null };
      stanze.set(codice, stanza);
      cb.suAperta?.();
      return { chiudi() { stanze.delete(codice); stanza.canale?.chiudi(); } };
    },
    entraStanza(codice, cb) {
      const stanza = stanze.get(codice);
      if (!stanza || stanza.canale) { cb.suErrore?.(ERRORI.NON_TROVATA); return { chiudi() {} }; }
      const { a, b } = coppia();
      stanza.canale = a;
      stanza.cb.suConnesso?.(a);
      cb.suConnesso?.(b);
      return { chiudi() { b.chiudi(); } };
    },
  };
}

// ---------- PeerJS ----------
const URL_PEERJS = './vendor/peerjs.min.js';

function caricaPeer(win, doc, fatto) {
  if (win.Peer) { fatto(null, win.Peer); return; }
  let finito = false;
  const esci = (err) => { if (!finito) { finito = true; fatto(err, win.Peer); } };
  try {
    const s = doc.createElement('script');
    s.src = URL_PEERJS;
    s.onload = () => esci(win.Peer ? null : ERRORI.NON_CARICATO);
    s.onerror = () => esci(ERRORI.NON_CARICATO);
    doc.head.appendChild(s);
  } catch {
    esci(ERRORI.NON_CARICATO);
  }
}

function canaleDaConn(conn) {
  const c = canaleDa({ manda: (m) => conn.send(m), chiudiFisico: () => conn.close() });
  conn.on('data', (d) => c._ricevi(d));
  conn.on('close', () => c._chiusoDalLontano());
  conn.on('error', () => c._chiusoDalLontano());
  return c;
}

export function creaRetePeer(win, doc) {
  const online = () => win.navigator?.onLine !== false;
  return {
    apriStanza(codice, cb) {
      let peer = null, chiuso = false, occupata = false;
      if (!online()) { cb.suErrore?.(ERRORI.OFFLINE); return { chiudi() {} }; }
      caricaPeer(win, doc, (err, Peer) => {
        if (chiuso) return;
        if (err) { cb.suErrore?.(err); return; }
        try {
          peer = new Peer(idStanza(codice));
          peer.on('open', () => { if (!chiuso) cb.suAperta?.(); });
          peer.on('connection', (conn) => {
            if (occupata || chiuso) { try { conn.close(); } catch { /* niente */ } return; }
            occupata = true;
            conn.on('open', () => cb.suConnesso?.(canaleDaConn(conn)));
          });
          peer.on('error', (e) => {
            if (chiuso) return;
            cb.suErrore?.(e && e.type === 'unavailable-id' ? ERRORI.ID_OCCUPATO : ERRORI.RETE);
          });
        } catch { cb.suErrore?.(ERRORI.RETE); }
      });
      return { chiudi() { chiuso = true; try { peer?.destroy(); } catch { /* niente */ } } };
    },
    entraStanza(codice, cb) {
      let peer = null, chiuso = false;
      if (!online()) { cb.suErrore?.(ERRORI.OFFLINE); return { chiudi() {} }; }
      caricaPeer(win, doc, (err, Peer) => {
        if (chiuso) return;
        if (err) { cb.suErrore?.(err); return; }
        try {
          peer = new Peer();
          peer.on('open', () => {
            if (chiuso) return;
            const conn = peer.connect(idStanza(codice), { reliable: true, serialization: 'json' });
            conn.on('open', () => { if (!chiuso) cb.suConnesso?.(canaleDaConn(conn)); });
          });
          peer.on('error', (e) => {
            if (chiuso) return;
            cb.suErrore?.(e && e.type === 'peer-unavailable' ? ERRORI.NON_TROVATA : ERRORI.RETE);
          });
        } catch { cb.suErrore?.(ERRORI.RETE); }
      });
      return { chiudi() { chiuso = true; try { peer?.destroy(); } catch { /* niente */ } } };
    },
  };
}
