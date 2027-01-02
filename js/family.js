// Shared line-ups: a personal list its owner shares with family by link or QR.
// The owner's phone keeps a secret edit key; family phones get a read-only copy that
// updates live, and can follow along when the owner leads the singing.
import { sb, $, esc, toast, go, prefs, myLists, saveMyLists, debounce, openSheet, closeSheet, live, isLiveSnap } from './core.js?v=23b';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
export const appUrl = () => location.origin + location.pathname;
export const shareLink = (code) => `${appUrl()}#/f/${encodeURIComponent(code)}`;
const FRESH_MS = 4 * 3600e3; // a "sing together" older than this is ignored
const sig = (l) => JSON.stringify([l.name, l.items.map((i) => [i.hymn_id, i.language || 'en'])]);
const slim = (items) => items.map((i) => ({ hymn_id: i.hymn_id, language: i.language || 'en' }));
export const isFamily = (l) => !!(l && l.follow);
export const isShared = (l) => !!(l && l.share);
export function leadingNow(f) { return !!(f && f.on && f.at && Date.now() - new Date(f.at).getTime() < FRESH_MS); }

/* ---------- owner: share, keep in step, stop ---------- */
export async function shareList(id) {
  const L = myLists(); const l = L.find((x) => x.id === id); if (!l) return null;
  if (l.share) return l.share.code;
  const { data, error } = await sb.rpc('wh_list_share', { p_name: l.name, p_items: slim(l.items) });
  if (error || !data) throw error || new Error('share');
  const L2 = myLists(); const l2 = L2.find((x) => x.id === id);
  l2.share = { code: data.code, key: data.key, sig: sig(l) };
  saveMyLists(L2); pushShared();
  return data.code;
}
let pushing = false;
/** Sends every shared list that changed since it was last sent. Safe to call often. */
export async function pushShared() {
  if (pushing || !navigator.onLine) return; pushing = true;
  try {
    for (const l of myLists().filter((x) => x.share && x.share.sig !== sig(x))) {
      const s = sig(l);
      const { error } = await sb.rpc('wh_list_save', { p_code: l.share.code, p_key: l.share.key, p_name: l.name, p_items: slim(l.items) });
      if (error) { console.warn('shared list not sent', error.message); continue; }
      const L = myLists(); const m = L.find((x) => x.id === l.id); if (m && m.share) { m.share.sig = s; saveMyLists(L); }
    }
  } finally { pushing = false; }
}
export const pushSoon = debounce(pushShared, 500);
export async function stopSharing(id) {
  const L = myLists(); const l = L.find((x) => x.id === id); if (!l || !l.share) return;
  const { error } = await sb.rpc('wh_list_unshare', { p_code: l.share.code, p_key: l.share.key });
  if (error && !/not allowed/.test(error.message)) throw error;
  delete l.share; saveMyLists(L);
}
/** Owner leads: tells family phones which hymn of the list is open (i), or stops (on false). */
export async function lead(id, on, i = null) {
  const L = myLists(); const l = L.find((x) => x.id === id); if (!l || !l.share) return;
  if (l.share.lead !== on) { l.share.lead = on; saveMyLists(L); }
  await pushShared();
  const { error } = await sb.rpc('wh_list_follow', { p_code: l.share.code, p_key: l.share.key, p_follow: { on, i } });
  if (error) toast(T('Could not reach your family’s phones. Check the internet.', 'Hindi maabot ang phone ng pamilya. Tingnan ang internet.'));
}

/** Share sheet: QR code, Share, Copy, Stop sharing. */
export async function openShareSheet(id, onChange) {
  let code;
  try { code = await shareList(id); } catch { toast(T('Could not make the link. Check the internet and try again.', 'Hindi magawa ang link. Tingnan ang internet at subukang muli.')); return; }
  const l = myLists().find((x) => x.id === id); if (!l || !code) return;
  const link = shareLink(code);
  let qr = '';
  if (window.qrcode) { const q = window.qrcode(0, 'M'); q.addData(link); q.make(); qr = q.createSvgTag(6, 3); }
  openSheet(`<h2>${T('Share with family', 'Ibahagi sa pamilya')}</h2>
    <p class="muted">${T('Family can open', 'Mabubuksan ng pamilya ang')} “${esc(l.name)}” ${T('on their phones, no sign-in needed. When you change the list, it changes on their phones too. Only you can change it.', 'sa kanilang phone nang walang sign-in. Kapag binago mo ang listahan, magbabago rin sa kanilang phone. Ikaw lang ang makakapagbago nito.')}</p>
    <div class="qrbox">${qr}</div>
    <p class="muted small center" style="margin:6px 0 10px">${T('They can scan this from your phone, or you can send the link.', 'Puwede nilang i-scan ito mula sa iyong phone, o ipadala ang link.')}</p>
    <input type="text" readonly value="${esc(link)}" id="shl" aria-label="${T('Link', 'Link')}">
    <div class="row wrap" style="margin-top:8px">
      ${navigator.share ? `<button class="btn primary grow" id="shs">${T('Send the link', 'Ipadala ang link')}</button>` : ''}
      <button class="btn grow" id="shc">${T('Copy link', 'Kopyahin ang link')}</button></div>
    <button class="btn wide" style="margin-top:14px" id="shx">${T('Close', 'Isara')}</button>
    <button class="btn danger wide" style="margin-top:22px" id="shstop">${T('Stop sharing', 'Itigil ang pagbabahagi')}</button>`, (s) => {
    const sh = $('#shs', s); if (sh) sh.onclick = () => navigator.share({ title: l.name + ' · MGBC Hymns', text: T('Let’s sing together: ', 'Sabay tayong umawit: ') + l.name, url: link }).catch(() => {});
    $('#shc', s).onclick = async () => { try { await navigator.clipboard.writeText(link); } catch { $('#shl', s).select(); document.execCommand('copy'); } toast(T('Link copied', 'Nakopya ang link')); };
    $('#shx', s).onclick = () => { closeSheet(); onChange && onChange(); };
    $('#shstop', s).onclick = async () => {
      if (!confirm(T('Stop sharing? Family phones keep the list as it is now, but it will no longer change.', 'Itigil ang pagbabahagi? Mananatili sa phone ng pamilya ang listahan, pero hindi na ito magbabago.'))) return;
      try { await stopSharing(id); closeSheet(); toast(T('Sharing stopped', 'Itinigil ang pagbabahagi')); onChange && onChange(); }
      catch { toast(T('Could not stop sharing. Check the internet.', 'Hindi maitigil. Tingnan ang internet.')); }
    };
  });
}

