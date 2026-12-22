import { Chess } from '../vendor/chess.js';

export const CLASSES = {
  brilliant:  { label: 'Brillant',    icon: '!!', color: '#35d0ba' },
  great:      { label: 'Très bon',    icon: '!',  color: '#6aa5f2' },
  best:       { label: 'Meilleur',    icon: '★',  color: '#8fce5a' },
  excellent:  { label: 'Excellent',   icon: '✓',  color: '#a9d487' },
  good:       { label: 'Bon',         icon: '•',  color: '#b9c9a8' },
  book:       { label: 'Théorie',     icon: '≡',  color: '#cfa987' },
  forced:     { label: 'Forcé',       icon: '→',  color: '#b8afc2' },
  inaccuracy: { label: 'Imprécision', icon: '?!', color: '#ffd35c' },
  mistake:    { label: 'Erreur',      icon: '?',  color: '#ffa04d' },
  miss:       { label: 'Occasion manquée', icon: '✕', color: '#ff8b80' },
  blunder:    { label: 'Gaffe',       icon: '??', color: '#ff5252' },
};
export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
// Pour repérer un sacrifice, un pion compte moins : donner une pièce contre deux pions reste un sacrifice.
const SAC = { ...VAL, p: 0.5 };
const other = c => (c === 'w' ? 'b' : 'w');
export const epd = fen => fen.split(' ').slice(0, 4).join(' ');

// Points attendus pour les Blancs, de 0 à 1 (formule publiée par Lichess).
export function winWhite(s) {
  if (s.mate !== undefined) return s.mate > 0 ? 1 : 0;
  if (s.end !== undefined) return s.end;
  return 1 / (1 + Math.exp(-0.00368208 * s.cp));
}
export const winFor = (s, c) => (c === 'w' ? winWhite(s) : 1 - winWhite(s));

export function fmtScore(s) {
  if (s.end !== undefined) return s.end === 1 ? '1-0' : s.end === 0 ? '0-1' : '½';
  if (s.mate !== undefined) return (s.mate < 0 ? '-' : '') + 'M' + Math.abs(s.mate);
  const v = s.cp / 100;
  return (v > 0 ? '+' : '') + (Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
}

// Position finie : le résultat remplace l'évaluation.
export function terminalScore(chess) {
  if (chess.isCheckmate()) return { end: chess.turn() === 'w' ? 0 : 1 };
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { end: 0.5 };
  return null;
}

export function parseGame(pgn) {
  const c = new Chess();
  c.loadPgn(pgn);
  const history = c.history({ verbose: true });
  if (!history.length) throw new Error('Cette partie ne contient aucun coup.');
  const comments = new Map(c.getComments().map(x => [x.fen, x.comment]));
  const start = history[0].before;
  const plies = history.map(m => ({
    san: m.san, uci: m.lan, from: m.from, to: m.to, color: m.color, piece: m.piece,
    captured: m.captured, promotion: m.promotion, before: m.before, after: m.after,
    clock: /\[%clk ([\d:.]+)\]/.exec(comments.get(m.after) || '')?.[1] ?? null,
  }));
  const headers = c.getHeaders();
  const [base, inc] = (/^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec(headers.TimeControl || '') || []).slice(1).map(x => +(x || 0));
  const sec = t => t.split(':').reduce((a, x) => a * 60 + +x, 0);
  const left = { w: base, b: base };
  for (const p of plies) {
    if (!p.clock) continue;
    const t = sec(p.clock);
    if (left[p.color] !== undefined) p.spent = Math.max(0, left[p.color] - t + (inc || 0));
    left[p.color] = t;
  }
  return { headers, start, plies, drawByRule: c.isThreefoldRepetition() || c.isDrawByFiftyMoves() };
}

// Ce que `side` gagne au mieux en capturant sur `sq` (échanges complets, rayons X compris).
function exchange(chess, sq, side) {
  const target = chess.get(sq);
  if (!target || target.color === side) return 0;
  const att = chess.attackers(sq, side).map(s => [s, chess.get(s)]).sort((a, b) => SAC[a[1].type] - SAC[b[1].type]);
  if (!att.length) return 0;
  const [from, piece] = att[0];
  chess.remove(from); chess.remove(sq); chess.put(piece, sq);
  let gain;
  if (piece.type === 'k' && chess.attackers(sq, other(side)).length) gain = 0;
  else gain = SAC[target.type] - exchange(chess, sq, other(side));
  chess.remove(sq); chess.put(piece, from); chess.put(target, sq);
  return Math.max(0, gain);
}
function bestExchange(fen, side) {
  const c = new Chess(fen, { skipValidation: true });
  let best = 0;
  for (const row of c.board()) for (const p of row)
    if (p && p.color !== side && p.type !== 'k') best = Math.max(best, exchange(c, p.square, side));
  return best;
}

// Vrai si le coup laisse l'adversaire prendre une pièce contre moins que sa valeur.
export function isSacrifice(ply) {
  if (ply.promotion) return false;
  const taken = ply.captured ? SAC[ply.captured] : 0;
  const c = new Chess(ply.after);
  for (const m of c.moves({ verbose: true })) {
    if (!m.captured || m.captured === 'p' || m.promotion) continue;
    if (SAC[m.captured] - bestExchange(m.after, ply.color) - taken >= 2) return true;
  }
  return false;
}

// Pièces prises et avantage matériel, pour l'affichage à côté des joueurs.
export function captured(fen) {
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 }, n = {};
  for (const ch of fen.split(' ')[0]) n[ch] = (n[ch] || 0) + 1;
  const lost = up => Object.keys(full).flatMap(t => Array(Math.max(0, full[t] - (n[up ? t.toUpperCase() : t] || 0))).fill(t));
  return { w: lost(false), b: lost(true), diff: materialBalance(fen, 'w') };
}

