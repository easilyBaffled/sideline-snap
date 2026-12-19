// Game UI drawn in the cel-shaded style: ink-bordered cut panels, gold buttons, paper and ink.
import { BINDER, RARES, RARE_LABELS, DRIVE } from '../data/drive.js';
import { TEAMS } from '../data/teams.js';
import { compareNotes } from './photo.js';
import { CARDS, ENERGY_POOL, canAfford } from './energy.js';
import { coverCrop } from './crop.js';
// object-position for a portrait box showing a wide photo: the same slice coverCrop cuts, as a percentage
const coverPos = (cx) => { const r = coverCrop(cx, 960, 640); return Math.round((r.sx / (960 - r.sw)) * 100); };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ORD = ['', '1ST', '2ND', '3RD', '4TH'];
const spotText = (yl) => (yl > 50 ? 'NYG ' + (100 - yl) : yl === 50 ? '50' : 'NE ' + yl);
const cut = (inner, cls = '', style = '') => `<div class="cut ${cls}" style="${style}"><div class="fill">${inner}</div></div>`;
const btn = (id, label, cls = '') => `<button class="btn ${cls}" id="${id}"><span>${label}</span></button>`;
export const TIERS = [['STRINGER', 0], ['LOCAL PAPER', 180], ['WIRE SERVICE', 220], ['NATIONAL MAGAZINE', 250], ['SUPER BOWL SIDELINE', 275]];
export const tierFor = (score) => TIERS.reduce((m, t) => (score >= t[1] ? t : m), TIERS[0]);
const nextTier = (score) => TIERS.find((t) => t[1] > score);
const shortDesc = (d) => d.replace(/^\([^)]*\)\s*/, '').replace(/^\((No Huddle, )?Shotgun\)\s*/, '').replace(/\d+-/g, '');

export function loading(k) { const b = $('lbar'); if (b) b.style.width = Math.round(k * 100) + '%'; }
export function doneLoading() { $('loading').classList.add('hidden'); }
export function hud(on) { $('hud').classList.toggle('hidden', !on); }

let screenCb = null, lastSheet = null, lastMag = null;
function screen(html, cls = '', justify = 'flex-start') {
  const s = $('screen'); s.className = cls; s.style.justifyContent = justify; s.innerHTML = html; s.classList.remove('hidden'); return s;
}
export const scoutVisible = () => !!$('readyBtn') && !$('screen').classList.contains('hidden'); // the scouting card is the screen showing (not the Binder, not nothing)
export function hideScreen() { $('screen').classList.add('hidden'); $('screen').innerHTML = ''; }
const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };

// ---------- title ----------
export function showTitle(store, onStart, onTutorial, onSpeed) {
  const got = RARES.filter((r) => store.rares[r]).length, bk = Object.keys(BINDER).filter((n) => store.binder[n]).length;
  const tier = tierFor(store.best || 0), first = !store.tutorialDone;
  screen(`<div class="cols">
    <div class="col">
    <div class="title" style="margin-top:6px">SIDELINE<br>SNAP</div>
    <div class="sub ol" style="font-size:15px">SUPER BOWL XLII · THE FINAL DRIVE</div>
    <div class="grow"></div>
    ${btn('startBtn', 'PLAY ▶')}
    <div style="height:8px"></div>
    ${btn('tutBtn', first ? 'PRACTICE SNAP FIRST' : 'PRACTICE', 'alt')}
    </div>
    <div class="col" style="flex:1.15">
    ${cut(`<div class="scroll" style="padding:10px 12px;height:100%">
      <div class="k" style="font-size:13px;display:flex;justify-content:space-between"><span>NYG 10 · NE 14</span><span>Q4 · 2:39</span></div>
      <div class="p" style="margin:8px 0 8px">You’re on the Giants’ near sideline with a 400mm lens. Twelve snaps. File your three best.</div>
      <details class="how"><summary class="k" style="font-size:12px;cursor:pointer">HOW IT WORKS</summary>
        <div class="note"><b>Before each snap:</b> the clock waits while you spend 4 energy on intel or help. Tap READY to start it.</div>
        <div class="note"><b>Then:</b> zoom in on players to read their tells, and drag to jog to your spot.</div>
        <div class="note"><b>After the snap:</b> your spot locks and the camera follows and zooms. Drag to frame, tap to shoot. Your editor grades every frame.</div>
        <div class="note"><b>Your rival</b> is on the same sideline. Her red arrow shows on the mini-map once the ball is snapped; compare shots after each play.</div>
        <div id="diag" class="note" style="opacity:.55;font-size:10px"></div>
      </details>
      ${speedRow(store.speed)}
      <div class="k" style="font-size:12px;margin-top:6px;display:flex;justify-content:space-between"><span>CREDENTIAL: ${tier[0]}</span><span>RARE ${got}/6 · BINDER ${bk}/8</span></div>
    </div>`, '', 'max-height:100%;min-height:0;margin-top:auto')}
    </div></div>`, 'dim', 'flex-start');
  bindSpeed(onSpeed);
  on('startBtn', () => { hideScreen(); onStart(); });
  updateDiag(); document.fonts?.ready.then(updateDiag); // again once Rubik has loaded
  on('tutBtn', () => { hideScreen(); onTutorial(); });
}

