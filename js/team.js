// Worship team screens: sign in, worship leader picker (+ line-up image), presenter, projector screen, admin.
import {
  sb, $, $$, esc, debounce, toast, go, fmtDate, fmtTime, manilaToday, addDays, weekday, prefs, data, bookShort, bookName,
  mainNum, numBadges, numBox, hymnTitle, searchHymns, getHymn, forgetHymn, hymnBlocks, pickLang, cleanLine, blockLabel, needsAmen,
  auth, hasRole, refreshMe, subscribe, unsubscribe, onSnapshot, getServiceSnapshot, groupItems, statusChip, sectionLabel,
  loadBasics, isLiveSnap, loadSettings, watchSettings, saveSetting, fmtShortDate, myLists, openSheet, closeSheet,
} from './core.js?v=23c';
import { openPlayer, closePlayer, playingId, sourcesOf } from './player.js?v=23c';

const T = (en, tl) => (prefs.lang === 'tl' ? tl : en);
const spinner = '<div class="spinner" aria-label="Loading"></div>';
const appUrl = () => location.origin + location.pathname;

function needRole(main, roles, what) {
  if (!auth.ready) { main.innerHTML = spinner; return false; }
  if (!auth.session) {
    main.innerHTML = `<div class="card center"><p class="t1">${esc(what)} ${T('is for the worship team.', 'ay para sa worship team.')}</p>
      <a class="btn primary" href="#/signin?next=${encodeURIComponent(location.hash)}">${T('Sign in', 'Mag-sign in')}</a></div>`;
    return false;
  }
  if (!hasRole(...roles)) {
    main.innerHTML = `<div class="card center"><p class="t1">${T('Your account is not on the worship team yet.', 'Wala pa sa worship team ang account mo.')}</p>
      <p class="muted">${T('Ask the admin to add you.', 'Hilingin sa admin na idagdag ka.')}</p><a class="btn" href="#/signin">${T('My account', 'Aking account')}</a></div>`;
    return false;
  }
  return true;
}

/* ================= SIGN IN ================= */
export async function viewSignin(main, q) {
  const next = q.get('next');
  const draw = () => {
    if (auth.session) {
      const me = auth.me || {};
      const roles = me.roles || [];
      main.innerHTML = `<h1>${T('My account', 'Aking account')}</h1>
        <div class="card"><div class="t1">${esc(me.display_name || me.email || '')}</div><div class="muted small">${esc(me.email || '')}</div>
        ${roles.length ? `<div class="muted small" style="margin-top:4px">${roles.includes('admin') ? T('Change names in Admin › Team.', 'Palitan ang pangalan sa Admin › Team.') : T('Your name on line-ups is set by the admin.', 'Ang admin ang nag-aayos ng pangalan mo sa line-up.')}</div>` : ''}
        <div class="badges" style="margin-top:8px">${roles.map((r) => `<span class="badge gold">${esc(roleName(r))}</span>`).join('') || `<span class="badge">${T('Not on the team yet', 'Wala pa sa team')}</span>`}</div></div>
        ${roles.length ? `<div class="tiles">
          ${roles.includes('leader') || roles.includes('admin') ? `<a class="tile" href="#/leader"><i>✎</i><b>${T('Pick a line-up', 'Pumili ng line-up')}</b><span>${T('Worship leader', 'Worship leader')}</span></a>` : ''}
          ${roles.includes('presenter') || roles.includes('admin') ? `<a class="tile" href="#/present"><i>▶</i><b>${T('Present', 'Mag-present')}</b><span>${T('Run the live screen', 'Patakbuhin ang live')}</span></a>` : ''}
          ${roles.includes('admin') ? `<a class="tile" href="#/admin"><i>⚙</i><b>Admin</b><span>${T('Team, hymns, books', 'Team, himno, aklat')}</span></a>` : ''}
        </div>` : ''}
        ${!roles.length ? (me.no_admin_yet ? `<div class="card"><p class="t1">${T('Set up the app', 'I-set up ang app')}</p>
            <p class="muted">${T('No admin yet. If this is the church owner’s account, become the admin now.', 'Wala pang admin. Kung ito ang account ng may-ari, maging admin ngayon.')}</p>
            <label class="f" for="nm">${T('Your name', 'Pangalan mo')}</label><input id="nm" type="text" value="${esc(me.display_name || '')}">
            <button class="btn primary wide" style="margin-top:12px" id="claim">${T('Become the admin', 'Maging admin')}</button><p id="cmsg"></p></div>` : '')
          + `<div class="card"><p class="t1">${me.requested ? T('Your request was sent.', 'Naipadala na ang hiling mo.') : T('Ask to join the worship team', 'Humiling na sumali sa worship team')}</p>
            <p class="muted small">${T('The admin adds you as a worship leader or presenter.', 'Idadagdag ka ng admin bilang worship leader o presenter.')}</p>
            <label class="f" for="rn">${T('Your name', 'Pangalan mo')}</label><input id="rn" type="text" value="${esc(me.display_name || '')}">
            <div class="checks" style="margin-top:10px"><label><input type="checkbox" value="leader" checked> ${T('Worship leader', 'Worship leader')}</label><label><input type="checkbox" value="presenter"> ${T('Presenter', 'Presenter')}</label></div>
            <button class="btn wide" style="margin-top:12px" id="req">${me.requested ? T('Update my request', 'I-update ang hiling') : T('Send request', 'Ipadala')}</button></div>` : ''}
        <button class="btn wide danger" id="out">${T('Sign out', 'Mag-sign out')}</button>`;
      $('#out').onclick = async () => { await sb.auth.signOut(); await refreshMe(); draw(); };
      const c = $('#claim'); if (c) c.onclick = async () => {
        const { error } = await sb.rpc('wh_claim_admin', { p_name: $('#nm').value });
        if (error) { $('#cmsg').innerHTML = `<span class="err">${esc(error.message)}</span>`; return; }
        await refreshMe(); toast(T('You are now the admin', 'Admin ka na')); draw();
      };
      const r = $('#req'); if (r) r.onclick = async () => {
        const roles = $$('.checks input:checked').map((i) => i.value);
        const { error } = await sb.rpc('wh_request_access', { p_name: $('#rn').value, p_roles: roles });
        if (error) return toast(error.message);
        await refreshMe(); toast(T('Request sent to the admin', 'Naipadala sa admin')); draw();
      };
      return;
    }
    main.innerHTML = `<h1>${T('Worship team sign in', 'Sign in ng worship team')}</h1>
      <p class="muted">${T('Only worship leaders, presenters and the admin need an account. Everyone else can use the hymns without signing in.', 'Ang worship leader, presenter at admin lang ang kailangang may account. Ang iba ay puwedeng gumamit nang hindi nagsa-sign in.')}</p>
      <div class="card">
        <div class="seg" role="group" style="margin-bottom:6px"><button id="tIn" aria-pressed="true">${T('Sign in', 'Mag-sign in')}</button><button id="tUp" aria-pressed="false">${T('New account', 'Bagong account')}</button></div>
        <label class="f" for="em">Email</label><input id="em" type="email" autocomplete="email" inputmode="email">
        <label class="f" for="pw">${T('Password', 'Password')}</label><input id="pw" type="password" autocomplete="current-password" minlength="6">
        <button class="btn primary wide" style="margin-top:14px" id="go">${T('Sign in', 'Mag-sign in')}</button>
        <p id="msg" class="small"></p>
      </div>`;
    let mode = 'in';
    const setMode = (m) => { mode = m; $('#tIn').setAttribute('aria-pressed', m === 'in'); $('#tUp').setAttribute('aria-pressed', m === 'up');
      $('#go').textContent = m === 'in' ? T('Sign in', 'Mag-sign in') : T('Create account', 'Gumawa ng account'); $('#pw').autocomplete = m === 'in' ? 'current-password' : 'new-password'; };
    $('#tIn').onclick = () => setMode('in'); $('#tUp').onclick = () => setMode('up');
    $('#go').onclick = async () => {
      const email = $('#em').value.trim(), password = $('#pw').value, msg = $('#msg');
      if (!email || password.length < 6) { msg.innerHTML = `<span class="err">${T('Enter your email and a password of at least 6 characters.', 'Ilagay ang email at password na hindi bababa sa 6 na titik.')}</span>`; return; }
      $('#go').disabled = true; msg.textContent = '';
      try {
        if (mode === 'in') {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
          await refreshMe(); if (next) go(next); else draw();
        } else {
          const { data: d, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: appUrl() + '#/signin' } });
          if (error) throw error;
          if (d.session) { await refreshMe(); draw(); }
          else msg.innerHTML = `<span class="okmsg">${T('Check your email and tap the confirmation link. If that link opens a page that does not load, that is fine: your account is confirmed. Come back here and sign in.', 'Tingnan ang email mo at pindutin ang confirmation link. Kung hindi bumukas nang maayos ang page, ayos lang: kumpirmado na ang account mo. Bumalik dito at mag-sign in.')}</span>`;
        }
      } catch (e) { msg.innerHTML = `<span class="err">${esc(friendlyAuth(e.message))}</span>`; }
      const g = $('#go'); if (g) g.disabled = false;
    };
  };
  draw();
  const h = () => draw(); document.addEventListener('auth', h);
  return () => document.removeEventListener('auth', h);
}
function friendlyAuth(m) {
  if (/invalid login/i.test(m)) return T('Wrong email or password.', 'Mali ang email o password.');
  if (/not confirmed/i.test(m)) return T('Please confirm your email first. Check your inbox for the link.', 'Kumpirmahin muna ang email mo. Hanapin ang link sa inbox.');
  return m;
}
export function roleName(r) { return { admin: 'Admin', leader: T('Worship leader', 'Worship leader'), presenter: 'Presenter' }[r] || r; }

/* ================= WORSHIP LEADER PICKER ================= */
function nextSundays(n = 8) {
  const today = manilaToday(); const wd = weekday(today);
  let first = addDays(today, wd === 0 ? 0 : 7 - wd);
  return Array.from({ length: n }, (_, i) => addDays(first, i * 7));
}
export function sectionPart(key) {
  const l = data.lsec.find((x) => x.key === key);
  return (l && l.part) || (key === 'afternoon' ? 'pm' : 'am');
}
export function sundayLink(slug) { return `${appUrl()}#/s/${encodeURIComponent(slug)}`; }

