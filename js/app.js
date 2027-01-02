// App shell: router, drawer, text size, theme, live bar and auto-open.
import {
  sb, $, $$, esc, go, toast, prefs, savePrefs, applyTheme, setScale, loadBasics, auth, refreshMe, hasRole,
  live, onSnapshot, subscribe, refreshLiveNow, isLiveSnap, hymnTitle, acceptSnapshot, data,
  watchAdmin, applyAdminChange, APP_V, loadOffline, syncOffline, offline, resumeRoom, refreshRoom,
} from './core.js?v=23c';
window.mgbcDebug = { live, acceptSnapshot, data, applyAdminChange, APP_V, offline, syncOffline };
import { viewHome, viewHymn, viewLive, viewService, viewPast, viewMine, viewBooks, viewSettings, backToLive } from './viewer.js?v=23c';
import { viewSignin, viewLeader, viewPresent, viewScreen, viewAdmin } from './team.js?v=23c';
import { openFamily, watchFamily, pushShared, refreshFamily } from './family.js?v=23c';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
const main = $('#main');
const TEAM_ROUTES = ['present', 'leader', 'admin', 'screen', 'signin'];
let cleanup = null, routeToken = 0;

function parse() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') };
}

async function route() {
  const my = ++routeToken;
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  closeDrawer();
  const { parts, q } = parse();
  const r = parts[0] || 'home';
  document.body.classList.toggle('screen-mode', r === 'screen');
  if (r !== 'live' && live.following) live.following = false;
  document.title = 'MGBC Hymns · Molino Grace Bible Church';
  $$('.drawer a[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === r));
  window.scrollTo(0, 0);
  let c;
  // Each visit gets its own container, so a slow earlier screen can never draw over this one.
  const view = document.createElement('div'); main.replaceChildren(view);
  try {
    switch (r) {
      case 'home': c = await viewHome(view); break;
      case 'h': c = await viewHymn(view, parts[1], q); break;
      case 'live': c = await viewLive(view); break;
      case 's': c = await viewService(view, parts[1]); break;
      case 'past': c = await viewPast(view); break;
      case 'mine': c = viewMine(view, parts[1]); break;
      case 'f': c = await openFamily(view, parts[1]); break;
      case 'books': c = viewBooks(view, q); break;
      case 'settings': c = viewSettings(view); break;
      case 'signin': c = await viewSignin(view, q); break;
      case 'leader': c = await viewLeader(view, q); break;
      case 'present': c = await viewPresent(view, q); break;
      case 'screen': c = await viewScreen(view, parts[1]); break;
      case 'admin': c = await viewAdmin(view, q); break;
      default: go('#/'); return;
    }
  } catch (e) {
    console.error(e);
    if (my === routeToken) view.innerHTML = `<div class="card"><p class="err">${T('Something went wrong. Check your connection and try again.', 'May problema. Tingnan ang koneksyon at subukang muli.')}</p><button class="btn" onclick="location.reload()">${T('Try again', 'Subukang muli')}</button></div>`;
  }
  if (my !== routeToken) { if (typeof c === 'function') c(); return; }
  cleanup = typeof c === 'function' ? c : null;
  updateLiveBar();
}

/* ---------- drawer ---------- */
const drawer = $('#drawer'), scrim = $('#scrim'), menuBtn = $('#menuBtn');
function openDrawer() { drawer.classList.add('open'); scrim.hidden = false; drawer.setAttribute('aria-hidden', 'false'); menuBtn.setAttribute('aria-expanded', 'true'); const a = $('a', drawer); a && a.focus(); }
function closeDrawer() { drawer.classList.remove('open'); scrim.hidden = true; drawer.setAttribute('aria-hidden', 'true'); menuBtn.setAttribute('aria-expanded', 'false'); }
menuBtn.onclick = () => (drawer.classList.contains('open') ? closeDrawer() : openDrawer());
scrim.onclick = closeDrawer;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); const w = $('#sheetWrap'); if (!w.hidden) w.hidden = true; } });

function renderTeamNav() {
  const el = $('#teamNav');
  if (!auth.session) { el.innerHTML = `<a href="#/signin" data-nav="signin"><span class="ni">→</span>${T('Sign in', 'Mag-sign in')}</a>`; return; }
  const name = (auth.me && (auth.me.display_name || auth.me.email)) || '';
  el.innerHTML = `<div class="who">${esc(name)}</div>
    ${hasRole('leader', 'admin') ? `<a href="#/leader" data-nav="leader"><span class="ni">✎</span>${T('Pick a line-up', 'Pumili ng line-up')}</a>` : ''}
    ${hasRole('presenter', 'admin') ? `<a href="#/present" data-nav="present"><span class="ni">▶</span>${T('Present', 'Mag-present')}</a>` : ''}
    ${hasRole('admin') ? `<a href="#/admin" data-nav="admin"><span class="ni">⚙</span>Admin</a>` : ''}
    <a href="#/signin" data-nav="signin"><span class="ni">●</span>${T('My account', 'Aking account')}</a>`;
}