// ---------- game speed ----------
export function speedRow(v) {
  return `<div class="speed"><span class="k">GAME SPEED</span><input type="range" class="spd" min="0.4" max="1" step="0.05" value="${v}" aria-label="Game speed"><b class="k spdv">${(+v).toFixed(2)}×</b></div>`;
}
export function bindSpeed(onSpeed, onAssist) {
  document.querySelectorAll('#screen .spd').forEach((el) => {
    const out = el.parentElement.querySelector('.spdv');
    el.addEventListener('input', () => { out.textContent = (+el.value).toFixed(2) + '×'; onSpeed(+el.value); });
  });
  document.querySelectorAll('#screen .ast').forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', on); b.classList.toggle('alt', !on); b.firstElementChild.textContent = 'ASSIST ' + (on ? 'ON' : 'OFF');
    if (onAssist) onAssist(on);
  }));
}
// shutter cue: brackets flash gold at the moment; a lock dot when the assist holds a player
export function reticle(x, y, locked) {
  const af = $('af'); af.style.left = x.toFixed(1) + 'px'; af.style.top = y.toFixed(1) + 'px';
}
let clunkT = 0;
export function clunk() { // the focus brackets punch in when they find someone new
  const af = $('af'); af.classList.remove('clunk'); void af.offsetWidth; af.classList.add('clunk');
  clearTimeout(clunkT); clunkT = setTimeout(() => af.classList.remove('clunk'), 180);
}
export function nowCue(now, locked) {
  const af = $('af'); af.classList.toggle('now', now); af.classList.toggle('lock', locked);
}

// ---------- tutorial coach ----------
export function coach(step, total, title, text, onSkip) {
  const el = $('coach');
  document.querySelectorAll('.pulse').forEach((n) => n.classList.remove('pulse'));
  if (!title) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = `<div class="fill" style="padding:9px 11px 8px">
    <div class="k" style="font-size:11px;display:flex;justify-content:space-between;align-items:center"><span>PRACTICE ${step}/${total}</span>
      <button class="btn alt" id="skipTut" style="min-height:44px;margin:-8px -6px 0 0"><span style="min-height:38px;padding:0 10px;font-size:12px">SKIP</span></button></div>
    <div class="k" style="font-size:14px;margin-top:2px">${esc(title)}</div>
    <div class="p" style="font-size:12px;line-height:1.25">${esc(text)}</div></div>`;
  placeBelowReads(); // now that it has its text, so its height counts
  on('skipTut', onSkip);
}
export function pulse(id) { const e = $(id); if (e) e.classList.add('pulse'); }

