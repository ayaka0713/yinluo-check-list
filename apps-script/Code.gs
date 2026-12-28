/**
 * 吟珞私中自動戰情表 - 後台總管程式（每日一列檢核彙整版）
 *
 * 試算表結構：
 * - 每日檢核彙整：日期、星期、當日未完成項目、線上耗時彙整、完成數、備註（每天一列）
 * - 戰情表：活動與逐題錯題紀錄
 * - 已練範圍總覽：Gemini 拍照彙整匯入
 * - 獎勵帳本：每日 +50 與實體獎勵兌換防重複
 * - _系統狀態：隱藏的每日任務狀態 JSON，避免每日彙整表逐項列太長
 */

var TIME_ZONE = 'Asia/Taipei';
var SHEET_DAILY = '每日檢核彙整';
var SHEET_BATTLE = '戰情表';
var SHEET_OVERVIEW = '已練範圍總覽';
var SHEET_REWARD = '獎勵帳本';
var SHEET_STATE = '_系統狀態';
var OLD_SHEET_CHECKLIST = '每週自主作戰檢核';

var DAILY_HEADERS = ['日期', '星期', '當日未完成項目', '線上耗時彙整', '完成數', '備註'];
var BATTLE_HEADERS = ['日期', '科目', '活動', '類型', '題目/觀念', '孩子答案', '正確答案', '錯誤類型', '分數', '耗時(分)', '備註', '紀錄編號'];
var OVERVIEW_HEADERS = ['科目', '教材/課程來源', '已完成單元/堂數範圍', '備註', '更新日期'];
var REWARD_HEADERS = ['日期', '類型', '來源', '點數', '獎勵', '兌換碼', '紀錄編號', '建立時間'];
var STATE_HEADERS = ['日期', '狀態JSON', '更新時間'];

var TASK_CATALOG = {
  sat_zh: { label: '國文講義（週六）', subject: '國文', online: false },
  sat_math: { label: '數學講義（週六）', subject: '數學', online: false },
  sun_zh_paper: { label: '國文練習卷（週日）', subject: '國文', online: false },
  sun_zh_read: { label: '國文閱讀本（週日）', subject: '國文', online: false },
  sun_math_paper: { label: '數學練習卷（週日）', subject: '數學', online: false },
  sun_eng_gram: { label: '英文 A++ 文法（週日）', subject: '英文', online: false },
  sat_corrected: { label: '週六講義訂正（國＋數）', subject: '國文/數學', online: false },
  sun_corrected: { label: '週日考卷／閱讀／文法訂正', subject: '綜合', online: false },
  wed_eng_vocab: { label: '英文背單字（週三）', subject: '英文', online: false },
  wed_eng_paper: { label: '英文練習卷（週三）', subject: '英文', online: false },
  school_hw: { label: '學校作業', subject: '學校', online: false },
  pig_zh_done: { label: '國文互動（科舉大富翁）', subject: '國文', online: true },
  pig_math_done: { label: '數學互動破案', subject: '數學', online: true },
  pig_math_paper: { label: '數學週五實體卷', subject: '數學', online: false },
  pig_eng_listen: { label: '英文聽力', subject: '英文', online: true },
  pig_eng_paper: { label: '英文週五實體卷', subject: '英文', online: false },
  violin: { label: '小提琴 15 分鐘', subject: '音樂', online: false },
  self_check: { label: '自我檢查', subject: '生活', online: false },
  line_2130: { label: '21:30 結算', subject: '生活', online: false },
  line_2200: { label: '22:00 熄燈', subject: '生活', online: false }
};

var LEGACY_TASK_LABEL_TO_ID = {
  '國文：互動式頁面': 'pig_zh_done',
  '國文互動': 'pig_zh_done',
  '科舉大富翁': 'pig_zh_done',
  '數學：互動破案': 'pig_math_done',
  '數學任務': 'pig_math_done',
  '數學互動': 'pig_math_done',
  '英文：聽英文': 'pig_eng_listen',
  '英文任務': 'pig_eng_listen',
  '學校作業': 'school_hw',
  '小提琴練琴 15 分鐘': 'violin',
  '小提琴': 'violin',
  '自我檢查': 'self_check',
  '21:30': 'line_2130',
  '22:00': 'line_2200',
  '心夢想': 'sat_zh'
};