/* ---------- text size, theme ---------- */
// Keep the line being read in the same place when the text size or the screen changes.
const ANCHORS = '.block, .item, .card, h1, h2, .lyrics .ln';
function findAnchor() {
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) || 56;
  for (const el of document.querySelectorAll('#main ' + ANCHORS.split(', ').join(', #main '))) {
    const r = el.getBoundingClientRect(); if (r.bottom > top + 4 && r.height) return { el, off: r.top };
  }
  return null;
}
function restoreAnchor(a) { if (a && a.el.isConnected) window.scrollBy(0, a.el.getBoundingClientRect().top - a.off); }
function withAnchor(fn) { const a = findAnchor(); fn(); requestAnimationFrame(() => restoreAnchor(a)); }
let lastAnchor = null, scrollT;
window.addEventListener('scroll', () => { clearTimeout(scrollT); scrollT = setTimeout(() => { lastAnchor = findAnchor(); }, 120); }, { passive: true });
let resizeT;
window.addEventListener('resize', () => { const a = lastAnchor || findAnchor(); clearTimeout(resizeT); resizeT = setTimeout(() => { restoreAnchor(a); if (window.visualViewport && window.visualViewport.scale !== 1) document.documentElement.style.zoom = ''; }, 80); });
$('#smallerBtn').onclick = () => { withAnchor(() => setScale(prefs.scale - 0.1)); toast(`${T('Text', 'Letra')} ${Math.round(prefs.scale * 100)}%`, 900); };
$('#biggerBtn').onclick = () => { withAnchor(() => setScale(prefs.scale + 0.1)); toast(`${T('Text', 'Letra')} ${Math.round(prefs.scale * 100)}%`, 900); };
$('#themeBtn').onclick = () => {
  const cur = document.documentElement.dataset.theme; prefs.theme = cur === 'dark' ? 'light' : 'dark'; savePrefs(); applyTheme();
};
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => prefs.theme === 'auto' && applyTheme());

// Pinch with two fingers resizes the words (the text reflows; the page does not zoom).
let pinch = null;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
document.addEventListener('touchstart', (e) => {
  if (e.touches.length === 2 && !document.body.classList.contains('screen-mode')) {
    const mid = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    const anchor = [...document.querySelectorAll('.block, .item, h1')].find((b) => b.getBoundingClientRect().bottom > mid) || null;
    pinch = { d: dist(e.touches), s: prefs.scale, anchor, off: anchor ? anchor.getBoundingClientRect().top : 0 };
  }
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (pinch && e.touches.length === 2) {
    e.preventDefault();
    setScale(pinch.s * (dist(e.touches) / pinch.d), false);
    if (pinch.anchor) window.scrollBy(0, pinch.anchor.getBoundingClientRect().top - pinch.off);
  }
}, { passive: false });
document.addEventListener('touchend', (e) => { if (pinch && e.touches.length < 2) { pinch = null; savePrefs(); } });
['gesturestart', 'gesturechange'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault()));
// Ctrl + wheel on computers does the same.
window.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setScale(prefs.scale * (e.deltaY < 0 ? 1.06 : 0.94)); } }, { passive: false });

/* ---------- live bar and auto-open ---------- */
function onTeamRoute() { return TEAM_ROUTES.includes(parse().parts[0]); }
function updateLiveBar() {
  const bar = $('#livebar'), s = live.snap;
  $('#navLive').hidden = !s;
  const r = parse().parts[0];
  if (!s || r === 'screen' || r === 'present') { bar.hidden = true; return; }
  const it = (s.items || []).find((i) => i.id === (s.live || {}).item_id);
  const title = it ? (it.kind === 'hymn' ? hymnTitle(it, it.language) : (it.scripture_ref || it.title)) : T('Today’s hymns', 'Mga himno ngayon');
  const onLive = r === 'live';
  if (onLive && (live.following || !it)) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.innerHTML = `<span class="live-tag"><i class="dot"></i> LIVE</span><div class="grow"><b>${esc(title)}</b><span class="muted">${!it ? T('The service is live', 'Live ang pagsamba') : onLive ? T('You scrolled away', 'Lumayo ka sa kinakanta') : T('Now being sung', 'Inaawit ngayon')}</span></div>
    <button class="btn sm" id="btl">${it ? T('Back to live', 'Bumalik sa live') : T('See hymns', 'Tingnan')}</button>`;
  $('#btl').onclick = () => { if (onLive) { live.following = true; document.dispatchEvent(new CustomEvent('refollow')); updateLiveBar(); } else backToLive(); };
}
document.addEventListener('follow', updateLiveBar);
document.addEventListener('refollow', () => { const L = live.snap && live.snap.live; const el = L && document.getElementById('b' + L.order_index); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else window.scrollTo({ top: 0, behavior: 'smooth' }); });

