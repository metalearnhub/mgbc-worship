// Public viewer screens: home/search, hymn, live, service day, past Sundays, my line-ups, browse, settings.
import {
  sb, $, $$, esc, debounce, toast, go, fmtDate, fmtTime, manilaToday, addDays, prefs, savePrefs, applyTheme, setScale,
  SCALE_MIN, SCALE_MAX, data, bookShort, bookName, mainNum, numBadges, numBox, hymnTitle, searchHymns, getHymn, hymnBlocks,
  pickLang, cleanLine, blockLabel, needsAmen, tagalogCredit, live, isLiveSnap, subscribe, unsubscribe, onSnapshot, getServiceSnapshot,
  groupItems, statusChip, sectionLabel, myLists, saveMyLists, openSheet, closeSheet, offline, syncOffline, hasRole, svcName, joinRoom, leaveRoom,
} from './core.js?v=23c';
import { listenButton, openPlayer, playingId } from './player.js?v=23c';
import { isFamily, isShared, leadingNow, openShareSheet, pushSoon, lead, setFollowing, copyFamily, removeFamily, refreshFamily, stopSharing } from './family.js?v=23c';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
const spinner = '<div class="spinner" aria-label="Loading"></div>';
const searchIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

/* ---------- shared bits ---------- */
export function resultRow(h, href) {
  const lang = h.language || (h.match === 'himnaryong_filipino' ? 'tl' : prefs.lang);
  const title = hymnTitle(h, lang);
  const other = lang === 'tl' ? h.title_en : h.title_tl;
  const byBook = h.match && !['title', 'text'].includes(h.match) && h.numbers && h.numbers[h.match] ? h.match : null;
  const m = byBook ? { n: h.numbers[byBook], book: byBook } : mainNum(h.numbers, lang);
  const snip = h.snippet && h.match === 'text' ? `<div class="snip">“${esc(cleanLine(h.snippet))}”</div>` : '';
  const viaBook = byBook && byBook !== 'church' ? `<span class="badge gold">${esc(bookName(byBook))}</span>` : '';
  const noLyr = (h.languages || []).length ? '' : `<span class="badge">${T('title only', 'pamagat lang')}</span>`;
  return `<a class="item" href="${href || `#/h/${encodeURIComponent(h.id)}${lang === 'tl' ? '?lang=tl' : ''}`}">
    ${numBox(h.numbers, lang, byBook)}
    <div class="grow"><div class="t1">${esc(title)}</div>${other && other !== title ? `<div class="t2">${esc(other)}</div>` : ''}${snip}
    <div class="badges">${viaBook}${numBadges(h.numbers, m && m.book)}${noLyr}</div></div></a>`;
}

function lineupList(snap, opts = {}) {
  const groups = groupItems(snap);
  if (!groups.length) return `<p class="muted">${T('No hymns listed yet.', 'Wala pang nakalistang himno.')}</p>`;
  return groups.map((g) => `
    <div class="sec-h"><b>${esc(sectionLabel(g.key, g.label))}</b><span>${esc(fmtTime(g.starts_at))}${g.leader_name ? ' · ' + esc(g.leader_name) : ''}</span></div>
    <div class="list">${g.items.map((i) => {
      if (i.kind !== 'hymn' || !i.hymn_id) return `<div class="item"><span class="num none">${esc(i.kind === 'scripture' ? '📖' : '•')}</span><div class="grow"><div class="t1">${esc(i.scripture_ref || i.title || i.ref_text || '')}</div></div>${statusChip(i.status)}</div>`;
      const lang = i.language || 'en';
      const href = `#/h/${encodeURIComponent(i.hymn_id)}?lang=${lang}&svc=${encodeURIComponent(snap.service.slug)}&item=${i.id}`;
      return `<a class="item" href="${opts.liveLinks && i.status === 'current' ? '#/live' : href}">${numBox(i.numbers, lang)}
        <div class="grow"><div class="t1">${esc(hymnTitle({ title_en: i.title_en, title_tl: i.title_tl, title: i.title }, lang))}</div>
        <div class="badges">${numBadges(i.numbers, (mainNum(i.numbers, lang) || {}).book)}</div></div>${statusChip(i.status)}</a>`;
    }).join('')}</div>`).join('');
}

/* ---------- HOME ---------- */
let lastQuery = '', kalebOnly = false, kalebCache = null;
/** Hymns that have a Kaleb Brasee piano video (admins only). */
async function kalebHymns() {
  if (kalebCache && Date.now() - kalebCache.at < 10 * 60e3) return kalebCache;
  let list = [];
  const lib = offline.lib && offline.lib.hymns;
  if (navigator.onLine || !lib) {
    const { data: d, error } = await sb.from('wh_hymns').select('id,title_en,title_tl,numbers,languages,media->piano').not('media->piano', 'is', null).limit(2000);
    if (error) throw error;
    list = d || [];
  } else list = Object.values(lib).filter((h) => h.media && h.media.piano);
  const key = (h) => { const m = mainNum(h.numbers || {}, 'en'); return m ? (m.book === 'church' ? 0 : 1) * 1e5 + (+m.n || 0) : 9e5; };
  const rows = list.map(({ id, title_en, title_tl, numbers, languages }) => ({ id, title_en, title_tl, numbers: numbers || {}, languages: languages || [] }))
    .sort((a, b) => key(a) - key(b) || (a.title_en || '').localeCompare(b.title_en || ''));
  kalebCache = { at: Date.now(), rows, ids: new Set(rows.map((r) => r.id)) };
  return kalebCache;
}
export async function viewHome(main) {
  main.innerHTML = `
    <div id="liveSlot"></div>
    <label class="sr-only" for="q">${T('Search hymns', 'Maghanap ng himno')}</label>
    <div class="search">${searchIcon}<input id="q" type="search" autocomplete="off" enterkeyhint="search"
      placeholder="${T('Hymn number or words', 'Numero o salita ng himno')}" value="${esc(lastQuery)}"></div>
    <div id="filterSlot"></div>
    <div id="results"></div>
    <div id="homeRest"></div>`;
  renderLiveSlot();
  const off = onSnapshot(() => renderLiveSlot());
  const q = $('#q'), res = $('#results'), rest = $('#homeRest');
  let token = 0;
  const drawFilter = () => {
    const slot = $('#filterSlot'); if (!slot) return;
    if (!hasRole('admin')) { slot.innerHTML = ''; if (kalebOnly) { kalebOnly = false; run(); } return; }
    slot.innerHTML = `<div class="fchips"><button class="fchip" id="fKaleb" aria-pressed="${kalebOnly}">🎹 ${T('Kaleb piano', 'Piano ni Kaleb')}</button></div>`;
    $('#fKaleb').onclick = () => { kalebOnly = !kalebOnly; drawFilter(); run(); };
  };
  const run = async () => {
    const v = q.value; lastQuery = v; const my = ++token;
    if (!v.trim() && !kalebOnly) { res.innerHTML = ''; rest.hidden = false; return; }
    rest.hidden = true;
    const isNum = /^#?\d{1,4}$/.test(v.trim());
    if (!isNum) res.innerHTML = spinner;
    try {
      let rows;
      if (kalebOnly) {
        const ks = await kalebHymns();
        rows = v.trim() ? (await searchHymns(v)).filter((r) => ks.ids.has(r.id)) : ks.rows;
      } else rows = await searchHymns(v);
      if (my !== token) return;
      const link = (r) => (kalebOnly ? `#/h/${encodeURIComponent(r.id)}?src=kaleb` : undefined);
      res.innerHTML = rows.length
        ? `<p class="muted small" style="margin:10px 4px">${rows.length} ${T(rows.length === 1 ? 'hymn' : 'hymns', 'himno')}</p><div class="list card" style="padding:4px">${rows.map((r) => resultRow(r, link(r))).join('')}</div>`
        : `<p class="muted" style="margin:16px 4px">${T('Nothing found. Try other words or a number.', 'Walang nahanap. Subukan ang ibang salita o numero.')}</p>`;
    } catch (e) { if (my === token) res.innerHTML = `<p class="err">${T('Search is not working right now.', 'Hindi gumagana ang paghahanap ngayon.')}</p>`; }
  };
  const runSoon = debounce(run, 220);
  q.addEventListener('input', () => (/^#?\d{1,4}$/.test(q.value.trim()) || !q.value.trim() ? run() : runSoon()));
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { run(); q.blur(); } });
  drawFilter();
  if (lastQuery || kalebOnly) run();
  renderHomeRest(rest);
  document.addEventListener('auth', drawFilter);
  return () => { off(); document.removeEventListener('auth', drawFilter); };
}