function doGet(e) {
  var params = (e && e.parameter) || {};
  var result;
  try {
    result = dispatchRequest_(params.action || '', parsePayload_(params.payload), params);
  } catch (err) {
    result = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return outputResult_(result, params.callback);
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return outputResult_({ ok: false, error: 'POST JSON 格式錯誤' }, '');
  }
  var result;
  try {
    result = dispatchRequest_(body.action || '', body.payload || body, {});
  } catch (err2) {
    result = { ok: false, error: String(err2 && err2.message ? err2.message : err2) };
  }
  return outputResult_(result, '');
}

function dispatchRequest_(action, payload, params) {
  payload = payload || {};
  params = params || {};

  if (!action || action === 'health') {
    return { ok: true, service: 'yinluo-exam', date: todaySlash_(), version: '2026-12-28-daily-summary' };
  }
  if (action === 'getDailyState') return withLock_(function () { return { ok: true, day: getDailyState_(payload.date || params.date) }; });
  if (action === 'getWeekState' || action === 'getChecklist') {
    return withLock_(function () {
      var weekStart = payload.weekStart || params.weekStart || getSaturdaySlash_(todaySlash_());
      var days = [];
      for (var i = 0; i < 7; i++) days.push(getDailyState_(addDaysSlash_(weekStart, i)));
      return { ok: true, weekStart: normalizeDate_(weekStart), days: days, records: days };
    });
  }
  if (action === 'syncDailyChecklist') return withLock_(function () { return { ok: true, day: syncDailyChecklist_(payload) }; });
  if (action === 'syncWeekChecklist' || action === 'syncChecklist') {
    return withLock_(function () {
      var inputDays = payload.days || payload.dailySummaries || [];
      if (!inputDays.length && payload.records) inputDays = legacyRecordsToDays_(payload.records);
      var days = inputDays.map(function (day) { return syncDailyChecklist_(day); });
      return { ok: true, days: days, synced: days.length };
    });
  }
  if (action === 'recordActivity') return withLock_(function () { return recordActivity_(payload); });
  if (action === 'claimDailyBonus') return withLock_(function () { return claimDailyBonus_(payload); });
  if (action === 'redeemReward') return withLock_(function () { return redeemReward_(payload); });
  if (action === 'importOverview' || action === 'addOverview' || action === 'addOverviewBatch') {
    return withLock_(function () { return importOverview_(payload); });
  }
  if (params.title) {
    return withLock_(function () {
      return recordActivity_({
        recordId: params.recordId || '',
        date: params.date || todaySlash_(),
        subject: params.subject || '',
        activityLabel: params.title,
        taskId: inferTaskId_(params.subject, params.title),
        durationMinutes: Number(params.actualMinutes || params.estMinutes || 0),
        firstScore: params.firstScore || '',
        wrongItems: splitWrongList_(params.wrongList),
        note: params.note || ''
      });
    });
  }
  return { ok: false, error: '未知 action：' + action };
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function parsePayload_(text) {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error('payload JSON 格式錯誤');
  }
}

function outputResult_(result, callback) {
  var json = JSON.stringify(result);
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$]*(\.[A-Za-z_$][0-9A-Za-z_$]*)*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/** 建立新版工作表與標題；不刪除舊資料。 */
function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheet_(ss, SHEET_DAILY, DAILY_HEADERS, [14, 10, 42, 42, 12, 42]);
  ensureSheet_(ss, SHEET_BATTLE, BATTLE_HEADERS, [14, 10, 22, 12, 36, 24, 24, 18, 12, 12, 36, 24]);
  ensureSheet_(ss, SHEET_OVERVIEW, OVERVIEW_HEADERS, [12, 30, 36, 42, 14]);
  ensureSheet_(ss, SHEET_REWARD, REWARD_HEADERS, [14, 18, 24, 10, 28, 18, 34, 20]);
  var state = ensureSheet_(ss, SHEET_STATE, STATE_HEADERS, [14, 80, 20]);
  state.hideSheet();
  return 'setupSheets done';
}

/**
 * 一次性遷移：先備份舊「戰情表」與「每週自主作戰檢核」，再建立每日一列彙整。
 * 可重複執行；已完成遷移時不會再次清空戰情表。
 */
