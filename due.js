// "In due": stato della stanza e della partita, protocollo, sincronizzazione.
// Nessuno stato a livello di modulo: ogni dispositivo (o ogni test) crea la propria istanza.
// Tutti i tempi (timeout, conto alla rovescia, pausa) camminano con il dt dei frame, non con setTimeout.
//
// Messaggi (JSON piccoli, nessun dato personale: solo personaggio, livello e stato di gioco):
//   ciao{v} scelta{pers,liv,pronto} gioco{g} via{g,seed,w,durata} tempo{r} dito{x} stato{...}
//   corsa{metri,stelle,y,pen,colpi,inv,aria} stella{p,s,m,c} fine{punti} esito{punti:[host,ospite]} pausa riprendi rivincita addio{m?:'pausa'}
// Frequenze: dito 20/s (ospite, Acchiappa), stato 15/s (host, Acchiappa), corsa 10/s (entrambi, Scappa), tempo 2/s (host).
// Stella: stesso seme = stesso copione del cattivo; ognuno giudica da solo (nessuna penalita' di rete) e manda
// stella{p,s,m,c} a 10/s; chi arriva manda fine{punti} (tempo di gioco dentro il punteggio); l'host e' l'arbitro.

import * as L from './logica.js';
import * as D from './logica-due.js';
import { ERRORI } from './rete.js';
import { punteggioStella, haArrivato, tempoDaPunteggio } from './logica-stella.js';

const HZ_DITO = 20, HZ_STATO = 15, HZ_CORSA = 10, HZ_TEMPO = 2;
const ATTESA_FINE = 3;   // s: l'host aspetta il punteggio finale dell'ospite (Scappa)
const ATTESA_ESITO = 6;  // s: l'ospite aspetta il verdetto dell'host
export const TEMPO_ERRORE = 3.5; // s: dopo l'errore si torna alla home da soli

