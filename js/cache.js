// Analyses mémorisées dans le navigateur : évaluations complètes et résumé affiché dans la liste.
import { store } from './ui.js';
import { parseGame, refine, classify, accuracies } from './analysis.js';

const V = 1, MAX = 150;
const sums = store.get('sums', {});
export const book = fetch('openings.json').then(r => r.json()).catch(() => ({ names: [], pos: {} }));
const key = (id, e, d) => `a:${id}:${e}:${d}`;
export const summary = id => sums[id] || null;

export async function compute(game, evals) {
  refine(game, evals);
  const r = classify(game, evals, await book);
  return { moves: r.moves, opening: r.opening, acc: accuracies(game, evals, r.moves) };
}
export function saveSummary(id, game, r, e, d) {
  const n = { w: {}, b: {} };
  r.moves.forEach((m, i) => { const c = n[game.plies[i].color]; c[m.cls] = (c[m.cls] || 0) + 1; });
  const round = a => a?.map(x => +x.toFixed(1)) ?? null;
  sums[id] = { e, d, w: round(r.acc.w.total), b: round(r.acc.b.total), n };
  const ids = Object.keys(sums);
  if (ids.length > 2000) delete sums[ids[0]];
  store.set('sums', sums);
}
export function loadEvals(id, plies, e, d) {
  const c = store.get(key(id, e, d), null);
  return c?.v === V && c.evals.length === plies + 1 ? c.evals : null;
}
export function saveEvals(id, e, d, evals) {
  const k = key(id, e, d), idx = store.get('cacheIndex', []).filter(x => x !== k);
  const drop = () => store.del(idx.shift());
  while (idx.length >= MAX) drop();
  while (!store.set(k, { v: V, evals }) && idx.length) drop();
  idx.push(k); store.set('cacheIndex', idx);
}
// Parties analysées avec l'ancienne version du site : leur résumé est recalculé une fois.
export async function backfill(games, onDone) {
  const idx = store.get('cacheIndex', []);
  for (const g of games) {
    if (sums[g.id]) continue;
    const k = idx.findLast?.(x => x.startsWith(`a:${g.id}:`)); if (!k) continue;
    const [d, e] = k.split(':').reverse();
    try {
      const game = parseGame(g.pgn), evals = loadEvals(g.id, game.plies.length, e, +d);
      if (!evals) continue;
      saveSummary(g.id, game, await compute(game, evals), e, +d); onDone();
      await new Promise(r => setTimeout(r, 30));
    } catch {}
  }
}
