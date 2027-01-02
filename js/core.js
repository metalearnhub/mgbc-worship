// Core: Supabase client, preferences, helpers, hymn cache, live sync.
export const SB_URL = 'https://qbubwemdvwflxvxwesrl.supabase.co';
// Publishable key only (safe in a web page). Never put a secret key here.
export const SB_KEY = 'sb_publishable_zoqPKy4LSecdPN8d0M0mug_Rrejb0XR';
export const TZ = 'Asia/Manila';
export const sb = window.supabase.createClient(SB_URL, SB_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mgbc.auth' },
  realtime: { params: { eventsPerSecond: 20 } },
});

/* ---------- helpers ---------- */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
export function go(hash) { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); }

/* Dates: always in words, Philippine style */
function asDate(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T12:00:00+08:00') : new Date(d); }
export function fmtDate(d, lang = prefs.lang) {
  if (!d) return '';
  return new Intl.DateTimeFormat(lang === 'tl' ? 'fil-PH' : 'en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: TZ }).format(asDate(d));
}
export function fmtShortDate(d, lang = prefs.lang) {
  return new Intl.DateTimeFormat(lang === 'tl' ? 'fil-PH' : 'en-PH', { month: 'long', day: 'numeric', timeZone: TZ }).format(asDate(d));
}
export function fmtTime(ts) { return ts ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date(ts)) : ''; }
export function manilaToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 864e5);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
}
export function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function weekday(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }

/* ---------- preferences (saved on this device) ---------- */
const PKEY = 'mgbc.prefs';
export const prefs = Object.assign({ theme: 'auto', scale: 1, marks: false, lang: 'en' }, safeJSON(localStorage.getItem(PKEY), {}));
export function safeJSON(s, d) { try { return s ? JSON.parse(s) : d; } catch { return d; } }
export function savePrefs() { localStorage.setItem(PKEY, JSON.stringify(prefs)); }
export function applyTheme() {
  const t = prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = t === 'light' ? '#faf5ea' : '#15100b';
}
export const SCALE_MIN = 0.75, SCALE_MAX = 3.2;
export function setScale(v, save = true) {
  prefs.scale = Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) * 100) / 100;
  document.documentElement.style.setProperty('--scale', prefs.scale);
  if (save) savePrefs();
  document.dispatchEvent(new CustomEvent('scale'));
}

