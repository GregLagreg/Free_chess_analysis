import { $, esc, store, S, onSetting, ico, badge, enter, countUp, miniBoard, avatar } from './ui.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { listArchives, loadArchive, profile, stats } from './chesscom.js';
import { CLASSES } from './analysis.js';
import { summary, backfill } from './cache.js';

let user = '', me = null, ratings = null, archives = [], games = [], token = 0, limit = 40, onOpen;
const F = { tc: '', res: '' };
const TC = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Différé' };
const RES = { win: 'Victoires', loss: 'Défaites', draw: 'Nulles' };
const fr = v => v.toFixed(1).replace('.', ',');

// Démonstration : la fin de la « partie de l'Opéra » (Morphy, 1858), avec le classement donné par Stockfish.
function demo() {
  const b = new Board($('demoBoard'), () => {}); b.enabled = false;
  const c = new Chess(), pos = [];
  'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5'.split(' ').forEach(m => c.move(m));
  pos.push({ fen: c.fen() });
  for (const [m, cls] of [['Nxb5', 'brilliant'], ['cxb5', 'inaccuracy'], ['Bxb5+', 'best'], ['Nbd7', 'excellent'], ['O-O-O', 'best'], ['Rd8', 'excellent'], ['Rxd7', 'best'], ['Rxd7', 'excellent'], ['Rd1', 'great'], ['Qe6', 'good'], ['Bxd7+', 'best'], ['Nxd7', 'excellent'], ['Qb8+', 'brilliant'], ['Nxb8', 'forced'], ['Rd8#', 'best']]) {
    const x = c.move(m); pos.push({ fen: c.fen(), last: [x.from, x.to], color: CLASSES[cls].color, badge: { sq: x.to, cls } });
  }
  let i = 0;
  const step = () => { b.set(pos[i].fen); b.decorate(pos[i]); };
  step();
  setInterval(() => { if (document.hidden || !$('demo').offsetParent) return; i = (i + 1) % pos.length; step(); }, 1500);
  onSetting(k => k === 'pieces' && b.skin());
}
export function initHome(open) {
  onOpen = open;
  $('userForm').onsubmit = e => { e.preventDefault(); $('user').blur(); loadUser($('user').value); };
  const seg = (el, k, o, all) => {
    el.innerHTML = Object.entries({ '': all, ...o }).map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === ''}">${l}</button>`).join('');
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      F[k] = b.dataset.v; el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); limit = 40; draw(true);
    };
  };
  seg($('fTc'), 'tc', TC, 'Toutes'); seg($('fRes'), 'res', RES, 'Tous');
  $('fDone').onchange = () => { limit = 40; draw(true); };
  $('more').onclick = () => loadMonth(token);
  $('games').onclick = e => { const b = e.target.closest('button'); if (b) onOpen(games[b.dataset.i]); };
  new IntersectionObserver(es => { if (es[0].isIntersecting && shown().length > limit) { limit += 40; draw(); } }, { rootMargin: '600px' }).observe($('more'));
  onSetting(k => { if (['theme', 'pieces', 'method'].includes(k) && games.length) refresh(); });
  const saved = store.get('user', '');
  demo();
  if (saved) { $('user').value = saved; loadUser(saved); }
}
function fail(e) { $('homeMsg').className = 'msg bad'; $('homeMsg').textContent = e.message; $('games').innerHTML = ''; if (!games.length) $('gamesBox').hidden = true; }