onSnapshot((s) => {
  const L = s.live || {};
  // Between hymns: the next Show opens on every phone again, even if it is the same hymn.
  if (isLiveSnap(s) && !L.item_id) live.lastItem = null;
  if (live.snap && isLiveSnap(s) && live.snap.service.slug === s.service.slug && L.item_id && L.item_id !== live.lastItem) {
    // The presenter opened a new item during the live service: open it on every device.
    live.lastItem = L.item_id;
    if (!onTeamRoute()) {
      live.following = true;
      if (parse().parts[0] !== 'live') go('#/live');
    }
  }
  updateLiveBar();
});

/* ---------- admin changes ---------- */
// Viewer screens redraw in place. Team screens (picker, presenter, projector) update themselves
// so nothing unsaved is lost. A screen with a field being typed in waits until the typing stops.
const SELF_UPDATING = ['leader', 'present', 'screen', 'live'];
let adminPending = false;
function typing() { const a = document.activeElement; return a && main.contains(a) && a.matches('input[type=text],input[type=search],input:not([type]),textarea'); }
async function redrawForAdmin() {
  const r = parse().parts[0] || 'home';
  if (SELF_UPDATING.includes(r)) return;
  if (typing()) { adminPending = true; return; }
  adminPending = false;
  const y = window.scrollY; await route(); window.scrollTo(0, y);
}
document.addEventListener('admin-changed', redrawForAdmin);
main.addEventListener('focusout', () => setTimeout(() => { if (adminPending && !typing()) redrawForAdmin(); }, 50));

/* ---------- offer to install the app (at most once a day) ---------- */
const INST = 'mgbc.installed', SNOOZE = 'mgbc.installSnooze';
let installEvt = null, installTried = false;
const todayPH = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const runningInstalled = () => matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (runningInstalled()) localStorage.setItem(INST, '1');
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
window.addEventListener('appinstalled', () => { localStorage.setItem(INST, '1'); hideInstall(); });
function hideInstall() { const el = $('#installCard'); if (el) el.remove(); }
function maybeOfferInstall() {
  if (installTried || localStorage.getItem(INST) || localStorage.getItem(SNOOZE) === todayPH() || runningInstalled()) return;
  const r = parse().parts[0] || 'home';
  if (TEAM_ROUTES.includes(r) || r === 'live' || (live.snap && isLiveSnap(live.snap))) return; // never during the service or on team screens
  installTried = true;
  localStorage.setItem(SNOOZE, todayPH()); // shown today: next offer is tomorrow
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
  const how = installEvt ? T('Open the hymns from your home screen, like an app.', 'Buksan ang mga himno mula sa home screen, parang app.')
    : ios ? T('In Safari, tap Share ⬆, then “Add to Home Screen”.', 'Sa Safari, pindutin ang Share ⬆, tapos “Add to Home Screen”.')
    : T('Open your browser menu ⋮ and tap “Install app” or “Add to Home screen”.', 'Buksan ang menu ⋮ ng browser at piliin ang “Install app” o “Add to Home screen”.');
  const el = document.createElement('div'); el.id = 'installCard'; el.className = 'install-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', T('Install the app', 'I-install ang app'));
  el.innerHTML = `<img src="img/icon-192.png" alt="" width="44" height="44"><div class="grow"><b>${T('Install MGBC Hymns', 'I-install ang MGBC Hymns')}</b><span>${esc(how)}</span>
    <div class="row wrap" style="gap:8px;margin-top:8px">${installEvt ? `<button class="btn primary sm" id="instGo">${T('Install', 'I-install')}</button>` : ''}<button class="btn sm" id="instHave">${T('Already installed', 'Naka-install na')}</button></div></div>
    <button class="mini" id="instX" aria-label="${T('Not now', 'Mamaya na')}">✕</button>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const snooze = () => { el.classList.remove('show'); setTimeout(hideInstall, 250); };
  $('#instX').onclick = snooze;
  $('#instHave').onclick = () => { localStorage.setItem(INST, '1'); snooze(); toast(T('Got it. We won’t ask again on this device.', 'Sige, hindi na namin itatanong sa device na ito.')); };
  const go2 = $('#instGo'); if (go2) go2.onclick = async () => { installEvt.prompt(); const c = await installEvt.userChoice.catch(() => null); installEvt = null; if (c && c.outcome === 'accepted') localStorage.setItem(INST, '1'); snooze(); };
  // Swipe it away (sideways or down) to snooze until tomorrow.
  let sx = 0, sy = 0, dx = 0, dy = 0;
  el.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = dy = 0; el.style.transition = 'none'; }, { passive: true });
  el.addEventListener('touchmove', (e) => { dx = e.touches[0].clientX - sx; dy = Math.max(0, e.touches[0].clientY - sy); el.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px)`; el.style.opacity = String(Math.max(0.2, 1 - (Math.abs(dx) + dy) / 300)); }, { passive: true });
  el.addEventListener('touchend', () => { el.style.transition = ''; if (Math.abs(dx) > 80 || dy > 60) snooze(); else { el.style.transform = ''; el.style.opacity = ''; } });
}
window.addEventListener('hashchange', () => { const r = parse().parts[0] || 'home'; if (TEAM_ROUTES.includes(r) || r === 'live') hideInstall(); else setTimeout(maybeOfferInstall, 1500); });