/* ---------- family: open a shared list, keep it fresh, follow along ---------- */
const famId = (code) => 'f-' + code;
function storeFamily(v, gone) {
  const L = myLists(); const id = famId(v.code);
  let l = L.find((x) => x.id === id);
  if (!l) { l = { id, name: v.name, items: [], follow: { code: v.code, on: true } }; L.push(l); }
  if (gone) l.gone = true;
  else { l.name = v.name; l.items = v.items || []; l.follow.state = v.follow || {}; l.follow.seq = v.seq; delete l.gone; }
  saveMyLists(L); return l;
}
/** Opens a shared list from its link: saves it on this phone, then shows it. */
export async function openFamily(main, code) {
  main.innerHTML = '<div class="spinner"></div>';
  const { data, error } = await sb.rpc('wh_list_get', { p_code: code });
  if (error || !data) {
    if (myLists().some((x) => x.id === famId(code))) { if (!error) storeFamily({ code }, true); go('#/mine/' + famId(code)); return; }
    main.innerHTML = `<div class="card"><p class="t1">${error ? T('Could not open the shared list. Check the internet and try again.', 'Hindi mabuksan ang listahan. Tingnan ang internet at subukang muli.') : T('This shared list was not found. The owner may have stopped sharing it.', 'Hindi nahanap ang listahang ito. Maaaring itinigil na ng may-ari ang pagbabahagi.')}</p><a class="btn" href="#/mine">${T('My line-ups', 'Aking line-up')}</a></div>`;
    return;
  }
  const isNew = !myLists().some((x) => x.id === famId(code));
  storeFamily(data);
  watchFamily();
  if (isNew) toast(T('Saved in My line-ups', 'Naka-save sa Aking line-up'));
  location.replace('#/mine/' + famId(code));
}
export function setFollowing(id, on) {
  const L = myLists(); const l = L.find((x) => x.id === id); if (!l || !l.follow) return;
  l.follow.on = on; saveMyLists(L);
  if (on) actOn(l, true);
}
const acted = {}; // code -> follow.at already acted on
function teamOrService() {
  const r = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'home';
  return ['present', 'leader', 'admin', 'screen', 'signin', 'live'].includes(r) || (live.snap && isLiveSnap(live.snap));
}
function actOn(l, force) {
  const f = l.follow && l.follow.state;
  if (!l.follow.on || !leadingNow(f) || f.i == null || l.gone) return;
  if (!force && acted[l.follow.code] === f.at) return;
  acted[l.follow.code] = f.at;
  const it = l.items[f.i]; if (!it || teamOrService()) return;
  const want = `#/h/${encodeURIComponent(it.hymn_id)}?lang=${it.language || 'en'}&mine=${encodeURIComponent(l.id)}&i=${f.i}`;
  if (location.hash !== want) go(want);
}
const chans = {};
function onList(v) {
  if (!v || !v.code) return;
  if (v.deleted) { storeFamily({ code: v.code }, true); document.dispatchEvent(new CustomEvent('family', { detail: v.code })); return; }
  const before = myLists().find((x) => x.id === famId(v.code));
  if (before && before.follow.seq != null && v.seq < before.follow.seq) return;
  const l = storeFamily(v);
  document.dispatchEvent(new CustomEvent('family', { detail: v.code }));
  actOn(l);
}
/** Listens to every shared list saved on this phone (family side). Call at start and after a new one. */
export function watchFamily() {
  for (const l of myLists().filter(isFamily)) {
    const code = l.follow.code; if (chans[code] || l.gone) continue;
    chans[code] = sb.channel('wh-list-' + code).on('broadcast', { event: 'list' }, ({ payload }) => onList(payload))
      .subscribe((st) => { if (st === 'SUBSCRIBED') refreshFamily(code); });
  }
}
export function unwatchFamily(code) { if (chans[code]) { sb.removeChannel(chans[code]); delete chans[code]; } }
export async function refreshFamily(code) {
  const codes = code ? [code] : myLists().filter((x) => isFamily(x) && !x.gone).map((x) => x.follow.code);
  for (const c of codes) {
    const { data, error } = await sb.rpc('wh_list_get', { p_code: c });
    if (error) continue;
    onList(data || { code: c, deleted: true });
  }
}
/** Makes an editable copy of a family list on this phone. */
export function copyFamily(id) {
  const L = myLists(); const l = L.find((x) => x.id === id); if (!l) return null;
  const nid = Math.random().toString(36).slice(2, 10);
  L.push({ id: nid, name: l.name + ' (' + T('my copy', 'aking kopya') + ')', items: l.items.map((i) => ({ ...i })) });
  saveMyLists(L); return nid;
}
export function removeFamily(id) {
  const l = myLists().find((x) => x.id === id);
  if (l && l.follow) unwatchFamily(l.follow.code);
  saveMyLists(myLists().filter((x) => x.id !== id));
}