function migrateSheets20261228() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('MIGRATION_20261228_DONE') === '1') {
    setupSheets();
    return 'migration already done';
  }

  backupSheetIfExists_(ss, SHEET_BATTLE, '戰情表_備份_20261228');
  backupSheetIfExists_(ss, OLD_SHEET_CHECKLIST, '每週自主作戰檢核_備份_20261228');

  var oldBattleRows = readSheetValues_(ss, '戰情表_備份_20261228');
  var oldChecklistRows = readSheetValues_(ss, '每週自主作戰檢核_備份_20261228');

  setupSheets();

  var battle = ss.getSheetByName(SHEET_BATTLE);
  battle.clearContents();
  battle.getRange(1, 1, 1, BATTLE_HEADERS.length).setValues([BATTLE_HEADERS]).setFontWeight('bold');
  battle.setFrozenRows(1);

  for (var i = 1; i < oldBattleRows.length; i++) {
    var r = oldBattleRows[i];
    var date = normalizeDate_(r[0]);
    if (!date) continue;
    upsertDailySummaryRow_(date, {
      weekday: weekdayLabel_(date),
      unfinishedText: String(r[2] || ''),
      onlineSummary: String(r[3] || ''),
      completedText: String(r[4] || ''),
      note: String(r[5] || '')
    });
  }

  var grouped = {};
  for (var j = 1; j < oldChecklistRows.length; j++) {
    var row = oldChecklistRows[j];
    var d = normalizeDate_(row[1]);
    var taskLabel = String(row[3] || '').trim();
    var taskId = LEGACY_TASK_LABEL_TO_ID[taskLabel] || findTaskIdByLabel_(taskLabel);
    if (!d || !taskId) continue;
    if (!grouped[d]) grouped[d] = createEmptyState_(d);
    var done = row[4] === true || String(row[4]).toUpperCase() === 'TRUE' || Number(row[6]) === 1;
    grouped[d].tasks[taskId] = {
      done: done,
      minutes: parseMinutes_(row[5]),
      completedAt: '',
      source: String(row[7] || 'legacy'),
      updatedAt: 1
    };
  }
  Object.keys(grouped).sort().forEach(function (dateKey) {
    saveState_(grouped[dateKey]);
    writeDailySummary_(grouped[dateKey]);
  });

  props.setProperty('MIGRATION_20261228_DONE', '1');
  return 'migration done: daily=' + Object.keys(grouped).length;
}

function backupSheetIfExists_(ss, sourceName, backupName) {
  var source = ss.getSheetByName(sourceName);
  if (!source || ss.getSheetByName(backupName)) return;
  var copy = source.copyTo(ss);
  copy.setName(backupName);
}

function readSheetValues_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 1) return [];
  return sheet.getDataRange().getValues();
}

function ensureSheet_(ss, name, headers, widths) {
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  var current = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var needsHeader = headers.some(function (h, idx) { return String(current[idx] || '') !== h; });
  if (needsHeader && sheet.getLastRow() <= 1) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  }
  sheet.setFrozenRows(1);
  widths.forEach(function (w, idx) { sheet.setColumnWidth(idx + 1, w); });
  return sheet;
}

function getDailyState_(dateInput) {
  setupSheets();
  var date = normalizeDate_(dateInput) || todaySlash_();
  var state = loadState_(date) || createEmptyState_(date);
  return publicState_(state);
}

function syncDailyChecklist_(payload) {
  setupSheets();
  var date = normalizeDate_(payload.date) || todaySlash_();
  var state = loadState_(date) || createEmptyState_(date);

  if (Array.isArray(payload.requiredTaskIds) && payload.requiredTaskIds.length) {
    state.requiredTaskIds = payload.requiredTaskIds.filter(function (id) { return !!TASK_CATALOG[id]; });
  }
  if (!state.requiredTaskIds.length) state.requiredTaskIds = requiredTaskIdsForDate_(date);

  var incomingTasks = payload.tasks || {};
  Object.keys(incomingTasks).forEach(function (taskId) {
    if (!TASK_CATALOG[taskId]) return;
    var incoming = normalizeTaskState_(incomingTasks[taskId]);
    var existing = state.tasks[taskId];
    if (!existing || incoming.updatedAt >= Number(existing.updatedAt || 0)) {
      state.tasks[taskId] = incoming;
    }
  });

  if (payload.distractions !== undefined) state.distractions = Math.max(0, Number(payload.distractions || 0));
  if (payload.estFinish !== undefined) state.estFinish = String(payload.estFinish || '');
  if (payload.actFinish !== undefined) state.actFinish = String(payload.actFinish || '');
  if (payload.note !== undefined) state.note = String(payload.note || '');
  state.updatedAt = new Date().toISOString();

  saveState_(state);
  writeDailySummary_(state);
  return publicState_(state);
}

