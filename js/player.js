// Admin-only "Listen" player, docked at the bottom and kept across pages.
// Sources per hymn: Piano (Kaleb Brasee's YouTube video, official embed) and MIDI (Trinity Hymnal
// accompaniment rendered to MP3, plays in the background). Every open starts muted at volume 0.
import { sb, $, esc, prefs, hasRole, hymnTitle } from './core.js?v=17h';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
const YT_HOST = 'https://www.youtube.com';
let el = null, yt = null, ytReady = null, audio = null;
const st = { hymn: null, src: null, vol: 0, muted: true, playing: false };

// iPhone/iPad ignore audio.volume, so the slider is hidden there for MIDI and only the mute button works.
const canSetVolume = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch { return false; } })();

export function sourcesOf(h) {
  const m = (h && h.media) || {};
  const out = [];
  if (m.piano && m.piano.video_id) out.push('piano');
  if (m.midi_audio && m.midi_audio.src) out.push('midi');
  return out;
}
export function canListen(h) { return hasRole('admin') && sourcesOf(h).length > 0; }
export function playingId() { return st.hymn && st.hymn.id; }

/** Button for the hymn page; empty for everyone but admins. */
export function listenButton(h) {
  if (!canListen(h)) return '';
  const on = playingId() === h.id;
  return `<button class="btn sm" id="listenBtn" aria-pressed="${on}">🎹 ${on ? T('Listening', 'Pinakikinggan') : T('Listen', 'Pakinggan')}</button>`;
}

export function openPlayer(h, prefer) {
  if (!canListen(h)) return;
  const srcs = sourcesOf(h);
  build();
  stopAll();
  st.hymn = h; st.vol = 0; st.muted = true; // always start silent
  st.src = srcs.includes(prefer) ? prefer : srcs[0];
  el.hidden = false; document.body.classList.add('has-player');
  draw(); start();
}

