// Admin-only "Listen" player, docked at the bottom and kept across pages.
// Church audio from the private wh-audio storage: Piano (Trinity Hymnal MIDI accompaniment rendered
// to MP3) and Sung (the church's sung recordings), which keep playing on a locked phone. Kaleb piano is
// Kaleb Brasee's YouTube video, shown as a visible 200x200 player (YouTube's minimum size), driven by
// our own seek bar; it stops when the phone locks. Every open starts muted at volume 0.
// The presenter screen also opens it (for admins and presenters), so the laptop driving the projector
// can play the hymn through its own speakers. It never plays on the projector screen itself.
import { sb, $, esc, prefs, hasRole, hymnTitle } from './core.js?v=23d';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
let el = null, audio = null, yt = null, ytTimer = null;
const st = { team: false, hymn: null, src: null, vol: 0, muted: true, playing: false, min: false, tuck: null, resume: false };
let seeking = false;
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const isYT = () => st.src === 'kaleb';
function curTime() { if (isYT()) return (yt && yt.getCurrentTime) ? yt.getCurrentTime() || 0 : 0; return audio ? audio.currentTime || 0 : 0; }
function durTime() {
  if (isYT()) return (yt && yt.getDuration) ? yt.getDuration() || 0 : 0;
  return audio && isFinite(audio.duration) ? audio.duration : 0;
}
function showTime() {
  if (!el || el.hidden) return;
  const pos = $('#plPos', el); if (!pos) return;
  const d = durTime();
  pos.max = Math.floor(d); pos.disabled = !d;
  if (!seeking) { pos.value = Math.floor(curTime()); $('#plCur', el).textContent = fmt(curTime()); }
  $('#plDur', el).textContent = fmt(d);
}
function seekTo(t) {
  const d = durTime(); if (!d) return;
  t = Math.min(Math.max(0, t), d);
  if (isYT()) { if (yt && yt.seekTo) yt.seekTo(t, true); }
  else if (audio) audio.currentTime = t;
  showTime();
}
function skip(n) { seekTo(curTime() + n); }
const KEY = { piano: 'midi_audio', sung: 'sung_audio', kaleb: 'piano' };
const LABEL = { piano: 'Piano', sung: () => T('Sung', 'Awit'), kaleb: 'Kaleb' };
const label = (s) => (typeof LABEL[s] === 'function' ? LABEL[s]() : LABEL[s]);

// iPhone/iPad ignore audio.volume, so the slider is hidden there and only the mute button works.
const canSetVolume = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch { return false; } })();

export function sourcesOf(h) {
  const m = (h && h.media) || {};
  return Object.keys(KEY).filter((s) => m[KEY[s]] && (s === 'kaleb' ? /^[\w-]{11}$/.test(m[KEY[s]].video_id || '') : m[KEY[s]].src));
}
// Viewer pages: admins only. Presenter screen (team = true): presenters too.
const mayListen = (team) => hasRole('admin') || (!!team && hasRole('presenter'));
export function canListen(h, team = false) { return mayListen(team) && sourcesOf(h).length > 0; }
export function playingId() { return st.hymn && st.hymn.id; }

/** Button for the hymn page; empty for everyone but admins. */
export function listenButton(h) {
  if (!canListen(h)) return '';
  const on = playingId() === h.id;
  return `<button class="btn sm" id="listenBtn" aria-pressed="${on}">🎹 ${on ? T('Listening', 'Pinakikinggan') : T('Listen', 'Pakinggan')}</button>`;
}

export function openPlayer(h, prefer, opts = {}) {
  if (!canListen(h, opts.team)) return;
  st.team = !!opts.team;
  const srcs = sourcesOf(h);
  build();
  stopAll();
  st.hymn = h; st.vol = 0; st.muted = true; st.min = false; st.tuck = null; // always start silent and open
  st.src = srcs.includes(prefer) ? prefer : srcs[0];
  el.hidden = false; document.body.classList.add('has-player');
  draw(); start();
}

export function closePlayer() {
  if (!el) return;
  stopAll();
  st.hymn = null; st.src = null; st.playing = false; st.team = false;
  el.hidden = true; el.innerHTML = ''; el.classList.remove('with-video', 'min', 'tucked', 'tuck-left', 'tuck-right'); st.min = false; st.tuck = null;
  document.body.classList.remove('has-player'); document.body.style.removeProperty('--ph');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  document.dispatchEvent(new CustomEvent('player'));
}