function recordActivity_(payload) {
  setupSheets();
  var date = normalizeDate_(payload.date) || todaySlash_();
  var recordId = String(payload.recordId || '').trim() || ('activity-' + date.replace(/\//g, '') + '-' + new Date().getTime());
  var battle = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_BATTLE);
  if (findRecordIdRow_(battle, 12, recordId) > 0) {
    return { ok: true, recorded: false, duplicate: true, autoChecked: false, recordId: recordId, day: getDailyState_(date) };
  }

  var subject = String(payload.subject || '');
  var activity = String(payload.activityLabel || payload.title || payload.activityId || '互動練習');
  var duration = Math.max(0, Math.round(Number(payload.durationMinutes || 0)));
  var score = String(payload.firstScore || (payload.answeredCount !== undefined ? (Number(payload.correctCount || 0) + '/' + Number(payload.answeredCount || 0)) : ''));
  var wrongItems = Array.isArray(payload.wrongItems) ? payload.wrongItems : [];

  if (wrongItems.length) {
    wrongItems.forEach(function (item, idx) {
      battle.appendRow([
        date,
        subject,
        activity,
        '錯題',
        [item.id, item.source, item.concept, item.question].filter(Boolean).join('｜'),
        String(item.userAnswer || item.userNote || ''),
        String(item.correctAnswer || ''),
        String(item.errorType || ''),
        score,
        duration,
        String(item.explanation || payload.note || ''),
        recordId + (wrongItems.length > 1 ? '#' + (idx + 1) : '')
      ]);
    });
  } else {
    battle.appendRow([date, subject, activity, '活動完成', '全對或無錯題明細', '', '', '', score, duration, String(payload.note || ''), recordId]);
  }

  var taskId = payload.taskId || inferTaskId_(subject, activity);
  var answered = payload.answeredCount === undefined ? 1 : Number(payload.answeredCount || 0);
  var autoChecked = false;
  var state = loadState_(date) || createEmptyState_(date);
  if (taskId && TASK_CATALOG[taskId] && answered > 0 && payload.autoCheck !== false) {
    var existing = state.tasks[taskId] || {};
    state.tasks[taskId] = {
      done: true,
      minutes: Math.max(0, Number(existing.minutes || 0)) + duration,
      completedAt: String(payload.completedAt || nowHHMM_()),
      source: 'auto',
      updatedAt: new Date().getTime()
    };
    autoChecked = state.requiredTaskIds.indexOf(taskId) >= 0;
  }
  var activityNote = activity + (score ? ' ' + score : '') + (duration ? '，' + duration + '分' : '');
  state.note = appendUniqueNote_(state.note, activityNote);
  state.updatedAt = new Date().toISOString();
  saveState_(state);
  writeDailySummary_(state);

  return { ok: true, recorded: true, duplicate: false, autoChecked: autoChecked, recordId: recordId, day: publicState_(state) };
}

function claimDailyBonus_(payload) {
  setupSheets();
  var date = todaySlash_();
  var source = String(payload.source || 'chinese-monopoly');
  var recordId = 'daily-bonus|' + date + '|' + source;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REWARD);
  if (findRecordIdRow_(sheet, 7, recordId) > 0) {
    return { ok: true, claimed: false, alreadyClaimed: true, amount: 0, date: date, recordId: recordId };
  }
  sheet.appendRow([date, '每日首踩兌換格', source, 50, '每日 +50', '', recordId, nowDateTime_()]);
  return { ok: true, claimed: true, alreadyClaimed: false, amount: 50, date: date, recordId: recordId };
}

