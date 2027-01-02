/* StaffBook – Face Kiosk (PagarBook Lens style). Developed by : Nikhil */
(function () {
  'use strict';
  const CFG = window.SB_CONFIG || {};
  const app = document.getElementById('app');
  const THR = { strict: 0.42, normal: 0.48, relaxed: 0.55 };
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const K = {
    key: ls('sbk_key') || '',
    data: jget('sbk_data'),
    queue: jget('sbk_queue') || [],
    last: jget('sbk_last') || {},
    admin: null, mode: '', stream: null, pos: null, modelsReady: false, tab: 'staff', sub: 'no', logDate: ''
  };

  // ---------------- helpers ----------------
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { return null; } }
  function jget(k) { try { return JSON.parse(ls(k) || 'null'); } catch (_) { return null; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function on(id, fn) { const e = document.getElementById(id); if (e) e.onclick = fn; }
  function val(id) { const e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function initials(n) { return String(n || '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase(); }
  function t12ms(ms) { return new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase(); }
  function t12(hm) { if (!hm) return ''; const p = hm.split(':').map(Number); return pad((p[0] % 12) || 12) + ':' + pad(p[1]) + ' ' + (p[0] < 12 ? 'AM' : 'PM'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(s, n) { const p = s.split('-').map(Number); return ymd(new Date(p[0], p[1] - 1, p[2] + n)); }
  function dlabel(s) { const p = s.split('-').map(Number); return p[2] + ' ' + MN[p[1] - 1] + ', ' + String(p[0]).slice(2); }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  let lc = 0;
  function loading(onn) { lc += onn ? 1 : -1; document.getElementById('loader').classList.toggle('hidden', lc <= 0); }
  let tt;
  function toast(m, bad) { const t = document.getElementById('toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), bad ? 4500 : 2500); }
  function modal(h) { document.getElementById('modalBody').innerHTML = h; document.getElementById('modal').classList.remove('hidden'); }
  function closeModal() { document.getElementById('modal').classList.add('hidden'); }
  document.getElementById('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  function device() { const u = navigator.userAgent; const m = u.match(/\(([^)]+)\)/); return ('Kiosk ' + (m ? m[1] : u)).slice(0, 80); }
  const SV = n => '<svg class="ic" viewBox="0 0 24 24">' + ({
    back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    right: '<polyline points="9 18 15 12 9 6"/>', left: '<polyline points="15 18 9 12 15 6"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    sync: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    logs: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>'
  }[n] || '') + '</svg>';
  function av(name, thumb, cls) { return '<div class="kav ' + (cls || '') + '"' + (thumb ? ' style="background-image:url(' + thumb + ')"' : '') + '>' + (thumb ? '' : SV('user')) + '</div>'; }

  async function api(action, data, opts) {
    opts = opts || {};
    if (!CFG.API_URL || CFG.API_URL.indexOf('http') !== 0) throw new Error('App not configured (config.js)');
    if (!opts.quiet) loading(true);
    try {
      let r;
      try { r = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action }, data || {})) }); }
      catch (e) { const er = new Error('No internet connection'); er.net = true; throw er; }
      let j;
      try { j = await r.json(); } catch (e) { const er = new Error('Server not reachable'); er.net = true; throw er; }
      if (!j.ok) { const e = new Error(j.error || 'Error'); e.code = j.code; throw e; }
      return j;
    } finally { if (!opts.quiet) loading(false); }
  }
  const adminApi = (action, data, opts) => api(action, Object.assign({ token: K.admin ? K.admin.token : '' }, data || {}), opts);

  // ---------------- face models / camera ----------------
  function withTimeout(p, ms, msg) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]); }
  // Loads the face engine. Shows progress, falls back to the slower CPU mode on phones without WebGL,
  // and never waits for ever (each step has a time limit).
  async function loadModels(say) {
    if (K.modelsReady) return;
    say = say || (() => { });
    if (!window.faceapi) throw new Error('Face library did not load. Check the internet and tap Retry.');
    say('Starting face engine…');
    let ok = false;
    try { ok = await withTimeout(faceapi.tf.setBackend('webgl'), 15000, 'webgl timeout'); } catch (_) { ok = false; }
    if (ok) { try { await withTimeout(faceapi.tf.ready(), 15000, 'webgl timeout'); } catch (_) { ok = false; } }
    if (!ok) {
      say('Starting face engine (compatibility mode)…');
      try { await faceapi.tf.setBackend('cpu'); } catch (_) { }
      await withTimeout(faceapi.tf.ready(), 20000, 'The face engine could not start on this phone. Try Chrome updated from Play Store.');
    }
    const steps = [[faceapi.nets.tinyFaceDetector, '1 of 3'], [faceapi.nets.faceLandmark68TinyNet, '2 of 3'], [faceapi.nets.faceRecognitionNet, '3 of 3 – 6 MB, only the first time']];
    for (const st of steps) {
      if (st[0].isLoaded) continue;
      say('Downloading face data ' + st[1] + '…');
      await withTimeout(st[0].loadFromUri('face'), 180000, 'Face data did not download (slow or no internet). Tap Retry.');
    }
    K.modelsReady = true;
  }
  function resetKiosk() {
    ['sbk_key', 'sbk_data', 'sbk_queue', 'sbk_last'].forEach(k => ls(k, null));
    K.key = ''; K.data = null; K.queue = []; K.last = {}; K.admin = null; stopCamera(); K.mode = '';
    loginScreen('setup');
  }
  const detOpts = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
  async function startCamera(video) {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Camera not supported on this browser');
    K.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = K.stream; video.setAttribute('playsinline', ''); video.muted = true;
    await video.play(); await sleep(300);
  }
  function stopCamera() { if (K.stream) { K.stream.getTracks().forEach(t => t.stop()); K.stream = null; } }
  function snap(video, w) {
    const sc = w / video.videoWidth;
    const c = document.createElement('canvas'); c.width = w; c.height = Math.round(video.videoHeight * sc);
    const g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(video, 0, 0, c.width, c.height);
    return c;
  }
  function snapFace(video, box, size) {
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const g = c.getContext('2d'); const padd = box.width * 0.35;
    const sx = Math.max(0, box.x - padd), sy = Math.max(0, box.y - padd * 1.2), sw = Math.min(video.videoWidth - sx, box.width + padd * 2);
    g.translate(size, 0); g.scale(-1, 1); g.drawImage(video, sx, sy, sw, sw, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.7);
  }
  // Blue face box drawn over the (mirrored) video, like Lens
  function drawBox(canvas, video, box) {
    const r = video.getBoundingClientRect();
    canvas.width = r.width; canvas.height = r.height;
    const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height);
    if (!box || !video.videoWidth) return;
    const sc = Math.max(r.width / video.videoWidth, r.height / video.videoHeight);
    const ox = (r.width - video.videoWidth * sc) / 2, oy = (r.height - video.videoHeight * sc) / 2;
    const x = r.width - (ox + (box.x + box.width) * sc), y = oy + box.y * sc;
    g.strokeStyle = '#2f3dff'; g.lineWidth = 2; g.strokeRect(x, y, box.width * sc, box.height * sc);
  }
  function ear(pts) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const e = p => (d(p[1], p[5]) + d(p[2], p[4])) / (2 * d(p[0], p[3]));
    return (e(pts.slice(36, 42)) + e(pts.slice(42, 48))) / 2;
  }

  // ---------------- GPS, wake lock ----------------
  function startGps() {
    if (!navigator.geolocation || K.gpsWatch) return;
    K.gpsWatch = navigator.geolocation.watchPosition(p => { K.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; }, () => { }, { enableHighAccuracy: true, maximumAge: 300000, timeout: 60000 });
  }
  let wakeLock = null;
  async function keepAwake() { try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && K.mode === 'scan') keepAwake(); });

  // ---------------- data & offline queue ----------------
  async function refreshData(quiet) {
    const j = await api('kioskData', { kioskKey: K.key }, { quiet: quiet });
    K.data = j; jset('sbk_data', j); buildMatcher(); return j;
  }
  let matcher = [];
  function buildMatcher() {
    matcher = [];
    ((K.data && K.data.staff) || []).forEach(s => { if (s.enrolled && s.d && s.d.length) matcher.push({ s: s, d: s.d.map(x => new Float32Array(x)) }); });
  }
  function bestMatch(desc) {
    let best = null, second = null;
    matcher.forEach(m => {
      let dmin = 9;
      m.d.forEach(x => { const dd = faceapi.euclideanDistance(desc, x); if (dd < dmin) dmin = dd; });
      if (!best || dmin < best.dist) { second = best; best = { s: m.s, dist: dmin }; }
      else if (!second || dmin < second.dist) second = { s: m.s, dist: dmin };
    });
    return { best: best, second: second };
  }
  function saveQueue() { if (!jset('sbk_queue', K.queue)) { K.queue.forEach(q => { q.photo = ''; }); jset('sbk_queue', K.queue); } }
  let syncing = false;
  async function syncQueue() {
    if (syncing || !K.queue.length || !K.key) return;
    syncing = true;
    try {
      while (K.queue.length) {
        const q = K.queue[0];
        try { await api('kioskPunch', Object.assign({ kioskKey: K.key }, q), { quiet: true }); }
        catch (e) { if (e.net) break; console.log('Dropped scan', q.userId, e.message); }
        K.queue.shift(); saveQueue();
      }
    } finally { syncing = false; updateFoot(); }
  }
  setInterval(() => { if (navigator.onLine) syncQueue(); }, 20000);
  window.addEventListener('online', () => syncQueue());
  // pick up settings changed from the main app (and new faces) every 10 minutes while scanning
  setInterval(() => { if (navigator.onLine && K.key && K.mode === 'scan') refreshData(true).catch(() => { }); }, 10 * 60000);
  function updateFoot() {
    const f = $('#kfoot'); if (!f) return;
    const parts = [];
    if (!navigator.onLine) parts.push('Offline');
    if (K.queue.length) parts.push(K.queue.length + ' scan(s) waiting to upload');
    f.textContent = parts.join(' · '); f.classList.toggle('hidden', !parts.length);
  }
  window.addEventListener('offline', updateFoot);

  // ================= ROUTER =================
  function route() {
    const h = location.hash || '';
    if (h.indexOf('#enroll/') === 0) return directEnroll(h.split('/')[1]);
    if (!K.key) return loginScreen('setup');
    if (K.data) buildMatcher();
    return scanScreen();
  }

  // ================= LOGIN (Account Login → Verification Code) =================
  function loginScreen(purpose, startAtOtp) {
    stopCamera(); K.mode = 'login'; document.body.className = 'kw';
    const st = { mobile: ls('sbk_admin_mob') || ls('sb_mobile') || '', sentTo: '', timer: 0, iv: null };
    const back = () => { clearInterval(st.iv); if (purpose === 'setup') { if (st.step === 'otp' || st.step === 'pwd') { st.step = 'mobile'; draw(); } } else scanScreen(); };
    const draw = msg => {
      clearInterval(st.iv);
      let b = '<div class="kl"><button class="kback" id="bk">' + SV('back') + '</button>';
      if (st.step === 'mobile') {
        b += '<h2>Account Login</h2><p>Please enter your mobile number to access your StaffBook account</p>' +
          '<div class="phrow"><span class="cc">🇮🇳 +91</span><label><small>Phone Number</small><input type="tel" id="mob" maxlength="10" inputmode="numeric" value="' + esc(st.mobile) + '"></label></div>' +
          (msg ? '<div class="kerr">' + esc(msg) + '</div>' : '') + '<div class="kgrow"></div><button class="kbtn" id="go">Continue</button><button class="klink" id="pw">Login with password</button>';
      } else if (st.step === 'otp') {
        b += '<h2>Enter Verification Code</h2><p>A 6-digit OTP verification code has been sent on your WhatsApp. Enter to verify your details</p>' +
          '<div class="kph">+91 ' + esc(st.mobile) + ' <button class="klink sm" id="chg">CHANGE</button></div>' +
          '<div class="otpb">' + [0, 1, 2, 3, 4, 5].map(i => '<input type="tel" maxlength="1" inputmode="numeric" data-i="' + i + '"' + (i === 0 ? ' autocomplete="one-time-code"' : '') + '>').join('') + '</div>' +
          '<div class="rs" id="rs"></div>' + (msg ? '<div class="kerr">' + esc(msg) + '</div>' : '') +
          '<div class="kgrow"></div><button class="kbtn" id="vf" disabled>Continue</button><button class="klink" id="pw">Login with password</button>';
      } else {
        b += '<h2>Password Login</h2><p>Use your StaffBook password if the WhatsApp OTP does not arrive</p>' +
          '<div class="phrow"><span class="cc">🇮🇳 +91</span><label><small>Phone Number</small><input type="tel" id="mob" maxlength="10" inputmode="numeric" value="' + esc(st.mobile) + '"></label></div>' +
          '<div class="phrow"><label style="margin-left:0"><small>Password</small><input type="password" id="pwd"></label></div>' + (msg ? '<div class="kerr">' + esc(msg) + '</div>' : '') +
          '<div class="kgrow"></div><button class="kbtn" id="pl">Continue</button><button class="klink" id="otpB">Login with OTP</button>';
      }
      app.innerHTML = b + '</div>';
      on('bk', back);
      if ($('#mob')) { const m = $('#mob'), g = $('#go') || $('#pl'); const chk = () => { if ($('#go')) g.disabled = !/^[6-9]\d{9}$/.test(m.value); }; m.oninput = chk; chk(); }
      on('pw', () => { st.step = 'pwd'; draw(); });
      on('otpB', () => { st.step = 'mobile'; draw(); });
      on('chg', () => { st.step = 'mobile'; draw(); });
      on('go', () => { st.mobile = val('mob'); sendOtp(); });
      on('pl', async () => { st.mobile = val('mob'); try { done(await api('loginPassword', { mobile: st.mobile, password: $('#pwd').value, device: device() })); } catch (e) { draw(e.message); } });
      if (st.step === 'otp') {
        const boxes = $$('.otpb input');
        const code = () => boxes.map(x => x.value).join('');
        boxes.forEach((x, i) => {
          x.oninput = () => {
            const v = x.value.replace(/\D/g, '');
            if (v.length > 1) { v.split('').slice(0, 6).forEach((c, k) => { if (boxes[k]) boxes[k].value = c; }); }
            else x.value = v;
            if (x.value && boxes[i + 1]) boxes[i + 1].focus();
            $('#vf').disabled = code().length < 6;
            if (code().length === 6) $('#vf').click();
          };
          x.onkeydown = e => { if (e.key === 'Backspace' && !x.value && boxes[i - 1]) boxes[i - 1].focus(); };
        });
        boxes[0].focus();
        const tick = () => { const r = $('#rs'); if (!r) return clearInterval(st.iv); if (st.timer > 0) { r.innerHTML = 'Resend OTP in ' + st.timer + ' secs...'; st.timer--; } else { r.innerHTML = '<button class="klink sm" id="rsb">Resend OTP</button>'; on('rsb', sendOtp); clearInterval(st.iv); } };
        tick(); st.iv = setInterval(tick, 1000);
        on('vf', async () => { try { done(await api('verifyOtp', { mobile: st.mobile, otp: code(), device: device() })); } catch (e) { draw(e.message); } });
      }
    };
    async function sendOtp() {
      try { const j = await api('sendOtp', { mobile: st.mobile }); st.sentTo = j.sentTo; st.step = 'otp'; st.timer = 45; draw(j.helperOnline === false ? 'WhatsApp service looks offline. Use password if the OTP does not arrive.' : ''); }
      catch (e) { if (st.step === 'otp') { st.step = 'mobile'; } draw(e.message); }
    }
    const done = async j => {
      clearInterval(st.iv);
      if (j.profile.mustChange) { st.step = 'mobile'; return draw('Please open the main StaffBook app once and set your own password first.'); }
      ls('sbk_admin_mob', st.mobile);
      K.admin = { token: j.token, name: j.profile.name, profile: j.profile };
      if (purpose === 'setup') return selectFirms();
      try { await adminApi('kioskAdmin', { kioskKey: K.key }); adminView(); }
      catch (e) {
        if (e.code === 'KIOSK') {   // kiosk was removed: set it up again with this login
          ['sbk_key', 'sbk_data', 'sbk_queue', 'sbk_last'].forEach(k => ls(k, null));
          K.key = ''; K.data = null; K.queue = []; K.last = {};
          toast('This kiosk was removed. Choose the business to set it up again.', true);
          return selectFirms();
        }
        K.admin = null; st.step = 'mobile'; draw(e.message);
      }
    };
    st.step = 'mobile';
    if (startAtOtp && /^[6-9]\d{9}$/.test(st.mobile)) { draw(); sendOtp(); } else draw();
  }

  function kioskFirms() { const p = K.admin.profile; return p.firms.filter(f => f.active && (p.role === 'admin' || p.role === 'mainadmin' || p.perms.indexOf('kiosk') >= 0)); }

  function selectFirms() {
    document.body.className = 'kw';
    const firms = kioskFirms();
    if (!firms.length) { K.admin = null; toast('You do not have kiosk access for any business', true); return loginScreen('setup'); }
    app.innerHTML = '<div class="kl"><button class="kback" id="bk">' + SV('back') + '</button><div class="ksearch">' + SV('search') + '<input type="text" id="q" placeholder="Search"></div>' +
      firms.map(f => '<label class="frow" data-n="' + esc(f.name.toLowerCase()) + '"><input type="checkbox" class="fm" value="' + esc(f.id) + '"><span class="rd"></span><span class="fn">' + esc(f.name) + '</span><span class="fi">' + esc(initials(f.name)) + '</span></label>').join('') +
      '<label class="kfl"><small>Kiosk name (shown on the kiosk and in logs)</small><input type="text" id="kn" placeholder="e.g. Godown"></label>' +
      '<div class="kgrow"></div><button class="kbtn" id="pr" disabled>Proceed</button></div>';
    on('bk', () => { K.admin = null; loginScreen('setup'); });
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.frow').forEach(r => r.classList.toggle('hidden', r.dataset.n.indexOf(q) < 0)); };
    $$('.fm').forEach(x => x.onchange = () => { $('#pr').disabled = !$$('.fm:checked').length; });
    on('pr', async () => {
      const fs = $$('.fm:checked').map(x => x.value);
      try {
        const j = await adminApi('registerKiosk', { firms: fs, name: val('kn') || 'Kiosk' });
        K.key = j.kioskKey; ls('sbk_key', K.key);
        fetching(); await refreshData(true); adminView();
      } catch (e) { toast(e.message, true); }
    });
  }

  function fetching() { document.body.className = 'kw'; app.innerHTML = '<div class="kfetch"><div class="spin"></div><h3>Fetching Your Data...</h3><p>Please wait while we download your staff\'s face data. This may take a few moments.</p></div>'; }

  // ================= ADMIN VIEW (Staff / 📷 / Logs) =================
  async function adminView() {
    stopCamera(); K.mode = 'admin'; document.body.className = 'kw'; closeModal();
    if (!K.admin) return loginScreen('admin', true);
    if (!K.data) { fetching(); try { await refreshData(true); } catch (e) { toast(e.message, true); } }
    const d = K.data || { staff: [], kiosk: { name: 'Kiosk', firms: [] } };
    const title = (d.kiosk.firms || []).map(f => f.name).join(', ') || d.kiosk.name;
    let body = '';
    if (K.tab === 'staff') {
      const list = d.staff.filter(s => K.sub === 'no' ? !s.enrolled : s.enrolled);
      body = '<div class="ktabs"><button data-s="no" class="' + (K.sub === 'no' ? 'on' : '') + '">Not Enrolled</button><button data-s="yes" class="' + (K.sub === 'yes' ? 'on' : '') + '">Enrolled</button></div>' +
        '<div class="kwrap"><div class="ksearch">' + SV('search') + '<input type="text" id="q" placeholder="Search by Staff Name"></div>' +
        (K.queue.length ? '<div class="kinfo">' + K.queue.length + ' scan(s) waiting to upload</div>' : '') +
        list.map(s => '<div class="kli" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '">' + (K.sub === 'no' ? '<span class="nc">Not Configured</span>' : '') + '<div class="kr">' + av(s.name, s.thumb) + '<b>' + esc(s.name) + '</b>' + SV('right') + '</div></div>').join('') +
        (list.length ? '' : '<div class="kempty">' + SV('inbox') + '<p>' + (K.sub === 'no' ? 'Everyone is enrolled' : 'Nobody enrolled yet') + '</p></div>') + '<div style="height:100px"></div></div>';
    } else {
      if (!K.logDate) K.logDate = ymd(new Date());
      body = '<div class="kwrap"><div class="ksearch">' + SV('search') + '<input type="text" id="q" placeholder="Search by Staff Name"></div>' +
        '<div class="kdate"><button id="dp">' + SV('left') + '</button><label>' + dlabel(K.logDate) + ' ' + SV('cal') + '<input type="date" id="dd" max="' + ymd(new Date()) + '" value="' + K.logDate + '"></label><button id="dn"' + (K.logDate >= ymd(new Date()) ? ' disabled' : '') + '>' + SV('right') + '</button></div>' +
        '<div id="logs"><div class="kfetch sm"><div class="spin"></div></div></div><div style="height:100px"></div></div>';
    }
    app.innerHTML = '<div class="khead"><h1>' + esc(title) + '</h1>' + (K.tab === 'staff' ? '<button id="rf">' + SV('sync') + '</button>' : '') + '<button id="stg">' + SV('gear') + '</button></div>' + body +
      '<nav class="knav"><button data-t="staff" class="' + (K.tab === 'staff' ? 'on' : '') + '">' + SV('users') + 'Staff</button><button class="kfab" id="cam">' + SV('camera') + '</button><button data-t="logs" class="' + (K.tab === 'logs' ? 'on' : '') + '">' + SV('logs') + 'Logs</button></nav>';
    $$('.knav [data-t]').forEach(b => b.onclick = () => { K.tab = b.dataset.t; adminView(); });
    $$('.ktabs button').forEach(b => b.onclick = () => { K.sub = b.dataset.s; adminView(); });
    on('rf', async () => { fetching(); try { await refreshData(true); toast('Updated'); } catch (e) { toast(e.message, true); } adminView(); });
    on('stg', settingsSheet);
    on('cam', () => { const a = K.admin; K.admin = null; if (a) api('logout', { token: a.token }, { quiet: true }).catch(() => { }); scanScreen(); });
    if (K.tab === 'staff') {
      $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.kli').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
      $$('.kli').forEach(li => li.onclick = () => { const s = d.staff.find(x => x.id === li.dataset.id); if (s.enrolled) staffSheet(s); else enrollScreen(s, () => adminView()); });
    } else loadLogs();
  }

  async function loadLogs() {
    on('dp', () => { K.logDate = addDays(K.logDate, -1); adminView(); });
    on('dn', () => { K.logDate = addDays(K.logDate, 1); adminView(); });
    $('#dd').onchange = e => { if (e.target.value) { K.logDate = e.target.value; adminView(); } };
    let j;
    try { j = await adminApi('kioskLogs', { kioskKey: K.key, date: K.logDate }, { quiet: true }); }
    catch (e) { $('#logs').innerHTML = '<div class="kerr">' + esc(e.message) + '</div>'; return; }
    const box = $('#logs'); if (!box) return;
    const fmt = (t) => { const p = K.logDate.split('-').map(Number); return 'on ' + p[2] + ' ' + MN[p[1] - 1] + ', ' + t12(t); };
    box.innerHTML = j.list.length ? j.list.map(x => '<div class="kli log" data-id="' + esc(x.id) + '" data-n="' + esc(x.name.toLowerCase()) + '"><div class="kr">' + av(x.name, x.thumb) + '<div class="lt"><b>' + esc(x.name) + '</b><span>' + esc(x.text) + '</span><small>By ' + esc(x.by) + ' ' + fmt(x.time) + '</small></div>' + SV('right') + '</div></div>').join('')
      : '<div class="kempty">' + SV('inbox') + '<p>No logs are present for this date</p></div>';
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.kli').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
    $$('.kli.log').forEach(li => li.onclick = () => {
      const x = j.list.find(y => y.id === li.dataset.id);
      modal('<div class="sht"><b>' + esc(x.name) + '</b><button id="cx">' + SV('x') + '</button></div><div class="kr" style="padding:10px 0">' + '<div class="kav ph" id="lp"' + (x.thumb ? ' style="background-image:url(' + x.thumb + ')"' : '') + '>' + (x.thumb ? '' : SV('user')) + '</div><div class="lt"><span>' + esc(x.text) + '</span><small>By ' + esc(x.by) + ' ' + fmt(x.time) + '</small></div></div>');
      on('cx', closeModal);
      if (x.hasPhoto) adminApi('getPhoto', { punchId: x.id }, { quiet: true }).then(r => {
        const lp = $('#lp'); if (!lp) return;
        lp.style.backgroundImage = 'url(' + r.photo + ')'; lp.innerHTML = '';
        lp.onclick = () => { const v = document.createElement('div'); v.className = 'kphoto'; v.innerHTML = '<div class="kpb"><button>' + SV('x') + '</button><img src="' + r.photo + '"></div>'; v.onclick = () => v.remove(); document.body.appendChild(v); };
      }).catch(() => { });
    });
  }

  function staffSheet(s) {
    modal('<div class="sht"><span></span><button id="cx">' + SV('x') + '</button></div><div class="center"><div class="kav big"' + (s.thumb ? ' style="background-image:url(' + s.thumb + ')"' : '') + '>' + (s.thumb ? '' : SV('user')) + '</div>' +
      '<h3 style="margin:14px 0 2px">' + esc(s.name) + '</h3><div class="muted">' + esc((s.payType ? s.payType.charAt(0).toUpperCase() + s.payType.slice(1) : 'Monthly') + ' Staff') + '</div>' +
      '<div class="sbt"><button class="kout" id="rm">DELETE PHOTO</button><button class="kfill" id="en">RETAKE PHOTO</button></div></div>');
    on('cx', closeModal);
    on('en', () => { closeModal(); enrollScreen(s, () => adminView()); });
    on('rm', async () => { try { await adminApi('removeFace', { userId: s.id }); closeModal(); fetching(); await refreshData(true); adminView(); toast('Photo deleted'); } catch (e) { toast(e.message, true); adminView(); } });
  }

  function settingsSheet() {
    const d = K.data || { kiosk: { settings: {} } };
    const st = d.kiosk.settings || {};
    const SL = { strict: 'Strict', normal: 'Normal', relaxed: 'Relaxed' };
    const GL = g => Number(g) ? g + ' min' : 'Off';
    modal('<div class="sht"><b style="font-size:18px">Settings</b><button id="cx">' + SV('x') + '</button></div>' +
      '<div class="srows"><button id="s1"><span>Device Name</span><em>' + esc(d.kiosk.name) + '</em>' + SV('right') + '</button>' +
      '<button id="s2"><span>Face Detection Check</span><em>' + SL[st.strict || 'normal'] + '</em>' + SV('right') + '</button>' +
      '<button id="s3"><span>Accidental Attendance Check</span><em>' + GL(st.gapMin) + '</em>' + SV('right') + '</button>' +
      '<button id="s4"><span>Blink Check</span><em>' + (st.blink === 'on' ? 'On' : 'Off') + '</em>' + SV('right') + '</button>' +
      '<button id="s6"><span>Attendance by</span><em>' + (st.scanMode === 'single' ? 'Single scan' : 'In & Out scans') + '</em>' + SV('right') + '</button>' +
      '<button id="s5" class="red"><span>Log Out</span>' + SV('right') + '</button></div>');
    on('cx', closeModal);
    const save = async patch => { try { await adminApi('saveKioskSettings', { kioskKey: K.key, settings: patch }); await refreshData(true); toast('Saved'); settingsSheet(); } catch (e) { toast(e.message, true); } };
    const pick = (title, opts, cur, fn) => {
      modal('<div class="sht"><b style="font-size:18px">' + esc(title) + '</b><button id="cx">' + SV('x') + '</button></div><div class="srows">' + opts.map(o => '<button data-v="' + esc(o[0]) + '"><span>' + esc(o[1]) + '</span>' + (String(o[0]) === String(cur) ? '<em style="color:var(--blue)">✓</em>' : '') + '</button>').join('') + '</div>');
      on('cx', settingsSheet);
      $$('#modalBody [data-v]').forEach(b => b.onclick = () => fn(b.dataset.v));
    };
    on('s1', () => {
      modal('<div class="sht"><b style="font-size:18px">Device Name</b><button id="cx">' + SV('x') + '</button></div><input type="text" id="dn2" value="' + esc(d.kiosk.name) + '" class="kinput"><div class="gap"></div><button class="kbtn" id="sv">Save</button>');
      on('cx', settingsSheet); on('sv', () => save({ name: val('dn2') }));
    });
    on('s2', () => pick('Face Detection Check', [['strict', 'Strict – fewer wrong matches'], ['normal', 'Normal'], ['relaxed', 'Relaxed – easier in poor light']], st.strict || 'normal', v => save({ strict: v })));
    on('s3', () => pick('Accidental Attendance Check', [['0', 'Off'], ['2', '2 minutes'], ['5', '5 minutes'], ['10', '10 minutes'], ['30', '30 minutes']], st.gapMin || '2', v => save({ gapMin: v })));
    on('s6', () => pick('Attendance by', [['inout', 'In & Out scans – first scan In, last scan Out (business half-day rule applies)'], ['single', 'Single scan = Present – later scans only save the Out time']], st.scanMode || 'inout', v => save({ scanMode: v })));
    on('s4', () => pick('Blink Check', [['off', 'Off'], ['on', 'On – staff must blink (stops photos being used)']], st.blink || 'off', v => save({ blink: v })));
    on('s5', () => {
      modal('<h3>Log out this kiosk?</h3><p class="muted">This device will stop taking attendance and the kiosk will be removed.' + (K.queue.length ? ' <b>' + K.queue.length + ' scan(s) are still waiting to upload and will be lost.</b>' : '') + '</p><button class="kbtn red" id="y">Log Out</button><div class="gap"></div><button class="kbtn ghost" id="n">Cancel</button>');
      on('n', settingsSheet);
      on('y', async () => {
        try { if (K.data) await adminApi('deleteKiosk', { id: K.data.kiosk.id }); } catch (_) { }
        ['sbk_key', 'sbk_data', 'sbk_queue', 'sbk_last'].forEach(k => ls(k, null));
        K.key = ''; K.data = null; K.queue = []; K.last = {}; K.admin = null; closeModal(); loginScreen('setup');
      });
    });
  }

  // ================= ENROLL (Configure Staff) =================
  async function enrollScreen(s, back) {
    K.mode = 'enroll'; document.body.className = 'k'; closeModal();
    app.innerHTML = '<div class="kbar"><button id="bk">' + SV('back') + '</button><h1>Configure Staff</h1></div><div class="kstage"><div class="vbox"><video id="v" autoplay muted playsinline></video><canvas id="fb"></canvas><div class="frame" id="fr"><i></i><i></i><i></i><i></i></div><div class="count hidden" id="cnt"></div></div>' +
      '<div class="kmsg" id="km"></div><div class="enrollsheet" id="es"><h3>' + esc(s.name) + '</h3><div class="muted" id="em">Starting camera…</div><div class="row2"><button class="kbtn ghost" id="gb">GO BACK</button><button class="kbtn" id="tp" disabled>TAKE PHOTO</button></div></div></div>';
    const v = $('#v'), fb = $('#fb'), km = $('#km');
    let alive = true;
    const leave = () => { alive = false; stopCamera(); back(); };
    on('bk', leave); on('gb', leave);
    try {
      $('#em').textContent = 'Opening camera…'; await withTimeout(startCamera(v), 20000, 'Camera did not open. Allow camera for this site and try again.');
      await loadModels(t => { const x = $('#em'); if (x) x.textContent = t; });
    } catch (e) { $('#em').textContent = e.message; return; }
    $('#em').textContent = 'Please stand in front of the camera in good light, then tap Take Photo.';
    $('#tp').disabled = false;
    (async function watch() {
      while (alive && K.mode === 'enroll') {
        if (!K.capturing) { try { const r = await faceapi.detectSingleFace(v, detOpts()); drawBox(fb, v, r ? r.box : null); $('#fr').className = 'frame' + (r ? ' ok' : ''); } catch (_) { } }
        await sleep(200);
      }
    })();
    on('tp', async () => {
      K.capturing = true; $('#es').classList.add('hidden');
      const cnt = $('#cnt'); cnt.classList.remove('hidden');
      km.textContent = 'Please stand in front of camera';
      for (let i = 3; i >= 1; i--) { cnt.textContent = i; await sleep(700); }
      cnt.classList.add('hidden');
      const msgs = ['Perfect, hold still', 'Turn your head slightly left', 'Now slightly right', 'Look straight again'];
      const ds = []; let thumb = ''; let tries = 0;
      while (ds.length < 4 && tries < 40 && alive) {
        km.textContent = msgs[ds.length]; tries++;
        const r = await faceapi.detectSingleFace(v, detOpts()).withFaceLandmarks(true).withFaceDescriptor();
        drawBox(fb, v, r ? r.detection.box : null);
        if (r && r.detection.score > 0.6 && r.detection.box.width > v.videoWidth * 0.2) {
          ds.push(Array.from(r.descriptor));
          if (!thumb) thumb = snapFace(v, r.detection.box, 160);
          $('#fr').className = 'frame ok'; await sleep(900);
        } else { $('#fr').className = 'frame bad'; await sleep(300); }
      }
      K.capturing = false;
      if (ds.length < 3) { km.textContent = 'Face not clear. Please try again in better light.'; await sleep(1800); km.textContent = ''; $('#es').classList.remove('hidden'); return; }
      km.textContent = 'Adding Face...';
      try {
        await adminApi('enrollFace', { userId: s.id, descriptors: ds, thumb: thumb });
        stopCamera();
        if (K.key) await refreshData(true);
        toast('Face added for ' + s.name);
        alive = false; K.sub = 'yes'; back();
      } catch (e) { km.textContent = e.message; await sleep(2000); km.textContent = ''; $('#es').classList.remove('hidden'); }
    });
  }

  async function directEnroll(userId) {
    const tok = ls('sb_token');
    if (!tok) { app.innerHTML = '<div class="login"><div class="err">Please log in to the StaffBook app first.</div><a class="btn" href="./">Open StaffBook</a></div>'; return; }
    K.admin = { token: tok };
    try {
      const f = await adminApi('faceStatus', { userId: userId });
      if (!f.canEnroll) throw new Error('You do not have permission to enroll faces');
      enrollScreen({ id: userId, name: f.name }, () => { K.admin = null; location.href = './#/user/' + userId; });
    } catch (e) { app.innerHTML = '<div class="login"><div class="err">' + esc(e.message) + '</div><a class="btn" href="./">Back to StaffBook</a></div>'; }
  }

  // ================= SCAN (kiosk mode) =================
  async function scanScreen() {
    K.mode = 'scan'; document.body.className = 'k'; closeModal();
    const d = K.data;
    const title = d ? ((d.kiosk.firms || []).map(f => f.name).join(', ') || d.kiosk.name) : 'Kiosk';
    app.innerHTML = '<div class="kbar"><h1>' + esc(title) + '</h1><button id="adm">OPEN ADMIN VIEW</button></div>' +
      '<div class="kstage" id="stage"><div class="vbox"><video id="v" autoplay muted playsinline></video><canvas id="fb"></canvas><div class="frame" id="fr"><i></i><i></i><i></i><i></i></div><div class="kfoot hidden" id="kfoot"></div></div><div class="kmsg" id="km">Initializing system…</div></div>';
    on('adm', () => { stopCamera(); K.mode = ''; loginScreen('admin', true); });
    $('#stage').addEventListener('click', () => { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => { }); });
    updateFoot(); startGps(); keepAwake();
    const v = $('#v'), km = $('#km'), fr = $('#fr'), fb = $('#fb');
    const say = t => { if (K.mode === 'scan') km.innerHTML = esc(t); };
    const retryBtn = (msg, extra) => {
      km.innerHTML = esc(msg) + (extra ? '<small>' + extra + '</small>' : '') + '<div style="margin-top:12px"><button class="kbtn" id="kRetry" style="width:auto;padding:10px 26px">Retry</button></div>';
      on('kRetry', e => { e.stopPropagation(); scanScreen(); });
    };
    // 1) camera first, so the person sees it working straight away
    say('Opening camera…');
    try { await withTimeout(startCamera(v), 20000, 'Camera did not open'); }
    catch (e) {
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      return retryBtn(denied ? 'Camera permission is blocked' : 'Camera could not be opened (' + (e.message || e.name || 'error') + ')',
        denied ? 'Chrome ⋮ → Settings → Site settings → Camera → allow this site. Then tap Retry.' : 'Close other apps using the camera, then tap Retry.');
    }
    // 2) staff data (also tells us if this kiosk still exists)
    if (navigator.onLine) {
      say('Getting staff list…');
      try { await refreshData(true); }
      catch (e) {
        if (e.code === 'KIOSK') {
          stopCamera();
          km.innerHTML = esc(e.message) + (K.queue.length ? '<small>' + K.queue.length + ' scan(s) on this phone could not be uploaded and will be cleared.</small>' : '') +
            '<div style="margin-top:12px"><button class="kbtn" id="kSetup" style="width:auto;padding:10px 26px">Set up this kiosk again</button></div>';
          on('kSetup', ev => { ev.stopPropagation(); resetKiosk(); });
          return;
        }
      }
    }
    if (!K.data) return retryBtn('No staff data yet', 'Connect this phone to the internet, then tap Retry.');
    // 3) face engine
    try { await loadModels(say); }
    catch (e) { return retryBtn(e.message); }
    buildMatcher();
    syncQueue();
    const S = K.data.kiosk.settings || {};
    const thr = THR[S.strict] || THR.normal;
    let lastId = '', streak = 0, unknownSince = 0;
    const idle = () => { fr.className = 'frame'; km.innerHTML = matcher.length ? '' : 'No faces enrolled yet<small>Open Admin View to add staff faces</small>'; };
    idle();
    let lastRefresh = Date.now();
    while (K.mode === 'scan') {
      await sleep(150);
      if (K.mode !== 'scan' || !K.stream || v.readyState < 2) continue;
      if (Date.now() - lastRefresh > 30 * 60000 && navigator.onLine) { lastRefresh = Date.now(); refreshData(true).then(buildMatcher).catch(() => { }); }
      let r = null;
      try { r = await faceapi.detectSingleFace(v, detOpts()).withFaceLandmarks(true).withFaceDescriptor(); } catch (_) { continue; }
      drawBox(fb, v, r ? r.detection.box : null);
      if (!r) { streak = 0; lastId = ''; unknownSince = 0; idle(); continue; }
      if (r.detection.box.width < v.videoWidth * 0.18) { fr.className = 'frame'; km.innerHTML = 'Please come closer'; continue; }
      if (!matcher.length) continue;
      const m = bestMatch(r.descriptor);
      const good = m.best && m.best.dist < thr && (!m.second || m.second.dist - m.best.dist > 0.04);
      if (!good) {
        streak = 0; lastId = '';
        if (!unknownSince) unknownSince = Date.now();
        if (Date.now() - unknownSince > 2500) { fr.className = 'frame bad'; km.innerHTML = '<span class="bad">Face not recognised</span><small>Stand still in good light, or ask the admin to enroll you</small>'; }
        continue;
      }
      unknownSince = 0;
      if (m.best.s.id === lastId) streak++; else { lastId = m.best.s.id; streak = 1; }
      fr.className = 'frame ok';
      km.innerHTML = '<span class="ok">Perfect, hold still</span>';
      if (streak < 2) continue;
      streak = 0; lastId = '';
      const s = m.best.s;
      if (S.blink === 'on') {
        const okBlink = await blinkCheck(v, km, s);
        if (!okBlink) { fr.className = 'frame bad'; km.innerHTML = '<span class="bad">Blink not detected</span><small>Please try again</small>'; await sleep(1500); idle(); continue; }
      }
      drawBox(fb, v, null);
      await markAttendance(s, v);
      idle();
    }
  }

  async function blinkCheck(v, km, s) {
    km.innerHTML = '<span class="ok">' + esc(s.name) + ' – please blink your eyes</span>';
    const t0 = Date.now(); let base = 0, closed = false;
    while (Date.now() - t0 < 5000 && K.mode === 'scan') {
      let r = null;
      try { r = await faceapi.detectSingleFace(v, detOpts()).withFaceLandmarks(true); } catch (_) { }
      if (r) {
        const e = ear(r.landmarks.positions);
        if (!base || e > base) base = base ? base * 0.8 + e * 0.2 : e;
        if (base && e < base * 0.72) closed = true;
        if (closed && e > base * 0.88) return true;
      }
      await sleep(60);
    }
    return false;
  }

  async function markAttendance(s, v) {
    const ts = Date.now();
    const gap = Number((K.data.kiosk.settings || {}).gapMin || 0) * 60000;
    const prev = K.last[s.id];
    if (gap && prev && ts - prev.ts < gap) { await showResult(s, 'warn', 'Already Marked At ' + t12ms(prev.ts), prev.label || ''); return; }
    const photo = snap(v, 320).toDataURL('image/jpeg', 0.6);
    const q = { offlineId: s.id.slice(-4) + ts.toString(36), userId: s.id, ts: ts, lat: K.pos ? K.pos.lat : '', lng: K.pos ? K.pos.lng : '', acc: K.pos ? K.pos.acc : '', photo: photo };
    let res = null;
    if (navigator.onLine && K.queue.length) await syncQueue();
    if (navigator.onLine && !K.queue.length) {
      try { res = await api('kioskPunch', Object.assign({ kioskKey: K.key }, q), { quiet: true }); }
      catch (e) { if (!e.net) { await showResult(s, 'err', e.message, ''); return; } }
    }
    if (!res) { K.queue.push(q); saveQueue(); updateFoot(); syncQueue(); }
    if (res && res.result === 'repeat') { K.last[s.id] = { ts: ts, label: res.label }; jset('sbk_last', K.last); await showResult(s, 'warn', 'Already Marked At ' + t12(res.time), res.label); return; }
    if (res && res.result === 'done') { await showResult(s, 'warn', ((K.data && K.data.kiosk.settings) || {}).scanMode === 'single' ? 'Already Marked Today' : 'Already Punched Out Today', ''); return; }
    K.last[s.id] = { ts: ts, label: res ? res.label : '' }; jset('sbk_last', K.last);
    await showResult(s, 'ok', 'Marked Attendance At ' + t12ms(ts), res ? res.label : 'Saved offline – will upload automatically');
  }

  async function showResult(s, kind, big, small) {
    const el = document.createElement('div');
    el.className = 'kdone ' + kind;
    el.innerHTML = '<div class="arc"></div><div class="kav big" style="' + (s.thumb ? 'background-image:url(' + s.thumb + ')' : '') + '">' + (s.thumb ? '' : SV('user')) + '</div><h2>' + esc(s.name) + '</h2><p>' + esc(big) + '</p>' + (small ? '<small>' + esc(small) + '</small>' : '');
    document.body.appendChild(el);
    try { if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 120 : [80, 60, 80]); } catch (_) { }
    await sleep(kind === 'ok' ? 2400 : 2200);
    el.remove();
  }

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  window.addEventListener('hashchange', route);
  route();
})();