function build() {
  if (el) return;
  el = document.createElement('section');
  el.className = 'player'; el.id = 'player'; el.hidden = true;
  el.setAttribute('aria-label', T('Hymn player', 'Player ng himno'));
  document.body.appendChild(el);
  new ResizeObserver(() => document.body.style.setProperty('--ph', el.hidden || st.tuck ? '0px' : el.offsetHeight + 'px')).observe(el);
  const lb = $('#livebar');
  if (lb) {
    const sync = () => document.body.style.setProperty('--lbh', lb.hidden ? '0px' : lb.offsetHeight + 'px');
    new ResizeObserver(sync).observe(lb);
    new MutationObserver(sync).observe(lb, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
  // Never play on the projector screen or for someone who is no longer on the team.
  window.addEventListener('hashchange', () => { if (/^#\/screen\//.test(location.hash)) closePlayer(); });
  document.addEventListener('auth', () => { if (st.hymn && !mayListen(st.team)) closePlayer(); });
}

function credit() {
  const m = st.hymn.media[KEY[st.src]];
  if (st.src === 'kaleb') return `<a href="https://www.youtube.com/@kbrasee" target="_blank" rel="noopener">${T('Piano by Kaleb', 'Piano ni Kaleb')}</a>`;
  if (m.credit) return esc(m.credit);
  return st.src === 'piano' ? `${T('Trinity Hymnal piano', 'Piano ng Trinity Hymnal')} ${esc(m.number)}` : T('Sung recording', 'Inawit na recording');
}
function draw() {
  const h = st.hymn, srcs = sourcesOf(h);
  el.classList.toggle('with-video', isYT());
  el.classList.toggle('min', st.min);
  el.innerHTML = `
    ${isYT() ? `<div class="pl-video" id="plVid"><div class="pl-frame"><div id="plYT"></div></div></div>` : ''}
    <button class="pl-tab" id="plTab" aria-label="${T('Show the player', 'Ipakita ang player')}">🎹</button>
    <div class="pl-body">
    <div class="pl-row">
      <button class="icon-btn pl-play" id="plPlay" aria-label="${st.playing ? T('Pause', 'Ihinto') : T('Play', 'I-play')}">${st.playing ? '❚❚' : '▶'}</button>
      <div class="pl-info grow"><b>${esc(hymnTitle(h, 'en'))}</b><span>${credit()}</span></div>
      <button class="icon-btn pl-min" id="plMin" aria-pressed="${st.min}" aria-label="${st.min ? T('Show player controls', 'Ipakita ang controls') : T('Minimize player', 'Paliitin ang player')}">${st.min ? '⌃' : '⌄'}</button>
      <button class="icon-btn" id="plClose" aria-label="${T('Close player', 'Isara ang player')}">✕</button>
    </div>
    <div class="pl-row pl-seek">
      <button class="icon-btn pl-skip" id="plBack" aria-label="${T('Back 10 seconds', 'Atras 10 segundo')}">↺10</button>
      <span class="pl-time" id="plCur">0:00</span>
      <input type="range" id="plPos" min="0" max="0" step="1" value="0" class="grow" aria-label="${T('Position in the hymn', 'Posisyon sa himno')}">
      <span class="pl-time" id="plDur">0:00</span>
      <button class="icon-btn pl-skip" id="plFwd" aria-label="${T('Forward 10 seconds', 'Abante 10 segundo')}">10↻</button>
    </div>
    <div class="pl-row">
      ${srcs.length > 1 ? `<div class="seg" role="group" aria-label="${T('Sound', 'Tunog')}">${srcs.map((s) =>
        `<button data-src="${s}" aria-pressed="${s === st.src}">${label(s)}</button>`).join('')}</div>` : `<span class="small muted">${label(st.src)}</span>`}
      <button class="icon-btn pl-mute${st.muted ? ' on' : ''}" id="plMute" aria-pressed="${st.muted}" aria-label="${st.muted ? T('Sound is off. Turn on', 'Walang tunog. Buksan') : T('Mute', 'I-mute')}">${st.muted ? '🔇' : '🔊'}</button>
      ${(canSetVolume || isYT()) ? `<input type="range" id="plVol" min="0" max="100" step="5" value="${st.muted ? 0 : st.vol}" aria-label="${T('Volume', 'Lakas')}" class="grow">` : '<span class="grow"></span>'}
    </div>
    ${st.muted ? `<p class="pl-hint">${T('Starts with no sound. Turn it up when you are ready.', 'Walang tunog sa simula. Lakasan kapag handa na.')}</p>` : ''}
    </div>`;
  $('#plPlay', el).onclick = () => (st.playing ? pause() : play());
  $('#plClose', el).onclick = closePlayer;
  $('#plMin', el).onclick = () => setMin(!st.min);
  $('#plTab', el).onclick = () => untuck();
  wireSwipe();
  applyTuck();
  $('#plMute', el).onclick = () => setMuted(!st.muted);
  const vol = $('#plVol', el);
  if (vol) vol.oninput = () => setVolume(+vol.value);
  const pos = $('#plPos', el);
  pos.oninput = () => { seeking = true; $('#plCur', el).textContent = fmt(+pos.value); };
  pos.onchange = () => { seekTo(+pos.value); seeking = false; };
  $('#plBack', el).onclick = () => skip(-10);
  $('#plFwd', el).onclick = () => skip(10);
  showTime();
  el.querySelectorAll('[data-src]').forEach((b) => b.onclick = () => {
    if (b.dataset.src === st.src) return;
    stopAll(); st.src = b.dataset.src; st.vol = 0; st.muted = true; draw(); start();
  });
}

/* ---------- minimize ---------- */
// Minimized: a one-line bar so the words stay readable. Kaleb's YouTube video must stay visible,
// so it floats as a 200x200 square in a corner that can be dragged out of the way. Only classes
// and positions change here: the YouTube player is never rebuilt, so it keeps playing.
const TUCK_KEY = 'mgbc.plTuckSide';
function setMin(v) {
  st.min = v;
  el.classList.toggle('min', v);
  const b = $('#plMin', el);
  if (b) { b.textContent = v ? '⌃' : '⌄'; b.setAttribute('aria-pressed', v); b.setAttribute('aria-label', v ? T('Show player controls', 'Ipakita ang controls') : T('Minimize player', 'Paliitin ang player')); }
}
/* Swipe the minimized bar to the left or right edge to tuck it into a small side tab.
   Piano and Sung keep playing. Kaleb's YouTube video is paused while tucked (YouTube does not
   allow a hidden video to play) and picks up again when the tab is tapped. */
function tuck(side) {
  st.tuck = side;
  try { localStorage.setItem(TUCK_KEY, side); } catch {}
  if (isYT()) { st.resume = st.playing; pause(); }
  applyTuck();
}
function untuck() {
  st.tuck = null; applyTuck();
  if (isYT() && st.resume) play();
  st.resume = false;
}
function applyTuck() {
  if (!el) return;
  el.classList.toggle('tucked', !!st.tuck);
  el.classList.toggle('tuck-left', st.tuck === 'left');
  el.classList.toggle('tuck-right', st.tuck === 'right');
  el.style.transform = '';
  document.body.style.setProperty('--ph', el.hidden || st.tuck ? '0px' : el.offsetHeight + 'px');
}
function wireSwipe() {
  const body = $('.pl-body', el); if (!body) return;
  let sx = 0, sy = 0, dx = 0, on = false, id = null;
  body.addEventListener('pointerdown', (e) => {
    if (!st.min || st.tuck || e.target.closest('button, input, a')) return;
    on = true; id = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0;
  });
  body.addEventListener('pointermove', (e) => {
    if (!on || e.pointerId !== id) return;
    dx = e.clientX - sx;
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - sy)) {
      if (!body.hasPointerCapture(id)) body.setPointerCapture(id);
      el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 260));
    }
  });
  const end = () => {
    if (!on) return; on = false;
    el.style.opacity = '';
    if (Math.abs(dx) > 70) tuck(dx < 0 ? 'left' : 'right'); else el.style.transform = '';
  };
  body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  body.style.touchAction = 'pan-y';
}

function refreshControls() {
  if (!el || el.hidden) return;
  const p = $('#plPlay', el); if (p) { p.textContent = st.playing ? '❚❚' : '▶'; p.setAttribute('aria-label', st.playing ? T('Pause', 'Ihinto') : T('Play', 'I-play')); }
  const mu = $('#plMute', el);
  if (mu) { mu.textContent = st.muted ? '🔇' : '🔊'; mu.classList.toggle('on', st.muted); mu.setAttribute('aria-pressed', st.muted); mu.setAttribute('aria-label', st.muted ? T('Sound is off. Turn on', 'Walang tunog. Buksan') : T('Mute', 'I-mute')); }
  const v = $('#plVol', el); if (v && document.activeElement !== v) v.value = st.muted ? 0 : st.vol;
  const hint = $('.pl-hint', el); if (hint && !st.muted) hint.remove();
  document.dispatchEvent(new CustomEvent('player'));
}

function showError() {
  const i = el && $('.pl-info span', el); if (!i) return;
  i.textContent = isYT() ? T('This video won’t play here. Try Piano or Sung.', 'Hindi mapatugtog ang video dito. Subukan ang Piano o Sung.') : T('This audio could not be loaded.', 'Hindi ma-load ang audio.');
}

/* ---------- audio ---------- */
function stopAll() {
  if (audio) { try { audio.pause(); } catch {} audio.removeAttribute('src'); audio.load(); }
  if (yt) { try { yt.stopVideo(); yt.destroy(); } catch {} yt = null; }
  if (ytTimer) { clearInterval(ytTimer); ytTimer = null; }
  st.playing = false;
}
function loadYTApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  return new Promise((res) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
    if (!document.getElementById('ytapi')) {
      const sc = document.createElement('script'); sc.id = 'ytapi'; sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    }
  });
}
async function startYT() {
  const id = st.hymn.media.piano.video_id, forId = st.hymn.id;
  await loadYTApi();
  if (st.hymn?.id !== forId || !isYT() || !$('#plYT', el)) return;
  yt = new window.YT.Player('plYT', {
    host: 'https://www.youtube.com', videoId: id, width: 200, height: 200,
    playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: (e) => { e.target.mute(); e.target.setVolume(0); e.target.playVideo(); showTime(); },
      onStateChange: (e) => { st.playing = e.data === 1 || e.data === 3; refreshControls(); showTime(); },
      onError: () => showError(),
    },
  });
  ytTimer = setInterval(showTime, 500);
}
async function start() {
  if (isYT()) return startYT();
  if (!audio) {
    audio = document.createElement('audio');
    audio.preload = 'auto'; audio.setAttribute('playsinline', '');
    audio.addEventListener('play', () => { st.playing = true; refreshControls(); });
    audio.addEventListener('pause', () => { st.playing = false; refreshControls(); });
    audio.addEventListener('ended', () => { st.playing = false; refreshControls(); });
    ['timeupdate', 'loadedmetadata', 'durationchange', 'emptied'].forEach((ev) => audio.addEventListener(ev, showTime));
    document.body.appendChild(audio);
  }
  audio.muted = true; audio.volume = 0;
  const src = st.src, m = st.hymn.media[KEY[src]], forId = st.hymn.id;
  if (m.storage) {
    const { data: d, error } = await sb.storage.from(m.storage).createSignedUrl(m.src, 6 * 3600);
    if (st.hymn?.id !== forId || st.src !== src) return;
    if (error || !d) { showError(); return; }
    audio.src = d.signedUrl;
  } else audio.src = m.src;
  audio.muted = st.muted; if (canSetVolume) audio.volume = st.muted ? 0 : st.vol / 100;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: hymnTitle(st.hymn, 'en'), artist: credit().replace(/<[^>]*>/g, ''), album: 'MGBC Hymns', artwork: [{ src: 'img/icon-192.png', sizes: '192x192', type: 'image/png' }] });
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', pause);
    try {
      navigator.mediaSession.setActionHandler('seekbackward', (d) => skip(-((d && d.seekOffset) || 10)));
      navigator.mediaSession.setActionHandler('seekforward', (d) => skip((d && d.seekOffset) || 10));
      navigator.mediaSession.setActionHandler('seekto', (d) => d && seekTo(d.seekTime));
    } catch {}
  }
  audio.play().catch(() => { st.playing = false; refreshControls(); });
}

function play() {
  if (isYT()) { if (yt && yt.playVideo) yt.playVideo(); return; }
  if (audio && audio.src) audio.play().catch(() => {});
}
function pause() {
  if (isYT()) { if (yt && yt.pauseVideo) yt.pauseVideo(); return; }
  if (audio) audio.pause();
}
function setMuted(m) {
  st.muted = m;
  if (!m && st.vol === 0) st.vol = 40; // the person asked for sound, so give a moderate level
  apply(); refreshControls();
}
function setVolume(v) {
  st.vol = v; st.muted = v === 0;
  apply(); refreshControls();
}
function apply() {
  if (isYT()) {
    if (!yt || !yt.setVolume) return;
    yt.setVolume(st.muted ? 0 : st.vol);
    if (st.muted) yt.mute(); else yt.unMute();
    return;
  }
  if (!audio) return;
  audio.muted = st.muted;
  if (canSetVolume) audio.volume = st.muted ? 0 : st.vol / 100;
}
