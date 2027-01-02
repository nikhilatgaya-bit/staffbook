/* StaffBook – Phase 1 app. Developed by : Nikhil */
(function () {
  'use strict';
  const CFG = window.SB_CONFIG || {};
  const APP = CFG.APP_NAME || 'StaffBook';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ST = { P: 'Present', HD: 'Half Day', AB: 'Absent', PL: 'Paid Leave', WO: 'Week Off', HU: 'Holiday (unpaid)' };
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

  async function rawApi(action, data, quiet) {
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

  // ---------- Fast loading: show the last saved copy at once, then refresh it from the server ----------
  const READ = ['me', 'getAttendance', 'staffList', 'getUser', 'salaryOverview', 'getDay', 'myMonth', 'listLocations', 'listApprovals',
    'getToday', 'getSettings', 'listTeam', 'listFirms', 'listKiosks', 'salaryList', 'paymentLog', 'getOpening', 'getPhoto', 'faceStatus',
    'getDayLog', 'salarySlip', 'pushKey', 'slipHtml'];
  const NO_DISK = ['getPhoto', 'salarySlip', 'slipHtml'];          // kept in memory only (large)
  const FRESH_MS = 4000;                                // a copy younger than this is not re-checked
  const MEM = {}; const inflight = {};
  let cacheGen = 0, routeAt = 0, lastInput = 0, rerenderT = null;
  document.addEventListener('click', () => { lastInput = Date.now(); }, true);
  document.addEventListener('input', () => { lastInput = Date.now(); }, true);
  const ckey = (action, data) => (S.token || '').slice(-10) + '|' + action + '|' + JSON.stringify(data || {});
  function cacheGet(k) {
    if (MEM[k]) return MEM[k];
    try { const v = localStorage.getItem('sbc:' + k); if (v) return (MEM[k] = JSON.parse(v)); } catch (_) { }
    return null;
  }
  function cachePut(k, action, j) {
    const e = { t: Date.now(), s: JSON.stringify(j) };
    MEM[k] = e;
    if (NO_DISK.indexOf(action) >= 0) return;
    try { localStorage.setItem('sbc:' + k, JSON.stringify(e)); }
    catch (_) { cacheClear(true); try { localStorage.setItem('sbc:' + k, JSON.stringify(e)); } catch (__) { } }
  }
  // After any change (save, punch, payment…) old copies are thrown away so nothing out of date is shown.
  function cacheClear(all) {
    cacheGen++;
    Object.keys(MEM).forEach(k => { if (all || k.indexOf('|getPhoto|') < 0) delete MEM[k]; });
    try { Object.keys(localStorage).forEach(k => { if (k.indexOf('sbc:') === 0) localStorage.removeItem(k); }); } catch (_) { }
  }
  function refreshBar(on) { document.body.classList.toggle('syncing', !!on); }
  function revalidate(action, data, k, old) {
    if (inflight[k]) return;
    const gen = cacheGen, hash = location.hash, started = routeAt;
    inflight[k] = true; refreshBar(true);
    rawApi(action, data, true).then(j => {
      if (gen !== cacheGen) return;
      const changed = JSON.stringify(j) !== old.s;
      cachePut(k, action, j);
      if (!changed) return;
      if (action === 'me' && S.me) S.me = j.profile;
      if (location.hash !== hash) return;
      const busy = lastInput > started || !document.getElementById('modal').classList.contains('hidden') ||
        (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      if (busy) { updatedChip(); return; }
      clearTimeout(rerenderT);
      rerenderT = setTimeout(() => { const y = window.scrollY; route().then(() => window.scrollTo(0, y)); }, 120);
    }).catch(() => { }).finally(() => { delete inflight[k]; if (!Object.keys(inflight).length) refreshBar(false); });
  }
  function updatedChip() {
    let c = document.getElementById('updChip');
    if (!c) { c = document.createElement('button'); c.id = 'updChip'; c.className = 'updchip'; document.body.appendChild(c); }
    c.textContent = '⟳ New data – tap to refresh'; c.classList.remove('hidden');
    c.onclick = () => { c.classList.add('hidden'); const y = window.scrollY; route().then(() => window.scrollTo(0, y)); };
    clearTimeout(c._t); c._t = setTimeout(() => c.classList.add('hidden'), 8000);
  }
  window.addEventListener('hashchange', () => { const c = document.getElementById('updChip'); if (c) c.classList.add('hidden'); });

  async function api(action, data, quiet) {
    if (READ.indexOf(action) >= 0 && S.token) {
      const k = ckey(action, data);
      const hit = cacheGet(k);
      if (hit) {
        if (action !== 'getPhoto' && Date.now() - hit.t > FRESH_MS) revalidate(action, data, k, hit);
        return JSON.parse(hit.s);
      }
      const gen = cacheGen;
      const j = await rawApi(action, data, quiet);
      if (gen === cacheGen) cachePut(k, action, j);
      return j;
    }
    const j = await rawApi(action, data, quiet);
    if (READ.indexOf(action) < 0 && ['slipPdf', 'testPush'].indexOf(action) < 0) cacheClear(false);
    if (j.token && j.profile) cachePut(j.token.slice(-10) + '|me|{}', 'me', { profile: j.profile }); // next app open starts instantly
    return j;
  }

  function clearLogin() { cacheClear(true); ls(PIN_KEY, null); ls('sb_pin_fails', null); S.token = ''; S.me = null; ls('sb_token', null); S.login = { step: 'mobile', mobile: S.mobile, sentTo: '', msg: '', warn: '' }; }

  // ---------------- navigation (app-style back button) ----------------
  // Every history entry remembers its depth: Home and the bottom-bar tabs are depth 0.
  // Opening a tab or Home goes back to depth 0 instead of piling up pages, so Back on Home leaves the app,
  // and Back never walks through old screens (or pages of deleted staff).
  const ROOTS = ['#/home', '#/attendance', '#/my', '#/locations', '#/account'];
  const isRoot = h => !h || h === '#' || h === '#/' || ROOTS.indexOf(h) >= 0;
  let lastD = 0, keepD = null, navPending = null;
  const depth = () => (history.state && typeof history.state.d === 'number') ? history.state.d : 0;
  function stamp() {
    const st = history.state;
    if (st && typeof st.d === 'number') { lastD = st.d; return; }
    const d = keepD !== null ? keepD : (isRoot(location.hash) ? 0 : lastD + 1);
    keepD = null;
    try { history.replaceState({ d: d }, ''); } catch (_) { }
    lastD = d;
  }
  function replaceHash(h) { keepD = isRoot(h) ? 0 : depth(); location.replace(h); }
  // Go to a root page (optionally then open one page on top of it), dropping everything in between.
  function goRoot(root, then) {
    const d = depth();
    if (d > 0) { navPending = { root: root, then: then || '' }; history.go(-d); return; }
    if (location.hash !== root) { navPending = { then: then || '' }; replaceHash(root); return; }
    if (then) location.hash = then; else route();
  }
  function go(hash) {
    if (location.hash === hash) return route();
    if (isRoot(hash)) return goRoot(hash);
    location.hash = hash;
  }
  function onNav() {
    if (navPending && navPending.root && depth() === 0) {
      const p = navPending; navPending = { then: p.then };
      if (location.hash !== p.root) { replaceHash(p.root); return; }
    }
    if (navPending && navPending.then) { const t = navPending.then; navPending = null; stamp(); location.hash = t; return; }
    navPending = null;
    stamp(); route();
  }
  window.addEventListener('hashchange', onNav);
  if (!history.state || typeof history.state.d !== 'number') { try { history.replaceState({ d: isRoot(location.hash) ? 0 : 1 }, ''); } catch (_) { } }
  lastD = depth();
  // bottom bar links behave like tabs
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('nav.nav a[href^="#/"]');
    if (!a) return;
    e.preventDefault(); go(a.getAttribute('href'));
  });

  function firmList() { return (S.me && S.me.firms) || []; }
  function curFirm() { return firmList().find(f => f.id === S.firm) || firmList()[0] || null; }
  function hasPerm(p) { return S.me && S.me.perms.indexOf(p) >= 0; }
  function isAdmin() { return S.me && (S.me.role === 'admin' || S.me.role === 'mainadmin'); }

  // ---------------- router ----------------
  async function route() {
    routeAt = Date.now();
    if (S.gone && Object.keys(S.gone).some(id => location.hash.indexOf(id) >= 0)) { goRoot('#/home', '#/staff'); return; }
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
      if (v === 'pay') return await renderProfile(h[2] || S.me.id);
      if (v === 'staff') return h[2] ? await renderProfile(h[2]) : await renderStaffList();
      if (v === 'mdet') return await renderMonthDetail(h[2], h[3]);
      if (v === 'loans') return await renderLoans(h[2]);
      if (v === 'adv') return await renderAdvances(h[2]);
      if (v === 'slips') return await renderSlips(h[2]);
      if (v === 'satt') return await renderStaffAtt(h[2]);
      if (v === 'reports') return await renderReports();
      if (v === 'aday') return await renderAttDetail(h[2]);
      if (v === 'acct') return renderAcct();
      if (v === 'applock') return renderAppLock();
      if (v === 'import') return renderImport();
      if (v === 'salhist') return await renderSalHist(h[2]);
      if (v === 'kyc') return await renderKyc(h[2]);
      if (v === 'templates') return await renderTemplates(h[2]);
      if (v === 'tpl') return await renderTplForm(h[2], h[3]);
      if (v === 'holidays') return await renderHolidays();
      if (v === 'salaccess') return await renderSalAccess();
      if (v === 'attrules') return await renderAttRules();
      if (v === 'punchloc') return await renderPunchLoc();
      if (v === 'usage') return await renderUsage();
      if (v === 'messages') return await renderMessages();
      if (v === 'backups') return await renderBackups();
      if (v === 'activity') return await renderActivity();
      if (v === 'payout') return await renderPayout();
      if (v === 'pinfo') return await renderInfo('p');
      if (v === 'einfo') return await renderInfo('e');
      if (v === 'bulkpay') return await renderBulkPay();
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
    bar.innerHTML = t.next.map(n => '<button class="pbtn ' + n + '" data-t="' + n + '">' + (n === 'in' || n === 'out' ? '<svg class="ic" viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg> ' : '') + PL[n] + '</button>').join('');
    $$('.pbtn', bar).forEach(b => b.onclick = () => startPunch(b.dataset.t));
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
        '<br><small class="muted">' + (p.source === 'manual' ? 'Entered by ' + esc(p.reviewedBy) : p.field ? '🚶 ' + esc(p.locName) : (p.inside ? '📍 ' + esc(p.locName) + ' (' + esc(p.distance) + ' m)' : '⚠ Outside' + (p.locName ? ' – ' + esc(p.distance) + ' m from ' + esc(p.locName) : '')) +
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
      if (kind === 'staff') return (u.mobile || 'No mobile') + (u.payType ? ' · ' + u.payType + ' ₹' + Number(u.salary || 0).toLocaleString('en-IN') : '');
      return u.mobile + ' · ' + (u.role === 'mainadmin' ? 'All firms' : u.accessFirms.map(fname).filter(Boolean).join(', '));
    };
    body += j.users.length ? j.users.map(u =>
      '<div class="li" data-id="' + esc(u.id) + '" data-n="' + esc((u.name + ' ' + u.mobile).toLowerCase()) + '"><div class="av">' + esc(initials(u.name)) + '</div><div class="t"><b>' + esc(u.name) + '</b><small>' + esc(sub(u)) + '</small></div>' +
      (u.role !== 'staff' ? '<span class="badge ' + u.role + '">' + ROLE[u.role] + '</span>' : '') + (!u.active ? ' <span class="badge off">Inactive</span>' : '') + '</div>').join('')
      : '<div class="card muted center">Nobody here yet.</div>';
    const canAdd = kind === 'staff' ? (isAdmin() || hasPerm('staff_add')) : (kind === 'managers' ? isAdmin() : S.me.role === 'mainadmin');
    if (canAdd) body += '<button class="fab" id="add">＋ Add ' + (kind === 'staff' ? 'Staff' : kind === 'managers' ? 'Manager' : 'Admin') + '</button>';
    page('Managers & Admins', body, { back: true, center: true });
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
        payType: 'monthly', salary: '', weekOff: ['0'], weekOffPaid: true, salaryView: true, selfie: false, geoFree: false, breakOn: false, breakMin: '', shiftStart: '', shiftEnd: '', joinDate: todayStr(), active: true, canEdit: true, canReset: false };
    } else {
      u = (await api('getUser', { id: id })).user;
    }
    const me = S.me;
    let locs = [];
    try { locs = (await api('listLocations', {}, true)).locations.filter(l => l.active || (u.locations || []).indexOf(l.id) >= 0); } catch (_) { }
    u.locations = u.locations || [];
    let tpls = [];
    if (u.firmId) try { tpls = (await api('listTemplates', { firmId: u.firmId }, true)).list; } catch (_) { }
    if (u.salaryView === true) u.salaryView = 'all'; if (u.salaryView === false || !u.salaryView) u.salaryView = 'none';
    const tplSel = (kind, cur, none, label) => { const L = tpls.filter(t => t.kind === kind); return '<label class="f tplsel"><span>' + label + '</span><select id="' + kind + 'Tpl"' + dis + '><option value="">' + none + '</option>' +
      L.map(t => '<option value="' + esc(t.id) + '"' + (t.id === cur ? ' selected' : '') + '>' + esc(t.name) + (kind === 'shift' ? ' (' + t12(t.data.start) + ' – ' + t12(t.data.end) + ')' : '') + '</option>').join('') + '</select>' +
      (L.length ? '' : '<small class="muted">No ' + label.toLowerCase() + ' templates yet' + (isAdmin() ? ' – make them in Settings' : '') + '</small>') + '</label>'; };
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
      '<label class="f"><span>Mobile number (login ID)</span><input type="tel" id="mobile" maxlength="10" inputmode="numeric" value="' + esc(u.mobile) + '"' + dis + ' placeholder="Leave empty if staff has no phone">' +
        '<small class="muted" id="mobHint">Staff without a phone can be added without a number. They cannot log in; mark their attendance as manager or by the face kiosk.</small></label>' +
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
      '<div id="effBox" class="effbox hidden"><b>Salary change</b><div class="row2"><label class="f"><span>New salary applies from</span><input type="month" id="effMonth" value="' + todayStr().slice(0, 7) + '"></label>' +
        '<label class="f"><span>Reason (optional)</span><input type="text" id="salNote" maxlength="200" placeholder="e.g. Annual increment"></label></div><small class="muted">Months before this keep the old salary. It is saved in Salary History.</small></div>' +
      '<label class="f"><span>Joining date</span><input type="date" id="joinDate" value="' + esc(u.joinDate) + '"' + dis + '></label>' +
      tplSel('shift', u.shiftTpl, 'Custom timing', 'Shift') +
      '<div id="shiftRow"><div class="row2"><label class="f"><span>Shift start</span><input type="time" id="shiftStart" value="' + esc(u.shiftStart) + '"' + dis + '></label>' +
      '<label class="f"><span>Shift end</span><input type="time" id="shiftEnd" value="' + esc(u.shiftEnd) + '"' + dis + '></label></div></div>' +
      '<label class="f"><span>Weekly off day(s)</span><div class="days">' + DAYS.map((d, i) => '<label><input type="checkbox" class="wo" value="' + i + '"' + (u.weekOff.indexOf(String(i)) >= 0 ? ' checked' : '') + dis + '><span>' + d + '</span></label>').join('') + '</div></label>' +
      '<label class="chk"><input type="checkbox" id="weekOffPaid"' + (u.weekOffPaid ? ' checked' : '') + dis + '> Week off is paid</label>' +
      '<label class="f" style="margin-top:10px"><span>Salary details access (staff app)</span><select id="salaryView"' + dis + '>' + SAL_LV.map(l => '<option value="' + l[0] + '"' + (l[0] === u.salaryView ? ' selected' : '') + '>' + l[1] + '</option>').join('') + '</select></label>' +
      tplSel('att', u.attTpl, 'Custom setup', 'Attendance') + '<div id="attCustom">' +
      '<label class="chk"><input type="checkbox" id="selfie"' + (u.selfie ? ' checked' : '') + dis + '> Selfie + location punch in/out (staff app)</label>' +
      '<label class="chk"><input type="checkbox" id="breakOn"' + (u.breakOn ? ' checked' : '') + dis + '> Lunch break in/out</label>' +
      '<label class="f" id="breakBox" style="margin-top:10px"><span>Allowed break (minutes)</span><input type="number" id="breakMin" min="0" inputmode="numeric" value="' + esc(u.breakMin) + '"' + dis + '></label>' +
      '<div id="locBox"><div class="sec">Can punch at</div>' + (locs.length ? locs.map(l => '<label class="chk"><input type="checkbox" class="lc" value="' + esc(l.id) + '"' + (u.locations.indexOf(l.id) >= 0 ? ' checked' : '') + dis + '> ' + esc(l.name) + ' <small class="muted">(' + l.radius + ' m)</small></label>').join('')
        : '<div class="muted">No locations added yet' + (isAdmin() ? ' – add them under Home → Locations.' : '.') + '</div>') +
        '<label class="f" style="margin-top:10px"><span>Punch location</span><select id="geoFree"' + dis + '><option value="">Only at allowed locations (outside = approval)</option><option value="Y"' + (u.geoFree ? ' selected' : '') + '>Anywhere – field staff (no approval)</option></select></label>' +
        '<small class="muted" id="geoHint">Field staff can punch from any place. Selfie, GPS location and address are still saved. GPS must be on.</small></div></div>' +
      tplSel('fine', u.fineTpl, 'Default rule (manager decides)', 'Fine rule') +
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
      $('#geoHint').classList.toggle('hidden', $('#geoFree').value !== 'Y');
      $('#shiftRow').classList.toggle('hidden', !!$('#shiftTpl').value);
      $('#attCustom').classList.toggle('hidden', !!$('#attTpl').value);
      const firmChanged = $('#firmId').value !== u.firmId;
      ['shiftTpl', 'attTpl', 'fineTpl'].forEach(i => { const e = $('#' + i); if (firmChanged && e.value) { e.value = ''; } e.disabled = ro || firmChanged; });
      const salChanged = u.id && u.onPayroll && ($('#payType').value !== u.payType || Number($('#salary').value) !== Number(u.salary) || $('#weekOffPaid').checked !== !!u.weekOffPaid);
      $('#effBox').classList.toggle('hidden', !salChanged);
      const pt = $('#payType').value;
      $('#salLbl').textContent = pt === 'monthly' ? 'Monthly salary (₹)' : pt === 'daily' ? 'Daily wage (₹)' : 'Hourly rate (₹)';
    };
    ['role', 'onPayroll', 'breakOn', 'payType', 'selfie', 'geoFree', 'shiftTpl', 'attTpl', 'firmId', 'weekOffPaid', 'salary'].forEach(i => { const e = document.getElementById(i); if (e) e.addEventListener('change', sync); });
    if ($('#salary')) $('#salary').addEventListener('input', sync);
    sync();

    on('saveU', async () => {
      const role = $('#role') ? $('#role').value : u.role;
      const d = {
        id: u.id, name: val('name'), mobile: val('mobile'), role: role, active: $('#active') ? $('#active').checked : true,
        accessFirms: $$('.af:checked').map(x => x.value), perms: $$('.pm:checked').map(x => x.value),
        onPayroll: role === 'staff' || $('#onPayroll').checked, firmId: $('#firmId').value, payType: $('#payType').value, salary: val('salary'),
        joinDate: val('joinDate'), shiftStart: val('shiftStart'), shiftEnd: val('shiftEnd'), weekOff: $$('.wo:checked').map(x => x.value),
        weekOffPaid: $('#weekOffPaid').checked, selfie: $('#selfie').checked, breakOn: $('#breakOn').checked, breakMin: val('breakMin'),
        locations: $$('.lc:checked').map(x => x.value), geoFree: $('#geoFree').value === 'Y', salaryView: $('#salaryView').value,
        shiftTpl: $('#shiftTpl').value, attTpl: $('#attTpl').value, fineTpl: $('#fineTpl').value, effMonth: val('effMonth'), salaryNote: val('salNote')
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
      toast(r.removed === 'deleted' ? 'Deleted' : 'Deleted (history kept)');
      // go straight back to the list; pages of the deleted person are skipped if Back is pressed later
      (S.gone = S.gone || {})[u.id] = 1;
      goRoot('#/home', u.role === 'staff' || u.onPayroll ? '#/staff' : '#/team');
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
      '<label class="f"><span>Keep attendance photos for</span><select id="fpk">' + [['', 'Always (never delete)'], ['1', '1 month'], ['3', '3 months'], ['6', '6 months'], ['12', '12 months']].map(o => '<option value="' + o[0] + '"' + ((f.photoKeep || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>' +
        '<small class="muted">Older selfie and kiosk photos are deleted every night to save Google Drive space. Punch times and records stay. Photos of punches waiting for approval are never deleted.</small></label>' +
      (f.id ? '<label class="chk"><input type="checkbox" id="fa"' + (f.active ? ' checked' : '') + '> Active</label>' : '') +
      '<div class="gap"></div><button class="btn" id="fs">Save</button><div class="gap"></div><button class="btn ghost" id="fc">Cancel</button>');
    on('fc', closeModal);
    on('fs', async () => {
      try {
        const r = await api('saveFirm', { firm: { id: f.id, name: val('fn'), salaryBasis: $('#fb').value, active: $('#fa') ? $('#fa').checked : true, address: val('fad'), phone: val('fph'), startMonth: val('fsm'), photoKeep: $('#fpk').value } });
        S.me = r.profile; if (!curFirm() && firmList().length) S.firm = firmList()[0].id;
        closeModal(); toast('Saved'); renderFirms();
      } catch (e) { toast(e.message, true); }
    });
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
      '<label class="f"><span>Default location radius (metres)</span><input type="number" id="sr" value="' + esc(s.defaultRadius) + '"></label>' +
      '<small class="muted">Used for geo locations that have no radius of their own.</small><div class="gap"></div>' +
      '<button class="btn" id="ss">Save</button></div>' +
      '<div class="info">Half-day hours, late and early-out grace are now set for each business: Settings → <b>Attendance rules</b>.</div>' +
      '<button class="btn ghost" id="toAr">Open Attendance rules</button>';
    page('Location radius', b, { back: true });
    on('toAr', () => go('#/attrules'));
    on('ss', async () => {
      try { await api('saveSettings', { settings: { halfDayHours: s.halfDayHours, graceMin: s.graceMin, defaultRadius: val('sr') } }); toast('Saved'); }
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
    if (month) { S.slip = { userId: userId, month: month, kind: (S.slip && S.slip.kind) || 'summary' }; return renderSlips(userId); }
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
      '<div class="muted">' + esc(k.firms.join(', ')) + '</div><div class="muted">Last online: ' + esc(k.lastSeen || '–') + ' · Match ' + SL[k.settings.strict] + ' · Blink ' + k.settings.blink + ' · Repeat gap ' + k.settings.gapMin + ' min · ' + (k.settings.scanMode === 'single' ? 'Single scan = Present' : 'In & Out scans') + '</div>' +
      (k.canEdit ? '<button class="btn sm st" style="margin-top:8px">' + ic('sliders', 16) + ' Kiosk settings</button><div class="row2" style="margin-top:8px"><button class="btn ghost sm tg">' + (k.active ? 'Switch off' : 'Switch on') + '</button><button class="btn warn sm dl">Remove</button></div>' : '') + '</div>').join('')
      : '<div class="card muted center">No kiosks yet.</div>';
    page('Kiosks', b, { back: true });
    $$('.card[data-id]').forEach(c => {
      const k = j.kiosks.find(x => x.id === c.dataset.id);
      const tg = $('.tg', c), dl = $('.dl', c), stb = $('.st', c);
      if (stb) stb.onclick = () => kioskSettingsForm(k);
      if (tg) tg.onclick = async () => { try { await api('saveKioskSettings', { id: k.id, active: !k.active, settings: {} }); renderKiosks(); } catch (e) { toast(e.message, true); } };
      if (dl) dl.onclick = () => confirmBox('Remove kiosk "' + k.name + '"?', 'That device will stop taking attendance. Faces stay saved.', 'Remove', async () => { await api('deleteKiosk', { id: k.id }); toast('Removed'); renderKiosks(); });
    });
  }

  function kioskSettingsForm(k) {
    const st = k.settings || {};
    const opt = (list, cur) => list.map(o => '<option value="' + o[0] + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + o[1] + '</option>').join('');
    modal('<div class="sht2"><b>Kiosk settings</b><button id="mx">' + ic('x', 20) + '</button></div>' +
      '<label class="f"><span>Device name</span><input type="text" id="kn" maxlength="60" value="' + esc(k.name) + '"></label>' +
      '<label class="f"><span>Attendance by</span><select id="ksm">' + opt([['inout', 'In & Out scans (business half-day rule applies)'], ['single', 'Single scan = Present']], st.scanMode || 'inout') + '</select></label>' +
      '<small class="muted" id="ksmh"></small>' +
      '<label class="f" style="margin-top:10px"><span>Face Detection Check</span><select id="kst">' + opt([['strict', 'Strict – fewer wrong matches'], ['normal', 'Normal'], ['relaxed', 'Relaxed – easier in poor light']], st.strict || 'normal') + '</select></label>' +
      '<label class="f"><span>Accidental Attendance Check</span><select id="kgp">' + opt([['0', 'Off'], ['2', '2 minutes'], ['5', '5 minutes'], ['10', '10 minutes'], ['30', '30 minutes']], st.gapMin || '2') + '</select></label>' +
      '<label class="f"><span>Blink Check</span><select id="kbl">' + opt([['off', 'Off'], ['on', 'On – staff must blink']], st.blink || 'off') + '</select></label>' +
      '<small class="muted">"Attendance by" works from the next scan. The other settings reach the kiosk within 10 minutes, or at once when it is restarted.</small>' +
      '<div class="row2" style="margin-top:12px"><button class="btn ghost" id="kc">Cancel</button><button class="btn" id="ks">Save</button></div>');
    const hint = () => { $('#ksmh').textContent = $('#ksm').value === 'single' ? 'First scan of the day marks Present. A later scan only saves the Out time (no breaks, no early-out fine).' : 'First scan = In, last scan = Out. Present or Half Day as per the business Attendance rules.'; };
    $('#ksm').onchange = hint; hint();
    on('mx', closeModal); on('kc', closeModal);
    on('ks', async () => {
      try {
        await api('saveKioskSettings', { id: k.id, settings: { name: val('kn'), scanMode: $('#ksm').value, strict: $('#kst').value, gapMin: $('#kgp').value, blink: $('#kbl').value } });
        closeModal(); toast('Kiosk settings saved'); renderKiosks();
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= UI v2: icons & layout =================
  const IC = {
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    att: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    check: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    report: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    card: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    face: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
    firm: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    useradd: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    down: '<polyline points="6 9 12 15 18 9"/>', up: '<polyline points="18 15 12 9 6 15"/>',
    left: '<polyline points="15 18 9 12 15 6"/>', right: '<polyline points="9 18 15 12 9 6"/>',
    back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M11.4 11.6L21 2"/><path d="M16 7l3 3"/><path d="M19 4l2 2"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
    bank: '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>'
  };
  function ic(n, s) { return '<svg class="ic" viewBox="0 0 24 24"' + (s ? ' style="width:' + s + 'px;height:' + s + 'px"' : '') + '>' + (IC[n] || '') + '</svg>'; }
  function avatar(name, thumb, cls) { return '<div class="av ' + (cls || '') + '"' + (thumb ? ' style="background-image:url(' + thumb + ')"' : '') + '>' + (thumb ? '' : esc(initials(name))) + '</div>'; }
  function emptyState(t) { return '<div class="empty"><div class="ei">' + ic('inbox') + '</div>' + esc(t) + '</div>'; }
  function isStaffOnly() { return S.me.role === 'staff'; }
  function amt(x) { x = Number(x) || 0; return (x < 0 ? '(-) ₹' : '₹') + Math.abs(x).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function t12(hm) { if (!hm) return 'N/A'; const p = hm.split(':').map(Number); return ((p[0] % 12) || 12) + ':' + pad(p[1]) + ' ' + (p[0] < 12 ? 'am' : 'pm'); }

  function page(title, body, opts) {
    opts = opts || {};
    const firms = firmList();
    const sel = ''; // business is switched from the Home header (like PagarBook)
    app.innerHTML =
      '<div class="top' + (opts.center ? ' center' : '') + '">' + (opts.back ? '<button class="back" id="backBtn">' + ic('back') + '</button>' : '') + '<h1>' + esc(title) + (opts.sub ? '<small class="hsub">' + esc(opts.sub) + '</small>' : '') + '</h1>' + sel + (opts.right || '') + '</div>' +
      '<div class="wrap">' + body + '</div>' + (opts.noNav ? '' : nav());
    if ($('#backBtn')) $('#backBtn').onclick = () => depth() > 0 ? history.back() : go('#/home');
    if ($('#firmSel')) $('#firmSel').onchange = e => { S.firm = e.target.value; ls('sb_firm', S.firm); route(); };
  }

  function nav() {
    const h = location.hash || '#/home';
    const items = [['#/home', 'home', 'Home']];
    if (isStaffOnly()) { if (S.me.onPayroll) items.push(['#/my', 'att', 'Attendance']); }
    else if (curFirm() && hasPerm('att_view')) items.push(['#/attendance', 'att', 'Attendance']);
    else if (S.me.onPayroll) items.push(['#/my', 'att', 'Attendance']);
    if (isAdmin()) items.push(['#/locations', 'pin', 'Geo']);
    items.push(['#/account', 'gear', 'Settings']);
    return '<nav class="nav">' + items.map(i => '<a href="' + i[0] + '" class="' + (h.indexOf(i[0]) === 0 ? 'on' : '') + '">' + ic(i[1]) + i[2] + '</a>').join('') + '</nav>';
  }

  function ddMenu(anchor, items) {
    const old = $('.ddmenu'); if (old) old.remove();
    const r = anchor.getBoundingClientRect();
    const m = document.createElement('div'); m.className = 'ddmenu';
    m.innerHTML = items.map((it, i) => '<button data-i="' + i + '">' + esc(it[0]) + '</button>').join('');
    document.body.appendChild(m);
    m.style.top = Math.min(r.bottom + 6, window.innerHeight - m.offsetHeight - 10) + 'px';
    m.style.left = Math.max(10, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 10)) + 'px';
    const close = () => { m.remove(); document.removeEventListener('click', outside, true); };
    const outside = e => { if (!m.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('click', outside, true), 0);
    $$('button', m).forEach(b => b.onclick = () => { close(); items[Number(b.dataset.i)][1](); });
  }

  function firmPicker() {
    const firms = firmList();
    if (firms.length < 2) return;
    modal('<h3>Select business</h3><div class="gap"></div><div class="menu">' + firms.map(f => '<button data-f="' + esc(f.id) + '"><i>' + ic('firm') + '</i><span>' + esc(f.name) + '</span>' + (f.id === (curFirm() || {}).id ? '<b class="green">✓</b>' : '') + '</button>').join('') + '</div>');
    $$('#modalBody [data-f]').forEach(b => b.onclick = () => { S.firm = b.dataset.f; ls('sb_firm', S.firm); closeModal(); route(); });
  }

  // ================= HOME =================
  async function renderHome() {
    if (isStaffOnly()) return renderStaffHome();
    const f = curFirm();
    const admin = !isStaffOnly();
    let body = '';
    if (S.me.selfie) body += '<div id="pushBox"></div><div id="todayBox"><div class="card muted center">Loading today…</div></div>';
    if (!firmList().length && S.me.role === 'mainadmin') body += '<div class="info">Start by creating your first business under Settings → Firms.</div>';
    if (admin && f && hasPerm('att_view')) body += '<div class="banner" id="bnr"><div class="bt"><span>Today · ' + niceDate(todayStr()) + '</span><span>' + ic('right', 18) + '</span></div><div class="bn"><div><small>Present</small><b id="bP">–</b></div><div><small>Absent</small><b id="bA">–</b></div><div><small>Not marked</small><b id="bN">–</b></div></div></div>';
    const tiles = [];
    const approver = f && (hasPerm('punch_approve') || hasPerm('fine_approve') || hasPerm('att_mark'));
    if (admin) {
      if (f && (hasPerm('staff_view') || hasPerm('pay_view'))) tiles.push(['#/staff', 'users', 'Staff List']);
      if (f && hasPerm('att_view')) tiles.push(['#/attendance', 'att', 'Attendance']);
      if (isAdmin()) tiles.push(['#/locations', 'pin', 'Geo']);
      if (approver) tiles.push(['#/approvals', 'check', 'My Approvals']);
      if (f && (hasPerm('att_view') || hasPerm('pay_view'))) tiles.push(['#/reports', 'report', 'Reports']);
      if (f && hasPerm('pay_view')) tiles.push(['#/paylog', 'book', 'Payment Log']);
      if (hasPerm('kiosk')) tiles.push(['#/kiosks', 'face', 'Face Kiosk']);
      if (S.me.role === 'mainadmin') tiles.push(['#/firms', 'firm', 'Firms']);
      if (isAdmin()) tiles.push(['#/team', 'shield', 'Managers & Admins']);
    }
    if (S.me.onPayroll) tiles.push(['#/my', 'cal', 'My Attendance']);
    if (S.me.salaryView) tiles.push(['#/staff/' + S.me.id, 'wallet', 'My Salary']);
    if (!admin) tiles.push(['#/account', 'gear', 'Settings']);
    body += '<div class="tiles">' + tiles.map(t => '<button class="tile" data-h="' + t[0] + '"><span class="i">' + ic(t[1], 26) + '</span><span>' + t[2] + '</span>' + (t[0] === '#/approvals' ? '<em class="cnt hidden" id="apCnt"></em>' : '') + '</button>').join('') + '</div>';
    if (admin && f) {
      const qa = [];
      if (hasPerm('staff_add') || isAdmin()) qa.push(['addstaff', 'useradd', 'Add Staff']);
      if (hasPerm('pay_add')) qa.push(['#/bulkpay', 'send', 'Bulk Payment']);
      if (isAdmin() && hasPerm('pay_view')) qa.push(['#/salary', 'lock', 'Month Lock']);
      if (isAdmin()) qa.push(['#/opening', 'layers', 'Opening Balance']);
      if (qa.length) body += '<div class="qa-title">Quick Actions</div><div class="qa">' + qa.map(q => '<button data-q="' + q[0] + '"><i>' + ic(q[1]) + '</i>' + q[2] + '</button>').join('') + '</div>';
    }
    body += '<div class="credit">Developed by : Nikhil</div>';
    if (S.me.selfie) body += '<div style="height:70px"></div><div class="punchbar" id="punchBar"></div>';
    app.innerHTML = '<div class="home-head"><div class="bld">' + ic('firm') + '</div><div class="ttl" id="fp"><b>' + esc(f ? f.name : (S.me.firmName || 'StaffBook')) + (firmList().length > 1 ? ' ' + ic('down', 18) : '') + '</b><small>Hello, ' + esc(S.me.name) + '</small></div><button class="me" id="meB">' + esc(initials(S.me.name)) + '</button></div>' +
      '<div class="wrap">' + body + '</div>' + nav();
    on('fp', firmPicker);
    on('meB', () => go('#/account'));
    on('bnr', () => go('#/attendance'));
    $$('.tile[data-h]').forEach(b => b.onclick = () => go(b.dataset.h));
    $$('.qa [data-q]').forEach(b => b.onclick = () => b.dataset.q === 'addstaff' ? go('#/user/new/staff') : go(b.dataset.q));
    if (approver) api('listApprovals', { firmId: f.id }, true).then(j => { const c = $('#apCnt'); if (c && j.count) { c.textContent = j.count; c.classList.remove('hidden'); } }).catch(() => { });
    if (f && hasPerm('staff_view')) setTimeout(() => api('staffList', { firmId: f.id }, true).catch(() => { }), 1500); // warm up the Staff screen
    if (admin && f && hasPerm('att_view')) api('getAttendance', { firmId: f.id, date: todayStr() }, true).then(j => {
      const c = { P: 0, AB: 0, N: 0 };
      j.list.forEach(s => { if (s.status === 'P' || (!s.status && s.punchIn)) c.P++; else if (s.status === 'AB') c.AB++; else if (!s.status && !s.weekOffDay) c.N++; });
      if ($('#bP')) { $('#bP').textContent = c.P; $('#bA').textContent = c.AB; $('#bN').textContent = c.N; }
    }).catch(() => { });
    if (S.me.selfie) { loadToday(); pushCard(); }
  }

  // ================= STAFF LIST =================
  async function renderStaffList() {
    const f = curFirm();
    if (!f) return go('#/home');
    const j = await api('staffList', { firmId: f.id });
    S.staffCache = j.list;
    const groups = { monthly: 'Monthly', daily: 'Daily', hourly: 'Hourly' };
    let b = '';
    if (j.showPay) b += '<div class="pend"><div class="pt"><div><small>Total Pending</small><b>' + amt(j.total) + '</b></div><button id="rep">Report ' + ic('down', 16) + '</button></div>' +
      '<div class="pb"><button id="plog">Payment Log</button><button id="bulk">Bulk Payment</button></div></div>';
    if (j.canAdd) b += '<button class="btn big" id="addS">' + ic('useradd') + ' Add Staff</button><button class="btn ghost" id="impS" style="margin-top:8px">' + ic('download') + ' Import staff from Excel</button><div class="gap"></div>';
    b += '<div class="sbox"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="q" placeholder="Search Staff"><button class="fb" id="flt">' + ic('filter', 18) + '</button></div>';
    Object.keys(groups).forEach(g => {
      const L = j.list.filter(s => (s.payType || 'monthly') === g);
      if (!L.length) return;
      b += '<div class="grp">' + groups[g] + ' (' + L.length + ')</div>' + L.map(s => '<div class="li" data-id="' + esc(s.id) + '" data-n="' + esc((s.name + ' ' + s.mobile).toLowerCase()) + '" data-t="' + esc(s.today) + '">' + avatar(s.name, s.thumb) +
        '<div class="t"><b>' + esc(s.name) + (s.active ? '' : ' <span class="badge off">Inactive</span>') + (s.mobile ? '' : ' <span class="badge off" title="No mobile – attendance by manager or kiosk">📵</span>') + '</b><small>' + esc(s.today) + '</small></div>' +
        (j.showPay ? '<div class="amt"><span class="' + (s.balance >= 0 ? 'red' : 'green') + '">' + amt(s.balance) + '</span><small>' + (s.balance >= 0 ? 'Pending' : 'Advance') + '</small></div>' : '') + '</div>').join('');
    });
    if (!j.list.length) b += emptyState('No staff added yet');
    page(f.name, b, { back: true, firmSel: true });
    const filt = { q: '', t: '' };
    const apply = () => $$('.li').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(filt.q) < 0 || (filt.t && c.dataset.t !== filt.t)));
    $('#q').oninput = e => { filt.q = e.target.value.toLowerCase(); apply(); };
    on('flt', () => ddMenu($('#flt'), [['All staff', () => { filt.t = ''; apply(); }], ['Present', () => { filt.t = 'Present'; apply(); }], ['Not Marked', () => { filt.t = 'Not Marked'; apply(); }], ['Absent', () => { filt.t = 'Absent'; apply(); }], ['Half Day', () => { filt.t = 'Half Day'; apply(); }], ['Weekly Off', () => { filt.t = 'Weekly Off'; apply(); }]]));
    $$('.li').forEach(li => li.onclick = () => go('#/staff/' + li.dataset.id));
    on('addS', () => go('#/user/new/staff')); on('impS', () => go('#/import'));
    on('plog', () => go('#/paylog'));
    on('bulk', () => go('#/bulkpay'));
    on('rep', () => go('#/reports'));
  }

  // ================= STAFF PROFILE + SALARY OVERVIEW =================
  async function renderProfile(userId) {
    const own = userId === S.me.id;
    let j = null;
    const canPay = own ? S.me.salaryView : hasPerm('pay_view');
    if (canPay) { j = await api('salaryOverview', { userId: userId }); S.payCache = j; }
    let u = j ? j.user : null;
    if (!u) { const g = await api('getUser', { id: userId }); u = { id: userId, name: g.user.name, mobile: g.user.mobile, payType: g.user.payType, salary: g.user.salary }; }
    const tiles = [['att', 'att', 'Attendance'], ['loans', 'bank', 'Loans'], ['slips', 'report', 'Salary Slips'], ['adv', 'wallet', 'Advances']].filter(t => t[0] === 'att' || canPay);
    if (!own && canPay) tiles.push(['hist', 'clock', 'Salary History']);
    if (!own && isAdmin()) tiles.push(['kyc', 'shield', 'KYC Docs']);
    const staffView = own && isStaffOnly();
    let b = staffView ? '' : '<div class="prof">' + avatar(u.name, u.thumb) + '<div><b style="font-size:17px">' + esc(u.name) + '</b><div class="muted">' + esc(u.mobile || 'No mobile') + ' · ' + esc(u.payType || '') + ' ₹' + Number(u.salary || 0).toLocaleString('en-IN') + '</div></div></div>';
    if (!staffView) b += '<div class="ptiles">' + tiles.map(t => '<button data-t="' + t[0] + '"><i>' + ic(t[1]) + '</i>' + t[2] + '</button>').join('') + '</div>';
    if (j) {
      b += '<div class="sohead"><b>Salary Overview</b>' + (j.canAdd ? '<button id="actB">··· Actions</button>' : '') + '</div>';
      const fys = {};
      j.months.forEach(m => { const p = m.month.split('-').map(Number); const fy = p[1] >= 4 ? p[0] : p[0] - 1; (fys[fy] = fys[fy] || []).push(m); });
      const keys = Object.keys(fys).map(Number).sort();
      if (!S.payFy || !fys[S.payFy] || S.payFyUser !== userId) { S.payFy = keys[keys.length - 1]; S.payFyUser = userId; }
      if (keys.length) b += '<div class="fysel"><button id="fyP"' + (S.payFy <= keys[0] ? ' disabled' : '') + '>' + ic('left') + '</button><span>FY ' + S.payFy + '-' + String(S.payFy + 1).slice(2) + '</span><button id="fyN"' + (S.payFy >= keys[keys.length - 1] ? ' disabled' : '') + '>' + ic('right') + '</button></div>';
      const all = j.months.slice().reverse(); // oldest → newest, for previous-month labels
      b += (fys[S.payFy] || []).map((m, i) => monthAcc(m, j, all, i === 0, own)).join('') || emptyState('No salary yet');
    }
    page(staffView ? 'Salary Overview' : u.name, b, { back: true, center: true, right: (!own && (isAdmin() || hasPerm('staff_edit'))) ? '<button class="tl" id="edB">Edit</button>' : '' });
    on('edB', () => go('#/user/' + userId));
    $$('.ptiles button').forEach(x => x.onclick = () => {
      const t = x.dataset.t;
      if (t === 'att') go(own ? '#/my' : '#/satt/' + userId);
      if (t === 'loans') go('#/loans/' + userId);
      if (t === 'slips') go('#/slips/' + userId);
      if (t === 'adv') go('#/adv/' + userId);
      if (t === 'hist') go('#/salhist/' + userId);
      if (t === 'kyc') go('#/kyc/' + userId);
    });
    if (!j) return;
    S._payReload = () => renderProfile(userId).catch(e => toast(e.message, true));
    on('fyP', () => { S.payFy--; renderProfile(userId); });
    on('fyN', () => { S.payFy++; renderProfile(userId); });
    on('actB', () => ddMenu($('#actB'), [['Add Payment', () => entryForm(j, 'payment')], ['Give Advance', () => entryForm(j, 'advance')], ['Recover Advance', () => entryForm(j, 'adv_rec')],
      ['Add Bonus / Addition', () => entryForm(j, 'bonus')], ['Add Deduction', () => entryForm(j, 'deduction')], ['Give Loan', () => loanForm(j)]]));
    $$('.macc .mh').forEach(h => h.onclick = () => h.parentNode.classList.toggle('open'));
    $$('.lrow .lh').forEach(h => h.onclick = () => h.parentNode.classList.toggle('open'));
    $$('[data-vd]').forEach(a => a.onclick = () => go('#/mdet/' + userId + '/' + a.dataset.vd));
    $$('[data-es]').forEach(a => a.onclick = () => monthSalForm(userId, j.months.find(x => x.month === a.dataset.es), j));
    $$('[data-pay]').forEach(a => a.onclick = e => { e.stopPropagation(); S.mdTab = 'Payments'; go('#/mdet/' + userId + '/' + a.dataset.pay); });
  }

  function monthAcc(m, j, all, open, own) {
    const p = m.month.split('-').map(Number);
    const dim = new Date(p[0], p[1], 0).getDate();
    const cur = m.month === j.today.slice(0, 7);
    const lastDay = cur ? Number(j.today.slice(8)) : dim;
    const mon = MN[p[1] - 1];
    const prevM = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1);
    const earnRows = [['Basic (' + m.payable + ' payable days)', m.earned]]; if (m.bonus) earnRows.push(['Bonus / additions', m.bonus]);
    const dedRows = []; if (m.fines) dedRows.push(['Fines', m.fines]); if (m.advRec) dedRows.push(['Advance recovery', m.advRec]); if (m.emi) dedRows.push(['Loan EMI', m.emi]); if (m.otherDed) dedRows.push(['Other deductions', m.otherDed]);
    const row = (label, v, det, pay) => '<div class="lrow"' + (pay ? ' data-pay="' + m.month + '"' : '') + '><div class="lh"><span>' + esc(label) + '</span><span>' + amt(v) + (det ? ic('down') : pay ? ic('right') : '') + '</span></div>' + (det ? '<div class="ld">' + det.map(d => '<div><span>' + esc(d[0]) + '</span><span>' + amt(d[1]) + '</span></div>').join('') + '</div>' : '') + '</div>';
    return '<div class="macc' + (open ? ' open' : '') + '"><div class="mh"><b>' + monName(m.month) + (m.locked ? ' 🔒' : '') + '</b><span>' + (open ? '' : amt(m.closing)) + ic(open ? 'up' : 'down', 18) + '</span></div><div class="mb">' +
      '<div class="kv4"><div><small>Due Amount</small><b>' + amt(m.closing) + '</b></div><div><small>Date</small><b>01 ' + mon + "' " + String(p[0]).slice(2) + ' - ' + pad(lastDay) + ' ' + mon + "' " + String(p[0]).slice(2) + '</b></div>' +
      '<div><small>Payable Days</small><b>' + m.payable + '</b></div><div><a data-vd="' + m.month + '">View Details</a></div></div>' +
      (j.canAdd && !m.locked ? '<a class="link" data-es="' + m.month + '" style="font-size:13px;padding:2px 0">Edit Salary</a>' : '') +
      (m.monthOnly ? ' <span class="badge xtra" style="font-size:11px">Salary changed for this month: ' + rs(m.salary) + '</span>' : '') +
      row('Earnings', r2(m.earned + m.bonus), earnRows) + row('Deductions', m.deductions, dedRows.length ? dedRows : null) +
      row(own ? 'Net Receivable Amount' : 'Net Payable Amount', m.net) + row('Payments', m.payments, null, m.payments > 0) + row(monName(prevM) + ' Closing Balance', m.opening) +
      '</div></div>';
  }
  function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }

  // "Edit Salary" under a month: changes the salary for THAT month only
  function monthSalForm(userId, m, j) {
    if (!m) return;
    const lbl = { monthly: 'Monthly salary', daily: 'Daily wage', hourly: 'Hourly rate' }[m.payType] || 'Salary';
    modal('<h3>Edit salary – ' + monName(m.month, true) + '</h3>' +
      '<div class="muted" style="margin:4px 0 12px">' + esc(lbl) + ' for this month: <b>' + rs(m.salary) + '</b>' + (m.monthOnly ? ' (already changed for this month)' : '') + '</div>' +
      '<label class="f"><span>New ' + esc(lbl.toLowerCase()) + ' for ' + monName(m.month) + ' (₹)</span><input type="number" id="msv" min="0" step="any" inputmode="decimal" value="' + esc(m.salary) + '"></label>' +
      '<label class="f"><span>Reason (optional)</span><input type="text" id="msn" maxlength="200" placeholder="e.g. Extra work this month"></label>' +
      '<div class="info" style="font-size:13px">Only ' + monName(m.month, true) + ' changes. Earlier and later months stay the same. To change the salary from a month onwards, use <b>Edit</b> on the staff profile.</div>' +
      '<button class="btn" id="mss">Save</button>' + (m.monthOnly ? '<div class="gap"></div><button class="btn ghost" id="msr">Back to normal salary for this month</button>' : '') +
      '<div class="gap"></div><button class="btn ghost" id="msc">Cancel</button>');
    on('msc', closeModal);
    const done = () => { closeModal(); toast('Salary updated for ' + monName(m.month)); renderProfile(userId); };
    on('mss', async () => { try { await api('setMonthSalary', { userId: userId, month: m.month, salary: val('msv'), note: val('msn') }); done(); } catch (e) { toast(e.message, true); } });
    on('msr', async () => { try { await api('setMonthSalary', { userId: userId, month: m.month, clear: true }); done(); } catch (e) { toast(e.message, true); } });
  }

  function findMonth(userId, month) {
    const j = S.payCache;
    if (!j || j.user.id !== userId) return null;
    return j.months.find(m => m.month === month);
  }

  async function renderMonthDetail(userId, month) {
    if (!findMonth(userId, month)) { S.payCache = await api('salaryOverview', { userId: userId }); }
    const j = S.payCache, m = findMonth(userId, month);
    if (!m) return go('#/staff/' + userId);
    if (!S.mdTab) S.mdTab = 'Earnings';
    const p = month.split('-').map(Number);
    const fmtD = d => { const q = d.split('-').map(Number); return q[2] + ' ' + MN[q[1] - 1] + ', ' + q[0]; };
    let items = [];
    if (S.mdTab === 'Earnings') {
      items.push({ date: month + '-' + pad(new Date(p[0], p[1], 0).getDate()), type: 'Salary (' + m.payable + ' payable days)', amount: m.earned, note: m.basis });
      (m.entries || []).filter(e => e.type === 'bonus' || (e.type === 'opening')).forEach(e => items.push({ date: e.date, type: e.label, amount: e.amount, note: e.note, by: e.by, id: e.id }));
    } else if (S.mdTab === 'Deductions') {
      (m.fineList || []).forEach(x => items.push({ date: x.date, type: x.label, amount: x.amount, by: x.by }));
      (m.entries || []).filter(e => ['deduction', 'adv_rec', 'loan_emi'].indexOf(e.type) >= 0).forEach(e => items.push({ date: e.date, type: e.label, amount: e.amount, note: e.note, by: e.by, id: e.id }));
      (m.emis || []).filter(e => !e.changed && !(m.entries || []).some(x => x.type === 'loan_emi' && x.loanId === e.loanId)).forEach(e => items.push({ date: month + '-01', type: 'Loan EMI (auto)', amount: e.amount }));
      if (!m.earned && !items.length) items = [];
    } else {
      (m.entries || []).filter(e => e.type === 'payment' || e.type === 'advance').forEach(e => items.push({ date: e.date, type: e.type === 'payment' ? 'Payment' : 'Advance', amount: e.amount, note: e.note, by: e.by, id: e.id,
        det: [['Entry Date', fmtD(e.date)], ['Created By', e.by || '-'], ['Last Updated At', e.at ? fmtD(e.at.slice(0, 10)) : '-'], ['Payment Mode', (e.mode || '-').toUpperCase()], ['Payment Category', e.type === 'payment' ? 'Salary Payment' : 'Advance'], ['Description', e.note || '-']] }));
    }
    items.sort((x, y) => x.date < y.date ? -1 : 1);
    let b = '<div class="tabs">' + ['Earnings', 'Deductions', 'Payments'].map(t => '<button data-t="' + t + '" class="' + (t === S.mdTab ? 'on' : '') + '">' + t + '</button>').join('') + '</div>';
    b += items.length ? items.map(x => '<div class="rec"><div class="rt"><span>Date Created: <b>' + fmtD(x.date) + '</b></span>' + (x.det || x.note || x.by ? ic('down', 18) : '') + '</div>' +
      '<div class="kv4"><div><small>Action Type</small><b>' + esc(x.type) + '</b></div><div><small>Amount</small><b>' + amt(x.amount) + '</b></div></div>' +
      (x.det ? '<div class="kv4 hidden xd" style="border-top:1px solid var(--line);padding-top:10px">' + x.det.map(d => '<div><small>' + esc(d[0]) + '</small><b>' + esc(d[1]) + '</b></div>').join('') + '</div>' :
        (x.note || x.by) ? '<div class="muted hidden xd" style="margin-top:8px">' + esc(x.note || '') + (x.by ? (x.note ? ' · ' : '') + 'by ' + esc(x.by) : '') + '</div>' : '') +
      (x.id && j.canAdd && !m.locked ? '<button class="link dl" data-e="' + esc(x.id) + '" style="color:var(--ab);font-size:13px;padding:6px 0 0">Delete</button>' : '') + '</div>').join('')
      : emptyState('No ' + S.mdTab.replace(/s$/, '') + ' Records');
    page(monName(month), b, { back: true, center: true, right: j.canAdd && !m.locked ? '<button class="ib" id="mm">' + ic('more') + '</button>' : '' });
    $$('.tabs button').forEach(t => t.onclick = () => { S.mdTab = t.dataset.t; renderMonthDetail(userId, month); });
    $$('.rec .rt').forEach(r => r.onclick = () => { const d = $('.xd', r.parentNode); if (d) d.classList.toggle('hidden'); });
    S._payReload = async () => { S.payCache = await api('salaryOverview', { userId: userId }); renderMonthDetail(userId, month); };
    $$('.dl').forEach(x => x.onclick = () => confirmBox('Delete this entry?', '', 'Delete', async () => { await api('deleteEntry', { id: x.dataset.e }); toast('Deleted'); S._payReload(); }));
    on('mm', () => ddMenu($('#mm'), [['Add Payment', () => entryForm(j, 'payment')], ['Add Bonus / Addition', () => entryForm(j, 'bonus')], ['Add Deduction', () => entryForm(j, 'deduction')], ['Recover Advance', () => entryForm(j, 'adv_rec')]]));
  }

  async function renderLoans(userId) {
    const j = await api('salaryOverview', { userId: userId }); S.payCache = j;
    S._payReload = () => renderLoans(userId).catch(e => toast(e.message, true));
    let b = '<div class="pend"><div class="pt"><div><small>Loan outstanding</small><b>' + amt(j.loanOut) + '</b></div>' + (j.canAdd ? '<button id="nl">+ Give Loan</button>' : '') + '</div></div>';
    b += j.loans.length ? j.loans.map(l => '<div class="rec"><div class="rt"><span>Given: <b>' + esc(l.date) + '</b></span><span>' + (l.outstanding > 0 ? '<span class="badge manager">Running</span>' : '<span class="badge admin">Closed</span>') + '</span></div>' +
      '<div class="kv4"><div><small>Loan amount</small><b>' + amt(l.amount) + '</b></div><div><small>Monthly EMI</small><b>' + amt(l.emi) + '</b></div><div><small>EMI from</small><b>' + monName(l.startMonth) + '</b></div><div><small>Outstanding</small><b class="red">' + amt(l.outstanding) + '</b></div></div>' +
      (l.note ? '<div class="muted" style="margin-top:6px">' + esc(l.note) + '</div>' : '') +
      (j.canAdd ? '<div class="row2" style="margin-top:8px"><button class="link emiC" data-l="' + esc(l.id) + '">Change a month\'s EMI</button><button class="link delL" data-l="' + esc(l.id) + '" style="color:var(--ab)">Delete loan</button></div>' : '') + '</div>').join('')
      : emptyState('No loans');
    page('Loans', b, { back: true, center: true });
    on('nl', () => loanForm(j));
    $$('.emiC').forEach(x => x.onclick = () => entryForm(j, 'loan_emi', x.dataset.l));
    $$('.delL').forEach(x => x.onclick = () => confirmBox('Delete this loan?', 'The loan and its EMI changes will be removed.', 'Delete', async () => { await api('deleteLoan', { id: x.dataset.l }); toast('Deleted'); S._payReload(); }));
  }

  async function renderAdvances(userId) {
    const j = await api('salaryOverview', { userId: userId }); S.payCache = j;
    S._payReload = () => renderAdvances(userId).catch(e => toast(e.message, true));
    const rows = [];
    j.months.forEach(m => (m.entries || []).forEach(e => { if (e.type === 'advance' || e.type === 'adv_rec') rows.push(Object.assign({ month: m.month, locked: m.locked }, e)); }));
    rows.sort((x, y) => x.date < y.date ? 1 : -1);
    let b = '<div class="pend"><div class="pt"><div><small>Advance outstanding</small><b>' + amt(j.advanceOut) + '</b></div></div>' +
      (j.canAdd ? '<div class="pb"><button id="ga">Give Advance</button><button id="ra">Recover Advance</button></div>' : '') + '</div>';
    b += rows.length ? rows.map(e => '<div class="rec"><div class="rt"><span>Date: <b>' + esc(e.date) + '</b></span><span>' + (e.type === 'adv_rec' ? 'Salary of ' + monName(e.month) : (e.mode || '').toUpperCase()) + '</span></div>' +
      '<div class="kv4"><div><small>Action Type</small><b>' + esc(e.label) + '</b></div><div><small>Amount</small><b class="' + (e.type === 'advance' ? 'red' : 'green') + '">' + amt(e.amount) + '</b></div></div>' + (e.note ? '<div class="muted" style="margin-top:6px">' + esc(e.note) + '</div>' : '') + '</div>').join('')
      : emptyState('No advances');
    page('Advances', b, { back: true, center: true });
    on('ga', () => entryForm(j, 'advance'));
    on('ra', () => entryForm(j, 'adv_rec'));
  }

  // Salary Slip – PagarBook style: Full Slip / Summary, year + month, Share / Download as PDF
  async function renderSlips(userId) {
    const ov = await api('salaryOverview', { userId: userId }); S.payCache = ov;
    const months = ov.months.map(m => m.month).sort();
    if (!months.length) return page('Salary Slip', emptyState('No salary slips yet'), { back: true, center: true });
    if (!S.slip || S.slip.userId !== userId || months.indexOf(S.slip.month) < 0) S.slip = { userId: userId, month: months[months.length - 1], kind: (S.slip && S.slip.kind) || 'summary' };
    const st = S.slip;
    const years = months.map(m => m.slice(0, 4)).filter((y, i, a) => a.indexOf(y) === i);
    const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const b = '<div class="slseg"><button data-k="full" class="' + (st.kind === 'full' ? 'on' : '') + '">Full Slip</button><button data-k="summary" class="' + (st.kind === 'summary' ? 'on' : '') + '">Summary</button></div>' +
      '<div class="slf"><small>Select year</small><button id="sy">' + st.month.slice(0, 4) + ic('down', 18) + '</button></div>' +
      '<div class="slf"><small>Select Month</small><button id="sm">' + MN[Number(st.month.slice(5)) - 1] + ic('down', 18) + '</button></div>' +
      '<div class="slprev" id="slPrev"><div class="center muted" style="padding:30px">Loading slip…</div></div><div style="height:90px"></div>' +
      '<div class="slbar"><button class="btn ghost" id="slSh">' + ic('share', 18) + ' Share</button><button class="btn" id="slDl">' + ic('download', 18) + ' Download</button></div>';
    page('Salary Slip', b, { back: true, center: true });
    $$('.slseg button').forEach(x => x.onclick = () => { st.kind = x.dataset.k; renderSlips(userId); });
    const pick = (title, opts, cur, fn) => {
      modal('<div class="sht2"><b>' + title + '</b><button id="mx">' + ic('x', 20) + '</button></div>' + opts.map(o => '<label class="slopt' + (o[2] ? ' dis' : '') + '"><span>' + o[1] + '</span><input type="radio" name="slo" value="' + o[0] + '"' + (o[0] === cur ? ' checked' : '') + (o[2] ? ' disabled' : '') + '></label>').join(''));
      on('mx', closeModal);
      $$('#modalBody input[name=slo]').forEach(x => x.onchange = () => { closeModal(); fn(x.value); });
    };
    on('sy', () => pick('Select Year', years.map(y => [y, y]), st.month.slice(0, 4), y => {
      const inY = months.filter(m => m.indexOf(y) === 0); st.month = inY.indexOf(y + st.month.slice(4)) >= 0 ? y + st.month.slice(4) : inY[inY.length - 1]; renderSlips(userId);
    }));
    on('sm', () => pick('Select Month', MN.map((n, i) => { const m = st.month.slice(0, 4) + '-' + ('0' + (i + 1)).slice(-2); return [m, n, months.indexOf(m) < 0]; }), st.month, m => { st.month = m; renderSlips(userId); }));
    const busy = (on2) => { ['slSh', 'slDl'].forEach(id => { const x = document.getElementById(id); if (x) x.disabled = on2; }); };
    const getPdf = async () => {
      busy(true);
      try {
        const r = await api('slipPdf', { userId: userId, month: st.month, kind: st.kind });
        const bin = atob(r.pdf), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new File([u8], r.fileName, { type: 'application/pdf' });
      } finally { busy(false); }
    };
    const download = f => { const url = URL.createObjectURL(f); const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); };
    on('slDl', async () => { try { download(await getPdf()); toast('Salary slip downloaded'); } catch (e) { toast(e.message, true); } });
    on('slSh', async () => {
      try {
        const f = await getPdf();
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
          try { await navigator.share({ files: [f], title: 'Salary Slip' }); } catch (e) { if (e.name !== 'AbortError') throw e; }
        } else { download(f); toast('Sharing is not supported here, so the slip was downloaded'); }
      } catch (e) { toast(e.message, true); }
    });
    // live preview of the slip
    const key = st.userId + st.month + st.kind;
    try {
      const h = await api('slipHtml', { userId: userId, month: st.month, kind: st.kind }, true);
      if (!S.slip || S.slip.userId + S.slip.month + S.slip.kind !== key) return;
      const box = $('#slPrev'); if (!box) return;
      box.innerHTML = '<iframe id="slFr" title="Salary slip preview"></iframe>';
      const fr = $('#slFr');
      // show it like a printed page: lay out at A4 width, then shrink to fit the phone
      fr.onload = () => { try { const W = 720, sc = box.clientWidth / W, hh = fr.contentDocument.documentElement.scrollHeight + 10; fr.style.width = W + 'px'; fr.style.height = hh + 'px'; fr.style.transform = 'scale(' + sc + ')'; box.style.height = Math.ceil(hh * sc) + 'px'; } catch (_) { } };
      fr.srcdoc = h.html.replace('</style>', '.pg{page-break-before:always;border-top:2px dashed #ccc;margin-top:20px;padding-top:14px}body{padding:12px}</style>');
    } catch (e) { const box = $('#slPrev'); if (box) box.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
  }


  async function renderStaffAtt(userId) {
    const now = todayStr().slice(0, 7);
    if (!S.saMonth || S.saUser !== userId) { S.saMonth = now; S.saUser = userId; }
    const j = await api('myMonth', { userId: userId, month: S.saMonth });
    const g = await api('getUser', { id: userId }, true).catch(() => null);
    const nm = g ? g.user.name : 'Attendance';
    const cnt = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0 };
    j.days.forEach(d => { if (cnt[d.status] !== undefined) cnt[d.status]++; });
    const p = S.saMonth.split('-').map(Number);
    const prevM = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1);
    const nextM = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1);
    let b = '<div class="datecard"><button id="pm">' + ic('left') + '</button><label>' + ic('cal', 18) + monName(S.saMonth, true) + '</label><button id="nmB"' + (S.saMonth >= now ? ' disabled' : '') + '>' + ic('right') + '</button></div>' +
      '<div class="summary">' + [['Present', cnt.P, 'P'], ['Absent', cnt.AB, 'AB'], ['Half Day', cnt.HD, ''], ['Weekly Off', cnt.WO, ''], ['Leave', cnt.PL, ''], ['Fine', amt(j.fineTotal), '']].map(x => '<div><small>' + x[0] + '</small><b class="' + x[2] + '">' + x[1] + '</b></div>').join('') + '</div>';
    b += '<div class="card" style="padding:4px 14px">' + (j.days.length ? j.days.map(d => {
      const q = d.date.split('-').map(Number); const dt = new Date(q[0], q[1] - 1, q[2]);
      return '<div class="dayrow" data-d="' + d.date + '"><div><b>' + q[2] + ' ' + MN[q[1] - 1] + '</b><small>' + DAYS[dt.getDay()] + '</small></div><div class="r"><span class="tag ' + d.status + '">' + (ST[d.status] || (d.weekOffDay ? 'Weekly Off' : 'Not marked')) + '</span><small>' + (d.punchIn ? t12(d.punchIn) + ' – ' + t12(d.punchOut) : '') + '</small></div><span class="chev">›</span></div>';
    }).join('') : '<div class="muted center" style="padding:14px">No days</div>') + '</div>';
    page(nm, b, { back: true, center: true });
    on('pm', () => { S.saMonth = prevM; renderStaffAtt(userId); });
    on('nmB', () => { if (nextM <= now) { S.saMonth = nextM; renderStaffAtt(userId); } });
    $$('.dayrow').forEach(r => r.onclick = () => attSheet(userId, r.dataset.d, g ? g.user.firmId : '', () => renderStaffAtt(userId)));
  }

  // ================= ATTENDANCE (board) =================
  async function renderAttendance() {
    const f = curFirm();
    if (!f) return go('#/home');
    const today = todayStr();
    if (!S.attDate || S.attDate > today) S.attDate = today;
    const j = await api('getAttendance', { firmId: f.id, date: S.attDate });
    S.attData = j;
    const list = j.list;
    const c = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0, N: 0 };
    list.forEach(s => { const st = s.status || (s.punchIn ? 'P' : ''); if (c[st] !== undefined) c[st]++; else if (!s.weekOffDay) c.N++; else c.WO++; });
    const sm = j.summary || {};
    const pend = sm.pending || 0;
    let b = '<div class="datecard"><button id="prev">' + ic('left') + '</button><label>' + ic('cal', 18) + niceDate(S.attDate) + '<input type="date" id="dt" max="' + j.today + '" value="' + S.attDate + '"></label><button id="next"' + (S.attDate >= j.today ? ' disabled' : '') + '>' + ic('right') + '</button></div>' +
      '<div class="sumhead"><span>Summary</span><button id="mi">More Info ' + ic('info', 16) + '</button></div>' +
      '<div class="summary">' +
      [['Present', c.P, 'P'], ['Absent', c.AB, 'AB'], ['Half Day', c.HD, ''], ['Leave', c.PL, ''], ['Fine', hrs(sm.fineMin || 0), ''], ['Weekly Off', c.WO, ''],
        ['Punch In', (sm.punchIn || 0) + (pend ? ' (+' + pend + ')' : ''), ''], ['Punch Out', sm.punchOut || 0, ''], ['Not Marked', c.N, '']].map(x => '<div><small>' + x[0] + '</small><b class="' + x[2] + '">' + x[1] + '</b></div>').join('') + '</div>';
    if (pend) b += '<div class="alertrow" id="rv">' + ic('alert', 18) + '<span>' + pend + ' Approval Pending' + (S.attDate === j.today ? ' for Today' : '') + '</span><em>Review</em></div>';
    if (j.hol) b += holBanner(j.hol);
    b += '<div class="sbox"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="q" placeholder="Search staff"></div>';
    const groups = { monthly: 'Monthly', daily: 'Daily', hourly: 'Hourly' };
    const byType = {}; list.forEach(s => { const t = (S.staffType && S.staffType[s.id]) || 'monthly'; (byType[t] = byType[t] || []).push(s); });
    if (!S.staffType) byType.monthly = list;
    Object.keys(groups).forEach(g => { if (byType[g] && byType[g].length) b += '<div class="grp">' + groups[g] + ' (' + byType[g].length + ')</div>' + byType[g].map(s => staffCard(s, j.canMark)).join(''); });
    if (!list.length) b += emptyState('No staff in this business yet');
    page('Attendance', b, { firmSel: true, right: '<div class="icons"><button class="ib" id="dlR" title="Download">' + ic('dl') + '</button>' + (S.me.role === 'mainadmin' ? '<button class="ib" id="stR" title="Settings">' + ic('gear') + '</button>' : '') + '</div>' });
    on('prev', () => { S.attDate = addDays(S.attDate, -1); renderAttendance().catch(e => toast(e.message, true)); });
    on('next', () => { S.attDate = addDays(S.attDate, 1); renderAttendance().catch(e => toast(e.message, true)); });
    $('#dt').onchange = e => { if (e.target.value) { S.attDate = e.target.value > j.today ? j.today : e.target.value; renderAttendance().catch(er => toast(er.message, true)); } };
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.staff').forEach(x => x.classList.toggle('hidden', x.dataset.n.indexOf(q) < 0)); };
    on('rv', () => go('#/approvals'));
    on('dlR', () => go('#/reports'));
    on('stR', () => go('#/settings'));
    on('mi', () => modal('<h3>Summary</h3><div class="gap"></div><div class="muted" style="font-size:14px;line-height:1.6">' +
      '<b>Present / Half Day / Absent / Leave / Weekly Off</b> – today\'s marks (a punched-in person counts as Present until the day closes).<br><b>Fine</b> – total late, early-out and excess-break time not pardoned.<br><b>Punch In / Out</b> – staff who punched; (+N) = punches waiting for approval.<br><b>Not Marked</b> – no punch and no mark yet. At the nightly close they become Absent.</div><div class="gap"></div><button class="btn" id="cm">OK</button>') || on('cm', closeModal));
    bindAttCards(list, j, f);
    if (!S.staffType) api('staffList', { firmId: f.id }, true).then(x => { S.staffType = {}; x.list.forEach(s => S.staffType[s.id] = s.payType || 'monthly'); if (Object.values(S.staffType).some(t => t !== 'monthly') && location.hash.indexOf('#/attendance') === 0) renderAttendance(); }).catch(() => { });
  }

  function staffCard(s, canMark) {
    const fl = s.flags || [];
    let right;
    if (s.workedMin !== '' && s.workedMin !== undefined && s.punchOut) right = Math.floor(s.workedMin / 60) + ':' + pad(s.workedMin % 60) + ' Hrs';
    else right = s.status ? ST2[s.status] : (s.punchIn ? 'Present' : (s.weekOffDay ? 'Weekly Off' : ''));
    const btns = canMark ? '<div class="st">' + ['P', 'HD', 'AB'].map(k => '<button data-s="' + k + '" class="' + k + (s.status === k ? ' on' : '') + '">' + k + '</button>').join('') + '<button class="more" data-more="1">' + ic('down', 18) + '</button></div>' +
      '<div class="st2 hidden">' + [['PL', 'Leave'], ['WO', 'Weekly Off'], ['', 'Clear']].map(k => '<button data-s="' + k[0] + '" class="' + (k[0] && s.status === k[0] ? 'on' : '') + '">' + k[1] + '</button>').join('') + '</div>' : '';
    const shiftLine = (s.punchIn || s.shift) ? (s.shift ? 'Shift ' + s.shift.replace(' – ', '-') : 'Common Shift') + ' | ' + t12(s.punchIn) + (s.punchIn ? (s.punchOut ? ' to ' + t12(s.punchOut) : ' - N/A') : '') : '';
    const badges = (s.extra ? '<span class="badge xtra">' + esc(s.extra) + ' · extra pay</span> ' : '') + (fl.indexOf('pending') >= 0 ? '<span class="badge manager">Approval pending</span> ' : '') + (fl.indexOf('missed_out') >= 0 ? '<span class="badge off">No punch-out</span> ' : '') + (s.selfie && !s.pushOn ? '<span class="badge">🔕 Reminders off</span>' : '') + (s.note ? ' <span class="badge">📝 ' + esc(s.note) + '</span>' : '');
    return '<div class="staff" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '"><div class="h"><b>' + esc(s.name) + '</b><span class="rs">' + esc(right) + '</span></div>' + btns +
      (shiftLine ? '<div class="meta">' + esc(shiftLine) + '</div>' : '') + (badges ? '<div style="margin-top:6px">' + badges + '</div>' : '') + '</div>';
  }
  const ST2 = { P: 'Present', HD: 'Half Day', AB: 'Absent', PL: 'Leave', WO: 'Weekly Off', HU: 'Holiday (unpaid)' };

  function bindAttCards(list, j, f) {
    $$('.staff').forEach(card => {
      if (card._b) return; card._b = true;
      const s = list.find(x => x.id === card.dataset.id);
      $('.h', card).onclick = () => attSheet(s.id, S.attDate, f.id, () => renderAttendance().catch(e => toast(e.message, true)));
      const more = $('[data-more]', card); if (more) more.onclick = () => $('.st2', card).classList.toggle('hidden');
      $$('[data-s]', card).forEach(b => b.onclick = async () => {
        const want = b.dataset.s;
        const next = (want && s.status === want) ? '' : want;
        try {
          const r = await api('markAttendance', { firmId: f.id, date: S.attDate, userId: s.id, status: next }, true);
          s.status = r.record.status; s.updatedBy = r.record.updatedBy;
          card.outerHTML = staffCard(s, j.canMark);
          bindAttCards(list, j, f);
        } catch (e) { toast(e.message, true); }
      });
    });
  }

  // Bottom sheet for one staff/day (log with face photos, Add Note, Fine, Leave)
  async function attSheet(userId, date, firmId, after) {
    let d;
    try { d = await api('getDay', { userId: userId, date: date }); } catch (e) { return toast(e.message, true); }
    const q = date.split('-').map(Number); const dt = new Date(q[0], q[1] - 1, q[2]);
    const fmtTs = ts => { const x = ts.split(' '); const dd = x[0].split('-').map(Number); return dd[2] + ' ' + MN[dd[1] - 1] + ', ' + t12((x[1] || '').slice(0, 5)).toUpperCase(); };
    const lines = [];
    d.punches.forEach(p => lines.push({ ts: date + ' ' + p.time, photo: p.hasPhoto ? p.id : '', txt: (p.source === 'kiosk' ? p.label + ' via Face Scan' : p.source === 'manual' ? p.label + ' (entered)' : p.label + ' via Selfie') + ' | ' + (p.source === 'kiosk' ? p.locName.replace('Kiosk: ', 'Kiosk ') : (p.inside ? p.locName + ' (' + p.distance + ' m)' : 'Outside location')) + (p.status === 'pending' ? ' · Pending approval' : p.status === 'rejected' ? ' · Rejected' : '') + (p.photoGone ? ' · Photo removed (old)' : ''), by: p.source === 'manual' ? p.reviewedBy : d.name }));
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
    d.log.forEach(l => lines.push({ ts: l.ts, txt: logLine(l), by: l.by }));
    lines.sort((a, b) => a.ts < b.ts ? 1 : -1);
    const fines = d.fines.filter(x => x.status !== 'pending');
    modal('<button class="sx" id="sx">' + ic('x', 20) + '</button><div class="shead"><div><h3>' + esc(d.name) + '</h3><div class="muted">' + q[2] + ' ' + MN[q[1] - 1] + ' | ' + DAYS[dt.getDay()] + (d.status ? ' · <span class="tag ' + d.status + '">' + ST2[d.status] + '</span>' : '') + (d.workedMin !== '' ? ' · ' + hrs(d.workedMin) : '') + '</div></div>' + (d.canMark ? '<button class="btn" id="an">Add Note</button>' : '') + '</div>' +
      (d.note ? '<div class="info">📝 ' + esc(d.note) + '</div>' : '') +
      (lines.length ? '<div class="logbox">' + lines.map(l => '<div class="logl"><div class="lt" ' + (l.photo ? 'data-p="' + esc(l.photo) + '"' : '') + '>' + ic(l.photo ? 'camera' : 'clock') + '</div><div>' + esc(l.txt) + '<small>By ' + esc(l.by) + ' on ' + esc(fmtTs(l.ts)) + '</small></div></div>').join('') + '</div>' : '<div class="muted" style="margin:10px 0 14px">No activity for this day.</div>') +
      (fines.length ? '<div class="logbox">' + fines.map(x => '<div class="logl"><div class="lt">₹</div><div>' + esc(x.label) + ' · ' + (x.status === 'pardoned' ? 'Pardoned' : amt(x.amount)) + '<small>' + (x.decidedBy ? 'By ' + esc(x.decidedBy) : '') + '</small></div></div>').join('') + '</div>' : '') +
      ((d.canMark) ? '<div class="sbtns">' + (S.attData && S.attData.canFine !== false ? '<button id="fn">Fine</button>' : '') + '<button id="lv">Leave</button><button id="pr">Present</button></div>' : ''));
    on('sx', closeModal);
    // load photo thumbnails
    $$('.lt[data-p]').forEach(el => {
      api('getPhoto', { punchId: el.dataset.p }, true).then(r => { el.style.backgroundImage = 'url(' + r.photo + ')'; el.innerHTML = ''; el.onclick = () => { const v = document.createElement('div'); v.className = 'photo-full'; v.innerHTML = '<img src="' + r.photo + '">'; v.onclick = () => v.remove(); document.body.appendChild(v); }; }).catch(() => { });
    });
    const mark = async st => { try { await api('markAttendance', { firmId: firmId, date: date, userId: userId, status: st }); closeModal(); toast('Marked ' + ST2[st]); if (after) after(); } catch (e) { toast(e.message, true); } };
    on('lv', () => mark('PL'));
    on('pr', () => mark('P'));
    on('an', () => {
      modal('<h3>Add Note</h3><div class="muted">' + esc(d.name) + ' · ' + niceDate(date) + '</div><div class="gap"></div><textarea id="nt" rows="3" maxlength="300">' + esc(d.note) + '</textarea><div class="gap"></div><button class="btn" id="ns">Save</button><div class="gap"></div><button class="btn ghost" id="nc">Cancel</button>');
      on('nc', closeModal);
      on('ns', async () => { try { await api('markAttendance', { firmId: firmId, date: date, userId: userId, note: val('nt'), status: d.status }); closeModal(); toast('Note saved'); if (after) after(); } catch (e) { toast(e.message, true); } });
    });
    on('fn', () => {
      modal('<h3>Add Fine</h3><div class="muted">' + esc(d.name) + ' · ' + niceDate(date) + '</div><div class="gap"></div><label class="f"><span>Amount (₹)</span><input type="number" id="fa" min="0" inputmode="decimal"></label><label class="f"><span>Reason (optional)</span><input type="text" id="fr" maxlength="80"></label><button class="btn" id="fs">Add Fine</button><div class="gap"></div><button class="btn ghost" id="fc">Cancel</button>' +
        '<div class="muted" style="margin-top:10px">Late, early-out and excess-break fines are created automatically under Approvals → Fines.</div>');
      on('fc', closeModal);
      on('fs', async () => { try { await api('addFine', { userId: userId, date: date, amount: val('fa'), note: val('fr') }); closeModal(); toast('Fine added'); if (after) after(); } catch (e) { toast(e.message, true); } });
    });
  }

  // ================= APPROVALS =================
  async function renderApprovals() {
    const f = curFirm();
    if (!f) return go('#/home');
    if (!S.apMode) S.apMode = 'pending';
    const j = await api('listApprovals', { firmId: f.id, past: S.apMode === 'past' });
    const tabs = [];
    if (j.can.punch) tabs.push(['punches', 'Location']);
    if (j.can.missed) tabs.push(['missed', 'Punch-out']);
    if (j.can.fines) tabs.push(['fines', 'Fines']);
    if (!tabs.length) return go('#/home');
    if (!tabs.some(t => t[0] === S.apTab)) S.apTab = tabs[0][0];
    const k = S.apTab;
    const nd = s => { const p = s.split('-').map(Number); return p[2] + ' ' + MN[p[1] - 1]; };
    let b = '<div class="tabs">' + tabs.map(t => '<button data-t="' + t[0] + '" class="' + (t[0] === k ? 'on' : '') + '">' + t[1] + (S.apMode === 'pending' && j[t[0]].length ? ' (' + j[t[0]].length + ')' : '') + '</button>').join('') + '</div>' +
      '<div class="pills"><button data-m="pending" class="' + (S.apMode === 'pending' ? 'on' : '') + '">Pending Approvals</button><button data-m="past" class="' + (S.apMode === 'past' ? 'on' : '') + '">Past Approvals</button></div>' +
      '<div class="sec" style="margin-top:4px">Overview</div>';
    const items = j[k];
    if (!items.length) b += emptyState(S.apMode === 'past' ? 'No past approvals to show' : 'No pending approvals to show');
    else if (S.apMode === 'past') {
      b += items.map(x => '<div class="rec"><div class="rt"><b>' + esc(x.name) + '</b><span>' + nd(x.date) + '</span></div><div style="margin-top:6px">' +
        (k === 'punches' ? esc(x.label) + ' ' + esc(x.time) + ' · ' + (x.status === 'approved' ? '<span class="green">Approved</span>' : '<span class="red">Rejected</span>') :
          k === 'fines' ? esc(x.label) + ' · ' + (x.status === 'pardoned' ? '<span class="green">Pardoned</span>' : '<span class="red">' + amt(x.amount) + ' applied</span>') : esc(x.result)) +
        '</div><div class="muted">By ' + esc(x.by) + ' · ' + esc(x.at) + '</div></div>').join('');
    } else if (k === 'punches') {
      b += items.map(p => '<div class="card" data-id="' + esc(p.id) + '"><div class="trow"><b>' + esc(p.name) + '</b><span class="muted">' + nd(p.date) + '</span></div>' +
        '<div>' + esc(p.label) + ' at <b>' + esc(p.time) + '</b></div><div class="muted">⚠ ' + (p.locName ? esc(p.distance) + ' m from ' + esc(p.locName) : 'No location assigned') + ' · GPS ±' + esc(p.acc) + ' m · <a href="https://maps.google.com/?q=' + esc(p.lat) + ',' + esc(p.lng) + '" target="_blank">Open map</a></div>' +
        '<div class="selfie" data-p="' + esc(p.id) + '">' + (p.hasPhoto ? 'Loading photo…' : '') + '</div>' +
        '<div class="row2"><button class="btn warn rej">Reject</button><button class="btn ok okb">Approve</button></div></div>').join('');
    } else if (k === 'missed') {
      b += items.map(m => '<div class="card" data-u="' + esc(m.userId) + '" data-d="' + m.date + '"><div class="trow"><b>' + esc(m.name) + '</b><span class="muted">' + nd(m.date) + '</span></div>' +
        '<div class="muted">Punched in ' + esc(t12(m.punchIn)) + ' · no punch-out (now Half Day)</div>' +
        '<label class="f" style="margin-top:8px"><span>Punch-out time (optional)</span><input type="time" class="ot" value="' + esc(m.shift) + '"></label>' +
        '<div class="row2"><button class="btn ghost useT">Save with time</button><button class="btn ghost hd">Keep Half Day</button></div><div class="gap"></div><button class="btn mk">Mark Present</button></div>').join('');
    } else {
      const acts = [['1', '1.0x salary'], ['1.5', '1.5x salary'], ['2', '2.0x salary'], ['custom', 'Custom multiple'], ['fixed', 'Fixed amount'], ['half', 'Half day amount'], ['full', 'Full day amount'], ['pardon', 'Pardon']];
      b += items.map(x => '<div class="card fine" data-id="' + esc(x.id) + '"><div class="trow"><b>' + esc(x.name) + '</b><span class="muted">' + nd(x.date) + '</span></div>' +
        '<div><b>' + esc(x.label) + '</b> · actual ' + hrs(x.actualMin) + '</div>' +
        '<div class="row2" style="margin-top:8px"><label class="f"><span>Fine minutes</span><input type="number" class="fm" min="0" value="' + x.fineMin + '"></label>' +
        '<label class="f"><span>Action</span><select class="fa">' + acts.map(a => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') + '</select></label></div>' +
        '<label class="f hidden fmult"><span>Multiple</span><input type="number" class="fmv" step="0.1" min="0" value="1"></label>' +
        '<label class="f hidden ffix"><span>Amount (₹)</span><input type="number" class="ffv" min="0" value="0"></label>' +
        '<div class="trow"><span>Total</span><b class="ftot">₹0</b></div>' +
        '<label class="chk"><input type="checkbox" class="fn"> Send WhatsApp to staff</label>' +
        '<button class="btn fap">Apply</button></div>').join('');
    }
    page('Approvals', b, { back: true, center: true, firmSel: true });
    $$('.tabs button').forEach(t => t.onclick = () => { S.apTab = t.dataset.t; renderApprovals().catch(e => toast(e.message, true)); });
    $$('.pills button').forEach(t => t.onclick = () => { S.apMode = t.dataset.m; renderApprovals().catch(e => toast(e.message, true)); });
    if (S.apMode === 'past') return;
    const reload = () => renderApprovals().catch(e => toast(e.message, true));
    if (k === 'punches') {
      $$('.selfie[data-p]').forEach(el => {
        const p = items.find(x => x.id === el.dataset.p);
        if (p && p.hasPhoto) api('getPhoto', { punchId: p.id }, true).then(r => { el.innerHTML = '<img src="' + r.photo + '">'; }).catch(() => { el.textContent = 'Photo not available'; });
      });
      $$('.card[data-id]').forEach(c => {
        const g = approve => async () => { try { await api('reviewPunch', { id: c.dataset.id, approve: approve }); toast(approve ? 'Approved' : 'Rejected'); reload(); } catch (e) { toast(e.message, true); } };
        $('.okb', c).onclick = g(true); $('.rej', c).onclick = g(false);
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
        const x = items.find(y => y.id === c.dataset.id);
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
          try { await api('applyFine', { id: x.id, fineAction: $('.fa', c).value, fineMin: $('.fm', c).value, multiple: $('.fmv', c).value, amount: $('.ffv', c).value, notify: $('.fn', c).checked }); toast('Saved'); reload(); }
          catch (e) { toast(e.message, true); }
        };
      });
    }
  }

  // ================= REPORTS =================
  async function renderReports() {
    const f = curFirm();
    if (!f) return go('#/home');
    if (!S.repMonth) S.repMonth = todayStr().slice(0, 7);
    let b = '<label class="f"><span>Month</span><input type="month" id="rm" max="' + todayStr().slice(0, 7) + '" value="' + S.repMonth + '"></label><div class="menu">' +
      (hasPerm('att_view') ? '<button id="ra"><i>' + ic('cal') + '</i><span>Attendance Register<small>Day-wise P / HD / AB / Leave / Weekly Off for every staff</small></span>' + ic('dl', 18) + '</button>' : '') +
      (hasPerm('pay_view') ? '<button id="rsal"><i>' + ic('card') + '</i><span>Salary Sheet<small>Payable days, earnings, deductions, net, payments, balance</small></span>' + ic('dl', 18) + '</button>' : '') +
      '</div><div class="muted">Downloads as an Excel-readable CSV file.</div>';
    page('Reports', b, { back: true, center: true, firmSel: true });
    $('#rm').onchange = e => { if (e.target.value) S.repMonth = e.target.value; };
    const dl = (name, rows) => {
      const csv = '\ufeff' + rows.map(r => r.map(c => { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    };
    on('ra', async () => {
      try {
        const j = await api('report', { firmId: f.id, month: S.repMonth, kind: 'attendance' });
        const head = ['Name', 'Mobile']; for (let i = 1; i <= j.days; i++) head.push(String(i)); head.push('P', 'HD', 'AB', 'Leave', 'WO');
        dl('Attendance_' + j.firm.replace(/\W+/g, '_') + '_' + j.month + '.csv', [[j.firm + ' – Attendance ' + monName(j.month, true)], head].concat(j.rows.map(r => [r.name, r.mobile].concat(r.d.map(x => x === 'PL' ? 'L' : x)).concat([r.c.P, r.c.HD, r.c.AB, r.c.PL, r.c.WO]))));
      } catch (e) { toast(e.message, true); }
    });
    on('rsal', async () => {
      try {
        const j = await api('report', { firmId: f.id, month: S.repMonth, kind: 'salary' });
        dl('Salary_' + j.firm.replace(/\W+/g, '_') + '_' + j.month + '.csv', [[j.firm + ' – Salary ' + monName(j.month, true)],
          ['Name', 'Mobile', 'Pay type', 'Salary/Rate', 'P', 'HD', 'AB', 'Leave', 'WO', 'Payable days', 'Earned', 'Bonus', 'Fines', 'Advance recovery', 'Loan EMI', 'Other deductions', 'Net payable', 'Previous balance', 'Paid', 'Closing balance']]
          .concat(j.rows.map(r => [r.name, r.mobile, r.payType, r.salary, r.P, r.HD, r.AB, r.PL, r.WO, r.payable, r.earned, r.bonus, r.fines, r.advRec, r.emi, r.otherDed, r.net, r.opening, r.payments, r.closing])));
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= BULK PAYMENT =================
  async function renderBulkPay() {
    const f = curFirm();
    if (!f || !hasPerm('pay_add')) return go('#/home');
    const j = await api('staffList', { firmId: f.id });
    const due = j.list.filter(s => s.balance > 0);
    let b = '<div class="row2"><label class="f"><span>Date</span><input type="date" id="bd" max="' + todayStr() + '" value="' + todayStr() + '"></label>' +
      '<label class="f"><span>Mode</span><div class="days"><label><input type="radio" name="bm" value="cash" checked><span>Cash</span></label><label><input type="radio" name="bm" value="upi"><span>UPI</span></label></div></label></div>' +
      '<label class="chk" style="border:0"><input type="checkbox" id="ball" checked> Select all</label>';
    b += due.length ? due.map(s => '<div class="li" style="cursor:default">' + '<input type="checkbox" class="bc" data-id="' + esc(s.id) + '" checked style="width:20px;height:20px;accent-color:var(--blue)">' + avatar(s.name, s.thumb) +
      '<div class="t"><b>' + esc(s.name) + '</b><small>Pending ' + amt(s.balance) + '</small></div><input type="number" class="ba" data-id="' + esc(s.id) + '" value="' + s.balance + '" style="width:110px" inputmode="decimal"></div>').join('') : emptyState('Nobody has a pending balance');
    b += '<div style="height:70px"></div>';
    page('Bulk Payment', b, { back: true, center: true, firmSel: true });
    if (!due.length) return;
    const bar = document.createElement('div'); bar.className = 'punchbar'; bar.innerHTML = '<button class="pbtn" id="bp">Pay</button>'; app.appendChild(bar);
    const tot = () => { let t = 0, n = 0; $$('.bc').forEach(c => { if (c.checked) { n++; t += Number($('.ba[data-id="' + c.dataset.id + '"]').value) || 0; } }); $('#bp').textContent = 'Pay ' + amt(r2(t)) + ' to ' + n + ' staff'; };
    $$('.bc, .ba').forEach(x => x.addEventListener('input', tot));
    $('#ball').onchange = e => { $$('.bc').forEach(c => c.checked = e.target.checked); tot(); };
    tot();
    on('bp', () => {
      const items = $$('.bc').filter(c => c.checked).map(c => ({ userId: c.dataset.id, amount: $('.ba[data-id="' + c.dataset.id + '"]').value }));
      if (!items.length) return toast('Select staff', true);
      const mode = $('input[name=bm]:checked').value;
      confirmBox('Confirm bulk payment', $('#bp').textContent + ' by ' + mode.toUpperCase() + ' on ' + val('bd') + '?', 'Pay', async () => {
        const r = await api('bulkPay', { firmId: f.id, items: items, date: val('bd'), mode: mode });
        toast('Paid ' + amt(r.total) + ' to ' + r.count + ' staff'); go('#/staff');
      });
    });
  }

  // ================= SETTINGS (hub) =================
  function renderAccount() {
    if (isStaffOnly()) return renderStaffSettings();
    const m = S.me;
    const row = (id, icn, t, sub) => '<button id="' + id + '"><i>' + ic(icn) + '</i><span>' + t + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="chev">' + ic('right', 18) + '</span></button>';
    let b = '<div class="prof">' + avatar(m.name, '') + '<div><b style="font-size:17px">' + esc(m.name) + '</b><div class="muted">' + esc(m.mobile) + ' · <span class="badge ' + m.role + '">' + ROLE[m.role] + '</span></div>' + (m.onPayroll ? '<div class="muted">Staff of ' + esc(m.firmName) + '</div>' : '') + '</div></div>';
    b += '<div class="sec">Account</div><div class="menu">' + row('cp', 'key', 'Change password') + row('pl', 'lock', 'App PIN lock', pinCfg() ? 'On' : 'Off') + (m.selfie ? row('np', 'bell', 'Attendance reminders', 'Turn on / send a test notification') : '') +
      (m.role === 'mainadmin' ? row('me', 'user', 'My details') : '') + '<button id="inst" class="hidden"><i>' + ic('phone') + '</i><span>Install app on this phone</span></button></div>';
    if (!isStaffOnly()) {
      b += '<div class="sec">Business</div><div class="menu">' +
        (m.role === 'mainadmin' ? row('fi', 'firm', 'Firms', 'Name, address, salary basis, start month') : '') +
        (isAdmin() ? row('tm', 'shield', 'Managers & Admins', 'Access and permissions') : '') +
        (isAdmin() ? row('lo2', 'pin', 'Geo locations', 'Places where staff can punch') : '') +
        (hasPerm('kiosk') ? row('ks', 'face', 'Face Kiosk', 'Kiosk devices and face enrollment') : '') +
        (isAdmin() && hasPerm('pay_view') ? row('ml', 'lock', 'Salary month lock') : '') +
        (isAdmin() ? row('ob', 'layers', 'Opening balances') : '') +
        (isAdmin() || hasPerm('att_mark') ? row('ar', 'sliders', 'Attendance rules', 'Half day, late and early-out – per business') : '') +
        (m.role === 'mainadmin' ? row('as', 'pin', 'Location radius', 'Default geo-location radius') : '') + '</div>';
      b += '<div class="sec">Staff setup' + (curFirm() ? ' – ' + esc(curFirm().name) : '') + '</div><div class="menu">' +
        (isAdmin() ? row('t1', 'clock', 'Shift Templates', 'Shift timings for groups of staff') + row('t2', 'att', 'Attendance Templates', 'Selfie punch, locations and break') + row('t3', 'alert', 'Fine Rule Templates', 'Late, early exit and break rules') : '') +
        (isAdmin() || hasPerm('att_mark') ? row('ho', 'cal', 'Holiday List', 'Indian holidays – working day or paid holiday') : '') +
        (isAdmin() || hasPerm('staff_edit') ? row('pz', 'pin', 'Punch Location', 'Field staff who can punch anywhere') : '') +
        (isAdmin() || hasPerm('staff_edit') ? row('sa', 'wallet', 'Salary Details Access', 'What staff can see in their app') : '') +
        (hasPerm('staff_view') ? row('us', 'phone', 'Staff App Usage', 'Who is using the app, invite others') : '') +
        (isAdmin() ? row('bm', 'send', 'Broadcast Messages', 'Send a notice to all staff') : '') +
        (hasPerm('pay_view') ? row('po', 'wallet', 'Payout Sheet', 'Month-end salary to pay, Excel, pay all') : '') + '</div>';
      b += '<div class="sec">Security &amp; records</div><div class="menu">' + (isAdmin() ? row('al', 'report', 'Activity Log', 'Who changed what, and when') : '') +
        (m.role === 'mainadmin' ? row('bu', 'layers', 'Backups', 'Weekly copy of all data in Google Drive') : '') + '</div>';
    }
    b += '<div class="menu"><button id="lo"><i style="background:#fde8e8;color:var(--ab)">' + ic('logout') + '</i><span style="color:var(--ab)">Log out</span></button></div>' +
      '<div class="credit">' + esc(APP) + ' · Developed by : Nikhil</div>';
    page('Settings', b);
    on('cp', () => go('#/password')); on('pl', () => go('#/applock'));
    on('me', () => go('#/user/' + m.id));
    on('fi', () => go('#/firms')); on('tm', () => go('#/team')); on('lo2', () => go('#/locations')); on('ks', () => go('#/kiosks'));
    on('ml', () => go('#/salary')); on('ob', () => go('#/opening')); on('as', () => go('#/settings')); on('ar', () => go('#/attrules')); on('pz', () => go('#/punchloc'));
    on('t1', () => go('#/templates/shift')); on('t2', () => go('#/templates/att')); on('t3', () => go('#/templates/fine'));
    on('ho', () => go('#/holidays')); on('po', () => go('#/payout')); on('al', () => go('#/activity')); on('bu', () => go('#/backups')); on('sa', () => go('#/salaccess')); on('us', () => go('#/usage')); on('bm', () => go('#/messages'));
    on('lo', () => confirmBox('Log out?', '', 'Log out', logout));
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

  // ================= STAFF APP (PagarBook-style) =================
  // Plus code (Open Location Code) – shown like "QXGM+XX" under the camera
  function plusCode(lat, lng) {
    const A = '23456789CFGHJMPQRVWX';
    lat = Math.min(89.9999, Math.max(-90, lat)); lng = ((lng + 180) % 360 + 360) % 360 - 180;
    let la = lat + 90, ln = lng + 180, code = '', res = 20;
    for (let i = 0; i < 5; i++) {
      const a = Math.floor(la / res), b = Math.floor(ln / res);
      la -= a * res; ln -= b * res; code += A[a] + A[b]; res /= 20;
      if (i === 3) code += '+';
    }
    return code.slice(4);
  }
  const addrCache = {};
  async function addressOf(lat, lng) {
    const k = lat.toFixed(4) + ',' + lng.toFixed(4);
    if (addrCache[k]) return addrCache[k];
    let txt = plusCode(lat, lng);
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&lat=' + lat + '&lon=' + lng, { headers: { 'Accept-Language': 'en' } });
      const j = await r.json();
      const a = j.address || {};
      const parts = [a.road, a.neighbourhood || a.suburb || a.quarter, a.city || a.town || a.village || a.county, a.state].filter(Boolean);
      if (parts.length) txt += ', ' + parts.join(', ');
    } catch (_) { }
    addrCache[k] = txt;
    return txt;
  }

  // ---- Mark Attendance: live camera + location → preview → Submit ----
  function startPunch(type) {
    if (!navigator.geolocation) return toast('This phone does not support location', true);
    if (!ls('sb_perm_seen')) {
      modal('<div style="padding:4px 2px"><div style="font-size:16px;margin-bottom:14px">To continue, please allow the access to the following</div>' +
        '<div class="permrow">' + ic('camera') + ' Camera</div><div class="permrow">' + ic('pin') + ' Location</div>' +
        '<div style="display:flex;justify-content:flex-end;gap:24px;margin-top:16px"><button class="link" id="pc">CANCEL</button><button class="link" id="po">OKAY</button></div></div>');
      on('pc', closeModal);
      on('po', () => { ls('sb_perm_seen', '1'); closeModal(); startPunch(type); });
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fallbackPunch(type);
    const label = PL[type];
    const ov = document.createElement('div');
    ov.className = 'camx';
    ov.innerHTML = '<div class="camtop"><button id="cxB">' + ic('back') + '</button><b>Mark Attendance</b><button id="cxF" title="Switch camera">' + ic('camera') + '</button></div>' +
      '<video id="cxV" autoplay muted playsinline></video><img id="cxI" class="hidden">' +
      '<div class="campanel" id="cxP"></div>';
    document.body.appendChild(ov);
    const v = $('#cxV', ov), img = $('#cxI', ov), panel = $('#cxP', ov);
    let stream = null, facing = 'user', pos = null, addr = '', photo = '', closed = false;
    const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
    const close = () => { closed = true; stop(); ov.remove(); };
    const startCam = async () => {
      stop();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
        v.srcObject = stream; v.style.transform = facing === 'user' ? 'scaleX(-1)' : 'none'; await v.play();
      } catch (e) { close(); toast('Camera not allowed. Allow camera access for this app in Chrome settings.', true); }
    };
    const getLoc = () => {
      pos = null; addr = ''; drawPanel();
      navigator.geolocation.getCurrentPosition(async p => {
        pos = p.coords; addr = plusCode(pos.latitude, pos.longitude); drawPanel();
        addr = await addressOf(pos.latitude, pos.longitude); if (!closed) drawPanel();
      }, e => { addr = e.code === 1 ? 'Location permission denied – allow location and tap ⟳' : 'Could not get location – turn on GPS and tap ⟳'; drawPanel(); },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
    };
    const now = () => { const d = new Date(); return d.getDate() + ' ' + MN[d.getMonth()] + ', ' + DAYS[d.getDay()] + ' | ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase(); };
    function drawPanel() {
      if (closed) return;
      if (!photo) {
        panel.innerHTML = '<div class="locl">' + ic('pin', 18) + '<span>' + esc(addr || 'Loading...') + '</span><button id="cxR">' + ic('clock', 18) + '</button></div>' +
          '<div class="camrow"><button class="link" id="cxC">Cancel</button><button class="shut" id="cxS"></button><span style="width:56px"></span></div>';
        $('#cxR', panel).innerHTML = '<svg class="ic" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';
        $('#cxR', panel).onclick = getLoc;
        $('#cxC', panel).onclick = close;
        $('#cxS', panel).onclick = shoot;
      } else {
        panel.innerHTML = '<div class="muted">Mark ' + esc(label) + '</div><b style="display:block;margin:2px 0 8px">' + now() + '</b><div class="addr">' + esc(addr || 'Getting location…') + '</div>' +
          '<button class="btn" id="cxSub"' + (pos ? '' : ' disabled') + '>Submit</button><div class="center"><button class="link" id="cxRt">Retake</button></div>';
        $('#cxRt', panel).onclick = () => { photo = ''; img.classList.add('hidden'); v.classList.remove('hidden'); startCam(); drawPanel(); };
        $('#cxSub', panel).onclick = submit;
      }
    }
    function shoot() {
      if (!v.videoWidth) return;
      const w = Math.min(640, v.videoWidth), h = Math.round(v.videoHeight * w / v.videoWidth);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      if (facing === 'user') { g.translate(w, 0); g.scale(-1, 1); }
      g.drawImage(v, 0, 0, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h - 44, w, 44);
      g.fillStyle = '#fff'; g.font = '14px sans-serif';
      g.fillText(S.me.name + ' · ' + label + ' · ' + new Date().toLocaleString('en-IN'), 8, h - 26);
      g.fillText((addr || '').slice(0, 70), 8, h - 8);
      photo = c.toDataURL('image/jpeg', 0.6);
      img.src = photo; img.classList.remove('hidden'); v.classList.add('hidden'); stop();
      drawPanel();
    }
    async function submit() {
      if (!pos) return toast('Waiting for location…', true);
      const b = $('#cxSub', panel); b.disabled = true; b.textContent = 'Submitting…';
      try {
        const r = await api('punch', { type: type, lat: pos.latitude, lng: pos.longitude, acc: pos.accuracy, photo: photo, device: device(), addr: addr });
        close();
        const p = r.punch;
        modal('<div class="center"><div style="font-size:46px">' + (p.inside || p.field ? '✅' : '⏳') + '</div><h3>' + esc(p.label) + ' at ' + esc(t12(p.time)) + '</h3>' +
          (p.field ? '<div class="muted">' + esc(p.locName) + '</div>' : p.inside ? '<div class="muted">' + esc(p.locName) + ' (' + esc(p.distance) + ' m)</div>' : '<div class="warnbox" style="margin-top:10px">Outside allowed location' + (p.locName ? ' – ' + esc(p.distance) + ' m from ' + esc(p.locName) : '') + '. Sent to manager for approval.</div>') +
          '<div class="gap"></div><button class="btn" id="okP">OK</button></div>');
        on('okP', closeModal);
        drawToday(r.today);
      } catch (e) { b.disabled = false; b.textContent = 'Submit'; toast(e.message, true); }
    }
    $('#cxB', ov).onclick = close;
    $('#cxF', ov).onclick = () => { if (photo) return; facing = facing === 'user' ? 'environment' : 'user'; startCam(); };
    drawPanel(); startCam(); getLoc();
  }

  // Older phones without live camera support: use the camera app
  let camInput = null;
  function fallbackPunch(type) {
    const locP = new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res(p.coords), e => rej(new Error(e.code === 1 ? 'Location permission denied.' : 'Could not get location. Turn on GPS.')), { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }));
    locP.catch(() => { });
    if (!camInput) { camInput = document.createElement('input'); camInput.type = 'file'; camInput.accept = 'image/*'; camInput.setAttribute('capture', 'user'); camInput.style.display = 'none'; document.body.appendChild(camInput); }
    camInput.value = '';
    camInput.onchange = async () => {
      const file = camInput.files && camInput.files[0]; if (!file) return;
      loading(true);
      try { const photo = await shrink(file, PL[type]); const c = await locP; loading(false); const r = await api('punch', { type: type, lat: c.latitude, lng: c.longitude, acc: c.accuracy, photo: photo, device: device() }); toast(r.punch.label + ' at ' + r.punch.time); drawToday(r.today); }
      catch (e) { loading(false); toast(e.message, true); }
    };
    camInput.click();
  }

  // ---- Staff Home ----
  async function renderStaffHome() {
    const tiles = [['#/my', 'att', 'Attendance']];
    if (S.me.salaryView) tiles.push(['#/staff/' + S.me.id, 'report', 'Salary Overview'], ['#/slips/' + S.me.id, 'book', 'Salary Slips'], ['#/loans/' + S.me.id, 'bank', 'Loan'], ['#/adv/' + S.me.id, 'wallet', 'Advances']);
    if (S.me.selfie) tiles.push(['#/acct', 'bell', 'Notifications']);
    tiles.push(['#/messages', 'send', 'Messages']);
    let body = '<div class="hi">Hello, <b>' + esc(S.me.name.split(' ')[0]) + '</b></div>';
    if (S.me.selfie) body += '<div id="pushBox"></div><div id="todayBox"></div>';
    body += '<div class="tiles">' + tiles.map(t => '<button class="tile" data-h="' + t[0] + '"><span class="i">' + ic(t[1], 26) + '</span><span>' + t[2] + '</span></button>').join('') + '</div>';
    body += '<div class="credit">Developed by : Nikhil</div>';
    if (S.me.selfie) body += '<div style="height:80px"></div><div class="punchbar big" id="punchBar"></div>';
    app.innerHTML = '<div class="shead2"><button class="fpill" id="fp">' + ic('firm', 18) + '<span>' + esc(S.me.firmName || 'StaffBook') + '</span>' + ic('down', 16) + '</button>' +
      '<button class="me2" id="meB" style="' + (S.me.thumb ? 'background-image:url(' + S.me.thumb + ')' : '') + '">' + (S.me.thumb ? '' : esc(initials(S.me.name))) + '</button></div>' +
      '<div class="wrap">' + body + '</div>' + nav();
    on('meB', () => go('#/account'));
    $$('.tile[data-h]').forEach(b => b.onclick = () => go(b.dataset.h));
    if (S.me.selfie) { loadToday(); pushCard(); }
  }

  // ---- Staff Attendance (month) ----
  async function renderMy() {
    if (!S.me.onPayroll) return go('#/home');
    const now = todayStr().slice(0, 7);
    if (!S.myMonth) S.myMonth = now;
    const j = await api('myMonth', { month: S.myMonth });
    const c = { P: 0, HD: 0, AB: 0, PL: 0, WO: 0 };
    j.days.forEach(d => { if (c[d.status] !== undefined) c[d.status]++; });
    const p = S.myMonth.split('-').map(Number);
    const prevM = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1);
    const nextM = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1);
    const hm = m => Math.floor(m / 60) + ':' + pad(Math.round(m % 60));
    let b = '<div class="mcard2"><div class="mnav"><button id="pm">' + ic('left') + '</button><b>' + MN[p[1] - 1] + ', ' + p[0] + '</b><button id="nm"' + (S.myMonth >= now ? ' disabled' : '') + '>' + ic('right') + '</button></div>' +
      '<div class="g3">' + [['Present', (c.P + c.HD * 0.5 + c.PL).toFixed(1)], ['Absent', c.AB], ['Half Day', c.HD], ['Weekly Off', c.WO], ['Fine', hm(j.fineMin || 0)], ['Leave', c.PL]].map(x => '<div><small>' + x[0] + '</small><b>' + x[1] + '</b></div>').join('') + '</div></div>';
    b += '<div class="card"><div class="sec" style="margin-top:0;font-size:18px">Attendance Summary</div>';
    b += j.days.length ? j.days.map(d => {
      const q = d.date.split('-').map(Number); const dt = new Date(q[0], q[1] - 1, q[2]);
      const st = d.extra ? d.extra : d.status ? (d.status === 'PL' && d.holiday ? 'Holiday (' + d.holiday + ')' : ST2[d.status]) : (d.punchIn ? 'Present' : (d.holiday ? 'Holiday (' + d.holiday + ')' : d.weekOffDay ? 'Weekly Off' : (d.date === j.today ? 'Not marked' : '–')));
      const shifty = (st === 'Present' || st === 'Half Day') ? st + ' | ' + (j.shift ? 'Shift ' + j.shift : 'Common Shift') : st;
      const sub = d.punchIn ? t12(d.punchIn) + ' - ' + t12(d.punchOut) : (d.workedMin ? hm(d.workedMin) + ' Hrs' : '0:00 Hrs');
      const flag = d.flags.indexOf('pending') >= 0 ? ' <span class="badge manager">Pending</span>' : '';
      return '<div class="drow" data-d="' + d.date + '"><div><b>' + q[2] + ' ' + MN[q[1] - 1] + '</b><small>' + dt.toLocaleString('en-IN', { weekday: 'long' }) + '</small></div><div class="r"><span>' + esc(shifty) + flag + '</span><small>' + esc(sub) + '</small></div>' + ic('right', 18) + '</div>';
    }).join('') : '<div class="muted center" style="padding:14px">No days yet</div>';
    b += '</div>';
    if (S.me.selfie) b += '<div style="height:70px"></div><div class="punchbar big" id="punchBar"></div><div id="todayBox" class="hidden"></div>';
    page('Attendance', b);
    on('pm', () => { S.myMonth = prevM; renderMy().catch(e => toast(e.message, true)); });
    on('nm', () => { if (nextM <= now) { S.myMonth = nextM; renderMy().catch(e => toast(e.message, true)); } });
    $$('.drow').forEach(r => r.onclick = () => go('#/aday/' + r.dataset.d));
    if (S.me.selfie) loadToday();
  }

  // ---- Attendance Detail (one day, own) ----
  async function renderAttDetail(date) {
    const d = await api('getDay', { userId: S.me.id, date: date });
    const q = date.split('-').map(Number); const dt = new Date(q[0], q[1] - 1, q[2]);
    const lines = [];
    d.punches.forEach(p => lines.push({ ts: date + ' ' + p.time, photo: p.hasPhoto ? p.id : '', txt: (p.source === 'kiosk' ? p.label + ' via Face Scan' : p.label) + ' | ' + (p.source === 'kiosk' ? p.locName.replace('Kiosk: ', 'Kiosk ') : (p.inside ? p.locName : 'Outside location')) + (p.status === 'pending' ? ' · Pending approval' : p.status === 'rejected' ? ' · Rejected' : '') + (p.photoGone ? ' · Photo removed (old)' : ''), by: p.source === 'manual' ? p.reviewedBy : d.name }));
    d.log.forEach(l => {
      let t = l.action;
      if (l.action === 'att_mark') t = l.d.to === 'Cleared' ? 'Mark cleared' : 'Approved ' + l.d.to;
      else if (l.action === 'punch_approve') t = 'Approved ' + l.d.type + ' Time';
      else if (l.action === 'punch_reject') t = 'Rejected ' + l.d.type;
      else if (l.action === 'missed_out_time') t = 'Punch-out time entered ' + l.d.time;
      else if (l.action === 'att_note') t = 'Note: ' + (l.d.note || '');
      else if (l.action === 'fine_applied') t = l.d.type + ' ₹' + l.d.amount;
      else if (l.action === 'fine_pardoned') t = l.d.type + ' pardoned';
      lines.push({ ts: l.ts, txt: t, by: l.by });
    });
    lines.sort((a, b) => a.ts < b.ts ? 1 : -1);
    const fmtTs = ts => { const x = ts.split(' '); const dd = x[0].split('-').map(Number); return dd[2] + ' ' + MN[dd[1] - 1] + ', ' + t12((x[1] || '').slice(0, 5)).toUpperCase(); };
    const st = d.status ? ST2[d.status] : (d.punchIn ? 'Present' : '');
    let b = '';
    if (!st && !lines.length) b = '<div class="empty" style="padding-top:120px"><b style="color:var(--ink)">No Entries Available</b></div>';
    else {
      b += '<div class="card"><div class="trow" style="align-items:center"><div><b>' + (d.shift ? 'Shift ' + esc(d.shift) : 'Common Shift') + '</b><div class="muted">' + t12(d.punchIn) + ' - ' + t12(d.punchOut) + (d.workedMin !== '' ? ' · ' + hrs(d.workedMin) : '') + '</div></div><span>' + esc(st) + '</span></div></div>';
      if (d.note) b += '<div class="info">📝 ' + esc(d.note) + '</div>';
      if (lines.length) b += '<div class="card"><div class="sec" style="margin-top:0;font-size:18px">Log</div>' + lines.map(l => '<div class="logl"><div class="lt" ' + (l.photo ? 'data-p="' + esc(l.photo) + '"' : '') + '>' + ic(l.photo ? 'camera' : 'user') + '</div><div>' + esc(l.txt) + '<small>By ' + esc(l.by) + ' on ' + esc(fmtTs(l.ts)) + '</small></div></div>').join('') + '</div>';
      if (d.fines.length) b += '<div class="card"><div class="sec" style="margin-top:0">Fines</div>' + d.fines.map(x => '<div class="trow"><span>' + esc(x.label) + '</span><b>' + amt(x.amount) + '</b></div>').join('') + '</div>';
    }
    page('Attendance Detail', b, { back: true, sub: q[2] + ' ' + MN[q[1] - 1] + ', ' + q[0] + ' | ' + DAYS[dt.getDay()] });
    $$('.lt[data-p]').forEach(el => api('getPhoto', { punchId: el.dataset.p }, true).then(r => {
      el.style.backgroundImage = 'url(' + r.photo + ')'; el.innerHTML = '';
      el.onclick = () => { const v = document.createElement('div'); v.className = 'photo-full'; v.innerHTML = '<button class="pfx">' + ic('x', 24) + '</button><img src="' + r.photo + '">'; v.onclick = () => v.remove(); document.body.appendChild(v); };
    }).catch(() => { }));
  }

  // ---- Staff Settings ----
  function renderStaffSettings() {
    const m = S.me;
    const row = (id, icn, t, red) => '<button id="' + id + '" class="srow"><i' + (red ? ' class="redi"' : '') + '>' + ic(icn) + '</i><span>' + t + '</span>' + ic('right', 20) + '</button>';
    app.innerHTML = '<div class="band"></div><div class="wrap" style="padding-top:0"><div class="bandp"><div class="bav" style="' + (m.thumb ? 'background-image:url(' + m.thumb + ')' : '') + '">' + (m.thumb ? '' : esc(initials(m.name))) + '</div><b>' + esc(m.name) + '</b></div>' +
      '<div class="slist">' + row('as', 'user', 'Account Settings') + row('pi', 'info', 'Personal Info') + row('ei', 'firm', 'Employment Information') + row('lg', 'book', 'Language / भाषा') + row('lo', 'logout', 'Logout', true) + '</div>' +
      '<div class="center muted" style="margin-top:18px">App Version: v6.3.1</div><div class="credit">Developed by : Nikhil</div></div>' + nav();
    on('as', () => go('#/acct')); on('pi', () => go('#/pinfo')); on('ei', () => go('#/einfo')); on('lg', langSheet);
    on('lo', () => confirmBox('Log out?', '', 'Log out', logout));
  }

  function renderAcct() {
    const m = S.me;
    const row = (id, icn, t, sub) => '<button id="' + id + '"><i>' + ic(icn) + '</i><span>' + t + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="chev">' + ic('right', 18) + '</span></button>';
    page('Account Settings', '<div class="menu">' + row('cp', 'key', 'Change password') + row('pl', 'lock', 'App PIN lock', pinCfg() ? 'On' : 'Off') + (m.selfie ? row('np', 'bell', 'Attendance reminders', 'Turn on / send a test notification') : '') +
      '<button id="inst" class="hidden"><i>' + ic('phone') + '</i><span>Install app on this phone</span></button></div><div id="pushBox"></div>', { back: true, center: true });
    on('cp', () => go('#/password')); on('pl', () => go('#/applock'));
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

  async function renderInfo(kind) {
    const u = (await api('getUser', { id: S.me.id })).user;
    const row = (k, v) => '<div class="irow"><span>' + esc(k) + '</span><b>' + esc(v === '' || v == null ? 'Not Added' : v) + '</b></div>';
    const sec = (t, rows) => '<div class="isec open"><div class="ih">' + esc(t) + ic('up', 18) + '</div><div class="ib">' + rows + '</div></div>';
    const dd = d => { if (!d) return ''; const q = d.split('-').map(Number); return q[2] + ' ' + MN[q[1] - 1] + ', ' + q[0]; };
    let b;
    if (kind === 'p') {
      b = sec('Profile Information', row('Name', u.name) + row('Staff ID', u.id.slice(-6)) + row('Contact Number', u.mobile)) +
        sec('Personal Information', row('Business', u.firmName) + row('Role', ROLE[u.role]) + row('Joining Date', dd(u.joinDate)));
    } else {
      const wo = (u.weekOff || []).map(i => DAYS[i]).join(', ');
      b = sec('Employment Information', row('Business', u.firmName) + row('Joining Date', dd(u.joinDate)) + row('Salary Type', u.payType ? u.payType.charAt(0).toUpperCase() + u.payType.slice(1) : '') +
        (S.me.salaryView ? row(u.payType === 'daily' ? 'Daily Wage' : u.payType === 'hourly' ? 'Hourly Rate' : 'Monthly Salary', u.salary ? '₹' + Number(u.salary).toLocaleString('en-IN') : '') : '') +
        row('Shift', u.shiftStart && u.shiftEnd ? t12(u.shiftStart) + ' - ' + t12(u.shiftEnd) : '') + row('Weekly Off', wo ? wo + (u.weekOffPaid ? ' (Paid)' : ' (Unpaid)') : '') +
        row('Lunch Break', u.breakOn ? (u.breakMin || 0) + ' min' : 'No') + row('Selfie Attendance', u.selfie ? 'Yes' : 'No') + (u.selfie ? row('Punch Location', u.geoFree ? 'Anywhere (field staff)' : 'Allowed locations only') : ''));
    }
    page(kind === 'p' ? 'Personal Info' : 'Employment Information', b, { back: true, center: true });
    $$('.isec .ih').forEach(h => h.onclick = () => h.parentNode.classList.toggle('open'));
  }


  // ================= SALARY HISTORY (admins & managers with salary access) =================
  async function renderSalHist(userId) {
    const j = await api('salaryHistory', { userId: userId });
    const g = await api('getUser', { id: userId });
    const pctTxt = (a, b) => a > 0 ? ' (' + (b >= a ? '+' : '') + Math.round((b - a) / a * 1000) / 10 + '%)' : '';
    let b = '<div class="card" style="display:flex;justify-content:space-between;align-items:center"><div><small class="muted">Current salary</small><div style="font-size:18px;font-weight:700">' + esc(j.current.type) + ' ' + rs(j.current.salary) + '</div></div>' +
      (g.user.canEdit ? '<button class="btn sm" id="chg" style="width:auto;padding:9px 14px">Change salary</button>' : '') + '</div>';
    b += j.list.length ? '<div class="tline">' + j.list.map(h => {
      const head = h.monthOnly ? 'Changed for ' + monName(h.effMonth, true) + ' only' : h.first ? 'Starting salary' : (h.to.salary > h.from.salary ? 'Increment' : h.to.salary < h.from.salary ? 'Salary reduced' : 'Salary terms changed');
      const diff = h.first ? '' : (h.to.salary !== h.from.salary ? '<span class="' + (h.to.salary > h.from.salary ? 'up' : 'dn') + '">' + (h.to.salary > h.from.salary ? '+' : '') + rs(h.to.salary - h.from.salary) + pctTxt(h.from.salary, h.to.salary) + '</span>' : '');
      const line = h.first ? esc(h.to.type) + ' ' + rs(h.to.salary) : esc(h.from.type) + ' ' + rs(h.from.salary) + ' → ' + esc(h.to.type) + ' ' + rs(h.to.salary);
      const wop = !h.first && h.from.wop !== h.to.wop ? '<div class="muted" style="font-size:13px">Weekly off: ' + (h.from.wop ? 'Paid' : 'Unpaid') + ' → ' + (h.to.wop ? 'Paid' : 'Unpaid') + '</div>' : '';
      return '<div class="tl-i"><i></i><div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + head + '</b>' + diff + '</div>' +
        '<div style="margin:4px 0">' + line + '</div>' + wop + (h.monthOnly ? '<div class="muted" style="font-size:13px">Other months not affected</div>' : '<div class="muted" style="font-size:13px">Effective from <b>' + monName(h.effMonth, true) + '</b></div>') +
        (h.note && (!h.first || h.monthOnly) ? '<div style="font-size:13px;margin-top:4px">📝 ' + esc(h.note) + '</div>' : '') +
        '<div class="muted" style="font-size:12px;margin-top:4px">By ' + esc(h.by) + ' · ' + esc(String(h.at).slice(0, 16)) + '</div></div></div>';
    }).join('') + '</div>' : emptyState('No salary changes recorded yet');
    page('Salary History', b, { back: true, center: true, sub: g.user.name });
    on('chg', () => go('#/user/' + userId));
  }

  // ================= KYC DOCUMENTS (admins only) =================
  function fileToData(file, maxPx) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onerror = () => rej(new Error('Could not read the file'));
      fr.onload = () => {
        if (!/^image\//.test(file.type)) return res(fr.result);
        const img = new Image();
        img.onerror = () => res(fr.result);
        img.onload = () => {
          const sc = Math.min(1, maxPx / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', 0.82));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  async function renderKyc(userId) {
    if (!isAdmin()) return go('#/home');
    const j = await api('kycList', { userId: userId });
    const g = await api('getUser', { id: userId });
    const kb = n => n > 1048576 ? (Math.round(n / 104857.6) / 10) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
    let b = '<div class="info">' + ic('lock', 16) + ' Only admins can see these documents. They are stored in a private folder in your Google Drive.</div>';
    b += Object.keys(j.types).map(t => {
      const docs = j.list.filter(d => d.type === t);
      return '<div class="sec">' + esc(j.types[t]) + '</div>' + (docs.length ? docs.map(d => '<div class="card kycd"><div class="kyci">' + (/pdf/.test(d.mime) ? 'PDF' : ic('camera', 20)) + '</div><div class="t"><b>' + esc(d.name) + '</b><small>' + kb(d.size) + ' · ' + esc(d.by) + ' · ' + esc(String(d.at).slice(0, 10)) + '</small></div>' +
        '<button class="ib" data-v="' + esc(d.id) + '" title="View">' + ic('search', 18) + '</button><button class="ib" data-x="' + esc(d.id) + '" title="Delete">' + ic('x', 18) + '</button></div>').join('')
        : '<div class="card muted" style="padding:10px 14px;font-size:14px">Not uploaded</div>');
    }).join('');
    b += '<div class="gap"></div><button class="btn" id="up">' + ic('camera', 18) + ' Upload document</button><input type="file" id="upf" class="hidden" accept="image/*,application/pdf">';
    page('KYC Documents', b, { back: true, center: true, sub: g.user.name });
    let type = 'aadhaar';
    on('up', () => {
      modal('<h3>Upload document</h3><label class="f"><span>Document type</span><select id="kt">' + Object.keys(j.types).map(t => '<option value="' + t + '">' + esc(j.types[t]) + '</option>').join('') + '</select></label>' +
        '<div class="muted" style="font-size:13px;margin-bottom:10px">Take a photo or choose a photo / PDF (max 8 MB). Photos are made smaller automatically.</div><button class="btn" id="kgo">Choose file</button><div class="gap"></div><button class="btn ghost" id="kno">Cancel</button>');
      on('kno', closeModal);
      on('kgo', () => { type = $('#kt').value; closeModal(); $('#upf').click(); });
    });
    $('#upf').onchange = async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      if (!/^image\/|application\/pdf/.test(file.type)) return toast('Only photos or PDF files', true);
      if (file.size > 8 * 1048576 && !/^image\//.test(file.type)) return toast('File is too big (max 8 MB)', true);
      try { const data = await fileToData(file, 1800); await api('kycUpload', { userId: userId, docType: type, data: data, fileName: file.name }); toast('Uploaded'); renderKyc(userId); }
      catch (er) { toast(er.message, true); }
    };
    $$('[data-v]').forEach(x => x.onclick = async () => {
      try {
        const r = await api('kycGet', { id: x.dataset.v });
        if (/pdf/.test(r.mime)) {
          const bin = atob(r.data.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          const url = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' }));
          const a = document.createElement('a'); a.href = url; a.download = r.name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        } else modal('<div class="sht2"><b>' + esc(r.name) + '</b><button id="mx">' + ic('x', 20) + '</button></div><img src="' + r.data + '" style="width:100%;border-radius:10px">');
        on('mx', closeModal);
      } catch (er) { toast(er.message, true); }
    });
    $$('[data-x]').forEach(x => x.onclick = () => confirmBox('Delete this document?', 'The file will be moved to the Drive trash.', 'Delete', async () => { await api('kycDelete', { id: x.dataset.x }); toast('Deleted'); renderKyc(userId); }));
  }

  // ================= TEMPLATES: shift / attendance setup / fine rules =================
  const TPL_T = { shift: ['Shift Templates', 'Shift'], att: ['Attendance Templates', 'Attendance template'], fine: ['Fine Rule Templates', 'Fine rule'] };
  const FINE_ACT = [['', 'Manager decides each time'], ['1', '1× salary per late minute'], ['1.5', '1.5× salary per minute'], ['2', '2× salary per minute'], ['fixed', 'Fixed amount (₹)'], ['half', 'Half day salary'], ['full', 'Full day salary']];
  function tplSummary(t, locs) {
    const d = t.data || {};
    if (t.kind === 'shift') return t12(d.start) + ' – ' + t12(d.end);
    if (t.kind === 'att') return (d.selfie && d.geoFree ? 'Selfie punch anywhere (field staff)' : d.selfie ? 'Selfie punch' + (d.locations.length ? ' at ' + d.locations.map(id => (locs.find(l => l.id === id) || {}).name || '').filter(Boolean).join(', ') : ' (no location)') : 'No selfie punch') + ' · ' + (d.breakOn ? 'Break ' + d.breakMin + ' min' : 'No break');
    return ['late', 'early', 'break'].map(k => { const x = d[k] || {}; const n = { late: 'Late', early: 'Early out', break: 'Break' }[k]; if (!x.on) return n + ': off'; return n + ': ' + (x.grace ? x.grace + ' min grace, ' : '') + (x.action ? (FINE_ACT.find(a => a[0] === x.action) || ['', ''])[1].replace(' (₹)', ' ₹' + (x.amount || 0)) + (x.auto ? ' (auto)' : '') : 'manager decides'); }).join(' · ');
  }
  async function renderTemplates(kind) {
    const f = curFirm(); if (!f || !TPL_T[kind]) return go('#/home');
    const j = await api('listTemplates', { firmId: f.id, kind: kind });
    let locs = []; if (kind === 'att') try { locs = (await api('listLocations', {}, true)).locations; } catch (_) { }
    let b = '<div class="info">' + ({ shift: 'Make a shift once (e.g. Morning 9 AM – 6 PM) and give it to many staff. Change the template and everyone on it changes.', att: 'Set selfie punch, allowed locations and break once, and give it to a group of staff.', fine: 'Rules for late arrival, early leaving and long breaks. Give a rule to a group or to one person. Staff without a rule follow the normal setting (manager decides).' }[kind]) + ' Staff not on a template keep their own settings.</div>';
    b += j.list.map(t => '<div class="card tplc" data-id="' + esc(t.id) + '"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px">' + esc(t.name) + '</b>' + (j.canEdit ? '<span class="chev">' + ic('edit', 18) + '</span>' : '') + '</div>' +
      '<div class="muted" style="font-size:13px;margin:4px 0 8px">' + esc(tplSummary(t, locs)) + '</div><div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px"><b>' + t.staff.length + '</b> staff assigned</span>' +
      (j.canEdit ? '<button class="btn ghost sm" data-as="' + esc(t.id) + '" style="width:auto;padding:6px 12px">Assign Staff</button>' : '') + '</div></div>').join('') || emptyState('No templates yet');
    if (j.canEdit) b += '<div style="height:70px"></div><div class="slbar"><button class="btn" id="add">＋ Add New Template</button></div>';
    page(TPL_T[kind][0], b, { back: true, center: true, sub: f.name });
    on('add', () => go('#/tpl/' + kind + '/new'));
    if (!j.canEdit) return;
    $$('.tplc').forEach(c => c.onclick = e => { if (e.target.closest('[data-as]')) return; go('#/tpl/' + kind + '/' + c.dataset.id); });
    $$('[data-as]').forEach(x => x.onclick = () => assignSheet(j.list.find(t => t.id === x.dataset.as), j.staff, kind));
  }
  function assignSheet(t, staff, kind) {
    const col = { shift: 'shiftTpl', att: 'attTpl', fine: 'fineTpl' }[kind];
    modal('<div class="sht2"><b>Assign "' + esc(t.name) + '"</b><button id="mx">' + ic('x', 20) + '</button></div><div class="sbox" style="margin:6px 0"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="aq" placeholder="Search staff"></div>' +
      '<label class="chk"><input type="checkbox" id="aall"> <b>Select all</b></label><div class="aslist">' + staff.map(s => '<label class="chk" data-n="' + esc(s.name.toLowerCase()) + '"><input type="checkbox" class="asc" value="' + esc(s.id) + '"' + (s[col] === t.id ? ' checked' : '') + '> ' + esc(s.name) +
        (s[col] && s[col] !== t.id ? ' <small class="muted">(on another template)</small>' : '') + '</label>').join('') + '</div><div class="gap"></div><button class="btn" id="asv">Save</button>');
    on('mx', closeModal);
    $('#aq').oninput = e => { const q = e.target.value.toLowerCase(); $$('.aslist .chk').forEach(l => l.classList.toggle('hidden', l.dataset.n.indexOf(q) < 0)); };
    $('#aall').onchange = e => $$('.asc').forEach(x => { if (!x.closest('.chk').classList.contains('hidden')) x.checked = e.target.checked; });
    on('asv', async () => { try { await api('assignTemplate', { id: t.id, staff: $$('.asc:checked').map(x => x.value) }); closeModal(); toast('Saved'); route(); } catch (e) { toast(e.message, true); } });
  }
  async function renderTplForm(kind, id) {
    const f = curFirm(); if (!f || !TPL_T[kind] || !isAdmin()) return go('#/home');
    const j = await api('listTemplates', { firmId: f.id, kind: kind });
    const t = id === 'new' ? { id: '', kind: kind, name: '', data: {}, staff: [] } : j.list.find(x => x.id === id);
    if (!t) return go('#/templates/' + kind);
    const d = t.data || {};
    let b = '<div class="card"><label class="f"><span>Template name *</span><input type="text" id="tn" value="' + esc(t.name) + '" placeholder="' + ({ shift: 'e.g. Morning shift', att: 'e.g. Shop staff', fine: 'e.g. Strict rule' }[kind]) + '"></label>';
    if (kind === 'shift') b += '<div class="row2"><label class="f"><span>Shift start</span><input type="time" id="ts" value="' + esc(d.start || '') + '"></label><label class="f"><span>Shift end</span><input type="time" id="te" value="' + esc(d.end || '') + '"></label></div>';
    if (kind === 'att') {
      let locs = []; try { locs = (await api('listLocations', {}, true)).locations.filter(l => l.active || (d.locations || []).indexOf(l.id) >= 0); } catch (_) { }
      b += '<label class="chk"><input type="checkbox" id="tsf"' + (d.selfie ? ' checked' : '') + '> Selfie + location punch in/out (staff app)</label>' +
        '<div id="tlb"><div class="sec">Can punch at</div>' + (locs.length ? locs.map(l => '<label class="chk"><input type="checkbox" class="tlc" value="' + esc(l.id) + '"' + ((d.locations || []).indexOf(l.id) >= 0 ? ' checked' : '') + '> ' + esc(l.name) + ' <small class="muted">(' + l.radius + ' m)</small></label>').join('') : '<div class="muted">No locations added yet.</div>') + '</div>' +
        '<label class="chk" id="tgb"><input type="checkbox" id="tgf"' + (d.geoFree ? ' checked' : '') + '> <span>Field staff – can punch anywhere<br><small class="muted">No approval needed. Selfie, GPS and address are still saved.</small></span></label>' +
        '<label class="chk"><input type="checkbox" id="tbo"' + (d.breakOn ? ' checked' : '') + '> Lunch break in/out</label><label class="f" id="tbb"><span>Allowed break (minutes)</span><input type="number" id="tbm" min="0" value="' + esc(d.breakMin || '') + '"></label>';
    }
    if (kind === 'fine') {
      b += ['late', 'early', 'break'].map(k => {
        const x = d[k] || { on: true, grace: k === 'break' ? 0 : 10 };
        const title = { late: ['Late Entry Rule', 'Fine for staff coming late to work'], early: ['Early Exit Rule', 'Fine for staff leaving before shift end'], break: ['Break Rule', 'Fine for taking more break than allowed'] }[k];
        return '<div class="frule" data-k="' + k + '"><label class="chk" style="border:0"><input type="checkbox" class="fon"' + (x.on ? ' checked' : '') + '> <span><b>' + title[0] + '</b><br><small class="muted">' + title[1] + '</small></span></label>' +
          '<div class="fbody"><div class="row2"><label class="f"><span>Grace (minutes)</span><input type="number" class="fgr" min="0" value="' + esc(x.grace || 0) + '"></label>' +
          '<label class="f"><span>Fine</span><select class="fac">' + FINE_ACT.map(a => '<option value="' + a[0] + '"' + ((x.action || '') === a[0] ? ' selected' : '') + '>' + a[1] + '</option>').join('') + '</select></label></div>' +
          '<label class="f fam"><span>Fixed fine (₹)</span><input type="number" class="famt" min="0" value="' + esc(x.amount || '') + '"></label>' +
          '<label class="chk fau"><input type="checkbox" class="fauto"' + (x.auto ? ' checked' : '') + '> Apply automatically (no manager approval)</label></div></div>';
      }).join('');
    }
    b += '</div><div class="sec">Staff on this template</div><div class="card"><label class="chk"><input type="checkbox" id="aall"> <b>Select all</b></label>' +
      j.staff.map(s => { const col = { shift: 'shiftTpl', att: 'attTpl', fine: 'fineTpl' }[kind]; return '<label class="chk"><input type="checkbox" class="asc" value="' + esc(s.id) + '"' + (t.staff.indexOf(s.id) >= 0 ? ' checked' : '') + '> ' + esc(s.name) + (s[col] && s[col] !== t.id ? ' <small class="muted">(on another template)</small>' : '') + '</label>'; }).join('') + '</div>' +
      '<button class="btn" id="tsv">Save Template</button>' + (t.id ? '<div class="gap"></div><button class="btn warn" id="tdl">Delete template</button>' : '');
    page(t.id ? 'Edit ' + TPL_T[kind][1] : 'New ' + TPL_T[kind][1], b, { back: true, center: true });
    const sync = () => {
      if (kind === 'att') { $('#tlb').classList.toggle('hidden', !$('#tsf').checked); $('#tgb').classList.toggle('hidden', !$('#tsf').checked); $('#tbb').classList.toggle('hidden', !$('#tbo').checked); }
      if (kind === 'fine') $$('.frule').forEach(r => { const on2 = $('.fon', r).checked, ac = $('.fac', r).value; $('.fbody', r).classList.toggle('hidden', !on2); $('.fam', r).classList.toggle('hidden', ac !== 'fixed'); $('.fau', r).classList.toggle('hidden', !ac); });
    };
    $$('input,select', app).forEach(x => x.addEventListener('change', sync)); sync();
    $('#aall').onchange = e => $$('.asc').forEach(x => x.checked = e.target.checked);
    on('tsv', async () => {
      let data = {};
      if (kind === 'shift') data = { start: val('ts'), end: val('te') };
      if (kind === 'att') data = { selfie: $('#tsf').checked, locations: $$('.tlc:checked').map(x => x.value), geoFree: $('#tsf').checked && $('#tgf').checked, breakOn: $('#tbo').checked, breakMin: val('tbm') };
      if (kind === 'fine') $$('.frule').forEach(r => { data[r.dataset.k] = { on: $('.fon', r).checked, grace: $('.fgr', r).value, action: $('.fac', r).value, amount: $('.famt', r).value, auto: $('.fauto', r).checked }; });
      try { await api('saveTemplate', { tpl: { id: t.id, kind: kind, firmId: f.id, name: val('tn'), data: data, staff: $$('.asc:checked').map(x => x.value) } }); toast('Template saved'); history.back(); }
      catch (e) { toast(e.message, true); }
    });
    on('tdl', () => confirmBox('Delete "' + t.name + '"?', 'Staff on this template keep its settings as their own.', 'Delete', async () => { await api('deleteTemplate', { id: t.id }); toast('Deleted'); history.back(); }));
  }

  // ================= HOLIDAYS =================
  // ---- holiday decision (working day / paid holiday for chosen pay types) ----
  const HOL_T = [['all', 'All staff'], ['monthly', 'Monthly salary staff'], ['daily', 'Daily wage staff'], ['hourly', 'Hourly staff']];
  function holWho(h) { return h.payTypes.indexOf('all') >= 0 ? 'all staff' : h.payTypes.map(t => ({ monthly: 'Monthly', daily: 'Daily', hourly: 'Hourly' }[t])).join(', ') + ' staff'; }
  function holStatus(h) {
    if (h.status === 'decide') return '<span class="hst dec">Decide</span>';
    if (h.status === 'working') return '<span class="hst wrk">Working day</span>';
    return '<span class="hst pd">Paid – ' + esc(holWho(h)) + '</span>';
  }
  function holBanner(h) {
    const btn = h.canDecide ? ' <button class="btn sm" data-hdec="' + esc(h.id) + '" style="width:auto;padding:5px 12px;margin-left:6px">' + (h.status === 'decide' ? 'Decide' : 'Change') + '</button>' : '';
    if (h.status === 'decide') return '<div class="holban dec">🗓️ <b>' + esc(h.name) + '</b> – not decided yet, so it counts as a <b>working day</b>.' + btn + '</div>';
    if (h.status === 'working') return '<div class="holban wrk">🗓️ ' + esc(h.name) + ' – <b>working day</b>' + btn + '</div>';
    return '<div class="holban">🎉 Holiday: <b>' + esc(h.name) + '</b> – paid for ' + esc(holWho(h)) + '. Those who work get an extra day\'s pay.' + btn + '</div>';
  }
  document.addEventListener('click', e => { const x = e.target.closest && e.target.closest('[data-hdec]'); if (!x) return; e.preventDefault(); holDecide(x.dataset.hdec); });
  async function holDecide(id, h) {
    if (!h) { const f = curFirm(); const j = await api('listHolidays', { firmId: f.id, year: S.holYear || todayStr().slice(0, 4) }); h = j.list.find(x => x.id === id); if (!h) { const j2 = await api('listHolidays', { firmId: f.id, year: String(Number(todayStr().slice(0, 4)) + 1) }); h = j2.list.find(x => x.id === id); } }
    if (!h) return toast('Holiday not found', true);
    const p = h.date.split('-').map(Number);
    const cur = h.status === 'paid' ? h.payTypes : ['all'];
    modal('<h3>' + esc(h.name) + '</h3><div class="muted" style="margin-bottom:12px">' + p[2] + ' ' + MN[p[1] - 1] + ' ' + p[0] + ' · ' + DAYS[new Date(p[0], p[1] - 1, p[2]).getDay()] + '</div>' +
      '<div class="hchoice"><button data-c="working" class="' + (h.status === 'working' ? 'on' : '') + '"><b>💼 Working day</b><small>Normal day – staff must come</small></button>' +
      '<button data-c="paid" class="' + (h.status === 'paid' ? 'on' : '') + '"><b>🎉 Paid holiday</b><small>Shop closed – staff get paid</small></button></div>' +
      '<div id="hwho" class="' + (h.status === 'paid' ? '' : 'hidden') + '"><div class="sec" style="margin-top:6px">Paid holiday for</div>' +
      HOL_T.map(t => '<label class="chk"><input type="checkbox" class="hwt" value="' + t[0] + '"' + (cur.indexOf(t[0]) >= 0 || (t[0] !== 'all' && cur.indexOf('all') >= 0) ? ' checked' : '') + '> ' + t[1] + '</label>').join('') +
      '<div class="muted" style="font-size:13px;margin:6px 0">Staff not included get <b>Holiday – unpaid</b> if they stay home (not counted as absent). Anyone included who works gets an extra day\'s pay.</div></div>' +
      '<div class="gap"></div><button class="btn" id="hsv"' + (h.status === 'decide' ? ' disabled' : '') + '>Save</button><div class="gap"></div><button class="btn ghost" id="hcx">Cancel</button>');
    let choice = h.status === 'decide' ? '' : h.status;
    $$('.hchoice [data-c]').forEach(x => x.onclick = () => { choice = x.dataset.c; $$('.hchoice [data-c]').forEach(y => y.classList.toggle('on', y === x)); $('#hwho').classList.toggle('hidden', choice !== 'paid'); $('#hsv').disabled = false; });
    const all = $('.hwt[value=all]');
    all.onchange = () => $$('.hwt').forEach(x => { if (x !== all) x.checked = all.checked; });
    $$('.hwt').forEach(x => { if (x !== all) x.onchange = () => { all.checked = $$('.hwt').filter(y => y !== all).every(y => y.checked); }; });
    on('hcx', closeModal);
    on('hsv', async () => {
      const types = all.checked ? ['all'] : $$('.hwt:checked').map(x => x.value).filter(v => v !== 'all');
      try { await api('decideHoliday', { id: h.id, status: choice, payTypes: types }); closeModal(); toast(choice === 'working' ? h.name + ': working day' : h.name + ': paid holiday'); route(); }
      catch (e) { toast(e.message, true); }
    });
  }
  async function renderHolidays() {
    const f = curFirm(); if (!f) return go('#/home');
    S.holYear = S.holYear || todayStr().slice(0, 4);
    const j = await api('listHolidays', { firmId: f.id, year: S.holYear });
    const undecided = j.list.filter(h => h.status === 'decide' && h.date >= todayStr()).length;
    let b = '<div class="info">The main Indian holidays are loaded automatically every month from Google\'s "Holidays in India" calendar. Decide for each one: <b>Working day</b> or <b>Paid holiday</b> (and for which staff). Until decided, it counts as a working day, and you get a reminder from 2 days before.</div>' +
      (j.syncError ? '<div class="err" style="margin-bottom:10px">Holiday list could not load: ' + esc(j.syncError) + (j.canEdit ? '<br><small>Main admin: in Apps Script run <b>authorizeHolidays</b> once and allow.</small>' : '') + '</div>' : '') +
      (undecided ? '<div class="holban dec">' + undecided + ' upcoming holiday' + (undecided > 1 ? 's' : '') + ' still to decide</div>' : '') +
      '<div class="fysel"><button id="yP">' + ic('left') + '</button><span>' + S.holYear + '</span><button id="yN">' + ic('right') + '</button></div>';
    b += j.list.map(h => { const p = h.date.split('-').map(Number); const dd = new Date(p[0], p[1] - 1, p[2]);
      return '<div class="card holc' + (h.canDecide ? ' tap' : '') + '" data-h="' + esc(h.id) + '"><div class="hd"><b>' + p[2] + '</b><small>' + MN[p[1] - 1] + '</small></div><div class="t"><b>' + esc(h.name) + '</b><small>' + DAYS[dd.getDay()] + (h.all ? ' · All businesses' : '') + (h.source === 'google' ? ' · auto' : '') + '</small>' + holStatus(h) + '</div>' +
        (j.canEdit ? '<button class="ib" data-x="' + esc(h.id) + '" title="Remove">' + ic('x', 18) + '</button>' : '') + '</div>'; }).join('') || emptyState('No holidays for ' + S.holYear);
    if (j.canEdit) b += '<div class="muted center" style="font-size:12px;margin:8px 0">' + (j.lastSync ? 'List last loaded ' + esc(String(j.lastSync).slice(0, 16)) : '') + '</div><div style="height:70px"></div><div class="slbar"><button class="btn ghost" id="sync">⟳ Load holidays now</button><button class="btn" id="add">＋ Add Holiday</button></div>';
    page('Holiday List', b, { back: true, center: true, sub: f.name });
    on('yP', () => { S.holYear = String(Number(S.holYear) - 1); renderHolidays(); });
    on('yN', () => { S.holYear = String(Number(S.holYear) + 1); renderHolidays(); });
    $$('.holc.tap').forEach(c => c.onclick = e => { if (e.target.closest('[data-x]')) return; holDecide(c.dataset.h, j.list.find(h => h.id === c.dataset.h)); });
    $$('[data-x]').forEach(x => x.onclick = () => confirmBox('Remove this holiday?', 'Staff marked Paid Leave for it go back to Absent if they did not punch. Holidays loaded automatically will not come back.', 'Remove', async () => { await api('deleteHoliday', { id: x.dataset.x }); toast('Removed'); renderHolidays(); }));
    on('sync', async () => { try { const r = await api('syncHolidays'); toast(r.added ? r.added + ' new holiday entries added' : 'Holiday list is up to date'); renderHolidays(); } catch (e) { toast(e.message, true); renderHolidays(); } });
    on('add', () => {
      modal('<h3>Add holiday</h3><label class="f"><span>Date</span><input type="date" id="hd"></label><label class="f"><span>Holiday name</span><input type="text" id="hn" placeholder="e.g. Chhath Puja"></label>' +
        '<div class="sec">Paid holiday for</div>' + HOL_T.map(t => '<label class="chk"><input type="checkbox" class="nht" value="' + t[0] + '" checked> ' + t[1] + '</label>').join('') +
        (S.me.role === 'mainadmin' ? '<label class="chk"><input type="checkbox" id="hall"> For all businesses</label>' : '') + '<div class="gap"></div><button class="btn" id="hs">Save</button><div class="gap"></div><button class="btn ghost" id="hc">Cancel</button>');
      const all = $('.nht[value=all]');
      all.onchange = () => $$('.nht').forEach(x => { if (x !== all) x.checked = all.checked; });
      $$('.nht').forEach(x => { if (x !== all) x.onchange = () => { all.checked = $$('.nht').filter(y => y !== all).every(y => y.checked); }; });
      on('hc', closeModal);
      on('hs', async () => {
        const types = all.checked ? ['all'] : $$('.nht:checked').map(x => x.value).filter(v => v !== 'all');
        if (!types.length) return toast('Choose who gets the paid holiday', true);
        try { await api('saveHoliday', { firmId: f.id, date: val('hd'), name: val('hn'), payTypes: types, allFirms: $('#hall') ? $('#hall').checked : false }); closeModal(); S.holYear = val('hd').slice(0, 4) || S.holYear; toast('Holiday added'); renderHolidays(); } catch (e) { toast(e.message, true); }
      });
    });
  }


  // ================= SALARY ACCESS LEVELS (like PagarBook) =================
  const SAL_LV = [['all', 'All Months', 'View salary slips for every month, including the current'], ['locked', 'All Locked Months', 'View salary slips only for payroll locked months'],
    ['processed', 'All Processed Months', 'View slips only for months that are locked or fully paid'], ['past', 'All Past Months', 'View salary slips for all past months only'], ['none', 'No Access', 'Staff can\'t see any salary slips']];
  const lvName = v => (SAL_LV.find(x => x[0] === v) || SAL_LV[4])[1];
  function levelSheet(title, cur, fn) {
    modal('<div class="sht2"><b>' + esc(title) + '</b><button id="mx">' + ic('x', 20) + '</button></div>' + SAL_LV.map(l => '<label class="lvopt"><input type="radio" name="lv" value="' + l[0] + '"' + (l[0] === cur ? ' checked' : '') + '><span><b>' + l[1] + '</b><small>' + l[2] + '</small></span></label>').join('') +
      '<div class="row2" style="margin-top:12px"><button class="btn ghost" id="lc">Cancel</button><button class="btn" id="ls">Save</button></div>');
    on('mx', closeModal); on('lc', closeModal);
    on('ls', () => { const x = $('input[name=lv]:checked'); if (!x) return toast('Choose an option', true); closeModal(); fn(x.value); });
  }
  async function renderSalAccess() {
    const f = curFirm(); if (!f) return go('#/home');
    const j = await api('listTeam', { kind: 'staff', firmId: f.id });
    const list = j.users.filter(u => u.active);
    S.saF = S.saF || '';
    let b = '<div class="info">Staff with salary details access can see their salary slips and payment details in their staff app.</div>' +
      '<div class="sbox"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="q" placeholder="Search by staff name"></div>' +
      '<div class="chips">' + [['', 'All Staff']].concat(SAL_LV.map(l => [l[0], l[1]])).map(c => '<button data-f="' + c[0] + '" class="' + (S.saF === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>' +
      '<div class="card" style="padding:4px 14px"><label class="chk"><input type="checkbox" id="sall"> <b>Select All</b></label>' +
      list.filter(u => !S.saF || u.salaryView === S.saF).map(u => '<div class="sarow" data-n="' + esc(u.name.toLowerCase()) + '"><label class="chk" style="border:0;flex:1"><input type="checkbox" class="sac" value="' + esc(u.id) + '"> <span>' + esc(u.name) + '<small class="muted" style="display:block">' + esc({ monthly: 'Monthly', daily: 'Daily', hourly: 'Hourly' }[u.payType] || '') + '</small></span></label>' +
        '<button class="lvbtn" data-u="' + esc(u.id) + '" data-v="' + esc(u.salaryView) + '"' + (u.canEdit ? '' : ' disabled') + '>' + lvName(u.salaryView) + ' ' + ic('down', 14) + '</button></div>').join('') + '</div>' +
      '<div style="height:70px"></div><div class="slbar"><button class="btn" id="bulk" disabled>Set access for selected</button></div>';
    page('Salary Details Access', b, { back: true, center: true, sub: f.name });
    const cnt = () => { const n = $$('.sac:checked').length; $('#bulk').disabled = !n; $('#bulk').textContent = n ? 'Set access for ' + n + ' selected' : 'Set access for selected'; };
    $$('.sac').forEach(x => x.onchange = cnt);
    $('#sall').onchange = e => { $$('.sac').forEach(x => { if (!x.closest('.sarow').classList.contains('hidden')) x.checked = e.target.checked; }); cnt(); };
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.sarow').forEach(r => r.classList.toggle('hidden', r.dataset.n.indexOf(q) < 0)); };
    $$('.chips [data-f]').forEach(x => x.onclick = () => { S.saF = x.dataset.f; renderSalAccess(); });
    const set = async (ids, lv) => { try { const r = await api('setSalaryAccess', { userIds: ids, level: lv }); toast('Saved for ' + ids.length + ' staff'); renderSalAccess(); } catch (e) { toast(e.message, true); } };
    $$('.lvbtn').forEach(x => x.onclick = () => levelSheet('Salary Access – ' + list.find(u => u.id === x.dataset.u).name, x.dataset.v, lv => set([x.dataset.u], lv)));
    on('bulk', () => levelSheet('Salary Access – ' + $$('.sac:checked').length + ' staff', '', lv => set($$('.sac:checked').map(x => x.value), lv)));
  }

  // ================= ATTENDANCE RULES PER BUSINESS (v6.3) =================
  async function renderAttRules() {
    const f = curFirm(); if (!f) return go('#/home');
    const j = await api('getAttRules', { firmId: f.id });
    const r = j.rules, dis = j.canEdit ? '' : ' disabled';
    const dd = x => { const q = String(x).split('-').map(Number); return q[2] + ' ' + MN[q[1] - 1] + ', ' + q[0]; };
    const sw = (id, on, title, sub) => '<label class="chk" style="border:0"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + dis + '> <span><b>' + title + '</b><br><small class="muted">' + sub + '</small></span></label>';
    let b = '<div class="info">These rules apply to every staff member of <b>' + esc(f.name) + '</b>. A change works from today; closed past days and locked months stay as they are.</div>' +
      '<div class="frule">' + sw('rhd', r.hd, 'Half-day rule', 'ON: punch in + out needed, Half Day if worked less than the hours below.<br>OFF: a single punch-in marks Present (punch-out optional).') +
      '<div class="fbody" id="bhd"><label class="f"><span>Half day if worked less than (hours)</span><input type="number" step="0.25" min="0.25" max="12" id="rhh" value="' + esc(r.hdHours) + '"' + dis + '></label></div></div>' +
      '<div class="frule">' + sw('rlt', r.late, 'Late-coming fine', 'Fine when staff punch in after shift start + grace.') +
      '<div class="fbody" id="blt"><label class="f"><span>Late grace (minutes)</span><input type="number" min="0" max="180" id="rlg" value="' + esc(r.lateGrace) + '"' + dis + '></label></div></div>' +
      '<div class="frule">' + sw('rer', r.early, 'Early-out fine', 'Fine when staff punch out before shift end − grace.') +
      '<div class="fbody" id="ber"><label class="f"><span>Early-out grace (minutes)</span><input type="number" min="0" max="180" id="reg" value="' + esc(r.earlyGrace) + '"' + dis + '></label></div></div>' +
      '<small class="muted">When a fine is OFF here, no such fine is made for this business – even for staff on a Fine Rule Template. When it is ON, staff on a Fine Rule Template follow their template\'s grace and fine.</small><div class="gap"></div>' +
      (j.canEdit ? '<button class="btn" id="rsv">Save rules</button>' : '<div class="muted center">Only admins, or managers who can mark attendance, can change these rules.</div>');
    if (j.history.length > 1) b += '<div class="sec">Changes</div>' + j.history.filter(h => h.by !== 'Before v6.3').map(h => '<div class="log"><b>From ' + esc(dd(h.from)) + '</b> · Half day ' + (h.hd ? h.hdHours + ' h' : 'OFF') + ' · Late ' + (h.late ? h.lateGrace + ' min' : 'OFF') + ' · Early-out ' + (h.early ? h.earlyGrace + ' min' : 'OFF') + '<br><span class="muted">By ' + esc(h.by) + ' on ' + esc(h.at) + '</span></div>').join('');
    page('Attendance rules', b, { back: true, center: true, sub: f.name });
    const sync = () => { $('#bhd').classList.toggle('hidden', !$('#rhd').checked); $('#blt').classList.toggle('hidden', !$('#rlt').checked); $('#ber').classList.toggle('hidden', !$('#rer').checked); };
    ['rhd', 'rlt', 'rer'].forEach(i => $('#' + i).addEventListener('change', sync)); sync();
    on('rsv', async () => {
      const d = { hd: $('#rhd').checked, hdHours: val('rhh'), late: $('#rlt').checked, lateGrace: val('rlg'), early: $('#rer').checked, earlyGrace: val('reg') };
      try { await api('saveAttRules', { firmId: f.id, rules: d }); toast('Rules saved for ' + f.name); renderAttRules(); } catch (e) { toast(e.message, true); }
    });
  }

  // ================= PUNCH LOCATION (field staff) =================
  async function renderPunchLoc() {
    const f = curFirm(); if (!f) return go('#/home');
    const j = await api('listTeam', { kind: 'staff', firmId: f.id });
    const list = j.users.filter(u => u.active && u.selfie);
    let tpls = {}; try { (await api('listTemplates', { firmId: f.id, kind: 'att' }, true)).list.forEach(t => tpls[t.id] = t.name); } catch (_) { }
    S.plF = S.plF || '';
    const nm = v => v ? 'Anywhere' : 'Allowed locations';
    let b = '<div class="info"><b>Anywhere (field staff)</b>: punch from any place without approval – selfie, GPS and address are still saved and GPS must be on. <b>Allowed locations</b>: punching outside goes to the manager for approval.</div>' +
      '<div class="sbox"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="q" placeholder="Search by staff name"></div>' +
      '<div class="chips">' + [['', 'All Staff'], ['N', 'Allowed locations'], ['Y', 'Anywhere']].map(c => '<button data-f="' + c[0] + '" class="' + (S.plF === c[0] ? 'on' : '') + '">' + c[1] + '</button>').join('') + '</div>' +
      '<div class="card" style="padding:4px 14px"><label class="chk"><input type="checkbox" id="sall"> <b>Select All</b></label>' +
      (list.length ? '' : '<div class="muted" style="padding:10px 0">No staff with selfie punch.</div>') +
      list.filter(u => !S.plF || (S.plF === 'Y') === !!u.geoFree).map(u => {
        const tp = u.attTpl && tpls[u.attTpl];
        return '<div class="sarow" data-n="' + esc(u.name.toLowerCase()) + '"><label class="chk" style="border:0;flex:1"><input type="checkbox" class="sac" value="' + esc(u.id) + '"' + (tp || !u.canEdit ? ' disabled' : '') + '> <span>' + esc(u.name) +
          (tp ? '<small class="muted" style="display:block">Set by template: ' + esc(tp) + '</small>' : '') + '</span></label>' +
          '<button class="lvbtn" data-u="' + esc(u.id) + '" data-v="' + (u.geoFree ? 'Y' : '') + '"' + (u.canEdit && !tp ? '' : ' disabled') + '>' + nm(u.geoFree) + ' ' + ic('down', 14) + '</button></div>';
      }).join('') + '</div>' +
      '<div style="height:70px"></div><div class="slbar"><button class="btn" id="bulk" disabled>Set for selected</button></div>';
    page('Punch Location', b, { back: true, center: true, sub: f.name });
    const cnt = () => { const n = $$('.sac:checked').length; $('#bulk').disabled = !n; $('#bulk').textContent = n ? 'Set for ' + n + ' selected' : 'Set for selected'; };
    $$('.sac').forEach(x => x.onchange = cnt);
    $('#sall').onchange = e => { $$('.sac').forEach(x => { if (!x.disabled && !x.closest('.sarow').classList.contains('hidden')) x.checked = e.target.checked; }); cnt(); };
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.sarow').forEach(r => r.classList.toggle('hidden', r.dataset.n.indexOf(q) < 0)); };
    $$('.chips [data-f]').forEach(x => x.onclick = () => { S.plF = x.dataset.f; renderPunchLoc(); });
    const sheet = (title, cur, fn) => {
      modal('<div class="sht2"><b>' + esc(title) + '</b><button id="mx">' + ic('x', 20) + '</button></div>' +
        [['', 'Only at allowed locations', 'Punching outside goes to the manager for approval'], ['Y', 'Anywhere (field staff)', 'No approval. Selfie, GPS and address are saved. GPS must be on.']].map(l => '<label class="lvopt"><input type="radio" name="lv" value="' + l[0] + '"' + (l[0] === cur ? ' checked' : '') + '><span><b>' + l[1] + '</b><small>' + l[2] + '</small></span></label>').join('') +
        '<div class="row2" style="margin-top:12px"><button class="btn ghost" id="lc">Cancel</button><button class="btn" id="ls">Save</button></div>');
      on('mx', closeModal); on('lc', closeModal);
      on('ls', () => { const x = $('input[name=lv]:checked'); if (!x) return toast('Choose an option', true); closeModal(); fn(x.value === 'Y'); });
    };
    const set = async (ids, v) => { try { const r = await api('setGeoFree', { userIds: ids, value: v }); toast('Saved for ' + r.changed + ' staff' + (r.skipped ? ' (' + r.skipped + ' on a template – change the template)' : '')); renderPunchLoc(); } catch (e) { toast(e.message, true); } };
    $$('.lvbtn').forEach(x => x.onclick = () => sheet('Punch Location – ' + list.find(u => u.id === x.dataset.u).name, x.dataset.v, v => set([x.dataset.u], v)));
    on('bulk', () => sheet('Punch Location – ' + $$('.sac:checked').length + ' staff', null, v => set($$('.sac:checked').map(x => x.value), v)));
  }

  // ================= STAFF APP USAGE =================
  async function renderUsage() {
    const f = curFirm(); if (!f) return go('#/home');
    const j = await api('appUsage', { firmId: f.id });
    const link = location.origin + location.pathname.replace(/index\.html$/, '');
    const msg = n => 'Hello ' + n + ', please install the ' + APP + ' app for attendance and salary: ' + link + '\nLogin with your mobile number. First password: 12345 (you will set your own).';
    const pct = j.total ? Math.round(j.using / j.total * 100) : 0;
    let b = '<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:18px">' + j.using + ' / ' + j.total + ' staff using app</b><span class="muted">' + pct + '%</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div><button class="btn ghost" id="shA" style="margin-top:12px">' + ic('share', 18) + ' Share staff app link</button></div>';
    const no = j.list.filter(x => !x.using), yes = j.list.filter(x => x.using);
    if (no.length) b += '<div class="sec">Not using yet (' + no.length + ')</div>' + no.map(x => '<div class="li" style="cursor:default">' + avatar(x.name) + '<div class="t"><b>' + esc(x.name) + '</b><small>' + esc(x.mobile) + '</small></div><a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/91' + esc(x.mobile) + '?text=' + encodeURIComponent(msg(x.name.split(' ')[0])) + '">Invite</a></div>').join('');
    if (j.noMobile && j.noMobile.length) b += '<div class="sec">No mobile – attendance by manager or kiosk (' + j.noMobile.length + ')</div><div class="card muted" style="font-size:14px">' + j.noMobile.map(x => esc(x.name)).join(', ') + '</div>';
    if (yes.length) b += '<div class="sec">Using app (' + yes.length + ')</div>' + yes.map(x => '<div class="li" style="cursor:default">' + avatar(x.name) + '<div class="t"><b>' + esc(x.name) + '</b><small>' + (x.lastSeen ? 'Last opened ' + new Date(x.lastSeen).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Logged in') + (x.push ? ' · 🔔' : '') + '</small></div></div>').join('');
    page('Staff App Usage', b, { back: true, center: true, sub: f.name });
    on('shA', async () => { const t = msg('everyone').replace('Hello everyone, please', 'Please'); try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Link copied'); } } catch (_) { } });
  }

  // ================= MESSAGES (broadcast by app notification) =================
  async function renderMessages() {
    const j = await api('listMessages');
    let b = '';
    if (j.canSend) b += '<button class="btn" id="nw">' + ic('send', 18) + ' New message to staff</button><div class="gap"></div>';
    b += j.list.map(m => '<div class="card msgc"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(m.title) + '</b><small class="muted">' + esc(String(m.at).slice(0, 16)) + '</small></div><div style="margin:6px 0;white-space:pre-wrap">' + esc(m.text) + '</div>' +
      '<small class="muted">From ' + esc(m.by) + (m.firms ? ' · ' + esc(m.firms) + ' · ' + m.count + ' staff' : '') + '</small></div>').join('') || emptyState('No messages yet');
    page('Messages', b, { back: !isStaffOnly(), center: true });
    on('nw', () => {
      const fs = firmList().filter(x => x.active);
      modal('<h3>New message</h3><label class="f"><span>Title</span><input type="text" id="mt" maxlength="60" placeholder="e.g. Shop closed on Sunday"></label><label class="f"><span>Message</span><textarea id="mm" rows="4" maxlength="500"></textarea></label>' +
        '<div class="sec" style="margin-top:4px">Send to staff of</div>' + fs.map(x => '<label class="chk"><input type="checkbox" class="mf" value="' + esc(x.id) + '"' + (curFirm() && x.id === curFirm().id ? ' checked' : '') + '> ' + esc(x.name) + '</label>').join('') +
        '<div class="muted" style="font-size:13px;margin:8px 0">Sent as an app notification. Staff who have not turned on notifications will still see it under Messages in their app.</div><button class="btn" id="ms">Send</button><div class="gap"></div><button class="btn ghost" id="mc">Cancel</button>');
      on('mc', closeModal);
      on('ms', async () => { try { const r = await api('sendBroadcast', { firmIds: $$('.mf:checked').map(x => x.value), title: val('mt'), text: $('#mm').value }); closeModal(); toast('Sent to ' + r.staff + ' staff (' + r.pushed + ' got a notification)'); renderMessages(); } catch (e) { toast(e.message, true); } });
    });
  }

  // ================= BACKUPS (main admin) =================
  async function renderBackups() {
    if (S.me.role !== 'mainadmin') return go('#/home');
    const j = await api('listBackups');
    let b = '<div class="info">A copy of all StaffBook data is saved every Sunday night in your Google Drive folder "' + esc(APP) + ' Backups". The last ' + j.keep + ' copies are kept; older ones go to the Drive trash.</div>' +
      '<button class="btn" id="bk">' + ic('layers', 18) + ' Make a backup now</button><div class="gap"></div>' +
      '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(j.folderUrl) + '">Open backup folder in Drive</a><div class="sec">Backups</div>';
    b += j.list.map(x => '<a class="li" target="_blank" rel="noopener" href="' + esc(x.url) + '" style="text-decoration:none;color:inherit"><div class="av">' + ic('layers', 18) + '</div><div class="t"><b>' + esc(x.at) + '</b><small>' + esc(x.name) + '</small></div>' + ic('right', 18) + '</a>').join('') || emptyState('No backups yet');
    page('Backups', b, { back: true, center: true });
    on('bk', async () => { try { await api('backupNow'); toast('Backup saved in Google Drive'); renderBackups(); } catch (e) { toast(e.message, true); } });
  }

  // ================= ACTIVITY LOG (admins) =================
  async function renderActivity() {
    if (!isAdmin()) return go('#/home');
    const st = S.act || (S.act = { from: addDaysStr(todayStr(), -6), to: todayStr(), kind: '', firm: curFirm() ? curFirm().id : '' });
    const j = await api('auditLog', { from: st.from, to: st.to, kind: st.kind, firmId: st.firm });
    const K = [['', 'All'], ['att', 'Attendance'], ['pay', 'Salary & payments'], ['staff', 'Staff'], ['login', 'Logins']];
    let b = '<div class="row2"><label class="f"><span>From</span><input type="date" id="af" value="' + st.from + '" max="' + todayStr() + '"></label><label class="f"><span>To</span><input type="date" id="at" value="' + st.to + '" max="' + todayStr() + '"></label></div>' +
      '<label class="f"><span>Business</span><select id="afm"><option value="">All businesses</option>' + firmList().map(f => '<option value="' + esc(f.id) + '"' + (f.id === st.firm ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') + '</select></label>' +
      '<div class="chips">' + K.map(k => '<button data-k="' + k[0] + '" class="' + (st.kind === k[0] ? 'on' : '') + '">' + k[1] + '</button>').join('') + '</div>' +
      '<div class="sbox"><span class="sic">' + ic('search', 18) + '</span><input type="text" id="aq" placeholder="Search name or action"></div>';
    let day = '';
    b += j.list.map(e => {
      const d = String(e.ts).slice(0, 10);
      const head = d !== day ? '<div class="sec">' + niceDate(d) + '</div>' : ''; day = d;
      return head + '<div class="card actr" data-n="' + esc((e.text + ' ' + e.who + ' ' + e.by).toLowerCase()) + '"><div style="display:flex;justify-content:space-between;gap:8px"><b>' + esc(e.who || e.by) + '</b><small class="muted">' + esc(String(e.ts).slice(11, 16)) + '</small></div>' +
        '<div style="margin:3px 0">' + esc(e.text) + (e.date ? ' <span class="muted">(' + esc(niceDate(e.date)) + ')</span>' : '') + '</div><small class="muted">By ' + esc(e.by) + '</small></div>';
    }).join('') || emptyState('Nothing recorded in these dates');
    if (j.more) b += '<div class="muted center" style="margin:10px 0">Showing the latest 400 – choose fewer days to see older ones.</div>';
    page('Activity Log', b, { back: true, center: true });
    const re = () => { st.from = val('af') || st.from; st.to = val('at') || st.to; st.firm = $('#afm').value; renderActivity(); };
    ['af', 'at', 'afm'].forEach(i => $('#' + i).onchange = re);
    $$('.chips [data-k]').forEach(x => x.onclick = () => { st.kind = x.dataset.k; renderActivity(); });
    $('#aq').oninput = e => { const q = e.target.value.toLowerCase(); $$('.actr').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
  }
  function addDaysStr(d, n) { const p = d.split('-').map(Number); const x = new Date(p[0], p[1] - 1, p[2] + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }

  // ================= MONTH-END PAYOUT SHEET =================
  async function renderPayout() {
    const f = curFirm(); if (!f || !hasPerm('pay_view')) return go('#/home');
    if (!S.poMonth) { const p = todayStr().slice(0, 7).split('-').map(Number); S.poMonth = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1); }
    const j = await api('payoutSheet', { firmId: f.id, month: S.poMonth });
    const cm = todayStr().slice(0, 7);
    const T = j.totals;
    let b = '<div class="fysel"><button id="mP">' + ic('left') + '</button><span>' + monName(j.month, true) + (j.locked ? ' 🔒' : '') + '</span><button id="mN"' + (j.month >= cm ? ' disabled' : '') + '>' + ic('right') + '</button></div>' +
      '<div class="pogrid"><div><small>Earnings</small><b>' + rs(T.earned) + '</b></div><div><small>Deductions</small><b>' + rs(T.deductions) + '</b></div><div><small>Paid</small><b>' + rs(T.paid) + '</b></div><div class="hl"><small>To pay</small><b>' + rs(T.balance) + '</b></div></div>' +
      '<div class="row2" style="margin-bottom:10px"><button class="btn ghost" id="xl">' + ic('download', 18) + ' Excel</button>' + (j.canPay ? '<button class="btn" id="pay" disabled>Pay selected</button>' : '<span></span>') + '</div>' +
      '<div class="card" style="padding:4px 12px">' + (j.canPay ? '<label class="chk"><input type="checkbox" id="pall"> <b>Select all with balance</b></label>' : '') +
      j.list.map(x => '<div class="porow"><label class="chk" style="border:0;flex:1;min-width:0">' + (j.canPay ? '<input type="checkbox" class="pc" value="' + esc(x.id) + '"' + (x.balance > 0 ? '' : ' disabled') + '> ' : '') +
        '<span style="min-width:0"><b>' + esc(x.name) + '</b><small class="muted" style="display:block">' + x.days + ' days · earned ' + rs(x.earned) + (x.deductions ? ' · ded ' + rs(x.deductions) : '') + (x.paid ? ' · paid ' + rs(x.paid) : '') + '</small></span></label>' +
        (j.canPay && x.balance > 0 ? '<input type="number" class="pa" data-u="' + esc(x.id) + '" value="' + x.balance + '" min="0" step="any">' : '<b class="' + (x.balance > 0 ? 'red' : 'green') + '" style="white-space:nowrap">' + amt(x.balance) + '</b>') + '</div>').join('') + '</div>' +
      (j.list.length ? '' : emptyState('No staff')) + '<div class="muted" style="font-size:13px;margin:8px 2px">"To pay" = previous balance + this month\'s earnings − deductions − payments already made.</div>';
    page('Payout Sheet', b, { back: true, center: true, sub: f.name });
    on('mP', () => { const p = S.poMonth.split('-').map(Number); S.poMonth = p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + pad(p[1] - 1); renderPayout(); });
    on('mN', () => { const p = S.poMonth.split('-').map(Number); S.poMonth = p[1] === 12 ? (p[0] + 1) + '-01' : p[0] + '-' + pad(p[1] + 1); renderPayout(); });
    const sel = () => $$('.pc:checked').map(x => ({ userId: x.value, amount: Number(($('.pa[data-u="' + x.value + '"]') || {}).value || 0) })).filter(x => x.amount > 0);
    const cnt = () => { const s2 = sel(); const t = s2.reduce((a, x) => a + x.amount, 0); if ($('#pay')) { $('#pay').disabled = !s2.length; $('#pay').textContent = s2.length ? 'Pay ' + s2.length + ' · ' + rs(t) : 'Pay selected'; } };
    $$('.pc').forEach(x => x.onchange = cnt); $$('.pa').forEach(x => x.oninput = cnt);
    if ($('#pall')) $('#pall').onchange = e => { $$('.pc').forEach(x => { if (!x.disabled) x.checked = e.target.checked; }); cnt(); };
    on('pay', () => {
      const items = sel(); const tot = items.reduce((a, x) => a + x.amount, 0);
      modal('<h3>Pay ' + items.length + ' staff · ' + rs(tot) + '</h3><label class="f"><span>Payment mode</span><select id="pm"><option value="cash">Cash</option><option value="upi">UPI</option></select></label>' +
        '<label class="f"><span>Payment date</span><input type="date" id="pd" value="' + todayStr() + '" max="' + todayStr() + '"></label><label class="f"><span>Note</span><input type="text" id="pn" value="Salary ' + monName(j.month) + '"></label>' +
        '<button class="btn" id="py">Mark as paid</button><div class="gap"></div><button class="btn ghost" id="pc2">Cancel</button>');
      on('pc2', closeModal);
      on('py', async () => { try { const r = await api('bulkPay', { firmId: f.id, items: items, mode: $('#pm').value, date: val('pd'), note: val('pn') }); closeModal(); toast('Paid ' + r.count + ' staff · ' + rs(r.total)); renderPayout(); } catch (e) { toast(e.message, true); } });
    });
    on('xl', async () => {
      try {
        await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
        const rows = [['Payout sheet – ' + f.name + ' – ' + monName(j.month, true)], [], ['Name', 'Mobile', 'Pay type', 'Payable days', 'Earnings', 'Deductions', 'Net for month', 'Previous balance', 'Paid', 'To pay']]
          .concat(j.list.map(x => [x.name, x.mobile, x.payType, x.days, x.earned, x.deductions, x.net, x.opening, x.paid, x.balance]))
          .concat([[], ['Total', '', '', '', T.earned, T.deductions, T.net, '', T.paid, T.balance]]);
        const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 9 }, { wch: 8 }, { wch: 11 }, { wch: 11 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 11 }];
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Payout');
        XLSX.writeFile(wb, 'Payout-' + f.name.replace(/[^A-Za-z0-9]+/g, '-') + '-' + j.month + '.xlsx');
      } catch (e) { toast(e.message, true); }
    });
  }

  // ================= IMPORT STAFF FROM EXCEL =================
  const IMP_COLS = [
    ['name', 'Name', 'Shahzaad'], ['mobile', 'Mobile', '7717748326'], ['payType', 'Salary Type', 'Monthly'], ['salary', 'Salary', 15000],
    ['weekOff', 'Weekly Off', 'Sun'], ['weekOffPaid', 'Weekly Off Paid', 'Yes'], ['shiftStart', 'Shift Start', '10:00 AM'], ['shiftEnd', 'Shift End', '8:00 PM'],
    ['joinDate', 'Joining Date', '01-04-2025'], ['breakMin', 'Break Minutes', 30], ['selfie', 'Selfie Punch', 'Yes'], ['salaryView', 'Can See Salary', 'Yes'], ['business', 'Business', '']];
  const IMP_ALIAS = { name: ['name', 'staff name', 'employee name', 'naam'], mobile: ['mobile', 'mobile number', 'phone', 'phone no', 'phone number', 'contact'],
    payType: ['salary type', 'pay type', 'staff type', 'type'], salary: ['salary', 'salary amount', 'monthly salary', 'wage', 'rate', 'amount'],
    weekOff: ['weekly off', 'week off', 'weekoff', 'holiday'], weekOffPaid: ['weekly off paid', 'week off paid', 'paid weekly off'],
    shiftStart: ['shift start', 'in time', 'start time', 'shift in'], shiftEnd: ['shift end', 'out time', 'end time', 'shift out'],
    joinDate: ['joining date', 'date of joining', 'doj', 'join date'], breakMin: ['break minutes', 'break', 'break time', 'lunch break'],
    selfie: ['selfie punch', 'selfie', 'selfie attendance'], salaryView: ['can see salary', 'salary view', 'show salary'], business: ['business', 'firm', 'company'] };
  async function impTemplate() {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const ws = XLSX.utils.aoa_to_sheet([IMP_COLS.map(c => c[1]), IMP_COLS.map(c => c[2]), ['Raju', '9876543210', 'Daily', 400, 'Sun, Sat', 'No', '9:00 AM', '6:00 PM', '15-06-2024', 0, 'No', 'No', '']]);
    ws['!cols'] = IMP_COLS.map(c => ({ wch: Math.max(12, c[1].length + 2) }));
    const help = XLSX.utils.aoa_to_sheet([['How to fill (delete the 2 example rows first)'], [''],
      ['Name', 'Required'], ['Mobile', '10 digits. Leave empty for staff who have no phone (they cannot log in; attendance by manager or kiosk)'], ['Salary Type', 'Monthly / Daily / Hourly (empty = Monthly)'],
      ['Salary', 'Required – monthly salary, daily wage or hourly rate'], ['Weekly Off', 'Day names, e.g. Sun   or   Sun, Sat   (empty = no weekly off)'],
      ['Weekly Off Paid', 'Yes / No (empty = Yes)'], ['Shift Start / Shift End', 'e.g. 10:00 AM and 8:00 PM (empty = no fixed shift)'],
      ['Joining Date', 'DD-MM-YYYY (optional)'], ['Break Minutes', 'Allowed break, e.g. 30 (0 or empty = no break)'],
      ['Selfie Punch', 'Yes / No (empty = Yes). Yes = staff can punch with selfie at your geo locations'],
      ['Can See Salary', 'Yes / No (empty = Yes)'], ['Business', 'Optional – exact business name. Empty = the business chosen in the app']]);
    help['!cols'] = [{ wch: 24 }, { wch: 80 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Staff'); XLSX.utils.book_append_sheet(wb, help, 'How to fill');
    XLSX.writeFile(wb, 'StaffBook-staff-import.xlsx');
  }
  async function impRead(file) {
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const wb = XLSX.read(await file.arrayBuffer());
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
    let hi = aoa.findIndex(r => r.some(c => /name/i.test(String(c))) && r.some(c => /mobile|phone/i.test(String(c))));
    if (hi < 0) throw new Error('Could not find the heading row. The sheet needs at least "Name" and "Mobile" columns.');
    const head = aoa[hi].map(c => String(c).trim().toLowerCase().replace(/\s*\*$/, '').replace(/\s*\(.*\)$/, ''));
    const map = {};
    Object.keys(IMP_ALIAS).forEach(k => { const i = head.findIndex(h => IMP_ALIAS[k].indexOf(h) >= 0); if (i >= 0) map[k] = i; });
    if (map.name === undefined || map.mobile === undefined) throw new Error('"Name" and "Mobile" columns are required.');
    const rows = aoa.slice(hi + 1).filter(r => r.some(c => String(c).trim() !== '')).map(r => { const o = {}; Object.keys(map).forEach(k => o[k] = r[map[k]]); return o; });
    return { rows: rows, cols: Object.keys(map).length };
  }
  async function renderImport() {
    const f = curFirm();
    if (!f || (!isAdmin() && !hasPerm('staff_add'))) return go('#/home');
    const st = S.imp || (S.imp = { rows: null, res: null, firm: f.id });
    let b = '<div class="info">Add all your staff in one go.<br>1. Download the StaffBook Excel template.<br>2. Fill one row per staff (copy name, mobile and salary from PagarBook). Mobile can be left empty for staff who have no phone.<br>3. Upload it, check the preview, then tap <b>Add staff</b>.</div>' +
      '<button class="btn ghost" id="tpl">' + ic('download', 18) + ' Download Excel template</button><div class="gap"></div>' +
      '<label class="f"><span>Add to business (unless the sheet has a Business column)</span><select id="ifirm">' + firmList().filter(x => x.active).map(x => '<option value="' + esc(x.id) + '"' + (x.id === st.firm ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' +
      '<button class="btn" id="up">' + ic('layers', 18) + ' Upload filled Excel</button><input type="file" id="upf" accept=".xlsx,.xls,.csv" class="hidden"><div class="gap"></div><div id="impRes"></div>';
    page('Import Staff', b, { back: true, center: true });
    on('tpl', () => impTemplate().catch(e => toast(e.message, true)));
    $('#ifirm').onchange = e => { st.firm = e.target.value; if (st.rows) check(); };
    on('up', () => $('#upf').click());
    $('#upf').onchange = async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try { const r = await impRead(file); st.rows = r.rows; if (!st.rows.length) throw new Error('The sheet has no staff rows'); await check(); }
      catch (er) { toast(er.message, true); }
    };
    async function check() {
      st.res = await api('importStaff', { firmId: st.firm, rows: st.rows, dryRun: true });
      draw();
    }
    function draw(done) {
      const r = st.res, box = $('#impRes'); if (!box || !r) return;
      const DOW = { monthly: 'Monthly', daily: 'Daily', hourly: 'Hourly' };
      box.innerHTML = '<div class="summary"><div><small>Rows</small><b>' + r.rows.length + '</b></div><div><small>' + (done ? 'Added' : 'Ready') + '</small><b style="color:var(--p)">' + (done ? r.added : r.good) + '</b></div><div><small>' + (done ? 'Not added' : 'Need fixing') + '</small><b style="color:var(--ab)">' + (r.rows.length - (done ? r.added : r.good)) + '</b></div></div>' +
        (!done && r.good ? '<button class="btn" id="go">Add ' + r.good + ' staff</button><div class="muted center" style="margin:6px 0 12px">Rows with problems are skipped. Fix them in Excel and upload again any time – staff already added are skipped automatically.</div>' : '') +
        (done ? (S.imp = null, '') + '<div class="info">' + r.added + ' staff added. Their login password is <b>12345</b>; they set their own at first login.</div>' : '') +
        r.rows.map(x => '<div class="card improw ' + (x.added ? 'ok' : x.errors.length ? (x.skip ? 'skip' : 'bad') : 'ok') + '"><div class="ih2"><b>' + esc(x.name || '(no name)') + '</b><small>Row ' + x.row + ' · ' + esc(x.mobile || '–') + '</small></div>' +
          '<div class="muted" style="font-size:13px">' + esc([DOW[x.payType] + ' ' + (x.salary != null ? rs(x.salary) : ''), x.weekOff ? 'Off: ' + x.weekOff : '', x.shift, x.firm].filter(Boolean).join(' · ')) + '</div>' +
          (x.errors.length ? '<div class="' + (x.skip ? 'muted' : 'err') + '" style="font-size:13px;margin-top:4px">' + x.errors.map(esc).join('<br>') + '</div>' : '') +
          (!x.errors.length && x.warn.length ? '<div class="muted" style="font-size:12px;margin-top:4px">Note: ' + x.warn.map(esc).join(', ') + '</div>' : '') + '</div>').join('');
      on('go', () => confirmBox('Add ' + r.good + ' staff?', 'They will be added to StaffBook with password 12345.', 'Add staff', async () => {
        try { st.res = await api('importStaff', { firmId: st.firm, rows: st.rows }); draw(true); toast(st.res.added + ' staff added'); }
        catch (e) { toast(e.message, true); }
      }));
    }
    if (st.res) draw();
  }

  // ================= HINDI FOR THE STAFF APP (chosen by each staff on their phone) =================
  const HI = {
    'Attendance': 'हाज़िरी', 'Attendance Detail': 'हाज़िरी विवरण', 'Attendance Summary': 'हाज़िरी सारांश', 'Attendance & Salary': 'हाज़िरी और वेतन',
    'Present': 'उपस्थित', 'Absent': 'अनुपस्थित', 'Half Day': 'आधा दिन', 'Leave': 'छुट्टी', 'Paid Leave': 'सवेतन छुट्टी', 'Weekly Off': 'साप्ताहिक छुट्टी',
    'Not marked': 'दर्ज नहीं', 'Not Marked': 'दर्ज नहीं', 'Fine': 'जुर्माना', 'Fines': 'जुर्माने', 'Today': 'आज', 'Worked': 'काम के घंटे', 'Pending': 'बाकी',
    'Punch In': 'पंच इन', 'Punch Out': 'पंच आउट', 'Break Start': 'ब्रेक शुरू', 'Break End': 'ब्रेक ख़त्म', 'Lunch Break': 'लंच ब्रेक', 'Mark Attendance': 'हाज़िरी लगाएं',
    'Punch outside location – waiting for manager approval': 'लोकेशन से बाहर पंच – मैनेजर की मंज़ूरी बाकी', 'Outside location': 'लोकेशन से बाहर',
    'Pending approval': 'मंज़ूरी बाकी', 'Approved': 'मंज़ूर', 'Rejected': 'अस्वीकार', 'Submit': 'जमा करें', 'Retake': 'दोबारा लें', 'Submitting…': 'जमा हो रहा है…',
    'Camera': 'कैमरा', 'Location': 'लोकेशन', 'Getting location…': 'लोकेशन ली जा रही है…', 'Waiting for location…': 'लोकेशन का इंतज़ार…',
    'To continue, please allow the access to the following': 'आगे बढ़ने के लिए इनकी अनुमति दें', 'OKAY': 'ठीक है', 'CANCEL': 'रद्द करें',
    'Could not get location – turn on GPS and tap ⟳': 'लोकेशन नहीं मिली – GPS चालू करके ⟳ दबाएं', 'Could not get location. Turn on GPS.': 'लोकेशन नहीं मिली। GPS चालू करें।',
    'Location permission denied – allow location and tap ⟳': 'लोकेशन की अनुमति नहीं – अनुमति देकर ⟳ दबाएं', 'Location permission denied.': 'लोकेशन की अनुमति नहीं है।',
    'Camera not allowed. Allow camera access for this app in Chrome settings.': 'कैमरा की अनुमति नहीं। Chrome सेटिंग्स में कैमरा की अनुमति दें।',
    'Home': 'होम', 'Settings': 'सेटिंग्स', 'Messages': 'संदेश', 'No messages yet': 'अभी कोई संदेश नहीं', 'Notifications': 'सूचनाएं',
    'Salary Overview': 'वेतन विवरण', 'Salary Slips': 'वेतन पर्ची', 'Salary Slip': 'वेतन पर्ची', 'Loan': 'लोन', 'Loans': 'लोन', 'Advances': 'एडवांस', 'Advance': 'एडवांस',
    'Earnings': 'कमाई', 'Deductions': 'कटौती', 'Payments': 'भुगतान', 'Payment': 'भुगतान', 'Net Receivable Amount': 'कुल मिलने वाली राशि', 'Net Payable Amount': 'कुल देय राशि',
    'Due Amount': 'बकाया राशि', 'Payable Days': 'वेतन वाले दिन', 'View Details': 'विवरण देखें', 'Closing Balance': 'अंतिम बकाया', 'Date': 'तारीख', 'Amount': 'राशि',
    'Bonus / additions': 'बोनस / अतिरिक्त', 'Advance recovery': 'एडवांस वसूली', 'Loan EMI': 'लोन किस्त', 'Other deductions': 'अन्य कटौती', 'Outstanding': 'बाकी',
    'Monthly EMI': 'मासिक किस्त', 'No advances': 'कोई एडवांस नहीं', 'No loans': 'कोई लोन नहीं', 'No salary slips yet': 'अभी कोई वेतन पर्ची नहीं', 'No salary yet': 'अभी कोई वेतन नहीं',
    'Full Slip': 'पूरी पर्ची', 'Summary': 'सारांश', 'Select year': 'साल चुनें', 'Select Month': 'महीना चुनें', 'Select Year': 'साल चुनें', 'Share': 'शेयर करें', 'Download': 'डाउनलोड',
    'Salary slip downloaded': 'वेतन पर्ची डाउनलोड हो गई', 'Loading slip…': 'पर्ची खुल रही है…', 'Records': 'रिकॉर्ड', 'Time': 'समय',
    'Account Settings': 'खाता सेटिंग्स', 'Personal Info': 'व्यक्तिगत जानकारी', 'Personal Information': 'व्यक्तिगत जानकारी', 'Employment Information': 'नौकरी की जानकारी',
    'Profile Information': 'प्रोफ़ाइल जानकारी', 'Logout': 'लॉग आउट', 'Log out': 'लॉग आउट', 'Log out?': 'लॉग आउट करें?', 'Name': 'नाम', 'Contact Number': 'मोबाइल नंबर',
    'Staff ID': 'स्टाफ़ आईडी', 'Role': 'पद', 'Staff': 'स्टाफ़', 'Business': 'कंपनी', 'Joining Date': 'जॉइनिंग तारीख', 'Shift': 'शिफ्ट', 'Salary Type': 'वेतन का प्रकार',
    'Monthly': 'मासिक', 'Daily': 'दैनिक', 'Hourly': 'प्रति घंटा', 'Selfie Attendance': 'सेल्फ़ी हाज़िरी', 'Punch Location': 'पंच की जगह', 'Anywhere (field staff)': 'कहीं से भी (फील्ड स्टाफ)', 'Allowed locations only': 'केवल तय जगह से', 'Not Added': 'नहीं जोड़ा', 'Yes': 'हाँ', 'Off': 'बंद', 'Common Shift': 'सामान्य शिफ्ट',
    'Change password': 'पासवर्ड बदलें', 'App PIN lock': 'ऐप पिन लॉक', 'Attendance reminders': 'हाज़िरी रिमाइंडर', 'Turn on / send a test notification': 'चालू करें / टेस्ट सूचना भेजें',
    'Install app on this phone': 'इस फ़ोन पर ऐप इंस्टॉल करें', 'Language / भाषा': 'भाषा / Language',
    'Current password': 'मौजूदा पासवर्ड', 'New password (min 6 characters)': 'नया पासवर्ड (कम से कम 6 अक्षर)', 'Confirm new password': 'नया पासवर्ड दोबारा लिखें', 'Save password': 'पासवर्ड सेव करें',
    'Set your password': 'अपना पासवर्ड बनाएं', 'Password saved': 'पासवर्ड सेव हो गया', 'Passwords do not match': 'पासवर्ड मेल नहीं खाते',
    'App PIN lock is off': 'ऐप पिन लॉक बंद है', 'Turn on PIN lock': 'पिन लॉक चालू करें', 'Turn off PIN lock': 'पिन लॉक बंद करें', 'Change PIN': 'पिन बदलें',
    'Enter your PIN': 'अपना पिन डालें', 'Set a 4-digit PIN': '4 अंकों का पिन बनाएं', 'Confirm your PIN': 'पिन दोबारा डालें', 'Enter the same PIN again': 'वही पिन फिर से डालें',
    'Enter your current PIN': 'मौजूदा पिन डालें', 'Forgot PIN?': 'पिन भूल गए?', 'Wrong PIN': 'गलत पिन', 'PIN lock is on': 'पिन लॉक चालू है', 'PIN changed': 'पिन बदल गया',
    'PIN lock turned off': 'पिन लॉक बंद हो गया', 'Too easy to guess. Choose another PIN': 'बहुत आसान पिन है। दूसरा चुनें', 'PINs did not match. Please try again.': 'पिन मेल नहीं खाए। फिर से कोशिश करें।',
    'Enter your 4-digit PIN to open StaffBook': 'StaffBook खोलने के लिए 4 अंकों का पिन डालें', 'You will enter this PIN whenever you open the app': 'ऐप खोलते समय यह पिन डालना होगा',
    'Too many wrong PINs. Please log in again.': 'कई बार गलत पिन। फिर से लॉगिन करें।', 'Cancel': 'रद्द करें', 'Save': 'सेव करें', 'Saved': 'सेव हो गया', 'Delete': 'हटाएं',
    'Mobile number': 'मोबाइल नंबर', 'Password': 'पासवर्ड', 'Login': 'लॉगिन', 'Get OTP on WhatsApp': 'WhatsApp पर OTP पाएं', 'Login with password instead': 'पासवर्ड से लॉगिन करें',
    'Login with OTP': 'OTP से लॉगिन करें', 'Login with password': 'पासवर्ड से लॉगिन करें', 'Verify & Login': 'जाँचें और लॉगिन करें', 'Resend OTP': 'OTP दोबारा भेजें', 'Forgot password?': 'पासवर्ड भूल गए?',
    'Reminders turned on': 'रिमाइंडर चालू हो गए', 'Reminders are on. A test notification is on its way.': 'रिमाइंडर चालू हैं। एक टेस्ट सूचना आ रही है।',
    'Notifications are blocked for this app. Allow them in Chrome site settings.': 'इस ऐप की सूचनाएं बंद हैं। Chrome साइट सेटिंग्स में चालू करें।',
    '🔕 Reminders are blocked. Allow notifications for this app in Chrome → ⋮ → Settings → Site settings → Notifications.': '🔕 रिमाइंडर बंद हैं। Chrome → ⋮ → Settings → Site settings → Notifications में इस ऐप की सूचनाएं चालू करें।',
    'Salary details are not enabled for you': 'आपके लिए वेतन विवरण चालू नहीं है', 'The salary slip for this month is not available yet': 'इस महीने की वेतन पर्ची अभी उपलब्ध नहीं है',
    'Cannot reach server. Check your internet.': 'सर्वर से संपर्क नहीं हुआ। इंटरनेट जाँचें।', 'Loading...': 'लोड हो रहा है...', 'Loading…': 'लोड हो रहा है…', 'Developed by : Nikhil': 'Developed by : Nikhil',
    'Monday': 'सोमवार', 'Tuesday': 'मंगलवार', 'Wednesday': 'बुधवार', 'Thursday': 'गुरुवार', 'Friday': 'शुक्रवार', 'Saturday': 'शनिवार', 'Sunday': 'रविवार'
  };
  const HI_MON = { Jan: 'जन', Feb: 'फ़र', Mar: 'मार्च', Apr: 'अप्रै', May: 'मई', Jun: 'जून', Jul: 'जुला', Aug: 'अग', Sep: 'सित', Oct: 'अक्टू', Nov: 'नव', Dec: 'दिस' };
  const HI_DAY = { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' };
  const HI_RX = [
    [/^Hello,$/, 'नमस्ते,'], [/^Welcome back, (.+)$/, 'फिर से स्वागत है, $1'], [/^From (.+)$/, 'भेजने वाले: $1'], [/^Holiday \((.+)\)$/, 'छुट्टी ($1)'],
    [/^Shift (.+)$/, 'शिफ्ट $1'], [/^Break used: (\d+)h (\d+)m of (\d+) min allowed$/, 'ब्रेक: $1 घं $2 मि ($3 मि की अनुमति)'], [/^By (.+) on (.+)$/, '$1 द्वारा, $2'],
    [/^(Punch In|Punch Out|Break Start|Break End) (\d{1,2}:\d{2}) ?(.*)$/, (m, a, b, c) => HI[a] + ' ' + b + (c ? ' ' + c : '')],
    [/^Wrong PIN\. (\d+) attempts? left$/, 'गलत पिन। $1 मौके बाकी'], [/^(.+) \(Paid\)$/, '$1 (सवेतन)'], [/^(.+) \(Unpaid\)$/, '$1 (बिना वेतन)'],
    [/^Holiday \+ (Present|Half Day)$/, (m, a) => 'छुट्टी + ' + HI[a]], [/^Weekly Off \+ (Present|Half Day)$/, (m, a) => 'साप्ताहिक छुट्टी + ' + HI[a]],
    [/^(.+) Closing Balance$/, '$1 अंतिम बकाया'], [/^Basic \((.+) payable days\)$/, 'मूल वेतन ($1 वेतन वाले दिन)'], [/^App Version: (.+)$/, 'ऐप वर्ज़न: $1']
  ];
  function hiDates(t) {
    if (!/\d/.test(t) || !/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Sun|Mon|Tue|Wed|Thu|Fri|Sat|Hrs|am|pm)\b/.test(t) || t.length > 60) return null;
    return t.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, m => HI_MON[m]).replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, m => HI_DAY[m])
      .replace(/\bHrs\b/g, 'घंटे').replace(/\bam\b/g, 'सुबह').replace(/\bpm\b/g, 'शाम').replace(/\bAM\b/g, 'सुबह').replace(/\bPM\b/g, 'शाम');
  }
  function hiText(t) {
    const k = t.trim();
    if (!k || !/[A-Za-z]/.test(k)) return null;
    if (HI[k]) return t.replace(k, HI[k]);
    for (const r of HI_RX) if (r[0].test(k)) return t.replace(k, k.replace(r[0], r[1]));
    const d = hiDates(k); return d && d !== k ? t.replace(k, d) : null;
  }
  const hindiOn = () => ls('sb_lang') === 'hi' && (!S.me || S.me.role === 'staff');
  function hiWalk(root) {
    if (!hindiOn() || !root) return;
    if (root.nodeType === 3) { const x = hiText(root.nodeValue); if (x !== null && x !== root.nodeValue) root.nodeValue = x; return; }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(root.tagName)) return;
    if (root.placeholder) { const x = hiText(root.placeholder); if (x) root.placeholder = x; }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { if (n.parentElement && n.parentElement.closest('textarea,script,style,.msgc div')) continue; const x = hiText(n.nodeValue); if (x !== null && x !== n.nodeValue) n.nodeValue = x; }
      else if (n.placeholder) { const x = hiText(n.placeholder); if (x) n.placeholder = x; }
    }
  }
  new MutationObserver(ms => { if (!hindiOn()) return; ms.forEach(m => { if (m.type === 'characterData') hiWalk(m.target); else m.addedNodes.forEach(hiWalk); }); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  function langSheet() {
    const cur = ls('sb_lang') === 'hi' ? 'hi' : 'en';
    modal('<h3>Language / भाषा</h3>' + [['en', 'English'], ['hi', 'हिन्दी (Hindi)']].map(o => '<label class="lvopt"><input type="radio" name="lng" value="' + o[0] + '"' + (o[0] === cur ? ' checked' : '') + '><span><b>' + o[1] + '</b></span></label>').join('') +
      '<div class="gap"></div><button class="btn" id="lgs">OK</button>');
    on('lgs', () => { const v = $('input[name=lng]:checked').value; ls('sb_lang', v === 'hi' ? 'hi' : null); closeModal(); route(); });
  }

  // ================= APP PIN LOCK (optional, chosen by each user on their own phone) =================
  const PIN_KEY = 'sb_pin';
  const PIN_MAX_FAILS = 5;
  const LOCK_AFTER = [[0, 'Immediately'], [60, 'After 1 minute'], [300, 'After 5 minutes'], [900, 'After 15 minutes']];
  let pinLocked = false, hiddenAt = 0;
  function pinCfg() {
    try { const c = JSON.parse(ls(PIN_KEY) || 'null'); return c && c.tok === (S.token || '').slice(-10) ? c : null; } catch (_) { return null; }
  }
  async function pinHash(pin, salt) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pin + '|staffbook'));
    return btoa(String.fromCharCode.apply(null, new Uint8Array(b)));
  }
  async function pinOk(pin) { const c = pinCfg(); return !!c && (await pinHash(pin, c.salt)) === c.h; }
  async function pinSave(pin) {
    const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const old = pinCfg();
    ls(PIN_KEY, JSON.stringify({ h: await pinHash(pin, salt), salt: salt, tok: (S.token || '').slice(-10), after: old ? old.after : 60 }));
  }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  // Full-screen number pad. o = { title, sub, link, onLink, cancel, onPin(pin, pad) }
  function pinPad(o) {
    const old = document.getElementById('pinPad'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'pinPad'; el.className = 'pinpad'; document.body.appendChild(el);
    let pin = '', busy = false;
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    el.innerHTML = '<div class="pp-top">' + (o.cancel ? '<button class="pp-x" id="ppX">' + ic('back', 22) + '</button>' : '') + '<div class="pp-ic">' + ic('lock', 30) + '</div>' +
      '<h2>' + esc(o.title) + '</h2><p>' + esc(o.sub || '') + '</p><div class="pp-dots" id="ppD"><i></i><i></i><i></i><i></i></div><div class="pp-err" id="ppE"></div></div>' +
      '<div class="pp-keys">' + keys.map(k => k ? '<button data-k="' + k + '">' + (k === 'del' ? '⌫' : k) + '</button>' : '<span></span>').join('') + '</div>' +
      (o.link ? '<button class="pp-link" id="ppL">' + esc(o.link) + '</button>' : '<div style="height:44px"></div>');
    const dots = () => $$('#ppD i', el).forEach((d, i) => d.classList.toggle('on', i < pin.length));
    const kb = e => { if (document.getElementById('pinPad') !== el) return; if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    const pad = {
      el: el,
      error(m) { pin = ''; dots(); $('#ppE', el).textContent = m; const d = $('#ppD', el); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); try { if (navigator.vibrate) navigator.vibrate(150); } catch (_) { } },
      close() { el.remove(); document.removeEventListener('keydown', kb); }
    };
    async function press(k) {
      if (busy) return;
      if (k === 'del') pin = pin.slice(0, -1); else if (pin.length < 4) pin += k;
      $('#ppE', el).textContent = ''; dots();
      if (pin.length === 4) { busy = true; await pause(120); try { await o.onPin(pin, pad); } finally { busy = false; } }
    }
    document.addEventListener('keydown', kb);
    $$('.pp-keys [data-k]', el).forEach(b => b.onclick = () => press(b.dataset.k));
    if (o.cancel) $('#ppX', el).onclick = () => { pad.close(); o.cancel(); };
    if (o.link) $('#ppL', el).onclick = () => o.onLink(pad);
    return pad;
  }
  function lockNow() {
    if (pinLocked || !pinCfg()) return;
    pinLocked = true;
    const who = S.me ? S.me.name : '';
    pinPad({
      title: 'Enter your PIN', sub: who ? 'Welcome back, ' + who : 'Enter your 4-digit PIN to open StaffBook', link: 'Forgot PIN?',
      onLink(pad) {
        const box = document.createElement('div'); box.className = 'pp-confirm';
        box.innerHTML = '<div><h3>Forgot PIN?</h3><p>You will be logged out of this phone. Log in again with WhatsApp OTP or your password, then you can set a new PIN.</p><button class="btn" id="ppLo">Log out</button><button class="btn ghost" id="ppNo">Cancel</button></div>';
        pad.el.appendChild(box);
        $('#ppNo', box).onclick = () => box.remove();
        $('#ppLo', box).onclick = () => { pad.close(); pinLocked = false; logout(); };
      },
      async onPin(pin, pad) {
        if (await pinOk(pin)) { ls('sb_pin_fails', null); pad.close(); pinLocked = false; return; }
        const f = Number(ls('sb_pin_fails') || 0) + 1; ls('sb_pin_fails', String(f));
        if (f >= PIN_MAX_FAILS) { pad.close(); pinLocked = false; toast('Too many wrong PINs. Please log in again.', true); clearLogin(); route(); return; }
        const left = PIN_MAX_FAILS - f;
        pad.error('Wrong PIN. ' + left + ' attempt' + (left > 1 ? 's' : '') + ' left');
      }
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    const c = pinCfg();
    if (c && hiddenAt && Date.now() - hiddenAt >= (Number(c.after) || 0) * 1000) lockNow();
    hiddenAt = 0;
  });
  // New PIN: enter it twice.
  function setPinFlow(done) {
    pinPad({
      title: 'Set a 4-digit PIN', sub: 'You will enter this PIN whenever you open the app', cancel: () => { },
      onPin(p1, pad) {
        if (/^(\d)\1{3}$/.test(p1) || p1 === '1234' || p1 === '4321') return pad.error('Too easy to guess. Choose another PIN');
        pad.close();
        pinPad({
          title: 'Confirm your PIN', sub: 'Enter the same PIN again', cancel: () => { },
          async onPin(p2, pad2) {
            if (p1 !== p2) { pad2.close(); toast('PINs did not match. Please try again.', true); return setPinFlow(done); }
            await pinSave(p1); pad2.close(); done();
          }
        });
      }
    });
  }
  function checkPinFlow(title, done) {
    pinPad({
      title: title, sub: 'Enter your current PIN', cancel: () => { },
      async onPin(pin, pad) { if (await pinOk(pin)) { pad.close(); done(); } else pad.error('Wrong PIN'); }
    });
  }
  function renderAppLock() {
    const c = pinCfg();
    let b;
    if (!c) {
      b = '<div class="card center" style="padding:22px 16px"><div class="pp-ic" style="margin:0 auto 10px">' + ic('lock', 30) + '</div><b style="font-size:17px">App PIN lock is off</b>' +
        '<p class="muted" style="margin:8px 0 16px">Turn it on to ask for a 4-digit PIN whenever StaffBook is opened on this phone. Useful if other people use your phone.</p>' +
        '<button class="btn" id="on">Turn on PIN lock</button></div>';
    } else {
      const row = (id, icn, t, sub) => '<button id="' + id + '"><i>' + ic(icn) + '</i><span>' + t + (sub ? '<small>' + sub + '</small>' : '') + '</span><span class="chev">' + ic('right', 18) + '</span></button>';
      b = '<div class="card" style="padding:12px 14px;display:flex;gap:10px;align-items:center"><span class="pp-on">ON</span><span class="muted">StaffBook asks for your PIN when it is opened on this phone.</span></div>' +
        '<div class="menu">' + row('ch', 'key', 'Change PIN') +
        '<label class="pp-sel"><i>' + ic('clock') + '</i><span>Lock again<small>After leaving the app</small></span><select id="af">' + LOCK_AFTER.map(x => '<option value="' + x[0] + '"' + (Number(c.after) === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') + '</select></label>' +
        '<button id="off"><i style="background:#fde8e8;color:var(--ab)">' + ic('lock') + '</i><span style="color:var(--ab)">Turn off PIN lock</span></button></div>' +
        '<p class="muted" style="font-size:13px;padding:0 4px">Forgot your PIN? Tap "Forgot PIN?" on the lock screen and log in again with OTP or password. After ' + PIN_MAX_FAILS + ' wrong tries the app logs out by itself.</p>';
    }
    page('App PIN lock', b, { back: true, center: true });
    on('on', () => setPinFlow(() => { toast('PIN lock is on'); renderAppLock(); }));
    on('ch', () => checkPinFlow('Change PIN', () => setPinFlow(() => { toast('PIN changed'); renderAppLock(); })));
    on('off', () => checkPinFlow('Turn off PIN lock', () => { ls(PIN_KEY, null); ls('sb_pin_fails', null); toast('PIN lock turned off'); renderAppLock(); }));
    const af = $('#af'); if (af) af.onchange = () => { const x = pinCfg(); if (!x) return; x.after = Number(af.value); ls(PIN_KEY, JSON.stringify(x)); toast('Saved'); };
  }

  // ================= INSTALL / START =================
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  if (pinCfg()) lockNow();   // ask for PIN before showing anything (data loads in the background meanwhile)
  route();
})();