export function materialBalance(fen, color) {
  let t = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VAL[ch.toLowerCase()];
    if (v && v < 100) t += (ch === ch.toUpperCase()) === (color === 'w') ? v : -v;
  }
  return t;
}

// Analyse toutes les positions en parallèle sur plusieurs moteurs.
export async function evaluateGame(game, engines, opts) {
  const n = game.plies.length, evals = new Array(n + 1).fill(null);
  const moves = game.plies.map(p => p.uci);
  let next = 0, done = 0;
  const work = async engine => {
    while (next <= n && !opts.cancelled()) {
      const i = next++;
      const end = i === n && game.drawByRule ? { end: 0.5 } : terminalScore(new Chess(i ? game.plies[i - 1].after : game.start));
      if (end) evals[i] = [{ score: end, pv: [], depth: 0 }];
      else {
        const lines = await engine.analyse(game.start, moves.slice(0, i), {
          depth: opts.depth, movetime: opts.movetime, multipv: 2, cancelled: opts.cancelled,
        });
        if (opts.cancelled()) return;
        if (!lines.length) throw new Error("Stockfish n'a pas répondu pour une position. Relance l'analyse.");
        evals[i] = lines.map(l => ({ ...l, pv: l.pv.slice(0, 12) }));
      }
      opts.onProgress(++done, n + 1, evals);
    }
  };
  await Promise.all(engines.map(work));
  return opts.cancelled() ? null : evals;
}

// Si la position suivante montre que le coup joué valait mieux que le « meilleur » trouvé,
// c'est que la recherche s'était arrêtée trop tôt : on corrige en remontant la partie.
export function refine(game, evals) {
  for (let i = game.plies.length - 1; i >= 0; i--) {
    const { color: c, uci } = game.plies[i], best = evals[i][0], next = evals[i + 1][0];
    if (winFor(next.score, c) <= winFor(best.score, c) + 0.02) continue;
    const s = next.score, up = c === 'w' ? 1 : -1;
    const score = s.end === 0.5 ? { cp: 0 } : s.end !== undefined ? { mate: up } : s.mate !== undefined ? { mate: s.mate + up } : { ...s };
    const others = evals[i].filter(l => l.pv[0] !== uci).slice(0, 1);
    evals[i] = [{ depth: best.depth, score, pv: [uci, ...next.pv].slice(0, 12) }, ...others];
  }
  return evals;
}

