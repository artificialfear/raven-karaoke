/* Raven Karaoke: shared code (connection to the sheet, small helpers, theme) */
(function () {
  'use strict';
  var qs = new URLSearchParams(location.search);

  function apiUrl() {
    var q = qs.get('api');
    if (q && /^(https:\/\/script\.google\.com\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(q)) return q;
    return (window.KARAOKE_CONFIG && window.KARAOKE_CONFIG.api) || '';
  }
  function apiReady() { var u = apiUrl(); return !!u && u.indexOf('PASTE_') < 0; }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  // School devices can block background fetches to Google even though the page itself loads.
  // Reads then switch to a <script> load and sends switch to a hidden form (same fix as Shoutout Wall).
  var transport = qs.get('transport') || ss('rk-transport') || 'fetch';
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }
  function useFallback() { transport = 'jsonp'; ss('rk-transport', 'jsonp'); }

  var count = 0;
  function jsonp(params) {
    return new Promise(function (resolve, reject) {
      var name = '__rk' + Date.now().toString(36) + (count++), script = document.createElement('script'), done = false;
      function end(fn, v) { if (done) return; done = true; clearTimeout(t); window[name] = function () {}; script.remove(); fn(v); }
      var t = setTimeout(function () { end(reject, new Error('timeout')); }, 20000);
      window[name] = function (d) { end(resolve, d); };
      script.onerror = function () { end(reject, new Error('blocked')); };
      var q = new URLSearchParams(params); q.set('callback', name); q.set('_', Date.now());
      script.src = apiUrl() + '?' + q.toString();
      document.head.appendChild(script);
    });
  }
  function get(params) {
    if (transport === 'jsonp') return jsonp(params);
    var q = new URLSearchParams(params); q.set('_', Date.now());
    return withTimeout(fetch(apiUrl() + '?' + q.toString(), { cache: 'no-store' }).then(function (r) { return r.json(); }), 15000)
      .catch(function () { return jsonp(params).then(function (d) { useFallback(); return d; }); });
  }
  function formPost(body) {
    var name = 'rkpost' + (count++), frame = document.createElement('iframe'), form = document.createElement('form'), input = document.createElement('input');
    frame.name = name; frame.style.display = form.style.display = 'none';
    form.method = 'POST'; form.action = apiUrl(); form.target = name;
    input.type = 'hidden'; input.name = 'payload'; input.value = JSON.stringify(body);
    form.appendChild(input); document.body.appendChild(frame); document.body.appendChild(form); form.submit();
    setTimeout(function () { form.remove(); frame.remove(); }, 40000);
  }
  function waitStatus(cid, ms) {
    var end = Date.now() + ms;
    function again() {
      if (Date.now() > end) throw new Error('timeout');
      return new Promise(function (r) { setTimeout(r, 1200); }).then(check);
    }
    function check() { return jsonp({ action: 'status', cid: cid }).then(function (r) { return r && r.found ? r.result : again(); }, again); }
    return check();
  }
  function post(body) {
    body.cid = body.cid || 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    function viaForm() { formPost(body); return waitStatus(body.cid, 30000); }
    if (transport === 'jsonp') return viaForm();
    return withTimeout(fetch(apiUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }), 15000)
      .catch(function () {
        // It may have reached Google even though this page couldn't read the answer.
        return jsonp({ action: 'status', cid: body.cid }).then(function (r) { useFallback(); return r && r.found ? r.result : viaForm(); });
      });
  }

  /* ---- helpers ---- */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function store(k, v) {
    try {
      if (v === undefined) { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; }
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ''); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function videoId(s) {
    s = String(s || '').trim();
    var m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/) || s.match(/^([A-Za-z0-9_-]{11})$/);
    return m ? m[1] : '';
  }
  function siteUrl(page) { return location.origin + location.pathname.replace(/[^/]*$/, '') + (page || ''); }
  function joinUrl(code) {
    var api = qs.get('api');
    return siteUrl('?c=' + code + (api ? '&api=' + encodeURIComponent(api) : ''));
  }
  function qrSvg(text) { var q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }

  function theme(def) {
    var root = document.documentElement, b = document.getElementById('theme');
    root.setAttribute('data-theme', store('rk_theme') || def);
    function label() { b.textContent = root.getAttribute('data-theme') === 'dark' ? 'Light mode' : 'Dark mode'; }
    if (!b) return;
    label();
    b.addEventListener('click', function () {
      var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', t); store('rk_theme', t); label();
    });
  }

  function sound(id, vol) {
    var a = document.getElementById(id);
    if (!a) return;
    try { a.volume = vol; a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () { /* no sound allowed yet */ }); } catch (e) { /* keep going without sound */ }
  }
  /** Menu sound on every button press, unless quiet() says a song is on. Checked before the button does its work. */
  function buttonSounds(quiet) {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button');
      if (b && !b.disabled && !quiet()) sound('sndMenu', 0.6);
    }, true);
  }

  window.RK = { sound: sound, buttonSounds: buttonSounds, get: get, post: post, apiReady: apiReady, el: el, store: store, norm: norm, mmss: mmss, videoId: videoId,
    siteUrl: siteUrl, joinUrl: joinUrl, qrSvg: qrSvg, theme: theme, qs: qs,
    VIBES: { winter: 'Christmas & Winter', kpop: 'K-Pop', pop: 'Pop', movie: 'Movies & Musicals', throw: 'Throwbacks', rock: 'Rock', rnb: 'R&B & Soul', slow: 'Big Voice', country: 'Country', latin: 'Latin' } };
})();
