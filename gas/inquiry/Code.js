/**
 * 詢盤 Web App。只隨倉庫提交，此次不部署、不建立試算表、不寄出郵件。
 * 部署前由天鼎在指令碼屬性寫入 INQUIRY_SPREADSHEET_ID（天鼎自有試算表）
 * 與 INQUIRY_SHARED_SECRET（與 Worker 相同，不寫進倉庫）。
 * 本檔只核對共享密、寫表、發信。不按 IP 計次。計次在 Cloudflare Worker。
 * doPost 讀不到自訂 HTTP 頭，因此核對 JSON 欄位 sharedSecret。該欄不入表、不入信。
 * Worker 仍同時送出標頭 X-Tianding-Shared-Secret。
 * 表頭由 HEADERS 定義。試算表為空時，doPost 會先寫入這一列。
 */
var HEADERS = [
  '時間',
  '語種',
  '公司',
  '聯絡人',
  '國家地區',
  '電郵',
  '品類',
  '數量區間',
  '目標市場',
  'WhatsApp',
  '微信',
  '認證要求',
  '交期',
  '備註'
];

var CATEGORIES = {
  '技術諮詢服務': true,
  '營銷策劃': true,
  '大健康產品海外市場運營及諮詢': true,
  '花青素系列產品研發與海外銷售': true,
  '電子商務運營': true,
  '技术咨询服务': true,
  '营销策划': true,
  '大健康产品海外市场运营及咨询': true,
  '花青素系列产品研发与海外销售': true,
  '电子商务运营': true,
  'Technical consulting': true,
  'Marketing planning': true,
  'Health-product overseas market operations and consulting': true,
  'Anthocyanin series development and overseas sales': true,
  'E-commerce operations': true
};

var LANGS = { 'zh-Hant': true, 'zh-Hans': true, 'en': true };

function doGet() {
  return ContentService.createTextOutput('POST');
}

function doPost(e) {
  try {
    var data = readBody_(e);
    checkSecret_(data);
    checkSpam_(data);
    var row = buildRow_(data);
    openSheet_().appendRow(row);
    notify_(data);
    return json_({ ok: true });
  } catch (err) {
    var code = String(err && err.message || 'error');
    if (code.length > 40) code = 'error';
    return json_({ ok: false, error: code });
  }
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkSecret_(data) {
  var expected = PropertiesService.getScriptProperties().getProperty('INQUIRY_SHARED_SECRET');
  if (!expected) throw new Error('missing secret');
  var got = String(data && data.sharedSecret || '');
  if (got.length !== expected.length) throw new Error('secret');
  var diff = 0;
  for (var i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  }
  if (diff !== 0) throw new Error('secret');
}

function readBody_(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error('body');
  var data = JSON.parse(e.postData.contents);
  if (!data || typeof data !== 'object') throw new Error('body');
  return data;
}

function checkSpam_(data) {
  if (clean_(data.extra_field, 200, false)) throw new Error('extra');
  var loaded = Number(data.loadedAt);
  if (!isFinite(loaded) || Date.now() - loaded < 3000) throw new Error('fast');
}

function buildRow_(data) {
  var lang = clean_(data.lang, 20, false);
  if (!LANGS[lang]) throw new Error('lang');
  var company = required_(data.company, 200);
  var contact = required_(data.contact, 100);
  var country = required_(data.country, 100);
  var email = required_(data.email, 200);
  if (!emailOk_(email)) throw new Error('email');
  var category = required_(data.category, 160);
  if (!CATEGORIES[category]) throw new Error('category');
  var quantity = required_(data.quantity, 120);
  var market = required_(data.market, 200);
  return [
    Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy-MM-dd HH:mm:ss'),
    lang,
    company,
    contact,
    country,
    email,
    category,
    quantity,
    market,
    clean_(data.whatsapp, 80, false),
    clean_(data.wechat, 80, false),
    clean_(data.certification, 300, false),
    clean_(data.leadTime, 120, false),
    clean_(data.notes, 2000, true)
  ];
}

function required_(value, maxLen) {
  var s = clean_(value, maxLen, false);
  if (!s) throw new Error('required');
  return s;
}

function clean_(value, maxLen, keepBreaks) {
  var s = String(value || '');
  s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!keepBreaks) s = s.replace(/\n+/g, ' ');
  s = s.trim();
  if (s.length > maxLen) s = s.substring(0, maxLen);
  var c = s.charAt(0);
  if (c === '=' || c === '+' || c === '-' || c === '@') s = "'" + s;
  return s;
}

function emailOk_(s) {
  var at = s.indexOf('@');
  if (at < 1) return false;
  var dot = s.indexOf('.', at + 2);
  if (dot < 0 || dot >= s.length - 1) return false;
  if (s.indexOf(' ') >= 0) return false;
  return true;
}

function openSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('INQUIRY_SPREADSHEET_ID');
  if (!id) throw new Error('missing spreadsheet');
  var sh = SpreadsheetApp.openById(id).getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(HEADERS);
  return sh;
}

function notify_(data) {
  var subject = oneLine_('新詢盤｜' + clean_(data.company, 80, false));
  var body = [
    '語種：' + clean_(data.lang, 20, false),
    '公司：' + clean_(data.company, 200, false),
    '聯絡人：' + clean_(data.contact, 100, false),
    '國家地區：' + clean_(data.country, 100, false),
    '電郵：' + clean_(data.email, 200, false),
    '品類：' + clean_(data.category, 160, false),
    '數量區間：' + clean_(data.quantity, 120, false),
    '目標市場：' + clean_(data.market, 200, false),
    'WhatsApp：' + clean_(data.whatsapp, 80, false),
    '微信：' + clean_(data.wechat, 80, false),
    '認證要求：' + clean_(data.certification, 300, false),
    '交期：' + clean_(data.leadTime, 120, false),
    '備註：' + clean_(data.notes, 2000, true)
  ].join('\n');
  MailApp.sendEmail('tiandingtr@gmail.com', subject, body);
}

function oneLine_(s) {
  return String(s || '').replace(/[\r\n]+/g, ' ').trim();
}