// ---------- HUD bits ----------
export function setBug(game, p, score) {
  $('score').innerHTML = `NYG <b>${score.NYG}</b> NE <b>${score.NE}</b>`;
  $('clock').textContent = 'Q4 ' + p.clock;
  $('dd').textContent = `${ORD[p.down]} & ${p.yl <= p.dist ? 'GOAL' : p.dist} · ${spotText(p.yl)}`;
}
export function renderReads(map, need = 2, intel = []) {
  const el = $('reads');
  const left = need - map.size;
  const intelChips = intel.map((t) => `<div class="chip bk">${t.who}: ${esc(t.text)}</div>`).join('');
  const nudge = left > 0 ? `<div class="chip hint">${left === need ? `READ ${need} TELL${need > 1 ? 'S' : ''} FOR A SPOT` : `1 MORE READ → SPOT`}</div>` : '';
  requestAnimationFrame(() => placeBelowReads());
  el.innerHTML = intelChips + [...map.values()].map((t) => `<div class="chip ${t.binder ? 'bk' : ''}">${t.who === 'OL' ? 'O-LINE' : t.who === 'CROWD' ? 'CROWD' : '#' + t.who}: ${esc(t.text)}</div>`).join('') + nudge;
}
// editor's tip: shown at the start of a snap until your first read, or for a few seconds
let tipT;
export function tip(text) {
  const el = $('tip'); clearTimeout(tipT);
  if (!text) { el.classList.add('hidden'); return; }
  el.innerHTML = `<div class="fill"><b class="k">EDITOR</b> ${esc(text)}</div>`; el.classList.remove('hidden');
  placeBelowReads();
  tipT = setTimeout(() => el.classList.add('hidden'), 7000);
}
// live checks in the viewfinder: 2 = good, 1 = close, 0 = no, null = hidden
export function checks(c) {
  const el = $('checks');
  if (!c) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  for (const [k, cls] of [['face', 'face'], ['ball', 'ball'], ['third', 'thd']]) el.querySelector('.' + cls).dataset.v = c[k];
}
export function pingRead() { const c = $('reads').lastElementChild; if (c) { c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; } }
export function ring(k) { $('ring').setAttribute('stroke-dasharray', `${(Math.max(0, Math.min(1, k)) * 81.7).toFixed(1)} 100`); }
export function resetFilm(n) { $('filmfill').innerHTML = Array.from({ length: n }, (_, i) => `<div class="slot" id="slot${i}"></div>`).join(''); }
export function flash() { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = 1; setTimeout(() => { f.style.transition = 'opacity .09s'; f.style.opacity = 0; }, 40); }
export function flyToSlot(img, VF, i, score) {
  const slot = $('slot' + i); if (!slot) return;
  const r = slot.getBoundingClientRect();
  const f = document.createElement('img'); f.id = 'flyer'; f.src = img;
  Object.assign(f.style, { left: VF.x + 'px', top: VF.y + 'px', width: VF.w + 'px', height: VF.h + 'px' });
  $('app').appendChild(f);
  requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: 'rotate(-6deg)' })));
  setTimeout(() => { f.remove(); slot.innerHTML = `<img src="${img}"><b>${score}</b>`; slot.classList.add('used'); }, 340);
}
let bannerT;
export function banner(text) {
  const b = $('banner'); b.textContent = text; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), 1300);
}
export function snapBar(frac, text, live, bt = false) {
  $('snapfill').style.width = (frac * 100).toFixed(1) + '%';
  $('snapfill').style.background = bt ? 'var(--gold)' : live ? 'var(--red)' : 'var(--gold)';
  const t = $('snaptext'); if (t.textContent !== text) t.textContent = text; t.style.color = live && !bt ? 'var(--paper)' : 'var(--ink)';
}
// letterbox bars + ink speed rays at the edges, scaled by bullet-time strength k (0..1)
export function bulletTime(k) {
  const el = $('bt'); if (!el) return;
  el.style.opacity = k.toFixed(3);
  el.style.setProperty('--bar', (k * 34).toFixed(1) + 'px');
}
export function zoom(z, max) {
  const el = $('zoom'), h = el.clientHeight, k = Math.log(z) / Math.log(max);
  $('zthumb').style.top = 8 + (1 - k) * (h - 16) + 'px';
  $('zlbl').textContent = z.toFixed(z < 10 ? 1 : 0) + '×';
  $('zmm').textContent = Math.round(40 * z) + 'mm';
}
const tagPool = [];
export function tags(list) {
  const box = $('tags');
  while (tagPool.length < list.length) { const d = document.createElement('div'); d.className = 'tag'; box.appendChild(d); tagPool.push(d); }
  tagPool.forEach((d, i) => {
    const t = list[i];
    if (!t) { d.style.display = 'none'; return; }
    d.style.display = ''; d.className = 'tag ' + t.cls; if (d.textContent !== t.text) d.textContent = t.text;
    d.style.left = t.x + 'px'; d.style.top = t.y + 'px';
  });
}
export function offBall(off, nx, ny, W, H, VF) {
  const el = $('offball'); el.classList.toggle('hidden', !off); if (!off) return;
  const a = Math.atan2(-ny, nx), m = Math.max(Math.abs(nx), Math.abs(ny)) || 1;
  const x = (nx / m * 0.5 + 0.5) * W, y = (-ny / m * 0.5 + 0.5) * H;
  // pinned to the viewfinder's edge on the ball's side, where you are looking
  el.style.left = Math.min(VF.x + VF.w - 22, Math.max(VF.x + 22, x)) + 'px'; el.style.top = Math.min(VF.y + VF.h - 22, Math.max(VF.y + 22, y)) + 'px';
  el.style.transform = `rotate(${a + Math.PI / 2}rad)`;
}
export function cadence(p) {
  const el = $('cadence'); el.classList.toggle('hidden', !p); if (p) { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; }
}

// ---------- mini-map ----------
const MX0 = -62, MX1 = 67, MZ0 = -31, MZ1 = 34;
export const mapToField = (u, v) => ({ x: MX0 + u * (MX1 - MX0), z: MZ0 + v * (MZ1 - MZ0) });
export function map(G, you, states, riv, tgt, spot) {
  const c = $('map'), x = c.getContext('2d'), w = c.width, h = c.height;
  const X = (fx) => ((fx - MX0) / (MX1 - MX0)) * w, Z = (fz) => ((fz - MZ0) / (MZ1 - MZ0)) * h;
  x.fillStyle = '#1b1a2e'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#3f9b4a'; x.fillRect(X(-60), Z(-26.65), X(60) - X(-60), Z(26.65) - Z(-26.65));
  x.fillStyle = TEAMS.NYG.endzone; x.fillRect(X(-60), Z(-26.65), X(-50) - X(-60), Z(26.65) - Z(-26.65));
  x.fillStyle = TEAMS.NE.endzone; x.fillRect(X(50), Z(-26.65), X(60) - X(50), Z(26.65) - Z(-26.65));
  x.strokeStyle = 'rgba(244,241,230,.45)'; x.lineWidth = 1;
  for (let fx = -50; fx <= 50; fx += 10) { x.beginPath(); x.moveTo(X(fx), Z(-26.65)); x.lineTo(X(fx), Z(26.65)); x.stroke(); }
  const p = G.sim.p, x0 = 50 - p.yl, fd = Math.min(50, x0 + p.dist);
  x.lineWidth = 3; x.strokeStyle = '#f4f1e6'; x.beginPath(); x.moveTo(X(x0), Z(-26.65)); x.lineTo(X(x0), Z(26.65)); x.stroke();
  x.strokeStyle = '#ffd23f'; x.beginPath(); x.moveTo(X(fd), Z(-26.65)); x.lineTo(X(fd), Z(26.65)); x.stroke();
  for (const s of Object.values(states)) {
    if (s.team === 'PH') continue;
    x.fillStyle = s.team === 'NYG' ? '#f4f1e6' : s.team === 'NE' ? '#c60c30' : '#1b1a2e';
    x.fillRect(X(s.x) - 2, Z(s.z) - 2, 4, 4);
  }
  if (G.ball) { x.fillStyle = '#8a4a24'; x.strokeStyle = '#1b1a2e'; x.lineWidth = 2; x.beginPath(); x.arc(X(G.ball.x), Z(G.ball.z), 4, 0, 7); x.fill(); x.stroke(); }
  const tri = (px, pz, fill, s = 9) => { x.fillStyle = fill; x.strokeStyle = '#1b1a2e'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(X(px), Z(pz) - s); x.lineTo(X(px) + s * 0.8, Z(pz) + s * 0.6); x.lineTo(X(px) - s * 0.8, Z(pz) + s * 0.6); x.closePath(); x.fill(); x.stroke(); };
  if (Math.abs(tgt.x - you.x) + Math.abs(tgt.z - you.z) > 0.5) { x.strokeStyle = '#ffd23f'; x.lineWidth = 2; x.beginPath(); x.arc(X(tgt.x), Z(tgt.z), 6, 0, 7); x.stroke(); }
  if (spot) { x.fillStyle = '#ffd23f'; x.strokeStyle = '#1b1a2e'; x.lineWidth = 2.5; const sx = X(spot.x), sz = Z(spot.z - 1); x.beginPath(); x.moveTo(sx, sz - 8); x.lineTo(sx + 7, sz); x.lineTo(sx, sz + 8); x.lineTo(sx - 7, sz); x.closePath(); x.fill(); x.stroke(); }
  if (riv) tri(riv.x, riv.z - 1, '#e8453c', 8); // the rival: hidden until the snap
  c.dataset.rival = riv ? '1' : '0';
  tri(you.x, you.z - 1, '#ffd23f', 10);
}

