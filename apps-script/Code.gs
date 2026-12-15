/**
 * Raven Karaoke: Apps Script backend
 * @OnlyCurrentDoc  (asks for access to this one spreadsheet, not every Sheet in the account)
 * --------------------------------------------------------------
 * Bound to a Google Sheet. Deploy as a web app:  Execute as: Me  |  Who has access: Anyone
 *
 *   GET  ?action=state&code=ABCD[&id=R..]  -> student page: is the line open, songs taken, my place in line
 *   GET  ?action=status&cid=..             -> result of a form post (school devices that block fetch)
 *   POST {action:"request", code, name, song, title, artist, writeIn, cid}
 *   POST {action:"hostSync", key, since, state}  -> host page: saves the line, returns new requests
 *
 * The host page on the teacher's computer owns the line. This script only passes requests to it and
 * passes the line back to students. Singer names are never sent to student devices.
 */

var SHEET = 'Requests';
var HEAD = ['ID', 'Time', 'Session', 'Name', 'Song ID', 'Title', 'Artist', 'Write-in'];
var LIMITS = { name: 24, title: 70, artist: 50, perMinute: 60, perSession: 300 };
var GENERIC_ERROR = 'Something went wrong. Wait a few seconds and try again.';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Raven Karaoke')
    .addItem('Set up', 'setup')
    .addItem('Show host key', 'showHostKey')
    .addItem('Delete all requests', 'clearRequests')
    .addToUi();
}

/** Creates the tab and the host key. Safe to run again. See the key with Raven Karaoke > Show host key in the Sheet. */
function setup() {
  sheet_();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('HOST_KEY')) props.setProperty('HOST_KEY', makeKey_());
  return props.getProperty('HOST_KEY');
}

function showHostKey() {
  var key = PropertiesService.getScriptProperties().getProperty('HOST_KEY') || '(run Set up first)';
  try { SpreadsheetApp.getUi().alert('Host key: ' + key); } catch (e) { Logger.log('Host key: ' + key); }
}

function clearRequests() {
  var s = sheet_(), last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last - 1, HEAD.length).clearContent();
}

function makeKey_() {
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid(), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < 10; i++) out += chars.charAt(((bytes[i] % 256) + 256) % 256 % chars.length);
  return 'SING-' + out;
}

/* ============================== Web app ============================== */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'state') return json_(publicState_(p.code, p.id), p.callback);
    if (p.action === 'status') return json_(status_(p.cid), p.callback);
    return json_({ ok: true, app: 'Raven Karaoke' }, p.callback);
  } catch (err) {
    console.error('doGet: ' + (err && err.stack || err));
    return json_({ ok: false, error: GENERIC_ERROR }, p.callback);
  }
}

function doPost(e) {
  var body, result;
  try {
    var p = (e && e.parameter) || {};
    body = JSON.parse(p.payload ? p.payload : ((e && e.postData && e.postData.contents) || '{}'));
  } catch (err) { return json_({ ok: false, error: 'Bad request.' }); }
  try {
    if (body.action === 'request') result = request_(body);
    else if (body.action === 'hostSync') result = hostSync_(body);
    else result = { ok: false, error: 'Unknown action.' };
  } catch (err2) {
    console.error('doPost: ' + (err2 && err2.stack || err2));
    result = { ok: false, error: GENERIC_ERROR };
  }
  remember_(body.cid, result);
  return json_(result);
}

function json_(obj, callback) {
  var text = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][A-Za-z0-9_$.]{0,60}$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + text + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

function cid_(v) { return String(v || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); }
function remember_(cid, result) {
  cid = cid_(cid);
  if (!cid) return;
  try { CacheService.getScriptCache().put('cid:' + cid, JSON.stringify(result), 600); } catch (e) { /* too big or busy */ }
}
function status_(cid) {
  var v = CacheService.getScriptCache().get('cid:' + cid_(cid));
  return v ? { ok: true, found: true, result: JSON.parse(v) } : { ok: true, found: false };
}

/* ============================== Data ============================== */

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName(SHEET);
  if (!s) {
    s = ss.insertSheet(SHEET);
    s.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  return s;
}

function rowsAfter_(since) {
  var s = sheet_(), last = s.getLastRow();
  var from = Math.max(2, (Number(since) || 1) + 1);
  if (last < from) return { last: Math.max(1, last), rows: [] };
  var rows = s.getRange(from, 1, last - from + 1, HEAD.length).getValues().map(function (r) {
    return { id: String(r[0]), code: String(r[2]), name: String(r[3]), song: String(r[4]), title: String(r[5]),
      artist: String(r[6]), writeIn: r[7] === true || String(r[7]).toUpperCase() === 'TRUE' };
  });
  return { last: last, rows: rows };
}

/** One line of plain text. A leading apostrophe keeps typed text from becoming a formula. */
function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function safe_(s) { return "'" + s; }

function getState_() {
  var cache = CacheService.getScriptCache();
  var v = cache.get('state');
  if (!v) {
    v = PropertiesService.getScriptProperties().getProperty('STATE') || '';
    if (v) cache.put('state', v, 21600);
  }
  return v ? JSON.parse(v) : { code: '', open: false, order: [], now: '', done: [], no: {}, taken: [], hide: [] };
}

