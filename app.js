/* StaffBook – Phase 1 app. Developed by : Nikhil */
(function () {
  'use strict';
  const CFG = window.SB_CONFIG || {};
  const APP = CFG.APP_NAME || 'StaffBook';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ST = { P: 'Present', HD: 'Half Day', AB: 'Absent', PL: 'Paid Leave', WO: 'Week Off' };
  const ROLE = { mainadmin: 'Main Admin', admin: 'Admin', manager: 'Manager', staff: 'Staff' };
  const BASIS = { month: 'Days in that month', '30': 'Fixed 30 days', '26': 'Fixed 26 days', working: 'Working days only (week-offs excluded)' };

  const S = {
    token: ls('sb_token') || '',
    me: null,
    firm: ls('sb_firm') || '',
    mobile: ls('sb_mobile') || '',
    login: { step: 'mobile', mobile: '', sentTo: '', msg: '', warn: '' },
    attDate: '',
    teamTab: 'staff',
    myMonth: ''
  };
  const app = document.getElementById('app');

  // ---------------- helpers ----------------
  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { return null; }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function val(id) { const e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function initials(n) { return String(n || '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return ymd(new Date()); }
  function addDays(s, n) { const p = s.split('-').map(Number); const d = new Date(p[0], p[1] - 1, p[2] + n); return ymd(d); }
  function niceDate(s) { const p = s.split('-').map(Number); const d = new Date(p[0], p[1] - 1, p[2]); return DAYS[d.getDay()] + ', ' + p[2] + ' ' + d.toLocaleString('en-IN', { month: 'short' }) + ' ' + p[0]; }
  function device() { const u = navigator.userAgent; const m = u.match(/\(([^)]+)\)/); return (m ? m[1] : u).slice(0, 80); }

  let loadCount = 0;
  function loading(on) {
    loadCount += on ? 1 : -1;
    document.getElementById('loader').classList.toggle('hidden', loadCount <= 0);
  }
  let toastT;
  function toast(msg, bad) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), bad ? 4500 : 2500);
  }
  function modal(html) {
    const m = document.getElementById('modal');
    document.getElementById('modalBody').innerHTML = html;
    m.classList.remove('hidden');
  }
  function closeModal() { document.getElementById('modal').classList.add('hidden'); }
  document.getElementById('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

  async function api(action, data, quiet) {
    if (!CFG.API_URL || CFG.API_URL.indexOf('http') !== 0) throw new Error('App not configured: put the Web App URL in config.js');
    if (!quiet) loading(true);
    try {
      let r;
      try {
        r = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action, token: S.token }, data || {})) });
      } catch (e) { throw new Error('Cannot reach server. Check your internet.'); }
      const j = await r.json();
      if (!j.ok) {
        const e = new Error(j.error || 'Something went wrong'); e.code = j.code;
        if (j.code === 'AUTH') { clearLogin(); route(); }
        if (j.code === 'MUST_CHANGE') { if (S.me) S.me.mustChange = true; go('#/password'); }
        throw e;
      }
      return j;
    } finally { if (!quiet) loading(false); }
  }

  function clearLogin() { S.token = ''; S.me = null; ls('sb_token', null); S.login = { step: 'mobile', mobile: S.mobile, sentTo: '', msg: '', warn: '' }; }

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  window.addEventListener('hashchange', route);

  function firmList() { return (S.me && S.me.firms) || []; }
  function curFirm() { return firmList().find(f => f.id === S.firm) || firmList()[0] || null; }
  function hasPerm(p) { return S.me && S.me.perms.indexOf(p) >= 0; }
  function isAdmin() { return S.me && (S.me.role === 'admin' || S.me.role === 'mainadmin'); }

  // ---------------- layout ----------------
  function page(title, body, opts) {
    opts = opts || {};
    const firms = firmList();
    const sel = opts.firmSel && firms.length > 1
      ? '<select class="firmsel" id="firmSel">' + firms.map(f => '<option value="' + esc(f.id) + '"' + (f.id === (curFirm() || {}).id ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') + '</select>'
      : (opts.firmSel && firms.length === 1 ? '<span class="muted" style="color:#cfe0e6">' + esc(firms[0].name) + '</span>' : '');
    app.innerHTML =
      '<div class="top">' + (opts.back ? '<button class="back" id="backBtn">‹</button>' : '') + '<h1>' + esc(title) + '</h1>' + sel + '</div>' +
      '<div class="wrap">' + body + '</div>' + (opts.noNav ? '' : nav());
    if ($('#backBtn')) $('#backBtn').onclick = () => history.length > 1 ? history.back() : go('#/home');
    if ($('#firmSel')) $('#firmSel').onchange = e => { S.firm = e.target.value; ls('sb_firm', S.firm); route(); };
  }

  function nav() {
    const h = location.hash || '#/home';
    const items = [['#/home', '⌂', 'Home']];
    if (curFirm() && hasPerm('att_view')) items.push(['#/attendance', '☑', 'Attendance']);
    if (curFirm() && (hasPerm('staff_view') || isAdmin())) items.push(['#/team', '👥', 'Team']);
    if (S.me.onPayroll) items.push(['#/my', '📅', 'My Days']);
    items.push(['#/account', '⚙', 'Account']);
    return '<nav class="nav">' + items.map(i => '<a href="' + i[0] + '" class="' + (h.indexOf(i[0]) === 0 ? 'on' : '') + '"><span class="i">' + i[1] + '</span>' + i[2] + '</a>').join('') + '</nav>';
  }

  // ---------------- router ----------------
  async function route() {
    closeModal();
    if (!S.token) return renderLogin();
    if (!S.me) {
      try { S.me = (await api('me')).profile; } catch (e) { if (!S.token) return; app.innerHTML = '<div class="login"><div class="err">' + esc(e.message) + '</div><button class="btn" id="retry">Retry</button></div>'; $('#retry').onclick = route; return; }
      if (!curFirm() && firmList().length) S.firm = firmList()[0].id;
      if (curFirm()) S.firm = curFirm().id;
    }
    if (S.me.mustChange) return renderPassword(true);
    const h = (location.hash || '#/home').split('/');
    const v = h[1] || 'home';
    try {
      if (v === 'attendance') return await renderAttendance();
      if (v === 'team') return await renderTeam();
      if (v === 'user') return await renderUser(h[2] || '', h[3] || '');
      if (v === 'firms') return await renderFirms();
      if (v === 'my') return await renderMy();
      if (v === 'account') return renderAccount();
      if (v === 'password') return renderPassword(false);
      return renderHome();
    } catch (e) { toast(e.message, true); }
  }

  // ================= LOGIN =================
  function renderLogin() {
    const L = S.login;
    let body = '';
    const msg = (L.msg ? '<div class="info">' + esc(L.msg) + '</div>' : '') + (L.warn ? '<div class="warnbox">' + esc(L.warn) + '</div>' : '');
    if (L.step === 'mobile') {
      body = msg +
        '<label class="f"><span>Mobile number</span><input type="tel" id="mob" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" value="' + esc(L.mobile || S.mobile) + '"></label>' +
        '<button class="btn" id="getOtp">Get OTP on WhatsApp</button>' +
        '<div class="center"><button class="link" id="toPwd">Login with password instead</button></div>';
    } else if (L.step === 'otp') {
      body = msg +
        '<div class="muted center" style="margin-bottom:12px">OTP sent to ' + esc(L.sentTo) + '</div>' +
        '<label class="f"><input type="tel" id="otp" class="otp" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code"></label>' +
        '<button class="btn" id="verify">Verify &amp; Login</button>' +
        '<div class="center"><button class="link" id="resend">Resend OTP</button> · <button class="link" id="toPwd">Login with password</button></div>' +
        '<div class="center"><button class="link" id="emailOtp" style="font-size:12px;color:#7a8a96">Main admin: send OTP to email</button></div>' +
        '<div class="center"><button class="link" id="chg" style="color:#7a8a96">Change number</button></div>';
    } else if (L.step === 'password') {
      body = msg +
        '<label class="f"><span>Mobile number</span><input type="tel" id="mob" inputmode="numeric" maxlength="10" value="' + esc(L.mobile || S.mobile) + '"></label>' +
        '<label class="f"><span>Password</span><input type="password" id="pwd" autocomplete="current-password"></label>' +
        '<button class="btn" id="pwdLogin">Login</button>' +
        '<div class="center"><button class="link" id="forgot">Forgot password?</button> · <button class="link" id="toOtp">Login with OTP</button></div>';
    } else if (L.step === 'forgot') {
      body = msg +
        '<div class="muted center" style="margin-bottom:12px">OTP sent to ' + esc(L.sentTo) + '</div>' +
        '<label class="f"><span>OTP</span><input type="tel" id="otp" class="otp" inputmode="numeric" maxlength="6"></label>' +
        '<label class="f"><span>New password (min 6 characters)</span><input type="password" id="np1" autocomplete="new-password"></label>' +
        '<label class="f"><span>Confirm new password</span><input type="password" id="np2" autocomplete="new-password"></label>' +
        '<button class="btn" id="doReset">Set password &amp; Login</button>' +
        '<div class="center"><button class="link" id="toPwd">Back</button></div>';
    }
    app.innerHTML = '<div class="login"><div class="logo"><img src="icon-192.png" alt=""><h2>' + esc(APP) + '</h2><div class="muted">Attendance &amp; Salary</div></div>' + body +
      '<div class="credit">Developed by : Nikhil</div></div>';

    const mobile = () => { const m = val('mob') || L.mobile; L.mobile = m; S.mobile = m; ls('sb_mobile', m); return m; };
    const set = (step, extra) => { Object.assign(L, { step: step, msg: '', warn: '' }, extra || {}); renderLogin(); };
    const fail = e => { L.msg = ''; L.warn = e.message; renderLogin(); };
    const done = j => { S.token = j.token; ls('sb_token', j.token); S.me = j.profile; if (firmList().length && !curFirm()) S.firm = firmList()[0].id; S.login = { step: 'mobile', mobile: '', sentTo: '', msg: '', warn: '' }; go('#/home'); };

    const sendOtp = async (channel, forStep) => {
      try {
        const j = await api('sendOtp', { mobile: L.mobile || mobile(), channel: channel });
        set(forStep, { sentTo: j.sentTo });
        if (channel !== 'email' && j.helperOnline === false) { L.warn = 'WhatsApp service looks offline right now. If the OTP does not arrive in a minute, use your password.'; renderLogin(); }
      } catch (e) { fail(e); }
    };

    on('getOtp', () => { mobile(); sendOtp('whatsapp', 'otp'); });
    on('resend', () => sendOtp('whatsapp', L.step));
    on('emailOtp', () => sendOtp('email', 'otp'));
    on('toPwd', () => set('password'));
    on('toOtp', () => set('mobile'));
    on('chg', () => set('mobile'));
    on('verify', async () => { try { done(await api('verifyOtp', { mobile: L.mobile, otp: val('otp'), device: device() })); } catch (e) { fail(e); } });
    on('pwdLogin', async () => { try { done(await api('loginPassword', { mobile: mobile(), password: $('#pwd').value, device: device() })); } catch (e) { fail(e); } });
    on('forgot', () => { mobile(); if (!L.mobile) return fail(new Error('Enter your mobile number first')); sendOtp('whatsapp', 'forgot'); });
    on('doReset', async () => {
      if ($('#np1').value !== $('#np2').value) return fail(new Error('Passwords do not match'));
      try { done(await api('resetWithOtp', { mobile: L.mobile, otp: val('otp'), newPassword: $('#np1').value, device: device() })); } catch (e) { fail(e); }
    });
    $$('input', app).forEach(i => i.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const b = $('#verify') || $('#pwdLogin') || $('#doReset') || $('#getOtp'); if (b) b.click();
    }));
  }

  function on(id, fn) { const e = document.getElementById(id); if (e) e.onclick = fn; }

  // ================= CHANGE PASSWORD =================
  function renderPassword(forced) {
    const body =
      (forced ? '<div class="warnbox">For your security, please set your own password before continuing.</div>' : '') +
      '<div class="card">' +
      (forced ? '' : '<label class="f"><span>Current password</span><input type="password" id="op" autocomplete="current-password"></label>') +
      '<label class="f"><span>New password (min 6 characters)</span><input type="password" id="np1" autocomplete="new-password"></label>' +
      '<label class="f"><span>Confirm new password</span><input type="password" id="np2" autocomplete="new-password"></label>' +
      '<button class="btn" id="save">Save password</button></div>' +
      (forced ? '<div class="center"><button class="link" id="lo">Log out</button></div>' : '');
    page(forced ? 'Set your password' : 'Change password', body, { back: !forced, noNav: forced });
    on('save', async () => {
      if ($('#np1').value !== $('#np2').value) return toast('Passwords do not match', true);
      try {
        const j = await api('changePassword', { oldPassword: forced ? '' : $('#op').value, newPassword: $('#np1').value });
        S.me = j.profile; toast('Password saved'); go('#/home');
      } catch (e) { toast(e.message, true); }
    });
    on('lo', logout);
  }

  async function logout() {
    try { await api('logout'); } catch (_) { }
    clearLogin(); go('#/home'); route();
  }

  // ================= HOME =================
  function renderHome() {
    const f = curFirm();
    const tiles = [];
    if (f && hasPerm('att_view')) tiles.push(['#/attendance', '☑', 'Attendance']);
    if (f && (hasPerm('staff_view') || isAdmin())) tiles.push(['#/team', '👥', 'Staff & Team']);
    if (S.me.role === 'mainadmin') tiles.push(['#/firms', '🏢', 'Firms']);
    if (S.me.onPayroll) tiles.push(['#/my', '📅', 'My Attendance']);
    tiles.push(['#/account', '⚙', 'Account']);
    const soon = [['📍', 'Punch In/Out'], ['💰', 'Salary'], ['🙂', 'Face Kiosk']];
    let body = '<div class="hello">Hello,<b>' + esc(S.me.name) + ' <span class="badge ' + esc(S.me.role) + '">' + ROLE[S.me.role] + '</span></b></div>';
    if (!firmList().length && S.me.role === 'mainadmin') body += '<div class="info">Start by creating your first firm.</div>';
    if (!firmList().length && S.me.role !== 'mainadmin' && !S.me.onPayroll) body += '<div class="warnbox">No firm is assigned to you yet. Ask the main admin.</div>';
    body += '<div class="tiles">' + tiles.map(t => '<button class="tile" data-h="' + t[0] + '"><span class="i">' + t[1] + '</span><span>' + t[2] + '</span></button>').join('') + '</div>';
    body += '<div class="sec">Coming next</div><div class="tiles">' + soon.map(t => '<div class="tile soon"><span class="i">' + t[0] + '</span><span>' + t[1] + '</span></div>').join('') + '</div>';
    body += '<div class="credit">Developed by : Nikhil</div>';
    page(APP, body, { firmSel: true });
    $$('.tile[data-h]').forEach(b => b.onclick = () => go(b.dataset.h));
  }

  // ================= ATTENDANCE BOARD =================
  async function renderAttendance() {
    const f = curFirm();
    if (!f) return go('#/home');
    const today = todayStr();
    if (!S.attDate || S.attDate > today) S.attDate = today;
    const j = await api('getAttendance', { firmId: f.id, date: S.attDate });
    const list = j.list;
    const cnt = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0, '': 0 };
    list.forEach(s => { cnt[s.status || ''] = (cnt[s.status || ''] || 0) + 1; });
    const sum = [['Present', cnt.P, 'P'], ['Half Day', cnt.HD, 'HD'], ['Absent', cnt.AB, 'AB'], ['Paid Leave', cnt.PL, 'PL'], ['Week Off', cnt.WO, 'WO'], ['Not marked', cnt[''], '']];
    let body =
      '<div class="datebar"><button id="prev">‹</button><input type="date" id="dt" max="' + j.today + '" value="' + S.attDate + '"><button id="next"' + (S.attDate >= j.today ? ' disabled' : '') + '>›</button></div>' +
      '<div class="muted center" style="margin:-4px 0 10px">' + niceDate(S.attDate) + '</div>' +
      '<div class="summary">' + sum.map(x => '<div><small>' + x[0] + '</small><b class="tag ' + x[2] + '">' + x[1] + '</b></div>').join('') + '</div>' +
      '<input type="text" class="search" id="q" placeholder="Search staff">';
    if (!list.length) body += '<div class="card muted center">No staff in this firm yet.</div>';
    body += '<div id="list">' + list.map(s => staffCard(s, j.canMark)).join('') + '</div>';
    page('Attendance', body, { firmSel: true });

    on('prev', () => { S.attDate = addDays(S.attDate, -1); renderAttendance().catch(e => toast(e.message, true)); });
    on('next', () => { S.attDate = addDays(S.attDate, 1); renderAttendance().catch(e => toast(e.message, true)); });
    $('#dt').onchange = e => { if (e.target.value) { S.attDate = e.target.value > j.today ? j.today : e.target.value; renderAttendance().catch(er => toast(er.message, true)); } };
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.staff').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };

    renderAttendanceRebind(list, j, f);
  }

  // Re-render only the counters + rebind after one card changes (no full reload)
  function renderAttendanceRebind(list, j, f) {
    const cnt = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0, '': 0 };
    list.forEach(s => { cnt[s.status || ''] = (cnt[s.status || ''] || 0) + 1; });
    const vals = [cnt.P, cnt.HD, cnt.AB, cnt.PL, cnt.WO, cnt['']];
    $$('.summary b').forEach((b, i) => b.textContent = vals[i]);
    $$('.st button').forEach(b => {
      if (b._bound) return; b._bound = true;
      b.onclick = async () => {
        const card = b.closest('.staff'); const id = card.dataset.id; const s = list.find(x => x.id === id);
        const next = s.status === b.dataset.s ? '' : b.dataset.s;
        try {
          const r = await api('markAttendance', { firmId: f.id, date: S.attDate, userId: id, status: next }, true);
          s.status = r.record.status; s.updatedBy = r.record.updatedBy;
          card.outerHTML = staffCard(s, j.canMark); renderAttendanceRebind(list, j, f);
        } catch (e) { toast(e.message, true); }
      };
    });
    $$('.staff .h').forEach(h => { if (h._bound) return; h._bound = true; h.onclick = () => dayLog(list.find(x => x.id === h.closest('.staff').dataset.id), j.canMark, f); });
  }

  function staffCard(s, canMark) {
    const right = s.status ? '<span class="tag ' + s.status + '">' + ST[s.status] + '</span>' : (s.weekOffDay ? '<span class="tag WO">Week-off day</span>' : '<span class="muted">Not marked</span>');
    const meta = [];
    if (s.shift) meta.push('Shift ' + s.shift);
    if (s.punchIn) meta.push('In ' + s.punchIn + (s.punchOut ? ' · Out ' + s.punchOut : ''));
    if (s.weekOffDay) meta.push('Week off ' + (s.weekOffPaid ? '(paid)' : '(unpaid)'));
    if (s.note) meta.push('📝 ' + s.note);
    if (s.updatedBy) meta.push('by ' + s.updatedBy);
    const btns = canMark ? '<div class="st">' + ['P', 'HD', 'AB', 'PL', 'WO'].map(k => '<button data-s="' + k + '" class="' + k + (s.status === k ? ' on' : '') + '">' + k + '</button>').join('') + '</div>' : '';
    return '<div class="staff" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '"><div class="h"><b>' + esc(s.name) + (s.role !== 'staff' ? ' <span class="badge ' + s.role + '">' + ROLE[s.role] + '</span>' : '') + '</b>' + right + '</div>' +
      (meta.length ? '<div class="meta">' + esc(meta.join(' · ')) + '</div>' : '') + btns + '</div>';
  }

  async function dayLog(s, canMark, f) {
    let log = [];
    try { log = (await api('getDayLog', { userId: s.id, date: S.attDate })).log; } catch (e) { return toast(e.message, true); }
    const line = l => {
      if (l.action === 'att_mark') return (l.d.to === 'Cleared' ? 'Cleared mark' : 'Marked ' + l.d.to) + (l.d.from ? ' (was ' + l.d.from + ')' : '');
      if (l.action === 'att_note') return 'Note: ' + (l.d.note || '(removed)');
      return l.action;
    };
    modal('<h3>' + esc(s.name) + '</h3><div class="muted">' + niceDate(S.attDate) + '</div>' +
      (log.length ? log.map(l => '<div class="log"><b>' + esc(line(l)) + '</b><br><span class="muted">By ' + esc(l.by) + ' on ' + esc(l.ts) + '</span></div>').join('') : '<div class="muted" style="margin:12px 0">No changes recorded for this day.</div>') +
      (canMark ? '<label class="f" style="margin-top:12px"><span>Note</span><textarea id="note" rows="2" maxlength="300">' + esc(s.note) + '</textarea></label><button class="btn" id="saveNote">Save note</button>' : '') +
      '<div class="gap"></div><button class="btn ghost" id="closeM">Close</button>');
    on('closeM', closeModal);
    on('saveNote', async () => {
      try {
        const r = await api('markAttendance', { firmId: f.id, date: S.attDate, userId: s.id, status: s.status, note: val('note') });
        s.note = r.record.note; closeModal(); toast('Note saved'); renderAttendance();
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= TEAM =================
  async function renderTeam() {
    const f = curFirm();
    const tabs = [];
    if (f && (hasPerm('staff_view') || isAdmin())) tabs.push(['staff', 'Staff']);
    if (isAdmin()) tabs.push(['managers', 'Managers']);
    if (S.me.role === 'mainadmin') tabs.push(['admins', 'Admins']);
    if (!tabs.length) return go('#/home');
    if (!tabs.some(t => t[0] === S.teamTab)) S.teamTab = tabs[0][0];
    const kind = S.teamTab;
    const j = await api('listTeam', { kind: kind, firmId: f ? f.id : '' });
    const fname = id => (firmList().find(x => x.id === id) || {}).name || '';
    let body = (tabs.length > 1 ? '<div class="tabs">' + tabs.map(t => '<button data-t="' + t[0] + '" class="' + (t[0] === kind ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>' : '') +
      '<input type="text" class="search" id="q" placeholder="Search by name or mobile">';
    const sub = u => {
      if (kind === 'staff') return u.mobile + (u.payType ? ' · ' + u.payType + ' ₹' + Number(u.salary || 0).toLocaleString('en-IN') : '');
      return u.mobile + ' · ' + (u.role === 'mainadmin' ? 'All firms' : u.accessFirms.map(fname).filter(Boolean).join(', '));
    };
    body += j.users.length ? j.users.map(u =>
      '<div class="li" data-id="' + esc(u.id) + '" data-n="' + esc((u.name + ' ' + u.mobile).toLowerCase()) + '"><div class="av">' + esc(initials(u.name)) + '</div><div class="t"><b>' + esc(u.name) + '</b><small>' + esc(sub(u)) + '</small></div>' +
      (u.role !== 'staff' ? '<span class="badge ' + u.role + '">' + ROLE[u.role] + '</span>' : '') + (!u.active ? ' <span class="badge off">Inactive</span>' : '') + '</div>').join('')
      : '<div class="card muted center">Nobody here yet.</div>';
    const canAdd = kind === 'staff' ? (isAdmin() || hasPerm('staff_add')) : (kind === 'managers' ? isAdmin() : S.me.role === 'mainadmin');
    if (canAdd) body += '<button class="fab" id="add">＋ Add ' + (kind === 'staff' ? 'Staff' : kind === 'managers' ? 'Manager' : 'Admin') + '</button>';
    page(kind === 'staff' ? 'Staff' : 'Team', body, { firmSel: kind === 'staff' });
    $$('.tabs button').forEach(b => b.onclick = () => { S.teamTab = b.dataset.t; renderTeam().catch(e => toast(e.message, true)); });
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.li').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
    $$('.li').forEach(li => li.onclick = () => go('#/user/' + li.dataset.id));
    on('add', () => go('#/user/new/' + (kind === 'staff' ? 'staff' : kind === 'managers' ? 'manager' : 'admin')));
  }

  // ================= USER FORM =================
  async function renderUser(id, newRole) {
    let u;
    if (id === 'new') {
      const f = curFirm();
      u = { id: '', name: '', mobile: '', role: newRole || 'staff', firmId: f ? f.id : '', accessFirms: [], perms: [], onPayroll: (newRole || 'staff') === 'staff',
        payType: 'monthly', salary: '', weekOff: ['0'], weekOffPaid: true, selfie: false, breakOn: false, breakMin: '', shiftStart: '', shiftEnd: '', joinDate: todayStr(), active: true, canEdit: true, canReset: false };
    } else {
      u = (await api('getUser', { id: id })).user;
    }
    const me = S.me;
    const isMainSelf = u.role === 'mainadmin';
    const ro = !u.canEdit;
    const dis = ro ? ' disabled' : '';
    const roleOpts = [['staff', 'Staff']];
    if (isAdmin()) roleOpts.push(['manager', 'Manager']);
    if (me.role === 'mainadmin') roleOpts.push(['admin', 'Admin']);
    const firmLocked = ro || (u.id && me.role !== 'mainadmin');
    const firms = firmList();

    let b = '';
    if (ro) b += '<div class="warnbox">You can view this person but cannot edit them.</div>';
    if (u.id && u.mustChange) b += '<div class="info">Has not set a personal password yet (using default).</div>';
    b += '<div class="card">' +
      '<label class="f"><span>Full name</span><input type="text" id="name" value="' + esc(u.name) + '"' + dis + '></label>' +
      '<label class="f"><span>Mobile number (login ID)</span><input type="tel" id="mobile" maxlength="10" inputmode="numeric" value="' + esc(u.mobile) + '"' + dis + '></label>' +
      (isMainSelf ? '' : '<label class="f"><span>Role</span><select id="role"' + (ro || me.role === 'manager' ? ' disabled' : '') + '>' +
        roleOpts.concat(roleOpts.some(r => r[0] === u.role) ? [] : [[u.role, ROLE[u.role]]]).map(r => '<option value="' + r[0] + '"' + (r[0] === u.role ? ' selected' : '') + '>' + r[1] + '</option>').join('') + '</select></label>') +
      (isMainSelf ? '' : '<label class="chk"><input type="checkbox" id="active"' + (u.active ? ' checked' : '') + dis + '> Active (can log in)</label>') +
      '</div>';

    // access (manager / admin)
    b += '<div id="accessBox"><div class="sec">Firm access</div><div class="card">' +
      firms.map(f => '<label class="chk"><input type="checkbox" class="af" value="' + esc(f.id) + '"' + (u.accessFirms.indexOf(f.id) >= 0 ? ' checked' : '') + dis + '> ' + esc(f.name) + '</label>').join('') +
      '</div></div>';
    b += '<div id="permBox"><div class="sec">Manager can</div><div class="card">' +
      me.permList.map(p => '<label class="chk"><input type="checkbox" class="pm" value="' + p[0] + '"' + (u.perms.indexOf(p[0]) >= 0 ? ' checked' : '') + dis + '> ' + esc(p[1]) + '</label>').join('') +
      '</div></div>';

    // payroll
    b += '<div id="payToggle" class="card"><label class="chk" style="border:0"><input type="checkbox" id="onPayroll"' + (u.onPayroll ? ' checked' : '') + dis + '> Also on staff list (gets salary &amp; marks attendance)</label></div>';
    b += '<div id="payBox"><div class="sec">Salary &amp; attendance</div><div class="card">' +
      '<label class="f"><span>Firm</span><select id="firmId"' + (firmLocked ? ' disabled' : '') + '>' +
        (firms.some(f => f.id === u.firmId) || !u.firmId ? '' : '<option value="' + esc(u.firmId) + '" selected>' + esc(u.firmName) + '</option>') +
        firms.map(f => '<option value="' + esc(f.id) + '"' + (f.id === u.firmId ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') + '</select>' +
        (u.id && me.role !== 'mainadmin' ? '<small class="muted">Only the main admin can move staff to another firm.</small>' : '') + '</label>' +
      '<div class="row2"><label class="f"><span>Pay type</span><select id="payType"' + dis + '>' +
        [['monthly', 'Monthly'], ['daily', 'Daily'], ['hourly', 'Hourly']].map(p => '<option value="' + p[0] + '"' + (p[0] === u.payType ? ' selected' : '') + '>' + p[1] + '</option>').join('') + '</select></label>' +
      '<label class="f"><span id="salLbl">Salary (₹)</span><input type="number" id="salary" min="0" step="any" inputmode="decimal" value="' + esc(u.salary) + '"' + dis + '></label></div>' +
      '<label class="f"><span>Joining date</span><input type="date" id="joinDate" value="' + esc(u.joinDate) + '"' + dis + '></label>' +
      '<div class="row2"><label class="f"><span>Shift start</span><input type="time" id="shiftStart" value="' + esc(u.shiftStart) + '"' + dis + '></label>' +
      '<label class="f"><span>Shift end</span><input type="time" id="shiftEnd" value="' + esc(u.shiftEnd) + '"' + dis + '></label></div>' +
      '<label class="f"><span>Weekly off day(s)</span><div class="days">' + DAYS.map((d, i) => '<label><input type="checkbox" class="wo" value="' + i + '"' + (u.weekOff.indexOf(String(i)) >= 0 ? ' checked' : '') + dis + '><span>' + d + '</span></label>').join('') + '</div></label>' +
      '<label class="chk"><input type="checkbox" id="weekOffPaid"' + (u.weekOffPaid ? ' checked' : '') + dis + '> Week off is paid</label>' +
      '<label class="chk"><input type="checkbox" id="selfie"' + (u.selfie ? ' checked' : '') + dis + '> Selfie + location punch in/out (Phase 2)</label>' +
      '<label class="chk"><input type="checkbox" id="breakOn"' + (u.breakOn ? ' checked' : '') + dis + '> Lunch break in/out</label>' +
      '<label class="f" id="breakBox" style="margin-top:10px"><span>Allowed break (minutes)</span><input type="number" id="breakMin" min="0" inputmode="numeric" value="' + esc(u.breakMin) + '"' + dis + '></label>' +
      '</div></div>';

    if (!ro) b += '<button class="btn" id="saveU">' + (u.id ? 'Save changes' : 'Add') + '</button>';
    if (u.id && u.canReset) b += '<div class="gap"></div><button class="btn warn" id="resetP">Reset password to default</button>';
    if (!u.id) b += '<div class="muted center" style="margin-top:10px">Default password: ' + (u.role === 'admin' ? '54321' : '12345') + ' (must be changed on first login)</div>';

    page(u.id ? u.name : 'Add ' + ROLE[u.role], b, { back: true });

    const sync = () => {
      const role = $('#role') ? $('#role').value : u.role;
      const mgr = role === 'manager' || role === 'admin';
      $('#accessBox').classList.toggle('hidden', !mgr);
      $('#permBox').classList.toggle('hidden', role !== 'manager');
      $('#payToggle').classList.toggle('hidden', role === 'staff');
      const pay = role === 'staff' || $('#onPayroll').checked;
      $('#payBox').classList.toggle('hidden', !pay);
      $('#breakBox').classList.toggle('hidden', !$('#breakOn').checked);
      const pt = $('#payType').value;
      $('#salLbl').textContent = pt === 'monthly' ? 'Monthly salary (₹)' : pt === 'daily' ? 'Daily wage (₹)' : 'Hourly rate (₹)';
    };
    ['role', 'onPayroll', 'breakOn', 'payType'].forEach(i => { const e = document.getElementById(i); if (e) e.addEventListener('change', sync); });
    sync();

    on('saveU', async () => {
      const role = $('#role') ? $('#role').value : u.role;
      const d = {
        id: u.id, name: val('name'), mobile: val('mobile'), role: role, active: $('#active') ? $('#active').checked : true,
        accessFirms: $$('.af:checked').map(x => x.value), perms: $$('.pm:checked').map(x => x.value),
        onPayroll: role === 'staff' || $('#onPayroll').checked, firmId: $('#firmId').value, payType: $('#payType').value, salary: val('salary'),
        joinDate: val('joinDate'), shiftStart: val('shiftStart'), shiftEnd: val('shiftEnd'), weekOff: $$('.wo:checked').map(x => x.value),
        weekOffPaid: $('#weekOffPaid').checked, selfie: $('#selfie').checked, breakOn: $('#breakOn').checked, breakMin: val('breakMin')
      };
      if (d.onPayroll && d.salary === '') return toast('Enter salary / rate', true);
      try {
        await api('saveUser', { user: d });
        toast(u.id ? 'Saved' : 'Added. Default password: ' + (role === 'admin' ? '54321' : '12345'));
        if (u.id === S.me.id) S.me = (await api('me')).profile;
        history.back();
      } catch (e) { toast(e.message, true); }
    });
    on('resetP', () => {
      modal('<h3>Reset password?</h3><p>' + esc(u.name) + '\'s password will be set to <b>' + (u.role === 'admin' ? '54321' : '12345') + '</b>. They will be logged out and must set a new password at next login.</p>' +
        '<button class="btn warn" id="yes">Yes, reset</button><div class="gap"></div><button class="btn ghost" id="no">Cancel</button>');
      on('no', closeModal);
      on('yes', async () => { try { const r = await api('resetPassword', { id: u.id }); closeModal(); toast(r.message); } catch (e) { toast(e.message, true); } });
    });
  }

  // ================= FIRMS =================
  async function renderFirms() {
    if (S.me.role !== 'mainadmin') return go('#/home');
    const firms = (await api('listFirms')).firms;
    let b = firms.map(f => '<div class="li" data-id="' + esc(f.id) + '"><div class="av">🏢</div><div class="t"><b>' + esc(f.name) + '</b><small>Salary basis: ' + esc(BASIS[f.salaryBasis] || f.salaryBasis) + '</small></div>' + (f.active ? '' : '<span class="badge off">Inactive</span>') + '</div>').join('');
    if (!firms.length) b = '<div class="card muted center">No firms yet.</div>';
    b += '<button class="fab" id="add">＋ Add Firm</button>';
    page('Firms', b, { back: true });
    $$('.li').forEach(li => li.onclick = () => firmForm(firms.find(f => f.id === li.dataset.id)));
    on('add', () => firmForm(null));
  }

  function firmForm(f) {
    f = f || { id: '', name: '', salaryBasis: 'month', active: true };
    modal('<h3>' + (f.id ? 'Edit firm' : 'New firm') + '</h3><div class="gap"></div>' +
      '<label class="f"><span>Firm name</span><input type="text" id="fn" value="' + esc(f.name) + '"></label>' +
      '<label class="f"><span>Salary basis for monthly staff</span><select id="fb">' + Object.keys(BASIS).map(k => '<option value="' + k + '"' + (k === f.salaryBasis ? ' selected' : '') + '>' + BASIS[k] + '</option>').join('') + '</select>' +
      '<small class="muted">Per-day salary = monthly salary ÷ this number of days</small></label>' +
      (f.id ? '<label class="chk"><input type="checkbox" id="fa"' + (f.active ? ' checked' : '') + '> Active</label>' : '') +
      '<div class="gap"></div><button class="btn" id="fs">Save</button><div class="gap"></div><button class="btn ghost" id="fc">Cancel</button>');
    on('fc', closeModal);
    on('fs', async () => {
      try {
        const r = await api('saveFirm', { firm: { id: f.id, name: val('fn'), salaryBasis: $('#fb').value, active: $('#fa') ? $('#fa').checked : true } });
        S.me = r.profile; if (!curFirm() && firmList().length) S.firm = firmList()[0].id;
        closeModal(); toast('Saved'); renderFirms();
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= MY ATTENDANCE =================
  async function renderMy() {
    if (!S.me.onPayroll) return go('#/home');
    const now = todayStr().slice(0, 7);
    if (!S.myMonth) S.myMonth = now;
    const j = await api('myAttendance', { month: S.myMonth });
    const map = {}; j.records.forEach(r => map[r.date] = r);
    const p = S.myMonth.split('-').map(Number);
    const first = new Date(p[0], p[1] - 1, 1).getDay();
    const days = new Date(p[0], p[1], 0).getDate();
    const cnt = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0 };
    let cells = DAYS.map(d => '<div class="dh">' + d[0] + '</div>').join('');
    for (let i = 0; i < first; i++) cells += '<div></div>';
    for (let d = 1; d <= days; d++) {
      const ds = S.myMonth + '-' + pad(d);
      const r = map[ds];
      const st = r && r.status ? r.status : '';
      if (st) cnt[st]++;
      const fut = ds > j.today || (j.joinDate && ds < j.joinDate);
      cells += '<div class="d ' + st + (fut ? ' fut' : '') + '"><b>' + d + '</b><span class="tag ' + st + '">' + (st || '') + '</span></div>';
    }
    const label = new Date(p[0], p[1] - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    const prevM = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1);
    const nextM = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1);
    const b = '<div class="datebar"><button id="pm">‹</button><input type="text" value="' + esc(label) + '" readonly><button id="nm"' + (S.myMonth >= now ? ' disabled' : '') + '>›</button></div>' +
      '<div class="summary">' + [['Present', cnt.P, 'P'], ['Half Day', cnt.HD, 'HD'], ['Absent', cnt.AB, 'AB'], ['Paid Leave', cnt.PL, 'PL'], ['Week Off', cnt.WO, 'WO']].map(x => '<div><small>' + x[0] + '</small><b class="tag ' + x[2] + '">' + x[1] + '</b></div>').join('') + '</div>' +
      '<div class="card"><div class="cal">' + cells + '</div></div>' +
      '<div class="muted center">Week off: ' + (j.weekOff.length ? j.weekOff.map(i => DAYS[i]).join(', ') : 'none') + (j.weekOff.length ? (j.weekOffPaid ? ' (paid)' : ' (unpaid)') : '') + '</div>';
    page('My Attendance', b);
    on('pm', () => { S.myMonth = prevM; renderMy().catch(e => toast(e.message, true)); });
    on('nm', () => { if (nextM <= now) { S.myMonth = nextM; renderMy().catch(e => toast(e.message, true)); } });
  }

  // ================= ACCOUNT =================
  function renderAccount() {
    const m = S.me;
    const b = '<div class="card"><div class="li" style="box-shadow:none;padding:0;cursor:default"><div class="av">' + esc(initials(m.name)) + '</div><div class="t"><b>' + esc(m.name) + '</b><small>' + esc(m.mobile) + '</small></div><span class="badge ' + m.role + '">' + ROLE[m.role] + '</span></div>' +
      (m.onPayroll ? '<div class="muted" style="margin-top:10px">Staff of: ' + esc(m.firmName) + '</div>' : '') + '</div>' +
      (m.role === 'mainadmin' ? '<button class="btn ghost" id="me">Edit my details</button><div class="gap"></div>' : '') +
      '<button class="btn ghost" id="cp">Change password</button><div class="gap"></div>' +
      '<button class="btn ghost hidden" id="inst">Install app on this phone</button><div class="gap"></div>' +
      '<button class="btn warn" id="lo">Log out</button>' +
      '<div class="credit">' + esc(APP) + ' · Developed by : Nikhil</div>';
    page('Account', b);
    on('cp', () => go('#/password'));
    on('me', () => go('#/user/' + m.id));
    on('lo', logout);
    if (deferredPrompt) { $('#inst').classList.remove('hidden'); on('inst', () => { deferredPrompt.prompt(); deferredPrompt = null; $('#inst').classList.add('hidden'); }); }
  }

  // ================= INSTALL / START =================
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  route();
})();
