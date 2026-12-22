import { Chess } from '../vendor/chess.js';
import { $, esc, S, onSetting, setting, ico, badge, enter, countUp, toast, play, soundOf, avatar } from './ui.js';
import { Board } from './board.js';
import { Engine, ENGINES } from './engine.js';
import { profile } from './chesscom.js';
import { summary, saveSummary, loadEvals, saveEvals, compute } from './cache.js';
import { CLASSES, BAD, parseGame, evaluateGame, explain, fmtScore, winWhite, winFor, terminalScore, figurine, pvToSan, captured } from './analysis.js';

let G = null;     // { game, info, id, evals, moves, acc, opening, e, d, fresh }
let cur = 0;      // nombre de coups joués depuis le début
let vari = null;  // { base, moves:[{uci,san,after}], at }
let retry = null; // { queue, k, state, text }
let run = null, live = null, liveJob = 0, mode = 'sum', timer = 0;
const DEPTHS = { 12: 'Rapide', 16: 'Standard', 20: 'Approfondie' };
const KEY = new Set(['brilliant', 'great', 'mistake', 'miss', 'blunder']);
const uciMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const ev = s => `<span class="ev ${winWhite(s) < .5 ? 'neg' : ''}">${fmtScore(s)}</span>`;
const fr = v => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const board = new Board($('board'), onUserMove);

/* ---------- Ouverture ---------- */
export function openGame(src) {
  const info = { ...src };
  let game;
  try { game = parseGame(info.pgn); }
  catch (e) { throw new Error(e.message.startsWith('Cette partie') ? e.message : "Ce PGN n'est pas lisible. Vérifie qu'il est complet et qu'il ne contient qu'une partie."); }
  const h = game.headers, name = (v, d) => (v && v !== '?' ? v : d);
  info.white = { ...(info.white || { name: name(h.White, 'Blancs'), rating: h.WhiteElo }) };
  info.black = { ...(info.black || { name: name(h.Black, 'Noirs'), rating: h.BlackElo }) };
  game.side = info.side || null;
  cancelRun(); stopLive(); pause();
  const g = G = { game, info, id: info.id || game.plies.map(p => p.uci).join(''), evals: null, moves: null, partial: null, fresh: true };
  cur = 0; vari = retry = null;
  $('title').textContent = `${info.white.name} – ${info.black.name}`;
  board.fen = null; board.flip(info.side === 'b'); board.set(game.start);
  setMode('sum', false);
  const s = summary(g.id), tries = [s && [s.e, s.d], [S.engine, S.depth]].filter(Boolean);
  for (const [e, d] of tries) {
    const evals = loadEvals(g.id, game.plies.length, e, d);
    if (evals) { finish(g, evals, e, d); return after(g); }
  }
  drawAll(); if (S.auto) analyse();
  after(g);
}
function after(g) {
  if (!g.info.url) return;
  for (const p of [g.info.white, g.info.black]) profile(p.name).then(x => { if (x?.avatar && G === g) { p.avatar = x.avatar; drawPlayers(); if (g.moves) drawAvatars(); } });
}
export function closeGame() { cancelRun(); stopLive(); pause(); G = null; }

/* ---------- Analyse complète ---------- */
function cancelRun() { if (run) { run.cancelled = true; run.engines.forEach(e => e.destroy()); run = null; } }
async function analyse(depth = S.depth, kind = S.engine) {
  cancelRun(); stopLive(); pause(); vari = retry = null;
  const g = G, cores = navigator.hardwareConcurrency || 2;
  const me = run = { cancelled: false, engines: [], done: 0 };
  Object.assign(g, { evals: null, moves: null, partial: [], error: null, fresh: true });
  drawAll();
  try {
    me.engines = Array.from({ length: Math.max(1, Math.min(kind === 'full' ? 2 : 4, cores - 1)) }, () => new Engine(kind));
    const evals = await evaluateGame(g.game, me.engines, {
      depth, movetime: { 12: 4000, 16: 15000, 20: 60000 }[depth], cancelled: () => me.cancelled,
      onProgress: (d, n, ev) => {
        if (me.cancelled) return;
        me.done = d / n; g.partial = ev;
        const b = $('prog'); if (b) { b.style.transform = `scaleX(${me.done})`; $('pct').textContent = Math.round(me.done * 100) + ' %'; }
        drawGraph(); if (!vari) drawBar(ev[cur]?.[0].score);
      },
    });
    if (!evals || me.cancelled) return;
    run = null; saveEvals(g.id, kind, depth, evals);
    await finish(g, evals, kind, depth);
  } catch (e) {
    if (me.cancelled) return;
    run = null; g.error = e.message; drawAll();
  } finally { me.engines.forEach(e => e.destroy()); if (run === me) run = null; }
}
async function finish(g, evals, e, d) {
  const r = await compute(g.game, evals);
  saveSummary(g.id, g.game, r, e, d);
  if (G !== g) return;
  Object.assign(g, r, { evals, partial: null, e, d }); drawAll();
}