// ---------- after each snap: contact sheet ----------
export function showSheet(res, idx, total, onNext, score, opts = {}) {
  lastSheet = [res, idx, total, onNext, score, opts];
  const p = res.play, best = res.best;
  const thumbs = res.frames.map((f) => `<div class="thumb ${f === best ? 'best' : ''}" style="width:19%"><img src="${f.img}" data-save="Sideline Snap - Snap ${p.id} - ${f.g.score}.jpg" data-cap="SNAP ${p.id} · ${f.g.score} PTS"><div class="g" style="font-size:11px;right:3px;bottom:3px">${f.g.score}</div></div>`).join('')
    || `<div class="p" style="padding:8px 0">No frames on this snap.</div>`;
  const notes = best ? [best.g.notes.find((n) => n.v > 0), best.g.notes.find((n) => n.v < 0)].filter(Boolean) : [];
  const winner = best && best.g.score >= res.rival.g.score;
  screen(cut(`<div class="cols" style="padding:10px 12px">
    <div class="col" style="flex:1.25">
      <div class="k" style="font-size:12px;display:flex;justify-content:space-between"><span>${opts.tutorial ? 'PRACTICE SNAP' : `SNAP ${idx + 1}/${total}`} · ${ORD[p.down]} & ${p.dist} · ${spotText(p.yl)}</span><span>Q4 ${p.clock}</span></div>
      <div class="p" style="margin:4px 0 6px;font-size:12.5px">${esc(shortDesc(p.desc))}</div>
      <div style="display:flex;gap:4px;flex-wrap:nowrap;align-items:flex-end">${thumbs}</div>
      <div style="display:flex;gap:10px;margin-top:8px;align-items:center">
        <div class="thumb" style="width:96px;flex:none;background:var(--red)"><img src="${res.rival.img}" data-save="Sideline Snap - Rival - Snap ${p.id} - ${res.rival.g.score}.jpg" data-cap="RIVAL · SNAP ${p.id} · ${res.rival.g.score} PTS"><div class="who">RIVAL</div><div class="g" style="font-size:12px">${res.rival.g.score}</div></div>
        <div style="flex:1">
          <div class="k" style="font-size:15px;color:${winner ? 'var(--turf2)' : 'var(--red)'}">${best ? (winner ? 'YOU BEAT HER: ' : 'SHE WINS: ') + best.g.score + ' – ' + res.rival.g.score : 'SHE WINS THIS ONE'}</div>
        </div>
      </div>
    </div>
    <div class="col">
      <div class="scroll" style="flex:1">${notes.map((n) => `<div class="note ${n.v > 0 ? 'good' : 'bad'}">${esc(n.s)}</div>`).join('')}
      ${opts.tutorial ? `<div class="p" style="font-size:12px;margin-top:6px;padding:6px 8px;background:var(--gold);border:2.5px solid var(--ink)"><b>That’s the loop.</b> Every frame gets a 0–100 grade and a note on why. The red one is your rival’s shot of the same play. After 12 snaps you file your best three.</div>` : ''}
      </div>
      ${speedRow(opts.speed)}
      ${btn('nextBtn', opts.tutorial ? 'START THE REAL DRIVE ▶' : idx + 1 < total ? 'NEXT SNAP ▶' : 'FILE YOUR SHOTS ▶')}
    </div></div>`, '', 'max-height:100%;min-height:0'), 'dim', 'flex-end');
  $('nextBtn').style.width = '100%';
  bindSpeed(opts.onSpeed || (() => {}));
  on('nextBtn', () => { lastSheet = null; onNext(); });
}
export function showSheetAgain() { if (lastSheet) showSheet(...lastSheet); }

