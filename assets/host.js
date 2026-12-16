/* Host page. This page owns the line; the big screen and student pages only show what it says. */
(function () {
  'use strict';
  const el = RK.el, $ = (id) => document.getElementById(id), by = {};
  SONGS.forEach((s) => { by[s.id] = s; });
  RK.theme('light');

  const FLAG = ['fuck', 'shit', 'bitch', 'dick', 'cock', 'penis', 'pussy', 'vagina', 'nigg', 'fag', 'cunt', 'whore', 'slut', 'porn', 'sexy', 'boob', 'tits', 'balls', 'nuts',
    'weed', 'hitler', 'nazi', 'kkk', 'rape', 'diddy', 'epstein', 'hughjass', 'mikehawk', 'mikehunt', 'bendover', 'deeznut', 'ligma', 'moelester', 'asshole', 'badass', 'stupid', 'ugly', 'loser'];
  const flagged = (s) => { const n = RK.norm(s).replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's'); return FLAG.some((w) => n.includes(w)); };

  const fresh = () => ({ code: newCode(), next: newCode(), open: true, since: 1, q: [], wait: [], now: null, hist: [], no: {}, phase: 'lobby' });
  function newCode() { const c = 'BCDFGHJKMNPQRTVWXY'; let o = ''; for (let i = 0; i < 4; i++) o += c[Math.floor(Math.random() * c.length)]; return o; }
  let S = RK.store('rk2_host') || RK.store('rk_host') || fresh();
  let O = Object.assign({ cap: 120, noRepeat: true, okAll: false, claps: true, clicks: true, hide: [], alt: {}, tested: '' }, RK.store('rk2_opts') || RK.store('rk_opts') || {});
  if (!S.next) S.next = newCode();
  O.key = RK.store('rk_key') || O.key || ''; // kept on its own so saving other settings can never erase it
  if (S.phase !== 'lobby') S.phase = S.now ? 'ready' : 'lobby'; // page was refreshed mid-song
  let status = { time: 0, dur: 0, cap: O.cap, playing: false }, stageSeen = 0, err = '', lastErr = '';

  /* ---------- big screen link (same computer, no network needed) ---------- */
  const ch = new BroadcastChannel('raven-karaoke');
  let stageWin = null;
  // Only one host page may run the line. The newest one takes over and any older tab steps aside,
  // otherwise two pages send the big screen different answers and overwrite each other's line.
  const ME = Math.random().toString(36).slice(2);
  let asleep = false;
  function sleep() {
    if (asleep) return;
    asleep = true; testing = false;
    document.body.append(el('div', { class: 'asleep', id: 'asleep' }, [el('div', {}, [el('h2', { text: 'The host page is open in another tab' }), el('p', { text: 'That tab is running the line now. You can close this one.' }), el('button', { class: 'btn main', text: 'Use this tab instead', onclick: () => location.reload() })])]));
  }
  const brief = (a) => a && { id: a.id, name: a.name, title: a.title, artist: a.artist, v: a.v };
  function toStage(extra) {
    if (asleep) return;
    ch.postMessage(Object.assign({ t: 'view', host: ME, phase: S.phase, now: brief(S.now), q: S.q.slice(0, 5).map(brief), more: Math.max(0, S.q.length - 5), code: S.code,
      open: S.open && online(), join: RK.joinUrl(S.code), url: RK.siteUrl().replace(/^https?:\/\//, '').replace(/\/$/, ''), cap: O.cap, claps: O.claps, clicks: O.clicks }, extra || {}));
  }
  ch.onmessage = (e) => {
    const m = e.data;
    if (m.t === 'host') { if (m.id !== ME) sleep(); return; }
    if (asleep) return;
    if (m.t === 'hello') { stageSeen = Date.now(); if (m.first && (S.phase === 'sing' || S.phase === 'intro')) S.phase = 'ready'; save(); }
    else if (m.t === 'beat') { const was = live(); stageSeen = Date.now(); if (!was) draw(); }
    else if (m.t === 'status') { status = m; if (S.phase === 'intro' && m.started) { S.phase = 'sing'; err = ''; save(false); } follow(m); meter(); }
    else if (m.t === 'ended') finish();
    else if (m.t === 'cmd') act(m.c);
    else if (m.t === 'err') {
      const i = S.now ? S.now.v.indexOf(m.v) : -1;
      if (i >= 0 && S.now.v[i + 1]) { S.now.v = S.now.v.slice(i + 1); S.phase = 'intro'; save(); go(true); }
      else { err = 'This video won\'t play on the big screen' + (m.code ? ' (YouTube error ' + m.code + ')' : '') + '.'; draw(); }
    }
  };

  /* ---------- podium iPad ----------
     Told where the board is in the video as "0:00 was at clock time a". Sent along with the hidden-songs list,
     which students' pages ignore, so the Google script didn't have to change. */
  let goAt = 0, goWait = 0, zero = 0, stillAt = 0, podSent = '';
  function go(quick) { goAt = Date.now(); goWait = quick ? 600 : 5400; zero = 0; toStage({ go: true, quick: !!quick }); syncSoon(); }
  function podium() {
    const b = (s, a, v) => '@p' + s + a.v[0] + '.' + Math.max(0, Math.round(v)).toString(36), A = S.now;
    let p = '@pn';
    if (A && A.v[0] && S.phase === 'intro') p = b('p', A, goAt + goWait + (O.lag == null ? 500 : O.lag));
    else if (A && A.v[0] && S.phase === 'sing') p = stillAt && Date.now() - stillAt > 600 ? b('s', A, status.time * 10) : b('p', A, zero || Date.now() - status.time * 1000);
    else if (A && A.v[0] && S.phase === 'ready') p = b('w', A, 0);
    else if (!A && S.q[0] && S.q[0].v[0]) p = b('w', S.q[0], 0);
    return ['@n' + S.next, p];
  }
  function follow(m) {
    if (S.phase !== 'sing' || !S.now) return;
    const now = Date.now();
    if (m.playing) {
      stillAt = 0;
      const z = now - m.time * 1000;
      if (!zero && goAt) { O.lag = Math.max(0, Math.min(4000, Math.round(z - goAt - goWait))); }
      if (!zero || z < zero || z > zero + 600) zero = z; // the smallest is the freshest reading; a jump means it paused or buffered
    } else if (!stillAt) { stillAt = now; setTimeout(() => { if (stillAt) tell(); }, 700); }
    tell();
  }
  function tell() {
    const p = podium()[1], at = (x) => parseInt(x.slice(15), 36);
    if (p === podSent || (p.slice(0, 14) === podSent.slice(0, 14) && p[2] === 'p' && Math.abs(at(p) - at(podSent)) < 100)) return;
    podSent = p; syncSoon();
  }
  const live = () => Date.now() - stageSeen < 6000;
  setInterval(() => { const l = live(); if (l !== setInterval.was) { setInterval.was = l; draw(); } }, 1500);
  $('openStage').onclick = () => {
    stageWin = window.open('stage.html', 'rk_stage', 'popup,width=1280,height=720');
    if (!stageWin) note('Chrome blocked the big screen window. Allow pop-ups for this site, then press the button again.');
  };
  function note(t) { $('note').textContent = t || ''; $('note').classList.toggle('hidden', !t); }

  /* ---------- the line ---------- */
  const sang = (n) => S.hist.some((h) => RK.norm(h.name) === RK.norm(n));
  const taken = () => (O.noRepeat ? S.q.concat(S.now || [], S.hist).map((a) => a.song).filter(Boolean) : []);
  function vids(id) { const s = by[id], i = O.alt[id] || 0; return s.v.slice(i).concat(s.v.slice(0, i)); }
  /** First-time singers go ahead of anyone who already had a turn. */
  function enqueue(a) {
    a.again = sang(a.name);
    let i = S.q.length;
    if (!a.again) { i = S.q.findIndex((x) => x.again); if (i < 0) i = S.q.length; }
    S.q.splice(i, 0, a);
  }
  function incoming(r) {
    if ([S.now].concat(S.q, S.wait, S.hist).some((a) => a && a.id === r.id) || S.no[r.id]) return;
    const s = by[r.song], a = { id: r.id, name: r.name, song: s ? s.id : '', title: s ? s.t : r.title, artist: s ? s.a : r.artist, v: s ? vids(s.id) : [], len: s ? s.len : 0 };
    if (s && taken().includes(s.id)) { S.no[r.id] = 'taken'; return; }
    a.why = !s ? 'Not in the songbook' : flagged(r.name) ? 'Check this name' : O.okAll ? 'New sign-up' : '';
    if (!s && flagged(r.title + r.artist + r.name)) a.why = 'Check the wording';
    if (a.why) S.wait.push(a); else enqueue(a);
  }
  function drop(list, a, why) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); if (why) S.no[a.id] = why; }

  function act(c, a) {
    if (asleep) return;
    if (c === 'start') {
      if (!live()) { note('Open the big screen first, then click once on it.'); return; }
      note('');
      if (S.phase === 'ready' && S.now) { /* same act again */ }
      else { if (S.now && S.phase !== 'lobby') return; S.now = S.q.shift() || null; }
      if (!S.now) return;
      S.phase = 'intro'; err = ''; status = { time: 0, dur: 0, cap: O.cap }; save(); go();
    } else if (c === 'end') finish();
    else if (c === 'stop') { S.phase = S.now ? 'ready' : 'lobby'; save(); toStage({ kill: true }); }
    else if (c === 'again') { S.phase = 'intro'; err = ''; save(); go(); }
    else if (c === 'swap') { S.now.v.push(S.now.v.shift()); S.phase = 'intro'; err = ''; save(); go(true); }
    else if (c === 'skip') { const x = S.now; S.now = null; S.phase = 'lobby'; S.q.splice(Math.min(2, S.q.length), 0, x); err = ''; save(); }
    else if (c === 'remove') { S.no[S.now.id] = 'removed'; S.now = null; S.phase = 'lobby'; err = ''; save(); }
    else if (c === 'pause' || c === 'more' || c === 'full') ch.postMessage({ t: c });
    else if (c === 'up' || c === 'down') { const i = S.q.indexOf(a), j = i + (c === 'up' ? -1 : 1); if (S.q[j]) { S.q[i] = S.q[j]; S.q[j] = a; save(); } }
  }
  function finish() {
    if (!S.now || (S.phase !== 'sing' && S.phase !== 'intro' && S.phase !== 'ready')) return;
    S.hist.push(S.now); S.last = brief(S.now); S.now = null; S.phase = 'lobby'; err = '';
    S.q.forEach((x) => { x.again = sang(x.name); });
    save(); toStage({ clap: S.last });
  }
  function save(send) { if (asleep) return; RK.store('rk2_host', S); RK.store('rk2_opts', O); draw(); toStage(); if (send !== false) syncSoon(); }

  /* ---------- connection to the sheet ---------- */
  const online = () => RK.apiReady() && !!O.key && !S.noAuth;
  let timer = null, busy = false, again = false;
  const perAct = () => (O.cap || 220) + 35;
  function syncSoon() { again = true; clearTimeout(timer); timer = setTimeout(sync, 300); }
  function sync() {
    clearTimeout(timer);
    if (asleep) return;
    if (!RK.apiReady() || !O.key) { net(); return; }
    if (busy) return;
    busy = true; again = false;
    const code = S.code;
    RK.post({ action: 'hostSync', key: O.key, since: S.since, state: { code, open: S.open, order: S.q.map((a) => a.id), now: S.now ? S.now.id : '', done: S.hist.map((a) => a.id),
      no: S.no, taken: taken(), hide: O.hide.concat(podium()), mins: Math.round(S.q.length * perAct() / 60) } }).then((r) => {
      if (asleep) return;
      if (!r.ok) { S.noAuth = r.auth === false; lastErr = r.error; net(); return; }
      S.noAuth = false; lastErr = '';
      if (code !== S.code) return;
      const n = S.q.length + S.wait.length, no = Object.keys(S.no).length;
      r.rows.forEach(incoming); S.since = r.last;
      if (S.q.length + S.wait.length !== n || Object.keys(S.no).length !== no) save(); else RK.store('rk2_host', S);
      net();
    }).catch(() => { lastErr = 'Can\'t reach the sign-up sheet. Retrying. You can still add singers yourself.'; net(); })
      .then(() => { busy = false; clearTimeout(timer); timer = setTimeout(sync, again ? 300 : 4000); });
  }
  let wasOnline = null;
  $('podBtn').onclick = () => { $('podBox').classList.toggle('hidden'); };
  function net() {
    $('net').textContent = !RK.apiReady() ? 'Student sign-up isn\'t connected' : !O.key ? 'Enter the host key to turn on student sign-up' : lastErr || 'Student sign-up is on';
    $('net').className = lastErr || !online() ? 'err' : 'ok';
    $('keyBox').classList.toggle('hidden', online());
    if (wasOnline !== online()) { wasOnline = online(); toStage(); }
  }

  /* ---------- drawing ---------- */
  const btn = (t, f, c) => el('button', { class: 'btn ' + (c || ''), text: t, onclick: f });
  function draw() {
    const n = $('now'); n.textContent = ''; n.classList.toggle('live', S.phase === 'sing' || S.phase === 'intro');
    const A = S.now, next = S.q[0];
    if (A) {
      n.append(el('div', { class: 'dim', text: S.phase === 'ready' ? 'Stopped' : S.phase === 'intro' ? 'Starting' : 'Now singing' }), el('div', { class: 'who', text: A.name }), el('div', { class: 'what', text: A.title + (A.artist ? ', ' + A.artist : '') }));
      if (err) n.append(el('p', { class: 'err', text: err }));
      if (S.phase === 'ready' || err) n.append(el('div', { class: 'row' }, [btn('Start again', () => act('again'), 'main'), A.v.length > 1 && btn('Use the other video', () => act('swap')),
        btn('Play on YouTube instead', () => window.open('https://www.youtube.com/watch?v=' + A.v[0], 'rk_yt', 'popup,width=1280,height=720')), btn('Mark as done', () => act('end')), btn('Back in line', () => act('skip')), btn('Remove', () => act('remove'))]));
      else n.append(el('div', { class: 'row num' }, [el('span', { id: 'clock', text: '' })]), el('div', { class: 'bar' }, [el('i', { id: 'fill' })]),
        el('div', { class: 'row' }, [el('button', { class: 'btn', id: 'pause', text: 'Pause', onclick: () => act('pause') }), btn('+30 seconds', () => act('more')), btn('Let it finish', () => act('full')), btn('End with applause', () => act('end'), 'main'), btn('Stop now', () => act('stop'), 'stop')]));
    } else {
      n.append(el('div', { class: 'dim', text: 'Up next' }), el('div', { class: 'who', text: next ? next.name : 'Nobody yet' }), el('div', { class: 'what', text: next ? next.title + (next.artist ? ', ' + next.artist : '') : 'Sign-ups show up here by themselves.' }),
        el('div', { class: 'row' }, [el('button', { class: 'btn main', text: 'Start this act', disabled: !next || !live(), onclick: () => act('start') }), next && S.q.length > 1 && btn('Not here, skip', () => { S.q.splice(Math.min(2, S.q.length - 1), 0, S.q.shift()); save(); }),
          !live() && el('span', { class: 'dim', text: 'Open the big screen to begin.' })]));
    }
    meter();
    $('waitBox').classList.toggle('hidden', !S.wait.length);
    if (!$('wait').contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') drawWait();
    $('lineH').textContent = S.q.length ? 'In line: ' + S.q.length + ', about ' + Math.max(1, Math.round(S.q.length * perAct() / 60)) + ' min' : 'In line';
    const L = $('line'); L.textContent = '';
    S.q.forEach((a, i) => L.append(el('div', { class: 'act' }, [el('span', { class: 'n num', text: String(i + 1) }), el('div', { class: 'b' }, [el('b', {}, [a.name, a.again && el('span', { class: 'badge', text: 'sang already' })]), el('span', { class: 'dim', text: a.title + (a.artist ? ', ' + a.artist : '') })]),
      el('button', { class: 'btn sm', text: '↑', 'aria-label': 'Move ' + a.name + ' up', disabled: i === 0, onclick: () => act('up', a) }), el('button', { class: 'btn sm', text: '↓', 'aria-label': 'Move ' + a.name + ' down', disabled: i === S.q.length - 1, onclick: () => act('down', a) }),
      btn('Remove', () => { drop(S.q, a, 'removed'); save(); }, 'sm')])));
    if (!S.q.length) L.append(el('p', { class: 'dim', style: 'margin:0', text: 'The line is empty.' }));
    $('code').textContent = S.code; $('openLine').textContent = S.open ? 'Close sign-ups' : 'Open sign-ups';
    $('joinUrl').textContent = RK.siteUrl().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if ($('qr').dataset.c !== S.code) { $('qr').dataset.c = S.code; $('qr').innerHTML = RK.qrSvg(RK.joinUrl(S.code)); $('podQr').innerHTML = RK.qrSvg(RK.joinUrl(S.code).replace('?c=', 'podium.html?c=')); $('podUrl').textContent = RK.siteUrl('podium.html').replace(/^https?:\/\//, ''); }
    net();
  }
  function drawWait() {
    const W = $('wait'); W.textContent = '';
    S.wait.forEach((a) => {
      const nm = el('input', { value: a.name, maxlength: 24, 'aria-label': 'Name' }); nm.oninput = () => { a.name = nm.value; };
      const link = !a.song && el('input', { placeholder: 'Paste the YouTube link here', 'aria-label': 'YouTube link', value: a.link || '' }), msg = el('span', { class: 'err' });
      if (link) link.oninput = () => { a.link = link.value; };
      const ok = btn('Add to line', () => {
        a.name = nm.value.trim() || 'Singer';
        const go = () => { drop(S.wait, a); delete a.why; enqueue(a); document.activeElement.blur(); save(); };
        if (a.song) return go();
        const v = RK.videoId(link.value);
        if (!v) { msg.textContent = 'Paste a YouTube link first.'; return; }
        ok.disabled = true; msg.textContent = 'Checking the video';
        tryVideo(v).then((r) => {
          ok.disabled = false;
          if (!r.ok) { msg.textContent = 'That video won\'t play here. Try another channel (Sing King and KaraFun usually block this).'; return; }
          a.v = [v]; go();
        });
      }, 'main sm');
      W.append(el('div', { class: 'act', style: 'flex-wrap:wrap' }, [el('div', { class: 'b' }, [el('span', { class: 'why', text: a.why }), el('b', { text: a.title + (a.artist ? ', ' + a.artist : '') })]), nm,
        !a.song && el('div', { class: 'row', style: 'width:100%;flex-wrap:nowrap' }, [btn('Find it', () => window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(a.title + ' ' + a.artist + ' karaoke clean'), '_blank'), 'sm'), link]),
        ok, btn('No', () => { drop(S.wait, a, a.song ? 'removed' : 'no'); save(); drawWait(); }, 'sm'), msg]));
    });
  }
  function meter() {
    const c = $('clock'); if (!c) return;
    const end = status.cap && (!status.dur || status.cap < status.dur) ? status.cap : status.dur;
    c.textContent = S.phase === 'intro' ? 'Waiting for the video to start' : RK.mmss(status.time) + ' of ' + (end ? RK.mmss(end) : 'full song') + (status.playing ? '' : ', paused');
    $('pause').textContent = S.phase === 'sing' && !status.playing ? 'Resume' : 'Pause';
    $('fill').style.width = end ? Math.min(100, status.time / end * 100) + '%' : 0;
  }

  /* ---------- controls ---------- */
  $('openLine').onclick = () => { S.open = !S.open; save(); };
  let sure = 0;
  $('newSession').onclick = () => {
    if (S.now && S.phase !== 'ready') { $('newHint').textContent = 'End the current act first.'; return; }
    if ((S.q.length || S.wait.length) && Date.now() - sure > 5000) { sure = Date.now(); $('newHint').textContent = (S.q.length + S.wait.length) + ' still waiting. Press again to clear them.'; return; }
    const since = S.since, code = S.next; S = fresh(); S.code = code; S.since = since; err = ''; sure = 0; $('newHint').textContent = 'New code, empty line.'; save(); toStage({ kill: true }); drawWait();
  };
  $('cap').value = String(O.cap); $('cap').onchange = () => { O.cap = Number($('cap').value); save(); };
  ['noRepeat', 'okAll', 'claps', 'clicks'].forEach((k) => { $(k).checked = O[k]; $(k).onchange = () => { O[k] = $(k).checked; save(); }; });
  $('keySave').onclick = () => { O.key = $('key').value.trim(); RK.store('rk_key', O.key); S.noAuth = false; lastErr = ''; save(); };
  SONGS.forEach((s) => $('songlist').append(el('option', { value: s.t + ' - ' + s.a })));
  $('add').onsubmit = (e) => {
    e.preventDefault();
    const name = $('aName').value.trim(), q = $('aSong').value.trim(), v = RK.videoId(q), fail = (t) => { $('addErr').textContent = t; };
    if (!name) return fail('Type a name.');
    const done = (a) => { enqueue(Object.assign({ id: 'H' + Date.now().toString(36), name }, a)); $('aName').value = $('aSong').value = ''; fail(''); save(); $('aName').focus(); };
    if (/youtu/.test(q) && v) { fail('Checking the video'); tryVideo(v).then((r) => (r.ok ? done({ song: '', title: r.title || 'YouTube song', artist: '', v: [v], len: 0 }) : fail('That video won\'t play here. Try another channel.'))); return; }
    const k = RK.norm(q), s = SONGS.find((x) => RK.norm(x.t + x.a) === k) || SONGS.find((x) => RK.norm(x.t) === k) || SONGS.filter((x) => k.length > 2 && RK.norm(x.t + x.a).includes(k))[0];
    if (!s) return fail('That song isn\'t in the songbook. Paste a YouTube link instead.');
    if (taken().includes(s.id)) return fail(s.t + ' is already taken by this group.');
    done({ song: s.id, title: s.t, artist: s.a, v: vids(s.id), len: s.len });
  };

  /* ---------- video tester ---------- */
  let yt = null;
  function loadYT() {
    if (yt) return yt;
    yt = new Promise((res, rej) => {
      const t = setTimeout(() => { yt = null; rej(new Error('YouTube didn\'t load')); }, 12000);
      const make = () => { const p = new YT.Player('tp', { width: 256, height: 144, playerVars: { controls: 0, playsinline: 1, origin: location.origin }, events: { onReady: () => { clearTimeout(t); p.mute(); res(p); } } }); };
      if (window.YT && YT.Player) return make();
      window.onYouTubeIframeAPIReady = make;
      document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api' }));
    });
    return yt;
  }
  let chain = Promise.resolve();
  function tryVideo(v) {
    $('testbox').classList.remove('hidden');
    chain = chain.then(() => loadYT()).then((p) => new Promise((res) => {
      let bad = 0; const t0 = Date.now(), onErr = (e) => { bad = e.data || 1; };
      p.addEventListener('onError', onErr); p.mute(); p.loadVideoById(v);
      const i = setInterval(() => {
        const d = p.getVideoData ? p.getVideoData() : {}, on = d.video_id === v && p.getPlayerState() === 1 && p.getCurrentTime() > 0.15;
        if (!on && !bad && Date.now() - t0 < 15000) return;
        clearInterval(i); p.removeEventListener('onError', onErr); const title = d.title; p.stopVideo(); res({ ok: on && !bad, code: bad, title });
      }, 150);
    })).catch((e) => ({ ok: false, down: e.message }));
    return chain;
  }
  let testing = false;
  $('test').onclick = async () => {
    if (testing) { testing = false; return; }
    if (S.now) { $('testMsg').textContent = 'Finish the current act first.'; return; }
    testing = true; $('test').textContent = 'Stop the test';
    let bad = [], swapped = 0, n = 0, streak = 0;
    const hide = new Set(O.hide), wasTested = new Set(O.failed || []);
    // A slow moment on the network looks just like a dead video, so anything that stalled gets a second try before it is hidden.
    const tryAll = async (s) => {
      let stalled = false;
      for (let i = 0; i < s.v.length; i++) { const r = await tryVideo(s.v[i]); if (r.down) return { down: r.down }; if (r.ok) return { good: i }; if (!r.code) stalled = true; }
      return { good: -1, stalled };
    };
    const good = (s, i) => { if (i > 0) swapped++; O.alt[s.id] = i; if (wasTested.has(s.id)) { hide.delete(s.id); wasTested.delete(s.id); } };
    const retry = [];
    for (const s of SONGS) {
      if (!testing) break;
      $('testMsg').textContent = ++n + ' of ' + SONGS.length;
      const r = await tryAll(s);
      if (!testing) break;
      if (r.down) { testing = false; $('testMsg').textContent = r.down + '. The network may be blocking it.'; break; }
      if (r.good >= 0) { streak = 0; good(s, r.good); } else { streak++; (r.stalled ? retry : bad).push(s); }
      if (streak >= 6) { n = 0; bad = []; retry.length = 0; $('testMsg').textContent = 'Six in a row failed, so this is probably the network or a YouTube sign-in. Nothing was hidden.'; break; }
    }
    for (const s of retry) {
      if (!testing) break;
      $('testMsg').textContent = 'Second try: ' + s.t;
      const r = await tryAll(s);
      if (r.good >= 0) good(s, r.good); else bad.push(s);
    }
    if (n === SONGS.length && testing) {
      bad.forEach((s) => { hide.add(s.id); wasTested.add(s.id); });
      O.hide = [...hide]; O.failed = [...wasTested];
      $('testMsg').textContent = (SONGS.length - bad.length) + ' play' + (swapped ? ', ' + swapped + ' use the backup video' : '') + (bad.length ? '. Hidden: ' + bad.map((s) => s.t).join(', ') : '. Nothing to fix.');
    } else if (!testing && n && /of/.test($('testMsg').textContent)) $('testMsg').textContent = 'Stopped at ' + n + '.';
    testing = false; $('test').textContent = 'Test every song'; save(); book();
  };
  function book() {
    const q = RK.norm($('bookFind').value), B = $('book'); B.textContent = '';
    SONGS.filter((s) => !q || RK.norm(s.t + s.a).includes(q)).forEach((s) => {
      const off = O.hide.includes(s.id);
      B.append(el('div', { class: 'act' }, [el('div', { class: 'b', style: off ? 'opacity:.5' : '' }, [el('b', { text: s.t }), el('span', { class: 'dim', text: s.a })]), btn('Watch', () => window.open('https://www.youtube.com/watch?v=' + vids(s.id)[0], '_blank'), 'sm'),
        btn(off ? 'Show' : 'Hide', () => { O.hide = off ? O.hide.filter((x) => x !== s.id) : O.hide.concat(s.id); save(); book(); }, 'sm')]));
    });
  }
  $('bookFind').oninput = book;

  RK.buttonSounds(() => !O.clicks || S.phase === 'sing' || S.phase === 'intro');

  window.RKHOST = { get S() { return S; }, get O() { return O; } }; // for tests
  ch.postMessage({ t: 'host', id: ME });
  draw(); drawWait(); book(); toStage(); sync();
})();