function renderLiveSlot() {
  const slot = $('#liveSlot'); if (!slot) return;
  const s = live.snap;
  if (!s) { slot.innerHTML = ''; return; }
  const cur = (s.items || []).find((i) => i.id === (s.live && s.live.item_id)) || (s.items || []).find((i) => i.status === 'current');
  slot.innerHTML = `<a class="card live-card item" href="#/live" style="display:flex">
    <div class="grow"><span class="live-tag"><i class="dot"></i> LIVE · ${esc(svcName(s.service))}</span>
    <div class="t1" style="font-size:1.1rem;margin-top:4px">${cur ? esc(hymnTitle(cur, cur.language)) : T('The service is starting', 'Nagsisimula na ang pagsamba')}</div>
    <div class="t2">${T('Tap to follow along', 'Pindutin para sumabay')}</div></div><span class="btn sm primary">${T('Open', 'Buksan')}</span></a>`;
}

async function renderHomeRest(rest) {
  rest.innerHTML = `<div id="nextDay">${spinner}</div>
    <div class="tiles">
      <a class="tile" href="#/past"><i>↺</i><b>${T('Past Sundays', 'Mga nakaraang Linggo')}</b><span>${T('Hymns sung before', 'Mga inawit na')}</span></a>
      <a class="tile" href="#/mine"><i>☰</i><b>${T('My line-ups', 'Aking line-up')}</b><span>${T('For singing at home', 'Pang-awit sa bahay')}</span></a>
      <a class="tile" href="#/books"><i>#</i><b>${T('Browse by number', 'Hanapin sa numero')}</b><span>${data.index.length || ''} ${T('hymns', 'himno')}</span></a>
    </div>`;
  const nd = $('#nextDay', rest);
  try {
    const today = manilaToday();
    const { data: list, error } = await sb.rpc('wh_services_list', { p_from: today, p_to: addDays(today, 60), p_limit: 10 });
    if (error) throw error;
    const next = (list || []).filter((x) => x.status !== 'ended').sort((a, b) => a.service_date.localeCompare(b.service_date))[0];
    if (!next) { nd.innerHTML = ''; return; }
    const snap = await getServiceSnapshot(next.slug);
    if (!snap) { nd.innerHTML = ''; return; }
    const isToday = next.service_date === today;
    nd.innerHTML = `<div class="card"><div class="row"><div class="grow"><div class="muted small">${isToday ? T('Today', 'Ngayon') : T('Coming up', 'Susunod')}</div>
      <h2 style="margin:2px 0 0">${esc(fmtDate(next.service_date))}</h2></div><a class="btn sm" href="#/s/${encodeURIComponent(next.slug)}">${T('Open', 'Buksan')}</a></div>
      ${lineupList(snap)}</div>`;
  } catch { nd.innerHTML = ''; }
}

