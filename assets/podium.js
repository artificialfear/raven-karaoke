/* Podium page (teacher iPad). Plays the board's video with no sound and keeps it in step.
   The host page publishes "this video's 0:00 was at clock time X", so the iPad can work out the right spot
   by itself and slow internet only delays news (pause, stop), never the words. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), saved = RK.store('rk_podium') || {};
  let codes = [RK.qs.get('c'), saved.code, saved.next].filter(Boolean).map((c) => c.toUpperCase()), code = '', next = saved.next || '', nudge = saved.nudge || 0;
  let D = { s: 'n' }, player = null, ready = false, on = false, loaded = '', warm = false, misses = 0, lastGood = 0, bad = '';
  let samples = [], settle = 0, rateUntil = 0, lead = 300, seeked = false, prev = 0, stubborn = 0, playTry = 0, stuckAt = 0;
  const keep = () => RK.store('rk_podium', { code, next, nudge });
  $('code').value = codes[0] || '';

  /* ---------- news from the host page ---------- */
  function read(list) {
    let d = { s: 'n' };
    list.forEach((x) => {
      if (x.slice(0, 2) === '@n') { if (next !== x.slice(2)) { next = x.slice(2); keep(); } }
      if (x.slice(0, 2) === '@p') { const s = x[2]; if (s !== 'n') d = { s, v: x.slice(3, 14), a: parseInt(x.slice(15), 36) || 0 }; }
    });
    if (d.s !== D.s || d.v !== D.v || Math.abs((d.a || 0) - (D.a || 0)) > 400) { samples = []; settle = 0; stuckAt = 0; if (d.v !== D.v) bad = ''; }
    D = d;
  }
  let polling = false, pollT = 0;
  function poll() {
    if (polling || !codes.length) return;
    polling = true;
    const c = codes[0];
    RK.get({ action: 'state', code: c }).then((r) => {
      if (!r.ok) throw new Error(r.error);
      if (!r.codeOk) {
        codes.shift();
        if (next && next !== c && codes.indexOf(next) < 0) codes.push(next); // the host started a new group
        if (!codes.length) { on = false; code = ''; D = { s: 'n' }; $('start').classList.remove('hidden'); $('msg').textContent = 'That code isn\'t right. Check the big screen.'; }
        return;
      }
      if (code !== c) { code = c; codes = [c]; keep(); }
      misses = 0; lastGood = Date.now(); $('start').classList.add('hidden');
      read(r.hide || []);
    }).catch(() => { if (++misses > 2 && !code) $('msg').textContent = 'Can\'t connect. Still trying.'; })
      .then(() => { polling = false; clearTimeout(pollT); if (codes.length) pollT = setTimeout(poll, misses ? 1500 : 900); });
  }

  /* ---------- player ---------- */
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', { width: '100%', height: '100%', playerVars: { autoplay: 0, mute: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, origin: location.origin },
      events: { onReady: () => { ready = true; player.mute(); }, onApiChange: noCaptions, onStateChange: noCaptions, onError: () => { bad = loaded; } } });
  };
  const yt = RK.el('script', { src: 'https://www.youtube.com/iframe_api' });
  yt.onerror = () => { $('msg').textContent = 'YouTube is blocked on this iPad\'s network.'; };
  document.head.append(yt);

  // YouTube turns on its own captions for muted videos, and they would sit on top of the karaoke words.
  function noCaptions() { try { player.unloadModule('captions'); player.setOption('captions', 'track', {}); } catch (e) { /* none loaded */ } }

  function load(v, at) { loaded = v; warm = false; samples = []; settle = Date.now() + 1200; rateUntil = 0; player.mute(); player.loadVideoById(v, Math.max(0, at || 0)); }
  function seek(t) { player.seekTo(Math.max(0, t), true); samples = []; settle = Date.now() + 1500; seeked = true; }
  function rate(r) { try { player.setPlaybackRate(r); } catch (e) { /* not supported */ } }
  function cover(a, b, c) { $('cover').classList.toggle('hidden', a === false); if (a !== false) { $('lead').textContent = a; $('big').textContent = b; $('sub').textContent = c || ''; } }
  const title = (v) => { const s = SONGS.filter((x) => x.v.indexOf(v) >= 0)[0]; return s ? s.t : 'Next song'; };

  /** Play a moment of the next song behind the cover, so loading and any ad are over before the singer needs it. */
  function warmUp(v) {
    if (loaded !== v) { load(v, 0); return; }
    if (!warm && player.getPlayerState() === 1 && player.getCurrentTime() > 0.2) { player.pauseVideo(); player.seekTo(0, true); rate(1); warm = true; }
  }

  setInterval(() => {
    if (!on || !ready || !code) return;
    const now = Date.now(), v = D.v;
    $('tapper').style.pointerEvents = $('cover').style.pointerEvents = '';
    if (bad && bad === v) { player.stopVideo(); cover('This video won\'t play here', 'Look at the big screen'); return; }
    if (D.s === 'n') { if (loaded) { player.stopVideo(); loaded = ''; } cover('Raven Karaoke', 'Your words show up here', now - lastGood > 15000 ? 'Trying to reconnect' : ''); return; }
    if (D.s === 'w') {
      if (loaded === v && warm === false && samples.length) { player.pauseVideo(); player.seekTo(0, true); warm = true; } // it was just sung or stopped
      samples = []; warmUp(v); cover('Up next', title(v)); return;
    }
    const st = player.getPlayerState();
    if (D.s === 's') {
      const t = D.a / 10;
      if (loaded !== v) load(v, t);
      else { if (st === 1) player.pauseVideo(); if (Math.abs(player.getCurrentTime() - t) > 0.4 && now > settle) seek(t); }
      cover(false); return;
    }
    // D.s === 'p': the board is playing, or about to
    const want = (now - D.a) / 1000 + nudge;
    if (want < 0) {
      warmUp(v);
      cover('Get ready', title(v), want > -9 ? String(Math.ceil(-want)) : ''); return;
    }
    cover(false);
    if (loaded !== v) { load(v, want + 1); return; }
    if (st !== 1) {
      samples = []; rateUntil = 0;
      if (st !== 3 && now - playTry > 900) { playTry = now; player.mute(); player.playVideo(); }
      stuckAt = stuckAt || now;
      if (now - stuckAt > 4000) { $('tapper').style.pointerEvents = 'none'; cover('', 'Tap here once to start the words'); $('cover').style.pointerEvents = 'none'; }
      return;
    }
    stuckAt = 0; warm = false;
    if (rateUntil) { if (now < rateUntil) return; rate(1); rateUntil = 0; samples = []; settle = now + 500; return; }
    if (now < settle) return;
    samples.push([now, now - player.getCurrentTime() * 1000]);
    if (now - samples[0][0] < 1200) return;
    samples = samples.filter((x) => now - x[0] < 1600);
    // YouTube reports its time in steps, so the smallest value is the freshest one. Positive means this iPad is behind.
    const behind = Math.min.apply(null, samples.map((x) => x[1])) - (D.a - nudge * 1000);
    document.body.setAttribute('data-off', Math.round(behind));
    if (seeked) { seeked = false; if (Math.abs(behind) < 2500) lead = Math.max(0, Math.min(2500, lead + behind)); }
    const size = Math.abs(behind);
    if (size < 90) { stubborn = 0; return; }
    if (prev && size > prev * 0.8) stubborn++; else stubborn = 0;
    prev = size;
    if (size > 1500 || stubborn >= 3) { if (size > 250) { seek(want + lead / 1000); stubborn = 0; prev = 0; } return; }
    rate(behind > 0 ? 1.25 : 0.75); rateUntil = now + size / 0.25; samples = [];
  }, 150);

  /* ---------- controls ---------- */
  async function awake() { try { if (navigator.wakeLock && on) await navigator.wakeLock.request('screen'); } catch (e) { /* low battery or not supported */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { samples = []; awake(); } });
  $('form').onsubmit = (e) => {
    e.preventDefault();
    const c = $('code').value.toUpperCase().replace(/[^A-Z]/g, '');
    if (c.length !== 4) { $('msg').textContent = 'The code has 4 letters.'; return; }
    $('msg').textContent = 'Connecting'; document.activeElement.blur(); on = true; awake();
    if (ready) player.mute();
    codes = [c].concat(codes.filter((x) => x !== c)); clearTimeout(pollT); poll();
  };
  let hide = 0;
  function bar() { $('bar').classList.add('show'); clearTimeout(hide); hide = setTimeout(() => $('bar').classList.remove('show'), 5000); }
  function shift(d) { nudge = Math.round((nudge + d) * 100) / 100; samples = []; settle = 0; stubborn = 0; prev = 0; keep(); show(); bar(); }
  function show() { $('nudge').textContent = nudge ? (nudge > 0 ? '+' : '') + nudge.toFixed(2) + ' s' : 'In step'; }
  $('tapper').onclick = bar; $('cover').onclick = bar;
  $('early').onclick = () => shift(0.15); $('late').onclick = () => shift(-0.15);
  $('resync').onclick = () => { if (D.s === 'p' && loaded) seek((Date.now() - D.a) / 1000 + nudge + lead / 1000); bar(); };
  $('recode').onclick = () => { location.href = location.pathname + (RK.qs.get('api') ? '?api=' + encodeURIComponent(RK.qs.get('api')) : ''); RK.store('rk_podium', { nudge }); };
  show(); cover('Raven Karaoke', 'Your words show up here');
  window.RKPOD = { get D() { return D; }, get code() { return code; } };
})();