function redeemReward_(payload) {
  setupSheets();
  var recordId = String(payload.recordId || '').trim();
  if (!recordId) throw new Error('redeemReward 缺少 recordId');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_REWARD);
  var existingRow = findRecordIdRow_(sheet, 7, recordId);
  if (existingRow > 0) {
    var values = sheet.getRange(existingRow, 1, 1, REWARD_HEADERS.length).getValues()[0];
    return { ok: true, recorded: false, alreadyRecorded: true, voucherCode: String(values[5] || ''), date: normalizeDate_(values[0]) };
  }
  var date = todaySlash_();
  var voucherCode = 'KJ-' + hashCode_(recordId).toString(36).toUpperCase().slice(0, 6);
  while (voucherCode.length < 9) voucherCode += '0';
  sheet.appendRow([
    date,
    '實體獎勵兌換',
    String(payload.source || 'chinese-monopoly'),
    -Math.abs(Number(payload.cost || 0)),
    String(payload.rewardName || ''),
    voucherCode,
    recordId,
    nowDateTime_()
  ]);
  return { ok: true, recorded: true, alreadyRecorded: false, voucherCode: voucherCode, date: date };
}

function importOverview_(payload) {
  setupSheets();
  var rows = payload.rows || payload.items || [];
  if (!rows.length && payload.subject) rows = [payload];
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_OVERVIEW);
  var existing = {};
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    existing[overviewKey_(values[i][0], values[i][1], values[i][2], values[i][3], normalizeDate_(values[i][4]))] = true;
  }
  var added = 0;
  var skipped = 0;
  rows.forEach(function (row) {
    var subject = String(row.subject || row['科目'] || '').trim();
    var source = String(row.source || row['教材/課程來源'] || row['來源'] || '').trim();
    var range = String(row.range || row['已完成單元/堂數範圍'] || row['範圍'] || '').trim();
    var note = String(row.note || row['備註'] || '').trim();
    var date = normalizeDate_(row.date || row['更新日期']) || todaySlash_();
    if (!subject || !range) { skipped++; return; }
    var key = overviewKey_(subject, source, range, note, date);
    if (existing[key]) { skipped++; return; }
    sheet.appendRow([subject, source, range, note, date]);
    existing[key] = true;
    added++;
  });
  return { ok: true, added: added, skipped: skipped };
}

function overviewKey_(subject, source, range, note, date) {
  return [subject, source, range, note, date].map(function (v) { return String(v || '').trim(); }).join('|');
}

function createEmptyState_(date) {
  return {
    date: date,
    weekday: weekdayLabel_(date),
    requiredTaskIds: requiredTaskIdsForDate_(date),
    tasks: {},
    distractions: 0,
    estFinish: '',
    actFinish: '',
    note: '',
    updatedAt: ''
  };
}

function publicState_(state) {
  var summary = summarizeState_(state);
  return {
    date: state.date,
    weekday: state.weekday || weekdayLabel_(state.date),
    requiredTaskIds: state.requiredTaskIds || [],
    tasks: state.tasks || {},
    distractions: Number(state.distractions || 0),
    estFinish: state.estFinish || '',
    actFinish: state.actFinish || '',
    note: state.note || '',
    unfinished: summary.unfinished,
    unfinishedText: summary.unfinishedText,
    onlineSummary: summary.onlineSummary,
    completedCount: summary.completedCount,
    requiredCount: summary.requiredCount,
    completedText: summary.completedText,
    updatedAt: state.updatedAt || ''
  };
}

function summarizeState_(state) {
  var required = (state.requiredTaskIds && state.requiredTaskIds.length) ? state.requiredTaskIds : requiredTaskIdsForDate_(state.date);
  var unfinished = [];
  var completed = 0;
  var onlineParts = [];

  required.forEach(function (taskId) {
    var meta = TASK_CATALOG[taskId];
    var task = (state.tasks || {})[taskId] || {};
    if (task.done) {
      completed++;
      if (meta && meta.online) {
        var part = meta.subject;
        if (Number(task.minutes || 0) > 0) part += ' ' + Math.round(Number(task.minutes)) + '分';
        else part += '已完成';
        if (task.completedAt) part += '（' + task.completedAt + '完成）';
        onlineParts.push(part);
      }
    } else if (meta) {
      unfinished.push(meta.label);
    }
  });

  return {
    unfinished: unfinished,
    unfinishedText: unfinished.length ? unfinished.join('、') : '全部完成',
    onlineSummary: onlineParts.length ? onlineParts.join('；') : '—',
    completedCount: completed,
    requiredCount: required.length,
    completedText: completed + '/' + required.length
  };
}