export function creaDue(amb) {
  const rng = amb.rng || Math.random;
  const online = amb.online || (() => true);
  let rete = amb.rete;
  const s = {
    fase: 'menu',       // menu | attesa | tastierino | collegando | lobby | conto | partita | fine | errore
    ruolo: null,        // 'host' | 'ospite'
    codice: '', cifre: '', aperta: false, connesso: false,
    errore: null,
    gioco: null,        // 'acchiappa' | 'corsa' | 'stella'
    mia: { pers: 'a', liv: 'facile', pronto: false },
    altra: { pers: 'b', liv: 'facile', pronto: false },
    conto: 0, restante: D.DURATA_PARTITA, durata: D.DURATA_PARTITA,
    punti: [0, 0],      // [miei, dell'altro]: in partita sono i punteggi live, a partita finita quelli definitivi
    risultato: null,    // 'vinto' | 'perso' | 'pareggio'
    pausaLocale: false, pausaRemota: false, pausaT: 0,
    finale: false,      // il tempo e' scaduto, si aspetta solo il verdetto
    rivMia: false, rivAltra: false,
    attesaT: 0, erroreT: 0, finaleT: 0,
  };
  let stanza = null, canale = null, partita = null, seed = 1, rngCorsa = null;
  let fx = [], evPendenti = [];
  let ultimoOspite = { p: 0, tg: 0 };
  let tDito = 0, tStato = 0, tCorsa = 0, tTempo = 0, nStato = 0, ultimoN = -1, fineAltro = null, tentativi = 0, fineOspite = null;
  const host = () => s.ruolo === 'host';

  // ---------- trasporto ----------
  const invia = (m) => { if (canale && !canale.chiuso) canale.invia(m); };
  function chiudiTutto(manda) {
    if (manda && canale && !canale.chiuso) canale.invia({ t: 'addio' });
    try { if (canale) canale.chiudi(); } catch { /* niente */ }
    try { if (stanza) stanza.chiudi(); } catch { /* niente */ }
    canale = null; stanza = null;
  }
  function errore(motivo) {
    if (s.fase === 'errore') return;
    if (motivo === 'pausa') invia({ t: 'addio', m: 'pausa' }); // anche l'altro vede l'avviso giusto
    chiudiTutto(false);
    amb.corsa?.ferma(); amb.stella?.ferma();
    s.fase = 'errore'; s.errore = motivo === ERRORI.NON_CARICATO ? ERRORI.RETE : motivo; s.erroreT = 0;
    partita = null;
  }
  function azzeraStanza() {
    chiudiTutto(false);
    Object.assign(s, {
      fase: 'menu', ruolo: null, codice: '', cifre: '', aperta: false, connesso: false, errore: null, gioco: null,
      conto: 0, restante: D.DURATA_PARTITA, punti: [0, 0], risultato: null, pausaLocale: false, pausaRemota: false,
      pausaT: 0, finale: false, rivMia: false, rivAltra: false, attesaT: 0, erroreT: 0, finaleT: 0,
    });
    s.mia = { pers: 'a', liv: 'facile', pronto: false };
    s.altra = { pers: 'b', liv: 'facile', pronto: false };
    partita = null; fx = []; evPendenti = []; amb.corsa?.ferma(); amb.stella?.ferma();
  }
  function attacca(c) {
    canale = c;
    s.connesso = true; s.attesaT = 0;
    c.suMessaggio((dato) => { try { ricevi(D.validaMessaggio(dato)); } catch { /* un messaggio storto non ferma il gioco */ } });
    c.suChiusura(() => { if (canale === c) { canale = null; if (s.fase !== 'menu' && s.fase !== 'errore' && s.fase !== 'tastierino') errore('persa'); } });
    invia({ t: 'ciao', v: D.VERSIONE_PROTOCOLLO });
  }
  const callback = () => ({
    suAperta: () => { s.aperta = true; s.attesaT = 0; },
    suConnesso: (c) => attacca(c),
    suErrore: (motivo) => {
      if (motivo === ERRORI.ID_OCCUPATO && host() && tentativi++ < 6) { // codice gia' preso: ne provo un altro
        try { stanza?.chiudi(); } catch { /* niente */ }
        s.codice = D.codiceStanza(rng);
        stanza = rete.apriStanza(s.codice, callback());
        return;
      }
      errore(motivo);
    },
  });

  // ---------- scelte e partenza ----------
  function mandaScelta() { invia({ t: 'scelta', pers: s.mia.pers, liv: s.mia.liv, pronto: s.mia.pronto }); }
  function controllaPartenza() {
    if (host() && s.fase === 'lobby' && s.gioco && s.mia.pronto && s.altra.pronto) avvia();
  }
  function avvia() {
    seed = D.nuovoSeme(rng);
    const m = amb.misure();
    invia({ t: 'via', g: s.gioco, seed, w: Math.round(m.w), durata: s.durata });
    iniziaConto();
  }
  function iniziaConto() {
    s.fase = 'conto'; s.conto = D.CONTO_ALLA_ROVESCIA; s.restante = s.durata; s.punti = [0, 0];
    s.finale = false; s.finaleT = 0; s.risultato = null; s.pausaLocale = false; s.pausaRemota = false; s.pausaT = 0;
    s.rivMia = false; s.rivAltra = false; s.mia.pronto = false; s.altra.pronto = false;
    tDito = tStato = tCorsa = tTempo = 0; nStato = 0; ultimoN = -1; fineAltro = null; fineOspite = null; fx = []; evPendenti = [];
    const m = amb.misure();
    if (s.gioco === 'acchiappa') {
      partita = L.creaStato({
        modalita: 'due', w: m.w, aspectPg: amb.proporzione(s.mia.pers), aspectAvv: amb.proporzione(s.altra.pers),
        aspectCattivo: amb.proporzione('cattivo'), margineBasso: m.mb, margineAlto: m.ma, avv: true,
      });
      partita.pg.livello = s.mia.liv; partita.avv.livello = s.altra.liv;
      partita.pg.area = s.mia.liv === 'facile' ? D.AREA_FACILE : 1;
      partita.avv.area = s.altra.liv === 'facile' ? D.AREA_FACILE : 1;
      if (!host()) { // l'ospite non simula: ha solo un'immagine dello stato dell'host (pg = io, avv = l'host)
        partita.pg.x = partita.pg.mira = partita.w * 0.75;
        partita.avv.x = partita.avv.mira = partita.w * 0.25;
      }
    } else if (s.gioco === 'stella') {
      ultimoOspite = { p: 0, tg: 0 };
      amb.stella.inizia(s.mia.liv, s.mia.pers, { rng: L.creaRng(seed), versus: { ...D.HANDICAP_STELLA[s.mia.liv] }, rivale: s.altra.pers });
      partita = null;
    } else {
      rngCorsa = L.creaRng(seed);
      amb.corsa.inizia(s.mia.liv, s.mia.pers, { versus: { ...D.HANDICAP_CORSA[s.mia.liv] }, rivale: s.altra.pers });
      partita = null;
    }
  }

  // ---------- messaggi in arrivo ----------
  function ricevi(m) {
    if (!m || s.fase === 'errore') return;
    switch (m.t) {
      case 'ciao':
        if (m.v !== D.VERSIONE_PROTOCOLLO) { errore('versione'); return; }
        if (s.fase === 'attesa' || s.fase === 'collegando') { s.fase = 'lobby'; s.attesaT = 0; mandaScelta(); }
        break;
      case 'scelta':
        if (s.fase !== 'lobby') break;
        s.altra = { pers: m.pers, liv: m.liv, pronto: m.pronto };
        controllaPartenza();
        break;
      case 'gioco':
        if (s.fase !== 'lobby' || host()) break;
        s.gioco = m.g; s.mia.pronto = false; mandaScelta();
        break;
      case 'via':
        if (s.fase !== 'lobby' && !(s.fase === 'fine' && s.rivMia)) break;
        if (host()) break;
        s.gioco = m.g; seed = m.seed; s.durata = m.durata; iniziaConto();
        break;
      case 'tempo':
        if (s.fase !== 'partita' || host()) break;
        s.restante = m.r;
        if (m.r <= 0 && !s.finale) fineTempoOspite();
        break;
      case 'dito':
        if (s.fase === 'partita' && host() && partita) L.impostaMiraAvv(partita, m.x * partita.w);
        break;
      case 'stato': riceviStato(m); break;
      case 'corsa':
        if (s.fase === 'partita' || s.fase === 'conto') {
          amb.corsa.impostaRivale(m);
          fineAltro = D.punteggioCorsa(m);
        }
        break;
      case 'stella':
        if (s.gioco === 'stella' && (s.fase === 'partita' || s.fase === 'conto')) {
          ultimoOspite = { p: m.p, tg: m.tg };
          amb.stella.impostaRivale(m);
        }
        break;
      case 'fine':
        if (host() && s.fase === 'partita' && s.gioco === 'stella') fineOspite = m.punti; // l'arbitro decide nel ciclo
        else if (host() && s.fase === 'partita' && s.gioco === 'corsa') { // puo' arrivare un attimo prima dello scadere dell'host
          if (s.finale) chiudiCorsa(m.punti); else fineOspite = m.punti;
        }
        break;
      case 'esito':
        if (!host() && (s.fase === 'partita' || s.fase === 'conto')) terminaConEsito(m.punti[1], m.punti[0]);
        break;
      case 'pausa': s.pausaRemota = true; break;
      case 'riprendi': s.pausaRemota = false; break;
      case 'rivincita':
        if (s.fase !== 'fine') break;
        s.rivAltra = true;
        if (host() && s.rivMia) avvia();
        break;
      case 'addio': errore(m.m === 'pausa' ? 'pausa' : 'persa'); break;
      default: break;
    }
  }
  function riceviStato(m) {
    if (host() || s.gioco !== 'acchiappa' || !partita || (s.fase !== 'partita' && s.fase !== 'conto')) return;
    if (m.n <= ultimoN) return; // vecchio o duplicato
    ultimoN = m.n;
    s.restante = m.r;
    partita.oggetti = D.applicaOggetti(partita.oggetti, m.og, partita.w, L.RAGGIO_OGGETTO);
    const me = partita.pg, altro = partita.avv;
    altro.x = altro.mira = m.a[0] * partita.w; // l'host
    me.stordito = m.a[3] || 0; altro.stordito = m.a[2] || 0;
    me.punti = m.p[1]; altro.punti = m.p[0];
    if (m.c) {
      const c = partita.cattivo;
      c.x = m.c[0] * partita.w; c.y = m.c[1]; c.carica = m.c[2];
      c.stato = c.carica > 0 ? 'carica' : 'cammina';
    }
    for (const e of m.ev) {
      // e = [tipo (0 presa, 1 cattivo), chi (0 host, 1 ospite), x normalizzata]
      const mio = e[1] === 1;
      fx.push({ tipo: e[0] === 0 ? 'presa' : 'cattivo', mio, x: e[2] * partita.w, y: (mio ? me : altro).y });
    }
  }

  // ---------- fine partita ----------
  function terminaConEsito(miei, altrui) {
    s.punti = [miei, altrui];
    s.risultato = miei > altrui ? 'vinto' : miei < altrui ? 'perso' : 'pareggio';
    s.fase = 'fine'; s.finale = false; s.pausaLocale = false; s.pausaRemota = false;
    amb.corsa?.ferma(); amb.stella?.ferma();
  }
  function chiudiCorsa(puntiOspite) { // host: Scappa
    const c = amb.corsa.stato();
    const miei = c ? D.punteggioCorsa(c) : 0;
    invia({ t: 'esito', punti: [miei, puntiOspite] });
    terminaConEsito(miei, puntiOspite);
  }
  const mioStella = () => { // il mio punteggio di Stella (arrivo con tempo, oppure strada fatta)
    const c = amb.stella.stato();
    return c ? punteggioStella({ arrivato: c.arrivato, tempo: c.tempoArrivo, p: c.p }) : 0;
  };
  const puntiOspiteStella = () => (fineOspite != null ? fineOspite : punteggioStella({ p: ultimoOspite.p }));
  function chiudiStella() { // host: arbitro
    const miei = mioStella(), altrui = puntiOspiteStella();
    invia({ t: 'esito', punti: [miei, altrui] });
    terminaConEsito(miei, altrui);
  }
  // L'host decide quando ha le informazioni giuste: chi arriva prima nel TEMPO DI GIOCO vince, anche se il
  // messaggio dell'altro viaggia piano. Se l'ospite e' arrivato a tempo T l'host gioca fino a T; se l'host e'
  // arrivato aspetta l'ospite finche' il suo tempo non supera quello dell'host (o ATTESA_FINE).
  function arbitroStella() {
    const c = amb.stella.stato();
    if (!c) return;
    const ospArrivato = fineOspite != null && haArrivato(fineOspite);
    if (c.arrivato) {
      if (fineOspite != null || ultimoOspite.tg >= c.tempoArrivo || s.finaleT > ATTESA_FINE) chiudiStella();
    } else if (ospArrivato) {
      const tOsp = tempoDaPunteggio(fineOspite);
      if (c.t >= tOsp) chiudiStella();
    } else if (s.finale && (fineOspite != null || s.finaleT > ATTESA_FINE)) chiudiStella(); // tempo scaduto
  }
  function fineTempoOspite() { // ospite: il tempo e' scaduto, manda il punteggio finale
    s.finale = true; s.finaleT = 0; s.restante = 0;
    if (s.gioco === 'stella') invia({ t: 'fine', punti: mioStella() });
    if (s.gioco === 'corsa') {
      const c = amb.corsa.stato();
      invia({ t: 'fine', punti: c ? D.punteggioCorsa(c) : 0 });
    }
  }
  function fineTempoHost() {
    s.finale = true; s.finaleT = 0; s.restante = 0;
    invia({ t: 'tempo', r: 0 });
    if (s.gioco === 'stella') arbitroStella();
    else if (s.gioco === 'corsa' && fineOspite != null) chiudiCorsa(fineOspite);
    else if (s.gioco === 'acchiappa') {
      const p0 = partita.pg.punti, p1 = partita.avv.punti;
      invia({ t: 'esito', punti: [p0, p1] });
      terminaConEsito(p0, p1);
    }
  }

  // ---------- comandi dell'interfaccia ----------
  function premi(id) {
    if (s.fase === 'menu') {
      if (id === 'd_crea' || id === 'd_entra') {
        if (!online()) { errore(ERRORI.OFFLINE); return; }
        s.attesaT = 0;
        if (id === 'd_crea') {
          s.ruolo = 'host'; s.fase = 'attesa'; s.codice = D.codiceStanza(rng); s.mia.pers = 'a'; s.altra.pers = 'b'; tentativi = 0;
          stanza = rete.apriStanza(s.codice, callback());
        } else {
          s.ruolo = 'ospite'; s.fase = 'tastierino'; s.cifre = ''; s.mia.pers = 'b'; s.altra.pers = 'a';
        }
      }
    } else if (s.fase === 'tastierino') {
      if (/^d_c\d$/.test(id)) { if (s.cifre.length < 4) s.cifre += id[3]; }
      else if (id === 'd_canc') s.cifre = s.cifre.slice(0, -1);
      else if (id === 'd_ok' && D.codiceValido(s.cifre)) {
        s.codice = s.cifre; s.fase = 'collegando'; s.attesaT = 0;
        stanza = rete.entraStanza(s.codice, callback());
      }
    } else if (s.fase === 'lobby') {
      switch (id) {
        case 'd_acchiappa': case 'd_corsa': case 'd_stella':
          if (!host()) break;
          s.gioco = id === 'd_corsa' ? 'corsa' : id === 'd_stella' ? 'stella' : 'acchiappa'; s.mia.pronto = false;
          invia({ t: 'gioco', g: s.gioco }); mandaScelta();
          break;
        case 'd_pa': case 'd_pb': s.mia.pers = id === 'd_pa' ? 'a' : 'b'; s.mia.pronto = false; mandaScelta(); break;
        case 'd_facile': case 'd_sfida': s.mia.liv = id === 'd_facile' ? 'facile' : 'sfida'; s.mia.pronto = false; mandaScelta(); break;
        case 'd_pronto':
          if (!s.gioco) break;
          s.mia.pronto = !s.mia.pronto; mandaScelta(); controllaPartenza();
          break;
        default: break;
      }
    } else if (s.fase === 'fine') {
      if (id === 'd_rivincita' && canale && !s.rivMia) {
        s.rivMia = true; invia({ t: 'rivincita' });
        if (host() && s.rivAltra) avvia();
      }
    }
  }

  // x del dito in coordinate del mondo di gioco (Acchiappa)
  function mira(x) {
    if (s.fase === 'partita' && partita && !s.pausaLocale && !s.pausaRemota) L.impostaMira(partita, x);
  }
  function tocco() {
    if (s.fase === 'partita' && s.gioco === 'corsa' && !s.pausaLocale && !s.pausaRemota && !s.finale) amb.corsa.tocco();
  }
  function tieni(giu) { // dito giu'/su (Stella)
    if (s.gioco !== 'stella' || !amb.stella) return;
    if (!giu) amb.stella.tieni(false);
    else if (s.fase === 'partita' && !s.pausaLocale && !s.pausaRemota && !s.finale) amb.stella.tieni(true);
  }
  function sospendi() {
    if ((s.fase === 'partita' || s.fase === 'conto') && !s.pausaLocale) { s.pausaLocale = true; invia({ t: 'pausa' }); }
  }
  function riprendi() {
    if (s.pausaLocale) { s.pausaLocale = false; invia({ t: 'riprendi' }); }
  }
  function esci() {
    chiudiTutto(true);
    azzeraStanza();
  }
  function ridimensiona(w, mb, ma) {
    if (partita && w > 0) L.ridimensiona(partita, w, mb, ma);
  }

  // ---------- ciclo ----------
  function aggiorna(dt) {
    if (s.fase === 'errore') {
      s.erroreT += dt;
      if (s.erroreT > TEMPO_ERRORE && amb.suHome) amb.suHome();
      return;
    }
    const inAttesa = s.fase === 'collegando' || (s.fase === 'attesa' && (!s.aperta || s.connesso));
    if (inAttesa) { s.attesaT += dt; if (s.attesaT > D.TIMEOUT_CONNESSIONE) errore('timeout'); return; }
    if (s.fase !== 'conto' && s.fase !== 'partita') return;
    if (s.pausaLocale || s.pausaRemota) {
      s.pausaT += dt;
      if (s.pausaT > D.TIMEOUT_BACKGROUND) errore('pausa');
      return;
    }
    s.pausaT = 0;
    if (s.fase === 'conto') {
      s.conto -= dt;
      if (s.conto <= 0) s.fase = 'partita';
      return;
    }
    if (s.finale) { // tempo scaduto: si aspetta solo il verdetto
      s.finaleT += dt;
      if (host() && s.gioco === 'stella') arbitroStella();
      else if (host() && s.gioco === 'corsa' && s.finaleT > ATTESA_FINE) chiudiCorsa(fineAltro ?? 0);
      else if (!host() && s.finaleT > ATTESA_ESITO) errore('rete');
      return;
    }
    s.restante = Math.max(0, s.restante - dt);
    if (host()) {
      tTempo += dt;
      if (tTempo >= 1 / HZ_TEMPO) { tTempo = 0; invia({ t: 'tempo', r: Math.round(s.restante * 10) / 10 }); }
    }
    if (s.gioco === 'acchiappa') aggiornaAcchiappa(dt); else if (s.gioco === 'stella') aggiornaStellaDue(dt); else aggiornaCorsa(dt);
    if (s.fase !== 'partita') return; // la partita puo' chiudersi dentro l'aggiornamento
    if (host() && s.restante <= 0 && !s.finale) fineTempoHost();
    else if (!host() && s.restante <= 0 && s.gioco !== 'acchiappa' && !s.finale) fineTempoOspite();
  }
  function aggiornaAcchiappa(dt) {
    const st = partita;
    if (host()) {
      for (const e of L.aggiorna(st, dt, rng)) {
        if (e.tipo === 'presa' || e.tipo === 'cattivo') {
          fx.push({ tipo: e.tipo, mio: e.chi === 0, x: e.x, y: e.y });
          evPendenti.push([e.tipo === 'presa' ? 0 : 1, e.chi, +(e.x / st.w).toFixed(4)]);
        } else if (e.tipo === 'lancio') fx.push({ tipo: 'lancio', mio: true, x: e.x, y: e.y });
      }
      s.punti = [st.pg.punti, st.avv.punti];
      tStato += dt;
      if (tStato >= 1 / HZ_STATO) {
        tStato = 0;
        const m = D.impacchettaStato(st, ++nStato, s.restante);
        m.ev = evPendenti; evPendenti = [];
        invia(m);
      }
    } else {
      L.muoviP(st.pg, dt);
      D.interpolaOspite(st.oggetti, dt);
      st.cattivo.fase += dt;
      s.punti = [st.pg.punti || 0, st.avv.punti || 0];
      tDito += dt;
      if (tDito >= 1 / HZ_DITO) { tDito = 0; invia({ t: 'dito', x: +(st.pg.mira / st.w).toFixed(4) }); }
    }
  }
  function aggiornaStellaDue(dt) {
    amb.stella.aggiorna(dt);
    const c = amb.stella.stato();
    if (!c) return;
    s.punti = [punteggioStella({ p: c.p }), punteggioStella({ p: ultimoOspite.p })];
    tCorsa += dt;
    const arrivo = c.arrivato;
    if (arrivo || tCorsa >= 1 / HZ_CORSA) {
      tCorsa = 0;
      invia({ t: 'stella', p: +c.p.toFixed(4), s: +c.t.toFixed(3), m: !!c.muove, c: c.preso > 0 });
    }
    if (arrivo) {
      s.finale = true; s.finaleT = 0;
      if (host()) arbitroStella();
      else invia({ t: 'fine', punti: mioStella() });
    } else if (host()) arbitroStella();
  }
  function aggiornaCorsa(dt) {
    amb.corsa.aggiorna(dt, rngCorsa);
    const c = amb.corsa.stato();
    if (!c) return;
    const mio = D.punteggioCorsa(c);
    s.punti = [mio, fineAltro ?? 0];
    tCorsa += dt;
    if (tCorsa >= 1 / HZ_CORSA) {
      tCorsa = 0;
      invia({ t: 'corsa', metri: c.metri, stelle: c.stelle, y: c.pg.y, pen: c.pen, colpi: c.colpi, inv: c.invuln, aria: !!c.pg.aria });
    }
  }

  return {
    get stato() { return s; },
    get partita() { return partita; },
    get seed() { return seed; },
    premi, mira, tocco, tieni, aggiorna, sospendi, riprendi, esci, ridimensiona, errore,
    prendiFx() { const f = fx; fx = []; return f; },
  };
}
