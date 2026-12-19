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
    apTab: '',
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
      if (v === 'approvals') return await renderApprovals();
      if (v === 'locations') return await renderLocations();
      if (v === 'settings') return await renderSettings();
      if (v === 'salary') return await renderSalary();
      if (v === 'pay') return await renderPay(h[2] || '');
      if (v === 'slip') return await renderSlip(h[2], h[3]);
      if (v === 'paylog') return await renderPayLog();
      if (v === 'opening') return await renderOpening();
      if (v === 'kiosks') return await renderKiosks();
      if (v === 'account') return renderAccount();
      if (v === 'password') return renderPassword(false);
      return await renderHome();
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
    try {
      if (pushSupported()) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) { await api('removePush', { endpoint: sub.endpoint }, true); await sub.unsubscribe(); }
        ls('sb_push_day', null);
      }
    } catch (_) { }
    try { await api('logout'); } catch (_) { }
    clearLogin(); go('#/home'); route();
  }

  // ================= HOME =================
  let homeApprovalCount = null;
  async function renderHome() {
    const f = curFirm();
    const tiles = [];
    const approver = f && (hasPerm('punch_approve') || hasPerm('fine_approve') || hasPerm('att_mark'));
    if (f && hasPerm('att_view')) tiles.push(['#/attendance', '☑', 'Attendance']);
    if (approver) tiles.push(['#/approvals', '✅', 'Approvals']);
    if (f && (hasPerm('staff_view') || isAdmin())) tiles.push(['#/team', '👥', 'Staff & Team']);
    if (S.me.onPayroll) tiles.push(['#/my', '📅', 'My Attendance']);
    if (f && hasPerm('pay_view')) tiles.push(['#/salary', '💰', 'Salary & Payments']);
    if (S.me.salaryView) tiles.push(['#/pay/' + S.me.id, '🧾', 'My Salary']);
    if (isAdmin()) tiles.push(['#/locations', '📍', 'Locations']);
    if (hasPerm('kiosk')) tiles.push(['#/kiosks', '🙂', 'Face Kiosk']);
    if (S.me.role === 'mainadmin') tiles.push(['#/firms', '🏢', 'Firms']);
    if (S.me.role === 'mainadmin') tiles.push(['#/settings', '🛠', 'Settings']);
    tiles.push(['#/account', '⚙', 'Account']);
    let body = '<div class="hello">Hello,<b>' + esc(S.me.name) + ' <span class="badge ' + esc(S.me.role) + '">' + ROLE[S.me.role] + '</span></b></div>';
    if (S.me.selfie) body += '<div id="pushBox"></div><div id="todayBox"><div class="card muted center">Loading today…</div></div>';
    if (!firmList().length && S.me.role === 'mainadmin') body += '<div class="info">Start by creating your first firm.</div>';
    if (!firmList().length && S.me.role !== 'mainadmin' && !S.me.onPayroll) body += '<div class="warnbox">No firm is assigned to you yet. Ask the main admin.</div>';
    body += '<div class="tiles">' + tiles.map(t => '<button class="tile" data-h="' + t[0] + '"><span class="i">' + t[1] + '</span><span>' + t[2] + '</span>' +
      (t[0] === '#/approvals' ? '<em class="cnt hidden" id="apCnt"></em>' : '') + '</button>').join('') + '</div>';

    body += '<div class="credit">Developed by : Nikhil</div>';
    if (S.me.selfie) body += '<div style="height:70px"></div><div class="punchbar" id="punchBar"></div>';
    page(APP, body, { firmSel: true });
    $$('.tile[data-h]').forEach(b => b.onclick = () => go(b.dataset.h));
    if (approver) api('listApprovals', { firmId: f.id }, true).then(j => {
      const c = $('#apCnt'); if (c && j.count) { c.textContent = j.count; c.classList.remove('hidden'); }
    }).catch(() => { });
    if (S.me.selfie) { loadToday(); pushCard(); }
  }

  // ---- notifications (attendance reminders) ----
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function b64ToU8(b) { const p = '='.repeat((4 - b.length % 4) % 4); const r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); }
  async function ensurePush(ask) {
    if (!pushSupported()) throw new Error('This phone/browser does not support notifications');
    if (ask && Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    const key = (await api('pushKey', {}, true)).key;
    if (!key) throw new Error('Reminder service is not ready yet. Please try again later.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && ls('sb_vapid') && ls('sb_vapid') !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    await api('savePush', { sub: sub.toJSON(), device: device() }, true);
    ls('sb_vapid', key); ls('sb_push_day', todayStr() + '|' + S.me.id);
    return true;
  }
  function pushCard() {
    const box = $('#pushBox');
    if (!box || !pushSupported()) return;
    const perm = Notification.permission;
    if (perm === 'granted') {
      if (ls('sb_push_day') !== todayStr() + '|' + S.me.id) ensurePush(false).catch(() => { });
      box.innerHTML = '';
    } else if (perm === 'denied') {
      box.innerHTML = '<div class="warnbox">🔕 Reminders are blocked. Allow notifications for this app in Chrome → ⋮ → Settings → Site settings → Notifications.</div>';
    } else {
      box.innerHTML = '<div class="card pushask"><b>🔔 Turn on attendance reminders</b><div class="muted">Get a reminder at your shift start and to punch out.</div><button class="btn sm" id="pushOn">Turn on</button></div>';
      on('pushOn', async () => {
        try { const okk = await ensurePush(true); box.innerHTML = okk ? '' : '<div class="warnbox">Notifications were not allowed.</div>'; if (okk) toast('Reminders turned on'); }
        catch (e) { toast(e.message, true); }
      });
    }
  }

  async function loadToday() {
    try { drawToday((await api('getToday', {}, true)).today); }
    catch (e) { const b = $('#todayBox'); if (b) b.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
  }

  const PL = { in: 'Punch In', out: 'Punch Out', bstart: 'Break Start', bend: 'Break End' };
  function hrs(m) { m = Number(m || 0); return Math.floor(m / 60) + 'h ' + pad(Math.round(m % 60)) + 'm'; }

  function drawToday(t) {
    const box = $('#todayBox'), bar = $('#punchBar');
    if (!box) return;
    const inP = t.punches.find(p => p.type === 'in'), outP = t.punches.slice().reverse().find(p => p.type === 'out');
    const pend = t.punches.some(p => p.status === 'pending');
    let h = '<div class="card today"><div class="trow"><b>Today</b><span class="muted">' + niceDate(t.date) + '</span></div>' +
      (t.shift ? '<div class="muted">Shift ' + esc(t.shift) + (t.weekOffDay ? ' · Week-off day' : '') + '</div>' : '') +
      '<div class="tgrid"><div><small>Punch In</small><b>' + (inP ? esc(inP.time) : '--:--') + '</b></div>' +
      '<div><small>Punch Out</small><b>' + (outP ? esc(outP.time) : '--:--') + '</b></div>' +
      '<div><small>Worked</small><b>' + (t.workedMin !== '' ? hrs(t.workedMin) : '–') + '</b></div></div>' +
      (t.breakOn ? '<div class="muted">Break used: ' + hrs(t.breakMin) + ' of ' + t.allowedBreak + ' min allowed</div>' : '') +
      (t.status ? '<div style="margin-top:6px">Status: <span class="tag ' + t.status + '">' + ST[t.status] + '</span></div>' : '') +
      (pend ? '<div class="warnbox" style="margin:8px 0 0">Punch outside location – waiting for manager approval</div>' : '') +
      (!t.hasLocations ? '<div class="warnbox" style="margin:8px 0 0">No punch location assigned to you yet. Your punches will need manager approval.</div>' : '') +
      (t.punches.length ? '<div class="plist">' + t.punches.map(p => '<span>' + PL[p.type] + ' ' + esc(p.time) + (p.status === 'pending' ? ' ⏳' : p.status === 'rejected' ? ' ✖' : '') + '</span>').join('') + '</div>' : '') +
      '</div>';
    box.innerHTML = h;
    if (!bar) return;
    if (!t.next.length) { bar.innerHTML = '<div class="done">✔ Day complete</div>'; return; }
    bar.innerHTML = t.next.map(n => '<button class="pbtn ' + n + '" data-t="' + n + '">' + PL[n] + '</button>').join('');
    $$('.pbtn', bar).forEach(b => b.onclick = () => startPunch(b.dataset.t));
  }

  // ---- punch flow: selfie (front camera) + GPS ----
  let camInput = null;
  function startPunch(type) {
    if (!navigator.geolocation) return toast('This phone does not support location', true);
    const locP = new Promise((res, rej) => navigator.geolocation.getCurrentPosition(
      p => res(p.coords), e => rej(new Error(e.code === 1 ? 'Location permission denied. Allow location for this app and try again.' : 'Could not get location. Turn on GPS and try again.')),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }));
    locP.catch(() => { });
    if (!camInput) {
      camInput = document.createElement('input');
      camInput.type = 'file'; camInput.accept = 'image/*'; camInput.setAttribute('capture', 'user');
      camInput.style.display = 'none'; document.body.appendChild(camInput);
    }
    camInput.value = '';
    camInput.onchange = async () => {
      const file = camInput.files && camInput.files[0];
      if (!file) return;
      loading(true);
      try {
        const photo = await shrink(file, PL[type]);
        const c = await locP;
        loading(false);
        const r = await api('punch', { type: type, lat: c.latitude, lng: c.longitude, acc: c.accuracy, photo: photo, device: device() });
        const p = r.punch;
        modal('<div class="center"><div style="font-size:46px">' + (p.inside ? '✅' : '⏳') + '</div><h3>' + esc(p.label) + ' at ' + esc(p.time) + '</h3>' +
          (p.inside ? '<div class="muted">' + esc(p.locName) + ' (' + esc(p.distance) + ' m)</div>'
            : '<div class="warnbox" style="margin-top:10px">Outside allowed location' + (p.locName ? ' – ' + esc(p.distance) + ' m from ' + esc(p.locName) : '') + '. Sent to manager for approval.</div>') +
          '<div class="gap"></div><button class="btn" id="okP">OK</button></div>');
        on('okP', closeModal);
        drawToday(r.today);
      } catch (e) { loading(false); toast(e.message, true); }
    };
    camInput.click();
  }

  function shrink(file, label) {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 640, sc = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        const txt = S.me.name + ' · ' + label + ' · ' + new Date().toLocaleString('en-IN');
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h - 26, w, 26);
        g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(txt, 8, h - 8);
        URL.revokeObjectURL(url);
        res(cv.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = () => rej(new Error('Could not read the photo'));
      img.src = url;
    });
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
    $$('.staff .h').forEach(h => { if (h._bound) return; h._bound = true; h.onclick = () => dayDetail(h.closest('.staff').dataset.id, S.attDate, f.id, () => renderAttendance().catch(e => toast(e.message, true))); });
  }

  function staffCard(s, canMark) {
    const fl = s.flags || [];
    let right = s.status ? '<span class="tag ' + s.status + '">' + ST[s.status] + '</span>' : (s.weekOffDay ? '<span class="tag WO">Week-off day</span>' : '<span class="muted">Not marked</span>');
    const meta = [];
    if (s.shift) meta.push('Shift ' + s.shift);
    if (s.punchIn) meta.push('In ' + s.punchIn + (s.punchOut ? ' · Out ' + s.punchOut : ''));
    if (s.workedMin !== '' && s.workedMin !== undefined) meta.push('Worked ' + hrs(s.workedMin));
    if (s.weekOffDay) meta.push('Week off ' + (s.weekOffPaid ? '(paid)' : '(unpaid)'));
    if (s.note) meta.push('📝 ' + s.note);
    if (s.updatedBy) meta.push('by ' + s.updatedBy);
    const badges = (s.selfie && !s.pushOn ? '<span class="badge">🔕 Reminders off</span> ' : '') + (fl.indexOf('pending') >= 0 ? '<span class="badge manager">Approval pending</span> ' : '') + (fl.indexOf('missed_out') >= 0 ? '<span class="badge off">No punch-out</span>' : '');
    const btns = canMark ? '<div class="st">' + ['P', 'HD', 'AB', 'PL', 'WO'].map(k => '<button data-s="' + k + '" class="' + k + (s.status === k ? ' on' : '') + '">' + k + '</button>').join('') + '</div>' : '';
    return '<div class="staff" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '"><div class="h"><b>' + esc(s.name) + (s.role !== 'staff' ? ' <span class="badge ' + s.role + '">' + ROLE[s.role] + '</span>' : '') + '</b>' + right + '</div>' +
      (meta.length ? '<div class="meta">' + esc(meta.join(' · ')) + '</div>' : '') + (badges ? '<div style="margin-top:6px">' + badges + '</div>' : '') + btns + '</div>';
  }

  // Day detail (own day or, for managers, any staff's day)
  async function dayDetail(userId, date, firmId, after) {
    let d;
    try { d = await api('getDay', { userId: userId, date: date }); } catch (e) { return toast(e.message, true); }
    const pst = { ok: '', approved: '<span class="badge admin">Approved</span>', pending: '<span class="badge manager">Pending approval</span>', rejected: '<span class="badge off">Rejected</span>' };
    const logLine = l => {
      if (l.action === 'att_mark') return (l.d.to === 'Cleared' ? 'Cleared mark' : 'Marked ' + l.d.to) + (l.d.from ? ' (was ' + l.d.from + ')' : '');
      if (l.action === 'att_note') return 'Note: ' + (l.d.note || '(removed)');
      if (l.action === 'punch_approve') return 'Approved ' + l.d.type + ' ' + l.d.time;
      if (l.action === 'punch_reject') return 'Rejected ' + l.d.type + ' ' + l.d.time;
      if (l.action === 'missed_out_time') return 'Punch-out time entered: ' + l.d.time;
      if (l.action === 'fine_applied') return l.d.type + ' applied ₹' + l.d.amount;
      if (l.action === 'fine_pardoned') return l.d.type + ' pardoned';
      return l.action;
    };
    let h = '<h3>' + esc(d.name) + '</h3><div class="muted">' + niceDate(d.date) + (d.shift ? ' · Shift ' + esc(d.shift) : '') + '</div>' +
      '<div class="tgrid" style="margin:12px 0"><div><small>Status</small><b class="tag ' + d.status + '">' + (ST[d.status] || '–') + '</b></div>' +
      '<div><small>In – Out</small><b>' + (d.punchIn || '--') + ' – ' + (d.punchOut || '--') + '</b></div>' +
      '<div><small>Worked</small><b>' + (d.workedMin !== '' ? hrs(d.workedMin) : '–') + '</b></div></div>' +
      (d.breakMin ? '<div class="muted">Break: ' + hrs(d.breakMin) + '</div>' : '') +
      (d.note ? '<div class="info">📝 ' + esc(d.note) + '</div>' : '');
    if (d.punches.length) {
      h += '<div class="sec">Punches</div>' + d.punches.map(p =>
        '<div class="punch"><div class="ph" data-p="' + esc(p.id) + '">' + (p.hasPhoto ? '📷' : (p.source === 'manual' ? '✍' : '')) + '</div><div class="t"><b>' + esc(p.label) + ' · ' + esc(p.time) + '</b> ' + (pst[p.status] || '') +
        '<br><small class="muted">' + (p.source === 'manual' ? 'Entered by ' + esc(p.reviewedBy) : (p.inside ? '📍 ' + esc(p.locName) + ' (' + esc(p.distance) + ' m)' : '⚠ Outside' + (p.locName ? ' – ' + esc(p.distance) + ' m from ' + esc(p.locName) : '')) +
        (p.lat ? ' · <a href="https://maps.google.com/?q=' + esc(p.lat) + ',' + esc(p.lng) + '" target="_blank">Map</a>' : '')) + '</small></div></div>').join('');
    }
    if (d.fines.length) h += '<div class="sec">Fines</div>' + d.fines.map(f => '<div class="log"><b>' + esc(f.label) + '</b> · ' + hrs(f.fineMin) + ' · ' + (f.status === 'pending' ? 'Pending' : f.status === 'pardoned' ? 'Pardoned' : '₹' + f.amount) + '</div>').join('');
    if (d.log.length) h += '<div class="sec">Log</div>' + d.log.map(l => '<div class="log"><b>' + esc(logLine(l)) + '</b><br><span class="muted">By ' + esc(l.by) + ' on ' + esc(l.ts) + '</span></div>').join('');
    if (d.canMark) h += '<label class="f" style="margin-top:12px"><span>Note</span><textarea id="note" rows="2" maxlength="300">' + esc(d.note) + '</textarea></label><button class="btn" id="saveNote">Save note</button>';
    h += '<div class="gap"></div><button class="btn ghost" id="closeM">Close</button>';
    modal(h);
    on('closeM', closeModal);
    $$('.ph[data-p]').forEach(el => {
      const p = d.punches.find(x => x.id === el.dataset.p);
      if (!p || !p.hasPhoto) return;
      el.onclick = async () => {
        try { const r = await api('getPhoto', { punchId: p.id }, true); el.innerHTML = '<img src="' + r.photo + '">'; el.classList.add('big'); } catch (e) { toast(e.message, true); }
      };
    });
    on('saveNote', async () => {
      try { await api('markAttendance', { firmId: firmId, date: date, userId: userId, note: val('note'), status: d.status }); closeModal(); toast('Note saved'); if (after) after(); }
      catch (e) { toast(e.message, true); }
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
        payType: 'monthly', salary: '', weekOff: ['0'], weekOffPaid: true, salaryView: true, selfie: false, breakOn: false, breakMin: '', shiftStart: '', shiftEnd: '', joinDate: todayStr(), active: true, canEdit: true, canReset: false };
    } else {
      u = (await api('getUser', { id: id })).user;
    }
    const me = S.me;
    let locs = [];
    try { locs = (await api('listLocations', {}, true)).locations.filter(l => l.active || (u.locations || []).indexOf(l.id) >= 0); } catch (_) { }
    u.locations = u.locations || [];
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
      '<label class="chk"><input type="checkbox" id="salaryView"' + (u.salaryView ? ' checked' : '') + dis + '> Can see own salary details &amp; slips</label>' +
      '<label class="chk"><input type="checkbox" id="selfie"' + (u.selfie ? ' checked' : '') + dis + '> Selfie + location punch in/out (staff app)</label>' +
      '<label class="chk"><input type="checkbox" id="breakOn"' + (u.breakOn ? ' checked' : '') + dis + '> Lunch break in/out</label>' +
      '<label class="f" id="breakBox" style="margin-top:10px"><span>Allowed break (minutes)</span><input type="number" id="breakMin" min="0" inputmode="numeric" value="' + esc(u.breakMin) + '"' + dis + '></label>' +
      '<div id="locBox"><div class="sec">Can punch at</div>' + (locs.length ? locs.map(l => '<label class="chk"><input type="checkbox" class="lc" value="' + esc(l.id) + '"' + (u.locations.indexOf(l.id) >= 0 ? ' checked' : '') + dis + '> ' + esc(l.name) + ' <small class="muted">(' + l.radius + ' m)</small></label>').join('')
        : '<div class="muted">No locations added yet' + (isAdmin() ? ' – add them under Home → Locations.' : '.') + '</div>') + '</div>' +
      '</div></div>';

    if (u.id && u.onPayroll) b += '<div class="sec">Face (kiosk)</div><div class="card" id="faceBox"><span class="muted">Checking…</span></div>';
    if (!ro) b += '<button class="btn" id="saveU">' + (u.id ? 'Save changes' : 'Add') + '</button>';
    if (u.id && u.canReset) b += '<div class="gap"></div><button class="btn warn" id="resetP">Reset password to default</button>';
    if (u.id && u.canEdit && u.role !== 'mainadmin' && u.id !== S.me.id && (isAdmin())) b += '<div class="gap"></div><button class="btn warn" id="delU">🗑 Delete ' + ROLE[u.role].toLowerCase() + '</button>';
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
      $('#locBox').classList.toggle('hidden', !$('#selfie').checked);
      const pt = $('#payType').value;
      $('#salLbl').textContent = pt === 'monthly' ? 'Monthly salary (₹)' : pt === 'daily' ? 'Daily wage (₹)' : 'Hourly rate (₹)';
    };
    ['role', 'onPayroll', 'breakOn', 'payType', 'selfie'].forEach(i => { const e = document.getElementById(i); if (e) e.addEventListener('change', sync); });
    sync();

    on('saveU', async () => {
      const role = $('#role') ? $('#role').value : u.role;
      const d = {
        id: u.id, name: val('name'), mobile: val('mobile'), role: role, active: $('#active') ? $('#active').checked : true,
        accessFirms: $$('.af:checked').map(x => x.value), perms: $$('.pm:checked').map(x => x.value),
        onPayroll: role === 'staff' || $('#onPayroll').checked, firmId: $('#firmId').value, payType: $('#payType').value, salary: val('salary'),
        joinDate: val('joinDate'), shiftStart: val('shiftStart'), shiftEnd: val('shiftEnd'), weekOff: $$('.wo:checked').map(x => x.value),
        weekOffPaid: $('#weekOffPaid').checked, selfie: $('#selfie').checked, breakOn: $('#breakOn').checked, breakMin: val('breakMin'),
        locations: $$('.lc:checked').map(x => x.value), salaryView: $('#salaryView').checked
      };
      if (d.onPayroll && d.salary === '') return toast('Enter salary / rate', true);
      try {
        await api('saveUser', { user: d });
        toast(u.id ? 'Saved' : 'Added. Default password: ' + (role === 'admin' ? '54321' : '12345'));
        if (u.id === S.me.id) S.me = (await api('me')).profile;
        history.back();
      } catch (e) { toast(e.message, true); }
    });
    if ($('#faceBox')) api('faceStatus', { userId: u.id }, true).then(fs => {
      const fb = $('#faceBox'); if (!fb) return;
      fb.innerHTML = '<div class="li" style="box-shadow:none;padding:0;cursor:default"><div class="av" style="' + (fs.thumb ? 'background:url(' + fs.thumb + ') center/cover' : '') + '">' + (fs.thumb ? '' : '🙂') + '</div><div class="t"><b>' + (fs.enrolled ? 'Enrolled' : 'Not enrolled') + '</b><small>' + (fs.enrolled ? esc(fs.at) + ' by ' + esc(fs.by) : 'Needed for the face kiosk') + '</small></div></div>' +
        (fs.canEnroll ? '<div class="row2" style="margin-top:10px"><a class="btn ghost sm" href="kiosk.html#enroll/' + esc(u.id) + '">' + (fs.enrolled ? 'Re-take face' : 'Enroll face') + '</a>' + (fs.enrolled ? '<button class="btn warn sm" id="rmF">Remove face</button>' : '<span></span>') + '</div>' : '');
      on('rmF', () => confirmBox('Remove face?', u.name + ' will not be recognised by kiosks until enrolled again.', 'Remove', async () => { await api('removeFace', { userId: u.id }); toast('Removed'); renderUser(u.id); }));
    }).catch(() => { const fb = $('#faceBox'); if (fb) fb.innerHTML = '<span class="muted">Not available</span>'; });
    on('delU', () => confirmBox('Delete ' + u.name + '?', 'They will be logged out and removed from all lists, kiosks and reminders. If they have attendance or salary history, it is kept for old months and slips, but they can no longer log in and their mobile number can be used again. Their pending balance, advance and loan must be 0 first.', 'Delete', async () => {
      const r = await api('deleteUser', { id: u.id });
      toast(r.removed === 'deleted' ? 'Deleted' : 'Deleted (history kept)'); history.back();
    }));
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
      '<label class="f"><span>Address (for salary slip)</span><input type="text" id="fad" value="' + esc(f.address || '') + '"></label>' +
      '<label class="f"><span>Phone (for salary slip)</span><input type="tel" id="fph" value="' + esc(f.phone || '') + '"></label>' +
      '<label class="f"><span>Salary start month in StaffBook</span><input type="month" id="fsm" value="' + esc(f.startMonth || '') + '"><small class="muted">Months before this are ignored in salary. Set it to the month you stop using PagarBook.</small></label>' +
      (f.id ? '<label class="chk"><input type="checkbox" id="fa"' + (f.active ? ' checked' : '') + '> Active</label>' : '') +
      '<div class="gap"></div><button class="btn" id="fs">Save</button><div class="gap"></div><button class="btn ghost" id="fc">Cancel</button>');
    on('fc', closeModal);
    on('fs', async () => {
      try {
        const r = await api('saveFirm', { firm: { id: f.id, name: val('fn'), salaryBasis: $('#fb').value, active: $('#fa') ? $('#fa').checked : true, address: val('fad'), phone: val('fph'), startMonth: val('fsm') } });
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
    const j = await api('myMonth', { month: S.myMonth });
    const cnt = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0 };
    j.days.forEach(d => { if (cnt[d.status] !== undefined) cnt[d.status]++; });
    const p = S.myMonth.split('-').map(Number);
    const label = new Date(p[0], p[1] - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    const prevM = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1);
    const nextM = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1);
    const pendN = j.days.filter(d => d.flags.indexOf('pending') >= 0).length;
    let b = '<div class="datebar"><button id="pm">‹</button><input type="text" value="' + esc(label) + '" readonly><button id="nm"' + (S.myMonth >= now ? ' disabled' : '') + '>›</button></div>' +
      '<div class="summary">' + [['Present', cnt.P, 'P'], ['Absent', cnt.AB, 'AB'], ['Half Day', cnt.HD, 'HD'], ['Week Off', cnt.WO, 'WO'], ['Paid Leave', cnt.PL, 'PL'], ['Fine', '₹' + Math.round(j.fineTotal), 'AB']]
        .map(x => '<div><small>' + x[0] + '</small><b class="tag ' + x[2] + '">' + x[1] + '</b></div>').join('') + '</div>' +
      (pendN ? '<div class="warnbox">● ' + pendN + ' approval(s) pending</div>' : '') +
      '<div class="card" style="padding:4px 14px"><div class="sec" style="margin:10px 0 4px">Attendance Summary</div>';
    if (!j.days.length) b += '<div class="muted center" style="padding:14px">No days yet.</div>';
    b += j.days.map(d => {
      const pp = d.date.split('-').map(Number); const dt = new Date(pp[0], pp[1] - 1, pp[2]);
      const st = d.status ? ST[d.status] : (d.date === j.today ? (d.punchIn ? 'Present' : 'Not marked') : '–');
      const extra = d.flags.indexOf('pending') >= 0 ? ' | Approval Pending' : d.flags.indexOf('missed_out') >= 0 ? ' | No punch-out' : '';
      return '<div class="dayrow" data-d="' + d.date + '"><div><b>' + pp[2] + ' ' + dt.toLocaleString('en-IN', { month: 'short' }) + '</b><small>' + DAYS[dt.getDay()] + '</small></div>' +
        '<div class="r"><span class="tag ' + d.status + '">' + esc(st) + '</span>' + esc(extra) + '<small>' + (d.punchIn ? esc(d.punchIn) + ' – ' + esc(d.punchOut || 'N/A') : (d.workedMin ? '' : '0:00 Hrs')) + '</small></div><span class="chev">›</span></div>';
    }).join('') + '</div>';
    page('My Attendance', b);
    on('pm', () => { S.myMonth = prevM; renderMy().catch(e => toast(e.message, true)); });
    on('nm', () => { if (nextM <= now) { S.myMonth = nextM; renderMy().catch(e => toast(e.message, true)); } });
    $$('.dayrow').forEach(r => r.onclick = () => dayDetail(S.me.id, r.dataset.d, S.me.firmId));
  }

  // ================= APPROVALS =================
  async function renderApprovals() {
    const f = curFirm();
    if (!f) return go('#/home');
    const j = await api('listApprovals', { firmId: f.id });
    const tabs = [];
    if (j.can.punch) tabs.push(['punches', 'Location', j.punches.length]);
    if (j.can.missed) tabs.push(['missed', 'Punch-out', j.missed.length]);
    if (j.can.fines) tabs.push(['fines', 'Fines', j.fines.length]);
    if (!tabs.length) return go('#/home');
    if (!tabs.some(t => t[0] === S.apTab)) S.apTab = tabs[0][0];
    const k = S.apTab;
    let b = '<div class="tabs">' + tabs.map(t => '<button data-t="' + t[0] + '" class="' + (t[0] === k ? 'on' : '') + '">' + t[1] + (t[2] ? ' (' + t[2] + ')' : '') + '</button>').join('') + '</div>';
    const nd = s => { const p = s.split('-').map(Number); return p[2] + ' ' + new Date(p[0], p[1] - 1, p[2]).toLocaleString('en-IN', { month: 'short' }); };
    if (k === 'punches') {
      b += j.punches.length ? j.punches.map(p => '<div class="card" data-id="' + esc(p.id) + '"><div class="trow"><b>' + esc(p.name) + '</b><span class="muted">' + nd(p.date) + '</span></div>' +
        '<div>' + esc(p.label) + ' at <b>' + esc(p.time) + '</b></div><div class="muted">⚠ ' + (p.locName ? esc(p.distance) + ' m from ' + esc(p.locName) : 'No location assigned') + ' · GPS ±' + esc(p.acc) + ' m · <a href="https://maps.google.com/?q=' + esc(p.lat) + ',' + esc(p.lng) + '" target="_blank">Open map</a></div>' +
        '<div class="selfie" data-p="' + esc(p.id) + '">' + (p.hasPhoto ? 'Loading photo…' : '') + '</div>' +
        '<div class="row2"><button class="btn warn rej">Reject</button><button class="btn ok">Approve</button></div></div>').join('')
        : '<div class="card muted center">No punches waiting for approval.</div>';
    } else if (k === 'missed') {
      b += j.missed.length ? j.missed.map(m => '<div class="card" data-u="' + esc(m.userId) + '" data-d="' + m.date + '"><div class="trow"><b>' + esc(m.name) + '</b><span class="muted">' + nd(m.date) + '</span></div>' +
        '<div class="muted">Punched in ' + esc(m.punchIn) + ' · no punch-out (now Half Day)</div>' +
        '<label class="f" style="margin-top:8px"><span>Punch-out time (optional)</span><input type="time" class="ot" value="' + esc(m.shift) + '"></label>' +
        '<div class="row2"><button class="btn ghost useT">Save with time</button><button class="btn ghost hd">Keep Half Day</button></div><div class="gap"></div><button class="btn mk">Mark Present</button></div>').join('')
        : '<div class="card muted center">No missed punch-outs.</div>';
    } else {
      const acts = [['1', '1.0x salary'], ['1.5', '1.5x salary'], ['2', '2.0x salary'], ['custom', 'Custom multiple'], ['fixed', 'Fixed amount'], ['half', 'Half day amount'], ['full', 'Full day amount'], ['pardon', 'Pardon']];
      b += j.fines.length ? j.fines.map(x => '<div class="card fine" data-id="' + esc(x.id) + '"><div class="trow"><b>' + esc(x.name) + '</b><span class="muted">' + nd(x.date) + '</span></div>' +
        '<div><b>' + esc(x.label) + '</b> · actual ' + hrs(x.actualMin) + '</div>' +
        '<div class="row2" style="margin-top:8px"><label class="f"><span>Fine minutes</span><input type="number" class="fm" min="0" value="' + x.fineMin + '"></label>' +
        '<label class="f"><span>Action</span><select class="fa">' + acts.map(a => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') + '</select></label></div>' +
        '<label class="f hidden fmult"><span>Multiple</span><input type="number" class="fmv" step="0.1" min="0" value="1"></label>' +
        '<label class="f hidden ffix"><span>Amount (₹)</span><input type="number" class="ffv" min="0" value="0"></label>' +
        '<div class="trow"><span>Total</span><b class="ftot">₹0</b></div>' +
        '<label class="chk"><input type="checkbox" class="fn"> Send WhatsApp to staff</label>' +
        '<button class="btn fap">Apply</button></div>').join('')
        : '<div class="card muted center">No fines waiting.</div>';
    }
    page('Approvals', b, { firmSel: true, back: true });
    $$('.tabs button').forEach(t => t.onclick = () => { S.apTab = t.dataset.t; renderApprovals().catch(e => toast(e.message, true)); });
    const reload = () => renderApprovals().catch(e => toast(e.message, true));
    if (k === 'punches') {
      $$('.selfie[data-p]').forEach(el => {
        const p = j.punches.find(x => x.id === el.dataset.p);
        if (p && p.hasPhoto) api('getPhoto', { punchId: p.id }, true).then(r => { el.innerHTML = '<img src="' + r.photo + '">'; }).catch(() => { el.textContent = 'Photo not available'; });
      });
      $$('.card[data-id]').forEach(c => {
        const go2 = approve => async () => { try { await api('reviewPunch', { id: c.dataset.id, approve: approve }); toast(approve ? 'Approved' : 'Rejected'); reload(); } catch (e) { toast(e.message, true); } };
        $('.ok', c).onclick = go2(true); $('.rej', c).onclick = go2(false);
      });
    } else if (k === 'missed') {
      $$('.card[data-u]').forEach(c => {
        const send = data => async () => { try { await api('resolveMissed', Object.assign({ userId: c.dataset.u, date: c.dataset.d }, data)); toast('Saved'); reload(); } catch (e) { toast(e.message, true); } };
        $('.mk', c).onclick = send({ status: 'P' });
        $('.hd', c).onclick = send({ status: 'HD' });
        $('.useT', c).onclick = () => { const t = $('.ot', c).value; if (!t) return toast('Enter the punch-out time', true); send({ outTime: t })(); };
      });
    } else {
      $$('.card.fine').forEach(c => {
        const x = j.fines.find(y => y.id === c.dataset.id);
        const calc = () => {
          const a = $('.fa', c).value, m = Number($('.fm', c).value) || 0;
          $('.fmult', c).classList.toggle('hidden', a !== 'custom');
          $('.ffix', c).classList.toggle('hidden', a !== 'fixed');
          let t = 0;
          if (a === 'fixed') t = Number($('.ffv', c).value) || 0;
          else if (a === 'half') t = x.daily / 2; else if (a === 'full') t = x.daily; else if (a === 'pardon') t = 0;
          else t = x.hourly * m / 60 * (a === 'custom' ? Number($('.fmv', c).value) || 0 : Number(a));
          $('.ftot', c).textContent = '₹' + (Math.round(t * 100) / 100);
          $('.fap', c).textContent = a === 'pardon' ? 'Pardon' : 'Apply';
        };
        $$('input,select', c).forEach(i => i.addEventListener('input', calc));
        calc();
        $('.fap', c).onclick = async () => {
          try {
            await api('applyFine', { id: x.id, fineAction: $('.fa', c).value, fineMin: $('.fm', c).value, multiple: $('.fmv', c).value, amount: $('.ffv', c).value, notify: $('.fn', c).checked });
            toast('Saved'); reload();
          } catch (e) { toast(e.message, true); }
        };
      });
    }
  }

  // ================= LOCATIONS =================
  async function renderLocations() {
    if (!isAdmin()) return go('#/home');
    const j = await api('listLocations');
    let b = j.locations.length ? j.locations.map(l => '<div class="li" data-id="' + esc(l.id) + '"><div class="av">📍</div><div class="t"><b>' + esc(l.name) + '</b><small>Radius ' + l.radius + ' m · ' + esc(l.lat) + ', ' + esc(l.lng) + '</small></div>' + (l.active ? '' : '<span class="badge off">Inactive</span>') + '</div>').join('')
      : '<div class="card muted center">No locations yet. Add the shop, godown, kitchen etc. Then tick them in each staff member\'s form.</div>';
    b += '<button class="fab" id="add">＋ Add Location</button>';
    page('Locations', b, { back: true });
    $$('.li').forEach(li => li.onclick = () => locForm(j.locations.find(l => l.id === li.dataset.id), j.defaultRadius));
    on('add', () => locForm(null, j.defaultRadius));
  }

  function locForm(l, defR) {
    l = l || { id: '', name: '', lat: '', lng: '', radius: defR, active: true };
    modal('<h3>' + (l.id ? 'Edit location' : 'New location') + '</h3><div class="gap"></div>' +
      '<label class="f"><span>Name</span><input type="text" id="ln" value="' + esc(l.name) + '" placeholder="e.g. Shop – Station Road"></label>' +
      '<button class="btn ghost" id="here">📍 Use my current location</button><div class="muted center" id="hereMsg" style="margin:6px 0 10px">Stand at the place and tap the button, or paste coordinates.</div>' +
      '<div class="row2"><label class="f"><span>Latitude</span><input type="text" inputmode="decimal" id="lla" value="' + esc(l.lat) + '"></label>' +
      '<label class="f"><span>Longitude</span><input type="text" inputmode="decimal" id="llo" value="' + esc(l.lng) + '"></label></div>' +
      '<label class="f"><span>Allowed radius (metres)</span><input type="number" id="lr" value="' + esc(l.radius) + '"></label>' +
      (l.id ? '<label class="chk"><input type="checkbox" id="lac"' + (l.active ? ' checked' : '') + '> Active</label>' : '') +
      '<div class="gap"></div><button class="btn" id="ls">Save</button><div class="gap"></div><button class="btn ghost" id="lc">Cancel</button>');
    on('lc', closeModal);
    on('here', () => {
      $('#hereMsg').textContent = 'Getting location…';
      navigator.geolocation.getCurrentPosition(p => {
        $('#lla').value = p.coords.latitude.toFixed(6); $('#llo').value = p.coords.longitude.toFixed(6);
        $('#hereMsg').textContent = 'Got it (accuracy ±' + Math.round(p.coords.accuracy) + ' m)';
      }, () => { $('#hereMsg').textContent = 'Could not get location. Turn on GPS and allow location.'; }, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
    });
    $('#lla').addEventListener('input', e => { const m = e.target.value.split(','); if (m.length === 2) { e.target.value = m[0].trim(); $('#llo').value = m[1].trim(); } });
    on('ls', async () => {
      try {
        await api('saveLocation', { location: { id: l.id, name: val('ln'), lat: val('lla'), lng: val('llo'), radius: val('lr'), active: $('#lac') ? $('#lac').checked : true } });
        closeModal(); toast('Saved'); renderLocations();
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= SETTINGS =================
  async function renderSettings() {
    if (S.me.role !== 'mainadmin') return go('#/home');
    const s = (await api('getSettings')).settings;
    const b = '<div class="card">' +
      '<label class="f"><span>Half day if worked less than (hours)</span><input type="number" step="0.25" id="sh" value="' + esc(s.halfDayHours) + '"></label>' +
      '<label class="f"><span>Late / early-out grace (minutes)</span><input type="number" id="sg" value="' + esc(s.graceMin) + '"></label>' +
      '<label class="f"><span>Default location radius (metres)</span><input type="number" id="sr" value="' + esc(s.defaultRadius) + '"></label>' +
      '<button class="btn" id="ss">Save</button></div>' +
      '<div class="muted">Rules: no punch = Absent (Week Off on a week-off day) · punch in + out = Present, or Half Day below the hours above · no punch-out = Half Day until a manager decides. Days are closed every night around 12:30 AM. Manual marks by a manager are never changed automatically.</div>';
    page('Settings', b, { back: true });
    on('ss', async () => {
      try { await api('saveSettings', { settings: { halfDayHours: val('sh'), graceMin: val('sg'), defaultRadius: val('sr') } }); toast('Saved'); }
      catch (e) { toast(e.message, true); }
    });
  }

  // ================= SALARY (Phase 3) =================
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function monName(m, long) { const p = m.split('-').map(Number); return long ? new Date(p[0], p[1] - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' }) : MN[p[1] - 1] + ' ' + p[0]; }
  function rs(x) { x = Number(x) || 0; return (x < 0 ? '-₹' : '₹') + Math.abs(x).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function balTxt(x) { x = Number(x) || 0; return x >= 0 ? '<span class="pos">' + rs(x) + '</span>' : '<span class="neg">' + rs(x) + '</span>'; }

  async function renderSalary() {
    const f = curFirm();
    if (!f || !hasPerm('pay_view')) return go('#/home');
    const j = await api('salaryList', { firmId: f.id });
    let b = '<div class="card"><div class="trow"><span class="muted">Total pending</span><b style="font-size:20px">' + balTxt(j.total) + '</b></div>' +
      '<div class="trow muted"><span>Advance outstanding ' + rs(j.advTotal) + '</span><span>Loans ' + rs(j.loanTotal) + '</span></div>' +
      '<div class="row2" style="margin-top:8px"><button class="btn ghost sm" id="plog">📒 Payment log</button>' + (j.canLock ? '<button class="btn ghost sm" id="opn">⚖ Opening balances</button>' : '') + '</div></div>';
    b += '<div class="sec">Month lock</div><div class="card" style="padding:6px 14px">' + (j.months.length ? '' : '<div class="muted" style="padding:8px 0">No finished months yet.</div>') + j.months.map(m => '<div class="trow lockrow"><span>' + monName(m.month) + (m.locked ? ' <span class="badge admin">🔒 Locked</span>' : '') + '</span>' +
      (m.locked ? (j.canUnlock ? '<button class="link unl" data-m="' + m.month + '">Unlock</button>' : '<small class="muted">by ' + esc(m.by) + '</small>') : (j.canLock ? '<button class="link lk" data-m="' + m.month + '">Lock salary</button>' : '<small class="muted">Open</small>')) + '</div>').join('') + '</div>';
    b += '<div class="sec">Staff (' + j.list.length + ')</div><input type="text" class="search" id="q" placeholder="Search staff">';
    b += j.list.map(s => '<div class="li" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '"><div class="av">' + esc(initials(s.name)) + '</div><div class="t"><b>' + esc(s.name) + '</b><small>' +
      esc(s.payType) + ' ₹' + Number(s.salary).toLocaleString('en-IN') + (s.advanceOut ? ' · Adv ' + rs(s.advanceOut) : '') + (s.loanOut ? ' · Loan ' + rs(s.loanOut) : '') + '</small></div><div class="amt">' + balTxt(s.balance) + '<small>Pending</small></div></div>').join('');
    if (!j.list.length) b += '<div class="card muted center">No staff in this firm.</div>';
    page('Salary & Payments', b, { firmSel: true, back: true });
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.li').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
    $$('.li').forEach(li => li.onclick = () => go('#/pay/' + li.dataset.id));
    on('plog', () => go('#/paylog'));
    on('opn', () => go('#/opening'));
    $$('.lk').forEach(x => x.onclick = () => confirmBox('Lock salary for ' + monName(x.dataset.m, true) + '?', 'Attendance, fines and payments of this month can no longer be changed. Loan EMIs are recorded. Only the main admin can unlock.', 'Lock', async () => {
      await api('lockMonth', { firmId: f.id, month: x.dataset.m }); toast('Locked'); renderSalary();
    }));
    $$('.unl').forEach(x => x.onclick = () => confirmBox('Unlock ' + monName(x.dataset.m, true) + '?', 'Salary will be calculated live again and the month can be edited.', 'Unlock', async () => {
      await api('unlockMonth', { firmId: f.id, month: x.dataset.m }); toast('Unlocked'); renderSalary();
    }));
  }

  function confirmBox(title, text, btn, fn) {
    modal('<h3>' + esc(title) + '</h3><p class="muted">' + esc(text) + '</p><button class="btn" id="cfY">' + esc(btn) + '</button><div class="gap"></div><button class="btn ghost" id="cfN">Cancel</button>');
    on('cfN', closeModal);
    on('cfY', async () => { try { await fn(); closeModal(); } catch (e) { toast(e.message, true); } });
  }

  async function renderPay(userId) {
    const j = await api('salaryOverview', { userId: userId || S.me.id });
    const own = j.user.id === S.me.id;
    const fys = {};
    j.months.forEach(m => { const p = m.month.split('-').map(Number); const fy = p[1] >= 4 ? p[0] : p[0] - 1; (fys[fy] = fys[fy] || []).push(m); });
    const fyKeys = Object.keys(fys).sort().reverse();
    if (!S.payFy || !fys[S.payFy]) S.payFy = fyKeys[0];
    let b = '<div class="card"><div class="trow"><b>' + esc(j.user.name) + '</b><span class="muted">' + esc(j.user.payType) + ' ₹' + Number(j.user.salary).toLocaleString('en-IN') + '</span></div>' +
      '<div class="tgrid"><div><small>' + (j.balance >= 0 ? 'Pending to pay' : 'Staff owes') + '</small><b>' + balTxt(j.balance) + '</b></div><div><small>Advance due</small><b>' + rs(j.advanceOut) + '</b></div><div><small>Loan due</small><b>' + rs(j.loanOut) + '</b></div></div></div>';
    if (j.canAdd) b += '<div class="acts">' + [['payment', '💵 Payment'], ['advance', '➕ Advance'], ['adv_rec', '↩ Recover advance'], ['bonus', '🎁 Bonus'], ['deduction', '➖ Deduction'], ['loan', '🏦 Loan']]
      .map(a => '<button class="btn ghost sm" data-a="' + a[0] + '">' + a[1] + '</button>').join('') + '</div>';
    if (j.loans.length) b += '<div class="sec">Loans</div>' + j.loans.map(l => '<div class="card loan"><div class="trow"><b>' + rs(l.amount) + '</b><span class="muted">' + esc(l.date) + '</span></div><div class="muted">EMI ' + rs(l.emi) + ' from ' + monName(l.startMonth) + ' · Outstanding <b>' + rs(l.outstanding) + '</b>' + (l.note ? ' · ' + esc(l.note) : '') + '</div>' +
      (j.canAdd ? '<div class="row2" style="margin-top:6px"><button class="link emiC" data-l="' + esc(l.id) + '">Change this month\'s EMI</button><button class="link delL" data-l="' + esc(l.id) + '" style="color:var(--ab)">Delete loan</button></div>' : '') + '</div>').join('');
    if (fyKeys.length > 1) b += '<div class="tabs">' + fyKeys.map(k => '<button data-fy="' + k + '" class="' + (k === S.payFy ? 'on' : '') + '">FY ' + k + '-' + String(Number(k) + 1).slice(2) + '</button>').join('') + '</div>';
    else b += '<div class="sec">Salary overview' + (fyKeys.length ? ' · FY ' + fyKeys[0] + '-' + String(Number(fyKeys[0]) + 1).slice(2) : '') + '</div>';
    b += (fys[S.payFy] || []).map(m => monthCard(m, j)).join('') || '<div class="card muted center">No salary yet.</div>';
    page(own ? 'My Salary' : 'Salary', b, { back: true });
    $$('.tabs button').forEach(t => t.onclick = () => { S.payFy = t.dataset.fy; renderPay(userId).catch(e => toast(e.message, true)); });
    $$('.acts button').forEach(x => x.onclick = () => x.dataset.a === 'loan' ? loanForm(j) : entryForm(j, x.dataset.a));
    $$('.slipB').forEach(x => x.onclick = () => go('#/slip/' + j.user.id + '/' + x.dataset.m));
    $$('.mhead').forEach(x => x.onclick = () => x.parentNode.classList.toggle('open'));
    $$('.delE').forEach(x => x.onclick = () => confirmBox('Delete this entry?', x.dataset.t, 'Delete', async () => { await api('deleteEntry', { id: x.dataset.e }); toast('Deleted'); renderPay(userId); }));
    $$('.delL').forEach(x => x.onclick = () => confirmBox('Delete this loan?', 'The loan and its EMI changes will be removed.', 'Delete', async () => { await api('deleteLoan', { id: x.dataset.l }); toast('Deleted'); renderPay(userId); }));
    $$('.emiC').forEach(x => x.onclick = () => entryForm(j, 'loan_emi', x.dataset.l));
    const reload = () => renderPay(userId).catch(e => toast(e.message, true));
    S._payReload = reload;
  }

  function monthCard(m, j) {
    const d = m.days;
    const rows = [['Earned (' + m.payable + ' days)', m.earned]];
    if (m.bonus) rows.push(['Bonus / additions', m.bonus]);
    if (m.fines) rows.push(['Fines (' + m.fineCount + ')', -m.fines]);
    if (m.advRec) rows.push(['Advance recovery', -m.advRec]);
    if (m.emi) rows.push(['Loan EMI', -m.emi]);
    if (m.otherDed) rows.push(['Other deductions', -m.otherDed]);
    const cur = m.month === j.today.slice(0, 7);
    return '<div class="card mcard' + (cur ? ' open' : '') + '"><div class="mhead"><div><b>' + monName(m.month) + '</b>' + (m.locked ? ' <span class="badge admin">🔒</span>' : '') + (cur ? ' <span class="badge">So far</span>' : '') +
      '<small>Payable days ' + m.payable + ' · Net ' + rs(m.net) + '</small></div><div class="amt">' + balTxt(m.closing) + '<small>Balance</small></div></div>' +
      '<div class="mbody"><div class="muted" style="margin-bottom:6px">P ' + d.P + ' · HD ' + d.HD + ' · AB ' + d.AB + ' · PL ' + d.PL + ' · WO ' + d.WO + (d.WOu ? ' (+' + d.WOu + ' unpaid)' : '') + ' · ' + esc(m.basis) + '</div>' +
      '<table class="tbl">' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + rs(r[1]) + '</td></tr>').join('') +
      '<tr class="tot"><td>Net payable</td><td>' + rs(m.net) + '</td></tr><tr><td>Previous balance</td><td>' + rs(m.opening) + '</td></tr><tr><td>Paid this month</td><td>' + rs(-m.payments) + '</td></tr>' +
      '<tr class="tot"><td>Closing balance</td><td>' + rs(m.closing) + '</td></tr></table>' +
      (m.advGiven ? '<div class="muted">Advance given this month: ' + rs(m.advGiven) + '</div>' : '') +
      (m.entries && m.entries.length ? '<div class="sec" style="margin-top:10px">Entries</div>' + m.entries.map(e => '<div class="entry"><div><b>' + esc(e.label) + '</b> ' + rs(e.amount) + (e.mode ? ' · ' + e.mode.toUpperCase() : '') +
        '<small>' + esc(e.date) + (e.note ? ' · ' + esc(e.note) : '') + ' · by ' + esc(e.by) + '</small></div>' + (j.canAdd && !m.locked ? '<button class="link delE" data-e="' + esc(e.id) + '" data-t="' + esc(e.label + ' ' + rs(e.amount) + ' on ' + e.date) + '">✕</button>' : '') + '</div>').join('') : '') +
      '<button class="btn ghost sm slipB" data-m="' + m.month + '" style="margin-top:10px">🧾 Salary slip</button></div></div>';
  }

  function entryForm(j, type, loanId) {
    const T = { payment: 'Add payment', advance: 'Give advance', adv_rec: 'Recover advance', bonus: 'Add bonus / addition', deduction: 'Add deduction', loan_emi: 'Change loan EMI for a month' };
    const cm = j.today.slice(0, 7);
    const needMode = type === 'payment' || type === 'advance';
    const needMonth = type === 'adv_rec' || type === 'loan_emi';
    modal('<h3>' + T[type] + '</h3><div class="muted">' + esc(j.user.name) + (type === 'adv_rec' ? ' · Advance due ' + rs(j.advanceOut) : '') + (type === 'loan_emi' ? ' · enter 0 to skip EMI' : '') + '</div><div class="gap"></div>' +
      '<label class="f"><span>Amount (₹)</span><input type="number" id="eA" min="0" step="any" inputmode="decimal"' + (type === 'adv_rec' ? ' value="' + j.advanceOut + '"' : '') + '></label>' +
      (needMonth ? '<label class="f"><span>For salary month</span><input type="month" id="eM" max="' + cm + '" value="' + cm + '"></label>' : '<label class="f"><span>Date</span><input type="date" id="eD" max="' + j.today + '" value="' + j.today + '"></label>') +
      (needMode ? '<label class="f"><span>Mode</span><div class="days"><label><input type="radio" name="eMo" value="cash" checked><span>Cash</span></label><label><input type="radio" name="eMo" value="upi"><span>UPI</span></label></div></label>' : '') +
      '<label class="f"><span>Note (optional)</span><input type="text" id="eN" maxlength="200"></label>' +
      '<button class="btn" id="eS">Save</button><div class="gap"></div><button class="btn ghost" id="eC">Cancel</button>');
    on('eC', closeModal);
    on('eS', async () => {
      const mo = $('input[name=eMo]:checked');
      try {
        await api('addEntry', { userId: j.user.id, type: type, amount: val('eA'), date: needMonth ? j.today : val('eD'), month: needMonth ? val('eM') : '', mode: mo ? mo.value : '', note: val('eN'), loanId: loanId || '' });
        closeModal(); toast('Saved'); S._payReload && S._payReload();
      } catch (e) { toast(e.message, true); }
    });
  }

  function loanForm(j) {
    const cm = j.today.slice(0, 7);
    const p = cm.split('-').map(Number); const nm = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1);
    modal('<h3>Give loan</h3><div class="muted">' + esc(j.user.name) + '</div><div class="gap"></div>' +
      '<div class="row2"><label class="f"><span>Loan amount (₹)</span><input type="number" id="lA" min="0" inputmode="decimal"></label><label class="f"><span>Monthly EMI (₹)</span><input type="number" id="lE" min="0" inputmode="decimal"></label></div>' +
      '<div class="row2"><label class="f"><span>Date given</span><input type="date" id="lD" max="' + j.today + '" value="' + j.today + '"></label><label class="f"><span>EMI starts from</span><input type="month" id="lS" value="' + nm + '"></label></div>' +
      '<label class="f"><span>Mode</span><div class="days"><label><input type="radio" name="lMo" value="cash" checked><span>Cash</span></label><label><input type="radio" name="lMo" value="upi"><span>UPI</span></label></div></label>' +
      '<label class="f"><span>Note (optional)</span><input type="text" id="lN" maxlength="200"></label><div class="muted" id="lInfo"></div>' +
      '<button class="btn" id="lSv">Save</button><div class="gap"></div><button class="btn ghost" id="lC">Cancel</button>');
    const info = () => { const a = Number(val('lA')), e = Number(val('lE')); $('#lInfo').textContent = a > 0 && e > 0 ? 'About ' + Math.ceil(a / e) + ' monthly EMIs' : ''; };
    $('#lA').oninput = info; $('#lE').oninput = info;
    on('lC', closeModal);
    on('lSv', async () => {
      try {
        await api('addLoan', { userId: j.user.id, amount: val('lA'), emi: val('lE'), date: val('lD'), startMonth: val('lS'), mode: $('input[name=lMo]:checked').value, note: val('lN') });
        closeModal(); toast('Loan saved'); S._payReload && S._payReload();
      } catch (e) { toast(e.message, true); }
    });
  }

  async function renderSlip(userId, month) {
    const j = await api('salarySlip', { userId: userId, month: month });
    const m = j.month, d = m.days;
    const earn = [['Salary earned', m.earned]]; if (m.bonus) earn.push(['Bonus / additions', m.bonus]);
    const ded = []; if (m.fines) ded.push(['Fines', m.fines]); if (m.advRec) ded.push(['Advance recovery', m.advRec]); if (m.emi) ded.push(['Loan EMI', m.emi]); if (m.otherDed) ded.push(['Other deductions', m.otherDed]);
    const n = Math.max(earn.length, ded.length, 1);
    let tr = '';
    for (let i = 0; i < n; i++) tr += '<tr><td>' + (earn[i] ? esc(earn[i][0]) : '') + '</td><td class="r">' + (earn[i] ? rs(earn[i][1]) : '') + '</td><td>' + (ded[i] ? esc(ded[i][0]) : '') + '</td><td class="r">' + (ded[i] ? rs(ded[i][1]) : '') + '</td></tr>';
    const pays = j.entries.filter(e => e.type === 'payment');
    const b = '<div class="slip" id="slip"><div class="sh"><h2>' + esc(j.firm.name) + '</h2>' + (j.firm.address ? '<div>' + esc(j.firm.address) + '</div>' : '') + (j.firm.phone ? '<div>📞 ' + esc(j.firm.phone) + '</div>' : '') +
      '<div class="st2">Salary Slip – ' + monName(m.month, true) + '</div></div>' +
      '<table class="kv"><tr><td>Name</td><td><b>' + esc(j.user.name) + '</b></td><td>Mobile</td><td>' + esc(j.user.mobile) + '</td></tr>' +
      '<tr><td>Pay type</td><td>' + esc(j.user.payType) + ' ₹' + Number(j.user.salary).toLocaleString('en-IN') + '</td><td>Joining</td><td>' + esc(j.user.joinDate || '–') + '</td></tr></table>' +
      '<table class="att"><tr><th>Present</th><th>Half Day</th><th>Absent</th><th>Paid Leave</th><th>Week Off</th><th>Payable days</th></tr><tr><td>' + d.P + '</td><td>' + d.HD + '</td><td>' + d.AB + '</td><td>' + d.PL + '</td><td>' + d.WO + '</td><td><b>' + m.payable + '</b></td></tr></table>' +
      '<div class="muted" style="margin:4px 0 8px">' + esc(m.basis) + '</div>' +
      '<table class="ed"><tr><th>Earnings</th><th class="r">₹</th><th>Deductions</th><th class="r">₹</th></tr>' + tr +
      '<tr class="tot"><td>Total earnings</td><td class="r">' + rs(m.earned + m.bonus) + '</td><td>Total deductions</td><td class="r">' + rs(m.deductions) + '</td></tr></table>' +
      '<table class="kv sum"><tr><td>Net payable for the month</td><td class="r"><b>' + rs(m.net) + '</b></td></tr><tr><td>Previous balance</td><td class="r">' + rs(m.opening) + '</td></tr>' +
      '<tr><td>Paid this month' + (pays.length ? ' (' + pays.map(p => p.date.slice(8) + '/' + p.date.slice(5, 7) + ' ' + p.mode.toUpperCase() + ' ' + rs(p.amount)).join(', ') + ')' : '') + '</td><td class="r">' + rs(m.payments) + '</td></tr>' +
      '<tr class="tot"><td>Balance ' + (m.closing >= 0 ? 'payable' : 'recoverable') + '</td><td class="r">' + rs(Math.abs(m.closing)) + '</td></tr></table>' +
      ((j.advanceOut || j.loanOut) ? '<div class="muted">Advance outstanding ' + rs(j.advanceOut) + ' · Loan outstanding ' + rs(j.loanOut) + '</div>' : '') +
      '<div class="sf"><span>Generated ' + esc(j.generated) + (m.locked ? ' · Final' : ' · Provisional') + '</span><span>Signature</span></div></div>' +
      '<div class="noprint"><div class="gap"></div><button class="btn" id="prt">🖨 Print / Save as PDF</button>' + (j.canSend ? '<div class="gap"></div><button class="btn ghost" id="wa">Send on WhatsApp</button>' : '') + '</div>';
    page('Salary Slip', b, { back: true });
    on('prt', () => window.print());
    on('wa', () => confirmBox('Send slip on WhatsApp?', 'A text summary of this slip will be sent to ' + j.user.name + ' (' + j.user.mobile + ') from the Tally WhatsApp number.', 'Send', async () => { await api('sendSlip', { userId: userId, month: month }); toast('Queued for WhatsApp'); }));
  }

  async function renderPayLog() {
    const f = curFirm();
    if (!f || !hasPerm('pay_view')) return go('#/home');
    if (!S.logMonth) S.logMonth = todayStr().slice(0, 7);
    const j = await api('paymentLog', { firmId: f.id, month: S.logMonth });
    let b = '<label class="f"><span>Month</span><input type="month" id="lm" max="' + todayStr().slice(0, 7) + '" value="' + S.logMonth + '"></label>' +
      '<div class="summary"><div><small>Total paid out</small><b>' + rs(j.total) + '</b></div><div><small>Cash</small><b>' + rs(j.cash) + '</b></div><div><small>UPI</small><b>' + rs(j.upi) + '</b></div></div>';
    b += j.items.length ? '<div class="card" style="padding:4px 14px">' + j.items.map(x => '<div class="entry"><div><b>' + esc(x.name) + '</b> · ' + esc(x.label) + '<small>' + esc(x.date) + ' · ' + esc(x.mode.toUpperCase()) + (x.note ? ' · ' + esc(x.note) : '') + ' · by ' + esc(x.by) + '</small></div><b>' + rs(x.amount) + '</b></div>').join('') + '</div>'
      : '<div class="card muted center">No payments this month.</div>';
    page('Payment Log', b, { firmSel: true, back: true });
    $('#lm').onchange = e => { if (e.target.value) { S.logMonth = e.target.value; renderPayLog().catch(er => toast(er.message, true)); } };
  }

  async function renderOpening() {
    const f = curFirm();
    if (!f || !isAdmin()) return go('#/home');
    const j = await api('getOpening', { firmId: f.id });
    let b = '<div class="info">Enter each person\'s balances on the day you move from PagarBook. <b>Pending</b> = salary you still owe them (use minus if they owe you). Advance and loan = amount they still have to repay.</div>' +
      '<label class="f"><span>Salary start month in StaffBook</span><input type="month" id="osm" value="' + esc(j.startMonth || todayStr().slice(0, 7)) + '"></label>' +
      '<div class="muted" style="margin-bottom:8px">Salary is calculated from this month onwards. Earlier months are ignored.</div>' +
      '<button class="btn ghost" id="xl">📥 Import from Excel</button><input type="file" id="xlf" accept=".xlsx,.xls,.csv" class="hidden"><div class="muted center" id="xlMsg" style="margin:6px 0 10px">Columns needed: Mobile (or Name), Pending/Balance, Advance, Loan, EMI</div>';
    b += j.list.map(s => '<div class="card ob" data-id="' + esc(s.id) + '" data-m="' + esc(s.mobile) + '" data-n="' + esc(s.name.toLowerCase()) + '"><b>' + esc(s.name) + '</b> <small class="muted">' + esc(s.mobile) + '</small>' +
      '<div class="row4"><label><span>Pending</span><input type="number" step="any" class="oB" value="' + (s.balance || '') + '"></label><label><span>Advance</span><input type="number" step="any" class="oA" value="' + (s.advance || '') + '"></label>' +
      '<label><span>Loan</span><input type="number" step="any" class="oL" value="' + (s.loan || '') + '"></label><label><span>EMI</span><input type="number" step="any" class="oE" value="' + (s.emi || '') + '"></label></div></div>').join('');
    b += '<button class="btn" id="oS">Save opening balances</button>';
    page('Opening Balances', b, { firmSel: true, back: true });
    on('xl', () => $('#xlf').click());
    $('#xlf').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
        const wb = XLSX.read(await file.arrayBuffer());
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        let hi = rows.findIndex(r => r.some(c => /mobile|phone|name/i.test(String(c))));
        if (hi < 0) throw new Error('Could not find a header row with Mobile or Name');
        const H = rows[hi].map(c => String(c).toLowerCase());
        const col = re => H.findIndex(h => re.test(h));
        const cM = col(/mobile|phone|contact/), cN = col(/name/), cB = col(/pending|balance|due|closing/), cA = col(/advance/), cL = col(/loan/), cE = col(/emi|instal/);
        let hit = 0;
        rows.slice(hi + 1).forEach(r => {
          const mob = cM >= 0 ? String(r[cM]).replace(/\D/g, '').slice(-10) : '';
          const nm = cN >= 0 ? String(r[cN]).trim().toLowerCase() : '';
          const card = $$('.ob').find(c => (mob && c.dataset.m === mob) || (nm && c.dataset.n === nm));
          if (!card) return;
          hit++;
          const num = i => i >= 0 && r[i] !== '' ? Number(String(r[i]).replace(/[^\d.-]/g, '')) || 0 : null;
          if (num(cB) !== null) $('.oB', card).value = num(cB);
          if (num(cA) !== null) $('.oA', card).value = num(cA);
          if (num(cL) !== null) $('.oL', card).value = num(cL);
          if (num(cE) !== null) $('.oE', card).value = num(cE);
        });
        $('#xlMsg').textContent = 'Filled ' + hit + ' staff from the file. Check the numbers, then tap Save.';
      } catch (er) { toast(er.message, true); }
    };
    on('oS', () => confirmBox('Save opening balances?', 'Earlier opening entries for these staff will be replaced.', 'Save', async () => {
      const rows = $$('.ob').map(c => ({ userId: c.dataset.id, balance: $('.oB', c).value, advance: $('.oA', c).value, loan: $('.oL', c).value, emi: $('.oE', c).value }));
      const bad = rows.find(r => Number(r.loan) > 0 && !(Number(r.emi) > 0));
      if (bad) throw new Error('Enter the EMI for every loan');
      const r = await api('saveOpening', { firmId: f.id, startMonth: val('osm'), rows: rows });
      S.me = (await api('me')).profile;
      toast('Saved for ' + r.saved + ' staff'); go('#/salary');
    }));
  }

  function loadScript(src) {
    return new Promise((res, rej) => { if ([].some.call(document.scripts, s => s.src === src)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load Excel reader. Check internet.')); document.head.appendChild(s); });
  }

  // ================= KIOSKS (Phase 4) =================
  async function renderKiosks() {
    if (!hasPerm('kiosk')) return go('#/home');
    const j = await api('listKiosks');
    const SL = { strict: 'Strict', normal: 'Normal', relaxed: 'Relaxed' };
    let b = '<div class="info">To set up a kiosk, open <b>Kiosk mode</b> on the phone or tablet that will stay at the entrance, log in, and tick the businesses it serves. Then add (enroll) staff faces from the kiosk or from each staff member\'s page.</div>' +
      '<a class="btn" href="kiosk.html">🙂 Open kiosk mode on this device</a><div class="gap"></div>';
    b += j.kiosks.length ? j.kiosks.map(k => '<div class="card" data-id="' + esc(k.id) + '"><div class="trow"><b>' + esc(k.name) + '</b>' + (k.active ? '<span class="badge admin">Active</span>' : '<span class="badge off">Off</span>') + '</div>' +
      '<div class="muted">' + esc(k.firms.join(', ')) + '</div><div class="muted">Last online: ' + esc(k.lastSeen || '–') + ' · Match ' + SL[k.settings.strict] + ' · Blink ' + k.settings.blink + ' · Repeat gap ' + k.settings.gapMin + ' min</div>' +
      (k.canEdit ? '<div class="row2" style="margin-top:8px"><button class="btn ghost sm tg">' + (k.active ? 'Switch off' : 'Switch on') + '</button><button class="btn warn sm dl">Remove</button></div>' : '') + '</div>').join('')
      : '<div class="card muted center">No kiosks yet.</div>';
    page('Kiosks', b, { back: true });
    $$('.card[data-id]').forEach(c => {
      const k = j.kiosks.find(x => x.id === c.dataset.id);
      const tg = $('.tg', c), dl = $('.dl', c);
      if (tg) tg.onclick = async () => { try { await api('saveKioskSettings', { id: k.id, active: !k.active, settings: {} }); renderKiosks(); } catch (e) { toast(e.message, true); } };
      if (dl) dl.onclick = () => confirmBox('Remove kiosk "' + k.name + '"?', 'That device will stop taking attendance. Faces stay saved.', 'Remove', async () => { await api('deleteKiosk', { id: k.id }); toast('Removed'); renderKiosks(); });
    });
  }

  // ================= ACCOUNT =================
  function renderAccount() {
    const m = S.me;
    const b = '<div class="card"><div class="li" style="box-shadow:none;padding:0;cursor:default"><div class="av">' + esc(initials(m.name)) + '</div><div class="t"><b>' + esc(m.name) + '</b><small>' + esc(m.mobile) + '</small></div><span class="badge ' + m.role + '">' + ROLE[m.role] + '</span></div>' +
      (m.onPayroll ? '<div class="muted" style="margin-top:10px">Staff of: ' + esc(m.firmName) + '</div>' : '') + '</div>' +
      (m.role === 'mainadmin' ? '<button class="btn ghost" id="me">Edit my details</button><div class="gap"></div>' : '') +
      '<button class="btn ghost" id="cp">Change password</button><div class="gap"></div>' +
      (m.selfie ? '<button class="btn ghost" id="np">🔔 Attendance reminders</button><div class="gap"></div>' : '') +
      '<button class="btn ghost hidden" id="inst">Install app on this phone</button><div class="gap"></div>' +
      '<button class="btn warn" id="lo">Log out</button>' +
      '<div class="credit">' + esc(APP) + ' · Developed by : Nikhil</div>';
    page('Account', b);
    on('cp', () => go('#/password'));
    on('me', () => go('#/user/' + m.id));
    on('lo', logout);
    on('np', async () => {
      try {
        const okk = await ensurePush(true);
        if (!okk) return toast('Notifications are blocked for this app. Allow them in Chrome site settings.', true);
        const r = await api('testPush');
        toast(r.helperOnline ? 'Reminders are on. A test notification is on its way.' : 'Reminders are on, but the server helper looks offline.', !r.helperOnline);
      } catch (e) { toast(e.message, true); }
    });
    if (deferredPrompt) { $('#inst').classList.remove('hidden'); on('inst', () => { deferredPrompt.prompt(); deferredPrompt = null; $('#inst').classList.add('hidden'); }); }
  }

  // ================= INSTALL / START =================
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  route();
})();