export async function viewLeader(main, q) {
  if (!needRole(main, ['leader', 'admin'], T('The line-up picker', 'Ang pagpili ng line-up'))) return;
  let part = q.get('p') || localStorage.getItem('mgbc.part') || '';
  const partSecs = () => data.lsec.filter((s) => s.active && sectionPart(s.key) === part);
  let date = q.get('d') || nextSundays(1)[0];
  await refreshMe();
  let pick = {}; let dateLang = prefs.lang;
  let loaded = null; let sent = false; let sentMsg = '';
  // The leader's name comes from the team list. The admin can submit for another team member.
  let team = [{ user_id: auth.me.user_id, display_name: auth.me.display_name || auth.me.email }];
  if (hasRole('admin')) { const { data: d } = await sb.rpc('wh_admin_team'); if (d) team = d.team.filter((m) => !m.test && (m.roles || []).some((r) => r === 'leader' || r === 'admin')); }
  let forUser = auth.me.user_id; let typedName = '';
  const isAdmin = hasRole('admin');
  // Each part keeps the name of whoever sent it (AM can be Jerome, PM Dijae).
  let leaderChanged = false;
  const savedLeader = () => partSecs().map((s) => (loaded && (loaded.sections || []).find((x) => x.key === s.key))).find((x) => x && x.status === 'submitted' && x.leader_name);
  const syncLeader = () => {
    leaderChanged = false; typedName = ''; forUser = auth.me.user_id;
    const st = savedLeader(); if (!st || !isAdmin) return;
    const m = !st.leader_typed && team.find((t) => t.display_name === st.leader_name);
    if (m) forUser = m.user_id; else { forUser = '__typed'; typedName = st.leader_name; }
  };
  const leaderName = () => forUser === '__typed' ? typedName.trim() : (((team.find((m) => m.user_id === forUser) || {}).display_name) || auth.me.display_name || '');

  const picksFrom = (snap) => {
    const p = {};
    for (const s of data.lsec.filter((x) => x.active)) {
      const items = ((snap && snap.items) || []).filter((i) => i.section_key === s.key).sort((a, b) => a.position - b.position);
      p[s.key] = items.map((i) => ({ hymn_id: i.hymn_id, title_en: i.title_en, title_tl: i.title_tl, title: i.title, numbers: i.numbers || {}, languages: i.languages || [], language: i.language || 'en', kind: i.kind, scripture_ref: i.scripture_ref }));
    }
    return p;
  };
  const sig = (p) => JSON.stringify(Object.keys(p).sort().map((k) => [k, (p[k] || []).map((x) => (x.hymn_id || x.scripture_ref || '') + ':' + (x.language || ''))]));
  let topic = null;
  const watchDay = (snap) => {
    const sl = snap && snap.service && snap.service.slug; const t = sl ? 'wh-live-' + sl : null;
    if (t === topic) return; if (topic) unsubscribe(topic); topic = t; if (topic) subscribe(topic, 'slug');
  };
  const load = async () => {
    main.innerHTML = spinner;
    const { data: snap } = await sb.rpc('wh_team_snapshot', { p_date: date });
    loaded = snap; pick = picksFrom(snap); sent = false; watchDay(snap); syncLeader();
    draw();
  };
  // Changes from the admin or the other leader show here without a reload.
  // Hymns this leader has picked but not sent yet are kept.
  let redrawPending = false;
  const typingHere = () => { const a = document.activeElement; return a && main.contains(a) && a.matches('input,textarea,select'); };
  const redraw = () => { if (!main.isConnected) return; if (typingHere()) { redrawPending = true; return; } redrawPending = false; draw(); };
  const adopt = (snap) => {
    if (!snap) return;
    const untouched = sig(pick) === sig(picksFrom(loaded));
    loaded = snap; if (untouched) pick = picksFrom(snap);
    if (!leaderChanged) syncLeader();
    redraw();
  };
  const onAdmin = async () => {
    if (isAdmin) { const { data: d } = await sb.rpc('wh_admin_team'); if (d) team = d.team.filter((m) => !m.test && (m.roles || []).some((r) => r === 'leader' || r === 'admin')); }
    else if (auth.me) team = [{ user_id: auth.me.user_id, display_name: auth.me.display_name || auth.me.email }];
    if (!auth.me || !hasRole('leader', 'admin')) { go('#/leader'); return; }
    if (!part) return redraw();
    const { data: snap } = await sb.rpc('wh_team_snapshot', { p_date: date });
    adopt(snap); watchDay(snap);
  };
  document.addEventListener('admin-changed', onAdmin);
  const offSnap = onSnapshot((s) => { if (topic && s.service && topic === 'wh-live-' + s.service.slug) adopt({ ...s, service_id: loaded && loaded.service_id }); });
  const onBlur = () => setTimeout(() => { if (redrawPending && !typingHere()) redraw(); }, 50);
  main.addEventListener('focusout', onBlur);
  const secStatus = (key) => loaded && (loaded.sections || []).find((x) => x.key === key);
  const partLabel = (p) => p === 'pm' ? T('Afternoon (PM)', 'Hapon (PM)') : T('Morning (AM)', 'Umaga (AM)');
  const partSub = (p) => data.lsec.filter((s) => s.active && sectionPart(s.key) === p).map((s) => prefs.lang === 'tl' ? s.label_tl || s.label_en : s.label_en).join(' + ');

  const draw = () => {
    if (!main.isConnected) return; // an older copy of this screen
    if (!part) {
      main.innerHTML = `<h1>${T('Pick the line-up', 'Pumili ng line-up')}</h1>
        <p class="muted">${T('Which part are you leading?', 'Aling bahagi ang pangungunahan mo?')}</p>
        ${['am', 'pm'].map((p) => `<button class="card item" data-part="${p}" style="width:100%;text-align:left;cursor:pointer"><div class="grow"><div class="t1" style="font-size:1.1rem">${partLabel(p)}</div><div class="t2">${esc(partSub(p))}</div></div><span class="badge gold">›</span></button>`).join('')}`;
      $$('[data-part]').forEach((b) => b.onclick = () => { part = b.dataset.part; localStorage.setItem('mgbc.part', part); load(); });
      return;
    }
    const secs = partSecs();
    const sundays = nextSundays(8);
    const anySubmitted = secs.some((s) => (secStatus(s.key) || {}).status === 'submitted');
    main.innerHTML = `<h1>${T('Pick the line-up', 'Pumili ng line-up')}</h1>
      <div class="card"><div class="f" style="margin-top:0">${T('Part you lead', 'Bahaging pangungunahan')}</div>
        <div class="seg" role="group">${['am', 'pm'].map((p) => `<button data-part="${p}" aria-pressed="${p === part}">${partLabel(p)}</button>`).join('')}</div>
        <div class="f">${T('Date', 'Petsa')}</div>
        <div class="datebtns">${sundays.map((d) => `<button data-d="${d}" aria-pressed="${d === date}"><b>${esc(fmtDate(d).replace(/, \d{4}$/, ''))}</b><span>${d.slice(0, 4)}</span></button>`).join('')}</div>
        <label class="btn sm datepick" style="margin-top:10px">📅 ${T('Choose another date', 'Pumili ng ibang petsa')}<input id="od" type="date" value="${date}" aria-label="${T('Choose another date', 'Pumili ng ibang petsa')}"></label>
        <div class="row" style="margin:12px 0 0;align-items:center;gap:8px"><p class="t1 grow" style="margin:0">${esc(partLabel(part))} · ${esc(fmtDate(date))}</p>
          ${secs.some((s) => (pick[s.key] || []).length) ? `<button class="btn sm" id="ctTop" aria-label="${T('Copy line-up as text', 'Kopyahin ang line-up bilang text')}">📋 ${T('Copy text', 'Kopyahin')}</button>` : ''}</div>
      </div>
      <div class="card"><div class="muted small">${T('Worship leader', 'Worship leader')}</div>
        ${isAdmin ? `<label class="sr-only" for="fu">${T('Worship leader', 'Worship leader')}</label><select id="fu">${team.map((m) => `<option value="${esc(m.user_id)}" ${m.user_id === forUser ? 'selected' : ''}>${esc(m.display_name)}${m.user_id === auth.me.user_id ? ' ' + T('(me)', '(ako)') : ''}</option>`).join('')}<option value="__typed" ${forUser === '__typed' ? 'selected' : ''}>✎ ${T('Type a name…', 'Mag-type ng pangalan…')}</option></select>
          ${forUser === '__typed' ? `<input id="tn" type="text" style="margin-top:8px" placeholder="${T('Worship leader name', 'Pangalan ng worship leader')}" value="${esc(typedName)}" aria-label="${T('Worship leader name', 'Pangalan ng worship leader')}">` : ''}
          <p class="muted small" style="margin:6px 0 0">${T('As admin you can pick a team member or type the name of a leader without an account.', 'Bilang admin, puwede kang pumili sa team o mag-type ng pangalan ng leader na walang account.')}</p>`
        : `<div class="t1" style="font-size:1.1rem">${esc(leaderName())}</div>`}
        <p class="muted small" style="margin:6px 0 0">${T('This name shows on the line-up, the presenter screen and the image. The admin sets it in Admin › Team.', 'Ito ang pangalang lalabas sa line-up, presenter at larawan. Ang admin ang nag-aayos nito sa Admin › Team.')}</p></div>
      ${secs.map((s) => {
        const list = pick[s.key] || []; const st = secStatus(s.key);
        const rule = s.min_hymns === s.max_hymns ? `${s.min_hymns}` : `${s.min_hymns}–${s.max_hymns}`;
        return `<div class="card" data-sec="${s.key}">
          <div class="row wrap"><b class="grow" style="color:var(--gold-ink);font-size:1.05rem">${esc(prefs.lang === 'tl' ? s.label_tl || s.label_en : s.label_en)}</b>
          <span class="muted small">${s.default_start ? esc(fmtTime('2026-01-01T' + s.default_start + '+08:00')) + ' · ' : ''}${T('Pick', 'Pumili ng')} ${rule}</span>
          ${st && st.status === 'submitted' ? `<span class="badge gold">${T('Sent', 'Naipadala')}${st.leader_name ? ' · ' + esc(st.leader_name) : ''}</span>` : ''}</div>
          <div class="picks">${list.map((it, n) => `<div class="pick">
            ${numBox(it.numbers, it.language)}<div class="grow"><div class="t1">${esc(it.kind === 'scripture' ? it.scripture_ref : hymnTitle(it, it.language))}</div></div>
            ${(it.languages || []).length > 1 ? `<button class="lang" data-lang="${n}" aria-label="${T('Switch language', 'Palitan ang wika')}">${it.language === 'tl' ? 'TL' : 'EN'}</button>` : ''}
            <button class="mini" data-up="${n}" aria-label="${T('Move up', 'Iakyat')}">↑</button><button class="mini" data-rm="${n}" aria-label="${T('Remove', 'Alisin')}">✕</button></div>`).join('')}</div>
          ${list.length < s.max_hymns ? `<div class="search" style="margin-top:8px"><input type="search" data-q placeholder="${T('Add: hymn number or words', 'Magdagdag: numero o salita')}" style="padding-left:14px;font-size:1rem;min-height:50px"></div><div data-r></div>` : ''}
        </div>`;
      }).join('')}
      <button class="btn primary wide" id="submit" style="min-height:58px;font-size:1.1rem">${T('Submit', 'Ipadala')} ${esc(partLabel(part))}</button>
      <p id="smsg"></p><div id="shareOut"></div>`;

    $$('[data-part]').forEach((b) => b.onclick = () => { part = b.dataset.part; localStorage.setItem('mgbc.part', part); sent = false; syncLeader(); draw(); });
    $$('[data-d]').forEach((b) => b.onclick = () => { date = b.dataset.d; load(); });
    $('#od').onchange = (e) => { if (e.target.value) { date = e.target.value; load(); } };
    const fu = $('#fu'); if (fu) fu.onchange = (e) => { forUser = e.target.value; leaderChanged = true; sent = false; draw(); const t = $('#tn'); t && t.focus(); };
    const tn = $('#tn'); if (tn) tn.oninput = (e) => { typedName = e.target.value; leaderChanged = true; sent = false; };
    $$('[data-sec]').forEach((card) => {
      const key = card.dataset.sec; const list = pick[key];
      $$('[data-rm]', card).forEach((b) => b.onclick = () => { list.splice(+b.dataset.rm, 1); sent = false; draw(); });
      $$('[data-up]', card).forEach((b) => b.onclick = () => { const n = +b.dataset.up; if (n > 0) { [list[n - 1], list[n]] = [list[n], list[n - 1]]; sent = false; draw(); } });
      $$('[data-lang]', card).forEach((b) => b.onclick = () => { const it = list[+b.dataset.lang]; it.language = it.language === 'tl' ? 'en' : 'tl'; sent = false; draw(); });
      const qi = $('[data-q]', card), r = $('[data-r]', card);
      if (!qi) return;
      const run = async () => {
        const v = qi.value.trim(); if (!v) { r.innerHTML = ''; return; }
        const rows = await searchHymns(v).catch(() => []);
        r.innerHTML = rows.length ? `<div class="results">${rows.slice(0, 25).map((h) => {
          const lang = h.match === 'himnaryong_filipino' ? 'tl' : ((h.languages || []).includes('en') || !(h.languages || []).length ? 'en' : 'tl');
          return `<button class="item" data-add="${esc(h.id)}" data-l="${lang}">${numBox(h.numbers, lang)}<div class="grow"><div class="t1">${esc(hymnTitle(h, lang))}</div><div class="badges">${numBadges(h.numbers, (mainNum(h.numbers, lang) || {}).book)}${(h.languages || []).length ? '' : `<span class="badge">${T('no words yet', 'wala pang titik')}</span>`}</div></div><span class="badge gold">＋</span></button>`;
        }).join('')}</div>` : `<p class="muted small">${T('Nothing found.', 'Walang nahanap.')}</p>`;
        $$('[data-add]', r).forEach((b) => b.onclick = () => {
          const h = rows.find((x) => x.id === b.dataset.add);
          list.push({ hymn_id: h.id, title_en: h.title_en, title_tl: h.title_tl, numbers: h.numbers || {}, languages: h.languages || [], language: b.dataset.l, kind: 'hymn' });
          sent = false; draw(); const nq = $(`[data-sec="${key}"] [data-q]`); nq && nq.focus();
        });
      };
      const runD = debounce(run, 220);
      qi.addEventListener('input', () => (/^#?\d{1,4}$/.test(qi.value.trim()) ? run() : runD()));
    });
    $('#submit').onclick = submit;
    const ctTop = $('#ctTop'); if (ctTop) ctTop.onclick = () => copyText();
    if (sent && sentMsg) $('#smsg').innerHTML = sentMsg;
    if (sent || (anySubmitted && loaded)) showShare();
  };

  let submitting = false;
  const submit = async () => {
    if (submitting) return;
    const msg = $('#smsg'); msg.innerHTML = '';
    const secs = partSecs();
    const toSend = secs.filter((s) => (pick[s.key] || []).length);
    if (!toSend.length) { msg.innerHTML = `<span class="err">${T('Add at least one hymn.', 'Magdagdag ng kahit isang himno.')}</span>`; return; }
    for (const s of toSend) {
      const n = pick[s.key].length;
      if (n < s.min_hymns || n > s.max_hymns) { msg.innerHTML = `<span class="err">${esc(s.label_en)}: ${T('pick', 'pumili ng')} ${s.min_hymns}${s.max_hymns !== s.min_hymns ? '–' + s.max_hymns : ''} (${T('now', 'ngayon')} ${n}).</span>`; return; }
    }
    if (forUser === '__typed' && !leaderName()) { msg.innerHTML = `<span class="err">${T('Type the worship leader name.', 'I-type ang pangalan ng worship leader.')}</span>`; return; }
    submitting = true; $('#submit').disabled = true; msg.innerHTML = `<span class="muted">${T('Sending…', 'Ipinapadala…')}</span>`;
    let snap = null;
    try {
      for (const s of toSend) {
        const items = pick[s.key].map((it) => it.kind === 'scripture' ? { kind: 'scripture', scripture_ref: it.scripture_ref } : {
          hymn_id: it.hymn_id, title: hymnTitle(it, it.language), language: it.language,
          ref_text: [(mainNum(it.numbers, it.language) || {}).n, hymnTitle(it, it.language)].filter(Boolean).join(' '),
        });
        const { data: d, error } = await sb.rpc('wh_submit_lineup', { p_date: date, p_section: s.key, p_items: items, p_leader_name: forUser === '__typed' ? leaderName() : null, p_note: null, p_for_user: forUser !== auth.me.user_id && forUser !== '__typed' ? forUser : null });
        if (error) throw error; snap = d;
      }
    } catch (e) { submitting = false; msg.innerHTML = `<span class="err">${esc(e.message)}</span>`; const sb2 = $('#submit'); if (sb2) sb2.disabled = false; return; }
    // Rebuild the lists from what the database now holds, so the screen always matches the saved line-up.
    await load(); submitting = false; sent = true;
    sentMsg = `<span class="okmsg">✓ ${T('Sent. The presenter will have it ready on', 'Naipadala. Handa na ito sa presenter sa')} ${esc(fmtDate(date))}.</span>`;
    draw();
    $('#shareOut').scrollIntoView({ behavior: 'smooth' });
  };

  const copyText = async () => {
    const txt = lineupText(imageSnap());
    try { await navigator.clipboard.writeText(txt); }
    catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast(T('Line-up copied as text', 'Nakopya ang line-up'));
  };
  // The image shows exactly what is on screen for this part.
  const imageSnap = () => {
    const secs = partSecs().filter((s) => (pick[s.key] || []).length);
    const sv = (loaded && loaded.sections) || [];
    return {
      service: { service_date: date, slug: loaded && loaded.service && loaded.service.slug },
      sections: secs.map((s) => {
        const x = sv.find((y) => y.key === s.key) || {};
        const same = x.status === 'submitted' && x.leader_name && !leaderChanged && sig({ k: pick[s.key] || [] }) === sig({ k: picksFrom(loaded)[s.key] || [] });
        return { key: s.key, label: s.label_en, position: s.position, starts_at: x.starts_at || `${date}T${(s.default_start || '09:00').slice(0, 5)}:00+08:00`, leader_name: same ? x.leader_name : leaderName() };
      }),
      items: secs.flatMap((s) => pick[s.key].map((it, n) => ({ ...it, section_key: s.key, position: s.position * 100 + n + 1 }))),
    };
  };

  const showShare = async () => {
    const out = $('#shareOut'); if (!out) return;
    const slug = loaded && loaded.service && loaded.service.slug;
    const link = slug ? sundayLink(slug) : appUrl();
    out.innerHTML = `<div class="card"><b>${T('Share with the church', 'Ibahagi sa simbahan')}</b>
      <p class="muted small" style="margin:4px 0 8px">${T('Viewer link for', 'Link para sa')} ${esc(fmtDate(date))}. ${T('Both worship leaders of this Sunday share the same link.', 'Iisang link ang gamit ng dalawang worship leader sa Linggong ito.')}</p>
      <input type="text" readonly value="${esc(link)}" id="lk" aria-label="${T('Viewer link', 'Link')}">
      <div class="row wrap" style="margin-top:8px"><button class="btn grow" id="cp">${T('Copy link', 'Kopyahin ang link')}</button><button class="btn grow" id="sl" ${navigator.share ? '' : 'hidden'}>${T('Share link', 'Ibahagi ang link')}</button></div>
      <div class="row wrap" style="margin-top:16px"><b class="grow">${T('Line-up image', 'Larawan ng line-up')}</b>
      <div class="seg"><button data-il="en" aria-pressed="${dateLang === 'en'}">English</button><button data-il="tl" aria-pressed="${dateLang === 'tl'}">Tagalog</button></div></div>
      <label class="row" style="margin-top:10px;gap:8px;cursor:pointer"><input type="checkbox" id="qrOn" ${localStorage.getItem('mgbc.imgqr') !== 'off' ? 'checked' : ''}> ${T('Include QR code in the image', 'Isama ang QR code sa larawan')}</label>
      <div id="imgBox" style="margin-top:10px">${spinner}</div>
      <div class="row wrap" style="margin-top:10px"><button class="btn primary grow" id="dl">⬇ ${T('Download image', 'I-download')}</button><button class="btn grow" id="sh" hidden>${T('Share image', 'Ibahagi ang larawan')}</button></div>
      <button class="btn wide" id="ct" style="margin-top:8px">📋 ${T('Copy line-up as text', 'Kopyahin ang line-up bilang text')}</button></div>`;
    $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(link); toast(T('Link copied', 'Nakopya ang link')); } catch { $('#lk').select(); document.execCommand('copy'); toast(T('Link copied', 'Nakopya ang link')); } };
    $('#sl').onclick = () => navigator.share({ title: 'MGBC Hymns · ' + fmtDate(date, dateLang), text: fmtDate(date, dateLang), url: link }).catch(() => {});
    const render = async () => {
      const snap = imageSnap();
      if (!snap.items.length) { $('#imgBox').innerHTML = `<p class="muted">${T('Add hymns to make the image.', 'Magdagdag ng himno para sa larawan.')}</p>`; return; }
      const blob = await drawLineupImage(snap, dateLang, link, localStorage.getItem('mgbc.imgqr') !== 'off');
      const url = URL.createObjectURL(blob);
      const box = $('#imgBox'); if (!box) return;
      box.innerHTML = `<img class="preview-img" src="${url}" alt="${T('Line-up image', 'Larawan ng line-up')}">`;
      const fname = `MGBC-lineup-${date}-${part.toUpperCase()}.png`;
      $('#dl').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove(); };
      const file = new File([blob], fname, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        const sh = $('#sh'); sh.hidden = false; sh.onclick = () => navigator.share({ files: [file], title: 'MGBC line-up', text: link }).catch(() => {});
      }
    };
    $$('[data-il]', out).forEach((b) => b.onclick = () => { dateLang = b.dataset.il; $$('[data-il]', out).forEach((x) => x.setAttribute('aria-pressed', x === b)); render(); });
    $('#ct').onclick = () => copyText();
    $('#qrOn').onchange = (e) => { localStorage.setItem('mgbc.imgqr', e.target.checked ? 'on' : 'off'); render(); };
    await render();
  };

  if (part) await load(); else draw();
  return () => { document.removeEventListener('admin-changed', onAdmin); offSnap(); main.removeEventListener('focusout', onBlur); if (topic) unsubscribe(topic); };
}