export function classify(game, evals, book) {
  const out = [];
  let inBook = true, opening = null;
  const standard = epd(game.start) === epd(new Chess().fen());
  game.plies.forEach((ply, i) => {
    const lines = evals[i], after = evals[i + 1][0].score, c = ply.color;
    const best = lines[0], second = lines[1];
    const isBest = best.pv[0] === ply.uci;
    const pBest = winFor(best.score, c), pAfter = winFor(after, c);
    const loss = isBest ? 0 : Math.max(0, pBest - pAfter);
    const legal = new Chess(ply.before).moves().length;
    const prev = out[i - 1];
    let cls;

    const known = standard ? book.pos[epd(ply.after)] : undefined;
    if (known === undefined) inBook = false;
    else if (inBook && known >= 0) opening = book.names[known];

    if (inBook && loss < 0.1) cls = 'book';
    else if (legal === 1) cls = 'forced';
    else if (after.end === (c === 'w' ? 1 : 0)) cls = 'best'; // mat donné
    else {
      cls = loss === 0 ? 'best' : loss <= 0.02 ? 'excellent' : loss <= 0.05 ? 'good'
        : loss <= 0.1 ? 'inaccuracy' : loss <= 0.2 ? 'mistake' : 'blunder';
      const pSecond = second ? winFor(second.score, c) : 0;
      if (loss <= 0.02 && pAfter >= 0.45 && (isBest ? pSecond : pBest) < 0.95 && isSacrifice(ply)) cls = 'brilliant';
      else if (isBest && second) {
        // Seul coup qui change l'issue, hors reprise évidente.
        const recapture = ply.captured && i && game.plies[i - 1].captured && game.plies[i - 1].to === ply.to;
        if (pBest - pSecond >= 0.15 && pBest >= 0.4 && pSecond < 0.8 && !recapture) cls = 'great';
      } else if ((cls === 'mistake' || cls === 'blunder') && prev && prev.loss > 0.1 && pBest >= 0.7 && pAfter >= 0.35) cls = 'miss';
    }
    out.push({
      cls, loss, isBest, bestUci: best.pv[0], accuracy: moveAccuracy(loss * 100),
      opening: inBook ? opening : null,
    });
  });
  return { moves: out, opening };
}

const moveAccuracy = d => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669 + (d === 0 ? 1 : 0)));

// Précision : moyenne pondérée par la volatilité et moyenne harmonique (méthode Lichess).
export function accuracies(game, evals, moves) {
  const wins = evals.map(e => winWhite(e[0].score) * 100);
  const size = Math.max(2, Math.min(8, Math.floor(moves.length / 10)));
  const std = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
  const weights = moves.map((_, i) => {
    const s = Math.max(0, i + 2 - size);
    return Math.max(0.5, Math.min(12, std(wins.slice(s, Math.max(s + size, i + 2)))));
  });
  const phases = phaseOf(game);
  // [indulgente, Lichess, sévère] : dans cet ordre, le score ne peut que baisser.
  const calc = idx => {
    if (!idx.length) return null;
    let sw = 0, s = 0, h = 0, m = 0;
    for (const i of idx) { sw += weights[i]; s += weights[i] * moves[i].accuracy; h += 1 / Math.max(1, moves[i].accuracy); m += moves[i].accuracy; }
    const mean = m / idx.length, weighted = s / sw, harmonic = idx.length / h;
    return [Math.max(mean, weighted), (weighted + harmonic) / 2, Math.min(weighted, harmonic)];
  };
  const res = {};
  for (const c of ['w', 'b']) {
    const idx = moves.map((_, i) => i).filter(i => game.plies[i].color === c);
    res[c] = { total: calc(idx) };
    for (const p of ['opening', 'middle', 'end']) res[c][p] = calc(idx.filter(i => phases[i] === p));
  }
  return res;
}