/* ---------- HYMN ---------- */
export function renderHymnHTML(h, lang, opts = {}) {
  const blocks = hymnBlocks(h, lang);
  const title = hymnTitle(h, lang);
  const other = lang === 'tl' ? h.title_en : h.title_tl;
  const langs = h.languages || [];
  const langSwitch = langs.length > 1 ? `<div class="seg" role="group" aria-label="${T('Language', 'Wika')}">${langs.map((l) =>
    `<button data-lang="${l}" aria-pressed="${l === lang}">${l === 'tl' ? 'Tagalog' : 'English'}</button>`).join('')}</div>` : '';
  const amen = needsAmen(blocks);
  const body = blocks.length ? blocks.map((b, i) => `
    <div class="block ${esc(b.type)}${opts.cur === i ? ' cur' : ''}" data-i="${i}" id="b${i}">
      <span class="lbl">${esc(blockLabel(b, lang))}</span>
      ${b.lines.map((l, li) => `<span class="ln${opts.cur === i && opts.line === li ? ' curline' : ''}">${esc(cleanLine(l))}</span>`).join('')}
      ${amen && i === blocks.length - 1 ? '<span class="ln amen">Amen</span>' : ''}
    </div>`).join('')
    : `<div class="nolyrics">${T('The words for this hymn are not in the app yet.', 'Wala pa sa app ang titik ng himnong ito.')}${(h.media && h.media.audio && h.media.audio.length) ? ' ' + T('You can still listen below.', 'Maaari pa ring pakinggan sa ibaba.') : ''}</div>`;
  const m = mainNum(h.numbers, lang);
  const credits = [
    h.author && `${T('Words', 'Titik')}: ${h.author}`, h.composer && `${T('Music', 'Musika')}: ${h.composer}`,
    h.tune_name && `${T('Tune', 'Himig')}: ${h.tune_name}${h.meter ? ' (' + h.meter + ')' : ''}`,
    (h.scripture_refs || []).length && `${T('Scripture', 'Kasulatan')}: ${h.scripture_refs.join('; ')}`,
    lang === 'tl' && tagalogCredit(h),
  ].filter(Boolean);
  const audio = ((h.media && h.media.audio) || []).filter((a) => a.format === 'mp3' && !a.unconfirmed);
  const video = ((h.media && h.media.video) || [])[0];
  const media = [
    ...audio.slice(0, 2).map((a) => `<a class="btn sm" target="_blank" rel="noopener" href="https://drive.google.com/file/d/${encodeURIComponent(a.file_id)}/view">▶ ${esc(bookShort(a.book))} ${esc(a.number)} ${a.variant === 'piano' ? T('piano', 'piano') : T('recording', 'awit')}</a>`),
    video ? `<a class="btn sm" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${encodeURIComponent(video.video_id)}">▶ YouTube</a>` : '',
  ].join('');
  return `
    <div class="hymn-head">
      <div class="nums">${m ? `<span class="badge gold">${esc(bookName(m.book))} ${esc(m.n)}</span>` : ''}${numBadges(h.numbers, m && m.book)}</div>
      <h1>${esc(title)}</h1>${other && other !== title ? `<div class="sub">${esc(other)}</div>` : ''}
    </div>
    <div class="tools">${langSwitch}${opts.noAdd ? '' : `<button class="btn sm" id="addMine">＋ ${T('My line-up', 'Aking line-up')}</button>`}${opts.noListen ? '' : listenButton(h)}</div>
    <div class="lyrics" id="lyrics">${body}</div>
    <div class="credits">${credits.map((c) => `<p>${esc(c)}</p>`).join('')}${media ? `<div class="tools">${media}</div>` : ''}</div>`;
}

export async function viewHymn(main, id, q) {
  main.innerHTML = spinner;
  // Admins read the hymn fresh when online, so new Listen audio shows before the phone's saved copy refreshes.
  const h = (hasRole('admin') && navigator.onLine ? await getHymn(id, true).catch(() => null) : null) || await getHymn(id).catch(() => null);
  if (!h) { main.innerHTML = `<p class="err">${T('Hymn not found.', 'Hindi nahanap ang himno.')}</p><a class="btn" href="#/">${T('Back', 'Bumalik')}</a>`; return; }
  let lang = pickLang(h, q.get('lang'));
  const ctx = await contextNav(q, id);
  const ml = q.get('mine') ? myLists().find((x) => x.id === q.get('mine')) : null;
  // Owner leading "sing together": family phones open this hymn too.
  if (ml && isShared(ml) && ml.share.lead && q.get('i') != null) lead(ml.id, true, +q.get('i'));
  const strip = () => {
    if (ml && isShared(ml) && ml.share.lead) return `<div class="fam-strip"><span class="fam-tag">👪 ${T('Singing together', 'Sabay na umaawit')}</span><span class="grow muted small">${T('Family phones open this hymn too', 'Bubukas din ito sa phone ng pamilya')}</span></div>`;
    const f = ml && isFamily(ml) ? myLists().find((x) => x.id === ml.id) : null;
    if (f && f.follow.on && leadingNow(f.follow.state) && !f.gone) return `<div class="fam-strip"><span class="fam-tag">👪 ${T('Singing together', 'Sabay na umaawit')}</span><span class="grow muted small">${T('Following the list owner', 'Sumasabay sa may-ari')}</span><button class="btn sm" id="famStop">${T('Stop following', 'Huwag sumabay')}</button></div>`;
    return '';
  };
  const draw = () => {
    main.innerHTML = strip() + renderHymnHTML(h, lang) + (ctx ? ctx.html : '');
    const fs = $('#famStop', main); if (fs) fs.onclick = () => { setFollowing(ml.id, false); draw(); toast(T('You stopped following. You can turn it back on in the list.', 'Hindi ka na sumasabay. Puwede itong buksan muli sa listahan.')); };
    $$('[data-lang]', main).forEach((b) => b.onclick = () => { lang = b.dataset.lang; draw(); });
    $('#addMine', main).onclick = () => addToMine({ hymn_id: h.id, title_en: h.title_en, title_tl: h.title_tl, numbers: h.numbers, language: lang });
    wireListen(main, h);
  };
  draw();
  const onPlayer = () => wireListen(main, h);
  document.addEventListener('player', onPlayer); document.addEventListener('auth', draw);
  return () => { document.removeEventListener('player', onPlayer); document.removeEventListener('auth', draw); };
  document.title = `${hymnTitle(h, lang)} · MGBC Hymns`;
}

/** Keeps the admin Listen button in step with the player. */
function wireListen(main, h) {
  const b = $('#listenBtn', main); if (!b) return;
  const fresh = document.createElement('div'); fresh.innerHTML = listenButton(h);
  const nb = fresh.firstElementChild; if (!nb) { b.remove(); return; }
  b.replaceWith(nb);
  nb.onclick = () => { if (playingId() !== h.id) openPlayer(h, new URLSearchParams((location.hash.split('?')[1]) || '').get('src') || undefined); };
}

