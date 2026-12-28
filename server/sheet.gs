/**
 * 「ことば鍛冶」の受け取り口。遊んだ記録と感想を、このスプレッドシートに1行ずつ足す。
 * スプレッドシートの「拡張機能」→「Apps Script」に貼り、ウェブアプリとしてデプロイして使う。
 *
 * @OnlyCurrentDoc
 */
const TABS = {
  記録: [
    '届いた時刻',
    '場所',
    '人',
    '訪問',
    '番号',
    '開いてからの秒',
    'できごと',
    '第何戦',
    '体力の倍率',
    '何回目の挑戦',
    '戦いの秒',
    'きみの残り',
    'オボエの残り',
    '技',
    '理',
    'くせ',
    '1秒のコマ数',
    '画面',
    '版',
    'ひとこと',
  ],
  感想: ['届いた時刻', '場所', '種類', '気持ち', '本文', '打ったことば', '第何戦', '技', '画面', '版', '人'],
};
// まとめのタブ。人数は、記録の「人」の番号を重ねずに数える。
const COUNTS = [
  ['遊んだ人（目標100人）', "=COUNTUNIQUE('記録'!C2:C)"],
  ['第1戦を始めた人', people('"戦い始め"', '>=1')],
  ['第1戦に勝った人', people('"勝ち"', '>=1')],
  ['第2戦を始めた人', people('"戦い始め"', '>=2')],
  ['第3戦を始めた人', people('"戦い始め"', '>=3')],
  ['3回戦を終えた人', people('"結果"', '>=1')],
  ['感想の数', `=COUNTIF('感想'!C2:C,"感想")`],
  ['不具合の数', `=COUNTIF('感想'!C2:C,"不具合")`],
];
function people(what, round) {
  return `=COUNTUNIQUE(IFERROR(FILTER('記録'!C2:C,'記録'!G2:G=${what},'記録'!H2:H${round})))`;
}
// この住所は公開のページに書いてあるので、だれでも何でも送れる。決まった形のものだけを、決まった量まで受け取る。
const MOST = { body: 40000, rows: 60, cell: 400, sheet: 100000 };

function doPost(e) {
  let took = 0;
  try {
    const text = (e && e.postData && e.postData.contents) || '';
    if (text.length <= MOST.body) took = take(JSON.parse(text));
  } catch (err) {
    console.warn(String(err));
  }
  return ContentService.createTextOutput(String(took));
}
function doGet() {
  return ContentService.createTextOutput('ことば鍛冶の受け取り口は動いています。');
}

function take(q) {
  if (!q || !Object.prototype.hasOwnProperty.call(TABS, q.tab) || !Array.isArray(q.rows)) return 0;
  const wide = TABS[q.tab].length - 1,
    now = new Date(),
    rows = q.rows
      .slice(0, MOST.rows)
      .filter(r => Array.isArray(r) && r.length === wide)
      .map(r => [now, ...r.map(clean)]);
  if (!rows.length) return 0;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000); // 同時に届いても、同じ行に書かない
  try {
    const sheet = ready(q.tab),
      last = sheet.getLastRow();
    if (last + rows.length > MOST.sheet) return 0;
    sheet.getRange(last + 1, 1, rows.length, wide + 1).setValues(rows);
    SpreadsheetApp.flush();
    return rows.length;
  } finally {
    lock.releaseLock();
  }
}
// 数はそのまま。文字は長さを切り、数式や日付に化けないよう、頭に ' を付けて「ただの文字」にする。
function clean(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  const s = String(v === null || v === undefined ? '' : v)
    .replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ')
    .slice(0, MOST.cell);
  return s && !/^[A-Za-z\u3040-\u30ff\u4e00-\u9fff]/.test(s) ? "'" + s : s;
}
function ready(name) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  for (const tab of Object.keys(TABS))
    if (!book.getSheetByName(tab)) {
      const s = book.insertSheet(tab);
      s.getRange(1, 1, 1, TABS[tab].length).setValues([TABS[tab]]).setFontWeight('bold');
      s.setFrozenRows(1);
    }
  if (!book.getSheetByName('まとめ')) {
    const s = book.insertSheet('まとめ');
    s.getRange(1, 1, COUNTS.length, 2).setValues(COUNTS);
    s.setColumnWidth(1, 220);
  }
  return book.getSheetByName(name);
}
