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
var SHEET_PET_STATE = '_小狗養成狀態';
var SHEET_PET_LEDGER = '小狗養成帳本';
var OLD_SHEET_CHECKLIST = '每週自主作戰檢核';

var DAILY_HEADERS = ['日期', '星期', '當日未完成項目', '線上耗時彙整', '完成數', '備註'];
var BATTLE_HEADERS = ['日期', '科目', '活動', '類型', '題目/觀念', '孩子答案', '正確答案', '錯誤類型', '分數', '耗時(分)', '備註', '紀錄編號'];
var OVERVIEW_HEADERS = ['科目', '教材/課程來源', '已完成單元/堂數範圍', '備註', '更新日期'];
var REWARD_HEADERS = ['日期', '類型', '來源', '點數', '獎勵', '兌換碼', '紀錄編號', '建立時間'];
var STATE_HEADERS = ['日期', '狀態JSON', '更新時間'];
var PET_STATE_HEADERS = ['鍵', '狀態JSON', '更新時間'];
var PET_LEDGER_HEADERS = ['紀錄編號', '日期', '類型', '任務', '星星', '食物', '有效', '建立時間', '更新時間', '備註'];
var PET_START_DATE = '2026/12/29';
var PET_CARE_MINUTES = 5;
var PET_UNLOCK_ITEMS = 3;
var PET_WEEKLY_QUALIFY_ITEMS = 5;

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
    return { ok: true, service: 'yinluo-exam', date: todaySlash_(), version: '2026-12-30-pet-care-3-v6' };
  }
  if (action === 'getDailyState') return { ok: true, day: getDailyState_(payload.date || params.date) };
  if (action === 'getWeekState' || action === 'getChecklist') {
    return (function () {
      var weekStart = payload.weekStart || params.weekStart || getSaturdaySlash_(todaySlash_());
      var days = [];
      for (var i = 0; i < 7; i++) days.push(getDailyState_(addDaysSlash_(weekStart, i)));
      return { ok: true, weekStart: normalizeDate_(weekStart), days: days, records: days };
    })();
  }
  if (action === 'syncDailyChecklist') return withLock_(function () { return { ok: true, day: syncDailyChecklist_(payload) }; });
  if (action === 'syncWeekChecklist' || action === 'syncChecklist') {
    return withLock_(function () {
      var inputDays = payload.days || payload.dailySummaries || [];
      if (!inputDays.length && payload.records) inputDays = legacyRecordsToDays_(payload.records);
      var days = inputDays.map(function (day) { return syncDailyChecklist_(day); });
      return { ok: true, days: days, synced: days.length, pet: getPetState_() };
    });
  }
  if (action === 'recordActivity') return withLock_(function () { return recordActivity_(payload); });
  if (action === 'claimDailyBonus') return withLock_(function () { return claimDailyBonus_(payload); });
  if (action === 'redeemReward') return withLock_(function () { return redeemReward_(payload); });
  if (action === 'getPetState') return { ok: true, pet: getPetState_() };
  if (action === 'setupPet') return withLock_(function () { return setupPet_(payload); });
  if (action === 'claimPetCare') return withLock_(function () { return claimPetCare_(payload); });
  if (action === 'petAction') return withLock_(function () { return petAction_(payload); });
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
  // setColumnWidth 單位是像素（不是字元數），欄寬需給足，內容才看得見。
  ensureSheet_(ss, SHEET_DAILY, DAILY_HEADERS, [110, 70, 360, 320, 90, 360]);
  ensureSheet_(ss, SHEET_BATTLE, BATTLE_HEADERS, [110, 70, 200, 90, 340, 200, 200, 170, 80, 80, 340, 220]);
  ensureSheet_(ss, SHEET_OVERVIEW, OVERVIEW_HEADERS, [80, 260, 560, 360, 110]);
  ensureSheet_(ss, SHEET_REWARD, REWARD_HEADERS, [110, 170, 200, 70, 240, 140, 300, 170]);
  var state = ensureSheet_(ss, SHEET_STATE, STATE_HEADERS, [110, 600, 170]);
  state.hideSheet();
  var petState = ensureSheet_(ss, SHEET_PET_STATE, PET_STATE_HEADERS, [160, 700, 170]);
  petState.hideSheet();
  ensureSheet_(ss, SHEET_PET_LEDGER, PET_LEDGER_HEADERS, [300, 110, 150, 180, 70, 70, 70, 170, 170, 300]);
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
  // 自動換行＋靠上對齊：長內容完整顯示，不被縮小的格子截斷。
  var lastRow = Math.max(sheet.getLastRow(), 500);
  sheet.getRange(1, 1, lastRow, headers.length)
    .setWrap(true)
    .setVerticalAlignment('top');
  sheet.setRowHeight(1, 28);
  return sheet;
}