// ---------- file 3 ----------
export function showFile(results, cb) {
  const list = results.map((r, i) => ({ r, i })).filter((o) => o.r && o.r.best);
  const need = Math.min(3, list.length);
  const sel = new Set(list.slice().sort((a, b) => b.r.best.g.score - a.r.best.g.score).slice(0, 0).map((o) => o.i));
  const draw = () => {
    screen(`
      <div class="row" style="margin-bottom:8px"><div style="flex:1;min-width:0"><div class="title" style="font-size:28px;margin:10px 0 22px">FILE 3 SHOTS</div>
        <div class="sub ol" style="font-size:13px">YOUR BEST FRAME FROM EACH SNAP · ${sel.size}/${need} PICKED</div></div>
        ${btn('fileBtn', sel.size === need ? 'SEND TO THE EDITOR ▶' : `PICK ${need - sel.size} MORE`, sel.size === need ? '' : 'alt')}</div>
      <div class="grid6 grow scroll" style="align-content:start">${list.map(({ r, i }) => `<div class="thumb ${sel.has(i) ? 'sel' : ''}" data-i="${i}"><img src="${r.best.img}"><div class="who">SNAP ${i + 1}</div>${r.best.g.rares && r.best.g.rares.length ? `<div class="rr">${RARE_LABELS[r.best.g.rares[0]]}</div>` : ''}<div class="g">${r.best.g.score}</div></div>`).join('') || '<div class="p ol">No frames this drive. Replay and shoot.</div>'}</div>
`, 'dim');
    $('fileBtn').style.width = '260px';
    document.querySelectorAll('#screen .thumb').forEach((el) => el.addEventListener('click', () => {
      const i = +el.dataset.i; if (sel.has(i)) sel.delete(i); else if (sel.size < need) sel.add(i); draw();
    }));
    on('fileBtn', () => { if (sel.size === need) cb([...sel].sort((a, b) => a - b).map((i) => results[i])); });
  };
  if (!list.length) { screen(`<div class="title" style="font-size:32px">NO SHOTS</div><div class="p ol" style="font-size:16px">You didn’t shoot this drive. Tap the scene to fire.</div><div class="grow"></div>${btn('fileBtn', 'REPLAY THE DRIVE')}`, 'dim'); on('fileBtn', () => location.reload()); return; }
  draw();
}

// ---------- editor review: yours vs hers ----------
export function showReview(pairs, done) {
  let k = 0;
  const draw = () => {
    const { mine, rival, play } = pairs[k];
    const win = mine.g.score >= rival.g.score;
    const why = compareNotes(mine.g, rival.g);
    const tips = mine.g.notes.slice(0, 2);
    screen(`
      <div class="sub ol" style="font-size:14px;margin-bottom:8px">EDITOR’S DESK · SHOT ${k + 1} OF ${pairs.length} · SNAP ${play.id}</div>
      <div class="cols"><div class="col" style="flex:1.2;gap:8px">
      <div style="display:flex;gap:8px">
        <div style="flex:1"><div class="thumb ${win ? 'sel' : ''}"><img src="${mine.img}" data-save="Sideline Snap - Snap ${play.id} - ${mine.g.score}.jpg" data-cap="YOURS · SNAP ${play.id} · ${mine.g.score} PTS"><div class="who">YOURS</div><div class="g">${mine.g.score}</div></div></div>
        <div style="flex:1"><div class="thumb" style="background:var(--red)"><img src="${rival.img}" data-save="Sideline Snap - Rival - Snap ${play.id} - ${rival.g.score}.jpg" data-cap="RIVAL · SNAP ${play.id} · ${rival.g.score} PTS"><div class="who">RIVAL</div><div class="g">${rival.g.score}</div></div></div>
      </div></div>
      <div class="col">
      ${cut(`<div class="scroll" style="padding:10px 12px;height:100%">
        <div class="k" style="font-size:17px;color:${win ? 'var(--turf2)' : 'var(--red)'}">${win ? 'YOURS RUNS.' : 'HERS RUNS.'}</div>
        ${why.map((o) => `<div class="note ${o.good ? 'good' : 'bad'}">${esc(o.s)}</div>`).join('')}
        <div class="k" style="font-size:11px;margin-top:8px;opacity:.7">ON YOUR FRAME</div>
        ${tips.map((n) => `<div class="note ${n.v > 0 ? 'good' : 'bad'}">${esc(n.s)}</div>`).join('')}
      </div>`, '', 'flex:1;min-height:0')}
      <div style="height:8px"></div>
      ${btn('revBtn', k + 1 < pairs.length ? 'NEXT SHOT ▶' : 'SEE THE ISSUE ▶')}
      </div></div>`, 'dim');
    $('revBtn').style.width = '100%';
    on('revBtn', () => { k++; if (k < pairs.length) draw(); else done(); });
  };
  draw();
}