/** Previous/next when a hymn is opened from a service day or a personal line-up. */
async function contextNav(q, id) {
  let items = [], base = '';
  if (q.get('svc')) {
    const snap = await getServiceSnapshot(q.get('svc')).catch(() => null);
    if (!snap) return null;
    items = groupItems(snap).flatMap((g) => g.items).filter((i) => i.hymn_id).map((i) => ({ id: i.hymn_id, lang: i.language, key: i.id }));
    base = `&svc=${encodeURIComponent(q.get('svc'))}`;
    var back = `#/s/${encodeURIComponent(q.get('svc'))}`;
  } else if (q.get('mine')) {
    const list = myLists().find((l) => l.id === q.get('mine'));
    if (!list) return null;
    items = list.items.map((i, n) => ({ id: i.hymn_id, lang: i.language, key: String(n) }));
    base = `&mine=${encodeURIComponent(list.id)}`;
    var back = `#/mine/${encodeURIComponent(list.id)}`;
  } else return null;
  const k = q.get('item') ?? q.get('i');
  let idx = items.findIndex((x) => x.key === k); if (idx < 0) idx = items.findIndex((x) => x.id === id);
  if (idx < 0) return null;
  const link = (x) => `#/h/${encodeURIComponent(x.id)}?lang=${x.lang || 'en'}${base}&${q.get('svc') ? 'item' : 'i'}=${encodeURIComponent(x.key)}`;
  const prev = items[idx - 1], next = items[idx + 1];
  return { html: `<div class="ctxnav">${prev ? `<a class="btn" href="${link(prev)}">‹ ${T('Previous', 'Nauna')}</a>` : `<a class="btn" href="${back}">‹ ${T('List', 'Listahan')}</a>`}
    <span class="btn" style="flex:0 0 auto;pointer-events:none">${idx + 1} / ${items.length}</span>
    ${next ? `<a class="btn" href="${link(next)}">${T('Next', 'Susunod')} ›</a>` : `<a class="btn" href="${back}">${T('List', 'Listahan')} ›</a>`}</div>` };
}

/* ---------- LIVE ---------- */
let liveDrawn = null; // {itemId, lang}
export async function viewLive(main) {
  liveDrawn = null;
  live.following = true;
  const draw = async () => {
    const s = live.snap;
    if (!s) {
      main.innerHTML = `<div class="card center"><p class="t1">${T('No service is live right now.', 'Walang live na pagsamba ngayon.')}</p>
        <p class="muted">${T('When the service starts, the hymn being sung opens here by itself.', 'Pagsimula ng pagsamba, kusang bubukas dito ang inaawit na himno.')}</p>
        <a class="btn" href="#/">${T('Back to hymns', 'Bumalik sa mga himno')}</a></div>`;
      liveDrawn = null; return;
    }
    const L = s.live || {};
    const item = (s.items || []).find((i) => i.id === L.item_id);
    const lang = L.language || (item && item.language) || 'en';
    if (item && item.hymn_id && liveDrawn && liveDrawn.itemId === item.id && liveDrawn.lang === lang) { highlight(L); return; }
    liveDrawn = { itemId: item && item.id, lang };
    const head = `<div class="live-strip"><span class="live-tag"><i class="dot"></i> LIVE</span>
      <span class="grow">${esc(item ? (item.kind === 'hymn' ? hymnTitle(item, lang) : (item.scripture_ref || item.title)) : svcName(s.service))}</span>${L.blank ? `<span class="muted small">${T('screen cleared', 'blangko')}</span>` : ''}</div>`;
    let body = '';
    const anySung = (s.items || []).some((i) => i.status === 'done');
    if (!item) body = anySung
      ? `<div class="card"><p class="t1">${T('No hymn is being sung right now.', 'Walang inaawit na himno ngayon.')}</p><p class="muted">${T('The next hymn opens here when it is shown.', 'Bubukas dito ang susunod na himno kapag ipinakita na.')}</p></div>`
      : `<div class="card"><p class="t1">${T('The service is starting.', 'Nagsisimula na ang pagsamba.')}</p><p class="muted">${T('The first hymn opens here when it is shown.', 'Bubukas dito ang unang himno kapag ipinakita na.')}</p></div>`;
    else if (item.kind === 'hymn' && item.hymn_id) {
      const h = await getHymn(item.hymn_id).catch(() => null);
      if (live.snap !== s) { liveDrawn = null; return draw(); } // changed while loading
      body = h ? renderHymnHTML(h, pickLang(h, lang), { cur: L.blank ? -1 : L.order_index, line: L.line_index, noAdd: false, noListen: true }) : `<p class="t1">${esc(item.title)}</p>`;
      main.innerHTML = head + body + `<h2>${s.service.private ? T('Line-up', 'Line-up') : T('Today’s line-up', 'Line-up ngayon')}</h2><div class="card">${lineupList(s, { liveLinks: true })}</div>`;
      $$('[data-lang]', main).forEach((b) => b.onclick = () => { live.following = false; go(`#/h/${encodeURIComponent(h.id)}?lang=${b.dataset.lang}`); });
      const am = $('#addMine', main); if (am && h) am.onclick = () => addToMine({ hymn_id: h.id, title_en: h.title_en, title_tl: h.title_tl, numbers: h.numbers, language: lang });
      highlight(L, true); return;
    } else body = `<div class="card"><div class="lyrics"><div class="block cur"><span class="ln">${esc(item.scripture_ref || item.title || '')}</span></div></div></div>`;
    main.innerHTML = head + body + `<h2>${s.service.private ? T('Line-up', 'Line-up') : T('Today’s line-up', 'Line-up ngayon')}</h2><div class="card">${lineupList(s, { liveLinks: true })}</div>`;
  };
  await draw();
  const off = onSnapshot(() => { if (location.hash.startsWith('#/live')) draw(); });
  const onAdmin = () => draw(); document.addEventListener('admin-changed', onAdmin);
  // Any scroll the user starts themselves stops following.
  const stop = (e) => { if (e.type === 'touchmove' && e.touches && e.touches.length > 1) return; if (live.following) { live.following = false; document.dispatchEvent(new CustomEvent('follow')); } };
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchmove', stop, { passive: true });
  return () => { off(); document.removeEventListener('admin-changed', onAdmin); window.removeEventListener('wheel', stop); window.removeEventListener('touchmove', stop); };
}
function highlight(L, first) {
  $$('#lyrics .block').forEach((b) => {
    const on = !L.blank && +b.dataset.i === L.order_index; b.classList.toggle('cur', on);
    $$('.ln', b).forEach((ln, li) => ln.classList.toggle('curline', on && L.line_index === li));
  });
  if (live.following) {
    const el = document.getElementById('b' + L.order_index);
    if (el && !L.blank) el.scrollIntoView({ behavior: first ? 'auto' : 'smooth', block: 'start' });
    else if (first) window.scrollTo(0, 0);
  }
}
export function backToLive() { live.following = true; liveDrawn = null; go('#/live'); }

