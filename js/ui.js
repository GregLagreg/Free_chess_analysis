// Outils communs : stockage, réglages, icônes, sons, petites animations.
import { CLASSES } from './analysis.js';

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

/* ---------- Réglages ---------- */
export const THEMES = {
  prune: ['Prune', '#e9e2ee', '#8f78a8'], ardoise: ['Ardoise', '#dfe6ec', '#6d8aa3'], noyer: ['Noyer', '#ecd9bd', '#a9774f'],
  sauge: ['Sauge', '#e6ebdf', '#7d9a80'], corail: ['Corail', '#f6e3da', '#cf7f6b'], nuit: ['Nuit', '#8d90a3', '#4d5168'],
};
export const PIECES = { cburnett: 'Classique', merida: 'Merida', chessnut: 'Chessnut', mpchess: 'Manuscrit', fantasy: 'Fantasy', rhosgfx: 'Cartoon' };
export const SOUNDS = { bois: 'Bois', feutre: 'Feutre', marbre: 'Marbre', arcade: 'Arcade' };
export const METHODS = [
  ['Indulgente', 'Garde la moyenne la plus favorable'],
  ['Équilibrée', 'Méthode de Lichess : les moments tendus comptent plus'],
  ['Sévère', 'Garde la moyenne la moins favorable : les erreurs pèsent lourd'],
];
const DEFAULTS = {
  theme: 'prune', pieces: 'cburnett', sound: true, pack: 'bois', volume: 70, anim: 200, coords: true, bar: true, arrows: true,
  badges: true, dots: true, auto: true, method: 1, board: null, engine: 'lite', depth: 16,
};
export const S = { ...DEFAULTS, engine: store.get('engine', 'lite'), depth: +store.get('depth', 16), ...store.get('settings', {}) };
if (!THEMES[S.theme]) S.theme = 'prune';
if (!PIECES[S.pieces]) S.pieces = 'cburnett';
if (!SOUNDS[S.pack]) S.pack = 'bois';
if (![12, 16, 20].includes(S.depth)) S.depth = 16;
if (![0, 1, 2].includes(S.method)) S.method = 1;
const listeners = new Set();
export const onSetting = f => listeners.add(f);
export function setting(k, v) { S[k] = v; store.set('settings', S); applyTheme(); listeners.forEach(f => f(k, v)); }
export function applyTheme() {
  const r = document.documentElement.style, t = THEMES[S.theme];
  r.setProperty('--lt', t[1]); r.setProperty('--dk', t[2]); r.setProperty('--ad', S.anim + 'ms');
  if (S.board) r.setProperty('--want', S.board + 'px'); else r.removeProperty('--want');
  const c = document.body.classList;
  c.toggle('nocoords', !S.coords); c.toggle('nobar', !S.bar); c.toggle('nodots', !S.dots);
}
export const pieceUrl = p => `pieces/${S.pieces}/${p}.svg`;

