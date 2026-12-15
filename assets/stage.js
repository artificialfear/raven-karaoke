/* Big screen. Shows what the host page says and plays the video. The clock follows the video itself,
   so ads, buffering and pauses never use up a singer's time. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), ch = new BroadcastChannel('raven-karaoke');
  let V = null, player = null, ready = false, want = '', cap = 0, started = false, fading = false, mode = 'lobby', gated = true, clapT = 0, introT = 0, loadedAt = 0, pausedByHost = false;

  const send = (m) => ch.postMessage(m);
  function screen(m) {
    mode = m;
    ['lobby', 'intro', 'clap', 'sing'].forEach((x) => $(x).classList.toggle('on', x === m));
    $('sing').classList.toggle('off', m !== 'sing'); // keep the player alive behind the other screens
    $('tools').querySelector('[data-c=start]').classList.toggle('hidden', m === 'sing' || m === 'intro');
  }
  function wipe(id, text, secs) { const n = $(id); n.classList.remove('run'); n.textContent = text; n.setAttribute('data-t', text); n.style.setProperty('--d', secs + 's'); fit(n.parentNode); void n.offsetWidth; n.classList.add('run'); }
  // Biggest size that fits: whole width on the intro and applause screens, beside the QR code in the lobby.
  function fit(n) { const big = n.id !== 'lWho', L = Math.max(4, n.textContent.length); n.style.fontSize = Math.min(big ? 24 : 15, (big ? 190 : 118) / L) + 'vh'; }

  function lobby() {
    const n = V.q[0];
    $('lLead').textContent = n ? 'Up next' : 'Raven Karaoke';
    $('lWho').textContent = n ? n.name : 'Who\'s first?'; fit($('lWho'));
    $('lWhat').textContent = n ? n.title : (V.open ? 'Pick a song and take the stage.' : '');
    const ol = $('lList'); ol.textContent = '';
    V.q.slice(1, 5).forEach((a) => ol.append(RK.el('li', {}, [RK.el('b', { text: a.name }), RK.el('span', { class: 'dim', text: '  ' + a.title })])));
    if (V.more) ol.append(RK.el('li', { class: 'dim', text: 'and ' + V.more + ' more' }));
    ol.classList.toggle('hidden', V.q.length < 2);
    $('lJoin').classList.toggle('hidden', !V.open);
    if (V.open && $('lQr').dataset.j !== V.join) { $('lQr').dataset.j = V.join; $('lQr').innerHTML = RK.qrSvg(V.join); }
    $('lCode').textContent = V.code; $('lUrl').textContent = V.url;
    $('fNext').textContent = n ? 'Next: ' + n.name : '';
  }

  /* ---------- player ---------- */
  function load() {
    window.onYouTubeIframeAPIReady = () => {
      player = new YT.Player('player', { width: '100%', height: '100%', playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, origin: location.origin },
        events: { onReady: () => { ready = true; if (want) cue(want); }, onError: (e) => fail(e.data), onStateChange: (e) => { if (e.data === 0 && started) over(); } } });
    };
    const s = RK.el('script', { src: 'https://www.youtube.com/iframe_api' });
    s.onerror = () => say('YouTube is blocked on this network.');
    document.head.append(s);
  }
  function say(t) { $('msg').textContent = t || ''; $('msg').classList.toggle('hidden', !t); }
  function cue(v) { want = v; if (ready) player.cueVideoById(v); }
  function fail(code) { if (mode !== 'sing' && mode !== 'intro') return; clearTimeout(introT); started = false; want = ''; screen('sing'); say('One second, fixing the video'); send({ t: 'err', v: V.now && V.now.v[0], code }); }
  function play() {
    screen('sing'); loadedAt = Date.now();
    if (ready && V.now) { player.setVolume(100); player.unMute(); player.playVideo(); }
  }
  function begin(quick) {
    const a = V.now; if (!a) return;
    clearTimeout(clapT); clearTimeout(introT); hush();
    started = fading = pausedByHost = false; cap = V.cap; say(''); $('fName').textContent = a.name; $('fTime').textContent = ''; $('prog').style.width = 0;
    cue(a.v[0]); loadedAt = Date.now();
    if (quick) { introT = setTimeout(play, 600); return; }
    screen('intro'); wipe('iWho', a.name, 5); $('iWhat').textContent = a.title + (a.artist ? ', ' + a.artist : '');
    introT = setTimeout(play, 5400);
  }
  function halt() { clearTimeout(introT); started = fading = false; want = ''; if (ready) { try { player.stopVideo(); } catch (e) { /* not loaded yet */ } } }
  function over() { if (!started) return; started = false; halt(); send({ t: 'ended' }); }

  setInterval(() => {
    if (mode !== 'sing' || !ready) return;
    const st = player.getPlayerState(), t = player.getCurrentTime() || 0, dur = player.getDuration() || 0;
    if (!started) {
      if (st === 1 && t > 0.1) { started = true; say(''); }
      else if (Date.now() - loadedAt > 25000 && want && st !== 3 && !pausedByHost) { fail(0); return; }
      if (!started) { if ((st === 5 || st === -1) && Date.now() - loadedAt > 1500 && want && !pausedByHost) player.playVideo(); return; }
    }
    const end = cap && (!dur || cap < dur) ? cap : dur, left = end - t;
    $('fTime').textContent = end ? RK.mmss(left) : ''; $('fTime').classList.toggle('low', left < 15);
    $('prog').style.width = end ? Math.min(100, t / end * 100) + '%' : 0;
    if (cap && cap < dur && st === 1) {
      fading = left < 4;
      player.setVolume(fading ? Math.max(0, Math.round(left / 4 * 100)) : 100);
      if (left <= 0.15) { over(); return; }
    }
    if (started) send({ t: 'status', started: true, time: t, dur, cap, playing: st === 1 });
  }, 200);

  /* ---------- applause (made with sound, no audio file) ---------- */
  let ac = null, clapNode = null;
  function applause() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const secs = 5.5, r = ac.sampleRate, buf = ac.createBuffer(2, secs * r, r);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let k = 0; k < 1500; k++) {
          const at = Math.pow(Math.random(), 1.15) * (secs - 0.1), i0 = Math.floor(at * r), g = (0.04 + Math.random() * 0.13) * Math.min(1, at / 0.4) * Math.min(1, (secs - at) / 2), n = Math.floor(r * (0.006 + Math.random() * 0.016));
          let lp = 0; const f = 0.25 + Math.random() * 0.5;
          for (let i = 0; i < n * 3 && i0 + i < d.length; i++) { lp += f * ((Math.random() * 2 - 1) - lp); d[i0 + i] += lp * g * Math.exp(-i / n * 1.6) * 2.2; }
        }
      }
      clapNode = ac.createBufferSource(); clapNode.buffer = buf; clapNode.connect(ac.destination); clapNode.start();
    } catch (e) { /* no sound, still show the screen */ }
  }
  function hush() { if (clapNode) { try { clapNode.stop(); } catch (e) { /* already done */ } clapNode = null; } }

  /* ---------- host messages ---------- */
  ch.onmessage = (e) => {
    const m = e.data;
    if (m.t === 'view') {
      V = m; lobby();
      if (m.go) return gated ? send({ t: 'err', code: 0 }) : begin(m.quick);
      if (m.kill) { halt(); hush(); clearTimeout(clapT); say(''); screen('lobby'); return; }
      if (m.clap) {
        halt(); say(''); screen('clap'); wipe('cWho', m.clap.name, 1.6); if (m.claps) applause();
        clearTimeout(clapT); clapT = setTimeout(() => { if (mode === 'clap') screen('lobby'); }, 6000); return;
      }
      if (m.phase === 'lobby' && mode !== 'clap') { if (mode !== 'lobby') { halt(); say(''); } screen('lobby'); }
    } else if (m.t === 'pause' && ready && mode === 'sing') { pausedByHost = player.getPlayerState() === 1; if (pausedByHost) { player.pauseVideo(); send({ t: 'status', started, time: player.getCurrentTime(), dur: player.getDuration(), cap, playing: false }); } else player.playVideo(); }
    else if (m.t === 'more' && cap) cap += 30;
    else if (m.t === 'full') cap = 0;
  };
  const cmd = (c) => { if (c === 'pause' && mode === 'sing') ch.onmessage({ data: { t: 'pause' } }); else send({ t: 'cmd', c }); };

  /* ---------- on-screen controls: move the mouse or touch the screen ---------- */
  let hideT = 0;
  function tools() { if (gated) return; $('tools').classList.add('show'); document.body.style.cursor = ''; clearTimeout(hideT); hideT = setTimeout(() => { $('tools').classList.remove('show'); document.body.style.cursor = 'none'; }, 3500); }
  document.addEventListener('mousemove', tools); document.addEventListener('pointerdown', tools);
  document.querySelectorAll('#tools [data-c]').forEach((b) => { b.onclick = () => cmd(b.dataset.c); });
  function full() { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); }
  $('fs').onclick = full;
  $('go').onclick = () => { gated = false; $('gate').classList.remove('on'); try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no sound */ } full(); send({ t: 'hello', first: true }); setInterval(() => send({ t: 'beat' }), 2000); screen('lobby'); };
  document.addEventListener('keydown', (e) => { if (gated) return; if (e.key === ' ') { e.preventDefault(); cmd('pause'); } else if (e.key === 'f') full(); });
  load();
})();
