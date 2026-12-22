import { Chess } from '../vendor/chess.js';
import { Board } from './board.js';
import { Engine, ENGINES, hasFullEngine } from './engine.js';
import { listArchives, loadArchive } from './chesscom.js';
import {
  CLASSES, BAD, parseGame, evaluateGame, classify, accuracies, explain, fmtScore, winWhite, winFor,
  terminalScore, figurine, pvToSan,
} from './analysis.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const uciMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const icon = cls => `<span class="ic" style="background:${CLASSES[cls].color}" aria-hidden="true">${CLASSES[cls].icon}</span>`;
const evTag = s => `<span class="ev ${winWhite(s) < 0.5 ? 'neg' : ''}">${fmtScore(s)}</span>`;

const book = fetch('openings.json').then(r => r.json());
book.catch(() => {});

/* ---------- Accueil : liste des parties ---------- */
let user = '', archives = [], games = [], listToken = 0;
const TC = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Différé' };

async function loadUser(name) {
  const token = ++listToken;
  user = name.trim(); archives = []; games = [];
  $('gamesBox').hidden = true; $('homeMsg').className = 'msg'; $('homeMsg').textContent = 'Recherche des parties…';
  try {
    const found = await listArchives(user);
    if (token !== listToken) return;
    archives = found;
    if (!archives.length) { $('homeMsg').textContent = "Ce joueur n'a encore aucune partie."; return; }
    store.set('user', user);
    await loadMonth(token);
  } catch (e) { if (token === listToken) homeError(e); }
}
function homeError(e) { $('homeMsg').className = 'msg bad'; $('homeMsg').textContent = e.message; }

async function loadMonth(token = listToken) {
  $('more').disabled = true; $('more').textContent = 'Chargement…';
  try {
    let added = 0;
    while (archives.length && !added) { // saute les mois sans partie classique
      const list = await loadArchive(archives[0], user);
      if (token !== listToken) return;
      archives.shift(); games.push(...list); added = list.length;
    }
    $('homeMsg').textContent = ''; $('gamesBox').hidden = false; drawGames();
  } catch (e) { if (token === listToken) homeError(e); }
  finally {
    if (token === listToken) { $('more').disabled = false; $('more').textContent = 'Charger le mois précédent'; $('more').hidden = !archives.length; }
  }
}
function drawGames() {
  const shown = games.filter(g => (!$('tc').value || g.timeClass === $('tc').value) && (!$('res').value || g.outcome === $('res').value));
  $('gamesTitle').textContent = `${user} : ${shown.length} partie${shown.length > 1 ? 's' : ''}`;
  $('games').innerHTML = shown.map(g => {
    const o = g.side === 'w' ? g.black : g.white;
    const acc = g.accuracies ? g.accuracies[g.side === 'w' ? 'white' : 'black'] : null;
    return `<li><button data-i="${games.indexOf(g)}"><span class="o ${g.outcome}">${{ win: 'Victoire', loss: 'Défaite', draw: 'Nulle' }[g.outcome]}</span>
      <span class="n">contre <b>${esc(o.name)}</b> (${esc(o.rating)})</span><small class="r">${new Date(g.end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
      <small class="n">avec les ${g.side === 'w' ? 'Blancs' : 'Noirs'}${g.reason ? ', ' + esc(g.reason) : ''}${acc != null ? `, précision chess.com ${Number(acc).toFixed(1)}` : ''}</small><small class="r">${esc(TC[g.timeClass] || g.timeClass)}</small></button></li>`;
  }).join('') || '<li><p class="msg" style="padding:16px 8px">Aucune partie avec ces filtres dans les mois chargés.</p></li>';
}

/* ---------- Partie ouverte ---------- */
let G = null;       // { game, info, evals, moves, acc, opening }
let cur = 0;        // nombre de coups joués depuis le début
let vari = null;    // { base, moves:[{uci,san,after}], at }
let retry = null;   // { queue, k, state, text }
let run = null;     // analyse en cours
let live = null, liveJob = 0;

const board = new Board($('board'), onUserMove);