function writeDailySummary_(state) {
  var summary = summarizeState_(state);
  var noteParts = [];
  if (state.note) noteParts.push(state.note);
  if (Number(state.distractions || 0) > 0) noteParts.push('分心 ' + Number(state.distractions) + ' 次');
  if (state.estFinish || state.actFinish) noteParts.push('預估 ' + (state.estFinish || '—') + '／實際 ' + (state.actFinish || '—'));
  upsertDailySummaryRow_(state.date, {
    weekday: state.weekday || weekdayLabel_(state.date),
    unfinishedText: summary.unfinishedText,
    onlineSummary: summary.onlineSummary,
    completedText: summary.completedText,
    note: noteParts.join('；')
  });
}

function upsertDailySummaryRow_(date, summary) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DAILY);
  var row = findDateRow_(sheet, date);
  var values = [[date, summary.weekday, summary.unfinishedText, summary.onlineSummary, summary.completedText, summary.note]];
  if (row > 0) sheet.getRange(row, 1, 1, DAILY_HEADERS.length).setValues(values);
  else sheet.appendRow(values[0]);
  sortDailySheet_();
}

function sortDailySheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_DAILY);
  if (sheet.getLastRow() > 2) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, DAILY_HEADERS.length).sort({ column: 1, ascending: true });
  }
}

function loadState_(date) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_STATE);
  if (!sheet) return null;
  var row = findDateRow_(sheet, date);
  if (row < 0) return null;
  try {
    var state = JSON.parse(String(sheet.getRange(row, 2).getValue() || '{}'));
    state.date = date;
    state.weekday = weekdayLabel_(date);
    if (!state.requiredTaskIds || !state.requiredTaskIds.length) state.requiredTaskIds = requiredTaskIdsForDate_(date);
    if (!state.tasks) state.tasks = {};
    return state;
  } catch (err) {
    return null;
  }
}

function saveState_(state) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_STATE);
  var row = findDateRow_(sheet, state.date);
  var values = [[state.date, JSON.stringify(state), nowDateTime_()]];
  if (row > 0) sheet.getRange(row, 1, 1, STATE_HEADERS.length).setValues(values);
  else sheet.appendRow(values[0]);
}

function findDateRow_(sheet, date) {
  if (!sheet || sheet.getLastRow() < 2) return -1;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (normalizeDate_(values[i][0]) === date) return i + 2;
  }
  return -1;
}

function findRecordIdRow_(sheet, column, recordId) {
  if (!sheet || sheet.getLastRow() < 2) return -1;
  var values = sheet.getRange(2, column, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    var value = String(values[i][0] || '');
    if (value === recordId || value.indexOf(recordId + '#') === 0) return i + 2;
  }
  return -1;
}

function normalizeTaskState_(task) {
  task = task || {};
  return {
    done: task.done === true || String(task.done).toUpperCase() === 'TRUE',
    minutes: Math.max(0, Number(task.minutes || 0)),
    completedAt: String(task.completedAt || ''),
    source: String(task.source || 'manual'),
    updatedAt: Number(task.updatedAt || 0)
  };
}

function requiredTaskIdsForDate_(date) {
  var offset = dayOffsetSaturday_(date);
  var keys = [];
  if (offset === 0) keys.push('sat_zh', 'sat_math');
  if (offset === 1) keys.push('sun_zh_paper', 'sun_zh_read', 'sun_math_paper', 'sun_eng_gram', 'pig_eng_listen');
  if (offset >= 2 && offset <= 5) {
    keys.push('school_hw', 'pig_zh_done', 'pig_math_done', 'pig_eng_listen');
    if (offset === 4) keys.push('sat_corrected', 'sun_corrected', 'wed_eng_vocab', 'wed_eng_paper');
  }
  if (offset === 6) keys.push('school_hw', 'pig_math_paper', 'pig_eng_paper');
  keys.push('violin', 'self_check', 'line_2130', 'line_2200');
  return keys;
}