export function closePlayer() {
  if (!el) return;
  stopAll();
  st.hymn = null; st.src = null; st.playing = false;
  el.hidden = true; el.innerHTML = ''; yt = null; ytReady = null;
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
  new ResizeObserver(() => document.body.style.setProperty('--ph', el.hidden ? '0px' : el.offsetHeight + 'px')).observe(el);
  const lb = $('#livebar');
  if (lb) {
    const sync = () => document.body.style.setProperty('--lbh', lb.hidden ? '0px' : lb.offsetHeight + 'px');
    new ResizeObserver(sync).observe(lb);
    new MutationObserver(sync).observe(lb, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
  // Never play on the projector screen or for someone who is no longer an admin.
  window.addEventListener('hashchange', () => { if (/^#\/screen\//.test(location.hash)) closePlayer(); });
  document.addEventListener('auth', () => { if (st.hymn && !hasRole('admin')) closePlayer(); });
}

function draw() {
  const h = st.hymn, srcs = sourcesOf(h), m = h.media || {};
  const by = (m.piano && m.piano.by) || 'Kaleb Brasee', kaleb = by === 'Kaleb Brasee';
  const credit = st.src === 'piano'
    ? (kaleb ? `<a href="https://www.youtube.com/@kbrasee" target="_blank" rel="noopener">${T('Piano by Kaleb', 'Piano ni Kaleb')}</a>` : esc(T('Piano by ', 'Piano ni ') + by))
    : `${T('Trinity Hymnal piano', 'Piano ng Trinity Hymnal')} ${esc(m.midi_audio.number)}`;
  const showSlider = st.src === 'piano' || canSetVolume;
  el.innerHTML = `
    ${st.src === 'piano' ? '<div class="pl-video"><div id="plYT"></div></div>' : ''}
    <div class="pl-row">
      <button class="icon-btn pl-play" id="plPlay" aria-label="${st.playing ? T('Pause', 'Ihinto') : T('Play', 'I-play')}">${st.playing ? '❚❚' : '▶'}</button>
      <div class="pl-info grow"><b>${esc(hymnTitle(h, 'en'))}</b><span>${credit}</span></div>
      <button class="icon-btn" id="plClose" aria-label="${T('Close player', 'Isara ang player')}">✕</button>
    </div>
    <div class="pl-row">
      ${srcs.length > 1 ? `<div class="seg" role="group" aria-label="${T('Sound', 'Tunog')}">${srcs.map((s) =>
        `<button data-src="${s}" aria-pressed="${s === st.src}">${s === 'piano' ? 'Piano' : 'MIDI'}</button>`).join('')}</div>` : `<span class="small muted">${st.src === 'piano' ? 'Piano' : 'MIDI'}</span>`}
      <button class="icon-btn pl-mute${st.muted ? ' on' : ''}" id="plMute" aria-pressed="${st.muted}" aria-label="${st.muted ? T('Sound is off. Turn on', 'Walang tunog. Buksan') : T('Mute', 'I-mute')}">${st.muted ? '🔇' : '🔊'}</button>
      ${showSlider ? `<input type="range" id="plVol" min="0" max="100" step="5" value="${st.muted ? 0 : st.vol}" aria-label="${T('Volume', 'Lakas')}" class="grow">` : '<span class="grow"></span>'}
    </div>
    ${st.muted ? `<p class="pl-hint">${T('Starts with no sound. Turn it up when you are ready.', 'Walang tunog sa simula. Lakasan kapag handa na.')}</p>` : ''}`;
  $('#plPlay', el).onclick = () => (st.playing ? pause() : play());
  $('#plClose', el).onclick = closePlayer;
  $('#plMute', el).onclick = () => setMuted(!st.muted);
  const vol = $('#plVol', el);
  if (vol) vol.oninput = () => setVolume(+vol.value);
  el.querySelectorAll('[data-src]').forEach((b) => b.onclick = () => {
    if (b.dataset.src === st.src) return;
    stopAll(); st.src = b.dataset.src; st.vol = 0; st.muted = true; draw(); start();
  });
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
  const i = el && $('.pl-info span', el); if (i) i.textContent = T('This audio could not be loaded.', 'Hindi ma-load ang audio.');
}

/* ---------- sources ---------- */
function start() {
  if (st.src === 'piano') startYT(); else startMidi();
}
function stopAll() {
  if (audio) { try { audio.pause(); } catch {} audio.removeAttribute('src'); audio.load(); }
  if (yt) { try { yt.stopVideo(); yt.destroy(); } catch {} yt = null; ytReady = null; }
  st.playing = false;
}

function loadYTApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  return new Promise((res) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
    if (!document.getElementById('ytapi')) {
      const s = document.createElement('script'); s.id = 'ytapi'; s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
    }
  });
}
function startYT() {
  const id = st.hymn.media.piano.video_id;
  ytReady = loadYTApi().then(() => new Promise((res) => {
    if (!$('#plYT', el)) return;
    yt = new window.YT.Player('plYT', {
      host: YT_HOST, videoId: id, width: '100%', height: '100%',
      playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0, origin: location.origin },
      events: {
        onReady: (e) => { e.target.mute(); e.target.setVolume(0); e.target.playVideo(); res(); },
        onStateChange: (e) => { st.playing = e.data === 1 || e.data === 3; refreshControls(); },
      },
    });
  }));
}
async function startMidi() {
  if (!audio) {
    audio = document.createElement('audio');
    audio.preload = 'auto'; audio.setAttribute('playsinline', '');
    audio.addEventListener('play', () => { st.playing = true; refreshControls(); });
    audio.addEventListener('pause', () => { st.playing = false; refreshControls(); });
    audio.addEventListener('ended', () => { st.playing = false; refreshControls(); });
    document.body.appendChild(audio);
  }
  audio.muted = true; audio.volume = 0;
  const m = st.hymn.media.midi_audio, forId = st.hymn.id;
  if (m.storage) {
    const { data: d, error } = await sb.storage.from(m.storage).createSignedUrl(m.src, 6 * 3600);
    if (error || !d || st.hymn?.id !== forId || st.src !== 'midi') { if (error) showError(); return; }
    audio.src = d.signedUrl;
  } else audio.src = m.src;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: hymnTitle(st.hymn, 'en'), artist: 'Trinity Hymnal piano', album: 'MGBC Hymns', artwork: [{ src: 'img/icon-192.png', sizes: '192x192', type: 'image/png' }] });
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', pause);
  }
  audio.play().catch(() => { st.playing = false; refreshControls(); });
}

function play() {
  if (st.src === 'piano') { if (yt && yt.playVideo) yt.playVideo(); }
  else if (audio) audio.play().catch(() => {});
}
function pause() {
  if (st.src === 'piano') { if (yt && yt.pauseVideo) yt.pauseVideo(); }
  else if (audio) audio.pause();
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
  if (st.src === 'piano') {
    if (!yt || !yt.setVolume) return;
    yt.setVolume(st.muted ? 0 : st.vol);
    if (st.muted) yt.mute(); else yt.unMute();
  } else if (audio) {
    audio.muted = st.muted;
    if (canSetVolume) audio.volume = st.muted ? 0 : st.vol / 100;
  }
}