function setState_(st) {
  var out = {
    code: clean_(st.code, 8).toUpperCase(), open: st.open === true,
    order: ids_(st.order, 150), now: clean_(st.now, 20), done: ids_(st.done, 200), no: {},
    taken: ids_(st.taken, 200), hide: ids_(st.hide, 250), mins: Math.max(0, Math.min(999, Number(st.mins) || 0))
  };
  Object.keys(st.no || {}).slice(-150).forEach(function (k) { out.no[clean_(k, 20)] = clean_(st.no[k], 10); });
  var text = JSON.stringify(out);
  var cache = CacheService.getScriptCache();
  if (cache.get('state') === text) return;
  cache.put('state', text, 21600);
  try { PropertiesService.getScriptProperties().setProperty('STATE', text); } catch (e) { console.error('STATE not saved: ' + e); }
}
function ids_(a, max) {
  return (Array.isArray(a) ? a : []).slice(-max).map(function (x) { return clean_(x, 40); });
}

/* ============================== Students ============================== */

function publicState_(code, id) {
  var st = getState_();
  var match = !!st.code && String(code || '').toUpperCase() === st.code;
  var out = { ok: true, codeOk: match, open: st.open };
  if (!match) return out;
  out.taken = st.taken; out.hide = st.hide; out.line = st.order.length; out.mins = st.mins;
  if (id) {
    id = String(id);
    var i = st.order.indexOf(id);
    if (st.now === id) out.mine = { s: 'now' };
    else if (i >= 0) out.mine = { s: 'line', pos: i + 1 };
    else if (st.done.indexOf(id) >= 0) out.mine = { s: 'done' };
    else if (st.no[id]) out.mine = { s: 'no', why: st.no[id] };
    else out.mine = { s: 'wait' };
  }
  return out;
}

function request_(b) {
  var name = clean_(b.name, LIMITS.name), title = clean_(b.title, LIMITS.title), artist = clean_(b.artist, LIMITS.artist);
  var song = String(b.song || '').replace(/[^a-z0-9-]/g, '').slice(0, 40);
  var writeIn = b.writeIn === true;
  if (name.length < 2) return { ok: false, error: 'Type your name first.' };
  if (title.length < 1 || (!writeIn && !song)) return { ok: false, error: 'Pick a song first.' };

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Lots of people are signing up right now. Try again in a few seconds.' };
  try {
    var st = getState_();
    if (!st.code || String(b.code || '').toUpperCase() !== st.code) return { ok: false, error: 'That code isn\'t right. Check the big screen.', badCode: true };
    if (!st.open) return { ok: false, error: 'Sign-ups are closed right now.' };
    if (!writeIn && st.taken.indexOf(song) >= 0) return { ok: false, error: 'Someone already took that song. Pick another one.' };

    // The same send arriving twice (slow network, then the backup route) must not sign someone up twice.
    var cache = CacheService.getScriptCache();
    var cid = cid_(b.cid), sent = cid && cache.get('req:' + cid);
    if (sent) return { ok: true, id: sent };

    var minute = 'min:' + Math.floor(new Date().getTime() / 60000);
    var n = Number(cache.get(minute) || 0);
    if (n >= LIMITS.perMinute) return { ok: false, error: 'Lots of people are signing up right now. Try again in a minute.' };

    var mine = rowsAfter_(1).rows.filter(function (r) { return r.code === st.code; });
    if (mine.length >= LIMITS.perSession) return { ok: false, error: 'The line is full.' };
    var lower = name.toLowerCase();
    var already = mine.some(function (r) {
      return r.name.toLowerCase() === lower && st.done.indexOf(r.id) < 0 && !st.no[r.id];
    });
    if (already) return { ok: false, error: '"' + name + '" is already in line. If that isn\'t you, add your last initial.' };

    var id = 'R' + new Date().getTime().toString(36).slice(-6) + Math.floor(Math.random() * 1296).toString(36);
    sheet_().appendRow([id, new Date(), st.code, safe_(name), safe_(song), safe_(title), safe_(artist), writeIn]);
    cache.put(minute, String(n + 1), 120);
    if (cid) cache.put('req:' + cid, id, 600);
    return { ok: true, id: id };
  } finally { lock.releaseLock(); }
}

/* ============================== Host ============================== */

function hostSync_(b) {
  var real = PropertiesService.getScriptProperties().getProperty('HOST_KEY');
  if (!real || String(b.key || '') !== real) {
    // The right key always works; only wrong guesses are slowed down.
    var cache = CacheService.getScriptCache(), fails = Number(cache.get('fails') || 0);
    cache.put('fails', String(fails + 1), 600);
    return { ok: false, auth: false, error: fails >= 10 ? 'Too many wrong keys. Wait 10 minutes.' : 'That host key isn\'t right.' };
  }
  if (b.state) setState_(b.state);
  var since = Number(b.since) || 1;
  var r = rowsAfter_(since);
  if (r.last < since) r = rowsAfter_(1); // rows were deleted from the sheet
  var code = b.state ? clean_(b.state.code, 8).toUpperCase() : getState_().code;
  return { ok: true, last: r.last, rows: r.rows.filter(function (x) { return x.code === code; }) };
}
