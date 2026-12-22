import { $, S, THEMES, PIECES, SOUNDS, METHODS, setting, applyTheme, onSetting, ico, enter, play } from './ui.js';
import { ENGINES, hasFullEngine } from './engine.js';
import { initHome, refresh } from './home.js';
import { initReview, openGame, closeGame } from './review.js';

document.querySelectorAll('[data-i]').forEach(e => { if (e.tagName === 'I') e.outerHTML = ico(e.dataset.i); });
applyTheme();

/* ---------- Navigation ---------- */
function show(review) {
  $('home').hidden = review; $('review').hidden = !review;
  $('rHome').toggleAttribute('data-on', !review); enter($(review ? 'review' : 'home'), 12);
}
let homeY = 0;
function open(info) {
  homeY = scrollY; show(true);
  try { openGame(info); } catch (e) { show(false); throw e; }
  scrollTo(0, 0); if (!history.state?.r) history.pushState({ r: 1 }, '');
}
function leave() { closeGame(); show(false); refresh(); scrollTo(0, homeY); }
if (history.state?.r) history.replaceState(null, '');
addEventListener('popstate', () => { if (!$('review').hidden) leave(); });
const home = () => { if ($('review').hidden) scrollTo({ top: 0, behavior: 'smooth' }); else if (history.state?.r) history.back(); else leave(); };
$('back').onclick = $('rHome').onclick = home;

/* ---------- Fenêtres ---------- */
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));
$('rPaste').onclick = () => { $('pgnMsg').textContent = ''; $('dPgn').showModal(); };
$('pgnForm').onsubmit = e => {
  e.preventDefault();
  const back = !$('review').hidden;
  if (back) closeGame();
  try { open({ pgn: $('pgn').value.trim() }); $('dPgn').close(); $('pgn').value = ''; } catch (x) { $('pgnMsg').textContent = x.message; }
};
const soundBtn = () => { $('rSound').innerHTML = `${ico(S.sound ? 'sound' : 'mute')}<span>Son</span>`; $('rSound').setAttribute('aria-pressed', S.sound); };
$('rSound').onclick = () => { setting('sound', !S.sound); play('move'); };
soundBtn();

/* ---------- Réglages ---------- */
let full = false;
const fit = () => (innerWidth > 960 ? Math.min(innerHeight - 124, innerWidth - 574) : innerWidth - 48);
const sw = (k, l) => `<label class="line"><span>${l}</span><input type="checkbox" class="sw" data-k="${k}"${S[k] ? ' checked' : ''}></label>`;
const seg = (k, o) => `<div class="seg">${o.map(([v, l]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(S[k]) === String(v)}">${l}</button>`).join('')}</div>`;
function drawSettings() {
  const max = Math.max(320, fit());
  $('setBody').innerHTML = `
  <section><h3>Plateau</h3>
    <label class="line"><span>Taille</span><input type="range" id="sSize" min="300" max="${max}" value="${Math.min(S.board || max, max)}"><button data-k="board" data-v="auto"${S.board ? '' : ' disabled'}>Auto</button></label>
    <div class="tiles">${Object.entries(THEMES).map(([k, [l, a, b]]) => `<button data-k="theme" data-v="${k}" aria-pressed="${S.theme === k}"><span class="sq" style="background:repeating-conic-gradient(${b} 0 25%,${a} 0 50%) 0 0/50% 50%"></span>${l}</button>`).join('')}</div>
    <h4>Pièces</h4><div class="tiles">${Object.entries(PIECES).map(([k, l]) => `<button data-k="pieces" data-v="${k}" aria-pressed="${S.pieces === k}"><span class="sq pc2"><img src="pieces/${k}/wN.svg" alt=""><img src="pieces/${k}/bQ.svg" alt=""></span>${l}</button>`).join('')}</div>
    <div class="line"><span>Vitesse des pièces</span>${seg('anim', [[0, 'Aucune'], [120, 'Rapide'], [200, 'Normale'], [380, 'Lente']])}</div></section>
  <section><h3>Sons</h3>${sw('sound', 'Activer les sons')}
    <div class="line"><span>Son des pièces</span>${seg('pack', Object.entries(SOUNDS))}</div>
    <label class="line"><span>Volume</span><input type="range" id="sVol" min="0" max="100" value="${S.volume}"></label></section>
  <section id="s-method"><h3>Calcul de la précision</h3><div class="opts">${METHODS.map(([l, d], i) => `<button data-k="method" data-v="${i}" aria-pressed="${S.method === i}"><b>${l}</b><small>${d}</small></button>`).join('')}</div></section>
  <section><h3>Analyse</h3>
    <div class="line"><span>Profondeur</span>${seg('depth', [[12, 'Rapide'], [16, 'Standard'], [20, 'Approfondie']])}</div>
    ${full ? `<div class="line"><span>Moteur</span>${seg('engine', [['lite', 'Léger'], ['full', 'Complet']])}</div>` : ''}
    ${sw('auto', "Analyser dès l'ouverture d'une partie")}</section>
  <section><h3>Affichage</h3>${sw('bar', "Barre d'évaluation")}${sw('arrows', 'Flèche du meilleur coup')}${sw('badges', 'Icône du coup sur le plateau')}${sw('dots', 'Coups possibles')}${sw('coords', 'Coordonnées')}</section>`;
}
function openSettings(sec) { drawSettings(); $('dSet').showModal(); if (sec) $('s-' + sec)?.scrollIntoView({ block: 'center' }); }
$('rSet').onclick = () => openSettings();
$('setBody').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const { k, v } = b.dataset;
  setting(k, k === 'board' ? null : /^\d+$/.test(v) ? +v : v);
  if (k === 'board') { $('sSize').value = $('sSize').max; b.disabled = true; return; }
  document.querySelectorAll(`#setBody button[data-k="${k}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
  if (k === 'pack') { play('move'); setTimeout(play, 260, 'capture'); setTimeout(play, 560, 'check'); }
});
$('setBody').addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'sSize') { setting('board', +t.value); $('setBody').querySelector('[data-k=board]').disabled = false; }
  else if (t.id === 'sVol') setting('volume', +t.value);
  else if (t.dataset.k) { setting(t.dataset.k, t.checked); if (t.dataset.k === 'sound') play('move'); }
});
$('setBody').addEventListener('change', e => { if (e.target.id === 'sVol') play('capture'); });
onSetting(k => { if (k === 'sound') soundBtn(); });

hasFullEngine().then(ok => { full = ok; if (!ok && S.engine === 'full') setting('engine', 'lite'); });
initReview({ openSettings });
initHome(info => { try { open(info); } catch (e) { $('homeMsg').className = 'msg bad'; $('homeMsg').textContent = e.message; } });
show(false);
