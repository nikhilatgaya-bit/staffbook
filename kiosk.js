/* StaffBook – Face Kiosk. Developed by : Nikhil */
(function () {
  'use strict';
  const CFG = window.SB_CONFIG || {};
  const app = document.getElementById('app');
  const THR = { strict: 0.42, normal: 0.48, relaxed: 0.55 };
  const K = {
    key: ls('sbk_key') || '',
    data: jget('sbk_data'),
    queue: jget('sbk_queue') || [],
    last: jget('sbk_last') || {},
    admin: null,           // { token, name, profile } – only while admin view is open
    mode: '',
    stream: null,
    pos: null,
    modelsReady: false
  };

  // ---------------- small helpers ----------------
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { return null; } }
  function jget(k) { try { return JSON.parse(ls(k) || 'null'); } catch (_) { return null; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function on(id, fn) { const e = document.getElementById(id); if (e) e.onclick = fn; }
  function val(id) { const e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function initials(n) { return String(n || '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase(); }
  function t12(ms) { return new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase(); }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  let lc = 0;
  function loading(onn) { lc += onn ? 1 : -1; document.getElementById('loader').classList.toggle('hidden', lc <= 0); }
  let tt;
  function toast(m, bad) { const t = document.getElementById('toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), bad ? 4500 : 2500); }
  function modal(h) { document.getElementById('modalBody').innerHTML = h; document.getElementById('modal').classList.remove('hidden'); }
  function closeModal() { document.getElementById('modal').classList.add('hidden'); }
  document.getElementById('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  function device() { const u = navigator.userAgent; const m = u.match(/\(([^)]+)\)/); return ('Kiosk ' + (m ? m[1] : u)).slice(0, 80); }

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

  // ---------------- face models ----------------
  async function loadModels(msgEl) {
    if (K.modelsReady) return;
    if (!window.faceapi) throw new Error('Face library did not load');
    if (msgEl) msgEl.textContent = 'Initializing system…';
    try { await faceapi.tf.setBackend('webgl'); } catch (_) { }
    await faceapi.tf.ready();
    await faceapi.nets.tinyFaceDetector.loadFromUri('face');
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri('face');
    await faceapi.nets.faceRecognitionNet.loadFromUri('face');
    K.modelsReady = true;
  }
  const detOpts = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });

  async function startCamera(video) {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Camera not supported on this browser');
    K.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = K.stream;
    video.setAttribute('playsinline', ''); video.muted = true;
    await video.play();
    await sleep(300);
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
    const g = c.getContext('2d');
    const pad = box.width * 0.35;
    const sx = Math.max(0, box.x - pad), sy = Math.max(0, box.y - pad * 1.2), sw = Math.min(video.videoWidth - sx, box.width + pad * 2), sh = sw;
    g.translate(size, 0); g.scale(-1, 1); g.drawImage(video, sx, sy, sw, sh, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.7);
  }

  // Eye aspect ratio (for the blink check)
  function ear(pts) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const e = p => (d(p[1], p[5]) + d(p[2], p[4])) / (2 * d(p[0], p[3]));
    return (e(pts.slice(36, 42)) + e(pts.slice(42, 48))) / 2;
  }

  // ---------------- GPS & wake lock ----------------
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
    K.data = j; jset('sbk_data', j);
    buildMatcher();
    return j;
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

  // ================= LOGIN (setup / admin view) =================
  function loginScreen(purpose) {
    stopCamera(); K.mode = 'login';
    document.body.className = '';
    const st = { step: 'mobile', mobile: ls('sb_mobile') || '', sentTo: '' };
    const draw = (msg) => {
      let b = '';
      if (st.step === 'mobile') b = '<label class="f"><span>Mobile number</span><input type="tel" id="mob" maxlength="10" inputmode="numeric" value="' + esc(st.mobile) + '"></label><button class="btn" id="go">Get OTP on WhatsApp</button><div class="center"><button class="link" id="pw">Login with password</button></div>';
      if (st.step === 'otp') b = '<div class="muted center" style="margin-bottom:10px">OTP sent to ' + esc(st.sentTo) + '</div><label class="f"><input type="tel" id="otp" class="otp" maxlength="6" inputmode="numeric" autocomplete="one-time-code"></label><button class="btn" id="vf">Continue</button><div class="center"><button class="link" id="pw">Login with password</button></div>';
      if (st.step === 'pwd') b = '<label class="f"><span>Mobile number</span><input type="tel" id="mob" maxlength="10" inputmode="numeric" value="' + esc(st.mobile) + '"></label><label class="f"><span>Password</span><input type="password" id="pwd"></label><button class="btn" id="pl">Login</button><div class="center"><button class="link" id="otpB">Login with OTP</button></div>';
      app.innerHTML = '<div class="login"><div class="logo"><img src="icon-192.png" alt=""><h2>' + (purpose === 'setup' ? 'Kiosk Setup' : 'Admin View') + '</h2><div class="muted">' +
        (purpose === 'setup' ? 'Log in as an admin or manager to set up this device' : 'Admin or manager login required') + '</div></div>' + (msg ? '<div class="warnbox">' + esc(msg) + '</div>' : '') + b +
        (purpose !== 'setup' ? '<div class="center"><button class="link" id="bk">← Back to kiosk</button></div>' : '') + '<div class="credit">Developed by : Nikhil</div></div>';
      on('bk', () => scanScreen());
      on('pw', () => { st.step = 'pwd'; draw(); });
      on('otpB', () => { st.step = 'mobile'; draw(); });
      on('go', async () => { st.mobile = val('mob'); try { const j = await api('sendOtp', { mobile: st.mobile }); st.sentTo = j.sentTo; st.step = 'otp'; draw(j.helperOnline === false ? 'WhatsApp service looks offline. Use password if the OTP does not arrive.' : ''); } catch (e) { draw(e.message); } });
      on('vf', async () => { try { done(await api('verifyOtp', { mobile: st.mobile, otp: val('otp'), device: device() })); } catch (e) { draw(e.message); } });
      on('pl', async () => { st.mobile = val('mob'); try { done(await api('loginPassword', { mobile: st.mobile, password: $('#pwd').value, device: device() })); } catch (e) { draw(e.message); } });
    };
    const done = async j => {
      if (j.profile.mustChange) return draw('Please open the main StaffBook app once and set your own password first.');
      K.admin = { token: j.token, name: j.profile.name, profile: j.profile };
      if (purpose === 'setup') return selectFirms();
      try { await adminApi('kioskAdmin', { kioskKey: K.key }); adminView(); }
      catch (e) { K.admin = null; draw(e.message); }
    };
    draw();
  }

  function kioskFirms() { const p = K.admin.profile; return p.firms.filter(f => f.active && (p.role === 'admin' || p.role === 'mainadmin' || p.perms.indexOf('kiosk') >= 0)); }

  function selectFirms() {
    const firms = kioskFirms();
    if (!firms.length) { K.admin = null; return loginScreen('setup'); }
    app.innerHTML = '<div class="top"><h1>Select Business</h1></div><div class="wrap">' +
      '<div class="card">' + firms.map(f => '<label class="chk"><input type="checkbox" class="fm" value="' + esc(f.id) + '"> ' + esc(f.name) + '</label>').join('') + '</div>' +
      '<label class="f"><span>Kiosk name</span><input type="text" id="kn" placeholder="e.g. Godown gate"></label>' +
      '<div class="muted" style="margin-bottom:12px">This kiosk will recognise only the staff of the businesses you tick.</div>' +
      '<button class="btn" id="pr">Proceed</button></div>';
    on('pr', async () => {
      const fs = $$('.fm:checked').map(x => x.value);
      if (!fs.length) return toast('Select at least one business', true);
      try {
        const j = await adminApi('registerKiosk', { firms: fs, name: val('kn') || 'Kiosk' });
        K.key = j.kioskKey; ls('sbk_key', K.key);
        fetching(); await refreshData(true); adminView();
      } catch (e) { toast(e.message, true); }
    });
  }

  function fetching() { app.innerHTML = '<div class="loadingK" style="background:#fff;color:#1b2a35"><div class="spin"></div><b>Fetching your data…</b><div class="muted">Please wait while we download your staff\'s face data.</div></div>'; }

  // ================= ADMIN VIEW =================
  async function adminView(tab) {
    stopCamera(); K.mode = 'admin'; document.body.className = '';
    if (!K.admin) return loginScreen('admin');
    K.tab = tab || K.tab || 'no';
    if (!K.data) { fetching(); try { await refreshData(true); } catch (e) { toast(e.message, true); } }
    const d = K.data || { staff: [], kiosk: { name: 'Kiosk' } };
    const list = d.staff.filter(s => K.tab === 'no' ? !s.enrolled : s.enrolled);
    app.innerHTML = '<div class="top"><h1>' + esc(d.kiosk.name) + '</h1><button class="back" id="rf" title="Refresh">⟳</button><button class="back" id="stg" title="Settings">⚙</button></div><div class="wrap">' +
      '<div class="muted" style="margin:-4px 0 10px">' + esc((d.kiosk.firms || []).map(f => f.name).join(', ')) + (K.queue.length ? ' · <b>' + K.queue.length + ' scan(s) waiting to upload</b>' : '') + '</div>' +
      '<div class="tabs"><button data-t="no" class="' + (K.tab === 'no' ? 'on' : '') + '">Not Enrolled (' + d.staff.filter(s => !s.enrolled).length + ')</button><button data-t="yes" class="' + (K.tab === 'yes' ? 'on' : '') + '">Enrolled (' + d.staff.filter(s => s.enrolled).length + ')</button></div>' +
      '<input type="text" class="search" id="q" placeholder="Search by staff name">' +
      list.map(s => '<div class="li" data-id="' + esc(s.id) + '" data-n="' + esc(s.name.toLowerCase()) + '"><div class="avs" style="' + (s.thumb ? 'background-image:url(' + s.thumb + ')' : '') + '">' + (s.thumb ? '' : esc(initials(s.name))) + '</div><div class="t"><b>' + esc(s.name) + '</b><small>' + esc(s.firm) + '</small></div>' +
        '<span class="st-tag ' + (s.enrolled ? 'yes">Enrolled' : 'no">Not configured') + '</span><span class="chev">›</span></div>').join('') +
      (list.length ? '' : '<div class="card muted center">' + (K.tab === 'no' ? 'Everyone is enrolled 🎉' : 'Nobody enrolled yet.') + '</div>') +
      '<div style="height:90px"></div></div><button class="camfab" id="cam" title="Start kiosk">📷</button>';
    $$('.tabs button').forEach(b => b.onclick = () => adminView(b.dataset.t));
    $('#q').oninput = e => { const q = e.target.value.toLowerCase(); $$('.li').forEach(c => c.classList.toggle('hidden', c.dataset.n.indexOf(q) < 0)); };
    $$('.li').forEach(li => li.onclick = () => staffSheet(d.staff.find(s => s.id === li.dataset.id)));
    on('rf', async () => { try { await refreshData(); adminView(); toast('Updated'); } catch (e) { toast(e.message, true); } });
    on('stg', settingsSheet);
    on('cam', () => { const a = K.admin; K.admin = null; if (a) api('logout', { token: a.token }, { quiet: true }).catch(() => { }); scanScreen(); });
  }

  function staffSheet(s) {
    modal('<div class="center"><div class="avs" style="width:90px;height:90px;margin:0 auto 8px;' + (s.thumb ? 'background-image:url(' + s.thumb + ')' : '') + '">' + (s.thumb ? '' : esc(initials(s.name))) + '</div><h3>' + esc(s.name) + '</h3><div class="muted">' + esc(s.firm) + (s.enrolled ? ' · enrolled ' + esc(s.at) : '') + '</div></div><div class="gap"></div>' +
      '<button class="btn" id="en">' + (s.enrolled ? 'Re-take face' : 'Add face') + '</button>' +
      (s.enrolled ? '<div class="gap"></div><button class="btn warn" id="rm">Remove face</button>' : '') + '<div class="gap"></div><button class="btn ghost" id="cl">Close</button>');
    on('cl', closeModal);
    on('en', () => { closeModal(); enrollScreen(s, () => adminView()); });
    on('rm', async () => { try { await adminApi('removeFace', { userId: s.id }); closeModal(); await refreshData(true); adminView(); toast('Face removed'); } catch (e) { toast(e.message, true); } });
  }

  function settingsSheet() {
    const st = (K.data && K.data.kiosk.settings) || {};
    modal('<h3>Settings</h3><div class="gap"></div>' +
      '<label class="f"><span>Device name</span><input type="text" id="sn" value="' + esc(K.data ? K.data.kiosk.name : '') + '"></label>' +
      '<label class="f"><span>Face match</span><select id="ss"><option value="strict">Strict (fewer wrong matches)</option><option value="normal">Normal</option><option value="relaxed">Relaxed (easier in poor light)</option></select></label>' +
      '<label class="f"><span>Blink check (stops photos being used)</span><select id="sb"><option value="off">Off</option><option value="on">On – staff must blink</option></select></label>' +
      '<label class="f"><span>Accidental attendance check – ignore a repeat scan within (minutes)</span><input type="number" id="sg" min="0" max="60" value="' + esc(st.gapMin || 2) + '"></label>' +
      '<button class="btn" id="sv">Save</button><div class="gap"></div><button class="btn warn" id="lo">Log out this kiosk</button><div class="gap"></div><button class="btn ghost" id="cl">Close</button>');
    $('#ss').value = st.strict || 'normal'; $('#sb').value = st.blink || 'off';
    on('cl', closeModal);
    on('sv', async () => {
      try { await adminApi('saveKioskSettings', { kioskKey: K.key, settings: { name: val('sn'), strict: $('#ss').value, blink: $('#sb').value, gapMin: val('sg') } }); await refreshData(true); closeModal(); adminView(); toast('Saved'); }
      catch (e) { toast(e.message, true); }
    });
    on('lo', () => {
      modal('<h3>Log out this kiosk?</h3><p class="muted">This device will stop taking attendance and the kiosk will be removed.' + (K.queue.length ? ' <b>' + K.queue.length + ' scan(s) are still waiting to upload and will be lost.</b>' : '') + '</p><button class="btn warn" id="y">Log out</button><div class="gap"></div><button class="btn ghost" id="n">Cancel</button>');
      on('n', closeModal);
      on('y', async () => {
        try { if (K.data) await adminApi('deleteKiosk', { id: K.data.kiosk.id }); } catch (_) { }
        ['sbk_key', 'sbk_data', 'sbk_queue', 'sbk_last'].forEach(k => ls(k, null));
        K.key = ''; K.data = null; K.queue = []; K.last = {}; K.admin = null; closeModal(); loginScreen('setup');
      });
    });
  }

  // ================= ENROLL =================
  async function enrollScreen(s, back) {
    K.mode = 'enroll'; document.body.className = 'k';
    app.innerHTML = '<div class="kbar"><button id="bk">←</button><h1>Configure Staff</h1></div><div class="stage"><video id="v" autoplay muted playsinline></video><div class="frame" id="fr"><i></i><i></i><i></i><i></i></div><div class="count hidden" id="cnt"></div>' +
      '<div class="enrollsheet" id="es"><h3>' + esc(s.name) + '</h3><div class="muted" id="em">Starting camera…</div><div class="row2"><button class="btn ghost" id="gb">GO BACK</button><button class="btn" id="tp" disabled>TAKE PHOTO</button></div></div></div>';
    const v = $('#v');
    let alive = true;
    const leave = () => { alive = false; stopCamera(); back(); };
    on('bk', leave); on('gb', leave);
    try { await loadModels($('#em')); await startCamera(v); } catch (e) { $('#em').textContent = e.message; return; }
    $('#em').textContent = 'Stand in front of the camera in good light, then tap Take Photo.';
    $('#tp').disabled = false;
    // live face box feedback
    (async function watch() {
      while (alive && K.mode === 'enroll' && !K.capturing) {
        try { const r = await faceapi.detectSingleFace(v, detOpts()); $('#fr').className = 'frame' + (r ? ' ok' : ''); } catch (_) { }
        await sleep(250);
      }
    })();
    on('tp', async () => {
      K.capturing = true; $('#es').classList.add('hidden');
      const cnt = $('#cnt'); cnt.classList.remove('hidden');
      for (let i = 3; i >= 1; i--) { cnt.textContent = i; await sleep(700); }
      cnt.classList.add('hidden');
      const msgs = ['Perfect, hold still', 'Turn your head slightly left', 'Now slightly right', 'Look straight again'];
      const ds = []; let thumb = '';
      const hint = document.createElement('div'); hint.className = 'kmsg'; $('.stage').appendChild(hint);
      let tries = 0;
      while (ds.length < 4 && tries < 40 && alive) {
        hint.textContent = msgs[ds.length];
        tries++;
        const r = await faceapi.detectSingleFace(v, detOpts()).withFaceLandmarks(true).withFaceDescriptor();
        if (r && r.detection.score > 0.6 && r.detection.box.width > v.videoWidth * 0.2) {
          ds.push(Array.from(r.descriptor));
          if (!thumb) thumb = snapFace(v, r.detection.box, 160);
          $('#fr').className = 'frame ok';
          await sleep(900);
        } else { $('#fr').className = 'frame bad'; await sleep(300); }
      }
      K.capturing = false;
      if (ds.length < 3) { hint.textContent = 'Face not clear. Please try again in better light.'; await sleep(1800); hint.remove(); $('#es').classList.remove('hidden'); return; }
      hint.textContent = 'Adding face…';
      try {
        await adminApi('enrollFace', { userId: s.id, descriptors: ds, thumb: thumb });
        stopCamera();
        if (K.key) await refreshData(true);
        toast('Face added for ' + s.name);
        alive = false; back();
      } catch (e) { hint.textContent = e.message; await sleep(2000); hint.remove(); $('#es').classList.remove('hidden'); }
    });
  }

  // Opened from the main app (staff form → Enroll face), using the main app login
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
    app.innerHTML = '<div class="kbar"><h1>' + esc(d ? d.kiosk.name : 'Kiosk') + '</h1><button id="adm">OPEN ADMIN VIEW</button></div>' +
      '<div class="stage" id="stage"><video id="v" autoplay muted playsinline></video><div class="frame" id="fr"><i></i><i></i><i></i><i></i></div><div class="kfoot hidden" id="kfoot"></div><div class="kmsg" id="km">Initializing system…</div></div>';
    on('adm', () => { stopCamera(); loginScreen('admin'); });
    $('#stage').addEventListener('click', () => { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => { }); });
    updateFoot(); startGps(); keepAwake();
    const v = $('#v'), km = $('#km'), fr = $('#fr');
    try {
      await loadModels(km);
      if (navigator.onLine) { try { await refreshData(true); } catch (e) { if (e.code === 'KIOSK') { km.textContent = e.message; return; } } }
      if (!K.data) { km.textContent = 'No staff data yet. Connect to the internet once.'; return; }
      buildMatcher();
      await startCamera(v);
    } catch (e) { km.innerHTML = esc(e.message) + '<small>Allow camera access for this app and reopen it.</small>'; return; }
    syncQueue();
    if (!matcher.length) { km.innerHTML = 'No faces enrolled yet<small>Open Admin View to add staff faces</small>'; }
    const S = K.data.kiosk.settings || {};
    const thr = THR[S.strict] || THR.normal;
    let lastId = '', streak = 0, unknownSince = 0;
    const idle = () => { fr.className = 'frame'; km.innerHTML = 'Look at the camera to mark attendance<small>' + esc(K.data.kiosk.name) + '</small>'; };
    if (matcher.length) idle();
    let lastRefresh = Date.now();
    while (K.mode === 'scan') {
      await sleep(180);
      if (K.mode !== 'scan' || !K.stream || v.readyState < 2) continue;
      if (Date.now() - lastRefresh > 30 * 60000 && navigator.onLine) { lastRefresh = Date.now(); refreshData(true).then(buildMatcher).catch(() => { }); }
      let r = null;
      try { r = await faceapi.detectSingleFace(v, detOpts()).withFaceLandmarks(true).withFaceDescriptor(); } catch (_) { continue; }
      if (!r) { streak = 0; lastId = ''; unknownSince = 0; if (matcher.length) idle(); continue; }
      if (r.detection.box.width < v.videoWidth * 0.18) { fr.className = 'frame'; km.innerHTML = 'Please come closer'; continue; }
      if (!matcher.length) continue;
      const m = bestMatch(r.descriptor);
      const good = m.best && m.best.dist < thr && (!m.second || m.second.dist - m.best.dist > 0.04);
      if (!good) {
        streak = 0; lastId = '';
        if (!unknownSince) unknownSince = Date.now();
        if (Date.now() - unknownSince > 2500) { fr.className = 'frame bad'; km.innerHTML = 'Face not recognised<small>Stand still in good light, or ask the admin to enroll you</small>'; }
        continue;
      }
      unknownSince = 0;
      if (m.best.s.id === lastId) streak++; else { lastId = m.best.s.id; streak = 1; }
      fr.className = 'frame ok';
      km.innerHTML = 'Hold still…';
      if (streak < 2) continue;
      streak = 0; lastId = '';
      const s = m.best.s;
      if (S.blink === 'on') {
        const okBlink = await blinkCheck(v, km, s);
        if (!okBlink) { fr.className = 'frame bad'; km.innerHTML = 'Blink not detected<small>Please try again</small>'; await sleep(1500); idle(); continue; }
      }
      await markAttendance(s, v);
      if (matcher.length) idle();
    }
  }

  async function blinkCheck(v, km, s) {
    km.innerHTML = esc(s.name) + ' – please blink your eyes';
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
    const gap = Number((K.data.kiosk.settings || {}).gapMin || 2) * 60000;
    const prev = K.last[s.id];
    if (prev && ts - prev.ts < gap) { await showResult(s, 'warn', 'Already marked at ' + t12(prev.ts), prev.label || ''); return; }
    const photo = snap(v, 320).toDataURL('image/jpeg', 0.6);
    const q = { offlineId: s.id.slice(-4) + ts.toString(36), userId: s.id, ts: ts, lat: K.pos ? K.pos.lat : '', lng: K.pos ? K.pos.lng : '', acc: K.pos ? K.pos.acc : '', photo: photo };
    let res = null;
    if (navigator.onLine && K.queue.length) await syncQueue();
    if (navigator.onLine && !K.queue.length) {
      try { res = await api('kioskPunch', Object.assign({ kioskKey: K.key }, q), { quiet: true }); }
      catch (e) { if (!e.net) { await showResult(s, 'err', e.message, ''); return; } }
    }
    if (!res) { K.queue.push(q); saveQueue(); updateFoot(); syncQueue(); }
    if (res && res.result === 'repeat') { K.last[s.id] = { ts: ts, label: res.label }; jset('sbk_last', K.last); await showResult(s, 'warn', 'Already marked at ' + res.time, res.label); return; }
    if (res && res.result === 'done') { await showResult(s, 'warn', 'Already punched out today', ''); return; }
    K.last[s.id] = { ts: ts, label: res ? res.label : '' }; jset('sbk_last', K.last);
    await showResult(s, 'ok', (res ? res.label : 'Marked attendance') + ' at ' + t12(ts), res ? '' : 'Saved offline – will upload automatically');
  }

  async function showResult(s, kind, big, small) {
    const el = document.createElement('div');
    el.className = 'done ' + (kind === 'ok' ? '' : kind);
    el.innerHTML = '<div class="band"></div><div class="ph" style="' + (s.thumb ? 'background-image:url(' + s.thumb + ')' : '') + '"></div><h2>' + esc(s.name) + '</h2><div class="big">' + esc(big) + '</div>' + (small ? '<p>' + esc(small) + '</p>' : '');
    document.body.appendChild(el);
    try { if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 120 : [80, 60, 80]); } catch (_) { }
    await sleep(kind === 'ok' ? 2600 : 2200);
    el.remove();
  }

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
  window.addEventListener('hashchange', route);
  route();
})();