/* ---------- Déplacements ---------- */
const fenAt = i => (i ? G.game.plies[i - 1].after : G.game.start);
function shown() {
  const main = n => G.game.plies.slice(0, n).map(p => p.uci);
  if (vari) { const m = vari.at ? vari.moves[vari.at - 1] : null; return { fen: m ? m.after : fenAt(vari.base), last: m?.uci, path: [...main(vari.base), ...vari.moves.slice(0, vari.at).map(x => x.uci)] }; }
  return { fen: fenAt(cur), last: cur ? G.game.plies[cur - 1].uci : null, path: main(cur) };
}
// Sur téléphone, ramène le plateau à l'écran quand on change de coup.
function reveal() { if (innerWidth <= 960 && $('board').getBoundingClientRect().top < -40) scrollTo({ top: 0, behavior: 'smooth' }); }
function go(i, quiet) {
  if (!G) return;
  reveal();
  const was = vari ? -9 : cur;
  vari = retry = null; cur = Math.max(0, Math.min(G.game.plies.length, i));
  if (!quiet && cur !== was) play(cur && cur >= was ? soundOf(G.game.plies[cur - 1].san) : 'move');
  if (mode === 'sum' && G.moves && cur) setMode('rev', false);
  drawPosition();
}
function step(d) {
  if (!G || retry) return;
  if (!vari) return void (cur + d >= 0 && cur + d <= G.game.plies.length && go(cur + d));
  const at = vari.at + d;
  if (at < 0) return go(vari.base - 1);
  if (at > vari.moves.length) return;
  reveal(); vari.at = at; if (at) play(soundOf(vari.moves[at - 1].san)); drawPosition();
}
function pause() { clearInterval(timer); timer = 0; $('nPlay').innerHTML = ico('play'); }
function toggleAuto() {
  if (timer) return pause();
  if (!G || retry) return;
  if (!vari && cur === G.game.plies.length) go(0, true);
  $('nPlay').innerHTML = ico('pause');
  const tick = () => { if (!G || retry || (vari ? vari.at === vari.moves.length : cur === G.game.plies.length)) return pause(); step(1); };
  timer = setInterval(tick, 1000); tick();
}
function onUserMove(uci) {
  pause();
  if (retry) { if (retry.state === 'ask') return judge(uci); return board.set(shown().fen); }
  if (!vari && cur < G.game.plies.length && G.game.plies[cur].uci === uci) return go(cur + 1);
  const m = new Chess(shown().fen).move(uciMove(uci));
  if (vari) vari.moves.length = vari.at; else vari = { base: cur, moves: [], at: 0 };
  vari.moves.push({ uci, san: m.san, after: m.after }); vari.at++;
  play(soundOf(m.san)); setMode('ana', false); drawPosition();
}
function enterLine(pv) {
  pause();
  const c = new Chess(shown().fen), add = [];
  for (const u of pv) { try { const m = c.move(uciMove(u)); add.push({ uci: u, san: m.san, after: m.after }); } catch { break; } }
  if (!add.length) return;
  if (vari) { vari.moves.length = vari.at; vari.moves.push(...add); vari.at++; } else vari = { base: cur, moves: add, at: 1 };
  play(soundOf(add[0].san)); setMode('ana', false); drawPosition();
}