/* ---------- SERVICE DAY ---------- */
export async function viewService(main, slug) {
  main.innerHTML = spinner;
  const topic = 'wh-live-' + slug;
  let snap = await getServiceSnapshot(slug).catch(() => null);
  const draw = () => {
    if (!snap) { main.innerHTML = `<p class="err">${T('This day was not found.', 'Hindi nahanap ang araw na ito.')}</p>`; return; }
    const st = snap.service.status, priv = !!snap.service.private;
    const pill = isLiveSnap(snap) ? '<span class="status-pill live">LIVE</span>' : st === 'ended' ? `<span class="status-pill">${T('Done', 'Tapos na')}</span>` : '';
    const room = priv ? (st === 'ended'
      ? `<div class="card"><p class="t1">${T('This gathering has ended.', 'Tapos na ang pagtitipong ito.')}</p><p class="muted">${T('You can still open the hymns below.', 'Mabubuksan pa rin ang mga himno sa ibaba.')}</p></div>`
      : `<div class="card"><p class="t1">🔒 ${T('You are following this gathering.', 'Sinusundan mo ang pagtitipong ito.')}</p><p class="muted">${T('The hymn being sung opens on your phone by itself while the app is open.', 'Kusang bubukas sa phone mo ang inaawit na himno habang bukas ang app.')}</p><button class="btn sm" id="leaveRoom">${T('Stop following', 'Huwag nang sundan')}</button></div>`) : '';
    main.innerHTML = `<div class="row wrap"><h1 class="grow">${esc(svcName(snap.service))}</h1>${pill}</div>
      ${room}
      ${isLiveSnap(snap) ? `<a class="btn primary wide" href="#/live">${priv ? T('Follow along now', 'Sumabay ngayon') : T('Follow the live service', 'Sumabay sa live na pagsamba')}</a>` : ''}
      <div class="card">${lineupList(snap, { liveLinks: isLiveSnap(snap) })}</div>`;
    const lr = $('#leaveRoom', main); if (lr) lr.onclick = () => { leaveRoom(); toast(T('You stopped following this gathering.', 'Hindi mo na sinusundan ang pagtitipon.')); go('#/'); };
  };
  // Opening a private gathering's link joins it: this phone follows it like the church Live.
  if (snap && snap.service.private && snap.service.status !== 'ended') joinRoom(slug);
  draw();
  subscribe(topic, 'slug');
  const off = onSnapshot((s) => { if (s.service.slug === slug) { snap = s; draw(); } });
  return () => { off(); unsubscribe(topic); }; // a joined gathering keeps its own hold on the channel
}

/* ---------- PAST SUNDAYS ---------- */
export async function viewPast(main) {
  main.innerHTML = `<h1>${T('Past Sundays', 'Mga nakaraang Linggo')}</h1>${spinner}`;
  const { data: list, error } = await sb.rpc('wh_services_list', { p_from: null, p_to: manilaToday(), p_limit: 100 });
  if (error) { main.innerHTML += `<p class="err">${T('Could not load the list.', 'Hindi ma-load ang listahan.')}</p>`; return; }
  const today = manilaToday();
  const past = (list || []).filter((x) => x.service_date < today || x.status === 'ended');
  main.innerHTML = `<h1>${T('Past Sundays', 'Mga nakaraang Linggo')}</h1>` + (past.length ? past.map((d) => `
    <a class="card item" style="display:block" href="#/s/${encodeURIComponent(d.slug)}">
      <div class="t1">${esc(fmtDate(d.service_date))}</div>
      ${(d.sections || []).map((s) => `<div class="t2"><b>${esc(sectionLabel(s.key, s.label))}</b>${s.leader_name ? ' · ' + esc(s.leader_name) : ''}: ${s.hymns.map((x) => esc((x.church_no ? x.church_no + ' ' : '') + (x.title || ''))).join(', ')}</div>`).join('')}
    </a>`).join('') : `<p class="muted">${T('No past line-ups yet.', 'Wala pang nakaraang line-up.')}</p>`);
}

