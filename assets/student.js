(function () {
  'use strict';
  var el = RK.el, $ = function (id) { return document.getElementById(id); };
  RK.theme('dark');
  var code = (RK.qs.get('c') || RK.store('rk_code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  var st = null, vibe = 'all', pick = null, mine = RK.store('rk_mine'), sending = false, timer = null, misses = 0;
  if (mine && mine.code !== code) mine = null;

  function show(v) { ['vCode', 'vPick', 'vTicket'].forEach(function (x) { $(x).classList.toggle('hidden', x !== v); }); $('sheet').classList.toggle('hidden', v !== 'vPick' || !pick); }

  function poll() {
    clearTimeout(timer);
    if (!code) { show('vCode'); $('code').focus(); return; }
    var asked = code, p = { action: 'state', code: code };
    if (mine) p.id = mine.id;
    RK.get(p).then(function (r) {
      if (asked !== code) return;
      misses = 0;
      if (!r.ok) throw new Error(r.error);
      if (!r.codeOk) { code = ''; mine = null; RK.store('rk_mine', null); RK.store('rk_code', null); show('vCode'); $('codeErr').textContent = 'That code isn\'t right. Check the big screen.'; return; }
      RK.store('rk_code', code); st = r; draw();
    }).catch(function () {
      if (asked !== code) return;
      if (++misses >= 2 && !st) { show('vCode'); $('codeErr').textContent = 'Can\'t connect right now. Still trying. You can also sign up with the adult at the station.'; }
    }).then(function () { if (code) timer = setTimeout(poll, (document.hidden ? 30000 : mine ? 7000 : 12000) + Math.random() * 3000); });
  }

  function draw() {
    if (mine) return ticket();
    show('vPick');
    if (!st.open) { $('vTicket').textContent = ''; $('vTicket').append(el('h2', { text: 'Sign-ups are closed right now' }), el('p', { class: 'dim', text: 'This page opens by itself when the line opens again.' })); show('vTicket'); return; }
    if (pick && pick.id && (st.taken.indexOf(pick.id) >= 0 || st.hide.indexOf(pick.id) >= 0) && !sending) { pick = null; $('sheet').classList.add('hidden'); }
    list();
  }

  var vibes = [['all', 'All'], ['group', 'Good for groups']].concat(Object.keys(RK.VIBES).map(function (k) { return [k, RK.VIBES[k]]; }));
  vibes.forEach(function (v) {
    $('vibes').appendChild(el('button', { class: 'chip', 'aria-pressed': v[0] === vibe, text: v[1], onclick: function () {
      vibe = v[0];
      Array.prototype.forEach.call($('vibes').children, function (c, i) { c.setAttribute('aria-pressed', vibes[i][0] === vibe); });
      list();
    } }));
  });

  var drawn = '';
  function list() {
    var q = RK.norm($('find').value);
    var rows = SONGS.filter(function (s) {
      if (st && st.hide.indexOf(s.id) >= 0) return false;
      if (q) return RK.norm(s.t + s.a).indexOf(q) >= 0;
      return vibe === 'all' || (vibe === 'group' ? s.g : s.c === vibe);
    });
    var key = JSON.stringify([rows.map(function (s) { return s.id; }), st && st.taken, pick && pick.id]);
    if (key === drawn) return;
    drawn = key;
    var ul = $('songs'); ul.textContent = '';
    rows.forEach(function (s) {
      var taken = st && st.taken.indexOf(s.id) >= 0;
      ul.appendChild(el('li', {}, [el('button', { class: 'song' + (pick && pick.id === s.id ? ' sel' : ''), disabled: taken, onclick: function () { choose(s); } },
        [el('span', {}, [el('b', { text: s.t }), el('span', { class: 'dim', text: s.a })]), el('span', { class: 'tag', text: taken ? 'Taken' : s.g ? 'Group' : '' })])]));
    });
    if (!rows.length) ul.appendChild(el('li', { class: 'dim', style: 'padding:18px 4px', text: 'No match. Ask for it below.' }));
  }
  $('find').addEventListener('input', list);

  function choose(s) {
    pick = s; $('pick').textContent = s.t + (s.a ? ', ' + s.a : ''); $('sendErr').textContent = '';
    $('sheet').classList.remove('hidden'); list();
  }
  $('wGo').addEventListener('click', function () {
    var t = $('wTitle').value.trim();
    if (!t) { $('wTitle').focus(); return; }
    choose({ id: '', t: t, a: $('wArtist').value.trim(), writeIn: true }); $('name').focus();
  });

  $('sheet').addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending || !pick) return;
    var name = $('name').value.trim();
    if (name.length < 2) { $('sendErr').textContent = 'Type your name first.'; $('name').focus(); return; }
    sending = true; $('send').disabled = true; $('send').textContent = 'Signing up'; $('sendErr').textContent = '';
    RK.post({ action: 'request', code: code, name: name, song: pick.id, title: pick.t, artist: pick.a, writeIn: !!pick.writeIn }).then(function (r) {
      if (!r.ok) { $('sendErr').textContent = r.error; return; }
      mine = { id: r.id, code: code, t: pick.t, name: name, writeIn: !!pick.writeIn, s: 'wait' };
      RK.store('rk_mine', mine); pick = null; $('name').value = $('wTitle').value = $('wArtist').value = ''; st.mine = null;
      ticket(); poll();
    }).catch(function () { $('sendErr').textContent = 'That didn\'t send. Try again, or sign up with the adult at the station.'; })
      .then(function () { sending = false; $('send').disabled = false; $('send').textContent = 'Sign up'; });
  });

  function reset() { mine = null; pick = null; RK.store('rk_mine', null); drawn = ''; $('find').value = ''; st ? draw() : poll(); window.scrollTo(0, 0); }
  function ticket() {
    var m = (st && st.mine) || { s: 'wait' }, box = $('vTicket'), big = '', word = true, text = '', btn = 'Sign up someone else';
    if (m.s === 'line') {
      word = false; big = '#' + m.pos;
      text = m.pos === 1 ? 'You\'re up next. Head to the stage.' : 'Stay close. There ' + (m.pos === 2 ? 'is 1 act' : 'are ' + (m.pos - 1) + ' acts') + ' before you.';
    } else if (m.s === 'now') { big = 'You\'re on'; text = 'Go sing!'; }
    else if (m.s === 'done') { big = 'Nice job'; text = 'Thanks for singing.'; btn = 'Pick another song'; }
    else if (m.s === 'no') {
      big = 'Pick another'; btn = 'Pick another song';
      text = m.why === 'taken' ? 'Someone got that song just before you.' : m.why === 'removed' ? 'You were taken out of the line. Sign up again if you still want to sing.' : 'We can\'t play that one today.';
    } else { big = 'Got it'; text = mine.writeIn ? 'An adult is checking your song. This page updates by itself.' : 'Adding you to the line. This page updates by itself.'; }
    box.textContent = '';
    box.append(el('h2', { text: mine.name }), el('p', { class: 'dim', text: mine.t }), el('div', { class: 'big' + (word ? ' word' : ''), text: big }), el('p', { text: text }),
      el('button', { class: 'btn', style: 'margin-top:24px', text: btn, onclick: reset }));
    show('vTicket');
  }

  $('codeForm').addEventListener('submit', function (e) {
    e.preventDefault(); code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { $('codeErr').textContent = 'The code has 4 letters.'; return; }
    $('codeErr').textContent = 'Checking'; mine = null; poll();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && code) poll(); });

  if (!RK.apiReady()) { show('vCode'); $('codeForm').classList.add('hidden'); $('codeErr').textContent = 'Sign-ups aren\'t connected yet. Sign up with the adult at the station.'; }
  else poll();
})();