/* ---------- Stockfish en direct ---------- */
function stopLive() { liveJob++; live?.engine.stop(); $('liveDepth').textContent = ''; }
function getLive() {
  if (live && live.kind !== S.engine) { live.engine.destroy(); live = null; }
  live ??= { kind: S.engine, engine: new Engine(S.engine) };
  return live.engine;
}
function drawLines(lines, fen) {
  $('lines').innerHTML = lines.filter(l => l.pv.length).map(l => `<li><button data-pv="${esc(l.pv.join(' '))}" title="Jouer cette suite">${ev(l.score)}<span>${esc(numbered(fen, l.pv))}</span></button></li>`).join('');
}
function updateLines() {
  stopLive();
  const s = shown(), stored = !vari && !retry && G.evals ? G.evals[cur] : null;
  if (retry) { $('lines').innerHTML = ''; return; }
  if (stored) drawLines(stored, s.fen); else $('lines').innerHTML = '';
  if (mode !== 'ana' || !$('liveOn').checked) return;
  if (run) { $('liveDepth').textContent = "après l'analyse"; return; }
  const job = liveJob, end = terminalScore(new Chess(s.fen));
  if (end) { drawBar(end); $('liveDepth').textContent = 'partie terminée'; return; }
  $('liveDepth').textContent = 'réflexion…';
  let raf = 0;
  getLive().analyse(G.game.start, s.path, {
    depth: 24, multipv: 3, cancelled: () => job !== liveJob,
    onInfo: lines => {
      if (job !== liveJob || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (job !== liveJob || !G) return;
        $('liveDepth').textContent = `profondeur ${lines[0].depth}`;
        if (lines[0].depth < 8) return;
        drawLines(lines, s.fen); drawBar(lines[0].score);
        if (S.arrows) board.decorate({ ...board.deco, arrows: [{ uci: lines[0].pv[0], color: CLASSES.best.color }] });
      });
    },
  }).catch(e => { if (job === liveJob) { live = null; $('liveOn').checked = false; $('liveDepth').textContent = e.message; } });
}
function numbered(fen, pv, max = 12) {
  let [, turn, , , , n] = fen.split(' '); n = +n;
  return pvToSan(fen, pv, max).sans.map((san, i) => {
    let t = figurine(san);
    if (turn === 'w') t = `${n}. ${t}`; else if (!i) t = `${n}… ${t}`;
    if (turn === 'b') n++; turn = turn === 'w' ? 'b' : 'w';
    return t;
  }).join(' ');
}

/* ---------- Rejouer ses erreurs ---------- */
const mistakes = side => G.moves.map((_, i) => i).filter(i => ['mistake', 'miss', 'blunder'].includes(G.moves[i].cls) && (!side || G.game.plies[i].color === side));
function startRetry(queue) { if (queue.length) { pause(); retry = { queue, k: 0 }; setMode('rev', false); askRetry(); } }
function askRetry() {
  Object.assign(retry, { state: 'ask', text: '' }); vari = null; cur = retry.queue[retry.k];
  board.flip(G.game.plies[cur].color === 'b'); drawPosition();
}
async function judge(uci) {
  const r = retry, i = cur, ply = G.game.plies[i], best = G.evals[i][0], m = new Chess(ply.before).move(uciMove(uci));
  vari = { base: i, moves: [{ uci, san: m.san, after: m.after }], at: 1 };
  play(soundOf(m.san)); r.state = 'wait'; r.text = 'Stockfish vérifie ton coup…'; drawPosition();
  let loss = 0;
  if (uci !== best.pv[0]) {
    let sc = terminalScore(new Chess(m.after));
    if (!sc) try { sc = (await getLive().analyse(ply.before, [uci], { depth: Math.max(14, G.d || 14), movetime: 8000, multipv: 1 }))[0].score; }
    catch (e) { if (retry === r) { r.state = 'bad'; r.text = e.message; live = null; drawPosition(); } return; }
    loss = winFor(best.score, ply.color) - winFor(sc, ply.color);
  }
  if (retry !== r || cur !== i || r.state !== 'wait') return;
  const ok = uci === best.pv[0] || loss <= .05;
  r.state = ok ? 'ok' : 'bad';
  r.text = uci === best.pv[0] ? `${figurine(m.san)} est le meilleur coup.` : ok ? `${figurine(m.san)} est un bon coup aussi.` : uci === ply.uci ? "C'est le coup joué dans la partie. Il y a mieux." : `${figurine(m.san)} ne suffit pas. Cherche encore.`;
  play(ok ? 'good' : 'bad'); drawPosition();
}