// ---------- the payoff: a fictional magazine ----------
const HEAD = { helmet: 'THE CATCH', td: 'PLAX IN THE CORNER', drop: 'THROUGH HIS HANDS', pile: 'FOURTH AND ONE', sack: 'THOMAS GETS HOME', runover: 'INTO THE LENS' };
const PLAYHEAD = { 1: 'THE DRIVE BEGINS', 2: 'NO HUDDLE', 3: 'BURRESS BLANKETED', 4: 'TOOMER MOVES THE CHAINS', 5: 'FOURTH AND ONE', 6: 'ELI ON THE RUN', 7: 'THROUGH HIS HANDS', 8: 'THE CATCH', 9: 'THOMAS GETS HOME', 10: 'BROKEN UP', 11: 'OUT OF BOUNDS', 12: 'PLAX IN THE CORNER' };
export function showMag(data, onReplay, onBinder) {
  lastMag = [data, onReplay, onBinder];
  const { picked, total, rivalTotal, prevBest, store } = data;
  const sorted = picked.slice().sort((a, b) => b.best.g.score - a.best.g.score);
  const cover = sorted[0], rest = sorted.slice(1);
  const head = (r) => (r.best.g.rares && r.best.g.rares.length ? HEAD[r.best.g.rares[0]] : PLAYHEAD[r.play.id]);
  const tier = tierFor(store.best || 0), nx = nextTier(store.best || 0);
  screen(`
    <div class="cols">
      <div id="magCover" class="mag" style="position:relative;height:100%;aspect-ratio:4/5;flex:none;max-width:52%;background:var(--ink)">
        <img src="${cover.best.img}" data-save="Sideline Snap - Snap ${cover.play.id} - ${cover.best.g.score}.jpg" data-cap="SNAP ${cover.play.id} · ${cover.best.g.score} PTS" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${coverPos(cover.best.g.cx)}% 50%">
        <div style="position:absolute;left:10px;top:6px;right:10px;display:flex;justify-content:space-between;align-items:flex-start">
          <div class="mast">THE<br>SPIRAL</div><div class="k" style="font-size:10px;background:var(--paper);border:2px solid var(--ink);padding:3px 5px;margin-top:6px">FEB 4, 2008<br>SUPER BOWL EXTRA</div>
        </div>
        <div style="position:absolute;left:10px;right:10px;bottom:10px"><div class="hl">${esc(head(cover))}</div>
          <div class="k" style="font-size:10px;color:var(--paper);margin-top:4px;-webkit-text-stroke:3px var(--ink);paint-order:stroke fill">PHOTOGRAPH BY YOU · SNAP ${cover.play.id}</div></div>
      </div>
      <div class="col" style="gap:8px">
      <div style="display:flex;flex-direction:column;gap:6px;padding:6px;border:3px solid var(--ink);background:var(--paper)">
        ${rest.map((r) => `<div style="flex:1;display:flex;gap:6px;align-items:center"><div class="thumb" style="width:52px;flex:none"><img src="${r.best.img}" data-save="Sideline Snap - Snap ${r.play.id} - ${r.best.g.score}.jpg" data-cap="SNAP ${r.play.id} · ${r.best.g.score} PTS"></div><div class="k" style="font-size:10.5px;line-height:1.15">${esc(head(r))}<br><span style="opacity:.6">${r.best.g.score} PTS</span></div></div>`).join('')}
      </div>
    <div id="magScore">${cut(`<div style="padding:9px 12px">
      <div class="k" style="display:flex;justify-content:space-between;font-size:15px"><span>YOU ${total}</span><span style="color:var(--red)">RIVAL ${rivalTotal}</span></div>
      <div class="k" style="font-size:11px;margin-top:4px">CREDENTIAL: ${tier[0]}${nx ? ` · ${nx[0]} AT ${nx[1]}` : ' · TOP TIER'}${total > prevBest && prevBest ? ' · NEW BEST' : ''}</div>
    </div>`)}</div>
    <div class="grow"></div>
    <div style="display:flex;gap:8px">${btn('binBtn', 'BINDER', 'alt')}${saver ? btn('coverBtn', 'SAVE COVER', 'alt') : ''}${btn('againBtn', saver ? 'REPLAY' : 'REPLAY THE DRIVE')}</div>
    </div></div>`, 'dim');
  on('coverBtn', async () => { const url = await coverImage(cover.best.img, head(cover), cover.play.id, cover.best.g.cx); report(await saver(url, `Sideline Snap - The Spiral cover - Snap ${cover.play.id}.jpg`)); });
  $('againBtn').style.flex = '1';
  on('againBtn', () => { hideScreen(); onReplay(); });
  on('binBtn', onBinder);
}
export function showMagAgain() { if (lastMag) showMag(...lastMag); }