/* ---------- MY LINE-UPS ---------- */
function newId() { return Math.random().toString(36).slice(2, 10); }
export function addToMine(entry) {
  const lists = myLists().filter((l) => !isFamily(l));
  openSheet(`<h2>${T('Add to my line-up', 'Idagdag sa aking line-up')}</h2>
    <p class="muted small">${T('Saved on this phone. A list you shared with family changes on their phones too.', 'Naka-save sa phone na ito. Ang listahang ibinahagi sa pamilya ay magbabago rin sa kanilang phone.')}</p>
    <div class="list">${lists.map((l) => `<button class="item" data-id="${esc(l.id)}"><span class="num">${l.items.length}</span><div class="grow t1">${esc(l.name)}</div></button>`).join('')}</div>
    <label class="f" for="nl">${T('New line-up', 'Bagong line-up')}</label>
    <div class="row"><input id="nl" type="text" placeholder="${T('e.g. Family devotion', 'hal. Debosyon ng pamilya')}"><button class="btn primary" id="mk">${T('Add', 'Idagdag')}</button></div>
    <button class="btn wide" style="margin-top:14px" id="cx">${T('Cancel', 'Kanselahin')}</button>`, (s) => {
    const put = (id) => { const L = myLists(); const l = L.find((x) => x.id === id); l.items.push(entry); saveMyLists(L); pushSoon(); closeSheet(); toast(T('Added to ', 'Naidagdag sa ') + l.name); };
    $$('[data-id]', s).forEach((b) => b.onclick = () => put(b.dataset.id));
    $('#mk', s).onclick = () => { const name = $('#nl', s).value.trim() || T('My line-up', 'Aking line-up'); const L = myLists(); const id = newId(); L.push({ id, name, items: [] }); saveMyLists(L); put(id); };
    $('#cx', s).onclick = closeSheet;
  });
}
export function viewMine(main, id) {
  const lists = myLists();
  if (!id) {
    const row = (l) => `<a class="item" href="#/mine/${esc(l.id)}"><span class="num">${l.items.length}</span><div class="grow"><div class="t1">${esc(l.name)}</div>${isFamily(l) ? `<div class="t2">👪 ${T('Shared with you', 'Ibinahagi sa iyo')}${leadingNow(l.follow.state) && !l.gone ? ' · ' + T('singing now', 'umaawit ngayon') : ''}</div>` : isShared(l) ? `<div class="t2">👪 ${T('Shared with family', 'Ibinahagi sa pamilya')}</div>` : ''}</div></a>`;
    const own = lists.filter((l) => !isFamily(l)), fam = lists.filter(isFamily);
    main.innerHTML = `<h1>${T('My line-ups', 'Aking line-up')}</h1>
      <p class="muted">${T('Make your own list of hymns for home or practice. It stays on this phone unless you share it with family.', 'Gumawa ng sariling listahan ng himno para sa bahay o ensayo. Nasa phone na ito lamang, maliban kung ibabahagi mo sa pamilya.')}</p>
      <div class="list card" style="padding:4px">${own.map(row).join('') || `<p class="muted" style="padding:10px">${T('No line-ups yet.', 'Wala pang line-up.')}</p>`}</div>
      <label class="f" for="nl">${T('New line-up', 'Bagong line-up')}</label>
      <div class="row"><input id="nl" type="text" placeholder="${T('e.g. Family devotion', 'hal. Debosyon ng pamilya')}"><button class="btn primary" id="mk">${T('Make', 'Gumawa')}</button></div>
      ${fam.length ? `<h2>${T('Shared with me', 'Ibinahagi sa akin')}</h2><div class="list card" style="padding:4px">${fam.map(row).join('')}</div>` : ''}`;
    $('#mk').onclick = () => { const L = myLists(); const nid = newId(); L.push({ id: nid, name: $('#nl').value.trim() || T('My line-up', 'Aking line-up'), items: [] }); saveMyLists(L); go('#/mine/' + nid); };
    const onFam = () => viewMine(main); document.addEventListener('family', onFam);
    return () => document.removeEventListener('family', onFam);
  }
  let l = lists.find((x) => x.id === id);
  if (!l) { go('#/mine'); return; }
  const hymnRow = (it, n, tools) => `
        <div class="pick"><a class="row grow" style="text-decoration:none;color:inherit" href="#/h/${encodeURIComponent(it.hymn_id)}?lang=${it.language || 'en'}&mine=${esc(l.id)}&i=${n}">
          ${numBox(it.numbers, it.language)}<span class="t1 grow">${esc(hymnTitle(it, it.language))}</span></a>${tools}</div>`;

  /* --- a list someone shared with this phone: read-only, follows along --- */
  if (isFamily(l)) {
    const drawF = () => {
      l = myLists().find((x) => x.id === id); if (!l) { go('#/mine'); return; }
      const f = l.follow, now = leadingNow(f.state) && !l.gone;
      const cur = now && f.state.i != null ? l.items[f.state.i] : null;
      main.innerHTML = `<h1>${esc(l.name)}</h1>
        <p class="muted small">👪 ${l.gone ? T('The owner stopped sharing this list. Your copy stays here but no longer changes.', 'Itinigil na ng may-ari ang pagbabahagi. Nandito pa rin ang kopya mo pero hindi na magbabago.') : T('Shared with you. It changes here when the owner changes it.', 'Ibinahagi sa iyo. Nagbabago ito rito kapag binago ng may-ari.')}</p>
        ${l.gone ? '' : `<div class="card">
          ${now ? `<div class="row" style="gap:10px"><span class="fam-tag">👪 ${T('Singing together now', 'Sabay na umaawit ngayon')}</span></div>
            ${cur ? `<p style="margin:6px 0">${T('Now', 'Ngayon')}: <b>${esc(hymnTitle(cur, cur.language))}</b></p><a class="btn primary wide" href="#/h/${encodeURIComponent(cur.hymn_id)}?lang=${cur.language || 'en'}&mine=${esc(l.id)}&i=${f.state.i}">${T('Open this hymn', 'Buksan ang himno')}</a>` : `<p class="muted" style="margin:6px 0">${T('The first hymn opens here when the owner opens it.', 'Bubukas dito ang unang himno kapag binuksan ng may-ari.')}</p>`}` : ''}
          <label class="toggle" style="${now ? '' : 'border-top:0;padding-top:0'}"><span><b>${T('Follow along', 'Sumabay')}</b><br><span class="muted small">${T('When the owner leads the singing, the hymn they open opens on this phone too.', 'Kapag nangunguna sa pag-awit ang may-ari, bubukas din dito ang himnong binuksan nila.')}</span></span><input type="checkbox" id="fo" ${f.on ? 'checked' : ''}></label></div>`}
        <div class="card" style="padding:6px 10px">${l.items.map((it, n) => hymnRow(it, n, cur && n === f.state.i ? `<span class="chip now">${T('Now', 'Ngayon')}</span>` : '')).join('') || `<p class="muted">${T('The list is empty for now.', 'Wala pang laman ang listahan.')}</p>`}</div>
        <div class="row wrap" style="margin-top:22px"><button class="btn grow" id="cpy">${T('Make my own copy', 'Gumawa ng sariling kopya')}</button><button class="btn danger grow" id="rmf">${T('Remove from my line-ups', 'Alisin sa aking line-up')}</button></div>`;
      const fo = $('#fo'); if (fo) fo.onchange = (e) => { setFollowing(id, e.target.checked); drawF(); };
      $('#cpy').onclick = () => { const nid = copyFamily(id); if (nid) { toast(T('Copy made. You can change it.', 'Nagawa ang kopya. Puwede mo itong baguhin.')); go('#/mine/' + nid); } };
      $('#rmf').onclick = () => { if (confirm(T('Remove this shared list from this phone?', 'Alisin ang listahang ito sa phone na ito?'))) { removeFamily(id); go('#/mine'); } };
    };
    drawF();
    refreshFamily(l.follow.code);
    const onFam = (e) => { if (e.detail === l.follow.code) drawF(); };
    document.addEventListener('family', onFam);
    return () => document.removeEventListener('family', onFam);
  }

  /* --- the owner's own list --- */
  const save = () => { const L = myLists(); const i = L.findIndex((x) => x.id === id); const keep = L[i]; L[i] = { ...l, share: keep && keep.share }; l = L[i]; saveMyLists(L); pushSoon(); };
  const draw = () => {
    l = myLists().find((x) => x.id === id) || l;
    const sh = l.share;
    main.innerHTML = `<div class="row"><h1 class="grow">${esc(l.name)}</h1><button class="btn sm" id="rn">${T('Rename', 'Palitan ang pangalan')}</button></div>
      <div class="card">${sh ? `
        <div class="row wrap" style="gap:8px"><span class="fam-tag grow">👪 ${T('Shared with family', 'Ibinahagi sa pamilya')}</span><button class="btn sm" id="shr">${T('Link and QR', 'Link at QR')}</button></div>
        <label class="toggle"><span><b>${T('Sing together', 'Sabay na umawit')}</b><br><span class="muted small">${T('When you open a hymn from this list, it opens on your family’s phones too.', 'Kapag nagbukas ka ng himno mula sa listahang ito, bubukas din ito sa phone ng pamilya.')}</span></span><input type="checkbox" id="ld" ${sh.lead ? 'checked' : ''}></label>`
        : `<p style="margin:0 0 8px">${T('Share this list so your family can sing from it on their own phones.', 'Ibahagi ang listahang ito para makaawit ang pamilya mula sa kanilang sariling phone.')}</p>
        <button class="btn primary wide" id="shr">👪 ${T('Share with family', 'Ibahagi sa pamilya')}</button>`}</div>
      <div class="card" style="padding:6px 10px">${l.items.map((it, n) => hymnRow(it, n, `
          <button class="mini" data-up="${n}" aria-label="${T('Move up', 'Iakyat')}">↑</button><button class="mini" data-dn="${n}" aria-label="${T('Move down', 'Ibaba')}">↓</button><button class="mini" data-rm="${n}" aria-label="${T('Remove', 'Alisin')}">✕</button>`)).join('') || `<p class="muted">${T('Empty. Open any hymn and tap “＋ My line-up”.', 'Wala pang laman. Magbukas ng himno at pindutin ang “＋ Aking line-up”.')}</p>`}</div>
      <label class="f" for="aq">${T('Add a hymn', 'Magdagdag ng himno')}</label>
      <div class="search">${searchIcon}<input id="aq" type="search" placeholder="${T('Number or words', 'Numero o salita')}"></div><div id="ar"></div>
      <div class="row" style="margin-top:22px"><button class="btn danger" id="del">${T('Delete this line-up', 'Burahin ang line-up')}</button></div>`;
    $('#shr').onclick = () => openShareSheet(id, draw).then(draw);
    const ld = $('#ld'); if (ld) ld.onchange = async (e) => {
      await lead(id, e.target.checked, null); draw();
      toast(e.target.checked ? T('Open a hymn from this list and it opens on their phones too.', 'Magbukas ng himno mula rito at bubukas din ito sa kanilang phone.') : T('Sing together is off.', 'Naka-off ang sabay na pag-awit.'));
    };
    $$('[data-up]').forEach((b) => b.onclick = () => { const n = +b.dataset.up; if (n > 0) { [l.items[n - 1], l.items[n]] = [l.items[n], l.items[n - 1]]; save(); draw(); } });
    $$('[data-dn]').forEach((b) => b.onclick = () => { const n = +b.dataset.dn; if (n < l.items.length - 1) { [l.items[n + 1], l.items[n]] = [l.items[n], l.items[n + 1]]; save(); draw(); } });
    $$('[data-rm]').forEach((b) => b.onclick = () => { l.items.splice(+b.dataset.rm, 1); save(); draw(); });
    $('#rn').onclick = () => { const v = prompt(T('Name', 'Pangalan'), l.name); if (v && v.trim()) { l.name = v.trim(); save(); draw(); } };
    $('#del').onclick = async () => {
      if (!confirm(l.share ? T('Delete this line-up? It also stops sharing with your family.', 'Burahin ang line-up? Titigil din ang pagbabahagi sa pamilya.') : T('Delete this line-up?', 'Burahin ang line-up na ito?'))) return;
      if (l.share) await stopSharing(id).catch(() => {});
      saveMyLists(myLists().filter((x) => x.id !== id)); go('#/mine');
    };
    const aq = $('#aq'), ar = $('#ar');
    aq.oninput = debounce(async () => {
      const rows = aq.value.trim() ? await searchHymns(aq.value).catch(() => []) : [];
      ar.innerHTML = rows.length ? `<div class="results">${rows.slice(0, 20).map((r) => `<button class="item" data-add="${esc(r.id)}" data-l="${r.match === 'himnaryong_filipino' ? 'tl' : ''}">${numBox(r.numbers, r.match === 'himnaryong_filipino' ? 'tl' : prefs.lang)}<div class="grow t1">${esc(hymnTitle(r, r.match === 'himnaryong_filipino' ? 'tl' : prefs.lang))}</div><span class="badge gold">＋</span></button>`).join('')}</div>` : '';
      $$('[data-add]', ar).forEach((b) => b.onclick = () => {
        const r = rows.find((x) => x.id === b.dataset.add);
        const lang = b.dataset.l || ((r.languages || []).includes(prefs.lang) ? prefs.lang : (r.languages || [])[0] || 'en');
        l.items.push({ hymn_id: r.id, title_en: r.title_en, title_tl: r.title_tl, numbers: r.numbers, language: lang }); save(); draw(); toast(T('Added', 'Naidagdag'));
      });
    }, 220);
  };
  draw();
}