/* ---------- Icônes (dessinées pour ce site) ---------- */
const P = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  paste: '<path d="M8 5H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 3h6v4H9zM8.5 12h7M8.5 16h4.5"/>',
  gear: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18V6L7.5 9.500zM15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18V6L7.5 9.500zM16 10l4.5 4.500M20.5 10 16 14.5"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  first: '<path d="M17.5 5.5 11 12l6.5 6.500M6.5 5.500v13"/>', last: '<path d="M6.5 5.5 13 12l-6.5 6.500M17.5 5.500v13"/>',
  play: '<path d="M8 5.500v13l10.5-6.500z" fill="currentColor"/>', pause: '<path d="M8.5 6v12M15.5 6v12" stroke-width="3"/>',
  flip: '<path d="M7 20V5M3.5 8.5 7 5l3.5 3.500M17 4v15m-3.5-3.500L17 19l3.5-3.5"/>',
  share: '<path d="M12 15V4M8 7.5 12 4l4 3.500M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m15.5 15.5 4.5 4.5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>', retry: '<path d="M5 12a7 7 0 1 0 2.2-5.100L5 9M5 4.500V9h4.5"/>',
  bulb: '<path d="M9 17h6M10 20h4M8.5 14.500a6 6 0 1 1 7 0V17h-7z"/>', ext: '<path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9"/>',
  bullet: '<path d="M4 9h9c4 0 7 1.5 7 3s-3 3-7 3H4zM8 9v6"/>', blitz: '<path d="M13.5 3 5.5 13.500H12L10.5 21l8-10.500H12z"/>',
  rapid: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.500V9.500M10 3.500h4"/>', daily: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.400M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
};
export const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
const txt = t => `<text x="12" y="17" text-anchor="middle" font-size="${t.length > 1 ? 13.5 : 15}" font-weight="700" fill="#1a1420" letter-spacing="-.5">${t}</text>`;
const line = d => `<path d="${d}" fill="none" stroke="#1a1420" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const GLYPH = {
  brilliant: txt('!!'), great: txt('!'), inaccuracy: txt('?!'), mistake: txt('?'), blunder: txt('??'),
  best: '<path d="m12 5 2.1 4.6 5 .6-3.7 3.4 1 4.900L12 16.100l-4.4 2.4 1-4.9-3.7-3.4 5-.600z" fill="#1a1420"/>',
  excellent: line('m6.5 12.5 3.7 3.7 7.3-8'), good: '<circle cx="12" cy="12" r="3.6" fill="#1a1420"/>',
  book: line('M12 8.500c-1.5-1.3-3.5-1.7-5.5-1.500v9c2-.2 4 .2 5.5 1.5 1.5-1.3 3.5-1.7 5.5-1.500V7c-2-.2-4 .2-5.5 1.500zv9'),
  forced: line('M6.5 12h10.500m-4-4 4 4-4 4'), miss: line('m8 8 8 8m0-8-8 8'),
};
export const badge = (k, label) => `<svg class="cl" viewBox="0 0 24 24" ${label ? `role="img" aria-label="${CLASSES[k].label}"` : 'aria-hidden="true"'}><rect x="1" y="1" width="22" height="22" rx="8" fill="${CLASSES[k].color}"/>${GLYPH[k]}</svg>`;

/* ---------- Animations ---------- */
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export function enter(el, dy = 10, delay = 0) {
  if (calm() || !el?.animate) return;
  el.animate([{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
}
export function countUp(el, to) {
  const f = v => v.toFixed(1).replace('.', ',');
  if (calm() || document.hidden) { el.textContent = f(to); return; }
  const t0 = performance.now(), D = 900;
  const tick = t => {
    const k = Math.min(1, Math.max(0, (t - t0) / D));
    el.textContent = f(to * (1 - (1 - k) ** 4));
    if (k < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  tick(t0); requestAnimationFrame(tick);
}
let toastT;
export function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200);
}

/* ---------- Sons : synthétisés dans le navigateur, aucun fichier audio ---------- */
let ac, noise;
// f : hauteur du choc, q : résonance, d : durée, body : corps grave, n : part de bruit, w : forme d'onde
const PACK = {
  bois: { f: 1500, q: 2.2, d: .055, body: 210, n: 1, w: 'sine' },
  feutre: { f: 520, q: .9, d: .075, body: 130, n: .9, w: 'sine' },
  marbre: { f: 3400, q: 5, d: .07, body: 620, n: .9, w: 'triangle' },
  arcade: { f: 900, q: 1, d: .06, body: 440, n: 0, w: 'square' },
};
function ctx() {
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ac = new C();
    noise = ac.createBuffer(1, ac.sampleRate * .3, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
function env(g, t, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + d); }
function knock(p, at, power, pitch = 1) {
  const t = ac.currentTime + at, v = S.volume / 100 * power;
  if (p.n) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = 'bandpass'; f.frequency.value = p.f * pitch; f.Q.value = p.q;
    env(g, t, v * p.n * 1.6, p.d); s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + p.d + .02);
  }
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = p.w; o.frequency.setValueAtTime(p.body * pitch * 1.5, t); o.frequency.exponentialRampToValueAtTime(p.body * pitch * .8, t + p.d);
  env(g, t, v * (p.w === 'square' ? .09 : .45), p.d * 1.5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + p.d * 1.6);
}
function tone(freq, at, d, power) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = S.pack === 'arcade' ? 'square' : 'triangle'; o.frequency.value = freq;
  env(g, t, S.volume / 100 * power * (S.pack === 'arcade' ? .3 : 1), d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .02);
}
export function play(kind) {
  if (!S.sound || !S.volume || !ctx()) return;
  const p = PACK[S.pack];
  if (kind === 'move') knock(p, 0, .8);
  else if (kind === 'capture') { knock(p, 0, 1, 1.25); knock(p, .035, .8, .8); }
  else if (kind === 'castle') { knock(p, 0, .8); knock(p, .11, .8, 1.1); }
  else if (kind === 'check') { knock(p, 0, .9, 1.15); tone(880, .02, .16, .16); }
  else if (kind === 'promote') { knock(p, 0, .8); [523, 659, 784].forEach((f, i) => tone(f, .05 + i * .07, .18, .15)); }
  else if (kind === 'end') { knock(p, 0, 1); [392, 494, 587].forEach(f => tone(f, .06, .6, .11)); }
  else if (kind === 'good') [659, 988].forEach((f, i) => tone(f, i * .09, .22, .16));
  else if (kind === 'bad') [247, 196].forEach((f, i) => tone(f, i * .11, .22, .18));
}
export const soundOf = san => (san.includes('#') ? 'end' : san.includes('=') ? 'promote' : san.includes('+') ? 'check' : san.startsWith('O') ? 'castle' : san.includes('x') ? 'capture' : 'move');

/* ---------- Mini-échiquier (un seul élément) ---------- */
export function miniBoard(fen, flipped) {
  const im = [];
  fen.split(' ')[0].split('/').forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { x += +ch; continue; }
      const X = flipped ? 7 - x : x, Y = flipped ? 7 - y : y; x++;
      im.push(`url(${pieceUrl((ch < 'a' ? 'w' : 'b') + ch.toUpperCase())}) ${X / 7 * 100}% ${Y / 7 * 100}%/12.5% 12.5% no-repeat`);
    }
  });
  im.push('repeating-conic-gradient(var(--dk) 0 25%,var(--lt) 0 50%) 0 0/25% 25%');
  return `<span class="mini" style="background:${im.join(',')}"></span>`;
}
export function avatar(p) {
  const l = esc((p.name || '?')[0].toUpperCase());
  return `<span class="av">${l}${p.avatar && /^https:\/\//.test(p.avatar) ? `<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
}