/* The line-up as plain text, in the church's own group-chat format:
   Sunday School
   29 Biyayang Kahanga-hanga (Amazing Grace)

   Morning Service
   78 #70 Praise, My Soul, the King of Heaven */
const TEXT_HEADS = { sunday_school: 'Sunday School', morning: 'Morning Service', afternoon: 'Afternoon Service' };
export function lineupText(snap) {
  const parts = [];
  for (const g of groupItems(snap)) {
    const lines = [];
    for (const it of g.items) {
      if (it.kind === 'scripture') { lines.push(it.scripture_ref || it.title || ''); continue; }
      const nums = it.numbers || {};
      if (it.language === 'tl') {
        const n = nums.himnaryong_filipino || nums.church || '';
        const tl = it.title_tl || it.title || it.title_en || '';
        const en = it.title_en && it.title_en !== tl ? ` (${it.title_en})` : '';
        lines.push(`${n ? n + ' ' : ''}${tl}${en}`);
      } else {
        const n = nums.church || '';
        const second = nums.bracket_unidentified ? `#${nums.bracket_unidentified} ` : '';
        lines.push(`${n ? n + ' ' : ''}${second}${it.title_en || it.title || it.title_tl || ''}`);
      }
    }
    const head = TEXT_HEADS[g.key] || sectionLabelLang(g.key, g.label, 'en');
    parts.push(head + '\n' + lines.join('\n\n'));
  }
  return parts.join('\n\n');
}

/* Draw the branded line-up image (PNG blob). */
let logoImg = null;
function loadLogo() {
  if (logoImg) return Promise.resolve(logoImg);
  return new Promise((res) => { const i = new Image(); i.onload = () => { logoImg = i; res(i); }; i.onerror = () => res(null); i.src = 'img/logo.png'; });
}
export async function drawLineupImage(snap, lang = 'en', link = null, withQr = true) {
  const W = 1080, P = 72;
  const groups = groupItems(snap);
  const c = document.createElement('canvas'); const x = c.getContext('2d');
  const font = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  const wrap = (text, maxW, f) => { x.font = f; const words = String(text).split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } if (cur) lines.push(cur); return lines; };
  // layout pass
  const rows = [];
  let y = P + 220 + 40 + 64 + 50;
  for (const g of groups) {
    rows.push({ type: 'sec', g, y }); y += 92;
    for (const it of g.items) {
      const ilang = it.language || 'en';
      const title = it.kind === 'scripture' ? (it.scripture_ref || it.title) : hymnTitle({ title_en: it.title_en, title_tl: it.title_tl, title: it.title }, ilang);
      const lines = wrap(title, W - P * 2 - 150, font('600', 40));
      const m = mainNum(it.numbers, ilang);
      const extra = (data.books.length ? data.books : []).filter((b) => it.numbers && it.numbers[b.key] && (!m || b.key !== m.book)).map((b) => `${bookShort(b.key)} ${it.numbers[b.key]}`).join('  ·  ');
      const h = lines.length * 50 + (extra ? 40 : 0) + 26;
      rows.push({ type: 'item', it, lines, m, extra, y, h }); y += h;
    }
    y += 24;
  }
  const H = Math.max(y + (withQr ? 400 : 80), withQr ? 1080 : 0);
  c.width = W; c.height = H;
  // background
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#2a1e12'); bg.addColorStop(.35, '#17110b'); bg.addColorStop(1, '#0f0b07');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(221,179,92,.55)'; x.lineWidth = 3; x.strokeRect(28, 28, W - 56, H - 56);
  const logo = await loadLogo();
  if (logo) x.drawImage(logo, (W - 220) / 2, P - 10, 220, 220);
  x.textAlign = 'center'; x.fillStyle = '#ddb35c'; x.font = font('700', 30);
  x.fillText('MOLINO GRACE BIBLE CHURCH', W / 2, P + 250);
  x.fillStyle = '#f4ecdc'; x.font = font('800', 54);
  const dateLines = wrap(fmtDate(snap.service.service_date, lang), W - P * 2, font('800', 54));
  dateLines.forEach((l, i) => x.fillText(l, W / 2, P + 318 + i * 62));
  const shift = (dateLines.length - 1) * 62;
  x.textAlign = 'left';
  for (const r of rows) {
    const yy = r.y + shift;
    if (r.type === 'sec') {
      const g = r.g; const label = lang === 'tl' ? sectionLabelLang(g.key, g.label, 'tl') : sectionLabelLang(g.key, g.label, 'en');
      x.fillStyle = '#ddb35c'; x.font = font('800', 40); x.fillText(label.toUpperCase(), P, yy + 44);
      const meta = [fmtTime(g.starts_at), g.leader_name ? (lang === 'tl' ? 'Leader: ' : 'Leader: ') + g.leader_name : ''].filter(Boolean).join('  ·  ');
      x.fillStyle = '#c2b293'; x.font = font('500', 30); x.fillText(meta, P, yy + 82);
      x.strokeStyle = 'rgba(221,179,92,.3)'; x.lineWidth = 2; x.beginPath(); x.moveTo(P, yy + 2); x.lineTo(W - P, yy + 2); x.stroke();
    } else {
      // number box
      x.fillStyle = 'rgba(221,179,92,.14)'; roundRect(x, P, yy + 4, 120, 64, 14); x.fill();
      x.strokeStyle = 'rgba(221,179,92,.5)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = '#ddb35c'; x.textAlign = 'center';
      if (r.m) {
        if (r.m.book !== 'church') { x.font = font('700', 20); x.fillText(bookShort(r.m.book), P + 60, yy + 28); x.font = font('800', 32); x.fillText(String(r.m.n), P + 60, yy + 60); }
        else { x.font = font('800', 40); x.fillText(String(r.m.n), P + 60, yy + 51); }
      } else { x.font = font('700', 36); x.fillText('•', P + 60, yy + 50); }
      x.textAlign = 'left'; x.fillStyle = '#f4ecdc'; x.font = font('600', 40);
      r.lines.forEach((l, i) => x.fillText(l, P + 150, yy + 46 + i * 50));
      if (r.extra) { x.fillStyle = '#a8977a'; x.font = font('500', 26); x.fillText(r.extra, P + 150, yy + 46 + r.lines.length * 50 - 6); }
    }
  }
  // QR code of this Sunday's viewer link, so people can scan it from the group chat image.
  const url = link || appUrl();
  if (withQr && window.qrcode) {
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), size = 240, cell = size / (n + 8), qx = (W - size) / 2, qy = H - size - 96;
    x.fillStyle = '#ffffff'; roundRect(x, qx, qy, size, size, 16); x.fill();
    x.fillStyle = '#15100b';
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) x.fillRect(qx + (col + 4) * cell, qy + (r + 4) * cell, Math.ceil(cell), Math.ceil(cell));
    x.textAlign = 'center'; x.fillStyle = '#ddb35c'; x.font = font('700', 30);
    x.fillText(lang === 'tl' ? 'I-scan para sumabay sa awit' : 'Scan to follow along', W / 2, H - 52);
  }
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
function sectionLabelLang(key, fb, lang) { const l = data.lsec.find((s) => s.key === key); return l ? (lang === 'tl' ? l.label_tl || l.label_en : l.label_en) : fb; }
function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }

/* A private gathering started from one of My line-ups keeps following that list on this phone:
   reorder, add or remove hymns there and the gathering (projector and phones) updates. */
const PSRC = 'mgbc.privsrc';
const privSrcMap = () => { try { return JSON.parse(localStorage.getItem(PSRC) || '{}') || {}; } catch { return {}; } };
function setPrivSrc(serviceId, listId) { const m = privSrcMap(); if (listId) m[serviceId] = listId; else delete m[serviceId]; localStorage.setItem(PSRC, JSON.stringify(m)); }
function privSrcList(serviceId, title) {
  const lists = myLists(); const id = privSrcMap()[serviceId];
  if (id) return lists.find((l) => l.id === id) || null;
  const byName = title && lists.filter((l) => (l.name || '').trim().toLowerCase() === title.trim().toLowerCase());
  if (byName && byName.length === 1) { setPrivSrc(serviceId, byName[0].id); return byName[0]; }
  return null;
}
const listSig = (items) => (items || []).filter((x) => x.hymn_id).map((x) => x.hymn_id + ':' + (x.language || '')).join('|');

/* ================= PRESENTER =================
   #/present        the Sunday presenter (church Live on every phone)
   #/present?p=ID   a private gathering: same controls, but only its own projector link and the phones
                    that opened its link follow along. The church Live is never touched. */