/* ---------- BROWSE BY NUMBER ---------- */
export function viewBooks(main, q) {
  const key = q.get('b') || 'church';
  const rows = data.index.filter((h) => h.numbers && h.numbers[key]).sort((a, b) => a.numbers[key] - b.numbers[key]);
  const lang = (data.books.find((b) => b.key === key) || {}).language === 'tl' ? 'tl' : prefs.lang;
  main.innerHTML = `<h1>${T('Browse by number', 'Hanapin sa numero')}</h1>
    <div class="tabs" role="group">${data.books.map((b) => `<button data-b="${esc(b.key)}" aria-pressed="${b.key === key}">${esc(b.name)}</button>`).join('')}</div>
    <p class="muted small">${rows.length} ${T('hymns', 'himno')}</p>
    <div class="list card" style="padding:4px">${rows.map((h) => `<a class="item" href="#/h/${encodeURIComponent(h.id)}${lang === 'tl' ? '?lang=tl' : ''}">
      <span class="num">${esc(h.numbers[key])}</span><div class="grow"><div class="t1">${esc(hymnTitle(h, lang))}</div>
      ${(h.languages || []).length ? '' : `<div class="t2">${T('title only', 'pamagat lang')}</div>`}</div></a>`).join('')}</div>`;
  $$('[data-b]', main).forEach((b) => b.onclick = () => go('#/books?b=' + b.dataset.b));
}