// ---------- binder ----------
export function showBinder(store, onClose) {
  const rows = Object.entries(BINDER).map(([n, b]) => {
    const got = store.binder[n];
    return `<div class="binder-row"><div class="num ${got ? '' : 'lock'}">${n}</div><div style="flex:1"><div class="k" style="font-size:13px">${b.name} <span style="opacity:.5">${b.team}</span></div>
      <div class="p" style="font-size:12.5px">${got ? esc(b.tell) : `Shoot #${n} well (60+) to learn his tell.`}</div></div></div>`;
  }).join('');
  const rares = RARES.map((r) => `<span class="rare ${store.rares[r] ? 'got' : 'no'}">${store.rares[r] ? RARE_LABELS[r] : '???'}</span>`).join('');
  screen(`<div class="cols">${cut(`<div style="padding:10px 12px;display:flex;flex-direction:column;height:100%">
    <div class="k" style="font-size:20px">SCOUTING BINDER</div>
    <div class="p" style="font-size:12.5px;margin-bottom:4px">Tells you’ve earned show up before the snap without zooming.</div>
    <div class="scroll" style="flex:1">${rows}</div>
  </div>`, '', 'flex:1.6;min-height:0;min-width:0')}
  <div class="col">${cut(`<div style="padding:10px 12px"><div class="k" style="font-size:12px;margin-bottom:2px">RARE MOMENTS ${RARES.filter((r) => store.rares[r]).length}/6</div><div>${rares}</div></div>`, '', 'max-height:100%;min-height:0;overflow:auto')}
  <div class="grow"></div>${btn('closeBin', 'CLOSE')}</div></div>`, 'dim');
  $('closeBin').style.width = '100%';
  on('closeBin', onClose);
}

// ---------- the scouting step: a clipboard over the frozen field ----------
export function showScout(o, onToggle, onReady, onBinder) {
  const { play: p, idx, total, loadout: L, tip, tendency, booth, free, pending } = o;
  const pool = free ? ENERGY_POOL : ENERGY_POOL;
  const used = free ? 0 : ENERGY_POOL - L.left;
  const bars = Array.from({ length: pool }, (_, i) => `<i class="${i < pool - used ? 'on' : ''}"></i>`).join('');
  const card = (c) => {
    const owned = L.owned.has(c.id), dis = !owned && !canAfford(L, c.id);
    const pips = '<b class="pip"></b>'.repeat(c.cost);
    const reveal = owned && c.id === 'tendency' ? tendency.label : owned && c.id === 'booth' ? booth : c.blurb;
    return `<button class="scard ${owned ? 'own' : ''}" data-id="${c.id}" ${dis ? 'disabled' : ''} aria-pressed="${owned}">
      <span class="sh"><span class="k">${c.name}</span><span class="pips">${pips}</span></span><span class="sb">${esc(reveal)}</span></button>`;
  };
  screen(`<div id="scout" class="cut" style="--c:14px;max-height:100%;min-height:0"><div class="fill" style="padding:9px 11px 10px">
      <div id="scoutHead" class="k" style="font-size:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px">
        <span>SCOUTING · ${free ? 'PRACTICE' : `SNAP ${idx + 1}/${total}`} · ${['', '1ST', '2ND', '3RD', '4TH'][p.down]} & ${p.dist}</span>
        <span class="batt" aria-label="Energy ${free ? 'free' : L.left + ' of ' + pool}">${bars}${free ? '<em>FREE</em>' : ''}</span></div>
      ${tip ? `<div class="p" style="font-size:12px;margin:6px 0 0;padding:4px 8px;background:var(--gold);border:2.5px solid var(--ink)"><b class="k">EDITOR</b> ${esc(tip)}</div>` : ''}
      <div class="smid scroll">
      <div class="k" style="font-size:10.5px;margin:6px 0 4px;opacity:.65">INTEL</div>
      <div class="sgrid">${CARDS.filter((c) => c.kind === 'intel').map(card).join('')}</div>
      <div class="k" style="font-size:10.5px;margin:6px 0 4px;opacity:.65">HELP DURING THE PLAY</div>
      <div class="sgrid">${CARDS.filter((c) => c.kind === 'help').map(card).join('')}</div>
      </div>
      <div style="display:flex;gap:8px;margin-top:8px;flex:none">${btn('scoutBinder', 'BINDER', 'alt')}${btn('readyBtn', 'READY ▶')}</div>
    </div></div>`, 'dim', 'flex-end');
  { // the card starts where the viewfinder does, so the editor's left column (reads, tip, practice coach) stays clear
    const sc = $('scout'), vl = $('vf').getBoundingClientRect().left, from = sc.getBoundingClientRect().left;
    if (vl > from) sc.style.marginLeft = Math.round((vl - from) / K) + 'px';
  }
  $('readyBtn').style.flex = '1';
  if (pending) { $('readyBtn').textContent = '…'; $('readyBtn').style.opacity = '.55'; } // the contact bake is still running
  document.querySelectorAll('#scout .scard').forEach((b) => b.addEventListener('click', () => onToggle(b.dataset.id)));
  on('readyBtn', onReady);
  on('scoutBinder', onBinder);
}
// help you bought, shown above the film strip during the play
const ICON = { spot: 'SPOT', bullet: 'BULLET', zoom: 'ZOOM', now: 'NOW' };
export function loadoutIcons(ids) {
  const el = $('loadout'); el.innerHTML = ids.map((id) => `<span>${ICON[id]}</span>`).join('');
}