/* ---------- hymnbooks and hymn index ---------- */
export const data = { books: [], index: [], indexById: new Map(), lsec: [], screen: { theme: 'dark', title: false, labels: false } };
export async function loadBasics() {
  const cached = safeJSON(localStorage.getItem('mgbc.index'), null);
  if (cached) useIndex(cached);
  const [b, l, h] = await Promise.all([
    sb.from('wh_hymnbooks').select('key,name,short_name,language,position,is_primary').order('position'),
    sb.from('wh_lineup_sections').select('*').order('position'),
    sb.from('wh_hymns').select('id,title_en,title_tl,numbers,languages').limit(5000),
  ]);
  if (!b.error && !l.error && !h.error) {
    const pack = { books: b.data, lsec: l.data, index: h.data, at: Date.now() };
    useIndex(pack);
    try { localStorage.setItem('mgbc.index', JSON.stringify(pack)); } catch {}
  } else if (!cached) throw (b.error || l.error || h.error);
}
function useIndex(p) {
  data.books = p.books || []; data.lsec = p.lsec || []; data.index = p.index || [];
  data.indexById = new Map(data.index.map((h) => [h.id, h]));
}
export function bookShort(key) { const b = data.books.find((x) => x.key === key); return b ? b.short_name.replace(/\s*#$/, '') : key; }
export function bookName(key) { const b = data.books.find((x) => x.key === key); return b ? b.name : key; }
/** Main number label for a hymn: church list first, else Tagalog, else first book. */
export function mainNum(numbers, lang) {
  numbers = numbers || {};
  if (lang === 'tl' && numbers.himnaryong_filipino) return { n: numbers.himnaryong_filipino, book: 'himnaryong_filipino' };
  for (const b of data.books.length ? data.books : [{ key: 'church' }]) if (numbers[b.key]) return { n: numbers[b.key], book: b.key };
  const k = Object.keys(numbers)[0]; return k ? { n: numbers[k], book: k } : null;
}
export function numBadges(numbers, skipKey) {
  numbers = numbers || {};
  return data.books.filter((b) => numbers[b.key] && b.key !== skipKey)
    .map((b) => `<span class="badge${b.is_primary ? ' gold' : ''}">${esc(bookShort(b.key))} ${esc(numbers[b.key])}</span>`).join('');
}
export function numBox(numbers, lang, forceBook) {
  const m = forceBook && numbers && numbers[forceBook] ? { n: numbers[forceBook], book: forceBook } : mainNum(numbers, lang);
  if (!m) return '<span class="num none">—</span>';
  const tag = m.book === 'church' ? '' : `<small style="font-size:.6em;display:block;line-height:1;color:var(--muted)">${esc(bookShort(m.book))}</small>`;
  return `<span class="num" title="${esc(bookName(m.book))}">${tag ? `<span style="text-align:center">${tag}${esc(m.n)}</span>` : esc(m.n)}</span>`;
}
export function hymnTitle(h, lang = prefs.lang) {
  if (!h) return '';
  return lang === 'tl' ? (h.title_tl || h.title_en || h.title || '') : (h.title_en || h.title_tl || h.title || '');
}
/** Instant lookup by number from the cached index. */
export function lookupNumber(n) {
  n = parseInt(n, 10); if (!n) return [];
  const out = [];
  for (const b of data.books) for (const h of data.index) if (h.numbers && h.numbers[b.key] === n) out.push({ ...h, match: b.key });
  return out;
}
export async function searchHymns(q) {
  q = q.trim(); if (!q) return [];
  const digits = q.replace(/^#/, '');
  if (/^\d{1,4}$/.test(digits)) return lookupNumber(digits);
  if (navigator.onLine) {
    const { data: rows, error } = await sb.rpc('wh_search_hymns', { p_q: q, p_limit: 40 });
    if (!error) return rows || [];
  }
  return localSearch(q);
}
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Word search on the phone, from the saved hymn library (or titles only if it isn't saved yet). */
export function localSearch(q) {
  const words = norm(q).split(' ').filter(Boolean); if (!words.length) return [];
  const lib = offline.lib && offline.lib.hymns;
  const pool = lib ? Object.values(lib) : data.index;
  const hits = [];
  for (const h of pool) {
    const title = norm([h.title_en, h.title_tl, ...(h.alt_titles || [])].join(' '));
    const body = lib ? norm((h.sections || []).map((s) => (s.lines || []).join(' ')).join(' ')) : '';
    if (words.every((w) => title.includes(w) || body.includes(w))) hits.push({ h, score: words.every((w) => title.includes(w)) ? 0 : 1 });
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, 40).map(({ h }) => ({ id: h.id, title_en: h.title_en, title_tl: h.title_tl, numbers: h.numbers || {}, languages: h.languages || [] }));
}

const hymnCache = new Map();
export async function getHymn(id, fresh = false) {
  if (!fresh && hymnCache.has(id)) return hymnCache.get(id);
  const saved = offline.lib && offline.lib.hymns[id];
  if (!fresh && saved) { hymnCache.set(id, saved); return saved; }
  if (!navigator.onLine && saved) return saved;
  const [h, s] = await Promise.all([
    sb.from('wh_hymns').select('id,kind,title_en,title_tl,alt_titles,numbers,author,translator,composer,tune_name,meter,year,scripture_refs,languages,section_order,lyrics_status,media').eq('id', id).maybeSingle(),
    sb.from('wh_hymn_sections').select('language,section_key,type,number,position,lines').eq('hymn_id', id).order('position'),
  ]);
  if (h.error) throw h.error; if (s.error) throw s.error;
  if (!h.data) return null;
  const v = { ...h.data, sections: s.data || [] };
  hymnCache.set(id, v); return v;
}
export function forgetHymn(id) { hymnCache.delete(id); }

/* ---------- offline hymn library ----------
   Every hymn's words, titles and numbers are saved on the phone (IndexedDB) so reading,
   number lookup and word search work with no signal. Refreshed in the background when
   online: at most every 6 hours, when the phone comes back online, and after admin edits. */
export const offline = { lib: null, at: 0, count: 0, syncing: false, error: null };
function idbOpen() { return new Promise((res, rej) => { const r = indexedDB.open('mgbc-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbGet(k) { const d = await idbOpen(); return new Promise((res) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); }
async function idbSet(k, v) { const d = await idbOpen(); return new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
async function fetchAll(table, cols, orders) {
  let out = [], from = 0;
  for (;;) {
    let q = sb.from(table).select(cols); for (const o of orders) q = q.order(o);
    const { data: rows, error } = await q.range(from, from + 999);
    if (error) throw error;
    out = out.concat(rows || []); if (!rows || rows.length < 1000) break; from += 1000;
  }
  return out;
}
export async function loadOffline() {
  try { const v = await idbGet('lib'); if (v && v.hymns) { offline.lib = v; offline.at = v.at || 0; offline.count = Object.keys(v.hymns).length; } } catch {}
}
export async function syncOffline(force = false) {
  if (offline.syncing || !navigator.onLine || !('indexedDB' in window)) return;
  if (!force && offline.at && Date.now() - offline.at < 6 * 3600e3) return;
  offline.syncing = true; offline.error = null; document.dispatchEvent(new CustomEvent('offline-synced'));
  try {
    const [hs, ss] = await Promise.all([
      fetchAll('wh_hymns', 'id,kind,title_en,title_tl,alt_titles,numbers,author,translator,composer,tune_name,meter,year,scripture_refs,languages,section_order,lyrics_status,media', ['id']),
      fetchAll('wh_hymn_sections', 'hymn_id,language,section_key,type,number,position,lines', ['hymn_id', 'position']),
    ]);
    const hymns = {};
    for (const h of hs) hymns[h.id] = { ...h, sections: [] };
    for (const s of ss) { const h = hymns[s.hymn_id]; if (h) { const { hymn_id, ...rest } = s; h.sections.push(rest); } }
    const lib = { at: Date.now(), hymns };
    await idbSet('lib', lib);
    offline.lib = lib; offline.at = lib.at; offline.count = hs.length;
    hymnCache.clear();
  } catch (e) { offline.error = (e && e.message) || String(e); }
  offline.syncing = false;
  document.dispatchEvent(new CustomEvent('offline-synced'));
}

/* ---------- admin changes reach every device ----------
   Each admin edit sends a 'changed' signal on wh-admin. Open screens refresh what they show. */
export const APP_V = '22';
let adminT = null; const adminTables = new Set();
export async function applyAdminChange(tables) {
  const all = tables.includes('*'); const has = (...n) => all || tables.some((t) => n.includes(t));
  if (has('wh_hymns', 'wh_hymn_numbers', 'wh_hymnbooks', 'wh_lineup_sections')) { try { await loadBasics(); } catch {} }
  if (has('wh_hymns', 'wh_hymn_numbers', 'wh_hymn_sections')) { hymnCache.clear(); syncOffline(true); }
  if (auth.session && has('wh_team', 'wh_join_requests')) await refreshMe();
  document.dispatchEvent(new CustomEvent('admin-changed', { detail: { tables: all ? ['*'] : tables } }));
}
let adminSubscribedOnce = false;
export function watchAdmin() {
  sb.channel('wh-admin').on('broadcast', { event: 'changed' }, ({ payload }) => {
    adminTables.add((payload && payload.table) || '*'); clearTimeout(adminT);
    adminT = setTimeout(() => { const t = [...adminTables]; adminTables.clear(); applyAdminChange(t); }, 400);
  }).subscribe((st) => {
    // After a dropped connection comes back, refresh once in case a change was missed.
    if (st === 'SUBSCRIBED') { if (adminSubscribedOnce) applyAdminChange(['*']); adminSubscribedOnce = true; }
  });
}
/** Blocks in sung order (repeats included) for one language. */
export function hymnBlocks(h, lang) {
  const secs = (h.sections || []).filter((s) => s.language === lang);
  const map = Object.fromEntries(secs.map((s) => [s.section_key, s]));
  const order = (h.section_order && h.section_order[lang]) || secs.map((s) => s.section_key);
  const out = order.map((k) => map[k]).filter(Boolean);
  return out.length ? out : secs;
}
export function pickLang(h, want) {
  const langs = h.languages || [];
  if (want && langs.includes(want)) return want;
  if (langs.includes(prefs.lang)) return prefs.lang;
  return langs[0] || want || 'en';
}
/** Every hymn ends with Amen on screen, unless its words already end with it. The hymn data is not changed. */
export function needsAmen(blocks) {
  const last = blocks.length && blocks[blocks.length - 1];
  if (!last || !last.lines || !last.lines.length) return false;
  const tail = String(last.lines[last.lines.length - 1]).toLowerCase().replace(/[^a-z ]/g, ' ').trim();
  return !/\bamen\b/.test(tail);
}
export function cleanLine(l) { return prefs.marks ? l : String(l).replace(/~/g, '').replace(/\s{2,}/g, ' ').trim(); }
export function blockLabel(s, lang) {
  if (s.type === 'chorus' || s.type === 'refrain') return lang === 'tl' ? 'Koro' : (s.type === 'refrain' ? 'Refrain' : 'Chorus');
  if (s.type === 'verse') return (lang === 'tl' ? 'Talata ' : 'Verse ') + (s.number ?? '');
  return s.type ? s.type[0].toUpperCase() + s.type.slice(1) : '';
}
export function tagalogCredit(h) {
  const tr = h.translator || '';
  if (tr) return `Salin sa Tagalog: ${tr}`;
  if (h.numbers && h.numbers.himnaryong_filipino) return 'Salin sa Tagalog: Himnaryong Filipino, Ptr. Romy Endaya, Grace Reformed Baptist Church of Calauag, Quezon';
  return '';
}

/* ---------- shared settings (projector look) ---------- */
export async function loadSettings() {
  const { data: rows } = await sb.from('wh_settings').select('key,value');
  for (const r of rows || []) data[r.key] = r.value;
  document.dispatchEvent(new CustomEvent('settings'));
}
export function watchSettings() {
  sb.channel('wh-settings').on('broadcast', { event: 'settings' }, ({ payload }) => {
    if (payload && payload.key) { data[payload.key] = payload.value; document.dispatchEvent(new CustomEvent('settings')); }
  }).subscribe((st) => { if (st === 'SUBSCRIBED') loadSettings(); });
}
export async function saveSetting(key, value) {
  data[key] = value;
  const { error } = await sb.from('wh_settings').upsert({ key, value, updated_at: new Date().toISOString() });
  document.dispatchEvent(new CustomEvent('settings'));
  return error;
}

/* ---------- auth / team ---------- */
export const auth = { session: null, me: null, ready: false };
export function hasRole(...r) { return !!auth.me && (auth.me.roles || []).some((x) => r.includes(x)); }
export async function refreshMe() {
  const { data: { session } } = await sb.auth.getSession();
  auth.session = session;
  if (session) {
    const { data, error } = await sb.rpc('wh_me');
    auth.me = error ? null : data;
  } else auth.me = null;
  auth.ready = true;
  document.dispatchEvent(new CustomEvent('auth'));
  return auth.me;
}

/* ---------- live sync ---------- */
export const live = { snap: null, following: false, lastItem: null, seq: {}, channels: {}, room: null };
const snapListeners = new Set();
export function onSnapshot(fn) { snapListeners.add(fn); return () => snapListeners.delete(fn); }
export function isLiveSnap(s) { return !!(s && s.service && s.service.status !== 'ended' && s.live && s.live.is_live); }

export function acceptSnapshot(s, source) {
  if (!s || !s.service) return;
  const slug = s.service.slug, seq = (s.live && s.live.seq) || 0;
  if (live.seq[slug] && seq < live.seq[slug]) return; // older than what we have
  live.seq[slug] = seq;
  const sameAsLive = live.snap && live.snap.service.slug === slug;
  // A phone that joined a private gathering stays with it; the church-wide Live does not take it over.
  const roomHeld = !sameAsLive && !s.service.private && live.snap && live.snap.service.private && isLiveSnap(live.snap);
  if (s.service.status !== 'ended' && !roomHeld && (isLiveSnap(s) || source === 'now' || sameAsLive)) {
    live.snap = s;
  } else if (live.snap && live.snap.service.slug === slug && (s.service.status === 'ended' || source === 'now')) {
    live.snap = null; live.following = false; live.lastItem = null;
  }
  if (s.service.private && s.service.status === 'ended' && live.room === slug) { leaveRoom(); setTimeout(refreshLiveNow, 300); }
  for (const fn of snapListeners) { try { fn(s, source); } catch (e) { console.error(e); } }
}
/** Name of a service for headings: a private gathering's own name, otherwise its date in words. */
export function svcName(service, lang = prefs.lang) {
  if (!service) return '';
  return service.private ? (service.title || (lang === 'tl' ? 'Pribadong pagtitipon' : 'Private gathering')) : fmtDate(service.service_date, lang);
}

/* ---------- private gathering (room) ----------
   A phone that opens a private gathering's link keeps following it while the app is open,
   the same way the church Live works, until the gathering ends or 12 hours pass. */
const RKEY = 'mgbc.room';
export function joinRoom(slug) {
  if (!slug) return;
  if (live.room === slug) { localStorage.setItem(RKEY, JSON.stringify({ slug, at: Date.now() })); return; }
  if (live.room) leaveRoom();
  live.room = slug;
  localStorage.setItem(RKEY, JSON.stringify({ slug, at: Date.now() }));
  subscribe('wh-live-' + slug, 'room');
}
export function leaveRoom() {
  const slug = live.room; if (!slug) return;
  live.room = null; localStorage.removeItem(RKEY);
  unsubscribe('wh-live-' + slug);
  const old = live.snap;
  if (old && old.service.slug === slug) {
    live.snap = null; live.following = false; live.lastItem = null;
    const ended = { ...old, service: { ...old.service, status: 'ended' } };
    for (const fn of snapListeners) { try { fn(ended, 'room'); } catch (e) { console.error(e); } }
  }
}
export async function resumeRoom() {
  const r = safeJSON(localStorage.getItem(RKEY), null);
  if (!r || !r.slug) return;
  if (Date.now() - (r.at || 0) > 12 * 3600e3) { localStorage.removeItem(RKEY); return; }
  live.room = r.slug; subscribe('wh-live-' + r.slug, 'room');
  await refreshRoom();
}
export async function refreshRoom() {
  if (!live.room) return;
  const s = await getServiceSnapshot(live.room).catch(() => null);
  if (!s || !s.service || s.service.status === 'ended') { leaveRoom(); return; }
  acceptSnapshot(s, 'room');
}
/* Realtime channels are shared by topic and counted: two screens (or a screen and a joined
   gathering) can watch the same topic, and one leaving never cuts off the other. */
const chanRefs = {};
export function subscribe(topic, source) {
  chanRefs[topic] = (chanRefs[topic] || 0) + 1;
  if (live.channels[topic]) return live.channels[topic];
  const ch = sb.channel(topic).on('broadcast', { event: 'snapshot' }, ({ payload }) => acceptSnapshot(payload, source))
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return;
      if (source === 'now') refreshLiveNow();
      else if (source === 'room') refreshRoom();
      else if (topic.startsWith('wh-live-')) refreshSlug(topic.slice(8)); // catch anything sent while (re)connecting
    });
  live.channels[topic] = ch; return ch;
}
export function unsubscribe(topic) {
  if (!chanRefs[topic]) return;
  if (--chanRefs[topic] > 0) return;
  delete chanRefs[topic];
  const ch = live.channels[topic]; if (ch) { sb.removeChannel(ch); delete live.channels[topic]; }
}
/** Fetch one service's current state and pass it on like a broadcast (older states are ignored). */
export async function refreshSlug(slug, source = 'slug') {
  const s = await getServiceSnapshot(slug).catch(() => null);
  if (s && s.service) acceptSnapshot(s, source);
  return s;
}
export async function refreshLiveNow() {
  const { data, error } = await sb.rpc('wh_live_now');
  if (error) return;
  if (data && data.service) acceptSnapshot(data, 'now');
  else if (live.snap && !live.snap.service.private) { const s = live.snap; live.snap = null; live.following = false; live.lastItem = null; for (const fn of snapListeners) fn({ ...s, service: { ...s.service, status: 'ended' } }, 'now'); }
}
export async function getServiceSnapshot(slug) {
  const { data, error } = await sb.rpc('wh_viewer_snapshot', { p_slug: slug });
  if (error) throw error; return data;
}
export function groupItems(snap) {
  const secs = (snap.sections || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const keys = new Set(secs.map((s) => s.key));
  const groups = secs.map((sec) => ({ ...sec, items: (snap.items || []).filter((i) => i.section_key === sec.key).sort((a, b) => a.position - b.position) }));
  const rest = (snap.items || []).filter((i) => !keys.has(i.section_key)).sort((a, b) => a.position - b.position);
  if (rest.length) groups.push({ key: '_other', label: prefs.lang === 'tl' ? 'Line-up' : 'Line-up', items: rest });
  return groups.filter((g) => g.items.length);
}
export function statusChip(st, lang = prefs.lang) {
  if (st === 'done') return `<span class="chip done">${lang === 'tl' ? '✓ Naawit na' : '✓ Sung'}</span>`;
  if (st === 'current') return `<span class="chip now">${lang === 'tl' ? 'Ngayon' : 'Now'}</span>`;
  return '';
}
export function sectionLabel(key, fallback) {
  const l = data.lsec.find((x) => x.key === key);
  if (!l) return fallback || key;
  return prefs.lang === 'tl' ? (l.label_tl || l.label_en) : l.label_en;
}

/* ---------- my line-ups (on this device only) ---------- */
const MKEY = 'mgbc.mine';
export function myLists() { return safeJSON(localStorage.getItem(MKEY), []); }
export function saveMyLists(v) { localStorage.setItem(MKEY, JSON.stringify(v)); }

/* ---------- sheet ---------- */
export function openSheet(html, onMount) {
  const w = $('#sheetWrap'), s = $('#sheet'); s.innerHTML = html; w.hidden = false;
  w.onclick = (e) => { if (e.target === w) closeSheet(); };
  onMount && onMount(s);
  const f = s.querySelector('input,button'); f && f.focus();
}
export function closeSheet() { $('#sheetWrap').hidden = true; $('#sheet').innerHTML = ''; }