function openGame(info) {
  let game;
  try { game = parseGame(info.pgn); }
  catch (e) { throw new Error(e.message.startsWith('Cette partie') ? e.message : "Ce PGN n'est pas lisible. Vérifie qu'il est complet et qu'il ne contient qu'une partie."); }
  const h = game.headers;
  info.white ??= { name: h.White && h.White !== '?' ? h.White : 'Blancs', rating: h.WhiteElo };
  info.black ??= { name: h.Black && h.Black !== '?' ? h.Black : 'Noirs', rating: h.BlackElo };
  game.side = info.side || null;
  cancelRun(); stopLive();
  G = { game, info }; cur = 0; vari = null; retry = null;
  $('home').hidden = true; $('review').hidden = false; $('err').hidden = true;
  $('liveOn').checked = false;
  board.flip(info.side === 'b');
  scrollTo(0, 0);
  tab('sum'); restoreOrReset();
}
const cacheKey = () => `a:${G.info.id || G.game.plies.map(p => p.uci).join('')}:${$('engine').value}:${$('depth').value}`;
const CACHE_V = 1;
async function restoreOrReset() {
  const g = G, c = store.get(cacheKey(), null);
  g.evals = g.moves = null;
  drawAll();
  if (c?.v === CACHE_V && c.evals.length === g.game.plies.length + 1) await finish(g, c.evals);
}
function saveCache(evals) {
  const key = cacheKey();
  const idx = store.get('cacheIndex', []).filter(k => k !== key);
  const drop = () => { const k = idx.shift(); try { localStorage.removeItem(k); } catch {} };
  while (idx.length >= 40) drop();
  while (!store.set(key, { v: CACHE_V, evals }) && idx.length) drop();
  idx.push(key); store.set('cacheIndex', idx);
}

function cancelRun() {
  if (!run) return;
  run.cancelled = true; run.engines.forEach(e => e.destroy()); run = null;
  $('progress').hidden = true;
}
async function startAnalysis() {
  cancelRun(); stopLive(); $('liveOn').checked = false;
  const kind = $('engine').value, depth = +$('depth').value, g = G;
  const cores = navigator.hardwareConcurrency || 2;
  const count = Math.max(1, Math.min(kind === 'full' ? 2 : 4, cores - 1));
  const me = run = { cancelled: false, engines: [] };
  $('err').hidden = true; $('start').hidden = true; $('progress').hidden = false;
  $('prog').value = 0; $('progTxt').textContent = kind === 'full' ? 'Chargement du moteur complet…' : 'Démarrage de Stockfish…';
  try {
    me.engines = Array.from({ length: count }, () => new Engine(kind));
    const evals = await evaluateGame(g.game, me.engines, {
      depth, movetime: { 12: 4000, 16: 15000, 20: 60000 }[depth], cancelled: () => me.cancelled,
      onProgress: (d, n) => { if (!me.cancelled) { $('prog').value = d / n; $('progTxt').textContent = `Stockfish analyse la partie : ${Math.round(d / n * 100)} %`; } },
    });
    if (!evals || me.cancelled) return;
    saveCache(evals);
    await finish(g, evals);
  } catch (e) {
    if (me.cancelled) return;
    $('err').textContent = e.message; $('err').hidden = false; $('start').hidden = false;
  } finally {
    me.engines.forEach(e => e.destroy());
    if (run === me) { run = null; $('progress').hidden = true; }
  }
}
async function finish(g, evals) {
  let b;
  try { b = await book; } catch { b = { names: [], pos: {} }; }
  if (G !== g) return;
  const r = classify(g.game, evals, b);
  Object.assign(g, { evals, moves: r.moves, opening: r.opening, acc: accuracies(g.game, evals, r.moves) });
  drawAll();
}