function getDailyState_(dateInput) {
  var date = normalizeDate_(dateInput) || todaySlash_();
  var state = loadState_(date) || createEmptyState_(date);
  return publicState_(state);
}

function syncDailyChecklist_(payload) {
  var date = normalizeDate_(payload.date) || todaySlash_();
  var state = loadState_(date) || createEmptyState_(date);

  if (Array.isArray(payload.requiredTaskIds) && payload.requiredTaskIds.length) {
    state.requiredTaskIds = payload.requiredTaskIds.filter(function (id) { return !!TASK_CATALOG[id]; });
  }
  if (!state.requiredTaskIds.length) state.requiredTaskIds = requiredTaskIdsForDate_(date);

  var incomingTasks = payload.tasks || {};
  var changedTaskIds = {};
  (Array.isArray(payload.changedTaskIds) ? payload.changedTaskIds : []).forEach(function (taskId) {
    changedTaskIds[String(taskId)] = true;
  });
  Object.keys(incomingTasks).forEach(function (taskId) {
    if (!TASK_CATALOG[taskId]) return;
    var incoming = normalizeTaskState_(incomingTasks[taskId]);
    var existing = state.tasks[taskId];
    if (!existing) {
      state.tasks[taskId] = incoming;
      return;
    }
    var existingUpdatedAt = Number(existing.updatedAt || 0);
    // 同步保護：舊頁面或整週重送不得把已完成項目洗掉。
    // 只有使用者在新版前端明確取消勾選（changedTaskIds）時，才接受 done=false。
    if (existing.done && !incoming.done && !changedTaskIds[taskId]) return;
    if (incoming.updatedAt > existingUpdatedAt) {
      state.tasks[taskId] = incoming;
    } else if (incoming.updatedAt === existingUpdatedAt && incoming.done === !!existing.done) {
      state.tasks[taskId] = incoming;
    } else if (incoming.updatedAt === existingUpdatedAt && incoming.done && !existing.done) {
      state.tasks[taskId] = incoming;
    }
  });

  var incomingMetaUpdatedAt = Number(payload.metaUpdatedAt || payload.updatedAt || 0);
  var existingMetaUpdatedAt = Number(state.metaUpdatedAt || 0);
  if (incomingMetaUpdatedAt >= existingMetaUpdatedAt && (incomingMetaUpdatedAt > 0 || existingMetaUpdatedAt === 0)) {
    if (payload.distractions !== undefined) state.distractions = Math.max(0, Number(payload.distractions || 0));
    if (payload.estFinish !== undefined) state.estFinish = String(payload.estFinish || '');
    if (payload.actFinish !== undefined) state.actFinish = String(payload.actFinish || '');
    if (payload.note !== undefined) state.note = String(payload.note || '');
    state.metaUpdatedAt = incomingMetaUpdatedAt;
  }
  state.updatedAt = new Date().toISOString();

  saveState_(state);
  writeDailySummary_(state);
  reconcilePetForDate_(date);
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
  reconcilePetForDate_(date);

  return { ok: true, recorded: true, duplicate: false, autoChecked: autoChecked, recordId: recordId, day: publicState_(state), pet: getPetState_() };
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


/*************************************************************************
 * 小狗養成：伺服器帳本為星星／食物／照顧時段的唯一真相來源。
 * 計數項目 = 當日 required tasks 排除 22:00 熄燈（包含 21:30 結算，
 * 否則週六只有 4 項、永遠集不滿 5 項）。全主線加星排除 21:30 與 22:00。
 * 每項 +1 星 +1 食物；滿 5 項解鎖當日一次 5 分鐘照顧；全主線 +2 星；
 * 週六至週五有 5 天達 5 項，+5 星並累積新動物進度（3 週換相遇券）。
 * 帳本以 date+task 等固定鍵冪等；取消勾選把該筆設為無效（不刪列），
 * 已花掉的星星／食物會形成負餘額抵銷，重新勾選只補回，不會刷獎。
 *************************************************************************/
var PET_TRICKS = ['握手', '轉圈圈', '跳躍', '擊掌', '敬禮', '翻滾', '跳舞', '星星跳'];
var PET_DECOR = {
  cushion: { name: '軟軟坐墊', stars: 6 }, rug: { name: '圓圓地毯', stars: 8 },
  lamp: { name: '月亮小夜燈', stars: 10 }, plant: { name: '窗邊小盆栽', stars: 8 },
  bookshelf: { name: '小書架', stars: 14 }, tent: { name: '閱讀小帳篷', stars: 18 },
  garden: { name: '小花園', stars: 24 }, treehouse: { name: '樹屋', stars: 36 }
};
var PET_WARDROBE = {
  bow: { name: '蝴蝶結', stars: 6 }, scarf: { name: '粉紅圍巾', stars: 8 },
  hat: { name: '小帽子', stars: 10 }, glasses: { name: '圓眼鏡', stars: 10 },
  cape: { name: '小披風', stars: 16 }
};

function petEligibleTaskIds_(date) {
  return requiredTaskIdsForDate_(date).filter(function (id) { return id !== 'line_2200'; });
}
function petMainTaskIds_(date) {
  return requiredTaskIdsForDate_(date).filter(function (id) { return id !== 'line_2130' && id !== 'line_2200'; });
}
function petDayCounts_(date) {
  var state = loadState_(date) || createEmptyState_(date);
  var eligible = petEligibleTaskIds_(date);
  var main = petMainTaskIds_(date);
  var done = eligible.filter(function (id) { return state.tasks[id] && state.tasks[id].done; });
  var mainDone = main.filter(function (id) { return state.tasks[id] && state.tasks[id].done; });
  return { state: state, eligible: eligible, main: main, doneIds: done, doneCount: done.length,
    mainDoneCount: mainDone.length, allMain: main.length > 0 && mainDone.length === main.length };
}

function defaultPetState_() {
  return { setupDone: false, pets: [], activePetIndex: 0, diary: [], decorOwned: [], wardrobeOwned: [],
    equipped: '', theme: '溫暖小屋', careDate: '', careEndsAt: 0, careClaimedDates: {},
    counters: { feed: 0, pet: 0, walks: 0, bath: 0, groom: 0, games: 0 }, updatedAt: '' };
}
function loadPetState_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PET_STATE);
  if (!sheet || sheet.getLastRow() < 2) return defaultPetState_();
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === 'yinluo-pet') {
      try { return Object.assign(defaultPetState_(), JSON.parse(String(values[i][1] || '{}'))); }
      catch (err) { return defaultPetState_(); }
    }
  }
  return defaultPetState_();
}
function savePetState_(pet) {
  pet.updatedAt = nowDateTime_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PET_STATE);
  var row = -1;
  if (sheet.getLastRow() >= 2) {
    var keys = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === 'yinluo-pet') row = i + 2;
  }
  var values = [['yinluo-pet', JSON.stringify(pet), pet.updatedAt]];
  if (row > 0) sheet.getRange(row, 1, 1, 3).setValues(values); else sheet.appendRow(values[0]);
}
function petLedgerRows_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PET_LEDGER);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, PET_LEDGER_HEADERS.length).getValues()
    .map(function (r, i) { return { row: i + 2, key: String(r[0] || ''), date: normalizeDate_(r[1]),
      type: String(r[2] || ''), task: String(r[3] || ''), stars: Number(r[4] || 0),
      food: Number(r[5] || 0), active: r[6] === true || String(r[6]).toUpperCase() === 'TRUE' }; });
}
function upsertPetLedger_(key, date, type, task, stars, food, active, note) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_PET_LEDGER);
  var rows = petLedgerRows_();
  var found = null;
  rows.forEach(function (r) { if (r.key === key) found = r; });
  var now = nowDateTime_();
  if (found) {
    sheet.getRange(found.row, 1, 1, PET_LEDGER_HEADERS.length)
      .setValues([[key, date, type, task, stars, food, active, sheet.getRange(found.row, 8).getValue() || now, now, note || '']]);
  } else {
    sheet.appendRow([key, date, type, task, stars, food, active, now, now, note || '']);
  }
}
function petBalances_() {
  var stars = 0, food = 0;
  petLedgerRows_().forEach(function (r) { if (r.active) { stars += r.stars; food += r.food; } });
  return { stars: stars, food: food };
}
function reconcilePetForDate_(date) {
  date = normalizeDate_(date);
  if (!date || date < PET_START_DATE) return;
  var counts = petDayCounts_(date);
  counts.eligible.forEach(function (taskId) {
    var done = counts.doneIds.indexOf(taskId) >= 0;
    upsertPetLedger_('pet-task|' + date + '|' + taskId, date, '檢核完成', taskId, 1, 1, done,
      (TASK_CATALOG[taskId] || {}).label || taskId);
  });
  upsertPetLedger_('pet-all-main|' + date, date, '全主線完成', '', 2, 0, counts.allMain, '全主線 +2 星');
  reconcilePetWeek_(getSaturdaySlash_(date));
}
function reconcilePetWeek_(weekStart) {
  if (weekStart < getSaturdaySlash_(PET_START_DATE)) return;
  var qualifying = 0;
  for (var i = 0; i < 7; i++) {
    var date = addDaysSlash_(weekStart, i);
    if (date >= PET_START_DATE && petDayCounts_(date).doneCount >= PET_WEEKLY_QUALIFY_ITEMS) qualifying++;
  }
  upsertPetLedger_('pet-week|' + weekStart, weekStart, '週達標', '', 5, 0, qualifying >= 5,
    '本週達 5 項天數 ' + qualifying + '/5');
}
function petWeekProgress_(weekStart) {
  var qualifying = 0;
  for (var i = 0; i < 7; i++) {
    var date = addDaysSlash_(weekStart, i);
    if (date >= PET_START_DATE && petDayCounts_(date).doneCount >= PET_WEEKLY_QUALIFY_ITEMS) qualifying++;
  }
  var ledger = petLedgerRows_();
  var qualifyingWeeks = ledger.filter(function (r) { return r.type === '週達標' && r.active; }).length;
  var ticketsUsed = ledger.filter(function (r) { return r.type === '相遇券使用' && r.active; }).length;
  return { weekStart: weekStart, qualifyingDays: qualifying, qualifyingWeeks: qualifyingWeeks,
    tickets: Math.max(0, Math.floor(qualifyingWeeks / 3) - ticketsUsed),
    nextAnimalWeekProgress: qualifyingWeeks % 3, nextAnimalWeeksNeeded: 3 };
}
function getPetState_() {
  var today = todaySlash_();
  var pet = loadPetState_();
  var counts = petDayCounts_(today);
  var balances = petBalances_();
  var now = new Date().getTime();
  return {
    setupDone: !!pet.setupDone, pets: pet.pets || [], activePetIndex: Number(pet.activePetIndex || 0),
    diary: pet.diary || [], decorOwned: pet.decorOwned || [], wardrobeOwned: pet.wardrobeOwned || [],
    equipped: pet.equipped || '', theme: pet.theme || '溫暖小屋', counters: pet.counters || {},
    stars: balances.stars, food: balances.food, today: today,
    todayDoneCount: counts.doneCount, todayEligibleCount: counts.eligible.length,
    remainingToUnlock: Math.max(0, PET_UNLOCK_ITEMS - counts.doneCount),
    careUnlocked: counts.doneCount >= PET_UNLOCK_ITEMS,
    careClaimedToday: !!(pet.careClaimedDates && pet.careClaimedDates[today]),
    careEndsAt: Number(pet.careEndsAt || 0), careActive: Number(pet.careEndsAt || 0) > now,
    allMainToday: counts.allMain, week: petWeekProgress_(getSaturdaySlash_(today)),
    tricks: PET_TRICKS, decorCatalog: PET_DECOR, wardrobeCatalog: PET_WARDROBE,
    startDate: PET_START_DATE, updatedAt: pet.updatedAt || ''
  };
}
function setupPet_(payload) {
  setupSheets();
  var pet = loadPetState_();
  if (pet.setupDone && pet.pets.length) return { ok: true, alreadySetup: true, pet: getPetState_() };
  var name = String(payload.name || '').trim().slice(0, 12) || '小布丁';
  var species = ['dog','cat','rabbit','panda','fox'].indexOf(payload.species) >= 0 ? payload.species : 'dog';
  pet.pets = [{ species: species, name: name, coat: String(payload.coat || '奶油黃').slice(0, 12),
    pattern: String(payload.pattern || '垂耳').slice(0, 12), stage: 1, xp: 0, happiness: 60,
    tricks: {}, acquiredVia: 'first', acquiredAt: todaySlash_() }];
  pet.activePetIndex = 0; pet.setupDone = true;
  savePetState_(pet);
  return { ok: true, alreadySetup: false, pet: getPetState_() };
}
function claimPetCare_(payload) {
  setupSheets();
  var today = todaySlash_();
  reconcilePetForDate_(today);
  var counts = petDayCounts_(today);
  var pet = loadPetState_();
  if (!pet.setupDone) return { ok: false, error: '請先迎接小狗', pet: getPetState_() };
  if (counts.doneCount < PET_UNLOCK_ITEMS) {
    return { ok: false, error: '還差 ' + (PET_UNLOCK_ITEMS - counts.doneCount) + ' 項才解鎖照顧時間', pet: getPetState_() };
  }
  pet.careClaimedDates = pet.careClaimedDates || {};
  var now = new Date().getTime();
  if (pet.careClaimedDates[today]) {
    if (Number(pet.careEndsAt || 0) > now) return { ok: true, alreadyClaimed: true, pet: getPetState_() };
    return { ok: false, error: '今天的 5 分鐘照顧時間已用完，小狗休息中', pet: getPetState_() };
  }
  pet.careClaimedDates[today] = nowDateTime_();
  pet.careDate = today;
  pet.careEndsAt = now + PET_CARE_MINUTES * 60 * 1000;
  savePetState_(pet);
  upsertPetLedger_('pet-care|' + today, today, '照顧時段', '', 0, 0, true, '完成 3 項解鎖 5 分鐘');
  return { ok: true, alreadyClaimed: false, pet: getPetState_() };
}
function petAction_(payload) {
  setupSheets();
  var pet = loadPetState_();
  if (!pet.setupDone || !pet.pets.length) return { ok: false, error: '請先迎接小狗', pet: getPetState_() };
  var action = String(payload.actionType || payload.type || '');
  var now = new Date().getTime();
  var inCare = Number(pet.careEndsAt || 0) > now;
  var careActions = ['feed', 'pet', 'train', 'walk', 'game', 'bath', 'groom'];
  if (careActions.indexOf(action) >= 0 && !inCare) {
    return { ok: false, error: '照顧時間未開始或已結束，小狗休息中', pet: getPetState_() };
  }
  var idx = Math.min(Math.max(0, Number(pet.activePetIndex || 0)), pet.pets.length - 1);
  var dog = pet.pets[idx];
  dog.tricks = dog.tricks || {}; pet.counters = pet.counters || {};
  var balances = petBalances_();
  var message = '';
  function spend(key, stars, food, note) {
    upsertPetLedger_(key, todaySlash_(), '花費', action, -stars, -food, true, note);
  }
  if (action === 'feed') {
    if (balances.food < 1) return { ok: false, error: '食物不足，完成檢核可以得到食物', pet: getPetState_() };
    spend('pet-spend|' + now + '|feed', 0, 1, '餵食 ' + dog.name);
    dog.xp += 6; dog.happiness = Math.min(100, dog.happiness + 8); pet.counters.feed = Number(pet.counters.feed || 0) + 1;
    message = dog.name + ' 吃得津津有味，尾巴搖不停！';
  } else if (action === 'pet') {
    dog.xp += 3; dog.happiness = Math.min(100, dog.happiness + 6); pet.counters.pet = Number(pet.counters.pet || 0) + 1;
    message = dog.name + ' 把頭靠過來，舒服地瞇起眼睛。';
  } else if (action === 'train') {
    var trick = PET_TRICKS.indexOf(String(payload.trick || '')) >= 0 ? String(payload.trick) : PET_TRICKS[0];
    dog.tricks[trick] = Math.min(100, Number(dog.tricks[trick] || 0) + 34);
    dog.xp += 8; dog.happiness = Math.min(100, dog.happiness + 4);
    message = dog.tricks[trick] >= 100 ? dog.name + ' 學會「' + trick + '」了！' : dog.name + ' 練習「' + trick + '」進度 ' + dog.tricks[trick] + '%';
  } else if (action === 'walk') {
    var places = ['小河邊', '森林小徑', '花田', '小山丘', '星空草原'];
    var place = places[Math.floor(Math.random() * places.length)];
    dog.xp += 10; dog.happiness = Math.min(100, dog.happiness + 10); pet.counters.walks = Number(pet.counters.walks || 0) + 1;
    message = '和 ' + dog.name + ' 去' + place + '探險，發現一片亮晶晶的葉子！';
  } else if (action === 'game') {
    var games = ['躲貓貓', '記憶翻牌', '節奏拍手'];
    var game = games.indexOf(String(payload.game || '')) >= 0 ? String(payload.game) : games[0];
    dog.xp += 7; dog.happiness = Math.min(100, dog.happiness + 9); pet.counters.games = Number(pet.counters.games || 0) + 1;
    message = '和 ' + dog.name + ' 玩' + game + '，牠開心地轉圈圈！';
  } else if (action === 'bath' || action === 'groom') {
    dog.xp += 5; dog.happiness = Math.min(100, dog.happiness + 7);
    pet.counters[action] = Number(pet.counters[action] || 0) + 1;
    message = action === 'bath' ? dog.name + ' 洗得香香的，甩甩水珠好呆萌。' : dog.name + ' 的毛梳得蓬蓬軟軟。';
  } else if (action === 'buyDecor' || action === 'buyWardrobe') {
    var catalog = action === 'buyDecor' ? PET_DECOR : PET_WARDROBE;
    var owned = action === 'buyDecor' ? (pet.decorOwned = pet.decorOwned || []) : (pet.wardrobeOwned = pet.wardrobeOwned || []);
    var itemKey = String(payload.itemKey || '');
    if (!catalog[itemKey]) return { ok: false, error: '找不到這個物品', pet: getPetState_() };
    if (owned.indexOf(itemKey) >= 0) return { ok: true, alreadyOwned: true, pet: getPetState_() };
    if (balances.stars < catalog[itemKey].stars) return { ok: false, error: '星星不足，還差 ' + (catalog[itemKey].stars - balances.stars) + ' 顆', pet: getPetState_() };
    spend('pet-buy|' + action + '|' + itemKey, catalog[itemKey].stars, 0, '購買 ' + catalog[itemKey].name);
    owned.push(itemKey); dog.xp += 4;
    message = '買到「' + catalog[itemKey].name + '」了！';
  } else if (action === 'equip') {
    var equipKey = String(payload.itemKey || '');
    if (equipKey && (pet.wardrobeOwned || []).indexOf(equipKey) < 0) return { ok: false, error: '還沒有這件配件', pet: getPetState_() };
    pet.equipped = equipKey; message = equipKey ? '幫 ' + dog.name + ' 換上新配件！' : '配件收好了。';
  } else if (action === 'diary') {
    var text = String(payload.text || '').trim().slice(0, 160);
    if (!text) return { ok: false, error: '先寫一句今天和小狗的事', pet: getPetState_() };
    pet.diary = pet.diary || [];
    pet.diary.unshift({ date: todaySlash_(), petName: dog.name, text: text, createdAt: nowDateTime_() });
    pet.diary = pet.diary.slice(0, 60); dog.xp += 3;
    message = '小日記存好了，之後可以回來看。';
  } else if (action === 'switchPet') {
    var next = Number(payload.index || 0);
    if (next < 0 || next >= pet.pets.length) return { ok: false, error: '找不到這隻小動物', pet: getPetState_() };
    pet.activePetIndex = next; message = '換 ' + pet.pets[next].name + ' 出來陪你。';
  } else if (action === 'adopt') {
    var progress = petWeekProgress_(getSaturdaySlash_(todaySlash_()));
    if (progress.tickets < 1) return { ok: false, error: '還沒有相遇券，連續累積 3 個週達標可以換一張', pet: getPetState_() };
    var species = ['cat', 'rabbit', 'panda', 'fox'].indexOf(String(payload.species || '')) >= 0 ? String(payload.species) : 'cat';
    var newName = String(payload.name || '').trim().slice(0, 12) || '新朋友';
    upsertPetLedger_('pet-ticket-use|' + now, todaySlash_(), '相遇券使用', species, 0, 0, true, '迎接 ' + newName);
    pet.pets.push({ species: species, name: newName, coat: String(payload.coat || '奶油黃').slice(0, 12),
      pattern: '垂耳', stage: 1, xp: 0, happiness: 60, tricks: {}, acquiredVia: 'ticket', acquiredAt: todaySlash_() });
    pet.activePetIndex = pet.pets.length - 1;
    message = '歡迎 ' + newName + ' 加入小院子！';
  } else if (action === 'endCare') {
    pet.careEndsAt = 0; message = dog.name + ' 去休息了，明天再一起玩。';
  } else {
    return { ok: false, error: '未知小狗動作：' + action, pet: getPetState_() };
  }
  dog.stage = dog.xp >= 220 ? 3 : dog.xp >= 90 ? 2 : 1;
  savePetState_(pet);
  return { ok: true, message: message, pet: getPetState_() };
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
    metaUpdatedAt: 0,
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
    metaUpdatedAt: Number(state.metaUpdatedAt || 0),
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
  var petCounts = petDayCounts_('2026/12/26'); // 週六
  if (petCounts.eligible.length !== 5) throw new Error('pet saturday eligible failed: ' + petCounts.eligible.length);
  if (petCounts.main.length !== 4) throw new Error('pet saturday main failed');
  return 'runSelfTests passed';
}
