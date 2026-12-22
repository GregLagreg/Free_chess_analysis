// Stockfish 19 (WebAssembly) dans un Web Worker, piloté par le protocole UCI.
export const ENGINES = {
  lite: { label: 'Stockfish 19 léger', file: 'engine/stockfish-19-lite-single.js' },
  full: { label: 'Stockfish 19 complet', file: 'engine/stockfish-19-single.js' },
};

export async function hasFullEngine() {
  try {
    const r = await fetch(ENGINES.full.file, { method: 'HEAD' });
    return r.ok && /javascript/.test(r.headers.get('content-type') || '');
  } catch { return false; }
}

export class Engine {
  constructor(kind = 'lite') {
    this.worker = new Worker(ENGINES[kind].file);
    this.waiters = [];
    this.job = null;
    this.chain = Promise.resolve();
    this.failed = new Promise((_, rej) => { this.fail = rej; });
    this.failed.catch(() => {});
    this.worker.onerror = e => {
      e.preventDefault?.();
      this.fail(new Error("Stockfish n'a pas pu démarrer. Recharge la page ; si ça persiste, essaie un autre navigateur."));
    };
    this.worker.onmessage = e => this.onLine(String(e.data));
    this.multipv = 1;
    this.ready = this.init();
    this.ready.catch(() => {});
  }
  send(s) { this.worker.postMessage(s); }
  waitFor(prefix) {
    return Promise.race([this.failed, new Promise(res => this.waiters.push({ prefix, res }))]);
  }
  async init() {
    let w = this.waitFor('uciok'); this.send('uci'); await w;
    this.send('setoption name Hash value 32');
    w = this.waitFor('readyok'); this.send('isready'); await w;
  }
  onLine(line) {
    for (let i = 0; i < this.waiters.length; i++)
      if (line.startsWith(this.waiters[i].prefix)) { this.waiters.splice(i, 1)[0].res(line); break; }
    const job = this.job;
    if (!job) return;
    if (line.startsWith('info ') && line.includes(' pv ')) {
      if (/ (lower|upper)bound /.test(line)) return;
      const depth = +/ depth (\d+)/.exec(line)[1];
      const n = +(/ multipv (\d+)/.exec(line)?.[1] ?? 1) - 1;
      const sc = / score (cp|mate) (-?\d+)/.exec(line);
      if (!sc) return;
      const v = +sc[2] * job.sign; // toujours du point de vue des Blancs
      job.lines[n] = { depth, score: sc[1] === 'cp' ? { cp: v } : { mate: v }, pv: / pv (.+)$/.exec(line)[1].trim().split(' ') };
      job.onInfo?.(job.lines.filter(Boolean));
    } else if (line.startsWith('bestmove')) {
      this.job = null;
      job.resolve(job.lines.filter(Boolean));
    }
  }
  // Une seule recherche à la fois ; les suivantes attendent leur tour.
  analyse(start, moves, opts) {
    const run = async () => {
      await this.ready;
      if (opts.cancelled?.()) return [];
      const mpv = opts.multipv ?? 1;
      if (mpv !== this.multipv) { this.send(`setoption name MultiPV value ${mpv}`); this.multipv = mpv; }
      this.send(`position fen ${start}${moves.length ? ' moves ' + moves.join(' ') : ''}`);
      const blackStarts = start.split(' ')[1] === 'b';
      const sign = (moves.length % 2 === 1) !== blackStarts ? -1 : 1;
      const p = new Promise(resolve => { this.job = { sign, lines: [], onInfo: opts.onInfo, resolve }; });
      this.send(`go depth ${opts.depth}${opts.movetime ? ' movetime ' + opts.movetime : ''}`);
      return Promise.race([this.failed, p]);
    };
    const r = this.chain.then(run);
    this.chain = r.catch(() => {});
    return r;
  }
  stop() { if (this.job) this.send('stop'); }
  destroy() { this.fail(new Error('arrêt')); this.worker.terminate(); }
}