/* ---------- SETTINGS ---------- */
function offlineCard() {
  const when = offline.at ? new Date(offline.at).toLocaleString(prefs.lang === 'tl' ? 'fil-PH' : 'en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return `<div class="f" style="margin-top:0">${T('Offline hymns', 'Mga himno kahit walang internet')}</div>
    <p style="margin:4px 0">${offline.syncing ? T('Saving all hymns on this phone…', 'Sine-save ang lahat ng himno sa phone na ito…')
      : offline.count ? `${offline.count} ${T('hymns saved on this phone. Updated', 'himno ang naka-save sa phone na ito. Na-update noong')} ${esc(when)}.`
      : T('Not saved yet. Connect to the internet and the hymns will save by themselves.', 'Hindi pa naka-save. Kumonekta sa internet at kusang mase-save ang mga himno.')}</p>
    <p class="muted small" style="margin:0 0 8px">${T('Reading, number lookup and word search work with no signal. The live service, past Sundays and audio need internet.', 'Gumagana ang pagbasa, paghanap ng numero at salita kahit walang signal. Kailangan ng internet ang live, nakaraang Linggo at audio.')}</p>
    ${offline.error && !offline.syncing ? `<p class="err small">${esc(offline.error)}</p>` : ''}
    <button class="btn sm" id="offNow" ${offline.syncing || !navigator.onLine ? 'disabled' : ''}>${T('Update now', 'I-update ngayon')}</button>`;
}
export function viewSettings(main) {
  const draw = () => {
    main.innerHTML = `<h1>${T('Text size and theme', 'Laki ng letra at tema')}</h1>
    <div class="card">
      <label class="f" for="sz">${T('Text size', 'Laki ng letra')}: <span id="szv">${Math.round(prefs.scale * 100)}%</span></label>
      <div class="row"><button class="btn" id="sm" aria-label="${T('Smaller', 'Mas maliit')}">A−</button><input id="sz" type="range" min="${SCALE_MIN}" max="${SCALE_MAX}" step="0.05" value="${prefs.scale}"><button class="btn" id="bg" aria-label="${T('Bigger', 'Mas malaki')}" style="font-size:1.3rem">A+</button></div>
      <p class="muted small">${T('Tip: pinch the words with two fingers to make them bigger or smaller.', 'Tip: ipitin ang mga salita ng dalawang daliri para lumaki o lumiit.')}</p>
      <div class="lyrics" style="margin-top:6px"><div class="block"><span class="lbl">${T('Sample', 'Halimbawa')}</span><span class="ln">Amazing grace, how sweet the sound</span><span class="ln">Biyayang kahanga-hanga!</span></div></div>
    </div>
    <div class="card" id="offCard">${offlineCard()}</div>
    <div class="card">
      <div class="f" style="margin-top:0">${T('Theme', 'Tema')}</div>
      <div class="seg" role="group">${[['dark', T('Dark', 'Madilim')], ['light', T('Light', 'Maliwanag')], ['auto', T('Phone setting', 'Ayon sa phone')]].map(([k, v]) => `<button data-t="${k}" aria-pressed="${prefs.theme === k}">${v}</button>`).join('')}</div>
      <div class="f">${T('Language of the app', 'Wika ng app')}</div>
      <div class="seg" role="group"><button data-l="en" aria-pressed="${prefs.lang === 'en'}">English</button><button data-l="tl" aria-pressed="${prefs.lang === 'tl'}">Tagalog</button></div>
      <label class="toggle"><span><b>${T('Show singing marks (~)', 'Ipakita ang marka sa pag-awit (~)')}</b><br><span class="muted small">${T('Marks for held notes, as on the church slides.', 'Mga marka ng hinahabang nota, gaya sa slides ng simbahan.')}</span></span><input type="checkbox" id="mk" ${prefs.marks ? 'checked' : ''}></label>
    </div>`;
    $('#sz').oninput = (e) => { setScale(+e.target.value); $('#szv').textContent = Math.round(prefs.scale * 100) + '%'; };
    $('#sm').onclick = () => { setScale(prefs.scale - 0.1); draw(); };
    $('#bg').onclick = () => { setScale(prefs.scale + 0.1); draw(); };
    $$('[data-t]').forEach((b) => b.onclick = () => { prefs.theme = b.dataset.t; savePrefs(); applyTheme(); draw(); });
    $$('[data-l]').forEach((b) => b.onclick = () => { prefs.lang = b.dataset.l; savePrefs(); document.dispatchEvent(new CustomEvent('lang')); draw(); });
    const on = $('#offNow'); if (on) on.onclick = () => syncOffline(true);
    $('#mk').onchange = (e) => { prefs.marks = e.target.checked; savePrefs(); };
  };
  draw();
  const onSync = () => { const c = $('#offCard'); if (c) { c.innerHTML = offlineCard(); const b = $('#offNow'); if (b) b.onclick = () => syncOffline(true); } };
  document.addEventListener('offline-synced', onSync);
  return () => document.removeEventListener('offline-synced', onSync);
}