async function loadUser(name) {
  const t = ++token;
  user = name.trim(); archives = []; games = []; me = ratings = null; limit = 40;
  $('homeMsg').className = 'msg'; $('homeMsg').textContent = ''; $('profile').hidden = true;
  $('hero').classList.add('small'); $('gamesBox').hidden = false; $('more').hidden = true;
  $('games').innerHTML = '<li class="sk"></li>'.repeat(7);
  try {
    const a = await listArchives(user);
    if (t !== token) return;
    archives = a;
    if (!a.length) throw new Error("Ce joueur n'a encore aucune partie.");
    store.set('user', user);
    await loadMonth(t);
    Promise.all([profile(user), stats(user).catch(() => null)]).then(([p, s]) => { if (t === token) { me = p; ratings = s; drawProfile(); } });
  } catch (e) { if (t === token) fail(e); }
}
async function loadMonth(t) {
  const b = $('more'); b.disabled = true; b.textContent = 'Chargement…';
  try {
    let added = 0;
    while (archives.length && !added) { // saute les mois sans partie classique
      const l = await loadArchive(archives[0], user);
      if (t !== token) return;
      archives.shift(); games.push(...l); added = l.length;
    }
    $('homeMsg').textContent = '';
    draw(games.length === added); drawProfile();
    backfill(games, refresh);
  } catch (e) { if (t === token) { $('homeMsg').className = 'msg bad'; $('homeMsg').textContent = e.message; if (!games.length) fail(e); } }
  finally { if (t === token) { b.disabled = false; b.textContent = 'Charger le mois précédent'; b.hidden = !archives.length; } }
}
const shown = () => games.filter(g => (!F.tc || g.timeClass === F.tc) && (!F.res || g.outcome === F.res) && (!$('fDone').checked || summary(g.id)));
export function refresh() { if (games.length) { draw(); drawProfile(); } }

function drawProfile() {
  const p = $('profile'), first = p.hidden, l = games, n = k => l.filter(g => g.outcome === k).length;
  const acc = l.map(g => summary(g.id)?.[g.side]?.[S.method]).filter(x => x != null);
  const chips = ['bullet', 'blitz', 'rapid', 'daily'].filter(k => ratings?.[k]).map(k => `<span class="chip">${ico(k)}${TC[k]} <b>${esc(ratings[k])}</b></span>`).join('');
  p.hidden = false;
  p.innerHTML = `${avatar({ name: user, avatar: me?.avatar })}<div class="who"><h2>${esc(me?.name || user)}</h2><div class="chips">${chips}</div></div>
    <div class="wdl"><div class="track"><i class="win" style="flex:${n('win')}"></i><i class="draw" style="flex:${n('draw')}"></i><i class="loss" style="flex:${n('loss')}"></i></div><span>${n('win')} victoires, ${n('draw')} nulles, ${n('loss')} défaites</span></div>
    <div class="avg"><b>${acc.length ? fr(acc.reduce((a, b) => a + b, 0) / acc.length) : '–'}</b><span>${acc.length ? `précision moyenne sur ${acc.length} partie${acc.length > 1 ? 's' : ''}` : 'aucune partie analysée'}</span></div>`;
  if (first) enter(p);
}
function draw(anim) {
  const list = shown(), S1 = { win: '1', loss: '0', draw: '½' }, op = { win: 'loss', loss: 'win', draw: 'draw' };
  $('games').innerHTML = list.slice(0, limit).map(g => {
    const s = summary(g.id), i = games.indexOf(g);
    const row = c => { const p = c === 'w' ? g.white : g.black, o = c === g.side ? g.outcome : op[g.outcome]; return `<span class="pl${c === g.side ? ' me' : ''}"><i class="${c}"></i><b>${esc(p.name)}</b><small>${esc(p.rating)}</small><em class="${o}">${S1[o]}</em></span>`; };
    const acc = s && s.w && s.b ? `<span class="acc2"><b class="${g.side === 'w' ? 'me' : ''}">${fr(s.w[S.method])}</b><b class="${g.side === 'b' ? 'me' : ''}">${fr(s.b[S.method])}</b></span>` : '<span class="todo">Analyser</span>';
    const n = s?.n[g.side] || {}, marks = ['brilliant', 'great', 'mistake', 'miss', 'blunder'].filter(k => n[k]).map(k => `<span>${badge(k, 1)}${n[k]}</span>`).join('');
    return `<li><button data-i="${i}" class="${g.outcome}">${miniBoard(g.fen, g.side === 'b')}<span class="pls">${row('w')}${row('b')}<small class="op">${ico(g.timeClass)}${TC[g.timeClass] || ''}${g.opening ? `, ${esc(g.opening)}` : ''}</small></span>
      ${acc}<span class="mks">${marks}</span><span class="cnt">${g.moves || ''}</span><span class="dt">${new Date(g.end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span></button></li>`;
  }).join('') || `<li class="none">${$('fDone').checked ? 'Aucune partie analysée avec ces filtres.' : 'Aucune partie avec ces filtres dans les mois chargés.'}</li>`;
  if (anim) [...$('games').children].slice(0, 12).forEach((li, k) => enter(li, 14, k * 28));
}