/* ---------- Position affichée ---------- */
const fenAt = i => (i ? G.game.plies[i - 1].after : G.game.start);
function shown() {
  if (vari) {
    const m = vari.at ? vari.moves[vari.at - 1] : null;
    return { fen: m ? m.after : fenAt(vari.base), last: m?.uci, path: [...G.game.plies.slice(0, vari.base).map(p => p.uci), ...vari.moves.slice(0, vari.at).map(x => x.uci)] };
  }
  return { fen: fenAt(cur), last: cur ? G.game.plies[cur - 1].uci : null, path: G.game.plies.slice(0, cur).map(p => p.uci) };
}
function go(i) {
  if (!G) return;
  vari = null; retry = null;
  cur = Math.max(0, Math.min(G.game.plies.length, i)); drawPosition();
}
function step(d) {
  if (!G) return;
  if (vari) {
    const at = vari.at + d;
    if (at < 0) { const b = vari.base; if (retry) return; go(b - 1); return; }
    if (at <= vari.moves.length) { vari.at = at; drawPosition(); }
    return;
  }
  if (!retry) go(cur + d);
}
function onUserMove(uci) {
  if (retry) { if (retry.state === 'ask') return judge(uci); return board.set(shown().fen); }
  if (!vari && cur < G.game.plies.length && G.game.plies[cur].uci === uci) return go(cur + 1);
  const c = new Chess(shown().fen), m = c.move(uciMove(uci));
  if (vari) vari.moves.length = vari.at; else vari = { base: cur, moves: [], at: 0 };
  vari.moves.push({ uci, san: m.san, after: m.after }); vari.at++;
  if (!run) $('liveOn').checked = true;
  tab('moves'); drawPosition();
}

/* ---------- Analyse en direct ---------- */
function stopLive() { liveJob++; live?.engine.stop(); $('lines').innerHTML = ''; $('liveDepth').textContent = ''; }
function getLive() {
  const kind = $('engine').value;
  if (live && live.kind !== kind) { live.engine.destroy(); live = null; }
  live ??= { kind, engine: new Engine(kind) };
  return live.engine;
}
function updateLive() {
  stopLive();
  if (!$('liveOn').checked || $('review').hidden || run || retry) return;
  const job = liveJob, s = shown(), end = terminalScore(new Chess(s.fen));
  if (end) { drawBar(end); $('liveDepth').textContent = 'Partie terminée dans cette position'; return; }
  $('liveDepth').textContent = 'Démarrage…';
  let raf = 0;
  getLive().analyse(G.game.start, s.path, {
    depth: 24, multipv: 3, cancelled: () => job !== liveJob,
    onInfo: lines => {
      if (job !== liveJob || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (job !== liveJob) return;
        $('liveDepth').textContent = `profondeur ${lines[0].depth}`;
        $('lines').innerHTML = lines.map(l => `<li>${evTag(l.score)}<span>${esc(numbered(s.fen, l.pv))}</span></li>`).join('');
        drawBar(lines[0].score);
        if (vari) board.decorate({ ...board.deco, arrows: [{ uci: lines[0].pv[0], color: CLASSES.best.color }] });
      });
    },
  }).catch(e => {
    if (job !== liveJob) return;
    live = null; $('liveOn').checked = false; $('liveDepth').textContent = e.message;
  });
}
function numbered(fen, pv, max = 10) {
  let [, turn, , , , n] = fen.split(' '); n = +n;
  return pvToSan(fen, pv, max).sans.map((san, i) => {
    let t = figurine(san);
    if (turn === 'w') t = `${n}. ${t}`; else if (!i) t = `${n}... ${t}`;
    if (turn === 'b') n++; turn = turn === 'w' ? 'b' : 'w';
    return t;
  }).join(' ');
}

/* ---------- Rejouer ses erreurs ---------- */
function mistakesOf(side) {
  return G.moves.map((m, i) => i).filter(i => ['mistake', 'miss', 'blunder'].includes(G.moves[i].cls) && (!side || G.game.plies[i].color === side));
}
function startRetry(queue) {
  if (!queue.length) return;
  $('liveOn').checked = false; retry = { queue, k: 0 }; setRetry();
}
function setRetry() {
  Object.assign(retry, { state: 'ask', text: '' });
  vari = null; cur = retry.queue[retry.k];
  board.flip(G.game.plies[cur].color === 'b'); drawPosition();
}
async function judge(uci) {
  const r = retry, i = cur, ply = G.game.plies[i], best = G.evals[i][0];
  const m = new Chess(ply.before).move(uciMove(uci));
  vari = { base: i, moves: [{ uci, san: m.san, after: m.after }], at: 1 };
  r.state = 'wait'; r.text = 'Stockfish vérifie ton coup…'; drawPosition();
  let loss = 0;
  if (uci !== best.pv[0]) {
    let sc = terminalScore(new Chess(m.after));
    if (!sc) try {
      const l = await getLive().analyse(ply.before, [uci], { depth: Math.max(14, +$('depth').value), movetime: 8000, multipv: 1 });
      sc = l[0].score;
    } catch (e) { if (retry === r) { r.state = 'bad'; r.text = e.message; live = null; drawPosition(); } return; }
    loss = winFor(best.score, ply.color) - winFor(sc, ply.color);
  }
  if (retry !== r || cur !== i || r.state !== 'wait') return;
  if (uci === best.pv[0]) { r.state = 'ok'; r.text = `${figurine(m.san)} est le meilleur coup.`; }
  else if (loss <= 0.05) { r.state = 'ok'; r.text = `${figurine(m.san)} est un bon coup aussi.`; }
  else { r.state = 'bad'; r.text = uci === ply.uci ? "C'est le coup joué dans la partie. Il y a mieux." : `${figurine(m.san)} ne suffit pas. Cherche encore.`; }
  drawPosition();
}