export async function viewPresent(main, q) {
  if (!needRole(main, ['presenter', 'admin'], T('The presenter screen', 'Ang presenter screen'))) return;
  const pid = q.get('p');
  let date = q.get('d') || manilaToday();
  let snap = null, sid = null, slug = null, hymn = null, topic = null, busy = false, privList = [];
  let preview = null; // verse the presenter is reading on this screen only: { item, oi }
  let audio = {}; // hymn id -> hymn record with media, for hymns that have Piano or Sung audio

  const load = async () => {
    const { data: d, error } = pid
      ? await sb.rpc('wh_private_snapshot', { p_service: pid })
      : await sb.rpc('wh_team_snapshot', { p_date: date });
    if (error) { main.innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
    if (!pid) {
      const { data: pl } = await sb.from('wh_services').select('id,title,status,created_at').eq('is_private', true).neq('status', 'ended').order('created_at', { ascending: false }).limit(8);
      privList = pl || [];
    }
    snap = d; sid = d && d.service_id; const newSlug = d && d.service.slug;
    if (pid && snap && await syncFromList()) { const r = await sb.rpc('wh_private_snapshot', { p_service: pid }); if (!r.error && r.data) { snap = r.data; sid = r.data.service_id; } }
    if (newSlug !== slug) { if (topic) unsubscribe(topic); slug = newSlug; if (slug) { topic = 'wh-live-' + slug; subscribe(topic, 'slug'); } }
    await loadAudio(); await ensureHymn(); draw();
  };
  // Which line-up hymns have church audio. Only admins and presenters may play it, on this computer only.
  const mayPlay = () => hasRole('admin', 'presenter');
  const loadAudio = async () => {
    const ids = [...new Set(((snap && snap.items) || []).map((i) => i.hymn_id).filter(Boolean))];
    if (!mayPlay() || !ids.length) { audio = {}; return; }
    const { data: rows } = await sb.from('wh_hymns').select('id,title_en,title_tl,numbers,media').in('id', ids);
    audio = {};
    for (const r of rows || []) if (sourcesOf(r).length) audio[r.id] = r;
  };
  const audBtn = (hid, big) => {
    if (!hid || !audio[hid]) return '';
    const on = playingId() === hid;
    return `<button class="btn sm${on ? ' primary' : ''}" data-aud="${esc(hid)}" aria-pressed="${on}" title="${T('Plays on this computer only, not on the projector or phones', 'Dito lang sa computer na ito tutugtog, wala sa projector o phone')}">🎹${big ? ' ' + (on ? T('Playing here', 'Tumutugtog dito') : T('Play audio', 'I-play ang audio')) : ''}</button>`;
  };
  const playAud = (hid) => {
    if (playingId() === hid) return closePlayer();
    const h = audio[hid];
    if (h) openPlayer(h, undefined, { team: true });
  };
  const curItem = () => snap && (snap.items || []).find((i) => i.id === (snap.live || {}).item_id);
  // Private gathering from My line-ups: bring its order in step with the list on this phone.
  let syncing = false;
  const syncFromList = async (force = false) => {
    if (!pid || !snap || syncing || snap.service.status === 'ended') return false;
    const l = privSrcList(sid, snap.service.title); if (!l) return false;
    const want = (l.items || []).filter((x) => x.hymn_id).slice(0, 150);
    const have = [...(snap.items || [])].sort((a, b) => a.position - b.position).filter((x) => x.hymn_id);
    const sigHave = have.map((x) => x.hymn_id).join('|'), sigWant = want.map((x) => x.hymn_id).join('|');
    if (!want.length || (!force && sigHave === sigWant)) return false;
    syncing = true;
    const { error } = await sb.rpc('wh_private_set_items', { p_service: sid, p_items: want.map((x) => ({ hymn_id: x.hymn_id, language: x.language || null })) });
    syncing = false;
    if (error) { toast(error.message); return false; }
    toast(T('Line-up updated from My line-ups', 'Na-update ang line-up mula sa Aking line-up'));
    return true;
  };
  const ensureHymn = async () => { const it = curItem(); hymn = it && it.hymn_id ? await getHymn(it.hymn_id).catch(() => null) : null; };
  const present = async (itemId, orderIndex = 0, language = null, blank = false) => {
    if (busy) return; busy = true;
    const { data: L, error } = await sb.rpc('wh_present', { p_service: sid, p_item: itemId, p_order_index: orderIndex, p_line: null, p_language: language, p_blank: blank });
    busy = false;
    if (error) return toast(error.message);
    await load();
  };
  // Projector look: a private gathering keeps its own, so the church projector is not changed.
  const screenOpts = () => (pid ? { ...data.screen, ...((snap && snap.service.screen_opts) || {}) } : data.screen);
  const roomLink = () => `${appUrl()}#/s/${encodeURIComponent(slug)}`;
  const screenLink = () => `${appUrl()}#/screen/${encodeURIComponent(slug)}`;

  const projCard = () => {
    const o = screenOpts();
    return `<div class="card" id="projCard"><div class="row wrap"><b class="grow">🖥 ${T('Projector screen', 'Projector screen')}</b>${slug ? `<a class="btn sm" target="_blank" href="#/screen/${encodeURIComponent(slug)}">${T('Open', 'Buksan')}</a>${pid ? `<button class="btn sm" id="copyScr">${T('Copy link', 'Kopyahin ang link')}</button>` : ''}` : ''}</div>
        ${pid ? `<p class="muted small" style="margin:6px 0 0">${T('Open this on the computer connected to the projector at the gathering.', 'Buksan ito sa computer na nakakabit sa projector sa pagtitipon.')}</p>` : ''}
        <div class="seg" role="group" style="margin-top:8px" aria-label="${T('Projector theme', 'Tema ng projector')}">${[['dark', T('Dark screen', 'Madilim')], ['light', T('Light screen', 'Maliwanag')]].map(([k, v]) => `<button data-st="${k}" aria-pressed="${(o.theme || 'dark') === k}">${v}</button>`).join('')}</div>
        <div class="checks" style="margin-top:8px"><label><input type="checkbox" data-so="title" ${o.title ? 'checked' : ''}> ${T('Show hymn title', 'Ipakita ang pamagat')}</label>
          <label><input type="checkbox" data-so="labels" ${o.labels ? 'checked' : ''}> ${T('Show verse labels', 'Ipakita ang Talata/Koro')}</label>
          <label><input type="checkbox" data-so="next" ${o.next ? 'checked' : ''}> ${T('Show next verse faintly at the bottom, with a slide when you switch', 'Ipakita nang malabo ang susunod na talata sa ibaba, may slide sa paglipat')}</label></div>
        <p class="muted small" style="margin:6px 0 0">${pid ? T('These settings are for this gathering only. Changes show on its projector right away.', 'Para sa pagtitipong ito lang ang mga setting na ito. Agad lalabas sa projector nito.') : T('Changes show on the projector right away.', 'Agad lalabas sa projector ang pagbabago.')}</p></div>`;
  };

  const srcCard = () => {
    const l = privSrcList(sid, snap.service.title);
    const lists = myLists().filter((x) => (x.items || []).some((i) => i.hymn_id));
    if (l) return `<div class="card"><div class="row wrap"><b class="grow">☰ ${T('Follows', 'Sumusunod sa')} “${esc(l.name)}”</b><a class="btn sm" href="#/mine/${encodeURIComponent(l.id)}">${T('Edit list', 'I-edit ang listahan')}</a></div>
      <p class="muted small" style="margin:6px 0 0">${T('Reorder, add or remove hymns in this list on this phone, and the gathering’s line-up, projector and phones update.', 'Ayusin, dagdagan o bawasan ang himno sa listahang ito sa phone na ito, at mag-a-update ang line-up, projector at mga phone.')}</p>
      <button class="btn sm" id="srcOff" style="margin-top:8px">${T('Stop following this list', 'Huwag nang sundan ang listahan')}</button></div>`;
    if (!lists.length) return '';
    return `<div class="card"><b>☰ ${T('Follow one of My line-ups', 'Sundan ang isa sa Aking line-up')}</b>
      <p class="muted small" style="margin:6px 0 8px">${T('Changes to that list on this phone then update this gathering.', 'Ang pagbabago sa listahang iyon sa phone na ito ay mag-a-update sa pagtitipon.')}</p>
      <div class="row wrap"><select id="srcPick" class="grow" aria-label="${T('My line-ups', 'Aking line-up')}">${lists.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><button class="btn sm primary" id="srcOn">${T('Follow', 'Sundan')}</button></div></div>`;
  };

  const headHtml = () => {
    if (pid) {
      const ended = snap && snap.service.status === 'ended';
      return `<div class="row wrap"><a class="btn sm" href="#/present">‹ ${T('Sunday presenter', 'Presenter ng Linggo')}</a></div>
        <div class="row wrap" style="margin-top:8px"><h1 class="grow">🔒 ${esc(snap ? snap.service.title : T('Private gathering', 'Pribadong pagtitipon'))}</h1></div>
        <p class="muted small" style="margin:0 0 8px">${T('Private: only this gathering’s projector and the phones that opened its link follow what you show. The church Live on everyone’s phone is not touched.', 'Pribado: ang projector at mga phone lang na nagbukas ng link ng pagtitipong ito ang susunod. Hindi gagalawin ang Live ng simbahan.')}</p><!--set-->
        ${snap ? projCard() : ''}
        ${snap && !ended ? srcCard() : ''}
        ${snap && !ended ? `<div class="card"><div class="row wrap"><b class="grow">📱 ${T('Phones in the room', 'Mga phone sa pagtitipon')}</b><button class="btn sm primary" id="roomQr">${T('Show QR code', 'Ipakita ang QR code')}</button></div>
          <p class="muted small" style="margin:6px 0 0">${T('People scan the code or open the link. The hymn you show opens on their phones by itself.', 'I-scan ang code o buksan ang link. Kusang bubukas sa kanilang phone ang himnong ipinapakita mo.')}</p></div>` : ''}`;
    }
    const days = [manilaToday(), ...[1, 2, 3, 4, 5, 6, 7].map((n) => addDays(manilaToday(), n))].filter((d, i) => i === 0 || weekday(d) === 0);
    return `<div class="row wrap"><h1 class="grow">${T('Present', 'Mag-present')}</h1></div>
      <div class="row wrap" style="gap:8px">${days.map((d) => `<button class="btn sm" data-d="${d}" ${d === date ? 'style="border:2px solid var(--gold-fill)"' : ''}>${esc(d === manilaToday() ? T('Today', 'Ngayon') : fmtDate(d).replace(/, \d{4}$/, ''))}</button>`).join('')}
      <label class="btn sm datepick">📅 ${T('Other date', 'Ibang petsa')}<input type="date" id="pd" value="${date}" aria-label="${T('Other date', 'Ibang petsa')}"></label></div>
<!--set-->
      <div class="card" id="privCard"><div class="row wrap"><b class="grow">🔒 ${T('Private gathering', 'Pribadong pagtitipon')}</b><button class="btn sm" id="privNew">${T('Present privately', 'I-present nang pribado')}</button></div>
        <p class="muted small" style="margin:6px 0 0">${T('Project a line-up at one place only, like a Bible study, a youth meeting or a home visit. The church Live on everyone’s phone is not touched.', 'I-project ang line-up sa isang lugar lang, gaya ng Bible study, youth meeting o pagdalaw sa bahay. Hindi gagalawin ang Live ng simbahan.')}</p>
        ${privList.length ? `<div style="margin-top:8px">${privList.map((p) => `<div class="item"><div class="grow"><div class="t1">${esc(p.title)}</div><div class="muted small">${T('Started', 'Sinimulan')} ${esc(fmtShortDate(p.created_at))} · ${esc(fmtTime(p.created_at))}</div></div><a class="btn sm primary" href="#/present?p=${encodeURIComponent(p.id)}">${T('Open', 'Buksan')}</a></div>`).join('')}</div>` : ''}</div>
      ${projCard()}<!--date-->
      <p class="t1" style="margin:10px 0 4px">${esc(fmtDate(date))}</p>`;
  };

  // The verse buttons with their 👁 preview, shared by the phone page and the desktop presenter view.
  const versesHtml = (L, lang, blocks) => `<div class="pres-blocks" style="margin-top:10px">${blocks.map((b, i) => {
          const open = preview && preview.item === L.item_id && preview.oi === i;
          return `<div class="pb-row"><button data-oi="${i}" class="${!L.blank && L.order_index === i ? 'cur' : ''}"><span class="lbl">${esc(blockLabel(b, pickLang(hymn, lang)))}</span>${esc(cleanLine(b.lines[0] || ''))}${b.lines.length > 1 ? ' …' : ''}${i === blocks.length - 1 && needsAmen(blocks) ? ' <span style="color:var(--gold-ink);font-weight:700">Amen</span>' : ''}</button><button class="pb-eye${open ? ' on' : ''}" data-pv="${i}" aria-expanded="${open}" aria-label="${T('Read this verse here only', 'Basahin dito lang')}">👁</button></div>
            ${open ? `<div class="pb-prev"><span class="lbl">${T('Preview, not on the projector', 'Silip lang, wala sa projector')}</span>${b.lines.map((l) => esc(cleanLine(l))).join('<br>')}${i === blocks.length - 1 && needsAmen(blocks) ? '<br><b class="amen">Amen</b>' : ''}</div>` : ''}`;
        }).join('') || `<p class="muted">${T('No words for this item.', 'Walang titik ang item na ito.')}</p>`}</div>`;
  const isWide = () => matchMedia('(min-width: 1024px)').matches;
  // Desktop presenter view, center-left: the projector as it looks now, Back / Clear / Next under it,
  // what comes next, then the hymn title (like a video's title) and its verses.
  const wideNow = ({ it, L, lang, blocks, isLive, allItems, stateLine, controls }) => {
    const o = screenOpts(), light = (o.theme || 'dark') === 'light';
    const pl = hymn ? pickLang(hymn, lang) : lang;
    const oi = L.order_index || 0, cb = it && !L.blank && blocks[oi];
    const amen = cb && oi === blocks.length - 1 && needsAmen(blocks);
    const title = it ? (it.kind === 'hymn' ? hymnTitle(it, lang) : (it.scripture_ref || it.title)) : '';
    let stage;
    if (!it) stage = `<div class="pv-stage${light ? ' light' : ''} empty"><img src="img/logo.png" alt="" class="pv-s-logo"><span class="pv-s-msg">${T('Nothing on the projector yet. Tap Show on a hymn in the line-up.', 'Wala pang nasa projector. Pindutin ang Ipakita sa isang himno sa line-up.')}</span></div>`;
    else if (L.blank) stage = `<div class="pv-stage blank"><span class="pv-s-msg">${T('Screen cleared', 'Blangko ang screen')}</span></div>`;
    else {
      const lines = cb ? cb.lines.map((l) => esc(cleanLine(l))) : [esc(title)];
      const n = lines.length + (amen ? 1 : 0) + (cb && o.labels ? 0.6 : 0) + (o.title && cb ? 0.8 : 0);
      const c = Math.max(18, ...(cb ? cb.lines.map((l) => cleanLine(l).length) : [title.length]));
      stage = `<div class="pv-stage${light ? ' light' : ''}" style="--n:${Math.max(n, 3)};--c:${c}">
        ${o.title && cb ? `<div class="pv-s-title">${esc(title)}</div>` : ''}
        <div class="pv-s-body"><div class="pv-s-text">${cb && o.labels ? `<span class="lbl">${esc(blockLabel(cb, pl))}</span>` : ''}${lines.join('<br>')}${amen ? '<br><b class="amen">Amen</b>' : ''}</div></div></div>`;
    }
    const stateRow = `<div class="row wrap pv-state">${stateLine}<span class="grow"></span>${controls}</div>`;
    // Up next, like the next slide in a presenter view.
    let nextTxt = '';
    if (it) {
      if (oi < blocks.length - 1) { const nb = blocks[oi + 1]; nextTxt = `<b>${esc(blockLabel(nb, pl))}</b> · ${esc(cleanLine(nb.lines[0] || ''))}`; }
      else { const idx = allItems.findIndex((x) => x.id === L.item_id); const n = allItems[idx + 1]; nextTxt = n ? `<b>${T('Next hymn', 'Susunod na himno')}</b> · ${esc(n.kind === 'hymn' ? hymnTitle(n, n.language) : (n.scripture_ref || n.title))}` : T('End of the line-up', 'Dulo na ng line-up'); }
    }
    return `<div class="card pv-now" style="border:2px solid ${isLive ? 'var(--live)' : 'var(--line)'}">
      <div class="pv-stagewrap"><span class="pv-s-cap">🖥 ${T('On the projector', 'Nasa projector')}</span>${stage}</div>
      ${it ? `<div class="pres-ctl"><button class="btn" id="prev">‹ ${T('Back', 'Balik')}</button><button class="btn" id="blank">${L.blank ? T('Show', 'Ipakita') : T('Clear', 'Blangko')}</button><button class="btn primary" id="next">${T('Next', 'Susunod')} ›</button></div>
      <div class="pv-next"><span class="lbl">${T('Up next', 'Susunod')}</span><span class="pv-next-t">${nextTxt}</span></div>
      ${stateRow}
      <div class="row wrap pv-title"><div class="grow"><div class="muted small">${T('Showing now', 'Ipinapakita ngayon')}${L.blank ? ' · ' + T('screen cleared', 'blangko ang screen') : ''}</div>
        <div class="t1">${esc(title)}</div></div>
        ${it.hymn_id ? audBtn(it.hymn_id, true) : ''}
        ${hymn && (hymn.languages || []).length > 1 ? `<div class="seg">${hymn.languages.map((l) => `<button data-pl="${l}" aria-pressed="${l === pl}">${l.toUpperCase()}</button>`).join('')}</div>` : ''}</div>
      ${versesHtml(L, lang, blocks)}` : stateRow}
    </div>`;
  };

  const draw = () => {
    const head = headHtml();
    // Desktop: a presenter view. Center-left is the projector preview and Back / Clear / Next, like a video;
    // the right panel holds the settings, then the line-up, with the audio player docked at its bottom.
    // Phones keep the one-column page exactly as before.
    const wide = isWide();
    document.body.classList.toggle('pv-wide', wide);
    const sideEl = $('.pv-side', main), sideTop = sideEl ? sideEl.scrollTop : 0;
    const layout = (mainHtml, listHtml = '', audHtml = '') => {
      if (!wide) return head + mainHtml + audHtml + listHtml;
      const [top, rest = ''] = head.split('<!--set-->'); const [set, dateLbl = ''] = rest.split('<!--date-->');
      return `<div class="pv"><div class="pv-top">${top}</div><div class="pv-main">${dateLbl}${mainHtml}</div>
        <aside class="pv-side" aria-label="${T('Settings and line-up', 'Mga setting at line-up')}"><div class="pv-set">${set}</div><div class="pv-list">${listHtml}</div><div class="pv-aud">${audHtml}</div></aside></div>`;
    };
    const keepSide = () => { const e = $('.pv-side', main); if (e && sideTop) e.scrollTop = sideTop; };
    if (!snap) {
      main.innerHTML = layout(pid
        ? `<div class="card"><p>${T('This private gathering was not found. It may have been deleted.', 'Hindi nahanap ang pribadong pagtitipong ito. Baka nabura na.')}</p><a class="btn" href="#/present">${T('Back', 'Bumalik')}</a></div>`
        : `<div class="card"><p>${T('No line-up has been sent for this day yet.', 'Wala pang naipadalang line-up para sa araw na ito.')}</p><a class="btn" href="#/leader?d=${date}">${T('Pick a line-up', 'Pumili ng line-up')}</a></div>`);
      bindHead(); keepSide(); return;
    }
    const st = snap.service.status, L = snap.live || {};
    const isLive = isLiveSnap(snap);
    const firstStart = (snap.sections || []).map((s) => s.starts_at).filter(Boolean).sort()[0];
    const stateLine = st === 'ended' ? `<span class="status-pill">${T('Ended', 'Tapos na')}</span>`
      : pid ? `<span class="status-pill live">LIVE</span> <span class="muted small">${T('Only this gathering follows what you show.', 'Ang pagtitipong ito lang ang sumusunod sa ipinapakita mo.')}</span>`
      : isLive ? `<span class="status-pill live">LIVE</span> <span class="muted small">${T('Viewers follow what you show.', 'Sinusundan ng lahat ang ipinapakita mo.')}</span>`
      : `<span class="status-pill">${T('Rehearsal', 'Ensayo')}</span> <span class="muted small">${T('Viewers are not moved yet. Live starts by itself 2 minutes before', 'Hindi pa sumasabay ang viewers. Kusang magla-live 2 minuto bago ang')} ${esc(fmtTime(firstStart))}, ${T('or tap Start service.', 'o pindutin ang Simulan.')}</span>`;
    const it = curItem();
    const lang = it ? (L.language || it.language || 'en') : 'en';
    const testRun = !!(snap && snap.service && snap.service.test_run);
    const blocks = hymn ? hymnBlocks(hymn, pickLang(hymn, lang)) : [];
    const controls = pid
      ? `${st !== 'ended' ? `<button class="btn danger" id="pEnd">■ ${T('End gathering', 'Tapusin ang pagtitipon')}</button>` : `<button class="btn" id="pReopen">${T('Reopen', 'Buksan muli')}</button><button class="btn danger" id="pDel">${T('Delete', 'Burahin')}</button>`}`
      : `${st !== 'live' && st !== 'ended' ? (date === manilaToday() ? `<button class="btn primary" id="start">▶ ${T('Start service', 'Simulan ang pagsamba')}</button>` : `<button class="btn" id="testStart">▶ ${T('Test with viewers', 'Subukan kasama ang viewers')}</button><span class="muted small" style="flex-basis:100%">${T('Phones on the viewer follow and highlight the verse. Ending the test puts this Sunday back as it was.', 'Susunod ang mga phone at may highlight ang talata. Pag tinapos, babalik sa dati ang Linggong ito.')}</span>`) : ''}
          ${st === 'live' && testRun ? `<span class="badge gold">${T('Test run', 'Pagsubok')}</span><button class="btn danger" id="testEnd">■ ${T('End test', 'Tapusin ang pagsubok')}</button>` : ''}
          ${st === 'live' && !testRun ? `<button class="btn danger" id="end">■ ${T('End service', 'Tapusin')}</button>` : ''}
          ${st === 'ended' ? `<button class="btn" id="reopen">${T('Reopen', 'Buksan muli')}</button>` : ''}`;
    const stateHtml = `
      <div class="card"><div class="row wrap">${stateLine}</div>
        <div class="row wrap" style="margin-top:10px">${controls}</div>
</div>
`;
    const nowHtml = `      ${it ? `<div class="card" style="border:2px solid ${isLive ? 'var(--live)' : 'var(--line)'}">
        <div class="row wrap"><div class="grow"><div class="muted small">${T('Showing now', 'Ipinapakita ngayon')}${L.blank ? ' · ' + T('screen cleared', 'blangko ang screen') : ''}</div>
          <div class="t1" style="font-size:1.15rem">${esc(it.kind === 'hymn' ? hymnTitle(it, lang) : (it.scripture_ref || it.title))}</div></div>
          ${it.hymn_id ? audBtn(it.hymn_id, true) : ''}
          ${hymn && (hymn.languages || []).length > 1 ? `<div class="seg">${hymn.languages.map((l) => `<button data-pl="${l}" aria-pressed="${l === pickLang(hymn, lang)}">${l.toUpperCase()}</button>`).join('')}</div>` : ''}</div>
        ${(() => {
          // The verse on the projector, in full, for the presenter to sing from.
          const cb = !L.blank && blocks[L.order_index || 0];
          return cb ? `<div class="pres-now"><span class="lbl">${T('On screen now', 'Nasa screen ngayon')} · ${esc(blockLabel(cb, pickLang(hymn, lang)))}</span>${cb.lines.map((l) => esc(cleanLine(l))).join('<br>')}${(L.order_index || 0) === blocks.length - 1 && needsAmen(blocks) ? '<br><b class="amen">Amen</b>' : ''}</div>` : '';
        })()}
        ${versesHtml(L, lang, blocks)}
        <div class="pres-ctl"><button class="btn" id="prev">‹ ${T('Back', 'Balik')}</button><button class="btn" id="blank">${L.blank ? T('Show', 'Ipakita') : T('Clear', 'Blangko')}</button><button class="btn primary" id="next">${T('Next', 'Susunod')} ›</button></div>
      </div>` : ''}`;
    const audHtml = `      ${Object.keys(audio).length ? `<p class="muted small" style="margin:10px 0 0">🎹 ${T('Audio plays on this computer only, through its speakers. It never shows on the projector or plays on phones. It starts with no sound, so turn it up when ready.', 'Dito lang sa computer na ito tutugtog ang audio, sa speakers nito. Hindi ito lalabas sa projector o tutugtog sa mga phone. Walang tunog sa simula, kaya lakasan kapag handa na.')}</p>` : ''}`;
    const listHtml = `<h2>${T('Line-up', 'Line-up')}</h2>
      ${groupItems(snap).map((g) => `<div class="sec-h"><b>${esc(sectionLabel(g.key, g.label))}</b><span>${esc(fmtTime(g.starts_at))}${g.leader_name ? ' · ' + esc(g.leader_name) : ''}</span></div>
        <div class="card" style="padding:4px">${g.items.map((i) => `<div class="item">
          ${numBox(i.numbers, i.language)}<div class="grow"><div class="t1">${esc(i.kind === 'hymn' ? hymnTitle(i, i.language) : (i.scripture_ref || i.title))}</div>${statusChip(i.status)}</div>
          ${audBtn(i.hymn_id, false)}
          <button class="btn sm ${i.id === L.item_id ? 'primary' : ''}" data-open="${i.id}" data-l="${i.language || ''}">${i.id === L.item_id ? T('Showing', 'Ipinapakita') : T('Show', 'Ipakita')}</button>
          ${i.status !== 'done' ? `<button class="mini" data-done="${i.id}" title="${T('Mark as sung', 'Markahang naawit')}" aria-label="${T('Mark as sung', 'Markahang naawit')}">✓</button>` : ''}
        </div>`).join('')}</div>`).join('') || `<p class="muted">${T('No hymns in this line-up.', 'Walang himno sa line-up na ito.')}</p>`}`;
    const allItems = groupItems(snap).flatMap((g) => g.items);
    main.innerHTML = layout(wide ? wideNow({ it, L, lang, blocks, isLive, allItems, stateLine, controls }) : stateHtml + nowHtml, listHtml, audHtml);
    keepSide();
    bindHead();
    $$('[data-open]').forEach((b) => b.onclick = () => present(b.dataset.open, 0, b.dataset.l || null));
    $$('[data-done]').forEach((b) => b.onclick = async () => {
      const { error } = await sb.from('wh_service_items').update({ status: 'done' }).eq('id', b.dataset.done);
      if (error) { toast(error.message); return load(); }
      if (b.dataset.done === L.item_id) {
        // The sung hymn closes on every phone and the projector goes blank until you tap Show again.
        const { error: e2 } = await sb.rpc('wh_present', { p_service: sid, p_item: null, p_order_index: 0, p_line: null, p_language: null, p_blank: false });
        if (e2) toast(e2.message); else toast(T('Marked as sung. Viewers see today’s hymns until you show the next one.', 'Naawit na. Makikita ng viewers ang mga himno ngayon hanggang may ipakita ka.'));
      }
      load();
    });
    $$('[data-aud]').forEach((b) => b.onclick = () => playAud(b.dataset.aud));
    $$('[data-oi]').forEach((b) => b.onclick = () => present(L.item_id, +b.dataset.oi, lang));
    // Preview only changes this screen; the projector and phones stay as they are.
    $$('[data-pv]').forEach((b) => b.onclick = () => { const i = +b.dataset.pv; preview = preview && preview.item === L.item_id && preview.oi === i ? null : { item: L.item_id, oi: i }; draw(); });
    $$('[data-pl]').forEach((b) => b.onclick = () => present(L.item_id, L.order_index || 0, b.dataset.pl));
    const nx = $('#next'); if (nx) nx.onclick = () => {
      if (L.order_index < blocks.length - 1) return present(L.item_id, L.order_index + 1, lang);
      const idx = allItems.findIndex((x) => x.id === L.item_id); const n = allItems[idx + 1];
      if (n) present(n.id, 0, n.language || null); else toast(T('That was the last item.', 'Iyon na ang huling item.'));
    };
    const pv = $('#prev'); if (pv) pv.onclick = () => {
      if (L.order_index > 0) return present(L.item_id, L.order_index - 1, lang);
      const idx = allItems.findIndex((x) => x.id === L.item_id); const p = allItems[idx - 1];
      if (p) present(p.id, 0, p.language || null);
    };
    const bl = $('#blank'); if (bl) bl.onclick = () => present(L.item_id, L.order_index || 0, lang, !L.blank);
    const s1 = $('#start'); if (s1) s1.onclick = async () => {
      const { error } = await sb.from('wh_services').update({ status: 'live', test_run: false, started_at: new Date().toISOString() }).eq('id', sid);
      if (error) return toast(error.message);
      await sb.rpc('wh_present', { p_service: sid, p_item: L.item_id, p_order_index: L.order_index || 0, p_line: null, p_language: L.language, p_blank: !!L.blank });
      toast(T('The service is live', 'Live na ang pagsamba')); load();
    };
    const e1 = $('#end'); if (e1) e1.onclick = async () => {
      if (!confirm(T('End the service for everyone?', 'Tapusin ang pagsamba para sa lahat?'))) return;
      const { error } = await sb.from('wh_services').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', sid);
      if (error) return toast(error.message); load();
    };
    const t1 = $('#testStart'); if (t1) t1.onclick = async () => { const { error } = await sb.rpc('wh_start_test', { p_service: sid }); if (error) return toast(error.message); toast(T('Test started. Viewers follow now.', 'Nagsimula ang pagsubok.')); load(); };
    const t2 = $('#testEnd'); if (t2) t2.onclick = async () => { const { error } = await sb.rpc('wh_end_test', { p_service: sid }); if (error) return toast(error.message); toast(T('Test ended. This Sunday is back as it was.', 'Tapos ang pagsubok.')); load(); };
    const r1 = $('#reopen'); if (r1) r1.onclick = async () => { await sb.from('wh_services').update({ status: 'scheduled', ended_at: null }).eq('id', sid); load(); };
    // Private gathering: end, reopen, delete.
    const pe = $('#pEnd'); if (pe) pe.onclick = async () => {
      if (!confirm(T('End this gathering? Its projector goes blank and phones stop following.', 'Tapusin ang pagtitipong ito? Magiging blangko ang projector at titigil ang pagsunod ng mga phone.'))) return;
      const { error } = await sb.from('wh_services').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', sid);
      if (error) return toast(error.message); toast(T('Gathering ended', 'Tapos na ang pagtitipon')); load();
    };
    const pr = $('#pReopen'); if (pr) pr.onclick = async () => {
      const { error } = await sb.from('wh_services').update({ status: 'live', ended_at: null }).eq('id', sid);
      if (error) return toast(error.message); load();
    };
    const pdl = $('#pDel'); if (pdl) pdl.onclick = async () => {
      if (!confirm(T('Delete this private gathering? This cannot be undone.', 'Burahin ang pribadong pagtitipong ito? Hindi na ito maibabalik.'))) return;
      const { error } = await sb.from('wh_services').delete().eq('id', sid).eq('is_private', true);
      if (error) return toast(error.message); toast(T('Deleted', 'Nabura')); go('#/present');
    };
  };
  const bindHead = () => {
    const saveSo = async (patch) => {
      const v = { ...screenOpts(), ...Object.fromEntries($$('[data-so]').map((x) => [x.dataset.so, x.checked])), ...patch };
      let err;
      if (pid) {
        snap.service.screen_opts = v;
        ({ error: err } = await sb.from('wh_services').update({ screen_opts: v }).eq('id', sid));
      } else err = await saveSetting('screen', v);
      toast(err ? err.message : T('Projector updated', 'Na-update ang projector'));
    };
    $$('[data-st]').forEach((b) => b.onclick = () => { $$('[data-st]').forEach((x) => x.setAttribute('aria-pressed', x === b)); saveSo({ theme: b.dataset.st }); });
    $$('[data-so]').forEach((c) => c.onchange = () => saveSo({}));
    $$('[data-d]').forEach((b) => b.onclick = () => { date = b.dataset.d; main.innerHTML = spinner; load(); });
    const pd = $('#pd'); if (pd) pd.onchange = (e) => { if (e.target.value) { date = e.target.value; main.innerHTML = spinner; load(); } };
    const cs = $('#copyScr'); if (cs) cs.onclick = () => copyText(screenLink());
    const rq = $('#roomQr'); if (rq) rq.onclick = () => roomSheet();
    const pn = $('#privNew'); if (pn) pn.onclick = () => newPrivateSheet();
    const so = $('#srcOn'); if (so) so.onclick = async () => { setPrivSrc(sid, $('#srcPick').value); await syncFromList(true); load(); };
    const sf = $('#srcOff'); if (sf) sf.onclick = () => { setPrivSrc(sid, '__none'); draw(); };
  };
  const copyText = async (txt) => { try { await navigator.clipboard.writeText(txt); toast(T('Link copied', 'Nakopya ang link')); } catch { prompt(T('Copy this link', 'Kopyahin ang link na ito'), txt); } };
  // QR code for the phones in the room.
  const roomSheet = () => {
    const link = roomLink(); let qr = '';
    if (window.qrcode) { const c = window.qrcode(0, 'M'); c.addData(link); c.make(); qr = c.createSvgTag(6, 3); }
    openSheet(`<h2>📱 ${esc(snap.service.title)}</h2>
      <p class="muted">${T('Phones that scan this or open the link follow this gathering only. No sign-in needed.', 'Ang mga phone na mag-scan nito o magbukas ng link ang susunod sa pagtitipong ito lang. Walang sign-in.')}</p>
      <div class="qrbox">${qr}</div>
      <input type="text" readonly value="${esc(link)}" id="rml" aria-label="${T('Link', 'Link')}" style="margin-top:10px">
      <div class="row wrap" style="margin-top:8px">
        ${navigator.share ? `<button class="btn primary grow" id="rms">${T('Send the link', 'Ipadala ang link')}</button>` : ''}
        <button class="btn grow" id="rmc">${T('Copy link', 'Kopyahin ang link')}</button></div>
      <button class="btn wide" style="margin-top:14px" id="rmx">${T('Close', 'Isara')}</button>`, (s) => {
      const sh = $('#rms', s); if (sh) sh.onclick = () => navigator.share({ title: snap.service.title + ' · MGBC Hymns', text: T('Follow the hymns: ', 'Sumabay sa mga himno: ') + snap.service.title, url: link }).catch(() => {});
      $('#rmc', s).onclick = () => copyText(link);
      $('#rmx', s).onclick = closeSheet;
    });
  };
  // Start a private gathering from this day's line-up or one of My line-ups on this phone.
  const newPrivateSheet = () => {
    const opts = [];
    if (snap && (snap.items || []).length) opts.push({ v: 'svc', label: `${T('Line-up for', 'Line-up para sa')} ${fmtDate(date)}`, n: snap.items.length });
    for (const l of myLists()) if ((l.items || []).length) opts.push({ v: 'mine:' + l.id, label: l.name + (l.follow ? ` (${T('shared with me', 'ibinahagi sa akin')})` : ''), n: l.items.length });
    openSheet(`<h2>🔒 ${T('Present privately', 'I-present nang pribado')}</h2>
      <p class="muted">${T('Only the projector and phones at this gathering follow along. The church Live is not touched.', 'Ang projector at mga phone lang sa pagtitipong ito ang susunod. Hindi gagalawin ang Live ng simbahan.')}</p>
      <label class="t1" for="pgName">${T('Name of the gathering', 'Pangalan ng pagtitipon')}</label>
      <input type="text" id="pgName" maxlength="80" placeholder="${T('Bible study at the Santos home', 'Bible study sa bahay ng mga Santos')}" style="margin:6px 0 12px">
      <p class="t1" style="margin:0 0 6px">${T('Which line-up?', 'Aling line-up?')}</p>
      ${opts.length ? `<div class="checks">${opts.map((o, i) => `<label><input type="radio" name="pgSrc" value="${esc(o.v)}" ${i === 0 ? 'checked' : ''}> ${esc(o.label)} <span class="muted small">· ${o.n} ${T('items', 'item')}</span></label>`).join('')}</div>`
        : `<p class="muted">${T('No line-up to choose yet. Pick a day above that has a line-up, or make one in My line-ups.', 'Wala pang mapipiling line-up. Pumili ng araw sa itaas na may line-up, o gumawa sa Aking line-up.')}</p>`}
      <p class="muted small" style="margin:10px 0 0">${T('The Sunday line-up is copied, so marking hymns as sung here does not change it. You can also pick another day above first.', 'Kinokopya ang line-up ng Linggo, kaya hindi ito mababago ng pagmarka rito. Puwede ring pumili muna ng ibang araw sa itaas.')}</p>
      <button class="btn primary wide" id="pgGo" style="margin-top:12px" ${opts.length ? '' : 'disabled'}>▶ ${T('Start presenting privately', 'Simulan ang pribadong pag-present')}</button>
      <button class="btn wide" style="margin-top:10px" id="pgX">${T('Cancel', 'Kanselahin')}</button>`, (s) => {
      $('#pgX', s).onclick = closeSheet;
      $('#pgGo', s).onclick = async () => {
        const src = ($('input[name=pgSrc]:checked', s) || {}).value; if (!src) return;
        const name = $('#pgName', s).value.trim();
        let args = { p_name: name || T('Private gathering', 'Pribadong pagtitipon'), p_from_service: null, p_items: null };
        if (src === 'svc') args.p_from_service = sid;
        else { const l = myLists().find((x) => 'mine:' + x.id === src); args.p_items = (l.items || []).map((x) => ({ hymn_id: x.hymn_id, language: x.language || null })); }
        $('#pgGo', s).disabled = true;
        const { data: r, error } = await sb.rpc('wh_private_create', args);
        if (error) { $('#pgGo', s).disabled = false; return toast(/no hymns/.test(error.message) ? T('That line-up has no hymns.', 'Walang himno ang line-up na iyon.') : error.message); }
        if (src !== 'svc') setPrivSrc(r.id, src.slice(5));
        closeSheet(); go('#/present?p=' + encodeURIComponent(r.id));
      };
    });
  };
  main.innerHTML = spinner;
  await loadSettings().catch(() => {});
  await load();
  const off = onSnapshot(async (s) => { if (slug && s.service.slug === slug && !busy) { const prev = curItem() && curItem().hymn_id; snap = { ...s, service_id: sid }; if ((curItem() && curItem().hymn_id) !== prev) await ensureHymn(); draw(); } });
  // Admin edits (names, hymn words, numbers, times) show here without a reload.
  const onAdmin = () => { if (!busy) load(); };
  document.addEventListener('admin-changed', onAdmin);
  const onStore = (e) => { if (pid && (!e || e.key === null || e.key === 'mgbc.mine' || e.key === PSRC)) syncFromList().then((ch) => ch && load()); };
  const onVis = () => { if (document.visibilityState === 'visible') onStore(); };
  window.addEventListener('storage', onStore); document.addEventListener('visibilitychange', onVis);
  const key = (e) => { if (e.target.closest('input,textarea,select')) return; if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); $('#next') && $('#next').click(); } if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); $('#prev') && $('#prev').click(); } };
  document.addEventListener('keydown', key);
  // Keep the 🎹 buttons in step with the player without redrawing the whole screen.
  const onPlayer = () => $$('[data-aud]').forEach((b) => {
    const on = playingId() === b.dataset.aud, big = b.textContent.trim().length > 2;
    b.setAttribute('aria-pressed', on); b.classList.toggle('primary', on);
    if (big) b.textContent = '🎹 ' + (on ? T('Playing here', 'Tumutugtog dito') : T('Play audio', 'I-play ang audio'));
  });
  const onAuth = () => { if (snap) loadAudio().then(draw); };
  document.addEventListener('player', onPlayer); document.addEventListener('auth', onAuth);
  // Turning a laptop window narrow or wide switches between the phone page and the presenter view.
  const mq = matchMedia('(min-width: 1024px)'); const onMq = () => draw(); mq.addEventListener('change', onMq);
  return () => { mq.removeEventListener('change', onMq); document.body.classList.remove('pv-wide'); off(); if (topic) unsubscribe(topic); document.removeEventListener('keydown', key); document.removeEventListener('player', onPlayer); document.removeEventListener('auth', onAuth); document.removeEventListener('admin-changed', onAdmin); window.removeEventListener('storage', onStore); document.removeEventListener('visibilitychange', onVis); };
}