// Ouverture tant que les pièces sont peu échangées ou développées ; finale à 6 pièces ou moins.
function phaseOf(game) {
  let phase = 'opening';
  return game.plies.map(p => {
    const rows = p.before.split(' ')[0].split('/');
    const pieces = (rows.join('').match(/[nbrq]/gi) || []).length;
    const back = Math.min((rows[7].match(/[NBRQK]/g) || []).length, (rows[0].match(/[nbrqk]/g) || []).length);
    if (phase === 'opening' && (pieces <= 10 || back < 4)) phase = 'middle';
    if (pieces <= 6) phase = 'end';
    return phase;
  });
}

const FIG = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
export const figurine = san => san.replace(/[KQRBN]/g, x => FIG[x]);

export function pvToSan(fen, pv, max = 10) {
  const c = new Chess(fen), out = [];
  for (const u of pv.slice(0, max)) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return { sans: out, fen: c.fen() };
}

// Commentaire en français, tiré uniquement de ce que le moteur a calculé.
export function explain(game, evals, moves, i) {
  const ply = game.plies[i], m = moves[i], c = ply.color;
  const before = evals[i][0], after = evals[i + 1][0];
  const mateFor = s => (s.mate === undefined ? 0 : c === 'w' ? s.mate : -s.mate);
  const out = [];
  const bestSan = m.bestUci ? pvToSan(ply.before, [m.bestUci]).sans[0] : null;
  switch (m.cls) {
    case 'book': out.push(m.opening ? `Coup de théorie : ${m.opening.slice(4)}.` : 'Coup de théorie.'); break;
    case 'forced': out.push("C'était le seul coup légal."); break;
    case 'brilliant': out.push("Un sacrifice de pièce qui fonctionne : l'adversaire peut prendre, mais ta position tient."); break;
    case 'great': out.push('Le seul bon coup ici : tous les autres étaient nettement moins bons.'); break;
    case 'best': out.push(ply.san.endsWith('#') ? 'Échec et mat.' : "Le premier choix de Stockfish."); break;
    case 'excellent': out.push('Presque aussi fort que le meilleur coup.'); break;
    case 'good': out.push('Un coup correct, mais il y avait un peu mieux.'); break;
  }
  if (BAD.has(m.cls)) {
    const mb = mateFor(before.score), ma = mateFor(after.score);
    if (mb > 0 && ma <= 0) out.push(`Un mat en ${mb} était possible.`);
    else if (ma < 0 && mb >= 0) out.push(`Ce coup permet un mat en ${-ma}.`);
    else {
      // Bilan matériel au fil de la suite prévue ; deux positions de suite pour ignorer un échange en cours.
      const swing = (fen, pv, k) => {
        const d = n => materialBalance(pvToSan(fen, pv, n).fen, c) - materialBalance(fen, c);
        return [d(k), d(k + 1)];
      };
      const lost = -Math.max(...swing(ply.after, after.pv, 5)), won = Math.min(...swing(ply.before, before.pv, 6));
      if (lost >= 2) out.push(lost >= 8 ? 'Ce coup perd du matériel décisif.' : lost >= 5 ? 'Ce coup perd au moins une tour ou l\'équivalent.' : lost >= 3 ? 'Ce coup perd une pièce ou l\'équivalent.' : 'Ce coup perd du matériel.');
      else if (won >= 2) out.push('Tu pouvais gagner du matériel.');
      else out.push({ inaccuracy: 'Ta position devient un peu moins bonne.', mistake: 'Ce coup abîme nettement ta position.', miss: "L'adversaire venait de se tromper et l'occasion est passée.", blunder: 'Ce coup fait basculer la partie.' }[m.cls]);
    }
  }
  if (c !== game.side) for (let k = 0; k < out.length; k++)
    out[k] = out[k].replace('ta position tient', 'sa position tient').replace('Ta position', 'Sa position').replace('ta position', 'sa position').replace('Tu pouvais', 'Il y avait moyen de').replace("L'adversaire venait de se tromper et l'occasion est passée", game.side ? "Tu venais de te tromper et l'adversaire n'en a pas profité" : "L'autre camp venait de se tromper et l'occasion est passée").replace("l'adversaire peut prendre", game.side ? 'tu peux prendre' : "l'autre camp peut prendre");
  return { text: out.join(' '), bestSan: m.isBest || m.cls === 'book' || ply.san.endsWith('#') ? null : bestSan };
}
