// API publique de chess.com (lecture seule, sans clé).
// Les requêtes sont faites l'une après l'autre : c'est ce que demande chess.com.
const API = 'https://api.chess.com/pub/player/';
let queue = Promise.resolve();

async function fetchJson(url) {
  let r;
  try { r = await fetch(url); }
  catch { throw new Error("Impossible de joindre chess.com. Vérifie ta connexion et l'orthographe du pseudo, puis réessaie."); }
  if (r.status === 404) throw new Error("Ce pseudo n'existe pas sur chess.com.");
  if (r.status === 429) throw new Error('chess.com reçoit trop de demandes. Attends une minute puis réessaie.');
  if (!r.ok) throw new Error(`chess.com a répondu avec une erreur (${r.status}).`);
  return r.json();
}
function get(url) {
  const p = queue.then(() => fetchJson(url));
  queue = p.catch(() => {});
  return p;
}

const known = new Map();
export function profile(username) {
  const k = username.trim().toLowerCase();
  if (!known.has(k)) known.set(k, get(API + encodeURIComponent(k)).then(d => ({ name: d.url?.split('/').pop() || username, avatar: d.avatar || null })).catch(() => { known.delete(k); return null; }));
  return known.get(k);
}
export const stats = username => get(API + encodeURIComponent(username.trim().toLowerCase()) + '/stats').then(d => ({
  bullet: d.chess_bullet?.last?.rating, blitz: d.chess_blitz?.last?.rating, rapid: d.chess_rapid?.last?.rating, daily: d.chess_daily?.last?.rating,
}));

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const REASONS = {
  checkmated: 'par mat', resigned: 'par abandon', timeout: 'au temps', abandoned: 'partie quittée',
  agreed: 'accord mutuel', repetition: 'répétition', stalemate: 'pat', insufficient: 'matériel insuffisant',
  '50move': 'règle des 50 coups', timevsinsufficient: 'temps contre matériel insuffisant',
};

export async function listArchives(username) {
  const d = await get(API + encodeURIComponent(username.trim().toLowerCase()) + '/games/archives');
  return d.archives.reverse(); // du plus récent au plus ancien
}

export async function loadArchive(url, username) {
  const me = username.trim().toLowerCase();
  const d = await get(url);
  return d.games
    .filter(g => g.rules === 'chess' && g.pgn)
    .map(g => {
      const side = g.white.username.toLowerCase() === me ? 'w' : 'b';
      const mine = side === 'w' ? g.white : g.black, other = side === 'w' ? g.black : g.white;
      const outcome = mine.result === 'win' ? 'win' : DRAWS.has(mine.result) ? 'draw' : 'loss';
      return {
        id: g.url, url: g.url, pgn: g.pgn, side, outcome,
        reason: REASONS[outcome === 'win' ? other.result : mine.result] || '',
        white: { name: g.white.username, rating: g.white.rating },
        black: { name: g.black.username, rating: g.black.rating },
        timeClass: g.time_class, timeControl: g.time_control, end: g.end_time * 1000,
        accuracies: g.accuracies || null, fen: g.fen || '', moves: +[...g.pgn.matchAll(/(?:^|[\s}])(\d+)\.+\s/g)].at(-1)?.[1] || null,
        opening: /\/undefined$/i.test(g.eco || '') ? '' : decodeURIComponent((g.eco || '').split('/').pop() || '').replace(/-/g, ' ').replace(/ \d+\..*$/, ''),
      };
    })
    .reverse();
}