/* ================= PROJECTOR SCREEN =================
   Words only: no title, no verse labels, no buttons. Fills the whole screen. Tap once for full screen. */
export async function viewScreen(main, slug) {
  let snap = await getServiceSnapshot(slug).catch(() => null);
  const topic = 'wh-live-' + slug; subscribe(topic, 'slug');
  let tok = 0;
  let shown = null; // what the screen showed last: { item, oi, next }
  let nBlocks = 0; // verses in the hymn on screen, for the keyboard
  const draw = async () => {
    const my = ++tok;
    const L = (snap && snap.live) || {};
    const it = snap && (snap.items || []).find((i) => i.id === L.item_id);
    let inner = '', title = '', nextHtml = '', oi = null;
    const opts = snap && snap.service.private ? { ...(data.screen || {}), ...(snap.service.screen_opts || {}) } : (data.screen || {});
    if (it && !L.blank && snap.service.status !== 'ended') {
      if (it.kind === 'hymn' && it.hymn_id) {
        const h = await getHymn(it.hymn_id).catch(() => null);
        if (my !== tok) return;
        if (h) {
          const lang = pickLang(h, L.language || it.language);
          const blocks = hymnBlocks(h, lang); nBlocks = blocks.length;
          const i = L.order_index || 0; const b = blocks[i];
          const amen = needsAmen(blocks) && i === blocks.length - 1;
          if (b) inner = `<div class="s-text" id="st">${opts.labels ? `<span class="lbl">${esc(blockLabel(b, lang))}</span>` : ''}${b.lines.map((l) => esc(cleanLine(l))).join('<br>')}${amen ? '<br><span class="s-amen">Amen</span>' : ''}</div>`;
          oi = i;
          const nb = blocks[i + 1];
          if (b && nb) nextHtml = nb.lines.slice(0, 2).map((l) => esc(cleanLine(l))).join('<br>');
          if (opts.title) title = `<div class="s-title"><span>${esc(hymnTitle(h, lang))}</span><span>${esc(numText(h.numbers, lang))}</span></div>`;
        }
      } else inner = `<div class="s-text" id="st">${esc(it.scripture_ref || it.title || '')}</div>`;
    }
    if (my !== tok) return;
    // Clear (or nothing showing) is always a black screen, even in light mode.
    const cls = `screen${opts.theme === 'light' ? ' light' : ''}${inner ? '' : ' blank'}`;
    if (!opts.next) {
      main.innerHTML = `<div class="${cls}" id="scr">${title}<div class="s-body">${inner}</div></div>`;
      fit(); shown = null; return;
    }
    // Next-verse layout: the verse a little smaller, the first lines of the next verse faint at the bottom.
    const now = { item: it && it.id, oi, next: !!nextHtml };
    const dir = shown && now.item && shown.item === now.item && oi !== null && shown.oi !== null
      ? (oi === shown.oi + 1 ? 1 : oi === shown.oi - 1 ? -1 : 0) : 0;
    const oldCur = $('#st'), oldNext = $('#sn');
    const grab = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { el: el.cloneNode(true), r, fs: parseFloat(el.style.fontSize) || parseFloat(getComputedStyle(el).fontSize) }; };
    const before = dir ? { cur: grab(oldCur), next: grab(oldNext) } : null;
    main.innerHTML = `<div class="${cls} with-next" id="scr">${title}<div class="s-body">${inner}</div><div class="s-nextbox">${nextHtml ? `<div class="s-next" id="sn">${nextHtml}</div>` : ''}</div></div>`;
    fit();
    shown = now;
    if (!before || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cur = $('#st'), nxt = $('#sn'), scr = $('#scr'); if (!cur) return;
    const fs = parseFloat(cur.style.fontSize) || 40;
    const ghost = (g, z) => { if (!g) return null; const e = g.el; e.removeAttribute('id'); Object.assign(e.style, { position: 'fixed', left: g.r.left + 'px', top: g.r.top + 'px', width: g.r.width + 'px', margin: 0, fontSize: g.fs + 'px', zIndex: z, pointerEvents: 'none' }); scr.appendChild(e); return e; };
    const rc = cur.getBoundingClientRect();
    const T0 = { duration: 650, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'both' };
    if (dir === 1) {
      // The faint preview rises to the middle and becomes the verse; the old verse leaves upward.
      const from = before.next ? before.next.r : { top: window.innerHeight, height: 0, left: rc.left, width: rc.width };
      const dy = (from.top + from.height / 2) - (rc.top + rc.height / 2);
      const sc = before.next ? Math.max(0.2, before.next.fs / fs) : 0.5;
      cur.animate([{ transform: `translateY(${dy}px) scale(${sc})`, opacity: 0.3, filter: 'blur(1px)' }, { transform: 'none', opacity: 1, filter: 'none' }], T0);
      const old = ghost(before.cur, 2);
      if (old) old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-Math.max(rc.height * 0.6, window.innerHeight * 0.3)}px)`, opacity: 0 }], T0).onfinish = () => old.remove();
      if (nxt) nxt.animate([{ transform: 'translateY(6vh)', opacity: 0 }, { transform: 'none', opacity: 0.32 }], { ...T0, delay: 200 });
    } else {
      // Going back: the verse comes down from above; the one that was showing shrinks into the preview.
      cur.animate([{ transform: `translateY(${-Math.max(rc.height * 0.6, window.innerHeight * 0.3)}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], T0);
      const old = ghost(before.cur, 2);
      if (old && nxt) {
        const rn = nxt.getBoundingClientRect(); const o = before.cur.r;
        const dy = (rn.top + rn.height / 2) - (o.top + o.height / 2);
        const sc = Math.max(0.2, (parseFloat(nxt.style.fontSize) || fs * 0.45) / before.cur.fs);
        nxt.style.opacity = '0';
        old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${dy}px) scale(${sc})`, opacity: 0.3 }], T0).onfinish = () => { old.remove(); nxt.style.opacity = ''; };
      } else if (old) old.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10vh)' }], T0).onfinish = () => old.remove();
    }
  };
  const fit = () => {
    const el = $('#st'); if (!el) return;
    const box = el.parentElement; let lo = 16, hi = 400;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; el.style.fontSize = mid + 'px'; if (el.scrollHeight > box.clientHeight * 0.94 || el.scrollWidth > box.clientWidth * 0.96) hi = mid; else lo = mid; }
    el.style.fontSize = lo + 'px';
    const n = $('#sn'); if (n) {
      // The preview is about half the verse size and never wider than the screen.
      let f = Math.max(14, Math.round(lo * 0.5)); n.style.fontSize = f + 'px';
      const nb = n.parentElement; while (f > 12 && (n.scrollHeight > nb.clientHeight || n.scrollWidth > nb.clientWidth * 0.96)) { f -= 2; n.style.fontSize = f + 'px'; }
    }
  };
  const full = () => { const d = document.documentElement; if (!document.fullscreenElement && d.requestFullscreen) d.requestFullscreen().catch(() => {}); };
  main.addEventListener('click', full);
  // Keyboard (or a presentation clicker) on the projector computer works like the presenter's buttons.
  // Nothing appears on the screen. Only a device signed in as presenter or admin can move it.
  let kbusy = false;
  const move = async (itemId, oi, language, blank) => {
    const sid = snap && snap.service_id;
    if (kbusy || !snap || snap.service.status === 'ended') return;
    kbusy = true;
    let serviceId = sid;
    if (!serviceId) { const { data: r } = await sb.from('wh_services').select('id').eq('slug', slug).maybeSingle(); serviceId = r && r.id; if (serviceId) snap.service_id = serviceId; }
    const { data: Lr, error } = serviceId ? await sb.rpc('wh_present', { p_service: serviceId, p_item: itemId, p_order_index: oi, p_line: null, p_language: language, p_blank: !!blank }) : { error: true };
    kbusy = false;
    if (error) { console.warn('Projector keys need a presenter or admin sign-in on this computer.', error); return; }
    if (Lr && (!snap.live || (Lr.seq || 0) >= (snap.live.seq || 0))) { snap = { ...snap, live: { ...(snap.live || {}), ...Lr, is_live: snap.live ? snap.live.is_live : Lr.is_live } }; draw(); }
  };
  const key = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!snap || !auth.session || !hasRole('presenter', 'admin')) return;
    const L = snap.live || {}; const all = groupItems(snap).flatMap((g) => g.items);
    const idx = all.findIndex((x) => x.id === L.item_id); const it = all[idx];
    const lang = L.language || (it && it.language) || null; const oi = L.order_index || 0; const k = e.key;
    let act = null;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) act = () => {
      if (!it) { const f = all[0]; return f && move(f.id, 0, f.language || null, false); }
      if (L.blank) return move(it.id, oi, lang, false);
      if (oi < nBlocks - 1) return move(it.id, oi + 1, lang, false);
      const n = all[idx + 1]; if (n) move(n.id, 0, n.language || null, false);
    };
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) act = () => {
      if (!it) return;
      if (L.blank) return move(it.id, oi, lang, false);
      if (oi > 0) return move(it.id, oi - 1, lang, false);
      const pv = all[idx - 1]; if (pv) move(pv.id, 0, pv.language || null, false);
    };
    else if (['b', 'B', '.', 'w', 'W'].includes(k)) act = () => it && move(it.id, oi, lang, !L.blank);
    else if (k === 'Home') act = () => it && move(it.id, 0, lang, false);
    else if (k === 'End') act = () => it && nBlocks && move(it.id, nBlocks - 1, lang, false);
    else if (/^[1-9]$/.test(k)) act = () => it && +k <= nBlocks && move(it.id, +k - 1, lang, false);
    if (!act) return;
    e.preventDefault(); act();
  };
  document.addEventListener('keydown', key);
  // Safety net: if the live link dropped for any reason, catch up by itself.
  const poll = setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    const s = await getServiceSnapshot(slug).catch(() => null);
    if (!s || !s.service || !snap) return;
    const a = JSON.stringify([s.live, s.service.status, s.service.screen_opts, (s.items || []).map((i) => i.id)]);
    const b = JSON.stringify([snap.live, snap.service.status, snap.service.screen_opts, (snap.items || []).map((i) => i.id)]);
    if (a !== b && (!snap.live || !s.live || (s.live.seq || 0) >= (snap.live.seq || 0))) { snap = { ...s, service_id: snap.service_id }; draw(); }
  }, 15000);
  watchSettings(); await loadSettings().catch(() => {});
  const onSet = () => draw(); document.addEventListener('settings', onSet); document.addEventListener('admin-changed', onSet);
  await draw();
  const off = onSnapshot((s) => { if (s.service.slug === slug) { if (snap && snap.live && s.live && (s.live.seq || 0) < (snap.live.seq || 0)) return; snap = { ...s, service_id: snap && snap.service_id }; draw(); } });
  window.addEventListener('resize', fit);
  document.addEventListener('fullscreenchange', fit);
  return () => { off(); unsubscribe(topic); clearInterval(poll); document.removeEventListener('keydown', key); main.removeEventListener('click', full); window.removeEventListener('resize', fit); document.removeEventListener('fullscreenchange', fit); document.removeEventListener('settings', onSet); document.removeEventListener('admin-changed', onSet); };
}
function numText(numbers, lang) { const m = mainNum(numbers, lang); return m ? `${m.book === 'church' ? '#' : bookShort(m.book) + ' '}${m.n}` : ''; }

/* ================= ADMIN ================= */
export async function viewAdmin(main, q) {
  if (!needRole(main, ['admin'], 'Admin')) return;
  const tab = q.get('t') || 'team';
  const tabs = [['team', T('Team', 'Team')], ['hymns', T('Hymns', 'Mga himno')], ['books', T('Hymnbooks', 'Mga aklat')], ['times', T('Service times', 'Oras ng pagsamba')], ['audio', T('Audio files', 'Mga audio')]];
  main.innerHTML = `<h1>Admin</h1><div class="tabs">${tabs.map(([k, v]) => `<button data-t="${k}" aria-pressed="${k === tab}">${v}</button>`).join('')}</div><div id="ap">${spinner}</div>`;
  $$('[data-t]').forEach((b) => b.onclick = () => go('#/admin?t=' + b.dataset.t));
  const ap = $('#ap');
  if (tab === 'team') return adminTeam(ap);
  if (tab === 'books') return adminBooks(ap);
  if (tab === 'times') return adminTimes(ap);
  if (tab === 'hymns') return adminHymns(ap, q.get('id'));
  if (tab === 'audio') return adminAudio(ap);
}

/** Private church audio (admins only): upload MP3s, or zips of MP3s, into the wh-audio storage bucket.
 *  trinity/ holds the piano (Trinity MIDI) files, sung/ the sung recordings, both named th-NNN.mp3. */
async function adminAudio(ap) {
  const B = sb.storage.from('wh-audio');
  const count = async (dir) => { const { data: d } = await B.list(dir, { limit: 1000 }); return (d || []).filter((f) => /\.mp3$/i.test(f.name)).length; };
  const counts = async () => `${T('Piano', 'Piano')}: ${await count('trinity')} · ${T('Sung', 'Awit')}: ${await count('sung')}`;
  ap.innerHTML = `<div class="card"><b>${T('Private church audio', 'Pribadong audio ng simbahan')}</b>
    <p class="muted small">${T('Only admins can play these, inside the app. Name files like th-460.mp3 (Trinity Hymnal number). A .zip of MP3 files also works.', 'Admin lang ang makakapakinig, sa loob ng app. Pangalanan tulad ng th-460.mp3 (numero sa Trinity Hymnal). Puwede rin ang .zip ng mga MP3.')}</p>
    <p id="acount">${await counts()}</p>
    <div class="seg" role="group" aria-label="${T('Kind of audio', 'Uri ng audio')}" style="margin-bottom:10px">
      <button data-dir="trinity" aria-pressed="true">${T('Piano', 'Piano')}</button><button data-dir="sung" aria-pressed="false">${T('Sung', 'Awit')}</button></div>
    <label class="btn primary" for="afile" style="display:inline-block">${T('Choose MP3 or zip files', 'Pumili ng MP3 o zip')}</label>
    <input id="afile" type="file" accept=".mp3,.zip,audio/mpeg,application/zip" multiple class="sr-only">
    <div id="alog" class="small" style="margin-top:10px"></div></div>`;
  let dir = 'trinity';
  const dirBtns = [...ap.querySelectorAll('[data-dir]')];
  dirBtns.forEach((b) => b.onclick = () => { dir = b.dataset.dir; dirBtns.forEach((x) => x.setAttribute('aria-pressed', x === b)); });
  const log = $('#alog', ap), inp = $('#afile', ap);
  log.innerHTML = '<div id="aprog"></div>'; const prog = $('#aprog', log); let ok = 0, bad = 0;
  const put = async (name, blob) => {
    const parts = name.toLowerCase().split('/'), clean = parts.pop();
    if (!/\.mp3$/.test(clean)) return;
    const folder = parts.includes('sung') ? 'sung' : parts.includes('trinity') ? 'trinity' : dir; // a folder inside a zip wins
    const { error } = await B.upload(folder + '/' + clean, blob, { upsert: true, contentType: 'audio/mpeg', cacheControl: '31536000' });
    if (error) { bad++; log.insertAdjacentHTML('beforeend', `<div class="err">✕ ${esc(folder + '/' + clean)} ${esc(error.message)}</div>`); } else ok++;
    prog.textContent = T(`Uploaded ${ok} files`, `Na-upload ang ${ok} file`) + (bad ? T(` · ${bad} failed`, ` · ${bad} pumalya`) : '');
  };
  inp.onchange = async () => {
    const chosen = [...inp.files]; inp.value = '';
    for (const f of chosen) {
      if (/\.zip$/i.test(f.name)) {
        const { unzipSync } = await import('https://esm.sh/fflate@0.8.2');
        const entries = unzipSync(new Uint8Array(await f.arrayBuffer()));
        for (const [n, bytes] of Object.entries(entries)) await put(n, new Blob([bytes], { type: 'audio/mpeg' }));
      } else await put(f.name, f);
    }
    $('#acount', ap).textContent = await counts();
    toast(T('Upload finished', 'Tapos na ang upload'));
  };
}

async function adminTeam(ap) {
  const { data: d, error } = await sb.rpc('wh_admin_team');
  if (error) { ap.innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
  const roleBoxes = (uid, roles) => `<div class="checks">${['leader', 'presenter', 'admin'].map((r) => `<label><input type="checkbox" data-u="${uid}" value="${r}" ${roles.includes(r) ? 'checked' : ''}> ${esc(roleName(r))}</label>`).join('')}</div>`;
  ap.innerHTML = `
    <p class="muted small">${T('Team members sign up on the Sign in page and tap “Ask to join”. Their request shows here.', 'Mag-sign up ang team sa Sign in at pindutin ang “Humiling na sumali”. Lalabas dito ang hiling nila.')}</p>
    <h2>${T('Requests', 'Mga hiling')} (${d.requests.length})</h2>
    ${d.requests.map((r) => `<div class="card"><div class="t1">${esc(r.display_name || '')}</div><div class="muted small">${esc(r.email || '')}</div>
      <input type="text" data-n="${r.user_id}" value="${esc(r.display_name || '')}" style="margin:8px 0" aria-label="${T('Name', 'Pangalan')}">
      ${roleBoxes(r.user_id, r.wanted_roles || [])}
      <div class="row" style="margin-top:10px"><button class="btn primary sm" data-save="${r.user_id}">${T('Add to team', 'Idagdag sa team')}</button><button class="btn sm" data-dismiss="${r.user_id}">${T('Dismiss', 'Huwag tanggapin')}</button></div></div>`).join('') || `<p class="muted">${T('No requests.', 'Walang hiling.')}</p>`}
    <h2>${T('Team', 'Team')} (${d.team.length})</h2>
    ${d.team.map((m) => `<div class="card"><div class="row"><div class="grow"><div class="t1">${esc(m.display_name)}${m.test ? ` <span class="badge">${T('test account', 'test account')}</span>` : ''}</div><div class="muted small">${esc(m.email || '')}</div></div></div>
      <input type="text" data-n="${m.user_id}" value="${esc(m.display_name || '')}" style="margin:8px 0" aria-label="${T('Name', 'Pangalan')}">
      ${roleBoxes(m.user_id, m.roles || [])}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-save="${m.user_id}">${T('Save', 'I-save')}</button><button class="btn sm danger" data-remove="${m.user_id}">${T('Remove', 'Alisin')}</button></div></div>`).join('')}`;
  const save = async (uid, roles) => {
    const name = $(`[data-n="${uid}"]`, ap).value;
    const { error } = await sb.rpc('wh_admin_set_member', { p_user: uid, p_name: name, p_roles: roles });
    if (error) return toast(error.message);
    toast(T('Saved', 'Na-save')); if (uid === auth.me.user_id) await refreshMe(); adminTeam(ap);
  };
  $$('[data-save]', ap).forEach((b) => b.onclick = () => save(b.dataset.save, $$(`input[data-u="${b.dataset.save}"]:checked`, ap).map((i) => i.value)));
  $$('[data-remove]', ap).forEach((b) => b.onclick = () => { if (confirm(T('Remove from the team?', 'Alisin sa team?'))) save(b.dataset.remove, []); });
  $$('[data-dismiss]', ap).forEach((b) => b.onclick = async () => { await sb.rpc('wh_admin_dismiss_request', { p_user: b.dataset.dismiss }); adminTeam(ap); });
}

async function adminBooks(ap) {
  const { data: books, error } = await sb.from('wh_hymnbooks').select('*').order('position');
  if (error) { ap.innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
  ap.innerHTML = books.map((b) => `<div class="card" data-k="${esc(b.key)}">
      <div class="muted small">${b.is_primary ? T('Main number for line-ups', 'Pangunahing numero sa line-up') : ''}</div>
      <label class="f">${T('Name', 'Pangalan')}</label><input type="text" data-f="name" value="${esc(b.name)}">
      <label class="f">${T('Short label', 'Maikling tatak')}</label><input type="text" data-f="short_name" value="${esc(b.short_name || '')}">
      <label class="f">${T('Notes', 'Tala')}</label><input type="text" data-f="notes" value="${esc(b.notes || '')}">
      <div class="row" style="margin-top:10px"><button class="btn sm" data-save>${T('Save', 'I-save')}</button></div></div>`).join('') + `
    <div class="card"><b>${T('Add a hymnbook', 'Magdagdag ng aklat')}</b>
      <label class="f" for="nbn">${T('Name', 'Pangalan')}</label><input id="nbn" type="text" placeholder="${T('e.g. Baptist Hymnal', 'hal. Baptist Hymnal')}">
      <label class="f" for="nbs">${T('Short label', 'Maikling tatak')}</label><input id="nbs" type="text" placeholder="BH #">
      <label class="f" for="nbl">${T('Language', 'Wika')}</label><select id="nbl"><option value="en">English</option><option value="tl">Tagalog</option></select>
      <button class="btn primary" style="margin-top:12px" id="nb">${T('Add', 'Idagdag')}</button></div>`;
  $$('[data-k]', ap).forEach((card) => $('[data-save]', card).onclick = async () => {
    const patch = Object.fromEntries($$('[data-f]', card).map((i) => [i.dataset.f, i.value.trim() || null]));
    patch.updated_at = new Date().toISOString();
    const { error } = await sb.from('wh_hymnbooks').update(patch).eq('key', card.dataset.k);
    if (error) return toast(error.message); toast(T('Saved', 'Na-save')); loadBasics();
  });
  $('#nb', ap).onclick = async () => {
    const name = $('#nbn', ap).value.trim(); if (!name) return toast(T('Enter a name', 'Maglagay ng pangalan'));
    const key = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'book';
    const { error } = await sb.from('wh_hymnbooks').insert({ key, name, short_name: $('#nbs', ap).value.trim() || name, language: $('#nbl', ap).value, position: books.length + 1, is_primary: false });
    if (error) return toast(error.message); toast(T('Added', 'Naidagdag')); await loadBasics(); adminBooks(ap);
  };
}

async function adminTimes(ap) {
  const { data: secs, error } = await sb.from('wh_lineup_sections').select('*').order('position');
  if (error) { ap.innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
  ap.innerHTML = `<p class="muted small">${T('Live starts by itself 2 minutes before each start time. New days use these times.', 'Kusang magla-live 2 minuto bago ang bawat oras. Ang mga bagong araw ay gagamit ng mga oras na ito.')}</p>` +
    secs.map((s) => `<div class="card" data-k="${esc(s.key)}">
      <label class="f">${T('Name (English)', 'Pangalan (English)')}</label><input type="text" data-f="label_en" value="${esc(s.label_en)}">
      <label class="f">${T('Name (Tagalog)', 'Pangalan (Tagalog)')}</label><input type="text" data-f="label_tl" value="${esc(s.label_tl || '')}">
      <div class="row"><div class="grow"><label class="f">${T('Starts', 'Simula')}</label><input type="time" data-f="default_start" value="${esc((s.default_start || '').slice(0, 5))}"></div>
      <div class="grow"><label class="f">${T('Minutes', 'Minuto')}</label><input type="number" data-f="default_minutes" value="${s.default_minutes || 60}" min="10" max="600"></div></div>
      <div class="row"><div class="grow"><label class="f">${T('Fewest hymns', 'Pinakakaunti')}</label><input type="number" data-f="min_hymns" value="${s.min_hymns}" min="0" max="20"></div>
      <div class="grow"><label class="f">${T('Most hymns', 'Pinakamarami')}</label><input type="number" data-f="max_hymns" value="${s.max_hymns}" min="1" max="20"></div></div>
      <label class="f">${T('Led by', 'Pinangungunahan ng')}</label><select data-f="part"><option value="am" ${s.part !== 'pm' ? 'selected' : ''}>${T('Morning (AM) leader', 'Leader sa umaga (AM)')}</option><option value="pm" ${s.part === 'pm' ? 'selected' : ''}>${T('Afternoon (PM) leader', 'Leader sa hapon (PM)')}</option></select>
      <label class="toggle"><span>${T('In use', 'Ginagamit')}</span><input type="checkbox" data-f="active" ${s.active ? 'checked' : ''}></label>
      <button class="btn sm" data-save>${T('Save', 'I-save')}</button></div>`).join('') +
    `<div class="card"><b>${T('Update upcoming days', 'I-update ang mga susunod na araw')}</b><p class="muted small">${T('Days already made keep their old times. Tap to move upcoming days to the times above.', 'Ang mga araw na nagawa na ay may lumang oras. Pindutin para ilipat sa mga oras sa itaas.')}</p>
      <button class="btn" id="apply">${T('Apply to upcoming days', 'Ilapat sa mga susunod na araw')}</button></div>`;
  $$('[data-k]', ap).forEach((card) => $('[data-save]', card).onclick = async () => {
    const patch = {};
    for (const i of $$('[data-f]', card)) patch[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? +i.value : (i.value || null);
    const { error } = await sb.from('wh_lineup_sections').update(patch).eq('key', card.dataset.k);
    if (error) return toast(error.message); toast(T('Saved', 'Na-save')); loadBasics();
  });
  $('#apply', ap).onclick = async () => {
    const { data: svcs, error } = await sb.from('wh_services').select('id,service_date,status').gte('service_date', manilaToday()).neq('status', 'ended');
    if (error) return toast(error.message);
    const { data: ls } = await sb.from('wh_lineup_sections').select('*');
    let n = 0;
    for (const s of svcs || []) for (const l of ls || []) {
      if (!l.default_start) continue;
      const start = new Date(`${s.service_date}T${l.default_start.slice(0, 5)}:00+08:00`);
      const end = new Date(start.getTime() + (l.default_minutes || 60) * 60000);
      const { error: e2 } = await sb.from('wh_service_sections').update({ starts_at: start.toISOString(), ends_at: end.toISOString() }).eq('service_id', s.id).eq('section_key', l.key);
      if (!e2) n++;
    }
    toast(T(`Updated ${(svcs || []).length} day(s)`, `Na-update ang ${(svcs || []).length} araw`));
  };
}

/* Lyrics text format used by the hymn editor:
   [v1]           verse 1
   [c1]  or [r]   chorus / refrain
   lines...
   Blank line between blocks. "Order:" line lists the sung order (optional). */
function lyricsToText(h, lang) {
  const secs = (h.sections || []).filter((s) => s.language === lang);
  const order = (h.section_order && h.section_order[lang]) || [];
  const body = secs.map((s) => `[${s.section_key}]\n${s.lines.join('\n')}`).join('\n\n');
  return (order.length ? `Order: ${order.join(' ')}\n\n` : '') + body;
}
function textToLyrics(txt) {
  const out = []; let order = null; let cur = null;
  for (const raw of txt.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const om = line.match(/^order:\s*(.*)$/i); if (om) { order = om[1].split(/[\s,]+/).filter(Boolean); continue; }
    const hm = line.match(/^\[([a-z]+)(\d*)\]\s*$/i);
    if (hm) { const k = (hm[1] + hm[2]).toLowerCase(); const t = /^v/i.test(hm[1]) ? 'verse' : /^(c|k)/i.test(hm[1]) ? 'chorus' : /^r/i.test(hm[1]) ? 'refrain' : 'verse';
      cur = { key: k, type: t, number: t === 'verse' && hm[2] ? +hm[2] : null, lines: [] }; out.push(cur); continue; }
    if (!line.trim()) continue;
    if (!cur) { cur = { key: 'v' + (out.length + 1), type: 'verse', number: out.length + 1, lines: [] }; out.push(cur); }
    cur.lines.push(line.trim());
  }
  return { sections: out.filter((s) => s.lines.length), order: order || out.map((s) => s.key) };
}

async function adminHymns(ap, id) {
  if (!id) {
    ap.innerHTML = `<div class="search"><input id="hq" type="search" placeholder="${T('Find a hymn to edit: number or words', 'Hanapin ang himno: numero o salita')}" style="padding-left:14px"></div><div id="hr"></div>
      <button class="btn primary" style="margin-top:14px" id="newh">＋ ${T('Add a new hymn', 'Magdagdag ng bagong himno')}</button>`;
    const hq = $('#hq', ap), hr = $('#hr', ap);
    hq.oninput = debounce(async () => {
      const rows = hq.value.trim() ? await searchHymns(hq.value).catch(() => []) : [];
      hr.innerHTML = rows.length ? `<div class="list card" style="padding:4px">${rows.slice(0, 30).map((h) => `<a class="item" href="#/admin?t=hymns&id=${encodeURIComponent(h.id)}">${numBox(h.numbers, 'en')}<div class="grow"><div class="t1">${esc(hymnTitle(h, 'en'))}</div>${h.title_tl ? `<div class="t2">${esc(h.title_tl)}</div>` : ''}</div></a>`).join('')}</div>` : '';
    }, 220);
    $('#newh', ap).onclick = () => go('#/admin?t=hymns&id=__new');
    return;
  }
  const isNew = id === '__new';
  const h = isNew ? { id: '', title_en: '', title_tl: '', numbers: {}, sections: [], section_order: {}, languages: [] } : await getHymn(id, true);
  if (!h) { ap.innerHTML = `<p class="err">Not found</p>`; return; }
  const f = (k, label) => `<label class="f">${label}</label><input type="text" data-f="${k}" value="${esc(h[k] || '')}">`;
  ap.innerHTML = `<a class="btn sm" href="#/admin?t=hymns">‹ ${T('Back', 'Bumalik')}</a>
    <h2>${isNew ? T('New hymn', 'Bagong himno') : esc(h.title_en || h.title_tl)}</h2>
    <div class="card">${f('title_en', T('English title', 'Pamagat sa English'))}${f('title_tl', T('Tagalog title', 'Pamagat sa Tagalog'))}
      ${f('author', T('Words by', 'Titik ni'))}${f('translator', T('Tagalog translation by', 'Isinalin ni'))}${f('composer', T('Music by', 'Musika ni'))}${f('tune_name', T('Tune name', 'Pangalan ng himig'))}${f('meter', T('Meter', 'Sukat'))}</div>
    <div class="card"><b>${T('Numbers', 'Mga numero')}</b>
      ${data.books.map((b) => `<div class="row" style="margin-top:8px"><label class="grow small" for="n_${esc(b.key)}">${esc(b.name)}</label><input id="n_${esc(b.key)}" type="number" inputmode="numeric" data-num="${esc(b.key)}" value="${esc((h.numbers || {})[b.key] || '')}" style="max-width:130px"></div>`).join('')}</div>
    <div class="card"><b>${T('Words', 'Titik')}</b>
      <p class="muted small">${T('Start each part with [v1], [v2]… for verses or [c1] for the chorus. Leave a blank line between parts. Optional first line “Order: v1 c1 v2 c1” sets the sung order.', 'Simulan ang bawat bahagi sa [v1], [v2]… para sa talata o [c1] para sa koro. Mag-iwan ng blangkong linya sa pagitan. Ang “Order: v1 c1 v2 c1” sa unang linya ay ang ayos ng pag-awit.')}</p>
      <label class="f" for="ly_en">English</label><textarea id="ly_en">${esc(lyricsToText(h, 'en'))}</textarea>
      <label class="f" for="ly_tl">Tagalog</label><textarea id="ly_tl">${esc(lyricsToText(h, 'tl'))}</textarea></div>
    <div class="card"><b>${T('Listen (admins only)', 'Pakinggan (admin lang)')}</b>
      <p class="muted small">${[
        (h.media && h.media.midi_audio) ? T('Piano: Trinity Hymnal', 'Piano: Trinity Hymnal') + ' ' + esc(h.media.midi_audio.number) : T('No piano file yet.', 'Wala pang piano file.'),
        (h.media && h.media.sung_audio) ? T('Sung recording: yes', 'Inawit na recording: meron') : T('No sung recording yet.', 'Wala pang inawit na recording.'),
      ].join('<br>')}<br>${T('Files are added in Admin, Audio files.', 'Idinadagdag ang files sa Admin, Audio files.')}</p></div>
    <button class="btn primary wide" id="sv">${T('Save hymn', 'I-save ang himno')}</button><p id="svm"></p>`;
  $('#sv', ap).onclick = async () => {
    const p = { id: isNew ? null : h.id };
    for (const i of $$('[data-f]', ap)) p[i.dataset.f] = i.value;
    p.numbers = Object.fromEntries($$('[data-num]', ap).filter((i) => i.value).map((i) => [i.dataset.num, String(parseInt(i.value, 10))]));
    p.lyrics = {}; p.order = {};
    for (const lang of ['en', 'tl']) { const r = textToLyrics($('#ly_' + lang, ap).value); if (r.sections.length) { p.lyrics[lang] = r.sections; p.order[lang] = r.order; } }
    $('#sv', ap).disabled = true;
    const { data: saved, error } = await sb.rpc('wh_admin_save_hymn', { p });
    $('#sv', ap).disabled = false;
    if (error) { $('#svm', ap).innerHTML = `<span class="err">${esc(error.message)}</span>`; return; }
    forgetHymn(saved.id); toast(T('Saved', 'Na-save')); await loadBasics();
    go(`#/admin?t=hymns&id=${encodeURIComponent(saved.id)}`);
  };
}
