/**
 * Sight or Sound: receives study data and adds it to this Google Sheet.
 * Paste into Extensions > Apps Script of the study Sheet, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Nothing can be read back through the web address.
 *
 * @OnlyCurrentDoc
 */

var SESSION_COLUMNS = [
  'participant_code', 'created_at', 'completed_at', 'status', 'exclude', 'exclusion_reason',
  'age_years', 'gender', 'handedness', 'response_hand', 'headphones', 'input_method', 'device_type',
  'median_light_ms', 'median_sound_ms', 'light_minus_sound_ms', 'valid_light', 'valid_sound',
  'too_early_main', 'too_early_practice', 'missed_main', 'interrupted_main',
  'refresh_rate_hz', 'audio_base_latency_ms', 'audio_output_latency_ms',
  'screen_width', 'screen_height', 'consent_version', 'user_agent', 'session_id'
];
var TRIAL_COLUMNS = [
  'participant_code', 'phase', 'trial_index', 'condition', 'foreperiod_ms',
  'onset_ts', 'response_ts', 'rt_ms', 'outcome', 'saved_at', 'trial_id'
];
var MAX_TRIALS_PER_SESSION = 150;
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function doGet() {
  return reply_({ ok: true, service: 'Sight or Sound' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var text = e && e.postData && e.postData.contents;
    if (!text || text.length > 100000) throw new Error('bad request');
    var body = JSON.parse(text);
    if (!UUID.test(body.session_id)) throw new Error('bad session');
    lock.waitLock(25000);
    if (body.action === 'start') return reply_(start_(body));
    if (body.action === 'trials') return reply_(saveTrials_(body));
    if (body.action === 'finish') return reply_(setStatus_(body, 'completed'));
    if (body.action === 'abandon') return reply_(setStatus_(body, 'abandoned'));
    throw new Error('unknown action');
  } catch (err) {
    return reply_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Actions ---------------- */

function start_(body) {
  var sheet = sheet_('Sessions', SESSION_COLUMNS);
  var found = findSession_(sheet, body.session_id);
  if (found) return { ok: true, participant_code: found.code }; // a repeated request, not a new person

  var p = body.participant || {};
  var row = sheet.getLastRow() + 1;
  var code = newCode_(sheet);
  var values = {
    participant_code: code,
    created_at: new Date(),
    status: 'in_progress',
    age_years: p.age_years === 'prefer_not_to_say' ? p.age_years : number_(p.age_years, 18, 99, true),
    gender: oneOf_(p.gender, ['woman', 'man', 'non_binary', 'prefer_not_to_say']),
    handedness: oneOf_(p.handedness, ['right', 'left', 'both']),
    response_hand: oneOf_(p.response_hand, ['right', 'left']),
    headphones: oneOf_(p.headphones, ['yes', 'no']),
    input_method: oneOf_(p.input_method, ['keyboard', 'touch']),
    device_type: oneOf_(p.device_type, ['desktop', 'tablet', 'phone']),
    refresh_rate_hz: number_(p.refresh_rate_hz, 0, 1000),
    audio_base_latency_ms: number_(p.audio_base_latency_ms, 0, 10000),
    audio_output_latency_ms: number_(p.audio_output_latency_ms, 0, 10000),
    screen_width: number_(p.screen_width, 0, 20000),
    screen_height: number_(p.screen_height, 0, 20000),
    consent_version: text_(p.consent_version, 40),
    user_agent: text_(p.user_agent, 400),
    session_id: body.session_id
  };
  // Results are formulas, so they follow the cleaning rules on the Summary tab.
  var good = 'Trials!$B$2:$B="main",Trials!$I$2:$I="valid",Trials!$H$2:$H>=Summary!$B$5,Trials!$H$2:$H<=Summary!$B$6';
  var mine = 'Trials!$A$2:$A=$A' + row;
  var rt = function (c) { return '=IFERROR(MEDIAN(FILTER(Trials!$H$2:$H,' + mine + ',Trials!$D$2:$D="' + c + '",' + good + ')),"")'; };
  var n = function (c) {
    return '=COUNTIFS(Trials!$A$2:$A,$A' + row + ',Trials!$B$2:$B,"main",Trials!$D$2:$D,"' + c +
      '",Trials!$I$2:$I,"valid",Trials!$H$2:$H,">="&Summary!$B$5,Trials!$H$2:$H,"<="&Summary!$B$6)';
  };
  var count = function (phase, outcome) {
    return '=COUNTIFS(Trials!$A$2:$A,$A' + row + ',Trials!$B$2:$B,"' + phase + '",Trials!$I$2:$I,"' + outcome + '")';
  };
  values.median_light_ms = rt('light');
  values.median_sound_ms = rt('sound');
  values.light_minus_sound_ms = '=IF(AND(ISNUMBER(N' + row + '),ISNUMBER(O' + row + ')),N' + row + '-O' + row + ',"")';
  values.valid_light = n('light');
  values.valid_sound = n('sound');
  values.too_early_main = count('main', 'early');
  values.too_early_practice = count('practice', 'early');
  values.missed_main = count('main', 'miss');
  values.interrupted_main = count('main', 'interrupted');

  write_(sheet, row, [SESSION_COLUMNS.map(function (c) { return values[c] === undefined ? '' : values[c]; })]);
  return { ok: true, participant_code: code };
}

function saveTrials_(body) {
  var session = findSession_(sheet_('Sessions', SESSION_COLUMNS), body.session_id);
  if (!session) throw new Error('unknown session');
  if (session.status === 'completed') throw new Error('session finished');
  return { ok: true, added: addTrials_(session.code, body.trials) };
}

function setStatus_(body, status) {
  var sheet = sheet_('Sessions', SESSION_COLUMNS);
  var session = findSession_(sheet, body.session_id);
  if (!session) throw new Error('unknown session');
  if (session.status === 'completed') return { ok: true };
  if (body.trials) addTrials_(session.code, body.trials);
  sheet.getRange(session.row, SESSION_COLUMNS.indexOf('status') + 1).setValue(status);
  if (status === 'completed') {
    sheet.getRange(session.row, SESSION_COLUMNS.indexOf('completed_at') + 1).setValue(new Date());
  }
  return { ok: true };
}

function addTrials_(code, trials) {
  if (!Array.isArray(trials) || trials.length > MAX_TRIALS_PER_SESSION) throw new Error('bad trials');
  var sheet = sheet_('Trials', TRIAL_COLUMNS);
  var last = sheet.getLastRow();
  var seen = {};
  var already = 0;
  if (last > 1) {
    var codes = sheet.getRange(2, 1, last - 1, 1).getValues();
    var ids = sheet.getRange(2, TRIAL_COLUMNS.length, last - 1, 1).getValues();
    for (var i = 0; i < codes.length; i++) if (codes[i][0] === code) { seen[ids[i][0]] = true; already++; }
  }
  var now = new Date();
  var rows = [];
  trials.forEach(function (t) {
    if (!UUID.test(t.id) || seen[t.id]) return; // retries never create duplicates
    seen[t.id] = true;
    rows.push([
      code, oneOf_(t.phase, ['practice', 'main']), number_(t.trial_index, 0, 1000, true),
      oneOf_(t.condition, ['light', 'sound']), number_(t.foreperiod_ms, 0, 60000, true),
      number_(t.onset_ts, 0, 1e9), number_(t.response_ts, 0, 1e9), number_(t.rt_ms, 0, 10000),
      oneOf_(t.outcome, ['valid', 'early', 'miss', 'interrupted']), now, t.id
    ]);
  });
  if (already + rows.length > MAX_TRIALS_PER_SESSION) throw new Error('too many trials');
  if (rows.length) write_(sheet, last + 1, rows);
  return rows.length;
}

/* ---------------- Sheet menu ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Study').addItem('Delete a participant by code', 'deleteParticipant').addToUi();
}

function deleteParticipant() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('Delete a participant', 'Enter the participant code, for example RT-7K3Q', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var code = answer.getResponseText().trim().toUpperCase();
  if (!/^RT-[A-Z0-9]{4}$/.test(code)) return ui.alert('That is not a participant code.');
  var sure = ui.alert('Delete all data for ' + code + '?', 'This removes their session and every trial.', ui.ButtonSet.YES_NO);
  if (sure !== ui.Button.YES) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var trials = removeRows_(sheet_('Trials', TRIAL_COLUMNS), code);
    var sessions = removeRows_(sheet_('Sessions', SESSION_COLUMNS), code);
    ui.alert(sessions ? 'Deleted ' + code + ' and ' + trials + ' trials.' : 'No participant found with code ' + code + '.');
  } finally {
    lock.releaseLock();
  }
}

function removeRows_(sheet, code) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var codes = sheet.getRange(2, 1, last - 1, 1).getValues();
  var removed = 0;
  for (var i = codes.length - 1; i >= 0; i--) {
    if (codes[i][0] === code) { sheet.deleteRow(i + 2); removed++; }
  }
  return removed;
}

/* ---------------- Helpers ---------------- */

function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, columns) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
  return sheet;
}

function write_(sheet, row, rows) {
  var missing = row + rows.length - 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing + 200);
  sheet.getRange(row, 1, rows.length, rows[0].length).setValues(rows);
}

