// Échiquier : affichage, animation, glisser-déposer, clic-clic, flèches.
import { Chess } from '../vendor/chess.js';
const FILES = 'abcdefgh', NS = 'http://www.w3.org/2000/svg';

export class Board {
  constructor(root, onMove) {
    this.root = root; this.onMove = onMove; this.flipped = false; this.els = new Map(); this.sel = null; this.enabled = true;
    root.innerHTML = '<div class="squares"></div><div class="marks"></div><div class="pieces"></div><svg class="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="badges"></div><div class="promo" hidden></div>';
    [this.squares, this.marks, this.layer, this.svg, this.badges, this.promo] = root.children;
    root.addEventListener('pointerdown', e => this.down(e));
    this.drawSquares();
  }
  xy(sq) { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return this.flipped ? [7 - f, r] : [f, 7 - r]; }
  at(e) {
    const b = this.root.getBoundingClientRect();
    let x = Math.floor((e.clientX - b.left) / b.width * 8), y = Math.floor((e.clientY - b.top) / b.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    if (this.flipped) { x = 7 - x; y = 7 - y; }
    return FILES[x] + (8 - y);
  }
  drawSquares() {
    let h = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const f = this.flipped ? 7 - x : x, r = this.flipped ? y + 1 : 8 - y;
      h += `<div class="${(x + y) % 2 ? 'dk' : 'lt'}">${x === 0 ? `<i class="rk">${r}</i>` : ''}${y === 7 ? `<i class="fl">${FILES[f]}</i>` : ''}</div>`;
    }
    this.squares.innerHTML = h;
  }
  place(el, sq) { const [x, y] = this.xy(sq); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; }
  flip(v) {
    if (v === this.flipped) return;
    this.flipped = v; this.drawSquares();
    for (const [s, el] of this.els) this.place(el, s);
    this.decorate(this.deco || {});
  }
  set(fen) {
    this.fen = fen; this.select(null); this.closePromo();
    const want = new Map();
    fen.split(' ')[0].split('/').forEach((row, y) => {
      let x = 0;
      for (const ch of row) if (/\d/.test(ch)) x += +ch;
        else want.set(FILES[x++] + (8 - y), (ch < 'a' ? 'w' : 'b') + ch.toUpperCase());
    });
    const free = [], next = new Map();
    for (const [s, el] of this.els) if (want.get(s) === el.dataset.p) next.set(s, el); else free.push([s, el]);
    for (const [s, p] of want) {
      if (next.has(s)) continue;
      let k = -1, d = 99;
      free.forEach(([fs, el], i) => {
        const q = Math.abs(fs.charCodeAt(0) - s.charCodeAt(0)) + Math.abs(fs[1] - s[1]);
        if (el.dataset.p === p && q < d) { d = q; k = i; }
      });
      let el;
      if (k >= 0) el = free.splice(k, 1)[0][1];
      else {
        el = document.createElement('div'); el.className = 'pc'; el.dataset.p = p;
        el.style.backgroundImage = `url(pieces/${p}.svg)`; this.layer.append(el);
      }
      next.set(s, el);
    }
    free.forEach(([, el]) => el.remove());
    this.els = next;
    for (const [s, el] of next) this.place(el, s);
  }
  // deco : { last:[from,to], color, badge:{sq,icon,color}, arrows:[{uci,color}] }
  decorate(deco) {
    this.deco = deco;
    this.marks.innerHTML = this.badges.innerHTML = this.svg.innerHTML = '';
    for (const s of deco.last || []) this.mark(s, 'last', deco.color);
    if (deco.badge) {
      const b = document.createElement('div'); b.className = 'bd'; b.textContent = deco.badge.icon;
      const [x, y] = this.xy(deco.badge.sq);
      b.style.cssText = `background:${deco.badge.color};left:${Math.min((x + 1) * 12.5, 97.8)}%;top:${Math.max(y * 12.5, 2.2)}%`;
      this.badges.append(b);
    }
    for (const a of deco.arrows || []) this.arrow(a);
  }
  mark(sq, cls, color) {
    const d = document.createElement('div'); d.className = 'mk ' + cls; if (color) d.style.setProperty('--c', color);
    this.place(d, sq); this.marks.append(d);
  }
  arrow({ uci, color }) {
    const [x1, y1] = this.xy(uci.slice(0, 2)).map(v => v + .5), [x2, y2] = this.xy(uci.slice(2, 4)).map(v => v + .5);
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const w = .085, hw = .23, s = .3, e = L - .06, n = L - .44;
    const pt = (l, o) => `${x1 + ux * l - uy * o},${y1 + uy * l + ux * o}`;
    const p = document.createElementNS(NS, 'polygon');
    p.setAttribute('points', [pt(s, w), pt(n, w), pt(n, hw), pt(e, 0), pt(n, -hw), pt(n, -w), pt(s, -w)].join(' '));
    p.setAttribute('fill', color); p.setAttribute('opacity', '.82'); this.svg.append(p);
  }
  select(sq) {
    this.sel = sq;
    this.marks.querySelectorAll('.sel,.dot').forEach(x => x.remove());
    if (!sq) { this.targets = []; return; }
    this.mark(sq, 'sel');
    this.targets = new Chess(this.fen).moves({ square: sq, verbose: true });
    for (const t of new Set(this.targets.map(m => m.to))) this.mark(t, this.els.has(t) ? 'dot cap' : 'dot');
  }
  down(e) {
    if (e.button || !this.enabled || !this.fen || e.target.closest('.promo')) return;
    this.closePromo();
    const sq = this.at(e); if (!sq) return;
    const el = this.els.get(sq), mine = el && el.dataset.p[0] === this.fen.split(' ')[1];
    if (this.sel && !mine) { const s = this.sel; this.attempt(s, sq); return; }
    if (!mine) return;
    e.preventDefault();
    const wasSel = this.sel === sq;
    this.select(sq);
    const b = this.root.getBoundingClientRect(), sx = e.clientX, sy = e.clientY; let moved = false;
    const mv = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true; el.classList.add('drag');
      el.style.transform = `translate(${ev.clientX - b.left - b.width / 16}px,${ev.clientY - b.top - b.height / 16}px)`;
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const to = moved && ev.type === 'pointerup' ? this.at(ev) : null;
      const ok = to && to !== sq && this.attempt(sq, to);
      if (!ok && this.els.get(sq) === el) this.place(el, sq);
      requestAnimationFrame(() => el.classList.remove('drag'));
      if (!moved && wasSel) this.select(null);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  attempt(from, to) {
    const ms = (this.targets || []).filter(m => m.from === from && m.to === to);
    if (!ms.length) { this.select(null); return false; }
    if (ms[0].promotion) { this.askPromo(from, to, ms[0].color); return false; }
    this.select(null); this.onMove(from + to); return true;
  }
  askPromo(from, to, color) {
    this.promo.innerHTML = '';
    for (const [p, n] of [['q', 'dame'], ['r', 'tour'], ['b', 'fou'], ['n', 'cavalier']]) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Promouvoir en ' + n);
      b.style.backgroundImage = `url(pieces/${color}${p.toUpperCase()}.svg)`;
      b.onclick = () => { this.closePromo(); this.select(null); this.onMove(from + to + p); };
      this.promo.append(b);
    }
    this.promo.hidden = false;
  }
  closePromo() { this.promo.hidden = true; }
}