/* ---------- every device on the same version ---------- */
let updateShown = false;
async function checkVersion() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const v = String((await r.json()).v || ''); if (!v || v === APP_V) return;
    const key = 'mgbc.reloaded.' + v;
    const reload = () => { sessionStorage.setItem(key, '1'); location.replace(location.pathname + '?v=' + v + location.hash); };
    const r0 = parse().parts[0];
    if (['screen', 'live'].includes(r0) && live.snap && isLiveSnap(live.snap)) return; // update after the service
    if (!['leader', 'present', 'admin'].includes(r0) && !sessionStorage.getItem(key)) return reload();
    if (updateShown) return; updateShown = true;
    const b = document.createElement('button'); b.className = 'update-pill';
    b.textContent = T('New version ready · tap to update', 'May bagong bersyon · pindutin para i-update');
    b.onclick = reload; document.body.appendChild(b);
  } catch {}
}

/* ---------- start ---------- */
document.addEventListener('scale', () => {});
document.addEventListener('lang', () => { renderTeamNav(); route(); });
document.addEventListener('auth', renderTeamNav);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') refreshMe(); });
window.addEventListener('hashchange', route);

(async function start() {
  applyTheme();
  renderTeamNav();
  main.innerHTML = '<div class="spinner"></div>';
  await loadOffline();
  try { await loadBasics(); } catch (e) { console.error(e); }
  setTimeout(() => syncOffline(), 2500);
  window.addEventListener('online', () => { syncOffline(true); pushShared(); refreshFamily(); });
  refreshMe().then(() => { const r = parse().parts[0]; if (TEAM_ROUTES.includes(r)) route(); });
  subscribe('wh-live-now', 'now');
  await refreshLiveNow();
  await resumeRoom(); // a private gathering this phone joined, if it is still going
  // If a service is live with an open hymn when someone arrives on the home page, take them to it.
  const L = live.snap && live.snap.live;
  if (live.snap && isLiveSnap(live.snap) && L && L.item_id) {
    live.lastItem = L.item_id;
    if (!location.hash || location.hash === '#/' || location.hash === '#') { live.following = true; location.replace('#/live'); }
  }
  await route();
  // Safety net: re-check the live state now and then, and whenever the app comes back to the front.
  setInterval(() => { if (document.visibilityState === 'visible') { refreshLiveNow(); refreshRoom(); } }, 30000);
  watchAdmin();
  watchFamily(); pushShared();
  // A phone that slept may have missed admin changes or a new version: check when it comes back.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    refreshLiveNow(); refreshRoom(); checkVersion(); syncOffline(); refreshFamily();
    if (hiddenAt && Date.now() - hiddenAt > 20000) applyAdminChange(['*']);
  });
  setTimeout(checkVersion, 3000);
  setTimeout(maybeOfferInstall, 4000);
  setInterval(() => document.visibilityState === 'visible' && checkVersion(), 5 * 60000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

// Date choosers show the picker, never typed numbers.
document.addEventListener('click', (e) => { const i = e.target.closest('.datepick input'); if (i && i.showPicker) { try { i.showPicker(); } catch {} } });