/* ---------- Affichage ---------- */
function setMode(m, redraw = true) {
  const changed = m !== mode; mode = m;
  if (m === 'sum') { vari = retry = null; }
  $('tabs').dataset.m = m;
  $('tabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === m));
  $('sum').hidden = m !== 'sum'; $('moves').hidden = m === 'sum'; $('live').hidden = m !== 'ana';
  if (changed) { enter($('scroll'), 8); $('scroll').scrollTop = 0; }
  if (redraw && G) drawPosition();
}
function drawAll() { drawSummary(); drawList(); drawPosition(); }
function drawBar(score) {
  $('bar').classList.toggle('flip', board.flipped);
  if (!score) { if (!vari) { $('barFill').style.transform = 'scaleY(.5)'; $('barTxt').textContent = ''; } return; }
  const w = winWhite(score), k = score.mate !== undefined || score.end !== undefined ? w : Math.max(.03, Math.min(.97, w));
  $('barFill').style.transform = `scaleY(${k})`;
  const t = $('barTxt'), low = (w >= .5) !== board.flipped;
  t.textContent = fmtScore(score).replace(/^[+-]/, '').replace(/^(\d+\.\d)\d$/, '$1');
  t.style.cssText = `${low ? 'bottom' : 'top'}:5px;color:${w >= .5 ? '#19141f' : '#f5f1f8'}`;
  $('bar').setAttribute('aria-label', 'Évaluation ' + fmtScore(score));
}
function drawPlayers() {
  const n = vari ? vari.base : cur, clk = { w: null, b: null }, cap = captured(shown().fen);
  for (const p of G.game.plies.slice(0, n)) clk[p.color] = p.clock;
  const turn = shown().fen.split(' ')[1], F = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };
  const row = c => {
    const p = c === 'w' ? G.info.white : G.info.black, d = c === 'w' ? cap.diff : -cap.diff;
    return `${avatar(p)}<div><div class="nm"><b>${esc(p.name)}</b>${p.rating ? `<span>${esc(p.rating)}</span>` : ''}</div><div class="cap ${c}">${cap[c].map(x => F[x]).join('')}${d > 0 ? `<em>+${d}</em>` : ''}</div></div>${clk[c] ? `<time class="${c}${turn === c ? ' on' : ''}">${esc(clk[c].replace(/^0:/, ''))}</time>` : ''}`;
  };
  $('pTop').innerHTML = row(board.flipped ? 'w' : 'b'); $('pBot').innerHTML = row(board.flipped ? 'b' : 'w');
}
function drawAvatars() { document.querySelectorAll('.box .av').forEach((el, i) => { el.outerHTML = avatar(i ? G.info.black : G.info.white); }); }
function drawPosition() {
  if (!G) return;
  const s = shown(), i = cur - 1, m = !vari && !retry && G.moves && cur ? G.moves[i] : null;
  board.set(s.fen);
  const deco = { last: s.last ? [s.last.slice(0, 2), s.last.slice(2, 4)] : [], arrows: [] };
  if (m) {
    deco.color = CLASSES[m.cls].color; deco.badge = { sq: s.last.slice(2, 4), cls: m.cls };
    if (S.arrows && !m.isBest && m.cls !== 'book' && m.bestUci) deco.arrows.push({ uci: m.bestUci, color: CLASSES.best.color });
  }
  if (retry?.state === 'show') deco.arrows.push({ uci: G.evals[cur][0].pv[0], color: CLASSES.best.color });
  board.decorate(deco);
  const known = G.evals || G.partial;
  if (!vari || retry) drawBar(known?.[cur]?.[0].score);
  drawPlayers(); drawCoach(m, i); drawGraph(); drawVar(); drawCta();
  $('list').querySelector('[aria-current]')?.removeAttribute('aria-current');
  const b = $('list').querySelector(`[data-i="${cur}"]`), box = $('scroll');
  if (b && !vari && mode !== 'sum') {
    b.setAttribute('aria-current', 'true');
    const a = b.getBoundingClientRect(), v = box.getBoundingClientRect(); // défile sans bouger la page
    if (box.scrollHeight > box.clientHeight && (a.top < v.top + 8 || a.bottom > v.bottom - 8)) box.scrollBy({ top: a.top - v.top - v.height / 2, behavior: 'smooth' });
  }
  const end = vari ? vari.at === vari.moves.length : cur === G.game.plies.length;
  $('nPrev').disabled = $('nFirst').disabled = !!retry || (!vari && !cur);
  $('nNext').disabled = !!retry || end; $('nLast').disabled = !!retry || (!vari && end); $('nPlay').disabled = !!retry;
  updateLines();
}
const btn = (a, icon, label, p) => `<button data-a="${a}"${p ? ' class="primary"' : ''}>${icon ? ico(icon) : ''}${label}</button>`;
let coachKey = '';
function drawCoach(m, i) {
  const el = $('coach'); let h, k;
  if (run) { h = `<div class="ct"><b>Stockfish analyse la partie</b><span id="pct">${Math.round(run.done * 100)} %</span></div><div class="pbar"><i id="prog" style="transform:scaleX(${run.done})"></i></div><p>Tu peux déjà parcourir les coups.</p>`; k = 'run'; }
  else if (G.error) { h = `<div class="ct"><b>L'analyse s'est arrêtée</b></div><p class="bad">${esc(G.error)}</p>`; k = 'err'; }
  else if (!G.evals) { h = '<div class="ct"><b>Partie pas encore analysée</b></div><p>Lance Stockfish pour obtenir la précision et le classement de chaque coup.</p>'; k = 'no'; }
  else if (retry) {
    const r = retry, last = r.k === r.queue.length - 1, ply = G.game.plies[cur], done = r.state === 'ok' || r.state === 'show';
    const t = { ask: `Trouve mieux que ${figurine(ply.san)}`, wait: 'Un instant…', ok: 'Bien vu !', bad: 'Pas encore', show: 'La solution' }[r.state];
    const x = r.state === 'ask' ? `Aux ${ply.color === 'w' ? 'Blancs' : 'Noirs'} de jouer. Déplace une pièce sur le plateau.` : r.state === 'show' ? `Le meilleur coup était ${numbered(ply.before, G.evals[cur][0].pv, 5)}.` : r.text;
    h = `<div class="ct">${r.state === 'ok' ? badge('best') : r.state === 'bad' ? badge('mistake') : ''}<b>${esc(t)}</b><span>${r.k + 1} sur ${r.queue.length}</span></div><p>${esc(x)}</p><div class="acts">${r.state === 'bad' ? btn('again', 'retry', 'Réessayer', 1) : ''}${done ? '' : btn('show', 'bulb', 'Solution')}${last ? '' : btn('next', 'next', 'Erreur suivante', done)}${btn('quit', '', last && done ? 'Terminer' : 'Quitter', last && done)}</div>`;
    k = 'r' + r.k + r.state;
  } else if (vari) { h = `<div class="ct"><b>Ta variante</b></div><p>Joue librement, Stockfish évalue chaque position.</p><div class="acts">${btn('leave', 'back', 'Revenir à la partie')}</div>`; k = 'v'; }
  else if (mode === 'sum' || !m) {
    const me = G.game.side, worst = G.moves.map((x, j) => [x.loss, j]).filter(([l, j]) => BAD.has(G.moves[j].cls) && l > .1).sort((a, b) => b[0] - a[0])[0];
    const o = G.info.outcome, a = me && G.acc[me].total;
    const head = me ? { win: 'Belle victoire', loss: 'Partie perdue', draw: 'Partie nulle' }[o] || 'Ton bilan' : 'Bilan de la partie';
    let x = a ? `Tu as joué avec ${fr(a[S.method])} % de précision${G.info.reason ? `, et la partie s'est finie ${/^(par|au)/.test(G.info.reason) ? '' : 'ainsi : '}${G.info.reason}` : ''}.` : `Blancs : ${fr(G.acc.w.total?.[S.method])} %, Noirs : ${fr(G.acc.b.total?.[S.method])} %.`;
    if (worst) { const p = G.game.plies[worst[1]]; x += ` Le tournant : ${numbered(p.before, [p.uci], 1)}.`; } else x += ' Aucune grosse erreur dans cette partie.';
    h = `<div class="ct"><b>${esc(head)}</b></div><p>${esc(x)}</p>${worst ? `<div class="acts">${btn('goto:' + (worst[1] + 1), 'target', 'Voir le tournant')}</div>` : ''}`; k = 's' + (m ? '' : cur);
  } else {
    const x = explain(G.game, G.evals, G.moves, i), ply = G.game.plies[i], bad = BAD.has(m.cls);
    h = `<div class="ct">${badge(m.cls)}<b style="color:${CLASSES[m.cls].color}">${esc(figurine(ply.san))} : ${CLASSES[m.cls].label.toLowerCase()}</b>${ev(G.evals[i + 1][0].score)}</div><p>${esc(x.text)}${x.bestSan ? ` Le meilleur coup était <b>${esc(figurine(x.bestSan))}</b>.` : ''}</p>
      ${x.bestSan ? `<div class="acts">${btn('line', 'bulb', 'Voir la suite')}${bad ? btn('one', 'retry', 'Réessayer') : ''}</div>` : ''}`; k = 'm' + i;
  }
  el.innerHTML = h;
  if (k !== coachKey) { coachKey = k; [...el.children].forEach((c, j) => enter(c, 6, j * 35)); }
}
const nextKey = () => (G?.moves ? G.moves.findIndex((m, i) => i >= cur && KEY.has(m.cls) && (!G.game.side || G.game.plies[i].color === G.game.side || m.cls === 'blunder')) : -1);
function drawCta() {
  const b = $('cta'); let t = '';
  if (run) t = ''; else if (!G.evals) t = G.error ? "Relancer l'analyse" : 'Analyser la partie';
  else if (retry || vari || mode === 'ana') t = '';
  else if (mode === 'sum' || !cur) t = 'Commencer la revue';
  else t = nextKey() >= 0 ? 'Moment clé suivant' : cur < G.game.plies.length ? 'Aller à la fin' : 'Retour au bilan';
  b.hidden = !t; b.textContent = t;
}
function drawVar() {
  $('varBox').hidden = !vari || !!retry;
  if (!vari || retry) return;
  let [, turn, , , , n] = fenAt(vari.base).split(' '); n = +n;
  $('varBox').innerHTML = vari.moves.map((m, i) => {
    const pre = turn === 'w' ? `${n}. ` : i ? '' : `${n}… `; if (turn === 'b') n++; turn = turn === 'w' ? 'b' : 'w';
    return `<button data-v="${i + 1}"${i + 1 === vari.at ? ' aria-current="true"' : ''}>${pre}${esc(figurine(m.san))}</button>`;
  }).join('');
}
const spent = s => (s === undefined ? '' : s >= 60 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}` : `${s < 10 ? s.toFixed(1).replace('.', ',') : Math.round(s)} s`);
function drawList() {
  const ps = G.game.plies, max = Math.max(1, ...ps.map(p => p.spent || 0)); let h = '', n = +G.game.start.split(' ')[5];
  ps.forEach((p, i) => {
    if (p.color === 'w' || !i) h += `<span>${n}.</span>${p.color === 'b' ? '<span>…</span>' : ''}`;
    if (p.color === 'b') n++;
    const k = G.moves?.[i].cls;
    h += `<button data-i="${i + 1}" class="${k && KEY.has(k) ? 'k' : ''}"${k ? ` style="--c:${CLASSES[k].color}"` : ''}>${k ? badge(k, 1) : ''}<b>${esc(figurine(p.san))}</b>${p.spent !== undefined ? `<small>${spent(p.spent)}<i style="width:${Math.max(2, p.spent / max * 26)}px"></i></small>` : ''}</button>`;
  });
  $('list').innerHTML = h;
}
function drawSummary() {
  const { info, moves, acc, game } = G, el = $('sum');
  if (!moves) { el.innerHTML = run ? '<div class="boxes"><div class="sk"></div><div class="sk"></div></div>' + '<div class="sk row"></div>'.repeat(6) : ''; return; }
  const M = S.method, num = (c, k) => moves.filter((m, i) => m.cls === k && game.plies[i].color === c).length;
  const cell = (c, k) => { const n = num(c, k); return `<td>${n ? `<button data-c="${c}" data-k="${k}" aria-label="${CLASSES[k].label}, ${c === 'w' ? 'Blancs' : 'Noirs'} : ${n}, voir" style="color:${CLASSES[k].color}">${n}</button>` : '<span class="z">0</span>'}</td>`; };
  const box = (c, p) => `<div class="box ${c}">${avatar(p)}<span>${esc(p.name)}</span><b data-n="${acc[c].total?.[M] ?? ''}">${fr(acc[c].total?.[M])}</b>${info.accuracies ? `<small>${fr(+info.accuracies[c === 'w' ? 'white' : 'black'])} sur chess.com</small>` : ''}</div>`;
  const ph = (c, k) => { const v = acc[c][k]?.[M]; return `<td>${v == null ? '<span class="z">–</span>' : `<span class="ph">${fr(v)}<i><u style="width:${v}%"></u></i></span>`}</td>`; };
  const mine = mistakes(game.side);
  el.innerHTML = `<div class="boxes">${box('w', info.white)}${box('b', info.black)}</div><p class="how">Précision ${['indulgente', 'équilibrée (méthode Lichess)', 'sévère'][M]} <button data-a="method">Changer</button></p>
    <table><tbody>${Object.entries(CLASSES).filter(([k]) => k !== 'forced' || num('w', k) + num('b', k)).map(([k, v]) => `<tr><th scope="row">${v.label}</th>${cell('w', k)}<td class="ic">${badge(k)}</td>${cell('b', k)}</tr>`).join('')}</tbody>
    <tbody>${[['opening', 'Ouverture'], ['middle', 'Milieu de jeu'], ['end', 'Finale']].map(([k, l]) => `<tr><th scope="row">${l}</th>${ph('w', k)}<td></td>${ph('b', k)}</tr>`).join('')}</tbody></table>
    ${mine.length ? `<button class="wide" data-a="retry">${ico('retry')}<span><b>${game.side ? 'Rejoue tes erreurs' : 'Rejouer les erreurs'}</b><small>${mine.length} position${mine.length > 1 ? 's' : ''} à corriger</small></span>${ico('next')}</button>` : ''}
    ${G.opening ? `<p class="open">${badge('book')}<span><b>${esc(G.opening.slice(4))}</b><small>Ouverture ${esc(G.opening.slice(0, 3))}</small></span></p>` : ''}
    <div class="redo"><span>${esc(ENGINES[G.e]?.label || '')}. Refaire l'analyse :</span><div class="seg">${Object.entries(DEPTHS).map(([d, l]) => `<button data-d="${d}" aria-pressed="${+d === G.d}">${l}</button>`).join('')}</div></div>`;
  if (G.fresh) {
    G.fresh = false;
    el.querySelectorAll('.box b').forEach(b => b.dataset.n && countUp(b, +b.dataset.n));
    el.querySelectorAll('.box,.wide,tr,.open,.redo').forEach((x, i) => enter(x, 10, i * 24));
  }
}
function drawGraph() {
  const known = G?.evals || G?.partial, box = $('graphBox'); box.hidden = !known;
  if (!known) return;
  const svg = $('graph'), W = svg.clientWidth || 460, H = svg.clientHeight || 100, n = G.game.plies.length;
  const X = i => i / n * W, Y = i => H - winWhite(known[i][0].score) * H, idx = [];
  for (let i = 0; i <= n && known[i]; i++) idx.push(i);
  if (!idx.length) { svg.innerHTML = ''; return; }
  const pts = idx.map(i => `${X(i).toFixed(1)},${Y(i).toFixed(1)}`).join(' '), end = X(idx.at(-1));
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<polygon points="0,${H} ${pts} ${end},${H}" fill="#f5f1f8"/><line x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8f78a8" stroke-dasharray="3 4"/><line x1="${X(cur)}" x2="${X(cur)}" y2="${H}" stroke="#ffd35c" stroke-width="2"/>${G.moves ? G.moves.map((m, i) => (KEY.has(m.cls) ? `<circle cx="${X(i + 1)}" cy="${Math.max(6, Math.min(H - 6, Y(i + 1)))}" r="${i + 1 === cur ? 6 : 4.5}" fill="${CLASSES[m.cls].color}" stroke="#19141f" stroke-width="1.5"/>` : '')).join('') : ''}`;
}
function annotatedPgn() {
  const c = new Chess(G.game.start), nag = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' };
  for (const [k, v] of Object.entries(G.game.headers)) if (v) c.setHeader(k, v);
  G.game.plies.forEach((p, i) => {
    c.move(p.san); const t = [];
    if (p.clock) t.push(`[%clk ${p.clock}]`);
    if (G.moves) {
      const s = G.evals[i + 1][0].score, k = G.moves[i].cls;
      if (s.end === undefined) t.push(`[%eval ${s.mate !== undefined ? '#' + s.mate : (s.cp / 100).toFixed(2)}]`);
      if (nag[k]) t.push(`${CLASSES[k].label} (${nag[k]})`);
    }
    if (t.length) c.setComment(t.join(' '));
  });
  return c.pgn();
}