/* ---------- Affichage ---------- */
function tab(id) {
  for (const [t, p] of [['tabSum', 'sum'], ['tabMoves', 'moves']]) { $(t).setAttribute('aria-selected', p === id); $(p).hidden = p !== id; }
}
function drawAll() {
  $('start').hidden = !!G.evals || !!run; $('graphBox').hidden = !G.evals;
  drawSummary(); drawList(); drawPosition();
}
function drawBar(score) {
  $('bar').classList.toggle('flip', board.flipped);
  $('bar').style.visibility = score ? '' : 'hidden';
  if (!score) return;
  const w = winWhite(score), pct = score.mate !== undefined || score.end !== undefined ? w * 100 : Math.max(3, Math.min(97, w * 100));
  $('barFill').style.height = pct + '%';
  const t = $('barTxt'), low = (w >= 0.5) !== board.flipped;
  t.textContent = fmtScore(score).replace(/^[+-]/, '').replace(/^(\d+\.\d)\d$/, '$1');
  t.style.cssText = `${low ? 'bottom' : 'top'}:3px;color:${w >= 0.5 ? '#201a26' : '#f3eff6'}`;
  $('bar').setAttribute('aria-label', 'Évaluation ' + fmtScore(score));
}
function drawPlayers() {
  const clocks = { w: null, b: null };
  for (const p of G.game.plies.slice(0, vari ? vari.base : cur)) clocks[p.color] = p.clock;
  const row = c => { const p = c === 'w' ? G.info.white : G.info.black; return `<i class="${c}"></i><b>${esc(p.name)}</b>${p.rating ? `<span>${esc(p.rating)}</span>` : ''}${clocks[c] ? `<time>${esc(clocks[c].replace(/^0:/, ''))}</time>` : ''}`; };
  $('pTop').innerHTML = row(board.flipped ? 'w' : 'b'); $('pBot').innerHTML = row(board.flipped ? 'b' : 'w');
}
function drawPosition() {
  const s = shown(), i = cur - 1, m = !vari && !retry && G.moves && cur ? G.moves[i] : null;
  board.set(s.fen);
  const deco = { last: s.last ? [s.last.slice(0, 2), s.last.slice(2, 4)] : [], arrows: [] };
  if (m) {
    deco.color = CLASSES[m.cls].color;
    deco.badge = { sq: s.last.slice(2, 4), icon: CLASSES[m.cls].icon, color: CLASSES[m.cls].color };
    if (!m.isBest && m.cls !== 'book' && m.bestUci) deco.arrows.push({ uci: m.bestUci, color: CLASSES.best.color });
  }
  if (retry?.state === 'show') deco.arrows.push({ uci: G.evals[cur][0].pv[0], color: CLASSES.best.color });
  board.decorate(deco);
  drawBar(G.evals && !vari && !retry ? G.evals[cur][0].score : retry ? G.evals[cur][0].score : null);
  drawPlayers(); drawCoach(m, i); drawGraph(); drawVar();
  $('list').querySelector('[aria-current]')?.removeAttribute('aria-current');
  const b = $('list').querySelector(`[data-i="${cur}"]`);
  if (b && !vari) {
    b.setAttribute('aria-current', 'true');
    const box = $('moves'); // défile dans la liste sans bouger la page
    if (box.scrollHeight > box.clientHeight && !box.hidden) {
      const a = b.getBoundingClientRect(), v = box.getBoundingClientRect();
      if (a.top < v.top || a.bottom > v.bottom) box.scrollTop += a.top - v.top - v.height / 2;
    }
  }
  const atEnd = vari ? vari.at === vari.moves.length : cur === G.game.plies.length;
  $('nPrev').disabled = $('nFirst').disabled = !!retry || (!vari && cur === 0);
  $('nNext').disabled = !!retry || atEnd; $('nLast').disabled = !!retry || (!vari && atEnd);
  updateLive();
}
function drawCoach(m, i) {
  const el = $('coach'); el.hidden = !G.evals;
  if (!G.evals) return;
  if (retry) {
    const r = retry, last = r.k === r.queue.length - 1, ply = G.game.plies[cur];
    const head = { ask: `Trouve mieux que ${figurine(ply.san)}`, wait: 'Un instant', ok: 'Bien vu', bad: 'Pas encore', show: 'La solution' }[r.state];
    const text = r.state === 'ask' ? `Aux ${ply.color === 'w' ? 'Blancs' : 'Noirs'} de jouer. Déplace une pièce sur l'échiquier.` : r.state === 'show' ? `Le meilleur coup était ${numbered(ply.before, G.evals[cur][0].pv, 5)}.` : r.text;
    el.innerHTML = `<b style="grid-column:1/3">${esc(head)}</b><span class="msg">${r.k + 1} / ${r.queue.length}</span><p>${esc(text)}</p><div class="acts">
      ${r.state === 'bad' ? '<button data-a="again">Réessayer</button>' : ''}${r.state === 'ask' || r.state === 'bad' ? '<button data-a="show">Voir la solution</button>' : ''}
      ${last ? '' : '<button data-a="next">Erreur suivante</button>'}<button data-a="quit">${last && (r.state === 'ok' || r.state === 'show') ? 'Terminer' : 'Quitter'}</button></div>`;
    return;
  }
  if (vari) { el.innerHTML = '<b style="grid-column:1/-1">Ta variante</b><p>Joue librement : Stockfish évalue chaque position dans l\'onglet Coups.</p><div class="acts"><button data-a="leave">Revenir à la partie</button></div>'; return; }
  if (!m) {
    el.innerHTML = `<b style="grid-column:1/-1">${esc(G.opening ? G.opening.slice(4) : 'Position de départ')}</b><p>Avance avec ▶ ou les flèches du clavier pour revoir chaque coup.</p>`; return;
  }
  const x = explain(G.game, G.evals, G.moves, i), ply = G.game.plies[i];
  el.innerHTML = `${icon(m.cls)}<b>${esc(figurine(ply.san))} : ${CLASSES[m.cls].label.toLowerCase()}</b>${evTag(G.evals[i + 1][0].score)}<p>${esc(x.text)}${x.bestSan ? ` Le meilleur coup était <b>${esc(figurine(x.bestSan))}</b>.` : ''}</p>
    ${x.bestSan ? `<div class="acts"><button data-a="line">Voir la suite</button>${BAD.has(m.cls) ? '<button data-a="one">Réessayer ce coup</button>' : ''}</div>` : ''}`;
}
function drawVar() {
  $('varBox').hidden = !vari || !!retry;
  if (!vari || retry) return;
  $('varBox').innerHTML = `<div>${esc(numbered(fenAt(vari.base), vari.moves.map(m => m.uci), 60))}</div>`;
}
function drawList() {
  const ps = G.game.plies; let h = '', n = +G.game.start.split(' ')[5];
  ps.forEach((p, i) => {
    if (p.color === 'w' || !i) h += `<span>${n}.</span>${p.color === 'b' ? '<span>…</span>' : ''}`;
    if (p.color === 'b') n++;
    h += `<button data-i="${i + 1}"${G.moves ? ` title="${CLASSES[G.moves[i].cls].label}"` : ''}>${G.moves ? icon(G.moves[i].cls) : ''}${esc(figurine(p.san))}</button>`;
  });
  $('list').innerHTML = h;
}
function drawSummary() {
  const { info, moves, acc, game } = G;
  if (!moves) { $('sum').innerHTML = `<p>${run ? 'Le bilan arrive dès que Stockfish a fini. Tu peux déjà parcourir les coups.' : "Lance l'analyse pour obtenir la précision des deux joueurs, le classement de chaque coup et les moments clés."}</p>`; return; }
  const f = v => (v == null ? '<span class="z">–</span>' : v.toFixed(1));
  const count = (c, k) => moves.filter((m, i) => m.cls === k && game.plies[i].color === c).length;
  const cell = (c, k) => { const n = count(c, k); return `<td>${n ? `<button data-c="${c}" data-k="${k}" aria-label="${CLASSES[k].label}, ${c === 'w' ? 'Blancs' : 'Noirs'} : ${n}, aller au suivant" style="color:${CLASSES[k].color}">${n}</button>` : '<span class="z">0</span>'}</td>`; };
  const cc = info.accuracies;
  const mine = mistakesOf(game.side);
  $('sum').innerHTML = `<table><thead><tr><th></th><th title="${esc(info.white.name)}">${esc(info.white.name)}</th><th title="${esc(info.black.name)}">${esc(info.black.name)}</th></tr></thead>
    <tbody><tr class="acc"><td>Précision</td><td>${f(acc.w.total)}</td><td>${f(acc.b.total)}</td></tr>
    ${cc ? `<tr class="z"><td>Sur chess.com</td><td>${f(+cc.white)}</td><td>${f(+cc.black)}</td></tr>` : ''}</tbody>
    <tbody>${Object.entries(CLASSES).filter(([k]) => k !== 'forced' || count('w', k) + count('b', k)).map(([k, v]) => `<tr><td>${icon(k)}${v.label}</td>${cell('w', k)}${cell('b', k)}</tr>`).join('')}</tbody>
    <tbody>${[['opening', 'Ouverture'], ['middle', 'Milieu de jeu'], ['end', 'Finale']].map(([k, l]) => `<tr><td>${l}</td><td>${f(acc.w[k])}</td><td>${f(acc.b[k])}</td></tr>`).join('')}</tbody></table>
    ${mine.length ? `<button class="primary big" id="retryAll">${game.side ? 'Rejouer mes erreurs' : 'Rejouer les erreurs'} (${mine.length})</button>` : ''}
    ${G.opening ? `<p>Ouverture : ${esc(G.opening)}</p>` : ''}
    ${info.url && /^https:\/\/(www\.)?chess\.com\//.test(info.url) ? `<p><a href="${esc(info.url)}" target="_blank" rel="noopener" style="color:var(--acc)">Voir la partie sur chess.com</a></p>` : ''}`;
}
function drawGraph() {
  if (!G.evals) return;
  const svg = $('graph'), W = svg.clientWidth || 390, H = 84, n = G.evals.length - 1;
  const X = i => i / n * W, Y = i => H - winWhite(G.evals[i][0].score) * H;
  const pts = G.evals.map((_, i) => `${X(i).toFixed(1)},${Y(i).toFixed(1)}`).join(' ');
  const dots = G.moves.map((m, i) => (['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls) ? `<circle cx="${X(i + 1)}" cy="${Math.max(5, Math.min(H - 5, Y(i + 1)))}" r="4" fill="${CLASSES[m.cls].color}" stroke="#201a26"/>` : '')).join('');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<polygon points="0,${H} ${pts} ${W},${H}" fill="#f7f3fa"/><line x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#927ca6"/><line x1="${X(cur)}" x2="${X(cur)}" y2="${H}" stroke="#ffd35c" stroke-width="2"/>${dots}`;
}
function annotatedPgn() {
  const c = new Chess(G.game.start);
  for (const [k, v] of Object.entries(G.game.headers)) if (v) c.setHeader(k, v);
  const nag = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' };
  G.game.plies.forEach((p, i) => {
    c.move(p.san);
    const parts = [];
    if (G.moves) {
      const s = G.evals[i + 1][0].score;
      if (s.end === undefined) parts.push(`[%eval ${s.mate !== undefined ? '#' + s.mate : (s.cp / 100).toFixed(2)}]`);
      if (nag[G.moves[i].cls]) parts.push(`${CLASSES[G.moves[i].cls].label} (${nag[G.moves[i].cls]})`);
    }
    if (p.clock) parts.unshift(`[%clk ${p.clock}]`);
    if (parts.length) c.setComment(parts.join(' '));
  });
  return c.pgn();
}

/* ---------- Événements ---------- */
$('userForm').onsubmit = e => { e.preventDefault(); loadUser($('user').value); };
$('pgnForm').onsubmit = e => {
  e.preventDefault(); $('homeMsg').textContent = '';
  try { openGame({ pgn: $('pgn').value.trim() }); } catch (x) { homeError(x); }
};
$('tc').onchange = $('res').onchange = drawGames;
$('more').onclick = () => loadMonth();
$('games').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  try { openGame({ ...games[b.dataset.i] }); } catch (x) { homeError(x); scrollTo(0, 0); }
};
$('back').onclick = () => { cancelRun(); stopLive(); G = null; $('review').hidden = true; $('home').hidden = false; };
$('start').onclick = () => { startAnalysis(); drawSummary(); };
for (const id of ['engine', 'depth']) $(id).onchange = () => { store.set(id, $(id).value); cancelRun(); if (G) { vari = retry = null; restoreOrReset(); } };
$('tabSum').onclick = () => tab('sum');
$('tabMoves').onclick = () => { tab('moves'); };
$('liveOn').onchange = () => { if (run && $('liveOn').checked) { $('liveOn').checked = false; $('liveDepth').textContent = "Disponible à la fin de l'analyse"; return; } if (retry) { retry = null; vari = null; } drawPosition(); };
$('list').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); };
$('sum').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'retryAll') return startRetry(mistakesOf(G.game.side));
  const idx = G.moves.map((m, i) => i + 1).filter(i => G.moves[i - 1].cls === b.dataset.k && G.game.plies[i - 1].color === b.dataset.c);
  go(idx.find(i => i > cur) ?? idx[0]);
};
$('coach').onclick = e => {
  const a = e.target.closest('button')?.dataset.a; if (!a) return;
  if (a === 'leave') go(vari.base);
  else if (a === 'one') startRetry([cur - 1]);
  else if (a === 'line') {
    const base = cur - 1, c = new Chess(fenAt(base)), moves = [];
    for (const u of G.evals[base][0].pv) { try { const m = c.move(uciMove(u)); moves.push({ uci: u, san: m.san, after: m.after }); } catch { break; } }
    vari = { base, moves, at: 1 }; tab('moves'); drawPosition();
  } else if (a === 'again') setRetry();
  else if (a === 'show') { retry.state = 'show'; vari = null; drawPosition(); }
  else if (a === 'next') { retry.k++; setRetry(); }
  else if (a === 'quit') go(cur + 1);
};
$('graph').onclick = e => { const r = $('graph').getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * (G.evals.length - 1))); };
$('nFirst').onclick = () => go(0); $('nPrev').onclick = () => step(-1);
$('nNext').onclick = () => step(1); $('nLast').onclick = () => go(G.game.plies.length);
$('nFlip').onclick = () => { board.flip(!board.flipped); drawPosition(); };
$('nPgn').onclick = async () => {
  try { await navigator.clipboard.writeText(annotatedPgn()); $('nPgn').textContent = 'PGN copié'; }
  catch { $('nPgn').textContent = 'Copie refusée'; }
  setTimeout(() => { $('nPgn').textContent = 'Copier le PGN'; }, 1800);
};
addEventListener('keydown', e => {
  if ($('review').hidden || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  const f = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => !retry && go(0), ArrowDown: () => !retry && go(G.game.plies.length), f: () => $('nFlip').click() }[e.key];
  if (f) { e.preventDefault(); f(); }
});
new ResizeObserver(() => { if (G?.evals) drawGraph(); }).observe($('graphBox'));

/* ---------- Démarrage ---------- */
$('engine').innerHTML = `<option value="lite">${ENGINES.lite.label}</option>`;
$('depth').value = ['12', '16', '20'].includes(store.get('depth')) ? store.get('depth') : '16';
hasFullEngine().then(ok => {
  if (!ok) return;
  $('engine').insertAdjacentHTML('beforeend', `<option value="full">${ENGINES.full.label}</option>`);
  if (!G && store.get('engine') === 'full') $('engine').value = 'full';
});
const saved = store.get('user', '');
if (saved) { $('user').value = saved; loadUser(saved); }