function findSession_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var ids = sheet.getRange(2, SESSION_COLUMNS.length, last - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (ids[i][0] === id) {
      var first = sheet.getRange(i + 2, 1, 1, 4).getValues()[0];
      return { row: i + 2, code: first[0], status: first[3] };
    }
  }
  return null;
}

function newCode_(sheet) {
  var letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var last = sheet.getLastRow();
  var used = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return r[0]; }) : [];
  var code;
  do {
    code = 'RT-';
    for (var i = 0; i < 4; i++) code += letters.charAt(Math.floor(Math.random() * letters.length));
  } while (used.indexOf(code) !== -1);
  return code;
}

function oneOf_(v, allowed) {
  if (allowed.indexOf(v) === -1) throw new Error('bad value');
  return v;
}

function number_(v, min, max, required) {
  if (v === null || v === undefined || v === '') {
    if (required) throw new Error('missing number');
    return '';
  }
  var n = Number(v);
  if (!isFinite(n) || n < min || n > max) throw new Error('bad number');
  return Math.round(n * 100) / 100;
}

/** Plain text only: never lets a visitor's text run as a formula in the Sheet. */
function text_(v, max) {
  var s = String(v === null || v === undefined ? '' : v).replace(/[^\x20-\x7E]/g, '').slice(0, max);
  return /^\s*[=+\-@]/.test(s) ? "'" + s : s;
}