/* ---------- Événements ---------- */
export function initReview({ openSettings }) {
  $('tabs').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (m) setMode(m); };
  $('cta').onclick = () => {
    if (!G.evals) return analyse();
    if (mode === 'sum' || !cur) { setMode('rev', false); return go(1); }
    const k = nextKey();
    if (k >= 0) go(k + 1); else if (cur < G.game.plies.length) go(G.game.plies.length); else setMode('sum');
  };
  $('list').onclick = e => { const b = e.target.closest('button'); if (b) { pause(); go(+b.dataset.i); } };
  $('lines').onclick = e => { const b = e.target.closest('button'); if (b) enterLine(b.dataset.pv.split(' ')); };
  $('varBox').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (v) { vari.at = +v; play(soundOf(vari.moves[v - 1].san)); drawPosition(); } };
  $('liveOn').onchange = () => drawPosition();
  $('sum').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'retry') return startRetry(mistakes(G.game.side));
    if (b.dataset.a === 'method') return openSettings('method');
    if (b.dataset.d) { setting('depth', +b.dataset.d); return analyse(+b.dataset.d); }
    const idx = G.moves.map((_, i) => i + 1).filter(i => G.moves[i - 1].cls === b.dataset.k && G.game.plies[i - 1].color === b.dataset.c);
    go(idx.find(i => i > cur) ?? idx[0]);
  };
  $('coach').onclick = e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a.startsWith('goto:')) go(+a.slice(5));
    else if (a === 'leave') { const b = vari.base; setMode('rev', false); go(b, true); }
    else if (a === 'one') startRetry([cur - 1]);
    else if (a === 'line') { const b = cur - 1; cur = b; enterLine(G.evals[b][0].pv); }
    else if (a === 'again') askRetry();
    else if (a === 'show') { retry.state = 'show'; vari = null; drawPosition(); }
    else if (a === 'next') { retry.k++; askRetry(); }
    else if (a === 'quit') { board.flip(G.info.side === 'b'); go(cur + 1, true); }
  };
  const gr = $('graph'), at = e => { const r = gr.getBoundingClientRect(); return Math.max(0, Math.min(G.game.plies.length, Math.round((e.clientX - r.left) / r.width * G.game.plies.length))); };
  gr.onclick = e => { pause(); go(at(e)); };
  gr.onpointermove = e => {
    if (e.pointerType === 'touch') return;
    const i = at(e), k = (G.evals || G.partial)?.[i], t = $('tip'); if (!k) { t.hidden = true; return; }
    const p = i && G.game.plies[i - 1];
    t.hidden = false; t.innerHTML = `${p ? esc(numbered(p.before, [p.uci], 1)) : 'Départ'} ${ev(k[0].score)}`;
    t.style.left = Math.max(56, Math.min(gr.clientWidth - 56, i / G.game.plies.length * gr.clientWidth)) + 'px';
  };
  gr.onpointerleave = () => { $('tip').hidden = true; };
  $('nFirst').onclick = () => { pause(); go(0); }; $('nPrev').onclick = () => { pause(); step(-1); };
  $('nNext').onclick = () => { pause(); step(1); }; $('nLast').onclick = () => { pause(); go(G.game.plies.length); };
  $('nPlay').onclick = toggleAuto;
  $('nFlip').onclick = () => { board.flip(!board.flipped); drawPosition(); };
  $('nShare').onclick = () => { const u = G.info.url, ok = u && /^https:\/\/(www\.)?chess\.com\//.test(u); $('ccLink').hidden = !ok; if (ok) $('ccLink').href = u; $('dShare').showModal(); };
  $('dShare').addEventListener('click', async e => {
    const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return;
    if (s === 'file') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([annotatedPgn()], { type: 'application/x-chess-pgn' }));
      a.download = `${G.info.white.name}-${G.info.black.name}.pgn`.replace(/[^\w.-]/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } else try { await navigator.clipboard.writeText(s === 'fen' ? shown().fen : annotatedPgn()); toast('Copié'); } catch { toast('Le navigateur a refusé la copie'); }
    $('dShare').close();
  });
  addEventListener('keydown', e => {
    if (!G || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.target.id === 'grip' || /SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const f = { ArrowLeft: () => { pause(); step(-1); }, ArrowRight: () => { pause(); step(1); }, ArrowUp: () => !retry && go(0), ArrowDown: () => !retry && go(G.game.plies.length), f: () => $('nFlip').click(), ' ': toggleAuto }[e.key];
    if (!f || (e.key === ' ' && /BUTTON|INPUT/.test(e.target.tagName))) return;
    e.preventDefault(); f();
  });
  // Poignée de taille
  const grip = $('grip'), size = () => $('board').offsetWidth;
  grip.onpointerdown = e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId); document.body.classList.add('sizing');
    const s0 = size(), x0 = e.clientX, y0 = e.clientY;
    grip.onpointermove = v => { S.board = Math.round(Math.max(300, s0 + Math.max(v.clientX - x0, v.clientY - y0))); document.documentElement.style.setProperty('--want', S.board + 'px'); };
    grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; document.body.classList.remove('sizing'); setting('board', size()); };
  };
  grip.ondblclick = () => setting('board', null);
  grip.onkeydown = e => { const d = { ArrowRight: 20, ArrowDown: 20, ArrowLeft: -20, ArrowUp: -20 }[e.key]; if (d) { e.preventDefault(); setting('board', Math.max(300, size() + d)); } };
  new ResizeObserver(() => drawGraph()).observe($('graphBox'));
  onSetting(k => {
    if (k === 'pieces') board.skin();
    if (!G) return;
    if (k === 'method' && G.moves) { drawSummary(); drawPosition(); }
    if (['arrows', 'badges', 'engine'].includes(k)) drawPosition();
  });
}