// the coach and tip panels sit just under the reads row, so they never hide a chip
// Diagnostic under HOW IT WORKS: the screen size, and how much this device draws text bigger than asked
// (a 10px span measured against the same text measured on a canvas, which nothing enlarges).
function textFactor() {
  const t = 'SIDELINE SNAP 0123456789', sp = document.createElement('span');
  sp.textContent = t; sp.style.cssText = 'position:absolute;left:-9999px;top:0;font:600 10px Rubik,sans-serif;white-space:nowrap';
  document.body.appendChild(sp); const w = sp.getBoundingClientRect().width, fs = getComputedStyle(sp).fontSize; sp.remove();
  const c = document.createElement('canvas').getContext('2d'); c.font = '600 10px Rubik, sans-serif';
  return { f: w / c.measureText(t).width, fs };
}
export function updateDiag() {
  const d = $('diag'); if (!d) return;
  const { f, fs } = textFactor(), vv = window.visualViewport;
  d.textContent = `SCREEN ${innerWidth}×${innerHeight} · TEXT ×${f.toFixed(2)} · 10PX→${fs} · DPR ${window.devicePixelRatio} · VV ${vv ? vv.scale.toFixed(2) : '-'} · K ${K}`;
}
addEventListener('resize', () => updateDiag());
let K = 1; // the HUD and screen scale (CSS --k): elements inside take positions in their own, scaled px
export const scale = () => K;
export function setScale(k) { K = k; document.documentElement.style.setProperty('--k', String(k)); }
export function placeBelowReads() {
  // under the read chips, but never past the bottom row's baseline: with many chips the panel overlaps the lowest ones
  const b = $('reads').getBoundingClientRect().bottom, floor = $('bottom').getBoundingClientRect().bottom;
  for (const id of ['coach', 'tip']) { const el = $(id); el.style.top = Math.round(Math.max(0, Math.min(b + 6, floor - el.offsetHeight * K)) / K) + 'px'; }
}

// ---------- saving photos (the artifact's downloads capability; hidden where it isn't available) ----------
let saver = null;
export function setSaver(fn) { saver = fn; }
function report(status) {
  const msg = { saved: 'SAVED', declined: '', rate_limited: 'ONE MOMENT, TRY AGAIN', host_unavailable: 'OPEN IN A BROWSER TO SAVE PHOTOS' }[status];
  if (msg === undefined) { banner('CAN’T SAVE HERE'); saver = null; return; }
  if (msg) banner(msg);
}
// tap a photo to see it big, with a save button
export function viewPhoto(img, caption, filename) {
  let v = $('viewer');
  if (!v) { v = document.createElement('div'); v.id = 'viewer'; $('app').appendChild(v); }
  v.innerHTML = `<div class="vin"><div class="thumb" style="aspect-ratio:3/2;width:min(100%, calc((100vh - 130px) * 1.5));margin:0 auto"><img alt=""></div>
    <div class="k" style="color:var(--paper);text-align:center;margin:10px 0;font-size:14px"></div>
    <div style="display:flex;gap:8px">${btn('vClose', 'CLOSE', 'alt')}${saver ? btn('vSave', 'SAVE PHOTO') : ''}</div></div>`;
  v.querySelector('img').src = img; v.querySelector('.k').textContent = caption || '';
  v.classList.remove('hidden');
  on('vClose', () => v.classList.add('hidden'));
  on('vSave', async () => report(await saver(img, filename)));
  ['vClose', 'vSave'].forEach((id) => { const b = $(id); if (b) b.style.flex = '1'; });
}
document.addEventListener('click', (e) => {
  const img = e.target.closest && e.target.closest('#screen img[data-save]');
  if (img) viewPhoto(img.src, img.dataset.cap, img.dataset.save);
});
// the magazine cover as one image: photo, masthead, headline, credit
export async function coverImage(img, headline, snap, cx = 0) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 800;
  const x = c.getContext('2d');
  const im = new Image(); im.src = img; await im.decode();
  const cr = coverCrop(cx, im.naturalWidth, im.naturalHeight);
  x.drawImage(im, cr.sx, cr.sy, cr.sw, cr.sh, 0, 0, 640, 800);
  const ink = '#1b1a2e', stroke = (t, px, py, fill, size, lw) => { x.font = `800 ${size}px Rubik`; x.lineJoin = 'round'; x.lineWidth = lw; x.strokeStyle = ink; x.strokeText(t, px, py); x.fillStyle = fill; x.fillText(t, px, py); };
  x.textBaseline = 'top';
  stroke('THE', 22, 18, '#e8453c', 96, 16); stroke('SPIRAL', 22, 104, '#e8453c', 96, 16);
  x.font = '800 17px Rubik';
  const tw = Math.max(x.measureText('FEB 4, 2008').width, x.measureText('SUPER BOWL EXTRA').width) + 24, tx = 618 - tw;
  x.fillStyle = '#fbf3e2'; x.fillRect(tx, 30, tw, 54); x.lineWidth = 4; x.strokeStyle = ink; x.strokeRect(tx, 30, tw, 54);
  x.fillStyle = ink; x.fillText('FEB 4, 2008', tx + 12, 38); x.fillText('SUPER BOWL EXTRA', tx + 12, 60);
  x.textBaseline = 'alphabetic';
  const words = headline.split(' '), lines = []; let line = '';
  x.font = '800 54px Rubik';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 590 && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line);
  lines.forEach((l, i) => stroke(l, 24, 800 - 64 - (lines.length - 1 - i) * 58, '#fbf3e2', 54, 14));
  stroke(`PHOTOGRAPH BY YOU · SNAP ${snap}`, 26, 778, '#fbf3e2', 18, 6);
  return c.toDataURL('image/jpeg', 0.9);
}