function dayOffsetSaturday_(date) {
  var d = parseSlashDate_(date);
  return (d.getDay() + 1) % 7;
}

function weekdayLabel_(date) {
  return ['週日', '週一', '週二', '週三', '週四', '週五', '週六'][parseSlashDate_(date).getDay()];
}

function inferTaskId_(subject, title) {
  var text = String(subject || '') + ' ' + String(title || '');
  if (/國文|國語|科舉大富翁/.test(text)) return 'pig_zh_done';
  if (/數學|豬探長/.test(text)) return 'pig_math_done';
  if (/英文|英語/.test(text)) return 'pig_eng_listen';
  return '';
}

function findTaskIdByLabel_(label) {
  var ids = Object.keys(TASK_CATALOG);
  for (var i = 0; i < ids.length; i++) {
    if (TASK_CATALOG[ids[i]].label === label) return ids[i];
  }
  return '';
}

function legacyRecordsToDays_(records) {
  var grouped = {};
  records.forEach(function (rec) {
    var date = normalizeDate_(rec.date);
    var taskId = LEGACY_TASK_LABEL_TO_ID[String(rec.task || '').trim()] || findTaskIdByLabel_(String(rec.task || '').trim());
    if (!date || !taskId) return;
    if (!grouped[date]) grouped[date] = { date: date, requiredTaskIds: requiredTaskIdsForDate_(date), tasks: {}, distractions: Number(rec.distractions || 0) };
    grouped[date].tasks[taskId] = {
      done: rec.done === true || String(rec.done).toUpperCase() === 'TRUE',
      minutes: parseMinutes_(rec.minutes),
      completedAt: String(rec.completedAt || ''),
      source: 'legacy',
      updatedAt: new Date().getTime()
    };
  });
  return Object.keys(grouped).map(function (date) { return grouped[date]; });
}

function splitWrongList_(text) {
  if (!text || text === '無') return [];
  return String(text).split(/[；;]/).filter(Boolean).map(function (concept) {
    return { concept: concept.trim() };
  });
}

function parseMinutes_(value) {
  if (typeof value === 'number') return Math.max(0, value);
  var match = String(value || '').match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function appendUniqueNote_(note, addition) {
  note = String(note || '').trim();
  if (!addition || note.indexOf(addition) >= 0) return note;
  return note ? note + '；' + addition : addition;
}

function normalizeDate_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, TIME_ZONE, 'yyyy/MM/dd');
  }
  var text = String(value).trim().replace(/-/g, '/');
  var match = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (!match) return '';
  return match[1] + '/' + pad2_(match[2]) + '/' + pad2_(match[3]);
}

function parseSlashDate_(date) {
  var parts = normalizeDate_(date).split('/').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function addDaysSlash_(date, delta) {
  var d = parseSlashDate_(date);
  d.setDate(d.getDate() + delta);
  return Utilities.formatDate(d, TIME_ZONE, 'yyyy/MM/dd');
}

function getSaturdaySlash_(date) {
  return addDaysSlash_(date, -dayOffsetSaturday_(date));
}

function todaySlash_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy/MM/dd');
}

function nowHHMM_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'HH:mm');
}

function nowDateTime_() {
  return Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy/MM/dd HH:mm:ss');
}

function pad2_(value) {
  return ('0' + Number(value)).slice(-2);
}

function hashCode_(text) {
  var hash = 0;
  for (var i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** 在 Apps Script 編輯器手動執行，檢查核心邏輯。 */
function runSelfTests() {
  var monday = createEmptyState_('2026/12/28');
  if (monday.weekday !== '週一') throw new Error('weekday failed');
  if (monday.requiredTaskIds.indexOf('pig_zh_done') < 0) throw new Error('required tasks failed');
  monday.tasks.pig_zh_done = { done: true, minutes: 18, completedAt: '20:35', source: 'auto', updatedAt: 1 };
  var summary = summarizeState_(monday);
  if (summary.onlineSummary.indexOf('國文 18分（20:35完成）') < 0) throw new Error('online summary failed: ' + summary.onlineSummary);
  if (summary.unfinishedText.indexOf('國文互動') >= 0) throw new Error('unfinished failed');
  if (normalizeDate_('2026-1-2') !== '2026/01/02') throw new Error('normalize date failed');
  return 'runSelfTests passed';
}
