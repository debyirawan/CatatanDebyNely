// 1. Atur sandi masuk web di Script Properties (ACCESS_PASSWORD) atau ubah variabel di bawah ini:
var ACCESS_PASSWORD = 'GANTI_SANDI_ANDA';
// 2. Untuk fitur Input Teks AI & Asisten Tampilan AI, tambahkan GEMINI_API_KEY di Project Settings > Script Properties
//    (opsional tambah GROQ_API_KEY gratis tanpa kartu kredit dari console.groq.com sebagai AI cadangan otomatis).
// 3. (Opsional) Anda dapat menentukan TARGET_SPREADSHEET_ID di Script Properties atau lewat menu Pengaturan -> Sheet & Log.
// 4. (Opsional) Bot Telegram: isi TELEGRAM_BOT_TOKEN & TELEGRAM_ALLOWED_CHAT_ID di Script Properties,
//    lalu jalankan "aktifkanWebhookTelegram" (dengan Cloudflare Worker) atau "aktifkanPollingTelegram".
// 5. Setelah tempel kode ini, pilih fungsi "izinkanAksesAI" lalu klik Run (1x) untuk memberi izin SpreadsheetApp & UrlFetchApp.

function izinkanAksesAI() {
  var ss = getTargetSpreadsheet_();
  if (ss) {
    ss.getName();
    ensureRequiredSheetsAndColumns_(ss);
  }
  UrlFetchApp.fetch('https://generativelanguage.googleapis.com/', { muteHttpExceptions: true });
  UrlFetchApp.fetch('https://api.groq.com/', { muteHttpExceptions: true });
  Logger.log('Izin SpreadsheetApp dan UrlFetchApp aktif.');
}

var DEFAULT_SESSION_MINUTES = 60; // 1 jam
var MIN_SESSION_MINUTES = 5;
var MAX_SESSION_MINUTES = 10080; // 7 hari

function normalizeSessionMinutes(raw) {
  var num = Number(raw);
  if (!isFinite(num) || num <= 0) return null;
  var rounded = Math.round(num);
  if (rounded < MIN_SESSION_MINUTES) return MIN_SESSION_MINUTES;
  if (rounded > MAX_SESSION_MINUTES) return MAX_SESSION_MINUTES;
  return rounded;
}

var _reqPropsCache = null;

function getScriptPropsMap() {
  if (!_reqPropsCache) {
    _reqPropsCache = PropertiesService.getScriptProperties().getProperties() || {};
  }
  return _reqPropsCache;
}

function invalidateScriptPropsCache() {
  _reqPropsCache = null;
}

function getConfiguredSessionMinutes(overrideRaw) {
  var fromReq = normalizeSessionMinutes(overrideRaw);
  if (fromReq !== null) return fromReq;
  var propMin = getScriptPropsMap()['SESSION_TTL_MINUTES'];
  var fromProp = normalizeSessionMinutes(propMin);
  if (fromProp !== null) return fromProp;
  return DEFAULT_SESSION_MINUTES;
}

function jsonOutput(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getConfiguredPassword() {
  var propPass = getScriptPropsMap()['ACCESS_PASSWORD'];
  if (propPass && String(propPass).trim() !== '') {
    return String(propPass).trim();
  }
  return String(ACCESS_PASSWORD || '').trim();
}

function getConfiguredSettingsPassword_() {
  var propPass = getScriptPropsMap()['SETTINGS_PASSWORD'];
  return propPass ? String(propPass).trim() : '';
}

function isAuthDisabled_() {
  var propVal = String(getScriptPropsMap()['AUTH_DISABLED'] || '').trim().toLowerCase();
  return propVal === 'true' || propVal === '1' || propVal === 'yes' || propVal === 'nonaktif';
}

function isSettingsAuthDisabled_() {
  var propVal = String(getScriptPropsMap()['SETTINGS_AUTH_DISABLED'] || '').trim().toLowerCase();
  return propVal === 'true' || propVal === '1' || propVal === 'yes' || propVal === 'nonaktif';
}

function extractSpreadsheetId_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m && m[1]) return m[1];
  if (/^[a-zA-Z0-9-_]{20,120}$/.test(s)) return s;
  return '';
}

function getTargetSpreadsheet_() {
  var targetId = extractSpreadsheetId_(getScriptPropsMap()['TARGET_SPREADSHEET_ID']);
  if (targetId) {
    try {
      return SpreadsheetApp.openById(targetId);
    } catch (openErr) {
      Logger.log('Gagal membuka TARGET_SPREADSHEET_ID: ' + String((openErr && openErr.message) || openErr));
      throw new Error('Tidak dapat membuka Spreadsheet tujuan. Pastikan ID Spreadsheet benar dan akun Google pemilik Apps Script memiliki akses edit.');
    }
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function parseKeyListProp_(raw) {
  var s = String(raw || '').trim();
  if (!s) return [];
  var parts = s.split(/[\s,;]+/);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var k = String(parts[i] || '').trim();
    if (k && out.indexOf(k) === -1) out.push(k);
  }
  return out;
}

function getGeminiApiKey() {
  var key = getScriptPropsMap()['GEMINI_API_KEY'];
  return key ? String(key).trim() : '';
}

function getGroqApiKeys_() {
  var props = getScriptPropsMap();
  var propNames = ['GROQ_API_KEY', 'GROQ_API_KEY_2', 'GROQ_API_KEY_BACKUP'];
  var keys = [];
  for (var i = 0; i < propNames.length; i++) {
    var list = parseKeyListProp_(props[propNames[i]]);
    for (var j = 0; j < list.length; j++) {
      if (keys.indexOf(list[j]) === -1) keys.push(list[j]);
    }
  }
  return keys;
}

function isPropEnabledTrue_(rawVal, defaultTrue) {
  var s = String(rawVal === undefined || rawVal === null ? '' : rawVal).trim().toLowerCase();
  if (!s) return defaultTrue !== false;
  return s !== 'false' && s !== '0' && s !== 'off' && s !== 'no';
}

function getAiProviderConfig_() {
  var props = getScriptPropsMap();
  var geminiKey = getGeminiApiKey();
  var groqKeys = getGroqApiKeys_();
  var geminiEnabled = isPropEnabledTrue_(props['AI_GEMINI_ENABLED'], true);
  var groqEnabled = isPropEnabledTrue_(props['AI_GROQ_ENABLED'], true);
  return {
    geminiEnabled: geminiEnabled,
    groqEnabled: groqEnabled,
    geminiKey: geminiKey,
    groqKeys: groqKeys,
    geminiConfigured: Boolean(geminiKey),
    groqConfigured: groqKeys.length > 0,
    geminiKeyCount: geminiKey ? 1 : 0,
    groqKeyCount: groqKeys.length
  };
}

function maskSecretHint_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••' + s.slice(-2);
  if (s.length <= 10) return s.slice(0, 2) + '••••' + s.slice(-3);
  return s.slice(0, 4) + '••••' + s.slice(-4);
}

function getAiProviderSummary_() {
  var cfg = getAiProviderConfig_();
  return {
    geminiEnabled: cfg.geminiEnabled,
    groqEnabled: cfg.groqEnabled,
    geminiConfigured: cfg.geminiConfigured,
    groqConfigured: cfg.groqConfigured,
    geminiKeyCount: cfg.geminiKeyCount,
    groqKeyCount: cfg.groqKeyCount,
    geminiKeyHint: maskSecretHint_(cfg.geminiKey),
    groqKeyHint: cfg.groqKeys.length > 0 ? maskSecretHint_(cfg.groqKeys[0]) : ''
  };
}

function getMissingOrDisabledAiError_(cfg) {
  if (!cfg.geminiEnabled && !cfg.groqEnabled) {
    return 'Kedua mesin AI (Gemini & Groq) sedang dinonaktifkan di menu Pengaturan. Aktifkan minimal salah satu untuk memproses teks otomatis.';
  }
  if (cfg.geminiEnabled && !cfg.groqEnabled && !cfg.geminiConfigured) {
    return 'Mesin Gemini AI aktif tetapi GEMINI_API_KEY belum diatur di Script Properties Apps Script (dan Groq sedang dinonaktifkan).';
  }
  if (!cfg.geminiEnabled && cfg.groqEnabled && !cfg.groqConfigured) {
    return 'Mesin Groq AI aktif tetapi GROQ_API_KEY belum diatur di Script Properties Apps Script (dan Gemini sedang dinonaktifkan).';
  }
  return 'GEMINI_API_KEY atau GROQ_API_KEY belum diatur di Apps Script (Project Settings > Script Properties).';
}

function hasConfiguredAiKey_() {
  var cfg = getAiProviderConfig_();
  return (cfg.geminiEnabled && cfg.geminiConfigured) || (cfg.groqEnabled && cfg.groqConfigured);
}

function getSessionSecret() {
  var secret = getScriptPropsMap()['SESSION_SECRET'];
  if (!secret || String(secret).length < 16) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty('SESSION_SECRET', secret);
    if (_reqPropsCache) _reqPropsCache['SESSION_SECRET'] = secret;
  }
  return secret;
}

function toBase64Url(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function signSessionToken(expiresAt) {
  var payloadObj = { exp: expiresAt, nonce: Utilities.getUuid() };
  var payloadBytes = Utilities.newBlob(JSON.stringify(payloadObj)).getBytes();
  var payloadB64 = toBase64Url(payloadBytes);
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSessionSecret());
  var sigB64 = toBase64Url(sigBytes);
  return payloadB64 + '.' + sigB64;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  var parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  var expectedBytes = Utilities.computeHmacSha256Signature(parts[0], getSessionSecret());
  var expectedSig = toBase64Url(expectedBytes);
  if (!constantTimeEqual(parts[1], expectedSig)) return null;
  try {
    var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    var parsed = JSON.parse(jsonStr);
    if (typeof parsed.exp !== 'number' || Date.now() >= parsed.exp) {
      return null;
    }
    return { expiresAt: parsed.exp };
  } catch (err) {
    return null;
  }
}

function parseRowValues(row, isExpense) {
  var dateStr = String(row[0] || '').trim();
  var dateVal = dateStr;
  var m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    dateVal = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  if (isExpense) {
    return [dateVal, String(row[1] || ''), String(row[2] || ''), Number(row[3]) || 0];
  }
  return [dateVal, String(row[1] || ''), Number(row[2]) || 0];
}

function findSheet(ss, name) {
  var exact = ss.getSheetByName(name);
  if (exact) return exact;
  var lower = String(name || '').toLowerCase();
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().toLowerCase() === lower) return sheets[i];
  }
  return null;
}

function readSheetDisplayRows(ss, sheetName, colCount) {
  var sheet = findSheet(ss, sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];
  return sheet.getRange(1, 1, lastRow, colCount).getDisplayValues();
}

function readTopSheetDisplayRows(ss, sheetName, colCount, maxRows) {
  var sheet = findSheet(ss, sheetName);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 1) return [];
  var count = maxRows && lastRow > maxRows ? maxRows : lastRow;
  return sheet.getRange(1, 1, count, colCount).getDisplayValues();
}

function ensureSingleSheetWithHeaders_(ss, sheetName, headers, colWidths, defaultSeedRows) {
  var sheet = findSheet(ss, sheetName);
  var createdOrInitialized = false;
  var wasBrandNew = false;

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    createdOrInitialized = true;
    wasBrandNew = true;
  }

  var lastRow = sheet.getLastRow();
  var needsHeader = lastRow < 1;
  if (!needsHeader) {
    var firstRow = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0] || [];
    var hasAny = false;
    for (var i = 0; i < firstRow.length; i++) {
      if (String(firstRow[i] || '').trim() !== '') {
        hasAny = true;
        break;
      }
    }
    if (!hasAny) {
      needsHeader = true;
    }
  }

  if (needsHeader) {
    var hdrRange = sheet.getRange(1, 1, 1, headers.length);
    hdrRange.setValues([headers]);
    hdrRange
      .setFontWeight('bold')
      .setBackground('#F1F5F9')
      .setFontColor('#0F172A')
      .setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
    if (Array.isArray(colWidths)) {
      for (var w = 0; w < colWidths.length; w++) {
        sheet.setColumnWidth(w + 1, colWidths[w]);
      }
    }
    if (wasBrandNew && Array.isArray(defaultSeedRows) && defaultSeedRows.length > 0) {
      sheet.getRange(2, 1, defaultSeedRows.length, headers.length).setValues(defaultSeedRows);
    }
    createdOrInitialized = true;
  } else if (sheet.getFrozenRows() < 1) {
    sheet.setFrozenRows(1);
  }

  return createdOrInitialized;
}

var AI_RULE_SHEET_NAME = 'ATURAN_AI';
var DEFAULT_AI_RULES_SEED_ = [
  [
    'Pemisahan & Penggabungan Item',
    'Jika item dipisah koma (,), titik koma (;), baris baru, atau masing-masing punya nominal sendiri, WAJIB pisahkan menjadi transaksi TERPISAH. Hanya gabungkan jadi 1 transaksi jika beberapa item disebut tanpa koma pemisah nominal dan hanya ada 1 nominal total di akhir (mis. "nasi pecel 3 kerupuk 2 10.000").',
    'AKTIF'
  ],
  [
    'Perkalian Qty (@ dan -an)',
    'JANGAN pernah mengalikan jumlah barang dengan nominal secara default ("ayam 2 3rb" -> amount WAJIB 3000, description "ayam 2"). HANYA kalikan qty x harga jika ada tanda "@" ("ayam 2 @3rb" -> 6000) ATAU akhiran "an"/"-an" pada harga ("ayam 2 3rban", "ayam 2 3000-an" -> 6000).',
    'AKTIF'
  ],
  [
    'Prioritas Penerima & Kategori',
    'Untuk pengeluaran pilih PERSIS 1 nama Kolom A KATEGORI tiap transaksi; pemasukan dikosongkan. Jika ada penerima/tujuan (untuk bapak/ibu/orang tua/keluarga/teman/kado/donasi), prioritaskan kategori penerima.',
    'AKTIF'
  ],
  [
    'Tanggal Kontekstual',
    'Jika ada keterangan tanggal di depan/belakang teks sebagai konteks umum (mis. "Belanja kemarin, sandal 4rb, bakso 7rb"), terapkan tanggal itu ke semua transaksi yang tidak punya tanggal khusus. Jika salah satu item punya tanggal khusus sendiri, item itu memakai tanggal khususnya sendiri.',
    'AKTIF'
  ],
  [
    'Gaya Alasan AI (Note)',
    'WAJIB isi field note dengan 1 kalimat alasan pemilihan kategori/jenis transaksi memakai bahasa Indonesia yang ramah (orang pertama "Saya") dan merujuk kata dari input & keterangan kategori Kolom B.',
    'AKTIF'
  ]
];

function ensureRequiredSheetsAndColumns_(ss) {
  var targetSs = ss || getTargetSpreadsheet_();
  if (!targetSs) return [];
  var created = [];

  var defaultCategories = [
    ['Makan & Minum', 'makan, minum, jajan, kopi, resto, warung, sarapan, makan siang, makan malam'],
    ['Transportasi', 'bensin, parkir, tol, ojol, grab, gojek, servis kendaraan, tiket'],
    ['Kebutuhan Pokok', 'belanja bulanan, sembako, beras, sabun, galon, gas, listrik, air, internet'],
    ['Lainnya', 'keperluan umum atau lainnya yang tidak termasuk kategori di atas']
  ];

  if (ensureSingleSheetWithHeaders_(targetSs, 'KATEGORI', ['kategori', 'keterangan kategori'], [180, 360], defaultCategories)) {
    created.push('KATEGORI');
  }
  if (ensureSingleSheetWithHeaders_(targetSs, AI_RULE_SHEET_NAME, ['judul aturan', 'isi aturan', 'aktif'], [220, 460, 100], DEFAULT_AI_RULES_SEED_)) {
    created.push(AI_RULE_SHEET_NAME);
  }
  if (ensureSingleSheetWithHeaders_(targetSs, 'input PENGELUARAN', ['TANGGAL', 'KETERANGAN', 'KATEGORI', 'PENGELUARAN'], [130, 260, 170, 150], null)) {
    created.push('input PENGELUARAN');
  }
  if (ensureSingleSheetWithHeaders_(targetSs, 'input PEMASUKAN', ['TANGGAL', 'KETERANGAN', 'NOMINAL'], [130, 280, 160], null)) {
    created.push('input PEMASUKAN');
  }

  var logBefore = findSheet(targetSs, LOG_SHEET_NAME);
  var logHadRows = Boolean(logBefore && logBefore.getLastRow() > 0);
  ensureLogDataSheet(targetSs);
  if (!logBefore || !logHadRows) {
    created.push(LOG_SHEET_NAME);
  }

  return created;
}

var LOG_SHEET_NAME = 'LogData';
var LOG_DATA_HEADERS = [
  'Waktu',
  'Aksi',
  'Sheet Target',
  'Baris / Target',
  'Data Sebelumnya',
  'Data Sesudahnya',
  'Ringkasan Perubahan',
  'Status & Sumber'
];

function safeLogCellText(val) {
  var s = String(val === undefined || val === null ? '' : val).trim();
  if (!s) return '(kosong)';
  if (/^[=+@-]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function formatLogCurrency(num) {
  var n = Math.round(Number(num) || 0);
  var abs = Math.abs(n);
  var str = String(abs);
  var out = '';
  while (str.length > 3) {
    out = '.' + str.slice(-3) + out;
    str = str.slice(0, -3);
  }
  out = str + out;
  return (n < 0 ? '-Rp' : 'Rp') + out;
}

function parseLogAmount(raw) {
  var s = String(raw || '').replace(/rp|idr|\s+/gi, '').trim();
  if (!s) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    var dots = (s.match(/\./g) || []).length;
    var commas = (s.match(/,/g) || []).length;
    if (dots > 1) s = s.replace(/\./g, '');
    if (commas > 1) s = s.replace(/,/g, '');
    s = s.replace(/,/g, '');
  }
  var n = Number(s);
  return isFinite(n) ? Math.round(Math.abs(n)) : 0;
}

function normalizeLogDate(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  var iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    var mm1 = ('0' + Number(iso[2])).slice(-2);
    var dd1 = ('0' + Number(iso[3])).slice(-2);
    return iso[1] + '-' + mm1 + '-' + dd1;
  }
  var dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    var day = Number(dmy[1]);
    var mon = Number(dmy[2]);
    var yr = Number(dmy[3]);
    if (yr < 100) yr += 2000;
    if (mon > 12 && day <= 12) {
      var tmp = day;
      day = mon;
      mon = tmp;
    }
    return yr + '-' + ('0' + mon).slice(-2) + '-' + ('0' + day).slice(-2);
  }
  return s;
}

function formatTxLogSnapshot(isExpense, dateVal, descVal, catVal, amtVal) {
  var d = dateVal || '(kosong)';
  var k = descVal || '(kosong)';
  var nom = formatLogCurrency(amtVal);
  if (isExpense) {
    return 'Tanggal: ' + d + ' | Keterangan: ' + k + ' | Kategori: ' + (catVal || '(kosong)') + ' | Nominal: ' + nom;
  }
  return 'Tanggal: ' + d + ' | Keterangan: ' + k + ' | Nominal: ' + nom;
}

function ensureLogDataSheet(ss) {
  var logSheet = findSheet(ss, LOG_SHEET_NAME);
  if (!logSheet) {
    logSheet = ss.insertSheet(LOG_SHEET_NAME);
  }
  var lastRow = logSheet.getLastRow();
  var needsHeader = lastRow < 1;
  if (!needsHeader) {
    var firstRow = logSheet.getRange(1, 1, 1, LOG_DATA_HEADERS.length).getDisplayValues()[0] || [];
    var hasAnyHeaderText = false;
    for (var h = 0; h < firstRow.length; h++) {
      if (String(firstRow[h] || '').trim() !== '') {
        hasAnyHeaderText = true;
        break;
      }
    }
    if (!hasAnyHeaderText) {
      needsHeader = true;
    }
  }
  if (needsHeader) {
    var headerRange = logSheet.getRange(1, 1, 1, LOG_DATA_HEADERS.length);
    headerRange.setValues([LOG_DATA_HEADERS]);
    headerRange
      .setFontWeight('bold')
      .setBackground('#F1F5F9')
      .setFontColor('#0F172A')
      .setVerticalAlignment('middle');
    logSheet.setFrozenRows(1);
    var colWidths = [155, 135, 155, 130, 320, 320, 320, 170];
    for (var w = 0; w < colWidths.length; w++) {
      logSheet.setColumnWidth(w + 1, colWidths[w]);
    }
  } else if (logSheet.getFrozenRows() < 1) {
    logSheet.setFrozenRows(1);
  }
  return logSheet;
}

var _currentWebDeviceLabel = '';

function cleanWebDeviceLabel_(val) {
  return String(val || '')
    .replace(/[\r\n\t\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

function resolveWebEntryStatusSource_(rawStatusSource) {
  var s = String(rawStatusSource || '').trim();
  var devLabel = _currentWebDeviceLabel;
  if (!s) {
    return devLabel
      ? 'Berhasil · Web App [' + devLabel + ']'
      : 'Berhasil · Web App BukuKas';
  }
  if (!devLabel) return s;
  if (s.indexOf('[' + devLabel + ']') !== -1) return s;
  if (/^Berhasil\s*·\s*Web App\b/i.test(s)) {
    return s.replace(/^(Berhasil\s*·\s*Web App)\b/i, '$1 [' + devLabel + ']');
  }
  return s;
}

function appendLogDataEntries(ss, entries) {
  if (!Array.isArray(entries) || entries.length === 0) return;
  var timestamp = '';
  var normalizedEntries = [];
  for (var n = 0; n < entries.length; n++) {
    var srcEntry = entries[n] || {};
    normalizedEntries.push({
      action: srcEntry.action,
      sheetTarget: srcEntry.sheetTarget,
      rowTarget: srcEntry.rowTarget,
      previousData: srcEntry.previousData,
      newData: srcEntry.newData,
      summary: srcEntry.summary,
      statusSource: resolveWebEntryStatusSource_(srcEntry.statusSource)
    });
  }
  try {
    var targetSs = ss || getTargetSpreadsheet_();
    var logSheet = ensureLogDataSheet(targetSs);
    var tz = targetSs.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
    timestamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss');

    var rowsToInsert = [];
    for (var i = 0; i < normalizedEntries.length; i++) {
      var item = normalizedEntries[i];
      rowsToInsert.push([
        timestamp,
        safeLogCellText(item.action || 'Perubahan Data'),
        safeLogCellText(item.sheetTarget || '-'),
        safeLogCellText(item.rowTarget || '-'),
        safeLogCellText(item.previousData || '(tidak ada)'),
        safeLogCellText(item.newData || '(tidak ada)'),
        safeLogCellText(item.summary || '-'),
        safeLogCellText(item.statusSource || 'Berhasil · Web App BukuKas')
      ]);
    }

    logSheet.insertRowsAfter(1, rowsToInsert.length);
    var insertRange = logSheet.getRange(2, 1, rowsToInsert.length, LOG_DATA_HEADERS.length);
    insertRange.setValues(rowsToInsert);
    insertRange
      .setFontWeight('normal')
      .setBackground(null)
      .setFontColor('#0F172A')
      .setVerticalAlignment('top')
      .setWrap(true);
    bumpDataRevision_();
  } catch (logErr) {
    Logger.log('Gagal menulis LogData: ' + String((logErr && logErr.message) || logErr));
  }
  notifyTelegramOnWebChange_(ss, normalizedEntries, timestamp);
}

function cleanWebNotifText_(val) {
  return String(val === undefined || val === null ? '' : val).replace(/^'/, '').trim();
}

function formatWebNotifSource_(rawSource) {
  var src = cleanWebNotifText_(rawSource);
  if (!src) return 'Web App BukuKas';
  if (src.toLowerCase().indexOf('berhasil · ') === 0) {
    src = src.slice(11).trim();
  }
  return src || 'Web App BukuKas';
}

function isMeaningfulNotifSnapshot_(val) {
  var s = cleanWebNotifText_(val);
  if (!s) return false;
  var lower = s.toLowerCase();
  return (
    lower !== '(tidak ada)' &&
    lower !== '(data baru)' &&
    lower !== '(dihapus)' &&
    lower !== '(data terhapus)' &&
    lower !== '-'
  );
}

function getWebNotifHeader_(actionName, count) {
  if (actionName === 'Tambah Transaksi') {
    return count > 1
      ? '➕ <b>' + count + ' Transaksi Baru (Web App)</b>'
      : '➕ <b>Transaksi Baru (Web App)</b>';
  }
  if (actionName === 'Edit Transaksi') {
    return count > 1
      ? '✏️ <b>' + count + ' Transaksi Diedit (Web App)</b>'
      : '✏️ <b>Transaksi Diedit (Web App)</b>';
  }
  if (actionName === 'Hapus Transaksi') {
    return count > 1
      ? '🗑 <b>' + count + ' Transaksi Dihapus (Web App)</b>'
      : '🗑 <b>Transaksi Dihapus (Web App)</b>';
  }
  if (actionName === 'Tambah Kategori') return '🏷 <b>Kategori Baru (Web App)</b>';
  if (actionName === 'Edit Kategori') return '🏷 <b>Kategori Diperbarui (Web App)</b>';
  if (actionName === 'Tambah Aturan AI') return '🤖 <b>Aturan AI Baru (Web App)</b>';
  if (actionName === 'Edit Aturan AI') return '🤖 <b>Aturan AI Diperbarui (Web App)</b>';
  if (actionName === 'Hapus Aturan AI') return '🤖 <b>Aturan AI Dihapus (Web App)</b>';
  if (actionName === 'Reset Aturan AI') return '🤖 <b>Aturan AI Direset (Web App)</b>';
  if (actionName === 'Pulihkan Data') return '♻️ <b>Data Dipulihkan (Web App)</b>';
  if (actionName === 'Pengaturan Notifikasi') return '🔔 <b>Pengaturan Notifikasi Diubah (Web App)</b>';
  if (actionName === 'Pengaturan API Key') return '🔑 <b>API Key AI Diperbarui (Web App)</b>';
  if (actionName === 'Pengaturan Telegram') return '🤖 <b>Pengaturan Bot Telegram Diubah (Web App)</b>';
  if (
    actionName === 'Pengaturan Login' ||
    actionName === 'Ubah Sandi' ||
    actionName === 'Ubah Sandi Pengaturan' ||
    actionName === 'Ubah Durasi Sesi'
  ) {
    return '🔐 <b>Pengaturan Keamanan Diubah (Web App)</b>';
  }
  return '🔔 <b>Perubahan Data (Web App)</b>';
}

function buildWebChangeTelegramMessage_(ss, entries, timestamp) {
  if (!Array.isArray(entries) || entries.length === 0) return '';
  var targetSs = ss || getTargetSpreadsheet_();
  var resolvedTime = cleanWebNotifText_(timestamp);
  if (!resolvedTime) {
    var tzFallback = (targetSs && targetSs.getSpreadsheetTimeZone()) || Session.getScriptTimeZone() || 'Asia/Jakarta';
    resolvedTime = Utilities.formatDate(new Date(), tzFallback, 'yyyy-MM-dd HH:mm:ss');
  }

  var allAppend = true;
  for (var i = 0; i < entries.length; i++) {
    if (cleanWebNotifText_(entries[i] && entries[i].action) !== 'Tambah Transaksi') {
      allAppend = false;
      break;
    }
  }

  var firstAction = cleanWebNotifText_(entries[0] && entries[0].action);
  var lines = [getWebNotifHeader_(firstAction, entries.length), ''];
  var sourceLabel = formatWebNotifSource_(entries[0] && entries[0].statusSource);

  if (allAppend) {
    var expTotal = 0;
    var incTotal = 0;
    var expCount = 0;
    var incCount = 0;
    var parsedItems = [];

    for (var idx = entries.length - 1; idx >= 0; idx--) {
      var ent = entries[idx] || {};
      var sheetT = cleanWebNotifText_(ent.sheetTarget);
      var rowT = cleanWebNotifText_(ent.rowTarget);
      var isExp = sheetT.toLowerCase().indexOf('pengeluaran') !== -1;
      var parsed = parseTxLogSnapshot_(isExp, ent.newData);
      if (parsed) {
        if (isExp) {
          expTotal += parsed.amt;
          expCount += 1;
        } else {
          incTotal += parsed.amt;
          incCount += 1;
        }
      }
      parsedItems.push({
        isExp: isExp,
        parsed: parsed,
        rowTarget: rowT,
        summary: cleanWebNotifText_(ent.summary || sheetT)
      });
    }

    for (var pIdx = 0; pIdx < parsedItems.length; pIdx++) {
      var item = parsedItems[pIdx];
      var num = pIdx + 1;
      var blockLines = [];
      if (item.parsed) {
        blockLines.push('<b>' + num + '. ' + escapeTelegramHtml_(item.parsed.desc || 'Tanpa keterangan') + '</b>');
        blockLines.push(
          '   ' +
            (item.isExp ? '🔴 Pengeluaran' : '🟢 Pemasukan') +
            ' · <b>' +
            escapeTelegramHtml_(formatLogCurrency(item.parsed.amt)) +
            '</b>'
        );
        blockLines.push(
          '   📅 ' +
            escapeTelegramHtml_(item.parsed.date) +
            (item.isExp && item.parsed.cat ? ' · 🏷 ' + escapeTelegramHtml_(item.parsed.cat) : '') +
            (item.rowTarget && item.rowTarget !== '-' ? ' · ' + escapeTelegramHtml_(item.rowTarget) : '')
        );
      } else {
        blockLines.push('<b>' + num + '. ' + escapeTelegramHtml_(item.summary) + '</b>');
      }
      var blockText = blockLines.join('\n');
      if (lines.join('\n').length + blockText.length > 3200) {
        lines.push('<i>...dan ' + (parsedItems.length - pIdx) + ' transaksi lainnya ikut tersimpan.</i>');
        break;
      }
      lines.push(blockText);
    }

    if (expCount > 0 || incCount > 0) {
      lines.push('');
      if (expCount > 0) {
        lines.push('🔴 Total Pengeluaran (' + expCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(expTotal)) + '</b>');
      }
      if (incCount > 0) {
        lines.push('🟢 Total Pemasukan (' + incCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(incTotal)) + '</b>');
      }
    }
  } else {
    for (var j = 0; j < entries.length; j++) {
      var eItem = entries[j] || {};
      var act = cleanWebNotifText_(eItem.action);
      var target = cleanWebNotifText_(eItem.sheetTarget);
      var rowLabel = cleanWebNotifText_(eItem.rowTarget);
      var summaryText = cleanWebNotifText_(eItem.summary);
      var prevText = cleanWebNotifText_(eItem.previousData);
      var newText = cleanWebNotifText_(eItem.newData);

      var detailLines = [];
      if (entries.length > 1 && act) {
        detailLines.push('<b>' + (j + 1) + '. ' + escapeTelegramHtml_(act) + '</b>');
      }
      if (target && target !== '-') {
        detailLines.push(
          '📄 <b>' +
            escapeTelegramHtml_(target) +
            '</b>' +
            (rowLabel && rowLabel !== '-' ? ' · <code>' + escapeTelegramHtml_(rowLabel) + '</code>' : '')
        );
      }
      if (summaryText && summaryText !== '-') {
        detailLines.push('📝 ' + escapeTelegramHtml_(summaryText));
      }
      if (act === 'Hapus Transaksi') {
        if (isMeaningfulNotifSnapshot_(prevText)) {
          detailLines.push('• Data dihapus: <i>' + escapeTelegramHtml_(prevText) + '</i>');
        }
      } else if (act === 'Tambah Kategori') {
        if (isMeaningfulNotifSnapshot_(newText)) {
          detailLines.push('• Detail: <b>' + escapeTelegramHtml_(newText) + '</b>');
        }
      } else {
        if (isMeaningfulNotifSnapshot_(prevText)) {
          detailLines.push('• Sebelum: <i>' + escapeTelegramHtml_(prevText) + '</i>');
        }
        if (isMeaningfulNotifSnapshot_(newText)) {
          detailLines.push('• Sesudah: <b>' + escapeTelegramHtml_(newText) + '</b>');
        }
      }

      var entryBlock = detailLines.join('\n');
      if (lines.join('\n').length + entryBlock.length > 3400) {
        lines.push('<i>...dan ' + (entries.length - j) + ' perubahan lainnya tercatat di LogData.</i>');
        break;
      }
      lines.push(entryBlock);
    }
  }

  lines.push('');
  lines.push('🕒 <i>' + escapeTelegramHtml_(resolvedTime) + '</i> · <i>' + escapeTelegramHtml_(sourceLabel) + '</i>');
  return lines.join('\n').slice(0, 4050);
}

function isTelegramWebNotifEnabled_() {
  return isPropEnabledTrue_(getScriptPropsMap()['TELEGRAM_WEB_NOTIF_ENABLED'], true);
}

function getNotificationSettingsSummary_() {
  var botToken = getTelegramBotToken_();
  var chatIds = getAllowedTelegramChatIds_();
  return {
    telegramWebNotifEnabled: isTelegramWebNotifEnabled_(),
    telegramConfigured: Boolean(botToken && chatIds && chatIds.length > 0),
    telegramChatCount: chatIds ? chatIds.length : 0
  };
}

function getTelegramSettingsSummary_() {
  var token = getTelegramBotToken_();
  var chatIds = getAllowedTelegramChatIds_();
  var triggers = [];
  try {
    triggers = ScriptApp.getProjectTriggers();
  } catch (ignoreTrig) {
    triggers = [];
  }
  var pollingActive = false;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'prosesAntreanTelegram') {
      pollingActive = true;
      break;
    }
  }
  var webhookUrl = String(
    getScriptPropsMap()['TELEGRAM_WEBHOOK_PROXY_URL'] ||
    getScriptPropsMap()['TELEGRAM_WEBAPP_URL'] ||
    ''
  ).trim();
  return {
    telegramConfigured: Boolean(token),
    telegramTokenHint: maskSecretHint_(token),
    telegramAllowedChatIds: chatIds.join(', '),
    telegramChatCount: chatIds.length,
    telegramWebNotifEnabled: isTelegramWebNotifEnabled_(),
    telegramPollingActive: pollingActive,
    telegramWebhookConfigured: Boolean(webhookUrl)
  };
}

function notifyTelegramOnWebChange_(ss, entries, timestamp) {
  try {
    if (!isTelegramWebNotifEnabled_()) return;
    if (!Array.isArray(entries) || entries.length === 0) return;
    var botToken = getTelegramBotToken_();
    if (!botToken) return;
    var chatIds = getAllowedTelegramChatIds_();
    if (!chatIds || chatIds.length === 0) return;

    var webEntries = [];
    for (var i = 0; i < entries.length; i++) {
      var ent = entries[i] || {};
      var srcLower = String(ent.statusSource || '').toLowerCase();
      if (srcLower.indexOf('bot telegram') !== -1) continue;
      webEntries.push(ent);
    }
    if (webEntries.length === 0) return;

    var msgHtml = buildWebChangeTelegramMessage_(ss, webEntries, timestamp);
    if (!msgHtml) return;

    for (var c = 0; c < chatIds.length; c++) {
      sendTelegramMessage_(botToken, chatIds[c], msgHtml, null, false);
    }
  } catch (notifErr) {
    Logger.log('Gagal kirim notifikasi Telegram: ' + String((notifErr && notifErr.message) || notifErr));
  }
}

function getDataRevisionSeq_() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty('DATA_REVISION_SEQ') || '0');
  } catch (e) {
    return '0';
  }
}

function bumpDataRevision_() {
  try {
    var nextVal = String(Date.now()) + '-' + Math.floor(Math.random() * 10000);
    PropertiesService.getScriptProperties().setProperty('DATA_REVISION_SEQ', nextVal);
    invalidateScriptPropsCache();
  } catch (e) {}
}

function computeDataRevision_(ss) {
  var targetSs = ss || getTargetSpreadsheet_();
  var expSheet = findSheet(targetSs, 'input PENGELUARAN');
  var incSheet = findSheet(targetSs, 'input PEMASUKAN');
  var catSheet = findSheet(targetSs, 'KATEGORI');
  var aiRuleSheet = findSheet(targetSs, AI_RULE_SHEET_NAME);
  var logSheet = findSheet(targetSs, LOG_SHEET_NAME);

  var expLast = expSheet ? expSheet.getLastRow() : 0;
  var incLast = incSheet ? incSheet.getLastRow() : 0;
  var catLast = catSheet ? catSheet.getLastRow() : 0;
  var aiRuleLast = aiRuleSheet ? aiRuleSheet.getLastRow() : 0;
  var logLast = logSheet ? logSheet.getLastRow() : 0;

  var logHead = '';
  if (logSheet && logLast >= 2) {
    var row2 = logSheet.getRange(2, 1, 1, 4).getDisplayValues()[0] || [];
    logHead = [
      String(row2[0] || '').trim(),
      String(row2[1] || '').trim(),
      String(row2[2] || '').trim(),
      String(row2[3] || '').trim()
    ].join('|');
  }

  var iconRaw = '';
  try {
    iconRaw = String(getScriptProp_('CATEGORY_ICONS_JSON') || '');
  } catch (e) {
    iconRaw = '';
  }

  return [
    'v1',
    getDataRevisionSeq_(),
    expLast,
    incLast,
    catLast,
    aiRuleLast,
    logLast,
    logHead,
    iconRaw.length
  ].join('::');
}

function getCategoryIconsMap() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('CATEGORY_ICONS_JSON');
    if (!raw) return {};
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function setCategoryIconInProps(name, iconKey, oldName, hasExplicitIcon) {
  var map = getCategoryIconsMap();
  var normNew = String(name || '').trim().toLowerCase();
  var normOld = String(oldName || '').trim().toLowerCase();
  var prevIcon = (normOld && map[normOld]) || (normNew && map[normNew]) || '';
  var migrated = normOld && normOld !== normNew && map[normOld] ? map[normOld] : '';
  if (normOld && normOld !== normNew) {
    delete map[normOld];
  }
  var nextIcon = prevIcon;
  if (hasExplicitIcon) {
    var cleanIcon = String(iconKey || '').trim().slice(0, 60);
    if (normNew) {
      if (cleanIcon) {
        map[normNew] = cleanIcon;
      } else {
        delete map[normNew];
      }
    }
    nextIcon = cleanIcon;
  } else if (migrated && normNew) {
    map[normNew] = migrated;
    nextIcon = migrated;
  }
  PropertiesService.getScriptProperties().setProperty('CATEGORY_ICONS_JSON', JSON.stringify(map));
  return { prevIcon: prevIcon, nextIcon: nextIcon };
}

function normalizeParsedItem(raw, categoryNames, fallbackDate) {
  var rawType = String((raw && raw.type) || '').toLowerCase().trim();
  var type = rawType === 'pemasukan' ? 'pemasukan' : 'pengeluaran';
  var amountNum = Number(raw && raw.amount);
  if (!isFinite(amountNum) || amountNum <= 0) return null;

  var candidateDate = String((raw && raw.date) || '').trim();
  var date = /^\d{4}-\d{2}-\d{2}$/.test(candidateDate) ? candidateDate : fallbackDate;

  var matchedCategory = '';
  if (type === 'pengeluaran') {
    var rawCategory = String((raw && raw.category) || '').trim();
    if (categoryNames.length > 0) {
      for (var i = 0; i < categoryNames.length; i++) {
        if (categoryNames[i].toLowerCase() === rawCategory.toLowerCase()) {
          matchedCategory = categoryNames[i];
          break;
        }
      }
      if (!matchedCategory && rawCategory) {
        for (var j = 0; j < categoryNames.length; j++) {
          var catLower = categoryNames[j].toLowerCase();
          var rawLower = rawCategory.toLowerCase();
          if (catLower.indexOf(rawLower) !== -1 || rawLower.indexOf(catLower) !== -1) {
            matchedCategory = categoryNames[j];
            break;
          }
        }
      }
      if (!matchedCategory) {
        matchedCategory = categoryNames[0];
      }
    } else {
      matchedCategory = rawCategory || 'Lainnya';
    }
  }

  var description = String((raw && raw.description) || '').trim() || 'Transaksi';
  var note = String((raw && raw.note) || '').replace(/\s+/g, ' ').trim();

  var result = {
    type: type,
    date: date,
    category: matchedCategory,
    amount: Math.round(amountNum),
    description: description
  };
  if (note) result.note = note;
  return result;
}

function getDynamicParseConfig(text) {
  var len = String(text || '').length;
  if (len <= 180) {
    return {
      maxTokens: 1536,
      preferBudgetZero: true
    };
  }
  if (len <= 800) {
    return {
      maxTokens: 3072,
      preferBudgetZero: false
    };
  }
  return {
    maxTokens: 8192,
    preferBudgetZero: false
  };
}

function buildGeminiFetchReq(target, apiKey, systemInstruction, contents, responseSchema, maxTokens) {
  var genCfg = {
    maxOutputTokens: maxTokens || 2048,
    responseMimeType: 'application/json',
    responseSchema: responseSchema
  };
  if (target.thinkingMode === 'minimal') {
    genCfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  } else if (target.thinkingMode === 'budget0') {
    genCfg.thinkingConfig = { thinkingBudget: 0 };
  } else if (target.thinkingMode === 'low') {
    genCfg.thinkingConfig = { thinkingLevel: 'LOW' };
  }
  return {
    url: target.url,
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey
    },
    payload: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: contents,
      generationConfig: genCfg
    }),
    muteHttpExceptions: true
  };
}

function parseAiJsonText(rawText) {
  var cleaned = String(rawText || '').trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned
    .replace(new RegExp('^\\x60{3}(?:json)?\\s*', 'i'), '')
    .replace(new RegExp('\\s*\\x60{3}$', 'i'), '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch (e1) {}
  var firstBrace = cleaned.indexOf('{');
  var lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    var slice = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(slice);
    } catch (e2) {}
  }
  return null;
}

function parseGeminiHttpResponse(res) {
  var code = res.getResponseCode();
  var rawBody = res.getContentText();
  if (code >= 200 && code < 300) {
    try {
      var data = JSON.parse(rawBody);
      var candidate = data.candidates && data.candidates[0];
      var finishReason = candidate && candidate.finishReason;
      var parts = (candidate && candidate.content && candidate.content.parts) || [];
      var textChunks = [];
      for (var pIdx = 0; pIdx < parts.length; pIdx++) {
        if (parts[pIdx] && !parts[pIdx].thought && parts[pIdx].text) {
          textChunks.push(String(parts[pIdx].text));
        }
      }
      var responseText = textChunks.join('');
      if (responseText) {
        var parsedObj = parseAiJsonText(responseText);
        if (parsedObj) {
          return { ok: true, code: code, parsed: parsedObj };
        }
        if (finishReason === 'MAX_TOKENS') {
          return {
            ok: false,
            code: code,
            error: 'Teks terlalu panjang sehingga hasil AI terpotong. Coba pecah teks menjadi beberapa bagian yang lebih pendek.'
          };
        }
        return { ok: false, code: code, error: 'Respons AI tidak dalam format JSON yang valid. Silakan coba lagi.' };
      }
    } catch (jsonErr) {
      return { ok: false, code: code, error: 'Respons AI tidak dalam format JSON yang valid. Silakan coba lagi.' };
    }
  }
  var errMsg = 'Gemini API error (' + code + ')';
  try {
    var errObj = JSON.parse(rawBody);
    if (errObj && errObj.error && errObj.error.message) {
      errMsg = errObj.error.message;
    }
  } catch (ignore) {}
  return { ok: false, code: code, error: errMsg };
}

function saveFastestGeminiTarget(scriptCache, scriptProps, keyTag, targetId, prevId, prevTag) {
  scriptCache.put('FAST_GEMINI_V6_' + keyTag, targetId, 21600);
  if (prevId !== targetId || prevTag !== keyTag) {
    scriptProps.setProperty('FASTEST_GEMINI_V6_ID', targetId);
    scriptProps.setProperty('FASTEST_GEMINI_V6_TAG', keyTag);
    if (_reqPropsCache) {
      _reqPropsCache['FASTEST_GEMINI_V6_ID'] = targetId;
      _reqPropsCache['FASTEST_GEMINI_V6_TAG'] = keyTag;
    }
  }
}

function clearFastestGeminiTarget(scriptCache, scriptProps, keyTag) {
  scriptCache.remove('FAST_GEMINI_V6_' + keyTag);
  scriptProps.deleteProperty('FASTEST_GEMINI_V6_ID');
  scriptProps.deleteProperty('FASTEST_GEMINI_V6_TAG');
  if (_reqPropsCache) {
    delete _reqPropsCache['FASTEST_GEMINI_V6_ID'];
    delete _reqPropsCache['FASTEST_GEMINI_V6_TAG'];
  }
}

function callSingleGeminiKeyJson_(apiKey, systemInstruction, contents, responseSchema, maxTokens, preferBudgetZero) {
  var isVertexExpressKey = apiKey.indexOf('AQ.') === 0;
  var fastBatch = isVertexExpressKey
    ? (preferBudgetZero
        ? [
            {
              id: 'v1-35lite-b0',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'budget0'
            },
            {
              id: 'v1-31lite-min',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.1 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.1-flash-lite:generateContent',
              thinkingMode: 'minimal'
            },
            {
              id: 'v1-35lite-min',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'minimal'
            }
          ]
        : [
            {
              id: 'v1-31lite-min',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.1 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.1-flash-lite:generateContent',
              thinkingMode: 'minimal'
            },
            {
              id: 'v1-35lite-min',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'minimal'
            },
            {
              id: 'v1-35lite-b0',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (Vertex)',
              url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'budget0'
            },
            {
              id: 'v1b1-35lite-min',
              host: 'aiplatform.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (Vertex Beta)',
              url: 'https://aiplatform.googleapis.com/v1beta1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'minimal'
            }
          ])
    : (preferBudgetZero
        ? [
            {
              id: 'as-35lite-b0',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'budget0'
            },
            {
              id: 'as-35lite-min',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'minimal'
            },
            {
              id: 'as-31lite-min',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.1 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
              thinkingMode: 'minimal'
            }
          ]
        : [
            {
              id: 'as-35lite-min',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'minimal'
            },
            {
              id: 'as-35lite-b0',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.5 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
              thinkingMode: 'budget0'
            },
            {
              id: 'as-31lite-min',
              host: 'generativelanguage.googleapis.com',
              label: 'Gemini 3.1 Flash-Lite (AI Studio)',
              url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
              thinkingMode: 'minimal'
            }
          ]);

  var fallbackBatch = isVertexExpressKey
    ? [
        {
          id: 'v1-35lite-none',
          host: 'aiplatform.googleapis.com',
          label: 'Gemini 3.5 Flash-Lite (Vertex)',
          url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent',
          thinkingMode: 'none'
        },
        {
          id: 'v1-4hyd-low',
          host: 'aiplatform.googleapis.com',
          label: 'Gemini 4 Hydrogen (Vertex)',
          url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-4-hydrogen:generateContent',
          thinkingMode: 'low'
        },
        {
          id: 'as-35lite-min',
          host: 'generativelanguage.googleapis.com',
          label: 'Gemini 3.5 Flash-Lite (AI Studio)',
          url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
          thinkingMode: 'minimal'
        },
        {
          id: 'as-31lite-min',
          host: 'generativelanguage.googleapis.com',
          label: 'Gemini 3.1 Flash-Lite (AI Studio)',
          url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
          thinkingMode: 'minimal'
        }
      ]
    : [
        {
          id: 'as-35lite-none',
          host: 'generativelanguage.googleapis.com',
          label: 'Gemini 3.5 Flash-Lite (AI Studio)',
          url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
          thinkingMode: 'none'
        },
        {
          id: 'as-4hyd-low',
          host: 'generativelanguage.googleapis.com',
          label: 'Gemini 4 Hydrogen (AI Studio)',
          url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
          thinkingMode: 'low'
        }
      ];

  var allTargets = fastBatch.concat(fallbackBatch);
  var targetById = {};
  for (var idx = 0; idx < allTargets.length; idx++) {
    if (!targetById[allTargets[idx].id]) {
      targetById[allTargets[idx].id] = allTargets[idx];
    }
  }

  var scriptCache = CacheService.getScriptCache();
  var scriptProps = PropertiesService.getScriptProperties();
  var reqProps = getScriptPropsMap();
  var keyTag = apiKey.slice(0, 10);
  var cachedId = scriptCache.get('FAST_GEMINI_V6_' + keyTag) || '';
  var cachedTag = cachedId ? keyTag : '';
  if (!cachedId) {
    cachedId = reqProps['FASTEST_GEMINI_V6_ID'] || '';
    cachedTag = reqProps['FASTEST_GEMINI_V6_TAG'] || '';
  }

  var lastError = 'Gagal menghubungi Gemini AI.';
  var lastStatusCode = 0;

  if (cachedId && cachedTag === keyTag && targetById[cachedId]) {
    var cachedTarget = targetById[cachedId];
    var singleStart = Date.now();
    try {
      var singleRes = UrlFetchApp.fetch(
        cachedTarget.url,
        buildGeminiFetchReq(cachedTarget, apiKey, systemInstruction, contents, responseSchema, maxTokens)
      );
      var singleParsed = parseGeminiHttpResponse(singleRes);
      if (singleParsed.ok) {
        if (Date.now() - singleStart > 4500) {
          clearFastestGeminiTarget(scriptCache, scriptProps, keyTag);
        } else {
          scriptCache.put('FAST_GEMINI_V6_' + keyTag, cachedId, 21600);
        }
        return {
          ok: true,
          parsed: singleParsed.parsed,
          usedApi: cachedTarget.label
        };
      }
      lastStatusCode = singleParsed.code;
      lastError = singleParsed.error || lastError;
      clearFastestGeminiTarget(scriptCache, scriptProps, keyTag);
    } catch (singleErr) {
      var singleErrMsg = String((singleErr && singleErr.message) || singleErr || '');
      if (/permission|urlfetchapp|auth/i.test(singleErrMsg)) {
        return {
          ok: false,
          fatalPermission: true,
          error: 'Izin UrlFetchApp di Apps Script belum diaktifkan. Buka editor Apps Script, pilih fungsi "izinkanAksesAI", klik Run dan izinkan akses, lalu Deploy New Version.'
        };
      }
      lastError = 'Gagal memanggil Gemini API: ' + singleErrMsg;
      clearFastestGeminiTarget(scriptCache, scriptProps, keyTag);
    }
  }

  var batches = [fastBatch, fallbackBatch];
  for (var b = 0; b < batches.length; b++) {
    var batch = batches[b];
    var reqs = [];
    for (var r = 0; r < batch.length; r++) {
      if (batch[r].id === cachedId) continue;
      reqs.push({
        target: batch[r],
        req: buildGeminiFetchReq(batch[r], apiKey, systemInstruction, contents, responseSchema, maxTokens)
      });
    }
    if (reqs.length === 0) continue;

    var fetchPayloads = [];
    for (var fp = 0; fp < reqs.length; fp++) {
      fetchPayloads.push(reqs[fp].req);
    }

    var responses;
    try {
      responses = UrlFetchApp.fetchAll(fetchPayloads);
    } catch (batchErr) {
      var batchErrMsg = String((batchErr && batchErr.message) || batchErr || '');
      if (/permission|urlfetchapp|auth/i.test(batchErrMsg)) {
        return {
          ok: false,
          fatalPermission: true,
          error: 'Izin UrlFetchApp di Apps Script belum diaktifkan. Buka editor Apps Script, pilih fungsi "izinkanAksesAI", klik Run dan izinkan akses, lalu Deploy New Version.'
        };
      }
      lastError = 'Gagal memanggil Gemini API: ' + batchErrMsg;
      continue;
    }

    for (var k = 0; k < responses.length; k++) {
      var candTarget = reqs[k].target;
      var candParsed = parseGeminiHttpResponse(responses[k]);
      if (candParsed.ok) {
        saveFastestGeminiTarget(scriptCache, scriptProps, keyTag, candTarget.id, cachedId, cachedTag);
        return {
          ok: true,
          parsed: candParsed.parsed,
          usedApi: candTarget.label
        };
      }
      lastStatusCode = candParsed.code;
      lastError = candParsed.error || lastError;
    }
  }

  if (lastStatusCode === 503 || /high demand/i.test(lastError)) {
    return {
      ok: false,
      error: 'Server Gemini AI sedang mengalami lonjakan trafik sementara (503). Tunggu beberapa detik lalu coba proses lagi.'
    };
  }
  if (/has not been used in project|is disabled|SERVICE_DISABLED/i.test(lastError)) {
    return {
      ok: false,
      error: 'API Gemini pada project Google Cloud Anda belum aktif, atau GEMINI_API_KEY berasal dari project yang API-nya nonaktif. Solusi termudah: buat API key gratis baru di https://aistudio.google.com/apikey lalu tempel ke Script Properties (GEMINI_API_KEY). Detail: ' + lastError
    };
  }
  return { ok: false, error: lastError };
}

function extractPromptTextFromContents_(contents) {
  if (!Array.isArray(contents)) return String(contents || '');
  var chunks = [];
  for (var i = 0; i < contents.length; i++) {
    var parts = (contents[i] && contents[i].parts) || [];
    for (var j = 0; j < parts.length; j++) {
      if (parts[j] && parts[j].text) {
        chunks.push(String(parts[j].text));
      }
    }
  }
  return chunks.join('\n\n');
}

function extractInlineMediaFromContents_(contents) {
  var images = [];
  var audios = [];
  if (!Array.isArray(contents)) return { images: images, audios: audios };
  for (var i = 0; i < contents.length; i++) {
    var parts = (contents[i] && contents[i].parts) || [];
    for (var j = 0; j < parts.length; j++) {
      var inline = parts[j] && parts[j].inlineData;
      if (!inline || !inline.data || !inline.mimeType) continue;
      var mt = String(inline.mimeType).toLowerCase();
      if (mt.indexOf('image/') === 0) {
        images.push({ mimeType: mt, data: String(inline.data) });
      } else if (mt.indexOf('audio/') === 0) {
        audios.push({ mimeType: mt, data: String(inline.data) });
      }
    }
  }
  return { images: images, audios: audios };
}

function getAudioFilenameForMime_(mimeType) {
  var mt = String(mimeType || '').toLowerCase();
  if (mt.indexOf('ogg') !== -1 || mt.indexOf('opus') !== -1) return 'voice.ogg';
  if (mt.indexOf('mp4') !== -1 || mt.indexOf('m4a') !== -1 || mt.indexOf('aac') !== -1) return 'voice.m4a';
  if (mt.indexOf('mpeg') !== -1 || mt.indexOf('mp3') !== -1) return 'voice.mp3';
  if (mt.indexOf('wav') !== -1) return 'voice.wav';
  return 'voice.webm';
}

function transcribeAudioWithGroq_(groqKey, audioItem) {
  try {
    var bytes = Utilities.base64Decode(audioItem.data);
    var blob = Utilities.newBlob(bytes, audioItem.mimeType, getAudioFilenameForMime_(audioItem.mimeType));
    var whisperModels = ['whisper-large-v3-turbo', 'whisper-large-v3'];
    var lastErr = 'Gagal mentranskripsi audio via Groq Whisper.';
    for (var w = 0; w < whisperModels.length; w++) {
      var res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'post',
        headers: {
          'Authorization': 'Bearer ' + groqKey
        },
        payload: {
          model: whisperModels[w],
          language: 'id',
          response_format: 'json',
          file: blob
        },
        muteHttpExceptions: true
      });
      var code = res.getResponseCode();
      var body = res.getContentText();
      if (code >= 200 && code < 300) {
        var parsed = JSON.parse(body);
        var text = String((parsed && parsed.text) || '').trim();
        if (text) {
          return { ok: true, text: text, whisperModel: whisperModels[w] };
        }
        lastErr = 'Suara tidak terdengar jelas untuk ditranskripsi.';
      } else {
        lastErr = 'Groq Whisper error (' + code + ')';
        try {
          var errObj = JSON.parse(body);
          if (errObj && errObj.error && errObj.error.message) {
            lastErr = errObj.error.message;
          }
        } catch (ignoreW) {}
      }
    }
    return { ok: false, error: lastErr };
  } catch (err) {
    return { ok: false, error: 'Gagal memproses audio di Groq: ' + String((err && err.message) || err) };
  }
}

function describeSchemaForJsonPrompt_(schema) {
  if (!schema || typeof schema !== 'object' || !schema.properties) return '';
  var keys = Object.keys(schema.properties);
  if (keys.length === 0) return '';
  var lines = ['Format JSON wajib objek dengan properti: ' + keys.join(', ') + '.'];
  for (var i = 0; i < keys.length; i++) {
    var prop = schema.properties[keys[i]];
    if (prop && prop.type === 'ARRAY' && prop.items && prop.items.properties) {
      lines.push('Setiap elemen "' + keys[i] + '" wajib objek dengan key: ' + Object.keys(prop.items.properties).join(', ') + '.');
    } else if (prop && prop.type === 'OBJECT' && prop.properties) {
      lines.push('Properti "' + keys[i] + '" berisi objek dengan key opsional: ' + Object.keys(prop.properties).join(', ') + '.');
    }
  }
  return lines.join('\n');
}

function isGroqChatCandidateId_(modelId) {
  var id = String(modelId || '').trim().toLowerCase();
  if (!id) return false;
  if (/whisper|tts|guard|orpheus|embed|moderation|safeguard|playai/i.test(id)) {
    return false;
  }
  return true;
}

function getRankedGroqModels_(groqKey) {
  var preferredOrder = [
    'llama-3.3-70b-versatile',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3-32b',
    'llama-3.1-8b-instant',
    'gemma2-9b-it'
  ];

  var scriptCache = CacheService.getScriptCache();
  var keyTag = groqKey.slice(0, 8) + '_' + groqKey.slice(-4);
  var cacheKey = 'GROQ_MODELS_V1_' + keyTag;
  var discovered = null;

  try {
    var cachedJson = scriptCache.get(cacheKey);
    if (cachedJson) {
      var parsedCache = JSON.parse(cachedJson);
      if (Array.isArray(parsedCache) && parsedCache.length > 0) {
        discovered = parsedCache;
      }
    }
  } catch (ignoreCache) {}

  if (!discovered) {
    try {
      var listRes = UrlFetchApp.fetch('https://api.groq.com/openai/v1/models', {
        method: 'get',
        headers: {
          'Authorization': 'Bearer ' + groqKey
        },
        muteHttpExceptions: true
      });
      if (listRes.getResponseCode() >= 200 && listRes.getResponseCode() < 300) {
        var listData = JSON.parse(listRes.getContentText());
        var rows = Array.isArray(listData && listData.data) ? listData.data : [];
        var activeIds = [];
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i] || {};
          if (row.active === false) continue;
          var mid = String(row.id || '').trim();
          if (isGroqChatCandidateId_(mid) && activeIds.indexOf(mid) === -1) {
            activeIds.push(mid);
          }
        }
        if (activeIds.length > 0) {
          activeIds.sort(function(a, b) {
            var ia = preferredOrder.indexOf(a);
            var ib = preferredOrder.indexOf(b);
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.localeCompare(b);
          });
          discovered = activeIds;
          try {
            scriptCache.put(cacheKey, JSON.stringify(discovered.slice(0, 12)), 21600);
          } catch (ignorePut) {}
        }
      }
    } catch (ignoreListErr) {}
  }

  var baseList = discovered && discovered.length > 0
    ? discovered
    : [
        'llama-3.3-70b-versatile',
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'openai/gpt-oss-120b',
        'qwen/qwen3-32b',
        'llama-3.1-8b-instant'
      ];

  var fastModelId = '';
  try {
    fastModelId = String(scriptCache.get('FAST_GROQ_V1_' + keyTag) || '').trim();
  } catch (ignoreFast) {}

  if (fastModelId && baseList.indexOf(fastModelId) !== -1) {
    var reordered = [fastModelId];
    for (var k = 0; k < baseList.length; k++) {
      if (baseList[k] !== fastModelId) reordered.push(baseList[k]);
    }
    return { models: reordered, cacheKey: cacheKey, fastKey: 'FAST_GROQ_V1_' + keyTag };
  }
  return { models: baseList, cacheKey: cacheKey, fastKey: 'FAST_GROQ_V1_' + keyTag };
}

function callGroqJsonWithKey_(groqKey, systemInstruction, contents, responseSchema, maxTokens) {
  var modelPlan = getRankedGroqModels_(groqKey);
  var media = extractInlineMediaFromContents_(contents);
  var userText = extractPromptTextFromContents_(contents);
  var usedWhisperLabel = '';

  if (media.audios.length > 0) {
    var txRes = transcribeAudioWithGroq_(groqKey, media.audios[0]);
    if (!txRes.ok) {
      return { ok: false, error: txRes.error };
    }
    usedWhisperLabel = txRes.whisperModel || 'whisper';
    userText = (userText ? userText + '\n\n' : '') + 'Transkrip suara pengguna:\n' + txRes.text;
  }

  var models = modelPlan.models.slice(0, 4);
  if (media.images.length > 0) {
    var visionPreferred = [
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'meta-llama/llama-4-maverick-17b-128e-instruct'
    ];
    var visionModels = [];
    for (var vp = 0; vp < visionPreferred.length; vp++) {
      visionModels.push(visionPreferred[vp]);
    }
    for (var vm = 0; vm < modelPlan.models.length; vm++) {
      var cand = modelPlan.models[vm];
      if (/llama-4|vision|scout|maverick/i.test(cand) && visionModels.indexOf(cand) === -1) {
        visionModels.push(cand);
      }
    }
    models = visionModels.slice(0, 3);
  }

  var schemaHint = describeSchemaForJsonPrompt_(responseSchema);
  var sysText = String(systemInstruction || '') +
    '\n\nWAJIB: Balas HANYA dengan 1 objek JSON valid tanpa teks pengantar dan tanpa markdown.' +
    (schemaHint ? '\n' + schemaHint : '');
  var lastErr = 'Gagal menghubungi Groq AI.';
  var scriptCache = CacheService.getScriptCache();

  var userMessageContent = userText;
  if (media.images.length > 0) {
    userMessageContent = [{ type: 'text', text: userText }];
    for (var imgIdx = 0; imgIdx < media.images.length; imgIdx++) {
      userMessageContent.push({
        type: 'image_url',
        image_url: {
          url: 'data:' + media.images[imgIdx].mimeType + ';base64,' + media.images[imgIdx].data
        }
      });
    }
  }

  for (var m = 0; m < models.length; m++) {
    var modelId = models[m];
    var useJsonMode = true;

    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        var reqBody = {
          model: modelId,
          messages: [
            { role: 'system', content: sysText },
            { role: 'user', content: userMessageContent }
          ],
          temperature: 0.1,
          max_tokens: Math.min(Math.max(Number(maxTokens) || 1500, 512), 8192)
        };
        if (useJsonMode) {
          reqBody.response_format = { type: 'json_object' };
        }

        var res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'post',
          contentType: 'application/json',
          headers: {
            'Authorization': 'Bearer ' + groqKey
          },
          payload: JSON.stringify(reqBody),
          muteHttpExceptions: true
        });
        var code = res.getResponseCode();
        var rawBody = res.getContentText();

        if (code >= 200 && code < 300) {
          var data = JSON.parse(rawBody);
          var textOut = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
          var parsedObj = parseAiJsonText(textOut);
          if (parsedObj) {
            if (media.images.length === 0) {
              try {
                scriptCache.put(modelPlan.fastKey, modelId, 21600);
              } catch (ignoreCachePut) {}
            }
            if (media.audios.length > 0 && !parsedObj.transcript && usedWhisperLabel && txRes && txRes.text) {
              parsedObj.transcript = txRes.text;
            }
            return {
              ok: true,
              parsed: parsedObj,
              usedApi: usedWhisperLabel
                ? 'Groq ' + usedWhisperLabel + ' + ' + modelId + ' (Gratis)'
                : 'Groq ' + modelId + ' (Gratis)'
            };
          }
          lastErr = 'Respons Groq AI tidak dalam format JSON yang valid.';
          break;
        }

        var gMsg = 'Groq API error (' + code + ')';
        try {
          var gErr = JSON.parse(rawBody);
          if (gErr && gErr.error && gErr.error.message) {
            gMsg = gErr.error.message;
          }
        } catch (ignoreG) {}

        if (code === 400 && useJsonMode && /response_format|json_object|json mode/i.test(gMsg)) {
          useJsonMode = false;
          continue;
        }
        lastErr = gMsg;
        if (code === 401 || /invalid api key|unauthorized/i.test(gMsg)) {
          return { ok: false, error: 'GROQ_API_KEY tidak valid: ' + gMsg };
        }
        break;
      } catch (groqErr) {
        var groqErrMsg = String((groqErr && groqErr.message) || groqErr || '');
        if (/permission|urlfetchapp|auth/i.test(groqErrMsg)) {
          return {
            ok: false,
            fatalPermission: true,
            error: 'Izin UrlFetchApp di Apps Script belum diaktifkan. Buka editor Apps Script, pilih fungsi "izinkanAksesAI", klik Run dan izinkan akses, lalu Deploy New Version.'
          };
        }
        lastErr = 'Gagal memanggil Groq API: ' + groqErrMsg;
        break;
      }
    }
  }
  return { ok: false, error: lastErr };
}

function callFastGeminiJson(apiKeyOrUnused, systemInstruction, contents, responseSchema, maxTokens, preferBudgetZero) {
  var cfg = getAiProviderConfig_();
  var geminiKey = cfg.geminiEnabled ? (cfg.geminiKey || String(apiKeyOrUnused || '').trim()) : '';
  var groqKeys = cfg.groqEnabled ? cfg.groqKeys : [];

  if (!geminiKey && groqKeys.length === 0) {
    return {
      ok: false,
      error: getMissingOrDisabledAiError_(cfg)
    };
  }

  var lastGeminiErr = '';
  var lastGroqErr = '';

  if (geminiKey) {
    var gRes = callSingleGeminiKeyJson_(
      geminiKey,
      systemInstruction,
      contents,
      responseSchema,
      maxTokens,
      preferBudgetZero
    );
    if (gRes.ok || gRes.fatalPermission) {
      return gRes;
    }
    if (gRes.error) lastGeminiErr = gRes.error;
  }

  // Fallback ke Groq AI (atau mesin utama jika Gemini dimatikan di Pengaturan)
  for (var g = 0; g < groqKeys.length; g++) {
    var groqRes = callGroqJsonWithKey_(
      groqKeys[g],
      systemInstruction,
      contents,
      responseSchema,
      maxTokens
    );
    if (groqRes.ok || groqRes.fatalPermission) {
      return groqRes;
    }
    if (groqRes.error) lastGroqErr = groqRes.error;
  }

  if (lastGeminiErr && lastGroqErr) {
    return { ok: false, error: lastGeminiErr + ' (Info Groq: ' + lastGroqErr + ')' };
  }
  return { ok: false, error: lastGeminiErr || lastGroqErr || 'Gagal menghubungi layanan AI.' };
}

var CORRECTION_FILLER_WORDS_GAS_ = {
  buat: 1, untuk: 1, ke: 1, dari: 1, di: 1, pada: 1, sama: 1, dengan: 1,
  dan: 1, atau: 1, yang: 1, yg: 1, beli: 1, jajan: 1, makan: 1, minum: 1,
  bayar: 1, kasih: 1, transfer: 1, tf: 1, kirim: 1, isi: 1, nya: 1,
  hari: 1, ini: 1, kemarin: 1, tadi: 1, barusan: 1, nominal: 1,
  rp: 1, idr: 1, rb: 1, ribu: 1, jt: 1, juta: 1
};

function guideAlreadyContainsKeywordGas_(guide, keyword) {
  var cleanGuide = String(guide || '').trim();
  var cleanKw = String(keyword || '').trim().toLowerCase();
  if (!cleanGuide || !cleanKw) return false;
  var parts = cleanGuide.split(/[,;/|\n•]+/);
  for (var i = 0; i < parts.length; i++) {
    if (String(parts[i] || '').trim().toLowerCase() === cleanKw) return true;
  }
  var escaped = cleanKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?:$|[^a-z0-9])', 'i').test(cleanGuide);
}

function suggestCategoryKeywordFromCorrectionGas_(item, rules, sourceText) {
  if (!item || item.type === 'pemasukan') return '';
  var origCat = String(item.aiOriginalCategory || '').trim();
  var nextCat = String(item.category || '').trim();
  if (!origCat || !nextCat || origCat.toLowerCase() === nextCat.toLowerCase()) {
    return '';
  }

  var rawText = String(item.description || sourceText || '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|jt|juta|rupiah|rp)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawText) return '';

  var ruleList = Array.isArray(rules) ? rules : [];
  var targetRule = null;
  var origRule = null;
  for (var i = 0; i < ruleList.length; i++) {
    var rNameNorm = String((ruleList[i] && ruleList[i].name) || '').trim().toLowerCase();
    if (!targetRule && rNameNorm === nextCat.toLowerCase()) targetRule = ruleList[i];
    if (!origRule && rNameNorm === origCat.toLowerCase()) origRule = ruleList[i];
  }
  var targetGuide = (targetRule && targetRule.guide) || '';

  // 1. Prioritaskan deteksi nama/sapaan penerima (mis. "bak ida", "bapak wawan", "bu siti")
  var honorificMatch = rawText.match(
    /(?:^|\s)((?:bapak|pak|ibu|bu|mbak|bak|mas|abang|bang|om|tante|kak|adek|adik|dek|ustadz|ustad|haji|hj)\s+[a-z][a-z'.-]{1,24}(?:\s+[a-z][a-z'.-]{1,24})?)/i
  );
  if (honorificMatch && honorificMatch[1]) {
    var candidatePerson = String(honorificMatch[1]).trim();
    if (!guideAlreadyContainsKeywordGas_(targetGuide, candidatePerson)) {
      return candidatePerson;
    }
    return '';
  }

  // 2. Saring kata dari kategori asal AI + kata pengisi agar kata umum tidak ikut terbawa
  var origTokens = {};
  var origSource = (origRule ? (origRule.name + ' ' + (origRule.guide || '')) : origCat)
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  for (var t = 0; t < origSource.length; t++) {
    if (origSource[t] && origSource[t].length >= 2) {
      origTokens[origSource[t]] = true;
    }
  }

  var rawParts = rawText.split(/\s+/);
  var distinctiveWords = [];
  for (var w = 0; w < rawParts.length; w++) {
    var cleanedWord = rawParts[w].replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    if (!cleanedWord) continue;
    var lw = cleanedWord.toLowerCase();
    if (lw.length >= 2 && !CORRECTION_FILLER_WORDS_GAS_[lw] && !origTokens[lw]) {
      distinctiveWords.push(cleanedWord);
    }
  }

  if (distinctiveWords.length === 0) {
    return '';
  }

  var candidatePhrase = distinctiveWords.slice(0, 3).join(' ').trim();
  if (!candidatePhrase || guideAlreadyContainsKeywordGas_(targetGuide, candidatePhrase)) {
    return '';
  }
  return candidatePhrase;
}

function appendCategoryKeywordsCore_(ss, sheetTitle, categoryName, rawKeywords, statusSource) {
  var catSheetKw = findSheet(ss, sheetTitle || 'KATEGORI');
  if (!catSheetKw) {
    ensureRequiredSheetsAndColumns_(ss);
    catSheetKw = findSheet(ss, sheetTitle || 'KATEGORI');
  }
  if (!catSheetKw) {
    return { ok: false, error: 'Sheet KATEGORI tidak ditemukan.' };
  }
  var kwCatName = String(categoryName || '').trim();
  var keywordsArr = Array.isArray(rawKeywords) ? rawKeywords : [];
  if (!kwCatName || keywordsArr.length === 0) {
    return { ok: false, error: 'Nama kategori dan kata kunci wajib diisi.' };
  }
  var lastCatKw = catSheetKw.getLastRow();
  if (lastCatKw < 1) {
    return { ok: false, error: 'Data kategori belum tersedia di sheet KATEGORI.' };
  }
  var kwCols = catSheetKw.getRange(1, 1, lastCatKw, 2).getDisplayValues();
  var targetKwRow = 0;
  for (var kwR = 0; kwR < kwCols.length; kwR++) {
    var kwCellName = String(kwCols[kwR][0] || '').trim();
    if (kwCellName && kwCellName.toLowerCase() === kwCatName.toLowerCase()) {
      targetKwRow = kwR + 1;
      break;
    }
  }
  if (targetKwRow === 0) {
    return { ok: false, error: 'Kategori "' + kwCatName + '" tidak ditemukan di sheet KATEGORI.' };
  }

  var actualKwCatName = String(kwCols[targetKwRow - 1][0] || '').trim();
  var prevKwGuide = String(kwCols[targetKwRow - 1][1] || '').trim();
  var existingParts = prevKwGuide
    ? prevKwGuide.split(/[,;/|\n•]+/).map(function(p) { return p.trim().toLowerCase(); }).filter(Boolean)
    : [];
  var addedKeywords = [];
  var nextKwGuide = prevKwGuide;
  for (var ki = 0; ki < keywordsArr.length; ki++) {
    var candKw = String(keywordsArr[ki] || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
    if (!candKw) continue;
    var candLower = candKw.toLowerCase();
    var alreadyExists = existingParts.indexOf(candLower) !== -1;
    if (!alreadyExists && prevKwGuide) {
      var escapedCand = candLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp('(?:^|[^a-z0-9])' + escapedCand + '(?:$|[^a-z0-9])', 'i').test(prevKwGuide)) {
        alreadyExists = true;
      }
    }
    if (alreadyExists) continue;
    var candidateMerged = nextKwGuide ? (nextKwGuide + ', ' + candKw) : candKw;
    if (candidateMerged.length > 500) break;
    nextKwGuide = candidateMerged;
    existingParts.push(candLower);
    addedKeywords.push(candKw);
  }

  if (addedKeywords.length === 0) {
    return {
      ok: true,
      rowIndex: targetKwRow,
      categoryName: actualKwCatName,
      updatedGuide: prevKwGuide,
      addedKeywords: []
    };
  }

  catSheetKw.getRange(targetKwRow, 1, 1, 2).setValues([[actualKwCatName, nextKwGuide]]);
  appendLogDataEntries(ss, [{
    action: 'Edit Kategori',
    sheetTarget: catSheetKw.getName(),
    rowTarget: 'Baris ' + targetKwRow,
    previousData: 'Kategori: ' + actualKwCatName + ' | Keterangan AI: ' + (prevKwGuide || '(kosong)'),
    newData: 'Kategori: ' + actualKwCatName + ' | Keterangan AI: ' + nextKwGuide,
    summary: 'Menambah kata kunci otomatis "' + addedKeywords.join(', ') + '" ke keterangan kategori "' + actualKwCatName + '"',
    statusSource: statusSource || 'Berhasil · Web App'
  }]);

  return {
    ok: true,
    rowIndex: targetKwRow,
    categoryName: actualKwCatName,
    updatedGuide: nextKwGuide,
    addedKeywords: addedKeywords
  };
}

function readCategoryRulesFromSheet_(ss) {
  var rows = readSheetDisplayRows(ss, 'KATEGORI', 2);
  var rules = [];
  for (var i = 0; i < rows.length; i++) {
    var name = String((rows[i] && rows[i][0]) || '').trim();
    var guide = String((rows[i] && rows[i][1]) || '').trim();
    if (!name) continue;
    var norm = name.toLowerCase();
    if (i === 0 && (norm === 'kategori' || norm === 'category')) continue;
    rules.push({ name: name, guide: guide });
  }
  return rules;
}

function parseAiRuleEnabledCell_(rawVal) {
  if (typeof rawVal === 'boolean') return rawVal;
  var s = String(rawVal === undefined || rawVal === null ? '' : rawVal).trim().toLowerCase();
  if (!s) return true;
  return s !== 'nonaktif' && s !== 'tidak' && s !== 'false' && s !== '0' && s !== 'off' && s !== 'no';
}

function readAiRulesFromSheet_(ss) {
  if (!ss) return [];
  var sheet = findSheet(ss, AI_RULE_SHEET_NAME);
  if (!sheet) {
    var outFallback = [];
    for (var d = 0; d < DEFAULT_AI_RULES_SEED_.length; d++) {
      outFallback.push({
        title: DEFAULT_AI_RULES_SEED_[d][0],
        instruction: DEFAULT_AI_RULES_SEED_[d][1],
        enabled: true,
        rowIndex: d + 2
      });
    }
    return outFallback;
  }
  var rows = readSheetDisplayRows(ss, AI_RULE_SHEET_NAME, 3);
  var rules = [];
  for (var i = 0; i < rows.length; i++) {
    var title = String((rows[i] && rows[i][0]) || '').trim();
    var instruction = String((rows[i] && rows[i][1]) || '').trim();
    var enabledRaw = String((rows[i] && rows[i][2]) || '').trim();
    if (!title && !instruction) continue;
    var normTitle = title.toLowerCase();
    var normInst = instruction.toLowerCase();
    if (i === 0 && (normTitle === 'judul aturan' || normTitle === 'aturan' || normInst === 'isi aturan')) continue;
    rules.push({
      title: title || ('Aturan #' + (i + 1)),
      instruction: instruction,
      enabled: parseAiRuleEnabledCell_(enabledRaw),
      rowIndex: i + 1
    });
  }
  return rules;
}

function shiftIsoDateGas_(baseIso, offsetDays) {
  var m = String(baseIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return baseIso;
  var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(offsetDays || 0)));
  var yy = d.getUTCFullYear();
  var mm = ('0' + (d.getUTCMonth() + 1)).slice(-2);
  var dd = ('0' + d.getUTCDate()).slice(-2);
  return yy + '-' + mm + '-' + dd;
}

var ID_MONTH_MAP_GAS_ = {
  jan: 1, januari: 1,
  feb: 2, februari: 2,
  mar: 3, maret: 3,
  apr: 4, april: 4,
  mei: 5,
  jun: 6, juni: 6,
  jul: 7, juli: 7,
  agu: 8, agustus: 8, ags: 8,
  sep: 9, september: 9,
  okt: 10, oktober: 10,
  nov: 11, november: 11,
  des: 12, desember: 12
};

function makeValidIsoDateGas_(yr, mon, day) {
  var y = Number(yr);
  var m = Number(mon);
  var d = Number(day);
  if (!isFinite(y) || !isFinite(m) || !isFinite(d) || m < 1 || m > 12 || d < 1 || d > 31) {
    return '';
  }
  var check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== (m - 1) || check.getUTCDate() !== d) {
    return '';
  }
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}

function extractIndonesianDateFromText_(segment, refDate) {
  var s = String(segment || '').trim();
  if (!s) return null;
  var refMatch = String(refDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var refYear = refMatch ? Number(refMatch[1]) : new Date().getFullYear();
  var refMonth = refMatch ? Number(refMatch[2]) : (new Date().getMonth() + 1);

  var isoM = s.match(/(?:^|\s|\(|\[)(?:tgl|tanggal)?\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?=$|\s|\)|\]|,|\.)/i);
  if (isoM) {
    var isoDate = makeValidIsoDateGas_(Number(isoM[1]), Number(isoM[2]), Number(isoM[3]));
    if (isoDate) return { date: isoDate, matchedText: isoM[0].trim() };
  }

  var monthNameM = s.match(/(?:^|\s|\(|\[)(?:tgl|tanggal)?\s*(\d{1,2})\s+(januari|jan|februari|feb|maret|mar|april|apr|mei|juni|jun|juli|jul|agustus|agu|ags|september|sep|oktober|okt|november|nov|desember|des)(?:\s+(\d{2,4}))?(?=$|\s|\)|\]|,|\.)/i);
  if (monthNameM) {
    var mNum = ID_MONTH_MAP_GAS_[monthNameM[2].toLowerCase()];
    var yrRaw = monthNameM[3] ? Number(monthNameM[3]) : refYear;
    if (yrRaw < 100) yrRaw += 2000;
    var mnDate = makeValidIsoDateGas_(yrRaw, mNum, Number(monthNameM[1]));
    if (mnDate) return { date: mnDate, matchedText: monthNameM[0].trim() };
  }

  var dmyM = s.match(/(?:^|\s|\(|\[)(?:tgl|tanggal)?\s*(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?(?=$|\s|\)|\]|,|\.)/i);
  if (dmyM) {
    var dVal = Number(dmyM[1]);
    var mVal = Number(dmyM[2]);
    var yVal = dmyM[3] ? Number(dmyM[3]) : refYear;
    if (yVal < 100) yVal += 2000;
    if (mVal > 12 && dVal <= 12) {
      var tmpDm = dVal;
      dVal = mVal;
      mVal = tmpDm;
    }
    var dmyDate = makeValidIsoDateGas_(yVal, mVal, dVal);
    if (dmyDate) return { date: dmyDate, matchedText: dmyM[0].trim() };
  }

  var tglOnlyM = s.match(/(?:^|\s|\(|\[)(?:tgl|tanggal)\s+(\d{1,2})(?=$|\s|\)|\]|,|\.)/i);
  if (tglOnlyM) {
    var dayOnlyDate = makeValidIsoDateGas_(refYear, refMonth, Number(tglOnlyM[1]));
    if (dayOnlyDate) return { date: dayOnlyDate, matchedText: tglOnlyM[0].trim() };
  }

  var nDaysAgoM = s.match(/\b(\d{1,2})\s+hari\s+(?:yg\s+|yang\s+)?lalu\b/i);
  if (nDaysAgoM) {
    var daysN = Math.min(365, Math.max(1, Number(nDaysAgoM[1])));
    return { date: shiftIsoDateGas_(refDate, -daysN), matchedText: nDaysAgoM[0] };
  }

  var kemDuluM = s.match(/\b(?:kemarin\s+dulu|kemaren\s+dulu|lusa\s+lalu)\b/i);
  if (kemDuluM) {
    return { date: shiftIsoDateGas_(refDate, -2), matchedText: kemDuluM[0] };
  }

  var kemM = s.match(/\b(?:kemarin|kmrn|kemaren|yesterday)\b/i);
  if (kemM) {
    return { date: shiftIsoDateGas_(refDate, -1), matchedText: kemM[0] };
  }

  var todayM = s.match(/\b(?:hari\s+ini|today|barusan)\b/i);
  if (todayM) {
    return { date: refDate, matchedText: todayM[0] };
  }

  return null;
}

function segmentHasAmountGas_(seg, matchedDateText) {
  var cleaned = String(seg || '');
  if (matchedDateText) {
    cleaned = cleaned.replace(matchedDateText, ' ');
  }
  return /(?:\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|jt|juta|rban|kan)\b|\brp\s*\d+|\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{4,}\b)/i.test(cleaned);
}

function applyContextualDatesGuard_(cleanText, normalizedItems, refDate) {
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) return normalizedItems;
  var rawSegments = String(cleanText || '').split(/[,;\n]+/);
  var segments = [];
  for (var i = 0; i < rawSegments.length; i++) {
    var trimmed = String(rawSegments[i] || '').trim();
    if (trimmed) segments.push(trimmed);
  }
  if (segments.length === 0) return normalizedItems;

  var globalDate = '';
  var segDates = [];
  var itemSegments = [];

  for (var sIdx = 0; sIdx < segments.length; sIdx++) {
    var seg = segments[sIdx];
    var dInfo = extractIndonesianDateFromText_(seg, refDate);
    var hasAmt = segmentHasAmountGas_(seg, dInfo ? dInfo.matchedText : '');
    segDates.push({
      seg: seg,
      dateInfo: dInfo,
      hasAmount: hasAmt
    });
    if (hasAmt) {
      itemSegments.push({ segIndex: sIdx, seg: seg, dateInfo: dInfo });
    }
  }

  // 1. Cek tanggal global di segmen paling depan tanpa nominal (mis. "Belanja kemarin, sandal 4rb, ...")
  if (segDates.length >= 2 && !segDates[0].hasAmount && segDates[0].dateInfo) {
    globalDate = segDates[0].dateInfo.date;
  }
  // 2. Cek tanggal global di segmen paling belakang tanpa nominal (mis. "... , jajan nafa 8rb, kemarin")
  if (!globalDate && segDates.length >= 2 && !segDates[segDates.length - 1].hasAmount && segDates[segDates.length - 1].dateInfo) {
    globalDate = segDates[segDates.length - 1].dateInfo.date;
  }
  // 3. Cek frasa tanggal tepat di awal teks meski menempel item pertama (mis. "kemarin beli sandal 4rb, bakso 7rb")
  if (!globalDate && segDates.length >= 2 && segDates[0].hasAmount && segDates[0].dateInfo) {
    var firstLower = segDates[0].seg.toLowerCase();
    var firstMatchedLower = segDates[0].dateInfo.matchedText.toLowerCase();
    var posFront = firstLower.indexOf(firstMatchedLower);
    if (posFront !== -1 && posFront <= 18) {
      var prefixBeforeDate = firstLower.slice(0, posFront).trim();
      if (!prefixBeforeDate || /^(?:belanja|catat|pengeluaran|pemasukan|transaksi|jajan|beli|tgl|tanggal|pada|:|-)+$/.test(prefixBeforeDate)) {
        globalDate = segDates[0].dateInfo.date;
      }
    }
  }
  // 4. Cek frasa tanggal di akhir teks setelah nominal item terakhir (mis. "sandal 4rb, bakso 7rb, jajan nafa 8rb kemarin")
  if (!globalDate && segDates.length >= 2) {
    var lastEntry = segDates[segDates.length - 1];
    if (lastEntry.hasAmount && lastEntry.dateInfo) {
      var tailPos = lastEntry.seg.toLowerCase().lastIndexOf(lastEntry.dateInfo.matchedText.toLowerCase());
      if (tailPos !== -1) {
        var afterDate = lastEntry.seg.slice(tailPos + lastEntry.dateInfo.matchedText.length).replace(/[\])"'.,\s]+/g, '');
        var beforeDate = lastEntry.seg.slice(0, tailPos);
        if (!afterDate && segmentHasAmountGas_(beforeDate, '')) {
          globalDate = lastEntry.dateInfo.date;
        }
      }
    }
  }

  for (var nIdx = 0; nIdx < normalizedItems.length; nIdx++) {
    var item = normalizedItems[nIdx];
    var matchedSeg = null;
    if (itemSegments.length === normalizedItems.length) {
      matchedSeg = itemSegments[nIdx];
    } else if (itemSegments.length > 0) {
      var descLower = String(item.description || '').toLowerCase();
      var descWords = descLower.split(/\s+/).filter(function(w) { return w.length >= 3; });
      for (var isIdx = 0; isIdx < itemSegments.length; isIdx++) {
        var candLower = itemSegments[isIdx].seg.toLowerCase();
        var hit = false;
        for (var dw = 0; dw < descWords.length; dw++) {
          if (candLower.indexOf(descWords[dw]) !== -1) {
            hit = true;
            break;
          }
        }
        if (hit) {
          matchedSeg = itemSegments[isIdx];
          break;
        }
      }
    }

    if (matchedSeg && matchedSeg.dateInfo && matchedSeg.dateInfo.date) {
      item.date = matchedSeg.dateInfo.date;
    } else if (globalDate) {
      item.date = globalDate;
    }
  }

  return normalizedItems;
}

function parseTransactionsCore_(text, rawRules, rawRefDate, rawAiRules) {
  if (!hasConfiguredAiKey_()) {
    return {
      ok: false,
      error: getMissingOrDisabledAiError_(getAiProviderConfig_())
    };
  }
  var apiKey = getGeminiApiKey();

  var cleanText = String(text || '').trim();
  if (!cleanText) {
    return { ok: false, error: 'Teks transaksi tidak boleh kosong.' };
  }

  var inputRules = Array.isArray(rawRules) ? rawRules : [];
  var categoryRules = [];
  var categoryNames = [];
  for (var i = 0; i < inputRules.length; i++) {
    var rName = String((inputRules[i] && inputRules[i].name) || '').trim();
    var rGuide = String((inputRules[i] && inputRules[i].guide) || '').trim();
    if (rName) {
      categoryRules.push({ name: rName, guide: rGuide });
      categoryNames.push(rName);
    }
  }

  var aiRulesSource = [];
  if (Array.isArray(rawAiRules)) {
    for (var ra = 0; ra < rawAiRules.length; ra++) {
      var raObj = rawAiRules[ra] || {};
      var raTitle = String(raObj.title || '').trim();
      var raInst = String(raObj.instruction || '').trim();
      if (!raTitle && !raInst) continue;
      aiRulesSource.push({
        title: raTitle || ('Aturan #' + (ra + 1)),
        instruction: raInst,
        enabled: raObj.enabled !== false
      });
    }
  } else {
    try {
      var ssAi = getTargetSpreadsheet_();
      if (ssAi) {
        aiRulesSource = readAiRulesFromSheet_(ssAi);
      }
    } catch (ignoreAiSheetErr) {}
    if (!Array.isArray(aiRulesSource) || aiRulesSource.length === 0) {
      for (var ds = 0; ds < DEFAULT_AI_RULES_SEED_.length; ds++) {
        aiRulesSource.push({
          title: DEFAULT_AI_RULES_SEED_[ds][0],
          instruction: DEFAULT_AI_RULES_SEED_[ds][1],
          enabled: true
        });
      }
    }
  }

  var activeAiRules = [];
  var contextualDateRuleDisabled = false;
  for (var arIdx = 0; arIdx < aiRulesSource.length; arIdx++) {
    var curRule = aiRulesSource[arIdx];
    if (!curRule) continue;
    if (curRule.enabled === false) {
      if (/tanggal\s*kontekstual/i.test(String(curRule.title || ''))) {
        contextualDateRuleDisabled = true;
      }
      continue;
    }
    if (String(curRule.instruction || '').trim()) {
      activeAiRules.push(curRule);
    }
  }

  var refDate = String(rawRefDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDate)) {
    var tzFallback = Session.getScriptTimeZone() || 'Asia/Jakarta';
    try {
      var activeSs = getTargetSpreadsheet_();
      if (activeSs && activeSs.getSpreadsheetTimeZone()) {
        tzFallback = activeSs.getSpreadsheetTimeZone();
      }
    } catch (ignoreTz) {}
    refDate = Utilities.formatDate(new Date(), tzFallback, 'yyyy-MM-dd');
  }
  var yesterdayDate = shiftIsoDateGas_(refDate, -1);

  var rulesLines = [];
  if (categoryRules.length > 0) {
    for (var k = 0; k < categoryRules.length; k++) {
      rulesLines.push((k + 1) + '. "' + categoryRules[k].name + '" — ' + (categoryRules[k].guide || '(umum)'));
    }
  } else {
    rulesLines.push('1. "Lainnya" — pengeluaran umum');
  }

  var sysLines = [
    'Ekstrak catatan transaksi Indonesia ke JSON array "transactions".',
    'FORMAT WAJIB SETIAP OBJEK:',
    '- type: "pengeluaran"|"pemasukan" (default pengeluaran).',
    '- category: untuk pengeluaran pilih PERSIS 1 nama Kolom A tiap transaksi; pemasukan "".',
    '- amount: integer IDR bulat > 0 ("3rb"/"3k"=3000, "10.000"=10000, "1.5jt"=1500000).',
    '- date: YYYY-MM-DD (hari ini = ' + refDate + ', kemarin = ' + yesterdayDate + ').',
    '- description: ringkas, bersih tanpa kata tanggal/nominal.',
    '- note: 1 kalimat alasan pemilihan kategori/jenis transaksi dalam bahasa Indonesia.',
    '- Frasa pengantar/penutup tanggal tanpa nominal (contoh: "Belanja kemarin") BUKAN transaksi.'
  ];
  if (activeAiRules.length > 0) {
    sysLines.push('ATURAN INPUT TRANSAKSI DARI PENGGUNA (WAJIB DIPATUHI):');
    for (var aIdx = 0; aIdx < activeAiRules.length; aIdx++) {
      sysLines.push((aIdx + 1) + '. [' + activeAiRules[aIdx].title + '] ' + activeAiRules[aIdx].instruction);
    }
  }
  var systemInstruction = sysLines.join('\n');

  var userPrompt = [
    'Tanggal: ' + refDate + ' (kemarin: ' + yesterdayDate + ')',
    'Kategori:',
    rulesLines.join('\n'),
    'Teks: ' + cleanText
  ].join('\n');

  var responseSchema = {
    type: 'OBJECT',
    properties: {
      transactions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            type: { type: 'STRING' },
            date: { type: 'STRING' },
            description: { type: 'STRING' },
            category: { type: 'STRING' },
            amount: { type: 'NUMBER' },
            note: { type: 'STRING' }
          },
          required: ['type', 'date', 'description', 'category', 'amount', 'note']
        }
      }
    },
    required: ['transactions']
  };

  var parseCfg = getDynamicParseConfig(cleanText);
  var geminiRes = callFastGeminiJson(
    apiKey,
    systemInstruction,
    [{ role: 'user', parts: [{ text: userPrompt }] }],
    responseSchema,
    parseCfg.maxTokens,
    parseCfg.preferBudgetZero
  );
  if (!geminiRes.ok) {
    return { ok: false, error: geminiRes.error };
  }

  var rawItems = Array.isArray(geminiRes.parsed && geminiRes.parsed.transactions) ? geminiRes.parsed.transactions : [];
  var normalized = [];
  for (var x = 0; x < rawItems.length; x++) {
    var item = normalizeParsedItem(rawItems[x], categoryNames, refDate);
    if (item) normalized.push(item);
  }
  if (!contextualDateRuleDisabled) {
    normalized = applyContextualDatesGuard_(cleanText, normalized, refDate);
  }

  if (normalized.length === 0) {
    return {
      ok: false,
      error: 'Tidak ditemukan nominal transaksi yang valid dari teks tersebut. Contoh: "nasi pecel 15rb".'
    };
  }

  return { ok: true, transactions: normalized, usedApi: geminiRes.usedApi };
}

function handleParseTransactions(body) {
  return jsonOutput(parseTransactionsCore_(body.text, body.categoryRules, body.referenceDate, body.aiRules));
}

function resolveAiParseRulesAndDates_(rawRules, rawRefDate, rawAiRules) {
  var inputRules = Array.isArray(rawRules) ? rawRules : [];
  var categoryRules = [];
  var categoryNames = [];
  for (var i = 0; i < inputRules.length; i++) {
    var rName = String((inputRules[i] && inputRules[i].name) || '').trim();
    var rGuide = String((inputRules[i] && inputRules[i].guide) || '').trim();
    if (rName) {
      categoryRules.push({ name: rName, guide: rGuide });
      categoryNames.push(rName);
    }
  }

  var aiRulesSource = [];
  if (Array.isArray(rawAiRules)) {
    for (var ra = 0; ra < rawAiRules.length; ra++) {
      var raObj = rawAiRules[ra] || {};
      var raTitle = String(raObj.title || '').trim();
      var raInst = String(raObj.instruction || '').trim();
      if (!raTitle && !raInst) continue;
      aiRulesSource.push({
        title: raTitle || ('Aturan #' + (ra + 1)),
        instruction: raInst,
        enabled: raObj.enabled !== false
      });
    }
  } else {
    try {
      var ssAi = getTargetSpreadsheet_();
      if (ssAi) {
        aiRulesSource = readAiRulesFromSheet_(ssAi);
      }
    } catch (ignoreAiSheetErr) {}
    if (!Array.isArray(aiRulesSource) || aiRulesSource.length === 0) {
      for (var ds = 0; ds < DEFAULT_AI_RULES_SEED_.length; ds++) {
        aiRulesSource.push({
          title: DEFAULT_AI_RULES_SEED_[ds][0],
          instruction: DEFAULT_AI_RULES_SEED_[ds][1],
          enabled: true
        });
      }
    }
  }

  var activeAiRules = [];
  var contextualDateRuleDisabled = false;
  for (var arIdx = 0; arIdx < aiRulesSource.length; arIdx++) {
    var curRule = aiRulesSource[arIdx];
    if (!curRule) continue;
    if (curRule.enabled === false) {
      if (/tanggal\s*kontekstual/i.test(String(curRule.title || ''))) {
        contextualDateRuleDisabled = true;
      }
      continue;
    }
    if (String(curRule.instruction || '').trim()) {
      activeAiRules.push(curRule);
    }
  }

  var refDate = String(rawRefDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDate)) {
    var tzFallback = Session.getScriptTimeZone() || 'Asia/Jakarta';
    try {
      var activeSs = getTargetSpreadsheet_();
      if (activeSs && activeSs.getSpreadsheetTimeZone()) {
        tzFallback = activeSs.getSpreadsheetTimeZone();
      }
    } catch (ignoreTz) {}
    refDate = Utilities.formatDate(new Date(), tzFallback, 'yyyy-MM-dd');
  }
  var yesterdayDate = shiftIsoDateGas_(refDate, -1);

  var rulesLines = [];
  if (categoryRules.length > 0) {
    for (var k = 0; k < categoryRules.length; k++) {
      rulesLines.push((k + 1) + '. "' + categoryRules[k].name + '" — ' + (categoryRules[k].guide || '(umum)'));
    }
  } else {
    rulesLines.push('1. "Lainnya" — pengeluaran umum');
  }

  return {
    categoryNames: categoryNames,
    activeAiRules: activeAiRules,
    contextualDateRuleDisabled: contextualDateRuleDisabled,
    refDate: refDate,
    yesterdayDate: yesterdayDate,
    rulesLines: rulesLines
  };
}

function parseMediaTransactionsCore_(opts) {
  if (!hasConfiguredAiKey_()) {
    return {
      ok: false,
      error: getMissingOrDisabledAiError_(getAiProviderConfig_())
    };
  }
  var apiKey = getGeminiApiKey();
  var mediaKind = opts && opts.mediaKind === 'audio' ? 'audio' : 'image';
  var cleanBase64 = String((opts && opts.base64Data) || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  if (!cleanBase64) {
    return {
      ok: false,
      error: mediaKind === 'audio'
        ? 'Rekaman suara kosong atau gagal dibaca.'
        : 'Gambar struk/nota tidak boleh kosong.'
    };
  }
  if (cleanBase64.length > 8500000) {
    return {
      ok: false,
      error: mediaKind === 'audio'
        ? 'Durasi rekaman suara terlalu panjang. Coba rekam maksimal 30-45 detik per kirim.'
        : 'Ukuran foto terlalu besar. Kompres atau pilih foto dengan ukuran lebih kecil.'
    };
  }

  var mimeType = String((opts && opts.mimeType) || '').trim().toLowerCase();
  if (mediaKind === 'image') {
    if (!/^image\/(jpeg|jpg|png|webp|gif|heic|heif)$/i.test(mimeType)) {
      mimeType = 'image/jpeg';
    } else if (mimeType === 'image/jpg') {
      mimeType = 'image/jpeg';
    }
  } else {
    if (!/^audio\/[a-z0-9.+-]+$/i.test(mimeType)) {
      mimeType = 'audio/webm';
    }
  }

  var captionText = String((opts && opts.caption) || '').trim().slice(0, 600);
  var ctx = resolveAiParseRulesAndDates_(opts && opts.categoryRules, opts && opts.referenceDate, opts && opts.aiRules);

  var sysLines = mediaKind === 'image'
    ? [
        'Anda adalah OCR & analis keuangan Indonesia. Baca foto struk/nota/kwitansi/bukti transfer lalu ekstrak ke JSON { transcript, transactions }.',
        'ATURAN BACA STRUK/NOTA:',
        '- transcript: ringkasan singkat teks penting di struk (nama toko/merchant, tanggal struk jika ada, item utama, total bayar).',
        '- Untuk 1 struk belanja dari 1 toko dengan kategori yang sama (misal Indomaret/Alfamart/Resto/Kafe), gabungkan menjadi 1 transaksi dengan amount = GRAND TOTAL / Total Bayar akhir (setelah diskon & pajak, BUKAN uang tunai yang dibayarkan atau kembalian).',
        '- Jika struk berisi item yang jelas berbeda kategori atau catatan tambahan pengguna meminta dipecah, pecah menjadi beberapa transaksi sesuai porsi masing-masing.',
        '- Jika tanggal tertera jelas di struk, gunakan tanggal tersebut format YYYY-MM-DD; jika tidak terbaca jelas, gunakan ' + ctx.refDate + ' (kecuali catatan pengguna menyebut tanggal lain).',
        '- Jika gambar bukan struk atau nominal tidak terbaca sama sekali, kembalikan transactions: [].'
      ]
    : [
        'Anda adalah asisten transkripsi & pencatat keuangan Indonesia. Dengarkan rekaman suara pengguna lalu ekstrak ke JSON { transcript, transactions }.',
        'ATURAN INPUT SUARA:',
        '- transcript: transkripsi persis apa yang diucapkan pengguna dalam bahasa Indonesia yang rapi.',
        '- Ekstrak seluruh transaksi yang disebutkan dari ucapan pengguna ("goban"=50000, "cepek"=100000, "seceng"=1000, "rb"/"ribu"=1000, "jt"/"juta"=1000000).',
        '- Jika audio tidak berisi transaksi/nominal yang jelas, kembalikan transactions: [].'
      ];

  sysLines.push('FORMAT WAJIB SETIAP OBJEK DALAM "transactions":');
  sysLines.push('- type: "pengeluaran"|"pemasukan" (default pengeluaran).');
  sysLines.push('- category: untuk pengeluaran pilih PERSIS 1 nama Kolom A tiap transaksi; pemasukan "".');
  sysLines.push('- amount: integer IDR bulat > 0.');
  sysLines.push('- date: YYYY-MM-DD (hari ini = ' + ctx.refDate + ', kemarin = ' + ctx.yesterdayDate + ').');
  sysLines.push('- description: ringkas & informatif (untuk struk: "Nama Toko - ringkasan item" bila relevan).');
  sysLines.push('- note: 1 kalimat alasan pemilihan kategori/jenis transaksi dalam bahasa Indonesia.');

  if (ctx.activeAiRules.length > 0) {
    sysLines.push('ATURAN INPUT TRANSAKSI DARI PENGGUNA (WAJIB DIPATUHI):');
    for (var aIdx = 0; aIdx < ctx.activeAiRules.length; aIdx++) {
      sysLines.push((aIdx + 1) + '. [' + ctx.activeAiRules[aIdx].title + '] ' + ctx.activeAiRules[aIdx].instruction);
    }
  }

  var promptLines = [
    'Tanggal hari ini: ' + ctx.refDate + ' (kemarin: ' + ctx.yesterdayDate + ')',
    'Daftar Kategori Pengeluaran:',
    ctx.rulesLines.join('\n')
  ];
  if (captionText) {
    promptLines.push('Catatan tambahan pengguna: ' + captionText);
  }
  promptLines.push(
    mediaKind === 'image'
      ? 'Tolong baca foto struk/nota terlampir dan ekstrak transaksinya.'
      : 'Tolong dengarkan rekaman suara terlampir, tulis transkripnya, dan ekstrak transaksinya.'
  );

  var responseSchema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING' },
      transactions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            type: { type: 'STRING' },
            date: { type: 'STRING' },
            description: { type: 'STRING' },
            category: { type: 'STRING' },
            amount: { type: 'NUMBER' },
            note: { type: 'STRING' }
          },
          required: ['type', 'date', 'description', 'category', 'amount', 'note']
        }
      }
    },
    required: ['transactions']
  };

  var geminiRes = callFastGeminiJson(
    apiKey,
    sysLines.join('\n'),
    [
      {
        role: 'user',
        parts: [
          { text: promptLines.join('\n\n') },
          {
            inlineData: {
              mimeType: mimeType,
              data: cleanBase64
            }
          }
        ]
      }
    ],
    responseSchema,
    2048,
    false
  );

  if (!geminiRes.ok) {
    return { ok: false, error: geminiRes.error };
  }

  var parsedObj = geminiRes.parsed || {};
  var rawItems = Array.isArray(parsedObj.transactions) ? parsedObj.transactions : [];
  var normalized = [];
  for (var x = 0; x < rawItems.length; x++) {
    var item = normalizeParsedItem(rawItems[x], ctx.categoryNames, ctx.refDate);
    if (item) normalized.push(item);
  }

  var transcriptText = String(parsedObj.transcript || '').trim();
  if (!ctx.contextualDateRuleDisabled && mediaKind === 'audio' && (transcriptText || captionText)) {
    normalized = applyContextualDatesGuard_(
      [transcriptText, captionText].filter(Boolean).join(', '),
      normalized,
      ctx.refDate
    );
  }

  if (normalized.length === 0) {
    return {
      ok: false,
      transcript: transcriptText,
      error: mediaKind === 'image'
        ? 'Tidak ditemukan nominal atau detail transaksi yang jelas dari foto struk tersebut. Pastikan foto terang dan tidak blur.'
        : 'Tidak ditemukan catatan transaksi yang jelas dari rekaman suara tersebut. Coba ucapkan nominal dan itemnya dengan jelas.'
    };
  }

  return {
    ok: true,
    transactions: normalized,
    transcript: transcriptText,
    usedApi: geminiRes.usedApi
  };
}

function handleParseReceiptImage(body) {
  return jsonOutput(parseMediaTransactionsCore_({
    mediaKind: 'image',
    base64Data: body.imageBase64,
    mimeType: body.imageMimeType,
    caption: body.text || body.caption || '',
    categoryRules: body.categoryRules,
    referenceDate: body.referenceDate,
    aiRules: body.aiRules
  }));
}

function handleParseAudioTransactions(body) {
  return jsonOutput(parseMediaTransactionsCore_({
    mediaKind: 'audio',
    base64Data: body.audioBase64,
    mimeType: body.audioMimeType,
    caption: body.text || body.caption || '',
    categoryRules: body.categoryRules,
    referenceDate: body.referenceDate,
    aiRules: body.aiRules
  }));
}

function sanitizeHexColor_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  var shortM = s.match(/^#([0-9a-fA-F]{3})$/);
  if (shortM) {
    var p = shortM[1].split('');
    return ('#' + p[0] + p[0] + p[1] + p[1] + p[2] + p[2]).toUpperCase();
  }
  return '';
}

function handleCustomizeAppearance_(body) {
  if (!hasConfiguredAiKey_()) {
    return jsonOutput({
      ok: false,
      error: getMissingOrDisabledAiError_(getAiProviderConfig_())
    });
  }
  var apiKey = getGeminiApiKey();

  var prompt = String(body.prompt || '').trim().slice(0, 1000);
  if (!prompt) {
    return jsonOutput({ ok: false, error: 'Tulis permintaan perubahan tampilan terlebih dahulu.' });
  }

  var curr = body.currentSettings && typeof body.currentSettings === 'object' ? body.currentSettings : {};
  var rawHist = Array.isArray(body.history) ? body.history : [];
  var historyLines = [];
  for (var h = Math.max(0, rawHist.length - 4); h < rawHist.length; h++) {
    var hItem = rawHist[h] || {};
    var roleLbl = hItem.role === 'model' ? 'AI' : 'Pengguna';
    var txtLbl = String(hItem.text || '').trim().slice(0, 200);
    if (txtLbl) historyLines.push(roleLbl + ': ' + txtLbl);
  }

  var systemInstruction = [
    'Anda adalah desainer UI profesional untuk aplikasi web keuangan Indonesia "BukuKas Sheets".',
    'Tugas Anda menerjemahkan permintaan pengguna menjadi perubahan tema tampilan pada JSON "patch" sekaligus membalas dengan ramah dalam bahasa Indonesia.',
    'Skema JSON output wajib: { reply: string, resetToDefault: boolean, patch: object }.',
    'Properti opsional dalam "patch" (isi HANYA yang relevan diubah sesuai permintaan, atau "" untuk menghapus custom hex ke preset):',
    '- appName: string (judul aplikasi, maks 40 karakter)',
    '- brandIcon: salah satu dari "wallet", "piggy", "store", "trending", "landmark", "sheet"',
    '- accentKey: salah satu dari "navy", "emerald", "indigo", "amber", "slate"',
    '- customAccentHex: warna aksen utama format "#RRGGBB" (atau "" untuk kembali ke preset)',
    '- surfaceKey: salah satu dari "crisp", "warm", "mint"',
    '- customPageBgHex: warna latar halaman "#RRGGBB" (atau "")',
    '- customCardBgHex: warna latar kartu/tabel "#RRGGBB" (atau "")',
    '- customBorderHex: warna garis tepi kartu "#RRGGBB" (atau "")',
    '- customTextHex: warna teks utama "#RRGGBB" (atau "")',
    '- cardRadius: salah satu dari "sharp", "rounded", "soft", "pill"',
    '- fontStyle: salah satu dari "default", "modern", "mono", "serif"',
    '- density: salah satu dari "comfortable", "compact"',
    '- showKpiCards: boolean (tampilkan/sembunyikan 4 kotak ringkasan saldo)',
    '- showCharts: boolean (tampilkan/sembunyikan grafik)',
    'ATURAN KONTRAS WAJIB: Pastikan teks SELALU sangat terbaca! Jika memilih latar gelap (mode gelap / dark / malam), wajib set customPageBgHex gelap (mis. #0F172A), customCardBgHex agak terang sedikit (#1E293B), customBorderHex (#334155), dan customTextHex terang (#F8FAFC). Jika kembali ke mode terang/pastel/minimalis, set customTextHex ke "#0F172A" atau "" agar teks tidak pudar.',
    'Jika pengguna meminta "reset", "kembali ke awal", atau "bawaan", set resetToDefault: true dan patch: {}.'
  ].join('\n');

  var userMsg = [
    'Pengaturan aktif saat ini: ' + JSON.stringify({
      appName: curr.appName || 'BukuKas Sheets',
      brandIcon: curr.brandIcon || 'wallet',
      accentKey: curr.accentKey || 'navy',
      customAccentHex: curr.customAccentHex || '',
      surfaceKey: curr.surfaceKey || 'crisp',
      customPageBgHex: curr.customPageBgHex || '',
      customCardBgHex: curr.customCardBgHex || '',
      customBorderHex: curr.customBorderHex || '',
      customTextHex: curr.customTextHex || '',
      cardRadius: curr.cardRadius || 'rounded',
      fontStyle: curr.fontStyle || 'default',
      density: curr.density || 'comfortable',
      showKpiCards: curr.showKpiCards !== false,
      showCharts: curr.showCharts !== false
    }),
    historyLines.length > 0 ? 'Riwayat percakapan singkat:\n' + historyLines.join('\n') : '',
    'Permintaan terbaru pengguna: ' + prompt
  ].filter(Boolean).join('\n\n');

  var responseSchema = {
    type: 'OBJECT',
    properties: {
      reply: { type: 'STRING' },
      resetToDefault: { type: 'BOOLEAN' },
      patch: {
        type: 'OBJECT',
        properties: {
          appName: { type: 'STRING' },
          brandIcon: { type: 'STRING' },
          accentKey: { type: 'STRING' },
          customAccentHex: { type: 'STRING' },
          surfaceKey: { type: 'STRING' },
          customPageBgHex: { type: 'STRING' },
          customCardBgHex: { type: 'STRING' },
          customBorderHex: { type: 'STRING' },
          customTextHex: { type: 'STRING' },
          cardRadius: { type: 'STRING' },
          fontStyle: { type: 'STRING' },
          density: { type: 'STRING' },
          showKpiCards: { type: 'BOOLEAN' },
          showCharts: { type: 'BOOLEAN' }
        }
      }
    },
    required: ['reply', 'resetToDefault', 'patch']
  };

  var geminiRes = callFastGeminiJson(
    apiKey,
    systemInstruction,
    [{ role: 'user', parts: [{ text: userMsg }] }],
    responseSchema,
    700,
    true
  );

  if (!geminiRes.ok) {
    return jsonOutput({ ok: false, error: geminiRes.error });
  }

  var parsed = geminiRes.parsed || {};
  var rawPatch = parsed.patch && typeof parsed.patch === 'object' ? parsed.patch : {};
  var safePatch = {};

  if (typeof rawPatch.appName === 'string' && rawPatch.appName.trim()) {
    safePatch.appName = rawPatch.appName.trim().slice(0, 40);
  }
  if (['wallet', 'piggy', 'store', 'trending', 'landmark', 'sheet'].indexOf(rawPatch.brandIcon) !== -1) {
    safePatch.brandIcon = rawPatch.brandIcon;
  }
  if (['navy', 'emerald', 'indigo', 'amber', 'slate'].indexOf(rawPatch.accentKey) !== -1) {
    safePatch.accentKey = rawPatch.accentKey;
  }
  if (typeof rawPatch.customAccentHex === 'string') {
    safePatch.customAccentHex = sanitizeHexColor_(rawPatch.customAccentHex);
  }
  if (['crisp', 'warm', 'mint'].indexOf(rawPatch.surfaceKey) !== -1) {
    safePatch.surfaceKey = rawPatch.surfaceKey;
  }
  if (typeof rawPatch.customPageBgHex === 'string') {
    safePatch.customPageBgHex = sanitizeHexColor_(rawPatch.customPageBgHex);
  }
  if (typeof rawPatch.customCardBgHex === 'string') {
    safePatch.customCardBgHex = sanitizeHexColor_(rawPatch.customCardBgHex);
  }
  if (typeof rawPatch.customBorderHex === 'string') {
    safePatch.customBorderHex = sanitizeHexColor_(rawPatch.customBorderHex);
  }
  if (typeof rawPatch.customTextHex === 'string') {
    safePatch.customTextHex = sanitizeHexColor_(rawPatch.customTextHex);
  }
  if (['sharp', 'rounded', 'soft', 'pill'].indexOf(rawPatch.cardRadius) !== -1) {
    safePatch.cardRadius = rawPatch.cardRadius;
  }
  if (['default', 'modern', 'mono', 'serif'].indexOf(rawPatch.fontStyle) !== -1) {
    safePatch.fontStyle = rawPatch.fontStyle;
  }
  if (rawPatch.density === 'comfortable' || rawPatch.density === 'compact') {
    safePatch.density = rawPatch.density;
  }
  if (typeof rawPatch.showKpiCards === 'boolean') {
    safePatch.showKpiCards = rawPatch.showKpiCards;
  }
  if (typeof rawPatch.showCharts === 'boolean') {
    safePatch.showCharts = rawPatch.showCharts;
  }

  return jsonOutput({
    ok: true,
    reply: String(parsed.reply || 'Tampilan berhasil disesuaikan sesuai permintaan Anda.').trim(),
    resetToDefault: Boolean(parsed.resetToDefault),
    patch: safePatch,
    usedApi: geminiRes.usedApi || ''
  });
}

function cleanSourceModelLabel_(val) {
  return String(val || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120);
}

function formatWebAppendSource_(sourceApi) {
  var clean = cleanSourceModelLabel_(sourceApi);
  var devTag = _currentWebDeviceLabel ? ' [' + _currentWebDeviceLabel + ']' : '';
  return clean
    ? 'Berhasil · Web App' + devTag + ' · AI: ' + clean
    : 'Berhasil · Web App' + devTag + ' (Input Manual)';
}

function formatChannelAiSource_(channelName, usedApi) {
  var clean = cleanSourceModelLabel_(usedApi);
  return clean ? 'Berhasil · ' + channelName + ' · AI: ' + clean : 'Berhasil · ' + channelName;
}

function appendTransactionsToSheet_(ss, sheetTitle, rows, isExpense, statusSource) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  var sheet = findSheet(ss, sheetTitle);
  if (!sheet) {
    ensureRequiredSheetsAndColumns_(ss);
    sheet = findSheet(ss, sheetTitle);
  }
  if (!sheet) {
    throw new Error('Sheet tidak ditemukan: ' + sheetTitle);
  }
  var colA = sheet.getRange(1, 1, sheet.getMaxRows(), 1).getValues();
  var lastRow = 1;
  for (var i = colA.length - 1; i >= 0; i--) {
    if (String(colA[i][0]).trim() !== '') { lastRow = i + 1; break; }
  }
  var values = rows.map(function(r) {
    return parseRowValues(Array.isArray(r) ? r : [], isExpense);
  });
  sheet.getRange(lastRow + 1, 1, values.length, values[0].length).setValues(values);

  var appendLogs = [];
  var logSource = statusSource || 'Berhasil · Web App (Input Manual)';
  for (var aIdx = rows.length - 1; aIdx >= 0; aIdx--) {
    var rawAppend = Array.isArray(rows[aIdx]) ? rows[aIdx] : [];
    var appDate = normalizeLogDate(rawAppend[0]) || String(rawAppend[0] || '').trim();
    var appDesc = String(rawAppend[1] || '').trim();
    var appCat = isExpense ? String(rawAppend[2] || '').trim() : '';
    var appAmt = Math.round(Number(rawAppend[isExpense ? 3 : 2]) || 0);
    var insertedRowNum = lastRow + 1 + aIdx;
    appendLogs.push({
      action: 'Tambah Transaksi',
      sheetTarget: sheet.getName(),
      rowTarget: 'Baris ' + insertedRowNum,
      previousData: '(data baru)',
      newData: formatTxLogSnapshot(isExpense, appDate, appDesc, appCat, appAmt),
      summary: 'Menambah transaksi ' + (isExpense ? 'pengeluaran' : 'pemasukan') + ' (' + (appDesc || 'Tanpa keterangan') + ' · ' + formatLogCurrency(appAmt) + ')',
      statusSource: logSource
    });
  }
  appendLogDataEntries(ss, appendLogs);
  return values.length;
}

// ==================== INTEGRASI BOT TELEGRAM (DENGAN PRATINJAU) ====================

function getTelegramBotToken_() {
  var token = getScriptPropsMap()['TELEGRAM_BOT_TOKEN'];
  return token ? String(token).trim() : '';
}

function getAllowedTelegramChatIds_() {
  var raw = String(getScriptPropsMap()['TELEGRAM_ALLOWED_CHAT_ID'] || '').trim();
  if (!raw) return [];
  var parts = raw.split(/[\s,;]+/);
  var ids = [];
  for (var i = 0; i < parts.length; i++) {
    var cleaned = String(parts[i] || '').trim();
    if (cleaned) ids.push(cleaned);
  }
  return ids;
}

function isTelegramChatAuthorized_(chatId) {
  var allowed = getAllowedTelegramChatIds_();
  var target = String(chatId || '').trim();
  if (!target || allowed.length === 0) return false;
  for (var i = 0; i < allowed.length; i++) {
    if (constantTimeEqual(allowed[i], target)) return true;
  }
  return false;
}

function getTelegramWebhookSecret_() {
  var s = getScriptPropsMap()['TELEGRAM_WEBHOOK_SECRET'];
  return s ? String(s).trim() : '';
}

function escapeTelegramHtml_(val) {
  return String(val === undefined || val === null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function callTelegramApi_(botToken, method, payload) {
  var url = 'https://api.telegram.org/bot' + botToken + '/' + method;
  try {
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload || {}),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    var text = res.getContentText();
    var parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (ignoreJson) {}
    if (code >= 200 && code < 300 && parsed && parsed.ok) {
      return { ok: true, result: parsed.result };
    }
    return {
      ok: false,
      error: (parsed && parsed.description) || ('Telegram API HTTP ' + code)
    };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Telegram error') };
  }
}

function sendTelegramMessage_(botToken, chatId, htmlText, replyMarkup, disableNotification) {
  var payload = {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    disable_notification: disableNotification === true
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return callTelegramApi_(botToken, 'sendMessage', payload);
}

function editTelegramMessage_(botToken, chatId, messageId, htmlText, replyMarkup) {
  var payload = {
    chat_id: chatId,
    message_id: messageId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return callTelegramApi_(botToken, 'editMessageText', payload);
}

var DUPLICATE_DATE_WINDOW_DAYS_ = 3;

var DUPLICATE_FILLER_WORDS_ = {
  beli: true, bayar: true, buat: true, untuk: true, ke: true, dari: true,
  di: true, pada: true, dan: true, atau: true, yang: true, yg: true,
  sama: true, dengan: true, jajan: true, makan: true, minum: true,
  tf: true, transfer: true, kirim: true, isi: true, nya: true,
  hari: true, ini: true, tadi: true, kemarin: true, via: true,
  pakai: true, pake: true
};

function normalizeDupText_(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDupCoreTokens_(normalized) {
  if (!normalized) return [];
  var parts = normalized.split(' ');
  var all = [];
  var core = [];
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i];
    if (w.length < 2) continue;
    all.push(w);
    if (!DUPLICATE_FILLER_WORDS_[w]) core.push(w);
  }
  return core.length > 0 ? core : all;
}

function levenshteinDistGas_(a, b) {
  if (a === b) return 0;
  var la = a.length;
  var lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  var prev = new Array(lb + 1);
  var curr = new Array(lb + 1);
  for (var j = 0; j <= lb; j++) prev[j] = j;
  for (var i = 1; i <= la; i++) {
    curr[0] = i;
    var ca = a.charCodeAt(i - 1);
    for (var k = 1; k <= lb; k++) {
      var cost = ca === b.charCodeAt(k - 1) ? 0 : 1;
      var del = prev[k] + 1;
      var ins = curr[k - 1] + 1;
      var sub = prev[k - 1] + cost;
      curr[k] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
    }
    var tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function areDupTokensSimilar_(a, b) {
  if (a === b) return true;
  var maxLen = a.length > b.length ? a.length : b.length;
  var minLen = a.length < b.length ? a.length : b.length;
  if (minLen >= 4 && (a.indexOf(b) !== -1 || b.indexOf(a) !== -1)) return true;
  if (maxLen < 4) return false;
  var allowedDist = maxLen >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > allowedDist) return false;
  return levenshteinDistGas_(a, b) <= allowedDist;
}

function computeDupDescriptionSimilarity_(descA, descB) {
  var normA = normalizeDupText_(descA);
  var normB = normalizeDupText_(descB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  var coreA = getDupCoreTokens_(normA);
  var coreB = getDupCoreTokens_(normB);
  var sortedA = coreA.slice().sort().join(' ');
  var sortedB = coreB.slice().sort().join(' ');
  if (sortedA && sortedA === sortedB) return 0.98;

  var score = 0;
  var maxStrLen = normA.length > normB.length ? normA.length : normB.length;
  if (maxStrLen > 0) {
    var dist = levenshteinDistGas_(normA, normB);
    var levScore = 1 - dist / maxStrLen;
    if (levScore > score) score = levScore;
  }

  var minStrLen = normA.length < normB.length ? normA.length : normB.length;
  if (minStrLen >= 4 && (normA.indexOf(normB) !== -1 || normB.indexOf(normA) !== -1)) {
    if (0.86 > score) score = 0.86;
  }

  if (coreA.length > 0 && coreB.length > 0) {
    var usedB = new Array(coreB.length);
    var matched = 0;
    for (var i = 0; i < coreA.length; i++) {
      var foundIdx = -1;
      for (var j = 0; j < coreB.length; j++) {
        if (usedB[j]) continue;
        if (areDupTokensSimilar_(coreA[i], coreB[j])) {
          foundIdx = j;
          break;
        }
      }
      if (foundIdx >= 0) {
        usedB[foundIdx] = true;
        matched += 1;
      }
    }
    if (matched > 0) {
      var union = coreA.length + coreB.length - matched;
      var jaccard = union > 0 ? matched / union : 0;
      var minTokLen = coreA.length < coreB.length ? coreA.length : coreB.length;
      var containment = minTokLen > 0 ? matched / minTokLen : 0;
      var contWeighted = minTokLen >= 2 ? containment * 0.85 : containment * 0.72;
      var blended = jaccard > contWeighted ? jaccard : contWeighted;
      if (blended > score) score = blended;
    }
  }

  if (score > 1) return 1;
  if (score < 0) return 0;
  return score;
}

function parseIsoDateToUtcDayGas_(iso) {
  var s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  var parts = s.split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]);
  var d = Number(parts[2]);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function evaluateDupCandidateGas_(dType, dAmt, dDay, dDesc, cType, cAmt, cDate, cDesc) {
  if (dType !== cType) return null;
  if (!isFinite(dAmt) || !isFinite(cAmt) || dAmt <= 0 || cAmt <= 0) return null;
  if (Math.round(dAmt) !== Math.round(cAmt)) return null;

  var cDay = parseIsoDateToUtcDayGas_(cDate);
  if (cDay === null) return null;

  var dayDiff = Math.abs(dDay - cDay);
  if (dayDiff > DUPLICATE_DATE_WINDOW_DAYS_) return null;

  var normD = normalizeDupText_(dDesc);
  var normC = normalizeDupText_(cDesc);

  if (!normD && !normC) {
    if (dayDiff === 0) {
      return {
        conf: 'medium',
        sim: 0.6,
        dayDiff: dayDiff,
        reason: 'tanggal, jenis & nominal sama'
      };
    }
    return null;
  }

  if (!normD || !normC) return null;

  var sim = computeDupDescriptionSimilarity_(normD, normC);
  var isHigh =
    (dayDiff === 0 && sim >= 0.72) ||
    (dayDiff <= 1 && sim >= 0.85) ||
    (dayDiff <= DUPLICATE_DATE_WINDOW_DAYS_ && sim >= 0.95);
  var isMedium =
    (dayDiff === 0 && sim >= 0.45) ||
    (dayDiff <= DUPLICATE_DATE_WINDOW_DAYS_ && sim >= 0.55);

  if (!isHigh && !isMedium) return null;

  var dayLabel = dayDiff === 0 ? 'tanggal sama' : ('selisih ' + dayDiff + ' hari');
  var reason = sim >= 0.95
    ? ('nominal & keterangan sama, ' + dayLabel)
    : ('mirip ' + Math.round(sim * 100) + '%, ' + dayLabel);

  return {
    conf: isHigh ? 'high' : 'medium',
    sim: sim,
    dayDiff: dayDiff,
    reason: reason
  };
}

function annotateTelegramDraftDuplicates_(ss, items) {
  if (!items || !items.length) return;
  var existing = [];
  if (ss) {
    try {
      existing = readAllTelegramTxRows_(ss);
    } catch (errReadDup) {
      existing = [];
    }
  }

  for (var i = 0; i < items.length; i++) {
    var d = items[i];
    var dType = d.type === 'pemasukan' ? 'pemasukan' : 'pengeluaran';
    var dAmt = Number(d.amount) || 0;
    var dDay = parseIsoDateToUtcDayGas_(d.date);
    var matches = [];

    if (dAmt > 0 && dDay !== null) {
      for (var e = 0; e < existing.length; e++) {
        var tx = existing[e];
        var txType = tx.kind === 'I' ? 'pemasukan' : 'pengeluaran';
        var ev = evaluateDupCandidateGas_(dType, dAmt, dDay, d.description, txType, Number(tx.amt) || 0, tx.dateIso, tx.desc);
        if (!ev) continue;
        matches.push({
          src: 'existing',
          conf: ev.conf,
          sim: ev.sim,
          dayDiff: ev.dayDiff,
          date: tx.dateIso,
          cat: tx.cat || '',
          amt: Number(tx.amt) || 0,
          desc: String(tx.desc || '').slice(0, 60),
          reason: ev.reason
        });
      }

      for (var j = 0; j < items.length; j++) {
        if (j === i) continue;
        var o = items[j];
        var oType = o.type === 'pemasukan' ? 'pemasukan' : 'pengeluaran';
        var ev2 = evaluateDupCandidateGas_(dType, dAmt, dDay, d.description, oType, Number(o.amount) || 0, o.date, o.description);
        if (!ev2) continue;
        matches.push({
          src: 'draft',
          conf: ev2.conf,
          sim: ev2.sim,
          dayDiff: ev2.dayDiff,
          date: o.date,
          cat: o.category || '',
          amt: Number(o.amount) || 0,
          desc: String(o.description || '').slice(0, 60),
          idx: j,
          reason: ev2.reason + ' · item #' + (j + 1) + ' di pratinjau'
        });
      }
    }

    matches.sort(function(a, b) {
      if (a.conf !== b.conf) return a.conf === 'high' ? -1 : 1;
      if (a.dayDiff !== b.dayDiff) return a.dayDiff - b.dayDiff;
      if (b.sim !== a.sim) return b.sim - a.sim;
      return a.src === 'existing' ? -1 : 1;
    });

    if (matches.length > 0) {
      d.dupMatches = matches.slice(0, 2);
      d.dupTotal = matches.length;
    } else {
      delete d.dupMatches;
      delete d.dupTotal;
    }
  }
}

var FOOD_CATEGORY_PATTERN_ = /\b(makan|makanan|minum|minuman|kuliner|jajan|jajanan|snack|cemilan|camilan|kopi|coffee|cafe|kafe|resto|restoran|warung|warteg|f&b|fnb|food|drink|beverage|sarapan|makan siang|makan malam|lunch|dinner|breakfast|bakery|roti|dessert|katering|catering)\b/i;

var FOOD_DESC_PATTERN_ = /\b(?:makan|makanan|minum|minuman|nasi|mie|mi|bakso|soto|sate|ayam|ikan|bebek|daging|burger|pizza|pasta|ramen|sushi|seblak|pempek|siomay|batagor|cilok|gorengan|martabak|bubur|lontong|ketoprak|gado|pecel|rawon|rendang|gudeg|warteg|padang|geprek|penyet|rica|katsu|dimsum|kopi|coffee|latte|espresso|americano|cappuccino|teh|tea|matcha|boba|susu|milk|jus|juice|es\s+[a-z]{3,}|wedang|jamu|air\s+mineral|mineral|roti|kue|cake|donat|donut|pastry|croissant|biscuit|biskuit|snack|cemilan|camilan|jajan|bakpao|pisang|keripik|coklat|cokelat|permen|dessert|es\s+krim|ice\s+cream|gelato|pudding|puding|salad|sup|soup|sarapan|lunch|dinner|breakfast|brunch|cafe|kafe|resto|warung|angkr[i]?ngan|kantin|kedai|bakery|kuliner|mixue|kopken|janji\s*jiwa|fore|starbucks|kfc|mcd|hokben|richeese|solaria|gacoan|marugame|chatime|haus)(?:nya|ku|mu)?\b/i;

var DINING_ALREADY_SPECIFIED_PATTERN_ = /\b(makan\s*di\s*tempat|dine\s*-?\s*in|bungkus|bawa\s*pulang|take\s*-?\s*away|go\s*-?\s*food|grab\s*-?\s*food|shopee\s*-?\s*food|deliver(y|i)|pesan\s*antar|ojol|pantry|dapur|masak\s*sendiri|sembako|beras|telur|minyak\s*goreng|gula|garam|bumbu|sayur|buah\s*pasar|belanja\s*bulanan|groceries|supermarket|indomaret|alfamart)\b/i;

var NON_DINING_EXPENSE_PATTERN_ = /\b(galon|aqua\s*galon|gas\s*elpiji|lpg|tabung\s*gas|listrik|token|pulsa|kuota|internet|wifi|parkir|bensin|pertalite|pertamax|solar|tol|ojek|grab\s*bike|go\s*ride|go\s*car|grab\s*car|sabun|shampo|shampoo|detergen|deterjen|pasta\s*gigi|sikat\s*gigi|tisu|tissue)\b/i;

var DINE_IN_CATEGORY_PATTERN_ = /(makan\s*di\s*tempat|dine\s*-?\s*in|di\s*tempat|ditempat)/i;

var TAKEAWAY_CATEGORY_PATTERN_ = /(bungkus|take\s*-?\s*away|take\s*-?\s*out|bawa\s*pulang|dibungkus|to\s*-?\s*go)/i;

function needsDiningModePromptGas_(item) {
  if (!item || item.type === 'pemasukan') return false;
  var desc = String(item.description || '').trim();
  var cat = String(item.category || '').trim();
  if (!desc && !cat) return false;
  if (DINING_ALREADY_SPECIFIED_PATTERN_.test(desc)) return false;
  if (desc && NON_DINING_EXPENSE_PATTERN_.test(desc)) return false;
  if (cat && FOOD_CATEGORY_PATTERN_.test(cat)) return true;
  if (cat && (DINE_IN_CATEGORY_PATTERN_.test(cat) || TAKEAWAY_CATEGORY_PATTERN_.test(cat))) return true;
  if (desc && FOOD_DESC_PATTERN_.test(desc)) return true;
  return /\bmakan\b|\bminum\b/i.test(cat + ' ' + desc);
}

function findDiningModeCategoryGas_(modeCode, rules) {
  if (!rules || !rules.length) return null;
  var targetPattern = modeCode === 'm' ? DINE_IN_CATEGORY_PATTERN_ : TAKEAWAY_CATEGORY_PATTERN_;
  var oppositePattern = modeCode === 'm' ? TAKEAWAY_CATEGORY_PATTERN_ : DINE_IN_CATEGORY_PATTERN_;
  var nameMatches = [];
  for (var i = 0; i < rules.length; i++) {
    var name = String((rules[i] && rules[i].name) || '').trim();
    if (name && targetPattern.test(name) && !oppositePattern.test(name)) {
      nameMatches.push(name);
    }
  }
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    nameMatches.sort(function(a, b) { return a.length - b.length; });
    return nameMatches[0];
  }
  for (var j = 0; j < rules.length; j++) {
    var guide = String((rules[j] && rules[j].guide) || '').trim();
    if (guide && targetPattern.test(guide) && !oppositePattern.test(guide)) {
      return String(rules[j].name || '').trim() || null;
    }
  }
  return null;
}

function detectDiningModeFromDescriptionGas_(desc) {
  var s = String(desc || '').trim();
  if (!s) return null;
  if (/\(\s*(makan\s*di\s*tempat|dine\s*-?\s*in)\s*\)/i.test(s)) return 'm';
  if (/\(\s*(bungkus|take\s*-?\s*away)\s*\)/i.test(s)) return 'b';
  return null;
}

function isDiningModeControllableGas_(item) {
  if (!item || item.type === 'pemasukan') return false;
  if (detectDiningModeFromDescriptionGas_(item.description) !== null) return true;
  return needsDiningModePromptGas_(item);
}

function applyDiningModeToDescriptionGas_(desc, modeCode) {
  var clean = String(desc || '')
    .replace(/\s*\((makan\s*di\s*tempat|bungkus|dine\s*-?\s*in|take\s*-?\s*away)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  var tag = modeCode === 'm' ? '(Makan di tempat)' : '(Bungkus)';
  return clean ? (clean + ' ' + tag) : tag;
}

function buildTelegramPreviewMessage_(items, usedApi) {
  var expTotal = 0;
  var incTotal = 0;
  var expCount = 0;
  var incCount = 0;
  var pendingLearnCount = 0;
  var dupItemCount = 0;
  var diningPromptCount = 0;
  var lines = ['📋 <b>Pratinjau Transaksi</b>', ''];

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var isInc = item.type === 'pemasukan';
    if (isInc) {
      incTotal += item.amount;
      incCount += 1;
    } else {
      expTotal += item.amount;
      expCount += 1;
    }
    var badge = isInc ? '🟢 Pemasukan' : '🔴 Pengeluaran';
    var entryLines = [
      '<b>' + (i + 1) + '. ' + escapeTelegramHtml_(item.description) + '</b>',
      '   ' + badge + ' · <b>' + escapeTelegramHtml_(formatLogCurrency(item.amount)) + '</b>',
      '   📅 ' + escapeTelegramHtml_(item.date) + (isInc ? '' : ' · 🏷 ' + escapeTelegramHtml_(item.category || 'Lainnya'))
    ];
    if (item.dupMatches && item.dupMatches.length > 0) {
      dupItemCount += 1;
      var topMatch = item.dupMatches[0];
      var warnTitle = topMatch.conf === 'high' ? 'Kemungkinan Duplikat' : 'Mirip';
      var matchLabel = topMatch.src === 'draft'
        ? ('item #' + ((topMatch.idx || 0) + 1) + ' di pratinjau ini')
        : (topMatch.date + (topMatch.cat ? ' · ' + topMatch.cat : ''));
      entryLines.push(
        '   ⚠️ <b>' + warnTitle + ' (±' + DUPLICATE_DATE_WINDOW_DAYS_ + ' hr):</b> ' +
        escapeTelegramHtml_(matchLabel) + ' · ' +
        escapeTelegramHtml_(formatLogCurrency(topMatch.amt)) +
        (topMatch.desc ? ' · "' + escapeTelegramHtml_(topMatch.desc) + '"' : '')
      );
      if ((item.dupTotal || item.dupMatches.length) > 1) {
        entryLines.push('      <i>(' + escapeTelegramHtml_(topMatch.reason) + ', +' + ((item.dupTotal || item.dupMatches.length) - 1) + ' lainnya)</i>');
      } else {
        entryLines.push('      <i>(' + escapeTelegramHtml_(topMatch.reason) + ')</i>');
      }
    }
    if (needsDiningModePromptGas_(item)) {
      diningPromptCount += 1;
      entryLines.push('   🍽 <i>Makan di tempat atau bungkus? Ketuk pilihan di bawah.</i>');
    }
    if (!isInc && item.pendingLearnKeyword && item.category) {
      pendingLearnCount += 1;
      entryLines.push(
        '   🧠 <i>Otomatis tambah ke keterangan "' + escapeTelegramHtml_(item.category) + '": <code>' + escapeTelegramHtml_(item.pendingLearnKeyword) + '</code></i>'
      );
    }
    var block = entryLines.join('\n');
    if (lines.join('\n').length + block.length > 3300) {
      lines.push('<i>...dan ' + (items.length - i) + ' item lainnya (tetap ikut tersimpan)</i>');
      break;
    }
    lines.push(block);
  }

  lines.push('');
  lines.push('<b>Ringkasan (' + items.length + ' transaksi):</b>');
  if (expCount > 0) {
    lines.push('• Pengeluaran (' + expCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(expTotal)) + '</b>');
  }
  if (incCount > 0) {
    lines.push('• Pemasukan (' + incCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(incTotal)) + '</b>');
  }
  if (dupItemCount > 0) {
    lines.push('⚠️ <b>' + dupItemCount + ' transaksi terdeteksi mirip/duplikat (±' + DUPLICATE_DATE_WINDOW_DAYS_ + ' hari).</b> Ketuk <b>Edit</b> untuk menghapus jika dobel, atau lanjut <b>Simpan</b> jika berbeda.');
  }
  if (diningPromptCount > 0) {
    lines.push('🍽 <b>' + diningPromptCount + ' transaksi makanan/minuman</b> belum ada keterangan <i>Makan di tempat</i> atau <i>Bungkus</i>.');
  }
  if (pendingLearnCount > 0) {
    lines.push('🏷 Kata kunci baru di atas akan otomatis disimpan ke keterangan kategori saat Anda ketuk <b>Simpan</b>.');
  }
  if (usedApi) {
    lines.push('🤖 Model AI: <i>' + escapeTelegramHtml_(usedApi) + '</i>');
  }
  lines.push('');
  lines.push('<i>Periksa pratinjau di atas sebelum disimpan ke Google Sheets (berlaku 15 menit).</i>');
  return lines.join('\n');
}

function buildTelegramSavedMessage_(items, learnedUpdates) {
  var expTotal = 0;
  var incTotal = 0;
  var lines = ['✅ <b>Tersimpan ke Google Sheets</b>', ''];

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var isInc = item.type === 'pemasukan';
    if (isInc) incTotal += item.amount;
    else expTotal += item.amount;

    var block = (i + 1) + '. <b>' + escapeTelegramHtml_(item.description) + '</b> — ' +
      escapeTelegramHtml_(formatLogCurrency(item.amount)) +
      (isInc ? ' (Pemasukan)' : ' [' + escapeTelegramHtml_(item.category || 'Lainnya') + ']');
    if (lines.join('\n').length + block.length > 3500) {
      lines.push('<i>...dan ' + (items.length - i) + ' transaksi lainnya telah tersimpan.</i>');
      break;
    }
    lines.push(block);
  }

  lines.push('');
  if (expTotal > 0) lines.push('🔴 Total Pengeluaran: <b>' + escapeTelegramHtml_(formatLogCurrency(expTotal)) + '</b>');
  if (incTotal > 0) lines.push('🟢 Total Pemasukan: <b>' + escapeTelegramHtml_(formatLogCurrency(incTotal)) + '</b>');

  if (Array.isArray(learnedUpdates) && learnedUpdates.length > 0) {
    lines.push('');
    lines.push('🏷 <b>Keterangan Kategori (Kolom B) Otomatis Diperbarui:</b>');
    for (var lIdx = 0; lIdx < learnedUpdates.length; lIdx++) {
      var lu = learnedUpdates[lIdx];
      if (lu && lu.categoryName && Array.isArray(lu.addedKeywords) && lu.addedKeywords.length > 0) {
        lines.push('• <b>' + escapeTelegramHtml_(lu.categoryName) + '</b> + <code>' + escapeTelegramHtml_(lu.addedKeywords.join(', ')) + '</code>');
      }
    }
  }

  return lines.join('\n');
}

function extractSheetDateIso_(rawVal, dispVal, tz) {
  if (Object.prototype.toString.call(rawVal) === '[object Date]' && !isNaN(rawVal.getTime())) {
    return Utilities.formatDate(rawVal, tz, 'yyyy-MM-dd');
  }
  var norm = normalizeLogDate(dispVal || rawVal);
  return /^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : '';
}

function extractSheetNumber_(rawVal, dispVal) {
  if (typeof rawVal === 'number' && isFinite(rawVal)) {
    return Math.round(Math.abs(rawVal));
  }
  return parseLogAmount(dispVal || rawVal);
}

function getTzNowIso_(ss, offsetDays) {
  var tz = (ss && ss.getSpreadsheetTimeZone()) || Session.getScriptTimeZone() || 'Asia/Jakarta';
  var d = new Date();
  if (offsetDays) {
    d.setDate(d.getDate() + Number(offsetDays));
  }
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
}

function parseIndonesianAmountInput_(raw) {
  var s = String(raw || '').toLowerCase().replace(/rp|idr|\s+/g, '').trim();
  if (!s) return 0;
  var mult = 1;
  if (/(jt|juta)$/.test(s)) {
    mult = 1000000;
    s = s.replace(/(jt|juta)$/, '');
  } else if (/(rb|ribu|k)$/.test(s)) {
    mult = 1000;
    s = s.replace(/(rb|ribu|k)$/, '');
  }
  if (!s) return 0;
  if (mult > 1) {
    var normFloat = s.replace(',', '.');
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      normFloat = s.replace(/\./g, '');
    }
    var f = Number(normFloat);
    return isFinite(f) && f > 0 ? Math.round(f * mult) : 0;
  }
  return parseLogAmount(s);
}

function parseIndonesianDateInput_(raw, ss) {
  var s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'hari ini' || s === 'today') return getTzNowIso_(ss, 0);
  if (s === 'kemarin' || s === 'yesterday') return getTzNowIso_(ss, -1);
  var norm = normalizeLogDate(s);
  return /^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : '';
}

function setTelegramChatState_(chatId, stateObj) {
  CacheService.getScriptCache().put('TG_STATE_' + String(chatId), JSON.stringify(stateObj), 600);
}

function getTelegramChatState_(chatId) {
  try {
    var raw = CacheService.getScriptCache().get('TG_STATE_' + String(chatId));
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function clearTelegramChatState_(chatId) {
  CacheService.getScriptCache().remove('TG_STATE_' + String(chatId));
}

function readAllTelegramTxRows_(ss) {
  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
  var expSheet = findSheet(ss, 'input PENGELUARAN');
  var incSheet = findSheet(ss, 'input PEMASUKAN');
  var list = [];

  if (expSheet && expSheet.getLastRow() >= 2) {
    var expCount = expSheet.getLastRow() - 1;
    var expRange = expSheet.getRange(2, 1, expCount, 4);
    var expVals = expRange.getValues();
    var expDisps = expRange.getDisplayValues();
    for (var i = 0; i < expVals.length; i++) {
      var amt = extractSheetNumber_(expVals[i][3], expDisps[i][3]);
      var desc = String(expDisps[i][1] || expVals[i][1] || '').trim();
      var dateIso = extractSheetDateIso_(expVals[i][0], expDisps[i][0], tz);
      if (amt <= 0 && !desc && !dateIso) continue;
      list.push({
        kind: 'E',
        sheetName: expSheet.getName(),
        rowIndex: i + 2,
        dateIso: dateIso || String(expDisps[i][0] || '').trim(),
        desc: desc || '(Tanpa keterangan)',
        cat: String(expDisps[i][2] || expVals[i][2] || 'Lainnya').trim() || 'Lainnya',
        amt: amt
      });
    }
  }

  if (incSheet && incSheet.getLastRow() >= 2) {
    var incCount = incSheet.getLastRow() - 1;
    var incRange = incSheet.getRange(2, 1, incCount, 3);
    var incVals = incRange.getValues();
    var incDisps = incRange.getDisplayValues();
    for (var j = 0; j < incVals.length; j++) {
      var incAmt = extractSheetNumber_(incVals[j][2], incDisps[j][2]);
      var incDesc = String(incDisps[j][1] || incVals[j][1] || '').trim();
      var incIso = extractSheetDateIso_(incVals[j][0], incDisps[j][0], tz);
      if (incAmt <= 0 && !incDesc && !incIso) continue;
      list.push({
        kind: 'I',
        sheetName: incSheet.getName(),
        rowIndex: j + 2,
        dateIso: incIso || String(incDisps[j][0] || '').trim(),
        desc: incDesc || '(Tanpa keterangan)',
        cat: '',
        amt: incAmt
      });
    }
  }

  list.sort(function(a, b) {
    if (a.dateIso !== b.dateIso) return a.dateIso < b.dateIso ? 1 : -1;
    if (a.rowIndex !== b.rowIndex) return b.rowIndex - a.rowIndex;
    return a.kind < b.kind ? -1 : 1;
  });
  return list;
}

function readSingleSavedTx_(ss, kind, rowIndex) {
  var sheetName = kind === 'I' ? 'input PEMASUKAN' : 'input PENGELUARAN';
  var sheet = findSheet(ss, sheetName);
  if (!sheet || rowIndex < 2 || rowIndex > sheet.getLastRow()) return null;
  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
  var colCount = kind === 'I' ? 3 : 4;
  var range = sheet.getRange(rowIndex, 1, 1, colCount);
  var vals = range.getValues()[0] || [];
  var disps = range.getDisplayValues()[0] || [];
  var dateIso = extractSheetDateIso_(vals[0], disps[0], tz);
  var desc = String(disps[1] || vals[1] || '').trim();
  var cat = kind === 'E' ? (String(disps[2] || vals[2] || '').trim() || 'Lainnya') : '';
  var amt = extractSheetNumber_(vals[kind === 'E' ? 3 : 2], disps[kind === 'E' ? 3 : 2]);
  if (amt <= 0 && !desc && !dateIso) return null;
  return {
    kind: kind,
    sheet: sheet,
    sheetName: sheet.getName(),
    rowIndex: rowIndex,
    dateIso: dateIso || String(disps[0] || '').trim(),
    desc: desc,
    cat: cat,
    amt: amt
  };
}

function makeTxTokenKey_(chatId, kind, rowIndex) {
  return 'TG_TXTOK_' + String(chatId) + '_' + kind + '_' + String(rowIndex);
}

function saveTxSnapshotToken_(chatId, tx) {
  var snap = { dateIso: tx.dateIso, desc: tx.desc, cat: tx.cat, amt: tx.amt };
  CacheService.getScriptCache().put(makeTxTokenKey_(chatId, tx.kind, tx.rowIndex), JSON.stringify(snap), 600);
}

function verifyTxSnapshotMatches_(chatId, tx) {
  var raw = CacheService.getScriptCache().get(makeTxTokenKey_(chatId, tx.kind, tx.rowIndex));
  if (!raw) return false;
  try {
    var snap = JSON.parse(raw);
    return snap.dateIso === tx.dateIso && snap.desc === tx.desc && snap.amt === tx.amt && snap.cat === tx.cat;
  } catch (e) {
    return false;
  }
}

function buildTelegramMainMenuPayload_() {
  var text = [
    '📒 <b>BukuKas Sheets Bot</b>',
    '',
    'Anda bisa langsung mengirim catatan, bertanya soal data keuangan, atau mengelola transaksi lewat tombol di bawah:',
    '',
    '✍️ <b>Catat Transaksi (dengan Pratinjau & Edit):</b>',
    '• <code>bakpao 3rb, ayam 2 @3rb</code>',
    '• <code>gajian bulan ini 5jt</code>',
    '',
    '❓ <b>Tanya Data Keuangan (AI):</b>',
    '• <code>pengeluaran hari ini berapa?</code>',
    '• <code>bulan ini paling boros kategori apa?</code>',
    '• <code>total jajan kopi bulan ini</code>'
  ].join('\n');

  var replyMarkup = {
    inline_keyboard: [
      [
        { text: '📊 Ringkasan Data', callback_data: 'm_sum:today' },
        { text: '📋 Riwayat · Edit · Hapus', callback_data: 'tx_ls:all:0' }
      ],
      [
        { text: '🏷 Daftar Kategori', callback_data: 'm_cat' },
        { text: '❓ Panduan & Contoh', callback_data: 'm_help' }
      ]
    ]
  };
  return { text: text, replyMarkup: replyMarkup };
}

function buildTelegramSummaryPayload_(ss, mode) {
  var m = mode || 'today';
  var todayIso = getTzNowIso_(ss, 0);
  var yestIso = getTzNowIso_(ss, -1);
  var weekIso = getTzNowIso_(ss, -6);
  var monthPrefix = todayIso.slice(0, 7);

  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
  var nowObj = new Date();
  var prevMonthDate = new Date(nowObj.getFullYear(), nowObj.getMonth() - 1, 1);
  var prevMonthPrefix = Utilities.formatDate(prevMonthDate, tz, 'yyyy-MM');

  var allRows = readAllTelegramTxRows_(ss);
  var totalExp = 0;
  var totalInc = 0;
  var expCount = 0;
  var incCount = 0;
  var catTotals = {};

  for (var i = 0; i < allRows.length; i++) {
    var row = allRows[i];
    if (row.amt <= 0) continue;
    var d = row.dateIso;
    if (m === 'today' && d !== todayIso) continue;
    if (m === 'yest' && d !== yestIso) continue;
    if (m === 'week' && (d < weekIso || d > todayIso)) continue;
    if (m === 'month' && d.slice(0, 7) !== monthPrefix) continue;
    if (m === 'prevmo' && d.slice(0, 7) !== prevMonthPrefix) continue;

    if (row.kind === 'I') {
      totalInc += row.amt;
      incCount += 1;
    } else {
      totalExp += row.amt;
      expCount += 1;
      catTotals[row.cat] = (catTotals[row.cat] || 0) + row.amt;
    }
  }

  var titles = {
    today: 'Ringkasan Hari Ini (' + todayIso + ')',
    yest: 'Ringkasan Kemarin (' + yestIso + ')',
    week: 'Ringkasan 7 Hari Terakhir',
    month: 'Ringkasan Bulan Ini (' + monthPrefix + ')',
    prevmo: 'Ringkasan Bulan Lalu (' + prevMonthPrefix + ')',
    all: 'Ringkasan Saldo Keseluruhan'
  };
  var title = titles[m] || titles.today;
  var net = totalInc - totalExp;
  var out = [
    '📊 <b>' + escapeTelegramHtml_(title) + '</b>',
    '',
    '🟢 Pemasukan (' + incCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(totalInc)) + '</b>',
    '🔴 Pengeluaran (' + expCount + '): <b>' + escapeTelegramHtml_(formatLogCurrency(totalExp)) + '</b>',
    '💰 Selisih / Saldo: <b>' + escapeTelegramHtml_(formatLogCurrency(net)) + '</b>'
  ];

  var catList = [];
  for (var cKey in catTotals) {
    if (Object.prototype.hasOwnProperty.call(catTotals, cKey)) {
      catList.push({ name: cKey, total: catTotals[cKey] });
    }
  }
  catList.sort(function(a, b) { return b.total - a.total; });
  if (catList.length > 0) {
    out.push('');
    out.push('<b>Rincian Kategori Pengeluaran:</b>');
    var limit = catList.length > 8 ? 8 : catList.length;
    for (var c = 0; c < limit; c++) {
      var pct = totalExp > 0 ? Math.round((catList[c].total / totalExp) * 100) : 0;
      out.push('• ' + escapeTelegramHtml_(catList[c].name) + ': <b>' + escapeTelegramHtml_(formatLogCurrency(catList[c].total)) + '</b> (' + pct + '%)');
    }
  } else {
    out.push('');
    out.push('<i>Belum ada transaksi pada periode ini.</i>');
  }

  var lbl = function(key, textLabel) {
    return (m === key ? '✓ ' : '') + textLabel;
  };
  var listFilter = m === 'today' ? 'today' : (m === 'month' ? 'month' : 'all');
  var replyMarkup = {
    inline_keyboard: [
      [
        { text: lbl('today', 'Hari Ini'), callback_data: 'm_sum:today' },
        { text: lbl('yest', 'Kemarin'), callback_data: 'm_sum:yest' },
        { text: lbl('week', '7 Hari'), callback_data: 'm_sum:week' }
      ],
      [
        { text: lbl('month', 'Bulan Ini'), callback_data: 'm_sum:month' },
        { text: lbl('prevmo', 'Bln Lalu'), callback_data: 'm_sum:prevmo' },
        { text: lbl('all', 'Semua'), callback_data: 'm_sum:all' }
      ],
      [
        { text: '📋 Lihat & Edit Transaksi', callback_data: 'tx_ls:' + listFilter + ':0' },
        { text: '🏠 Menu', callback_data: 'm_home' }
      ]
    ]
  };
  return { text: out.join('\n'), replyMarkup: replyMarkup };
}

function buildDraftPreviewPayload_(draftId, draft) {
  var items = (draft && draft.items) || [];
  var text = buildTelegramPreviewMessage_(items, draft && draft.usedApi);
  var keyboard = [];
  var diningIndices = [];
  var mCount = 0;
  var bCount = 0;
  for (var p = 0; p < items.length; p++) {
    if (isDiningModeControllableGas_(items[p])) {
      diningIndices.push(p);
      var dmTag = detectDiningModeFromDescriptionGas_(items[p].description);
      if (dmTag === 'm') mCount += 1;
      else if (dmTag === 'b') bCount += 1;
    }
  }
  if (diningIndices.length >= 2) {
    var allM = mCount === diningIndices.length;
    var allB = bCount === diningIndices.length;
    keyboard.push([
      { text: (allM ? '✓ ' : '🍽 ') + 'Semua Makan di tempat', callback_data: 'd_dma:' + draftId + ':m' },
      { text: (allB ? '✓ ' : '🥡 ') + 'Semua Bungkus', callback_data: 'd_dma:' + draftId + ':b' }
    ]);
  }
  var addedDiningRows = 0;
  for (var i = 0; i < diningIndices.length && addedDiningRows < 3; i++) {
    var pi = diningIndices[i];
    var curMode = detectDiningModeFromDescriptionGas_(items[pi].description);
    var prefix = items.length > 1 ? ('#' + (pi + 1) + ' ') : '';
    keyboard.push([
      { text: (curMode === 'm' ? '✓ ' : '🍽 ') + prefix + 'Makan di tempat', callback_data: 'd_dm:' + draftId + ':' + pi + ':m' },
      { text: (curMode === 'b' ? '✓ ' : '🥡 ') + prefix + 'Bungkus', callback_data: 'd_dm:' + draftId + ':' + pi + ':b' }
    ]);
    addedDiningRows += 1;
  }
  keyboard.push([
    { text: '✅ Simpan (' + items.length + ')', callback_data: 'd_sv:' + draftId },
    { text: '✏️ Edit', callback_data: 'd_ed:' + draftId },
    { text: '❌ Batal', callback_data: 'd_cn:' + draftId }
  ]);
  return { text: text, replyMarkup: { inline_keyboard: keyboard } };
}

function buildDraftItemPickerPayload_(draftId, draft) {
  var items = (draft && draft.items) || [];
  var lines = ['✏️ <b>Pilih Item Pratinjau untuk Diedit</b>', ''];
  var keyboard = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var icon = it.type === 'pemasukan' ? '🟢' : '🔴';
    lines.push((i + 1) + '. ' + icon + ' <b>' + escapeTelegramHtml_(it.description) + '</b> — ' + escapeTelegramHtml_(formatLogCurrency(it.amount)));
    keyboard.push([
      {
        text: '✏️ #' + (i + 1) + ' ' + it.description.slice(0, 18) + ' (' + formatLogCurrency(it.amount) + ')',
        callback_data: 'd_it:' + draftId + ':' + i
      }
    ]);
  }
  keyboard.push([{ text: '⬅️ Kembali ke Pratinjau', callback_data: 'd_bk:' + draftId }]);
  return { text: lines.join('\n'), replyMarkup: { inline_keyboard: keyboard } };
}

function buildDraftItemEditorPayload_(draftId, draft, idx) {
  var it = draft.items[idx];
  var isInc = it.type === 'pemasukan';
  var lines = [
    '✏️ <b>Edit Item Pratinjau #' + (idx + 1) + '</b>',
    '',
    '• Tipe: <b>' + (isInc ? '🟢 Pemasukan' : '🔴 Pengeluaran') + '</b>',
    '• Keterangan: <b>' + escapeTelegramHtml_(it.description) + '</b>',
    '• Nominal: <b>' + escapeTelegramHtml_(formatLogCurrency(it.amount)) + '</b>',
    '• Tanggal: <b>' + escapeTelegramHtml_(it.date) + '</b>'
  ];
  if (!isInc) {
    lines.push('• Kategori: <b>' + escapeTelegramHtml_(it.category || 'Lainnya') + '</b>');
  }
  var row1 = [
    { text: '💰 Nominal', callback_data: 'd_fn:' + draftId + ':' + idx + ':amt' },
    { text: '📝 Keterangan', callback_data: 'd_fn:' + draftId + ':' + idx + ':dsc' }
  ];
  var row2 = isInc
    ? [
        { text: '📅 Tanggal', callback_data: 'd_fn:' + draftId + ':' + idx + ':dt' },
        { text: '🔄 Jadikan Pengeluaran', callback_data: 'd_tp:' + draftId + ':' + idx }
      ]
    : [
        { text: '🏷 Kategori', callback_data: 'd_fn:' + draftId + ':' + idx + ':cat' },
        { text: '📅 Tanggal', callback_data: 'd_fn:' + draftId + ':' + idx + ':dt' }
      ];
  var row3 = isInc
    ? [{ text: '🗑 Hapus Item', callback_data: 'd_rm:' + draftId + ':' + idx }]
    : [
        { text: '🔄 Jadikan Pemasukan', callback_data: 'd_tp:' + draftId + ':' + idx },
        { text: '🗑 Hapus Item', callback_data: 'd_rm:' + draftId + ':' + idx }
      ];
  var keyboard = [row1, row2, row3];
  if (needsDiningModePromptGas_(it)) {
    keyboard.push([
      { text: '🍽 Makan di tempat', callback_data: 'd_dm:' + draftId + ':' + idx + ':m' },
      { text: '🥡 Bungkus', callback_data: 'd_dm:' + draftId + ':' + idx + ':b' }
    ]);
  }
  if (draft.items.length > 1) {
    keyboard.push([
      { text: '📋 Pilih Item Lain', callback_data: 'd_ed:' + draftId },
      { text: '⬅️ Pratinjau', callback_data: 'd_bk:' + draftId }
    ]);
  } else {
    keyboard.push([{ text: '⬅️ Kembali ke Pratinjau', callback_data: 'd_bk:' + draftId }]);
  }
  return { text: lines.join('\n'), replyMarkup: { inline_keyboard: keyboard } };
}

function buildSavedTxListPayload_(ss, filter, page, keyword) {
  var f = filter || 'all';
  var p = Math.max(0, Number(page) || 0);
  var kw = String(keyword || '').trim().toLowerCase();
  var todayIso = getTzNowIso_(ss, 0);
  var monthPrefix = todayIso.slice(0, 7);

  var allRows = readAllTelegramTxRows_(ss);
  var filtered = [];
  for (var i = 0; i < allRows.length; i++) {
    var r = allRows[i];
    if (f === 'exp' && r.kind !== 'E') continue;
    if (f === 'inc' && r.kind !== 'I') continue;
    if (f === 'today' && r.dateIso !== todayIso) continue;
    if (f === 'month' && r.dateIso.slice(0, 7) !== monthPrefix) continue;
    if (kw) {
      var hay = (r.desc + ' ' + r.cat + ' ' + r.dateIso).toLowerCase();
      if (hay.indexOf(kw) === -1) continue;
    }
    filtered.push(r);
  }

  var pageSize = 6;
  var totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (p >= totalPages) p = totalPages - 1;
  var start = p * pageSize;
  var slice = filtered.slice(start, start + pageSize);

  var filterNames = {
    all: 'Semua Transaksi',
    exp: 'Pengeluaran',
    inc: 'Pemasukan',
    today: 'Hari Ini',
    month: 'Bulan Ini'
  };
  var title = (filterNames[f] || 'Transaksi') + (kw ? ' · "' + kw + '"' : '');
  var lines = [
    '📋 <b>' + escapeTelegramHtml_(title) + '</b> (' + filtered.length + ' data)',
    '<i>Ketuk tombol transaksi di bawah untuk Edit atau Hapus:</i>',
    ''
  ];

  var keyboard = [];
  if (slice.length === 0) {
    lines.push('<i>Tidak ada transaksi yang cocok pada filter ini.</i>');
  } else {
    for (var k = 0; k < slice.length; k++) {
      var tx = slice[k];
      var num = start + k + 1;
      var icon = tx.kind === 'I' ? '🟢' : '🔴';
      var shortDate = tx.dateIso ? tx.dateIso.slice(5) : '';
      lines.push(
        '<b>' + num + '. ' + escapeTelegramHtml_(tx.desc) + '</b> · ' +
        icon + ' <b>' + escapeTelegramHtml_(formatLogCurrency(tx.amt)) + '</b>\n' +
        '   📅 ' + escapeTelegramHtml_(tx.dateIso) + (tx.kind === 'E' ? ' · 🏷 ' + escapeTelegramHtml_(tx.cat) : '')
      );
      keyboard.push([
        {
          text: num + '. ' + icon + ' ' + tx.desc.slice(0, 18) + ' · ' + formatLogCurrency(tx.amt) + (shortDate ? ' (' + shortDate + ')' : ''),
          callback_data: 'tx_vw:' + tx.kind + ':' + tx.rowIndex + ':' + f + ':' + p
        }
      ]);
    }
  }

  if (totalPages > 1) {
    var navRow = [];
    if (p > 0) navRow.push({ text: '⬅️ Sebelumnya', callback_data: 'tx_ls:' + f + ':' + (p - 1) });
    navRow.push({ text: 'Hal ' + (p + 1) + '/' + totalPages, callback_data: 'tx_ls:' + f + ':' + p });
    if (p + 1 < totalPages) navRow.push({ text: 'Berikutnya ➡️', callback_data: 'tx_ls:' + f + ':' + (p + 1) });
    keyboard.push(navRow);
  }

  var fl = function(key, label) { return (f === key ? '✓ ' : '') + label; };
  keyboard.push([
    { text: fl('all', 'Semua'), callback_data: 'tx_ls:all:0' },
    { text: fl('exp', 'Keluar'), callback_data: 'tx_ls:exp:0' },
    { text: fl('inc', 'Masuk'), callback_data: 'tx_ls:inc:0' },
    { text: fl('today', 'Hari Ini'), callback_data: 'tx_ls:today:0' }
  ]);
  keyboard.push([
    { text: '📊 Ringkasan', callback_data: 'm_sum:month' },
    { text: '🏠 Menu', callback_data: 'm_home' }
  ]);

  return { text: lines.join('\n'), replyMarkup: { inline_keyboard: keyboard } };
}

function buildSavedTxDetailPayload_(chatId, tx, filter, page) {
  saveTxSnapshotToken_(chatId, tx);
  var isInc = tx.kind === 'I';
  var lines = [
    '🧾 <b>Detail Transaksi Tersimpan</b>',
    '',
    '• Tipe: <b>' + (isInc ? '🟢 Pemasukan' : '🔴 Pengeluaran') + '</b>',
    '• Keterangan: <b>' + escapeTelegramHtml_(tx.desc || '(kosong)') + '</b>',
    '• Nominal: <b>' + escapeTelegramHtml_(formatLogCurrency(tx.amt)) + '</b>',
    '• Tanggal: <b>' + escapeTelegramHtml_(tx.dateIso) + '</b>'
  ];
  if (!isInc) {
    lines.push('• Kategori: <b>' + escapeTelegramHtml_(tx.cat) + '</b>');
  }
  lines.push('• Lokasi Sheet: <code>' + escapeTelegramHtml_(tx.sheetName) + '</code> (Baris ' + tx.rowIndex + ')');

  var baseSuffix = tx.kind + ':' + tx.rowIndex;
  var backSuffix = (filter || 'all') + ':' + (page || 0);
  var row1 = [
    { text: '💰 Edit Nominal', callback_data: 'tx_ef:' + baseSuffix + ':amt:' + backSuffix },
    { text: '📝 Edit Keterangan', callback_data: 'tx_ef:' + baseSuffix + ':dsc:' + backSuffix }
  ];
  var row2 = isInc
    ? [{ text: '📅 Edit Tanggal', callback_data: 'tx_ef:' + baseSuffix + ':dt:' + backSuffix }]
    : [
        { text: '🏷 Edit Kategori', callback_data: 'tx_ef:' + baseSuffix + ':cat:' + backSuffix },
        { text: '📅 Edit Tanggal', callback_data: 'tx_ef:' + baseSuffix + ':dt:' + backSuffix }
      ];
  var row3 = [
    { text: '🗑 Hapus Transaksi', callback_data: 'tx_dl:' + baseSuffix + ':' + backSuffix },
    { text: '⬅️ Kembali', callback_data: 'tx_ls:' + backSuffix }
  ];

  return {
    text: lines.join('\n'),
    replyMarkup: { inline_keyboard: [row1, row2, row3] }
  };
}

function buildCategoryButtonsGrid_(rules, prefixCallback, backCallback) {
  var keyboard = [];
  var row = [];
  var limit = rules.length > 30 ? 30 : rules.length;
  for (var i = 0; i < limit; i++) {
    row.push({
      text: rules[i].name.slice(0, 22),
      callback_data: prefixCallback + ':' + i
    });
    if (row.length === 2) {
      keyboard.push(row);
      row = [];
    }
  }
  if (row.length > 0) keyboard.push(row);
  keyboard.push([{ text: '⬅️ Batal', callback_data: backCallback }]);
  return { inline_keyboard: keyboard };
}

function isLikelyEditOrDeleteRequest_(text) {
  return /^(?:edit|ubah|ganti|koreksi|revisi|hapus|delete)\b/i.test(String(text || '').trim());
}

function isLikelyQuestion_(text) {
  var s = String(text || '').trim();
  if (!s) return false;
  if (/\?\s*$/.test(s)) return true;
  if (/^(?:tanya|berapa|rekap|ringkasan|laporan|cek|lihat|tampilkan|cari|bandingkan|apakah|gimana|bagaimana|tolong\s+(?:cek|lihat|rekap|hitung|cari)|info|detail)\b/i.test(s)) {
    return true;
  }
  if (/^(?:pengeluaran|pemasukan|saldo|total|transaksi)\b/i.test(s) && !/\b\d+(?:[.,]\d+)?\s*(?:rb|ribu|k|jt|juta)\b/i.test(s) && !/\b\d{3,}\b/.test(s)) {
    return true;
  }
  return false;
}

function answerTelegramDataQuestion_(ss, questionText) {
  if (!hasConfiguredAiKey_()) {
    return {
      ok: false,
      error: getMissingOrDisabledAiError_(getAiProviderConfig_())
    };
  }
  var apiKey = getGeminiApiKey();

  var todayIso = getTzNowIso_(ss, 0);
  var yestIso = getTzNowIso_(ss, -1);
  var weekIso = getTzNowIso_(ss, -6);
  var monthPrefix = todayIso.slice(0, 7);
  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
  var nowObj = new Date();
  var prevMonthDate = new Date(nowObj.getFullYear(), nowObj.getMonth() - 1, 1);
  var prevMonthPrefix = Utilities.formatDate(prevMonthDate, tz, 'yyyy-MM');

  var allRows = readAllTelegramTxRows_(ss);
  var stats = {
    todayDate: todayIso,
    yesterdayDate: yestIso,
    thisMonth: monthPrefix,
    lastMonth: prevMonthPrefix,
    today: { pengeluaran: 0, pemasukan: 0, countExp: 0, countInc: 0 },
    yesterday: { pengeluaran: 0, pemasukan: 0, countExp: 0, countInc: 0 },
    last7Days: { pengeluaran: 0, pemasukan: 0 },
    thisMonthTotals: { pengeluaran: 0, pemasukan: 0, countExp: 0, countInc: 0 },
    lastMonthTotals: { pengeluaran: 0, pemasukan: 0, countExp: 0, countInc: 0 },
    allTime: { pengeluaran: 0, pemasukan: 0, saldoBersih: 0, totalRows: allRows.length },
    thisMonthByCategory: {},
    lastMonthByCategory: {},
    todayByCategory: {}
  };

  var qTokens = String(questionText || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(function(w) { return w.length >= 3; });

  var matchingRows = [];
  var recentRows = [];

  for (var i = 0; i < allRows.length; i++) {
    var r = allRows[i];
    if (r.amt <= 0) continue;
    var d = r.dateIso;

    if (r.kind === 'I') {
      stats.allTime.pemasukan += r.amt;
      if (d === todayIso) { stats.today.pemasukan += r.amt; stats.today.countInc += 1; }
      if (d === yestIso) { stats.yesterday.pemasukan += r.amt; stats.yesterday.countInc += 1; }
      if (d >= weekIso && d <= todayIso) stats.last7Days.pemasukan += r.amt;
      if (d.slice(0, 7) === monthPrefix) { stats.thisMonthTotals.pemasukan += r.amt; stats.thisMonthTotals.countInc += 1; }
      if (d.slice(0, 7) === prevMonthPrefix) { stats.lastMonthTotals.pemasukan += r.amt; stats.lastMonthTotals.countInc += 1; }
    } else {
      stats.allTime.pengeluaran += r.amt;
      if (d === todayIso) {
        stats.today.pengeluaran += r.amt;
        stats.today.countExp += 1;
        stats.todayByCategory[r.cat] = (stats.todayByCategory[r.cat] || 0) + r.amt;
      }
      if (d === yestIso) {
        stats.yesterday.pengeluaran += r.amt;
        stats.yesterday.countExp += 1;
      }
      if (d >= weekIso && d <= todayIso) stats.last7Days.pengeluaran += r.amt;
      if (d.slice(0, 7) === monthPrefix) {
        stats.thisMonthTotals.pengeluaran += r.amt;
        stats.thisMonthTotals.countExp += 1;
        stats.thisMonthByCategory[r.cat] = (stats.thisMonthByCategory[r.cat] || 0) + r.amt;
      }
      if (d.slice(0, 7) === prevMonthPrefix) {
        stats.lastMonthTotals.pengeluaran += r.amt;
        stats.lastMonthTotals.countExp += 1;
        stats.lastMonthByCategory[r.cat] = (stats.lastMonthByCategory[r.cat] || 0) + r.amt;
      }
    }

    var compact = [r.dateIso, r.kind === 'I' ? 'MASUK' : 'KELUAR', r.cat || '-', r.desc, r.amt];
    if (recentRows.length < 30) {
      recentRows.push(compact);
    }
    if (matchingRows.length < 40 && qTokens.length > 0) {
      var hay = (r.desc + ' ' + r.cat + ' ' + r.dateIso).toLowerCase();
      for (var t = 0; t < qTokens.length; t++) {
        if (hay.indexOf(qTokens[t]) !== -1) {
          matchingRows.push(compact);
          break;
        }
      }
    }
  }
  stats.allTime.saldoBersih = stats.allTime.pemasukan - stats.allTime.pengeluaran;

  var sysInst = [
    'Anda adalah asisten keuangan pribadi BukuKas Sheets yang ramah, ringkas, dan akurat.',
    'Jawab pertanyaan user dalam bahasa Indonesia berdasarkan JSON ringkasan & daftar transaksi di prompt.',
    'Gunakan angka yang PERSIS ada pada data ringkasan terhitung (jangan mengarang angka). Format nominal Rupiah dengan Rp dan pemisah ribuan titik (contoh: Rp150.000).',
    'Jangan gunakan tag HTML atau Markdown; tulis teks biasa yang rapi dengan baris baru dan bullet • seperlunya.'
  ].join('\n');

  var prompt = [
    'Pertanyaan user: ' + questionText,
    '',
    'Ringkasan Terhitung:',
    JSON.stringify(stats),
    '',
    'Transaksi Cocok Kata Kunci (format: [tanggal, tipe, kategori, keterangan, nominal]):',
    JSON.stringify(matchingRows),
    '',
    '30 Transaksi Terbaru:',
    JSON.stringify(recentRows)
  ].join('\n');

  var schema = {
    type: 'OBJECT',
    properties: {
      answer: { type: 'STRING' }
    },
    required: ['answer']
  };

  var aiRes = callFastGeminiJson(
    apiKey,
    sysInst,
    [{ role: 'user', parts: [{ text: prompt }] }],
    schema,
    1024,
    true
  );
  if (!aiRes.ok) {
    return { ok: false, error: aiRes.error };
  }
  var ans = String((aiRes.parsed && aiRes.parsed.answer) || '').trim();
  if (!ans) {
    return { ok: false, error: 'AI tidak mengembalikan jawaban.' };
  }
  return { ok: true, answer: ans, usedApi: aiRes.usedApi || '' };
}

function renderInteractivePayload_(botToken, chatId, messageId, payloadObj) {
  if (messageId) {
    var editRes = editTelegramMessage_(botToken, chatId, messageId, payloadObj.text, payloadObj.replyMarkup);
    if (editRes.ok) return editRes;
  }
  return sendTelegramMessage_(botToken, chatId, payloadObj.text, payloadObj.replyMarkup);
}

function answerCqSafe_(botToken, cqId, text, showAlert) {
  var p = { callback_query_id: cqId };
  if (text) p.text = text;
  if (showAlert) p.show_alert = true;
  callTelegramApi_(botToken, 'answerCallbackQuery', p);
}

function handleTelegramCallbackQuery_(botToken, cq) {
  var cqId = cq.id;
  var msg = cq.message || {};
  var chatId = String((msg.chat && msg.chat.id) || (cq.from && cq.from.id) || '').trim();
  var messageId = msg.message_id;
  var dataStr = String(cq.data || '').trim();

  if (!isTelegramChatAuthorized_(chatId)) {
    answerCqSafe_(botToken, cqId, 'Chat ID tidak diizinkan.', true);
    return;
  }

  clearTelegramChatState_(chatId);
  var ss = getTargetSpreadsheet_();
  if (!ss) {
    answerCqSafe_(botToken, cqId, 'Spreadsheet tidak terhubung.', true);
    return;
  }
  ensureRequiredSheetsAndColumns_(ss);

  var parts = dataStr.split(':');
  var op = parts[0];

  if (op === 'm_home') {
    answerCqSafe_(botToken, cqId, '');
    renderInteractivePayload_(botToken, chatId, messageId, buildTelegramMainMenuPayload_());
    return;
  }

  if (op === 'm_sum') {
    answerCqSafe_(botToken, cqId, '');
    renderInteractivePayload_(botToken, chatId, messageId, buildTelegramSummaryPayload_(ss, parts[1] || 'today'));
    return;
  }

  if (op === 'm_cat') {
    answerCqSafe_(botToken, cqId, '');
    var rulesList = readCategoryRulesFromSheet_(ss);
    var catLines = ['🏷 <b>Daftar Kategori (Sheet KATEGORI)</b>', ''];
    if (rulesList.length === 0) {
      catLines.push('<i>Belum ada kategori di sheet KATEGORI.</i>');
    } else {
      for (var cIdx = 0; cIdx < rulesList.length; cIdx++) {
        var gsuf = rulesList[cIdx].guide ? ' — <i>' + escapeTelegramHtml_(rulesList[cIdx].guide.slice(0, 70)) + '</i>' : '';
        catLines.push((cIdx + 1) + '. <b>' + escapeTelegramHtml_(rulesList[cIdx].name) + '</b>' + gsuf);
      }
    }
    renderInteractivePayload_(botToken, chatId, messageId, {
      text: catLines.join('\n'),
      replyMarkup: {
        inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:month' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
      }
    });
    return;
  }

  if (op === 'm_help') {
    answerCqSafe_(botToken, cqId, '');
    renderInteractivePayload_(botToken, chatId, messageId, {
      text: '❓ <b>Panduan BukuKas Bot</b>\n\n1. <b>Catat Transaksi</b>: Ketik langsung seperti <code>bakpao 3rb, ayam 2 @3rb</code>. Bot tampilkan Pratinjau yang bisa diedit dulu sebelum Simpan.\n2. <b>Edit / Hapus Tersimpan</b>: Ketik /riwayat atau ketuk tombol <b>Riwayat · Edit · Hapus</b>.\n3. <b>Tanya Data (AI)</b>: Tanyakan langsung, misal <code>berapa pengeluaran makan bulan ini?</code> atau <code>cek saldo</code>.',
      replyMarkup: {
        inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:today' }, { text: '📋 Riwayat', callback_data: 'tx_ls:all:0' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
      }
    });
    return;
  }

  if (op === 'st_cancel') {
    answerCqSafe_(botToken, cqId, 'Input dibatalkan.');
    renderInteractivePayload_(botToken, chatId, messageId, buildTelegramMainMenuPayload_());
    return;
  }

  if (op === 'tx_ls') {
    answerCqSafe_(botToken, cqId, '');
    CacheService.getScriptCache().remove('TG_SEARCH_' + chatId);
    renderInteractivePayload_(botToken, chatId, messageId, buildSavedTxListPayload_(ss, parts[1] || 'all', Number(parts[2]) || 0, ''));
    return;
  }

  if (op === 'tx_vw' || op === 'tx_ef' || op === 'tx_sc' || op === 'tx_sd' || op === 'tx_dl' || op === 'tx_dc') {
    var txKind = parts[1];
    var txRow = Number(parts[2]);
    if ((txKind !== 'E' && txKind !== 'I') || !isFinite(txRow) || txRow < 2) {
      answerCqSafe_(botToken, cqId, 'Transaksi tidak valid.', true);
      return;
    }

    if (op === 'tx_vw') {
      var viewTx = readSingleSavedTx_(ss, txKind, txRow);
      if (!viewTx) {
        answerCqSafe_(botToken, cqId, 'Baris transaksi tidak ditemukan atau sudah dihapus.', true);
        renderInteractivePayload_(botToken, chatId, messageId, buildSavedTxListPayload_(ss, parts[3] || 'all', Number(parts[4]) || 0, ''));
        return;
      }
      answerCqSafe_(botToken, cqId, '');
      renderInteractivePayload_(botToken, chatId, messageId, buildSavedTxDetailPayload_(chatId, viewTx, parts[3] || 'all', Number(parts[4]) || 0));
      return;
    }

    if (op === 'tx_ef') {
      var efField = parts[3];
      var efFilter = parts[4] || 'all';
      var efPage = Number(parts[5]) || 0;
      var efTx = readSingleSavedTx_(ss, txKind, txRow);
      if (!efTx) {
        answerCqSafe_(botToken, cqId, 'Transaksi tidak ditemukan.', true);
        return;
      }
      saveTxSnapshotToken_(chatId, efTx);

      if (efField === 'cat' && txKind === 'E') {
        answerCqSafe_(botToken, cqId, '');
        var catRules = readCategoryRulesFromSheet_(ss);
        if (catRules.length === 0) {
          answerCqSafe_(botToken, cqId, 'Daftar kategori kosong.', true);
          return;
        }
        renderInteractivePayload_(botToken, chatId, messageId, {
          text: '🏷 <b>Pilih Kategori Baru</b> untuk <i>' + escapeTelegramHtml_(efTx.desc) + '</i>:',
          replyMarkup: buildCategoryButtonsGrid_(catRules, 'tx_sc:' + txKind + ':' + txRow + ':' + efFilter + ':' + efPage, 'tx_vw:' + txKind + ':' + txRow + ':' + efFilter + ':' + efPage)
        });
        return;
      }

      if (efField === 'dt') {
        setTelegramChatState_(chatId, {
          mode: 'edit_saved',
          kind: txKind,
          rowIndex: txRow,
          field: 'dt',
          filter: efFilter,
          page: efPage,
          messageId: messageId
        });
        answerCqSafe_(botToken, cqId, '');
        renderInteractivePayload_(botToken, chatId, messageId, {
          text: '📅 <b>Ubah Tanggal</b> untuk <i>' + escapeTelegramHtml_(efTx.desc) + '</i>\n\nKetuk tanggal cepat atau ketik tanggal baru (contoh: <code>2026-12-08</code> atau <code>08/12/2026</code>):',
          replyMarkup: {
            inline_keyboard: [
              [
                { text: '📅 Hari Ini', callback_data: 'tx_sd:' + txKind + ':' + txRow + ':0:' + efFilter + ':' + efPage },
                { text: '🗓 Kemarin', callback_data: 'tx_sd:' + txKind + ':' + txRow + ':-1:' + efFilter + ':' + efPage }
              ],
              [{ text: '⬅️ Batal', callback_data: 'tx_vw:' + txKind + ':' + txRow + ':' + efFilter + ':' + efPage }]
            ]
          }
        });
        return;
      }

      var fieldPrompt = efField === 'amt'
        ? '💰 <b>Edit Nominal</b> (saat ini: <b>' + escapeTelegramHtml_(formatLogCurrency(efTx.amt)) + '</b>)\n\nKetik nominal baru (contoh: <code>15rb</code> atau <code>25000</code>):'
        : '📝 <b>Edit Keterangan</b> (saat ini: <i>' + escapeTelegramHtml_(efTx.desc) + '</i>)\n\nKetik keterangan baru:';
      setTelegramChatState_(chatId, {
        mode: 'edit_saved',
        kind: txKind,
        rowIndex: txRow,
        field: efField,
        filter: efFilter,
        page: efPage,
        messageId: messageId
      });
      answerCqSafe_(botToken, cqId, '');
      renderInteractivePayload_(botToken, chatId, messageId, {
        text: fieldPrompt,
        replyMarkup: {
          inline_keyboard: [[{ text: '⬅️ Batal', callback_data: 'tx_vw:' + txKind + ':' + txRow + ':' + efFilter + ':' + efPage }]]
        }
      });
      return;
    }

    if (op === 'tx_sc' || op === 'tx_sd') {
      var modFilter = op === 'tx_sc' ? (parts[3] || 'all') : (parts[4] || 'all');
      var modPage = op === 'tx_sc' ? (Number(parts[4]) || 0) : (Number(parts[5]) || 0);
      var modLock = LockService.getScriptLock();
      try { modLock.waitLock(5000); } catch (eLock) { answerCqSafe_(botToken, cqId, 'Sibuk, coba lagi.'); return; }
      try {
        var modTx = readSingleSavedTx_(ss, txKind, txRow);
        if (!modTx || !verifyTxSnapshotMatches_(chatId, modTx)) {
          answerCqSafe_(botToken, cqId, 'Data transaksi sudah berubah/bergeser. Daftar dimuat ulang.', true);
          renderInteractivePayload_(botToken, chatId, messageId, buildSavedTxListPayload_(ss, modFilter, modPage, ''));
          return;
        }
        var oldSnap = formatTxLogSnapshot(txKind === 'E', modTx.dateIso, modTx.desc, modTx.cat, modTx.amt);
        var nextDate = modTx.dateIso;
        var nextCat = modTx.cat;
        var diffLabel = '';
        var catRulesForLearn = null;
        if (op === 'tx_sc') {
          var catIdx = Number(parts[5]);
          var catList = readCategoryRulesFromSheet_(ss);
          catRulesForLearn = catList;
          if (!catList[catIdx]) {
            answerCqSafe_(botToken, cqId, 'Kategori tidak ditemukan.', true);
            return;
          }
          nextCat = catList[catIdx].name;
          diffLabel = 'Kategori: "' + modTx.cat + '" -> "' + nextCat + '"';
        } else {
          nextDate = getTzNowIso_(ss, Number(parts[3]) || 0);
          diffLabel = 'Tanggal: ' + modTx.dateIso + ' -> ' + nextDate;
        }

        var rowArr = txKind === 'E' ? [nextDate, modTx.desc, nextCat, modTx.amt] : [nextDate, modTx.desc, modTx.amt];
        var parsedVals = parseRowValues(rowArr, txKind === 'E');
        modTx.sheet.getRange(txRow, 1, 1, parsedVals.length).setValues([parsedVals]);
        appendLogDataEntries(ss, [{
          action: 'Edit Transaksi',
          sheetTarget: modTx.sheetName,
          rowTarget: 'Baris ' + txRow,
          previousData: oldSnap,
          newData: formatTxLogSnapshot(txKind === 'E', nextDate, modTx.desc, nextCat, modTx.amt),
          summary: diffLabel,
          statusSource: 'Berhasil · Bot Telegram'
        }]);

        var savedLearnNotice = '';
        if (op === 'tx_sc' && txKind === 'E' && modTx.cat && nextCat && modTx.cat.toLowerCase() !== nextCat.toLowerCase()) {
          var txLearnKw = suggestCategoryKeywordFromCorrectionGas_(
            {
              type: 'pengeluaran',
              description: modTx.desc,
              category: nextCat,
              aiOriginalCategory: modTx.cat
            },
            catRulesForLearn || readCategoryRulesFromSheet_(ss),
            modTx.desc
          );
          if (txLearnKw) {
            var txLearnRes = appendCategoryKeywordsCore_(ss, 'KATEGORI', nextCat, [txLearnKw], 'Berhasil · Bot Telegram');
            if (txLearnRes.ok && Array.isArray(txLearnRes.addedKeywords) && txLearnRes.addedKeywords.length > 0) {
              savedLearnNotice = '🏷 Keterangan "<b>' + escapeTelegramHtml_(txLearnRes.categoryName || nextCat) + '</b>" otomatis ditambah: <code>' + escapeTelegramHtml_(txLearnRes.addedKeywords.join(', ')) + '</code>\n\n';
            }
          }
        }

        answerCqSafe_(botToken, cqId, savedLearnNotice ? 'Kategori & keterangan diperbarui!' : 'Perubahan disimpan!');
        var refreshedTx = readSingleSavedTx_(ss, txKind, txRow);
        if (refreshedTx) {
          var detailPayload = buildSavedTxDetailPayload_(chatId, refreshedTx, modFilter, modPage);
          if (savedLearnNotice) {
            detailPayload.text = savedLearnNotice + detailPayload.text;
          }
          renderInteractivePayload_(botToken, chatId, messageId, detailPayload);
        }
      } finally {
        modLock.releaseLock();
      }
      return;
    }

    if (op === 'tx_dl') {
      var dlFilter = parts[3] || 'all';
      var dlPage = Number(parts[4]) || 0;
      var dlTx = readSingleSavedTx_(ss, txKind, txRow);
      if (!dlTx) {
        answerCqSafe_(botToken, cqId, 'Transaksi sudah tidak ada.', true);
        return;
      }
      saveTxSnapshotToken_(chatId, dlTx);
      answerCqSafe_(botToken, cqId, '');
      renderInteractivePayload_(botToken, chatId, messageId, {
        text: '⚠️ <b>Konfirmasi Hapus Transaksi</b>\n\nYakin ingin menghapus transaksi ini secara permanen dari Google Sheets?\n\n• <b>' + escapeTelegramHtml_(dlTx.desc) + '</b>\n• Nominal: <b>' + escapeTelegramHtml_(formatLogCurrency(dlTx.amt)) + '</b>\n• Tanggal: ' + escapeTelegramHtml_(dlTx.dateIso),
        replyMarkup: {
          inline_keyboard: [
            [
              { text: '✅ Ya, Hapus Permanen', callback_data: 'tx_dc:' + txKind + ':' + txRow + ':' + dlFilter + ':' + dlPage },
              { text: '⬅️ Batal', callback_data: 'tx_vw:' + txKind + ':' + txRow + ':' + dlFilter + ':' + dlPage }
            ]
          ]
        }
      });
      return;
    }

    if (op === 'tx_dc') {
      var dcFilter = parts[3] || 'all';
      var dcPage = Number(parts[4]) || 0;
      var delLock = LockService.getScriptLock();
      try { delLock.waitLock(5000); } catch (eLockDel) { answerCqSafe_(botToken, cqId, 'Sibuk, coba lagi.'); return; }
      try {
        var delTx = readSingleSavedTx_(ss, txKind, txRow);
        if (!delTx || !verifyTxSnapshotMatches_(chatId, delTx)) {
          answerCqSafe_(botToken, cqId, 'Baris transaksi telah bergeser/berubah. Daftar dimuat ulang.', true);
          renderInteractivePayload_(botToken, chatId, messageId, buildSavedTxListPayload_(ss, dcFilter, dcPage, ''));
          return;
        }
        delTx.sheet.deleteRow(txRow);
        CacheService.getScriptCache().remove(makeTxTokenKey_(chatId, txKind, txRow));
        appendLogDataEntries(ss, [{
          action: 'Hapus Transaksi',
          sheetTarget: delTx.sheetName,
          rowTarget: 'Baris ' + txRow,
          previousData: formatTxLogSnapshot(txKind === 'E', delTx.dateIso, delTx.desc, delTx.cat, delTx.amt),
          newData: '(dihapus)',
          summary: 'Menghapus transaksi ' + (txKind === 'E' ? 'pengeluaran' : 'pemasukan') + ' (' + delTx.desc + ' · ' + formatLogCurrency(delTx.amt) + ')',
          statusSource: 'Berhasil · Bot Telegram'
        }]);
        answerCqSafe_(botToken, cqId, 'Transaksi dihapus!');
        renderInteractivePayload_(botToken, chatId, messageId, {
          text: '🗑 <b>Transaksi Berhasil Dihapus</b>\n\n• <b>' + escapeTelegramHtml_(delTx.desc) + '</b> (' + escapeTelegramHtml_(formatLogCurrency(delTx.amt)) + ') telah dihapus dari <code>' + escapeTelegramHtml_(delTx.sheetName) + '</code>.',
          replyMarkup: {
            inline_keyboard: [[
              { text: '📋 Lihat Riwayat', callback_data: 'tx_ls:' + dcFilter + ':' + dcPage },
              { text: '🏠 Menu', callback_data: 'm_home' }
            ]]
          }
        });
      } finally {
        delLock.releaseLock();
      }
      return;
    }
  }

  // Legacy + new Draft Preview callbacks
  var mappedOp = op === 'tg_save' ? 'd_sv' : (op === 'tg_cancel' ? 'd_cn' : op);
  var draftId = parts[1];
  if (!/^(d_sv|d_cn|d_ed|d_bk|d_it|d_rm|d_tp|d_fn|d_sc|d_sd|d_dm|d_dma)$/.test(mappedOp) || !/^[A-Za-z0-9_-]{6,40}$/.test(draftId || '')) {
    answerCqSafe_(botToken, cqId, 'Aksi tombol tidak dikenali.');
    return;
  }

  var draftLock = LockService.getScriptLock();
  try {
    draftLock.waitLock(5000);
  } catch (lockErr) {
    answerCqSafe_(botToken, cqId, 'Sedang diproses, tunggu sebentar...');
    return;
  }

  var cache = CacheService.getScriptCache();
  var cacheKey = 'TG_DRAFT_' + draftId;
  var draft = null;
  var shouldCommitSave = false;

  try {
    var rawDraft = cache.get(cacheKey);
    if (!rawDraft) {
      answerCqSafe_(botToken, cqId, 'Pratinjau sudah kedaluwarsa atau sudah diproses.', true);
      if (chatId && messageId) {
        callTelegramApi_(botToken, 'editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [] }
        });
      }
      return;
    }
    try {
      draft = JSON.parse(rawDraft);
    } catch (parseErr) {
      draft = null;
    }
    if (!draft || String(draft.chatId || '') !== chatId || !Array.isArray(draft.items) || draft.items.length === 0) {
      answerCqSafe_(botToken, cqId, 'Data pratinjau tidak valid atau bukan milik chat ini.', true);
      return;
    }

    if (mappedOp === 'd_sv' || mappedOp === 'd_cn') {
      cache.remove(cacheKey);
      shouldCommitSave = mappedOp === 'd_sv';
    } else if (mappedOp === 'd_bk') {
      annotateTelegramDraftDuplicates_(ss, draft.items);
      cache.put(cacheKey, JSON.stringify(draft), 900);
      answerCqSafe_(botToken, cqId, '');
      renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
      return;
    } else if (mappedOp === 'd_ed') {
      answerCqSafe_(botToken, cqId, '');
      if (draft.items.length === 1) {
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftItemEditorPayload_(draftId, draft, 0));
      } else {
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftItemPickerPayload_(draftId, draft));
      }
      return;
    } else if (mappedOp === 'd_dma') {
      var allModeCode = parts[2] === 'm' ? 'm' : 'b';
      var allModeLabel = allModeCode === 'm' ? 'Makan di tempat' : 'Bungkus';
      var allDmRules = readCategoryRulesFromSheet_(ss);
      var allMatchedCat = findDiningModeCategoryGas_(allModeCode, allDmRules);
      var updatedCount = 0;
      for (var di = 0; di < draft.items.length; di++) {
        var curIt = draft.items[di];
        if (!isDiningModeControllableGas_(curIt)) continue;
        curIt.description = applyDiningModeToDescriptionGas_(curIt.description, allModeCode);
        if (allMatchedCat && curIt.type !== 'pemasukan') {
          curIt.category = allMatchedCat;
        }
        updatedCount += 1;
      }
      annotateTelegramDraftDuplicates_(ss, draft.items);
      cache.put(cacheKey, JSON.stringify(draft), 900);
      var allToast = updatedCount > 0
        ? (allMatchedCat
          ? updatedCount + ' item: ' + allModeLabel + ' · Kategori: ' + allMatchedCat
          : updatedCount + ' item ditandai: ' + allModeLabel)
        : 'Tidak ada item makanan yang perlu ditandai.';
      answerCqSafe_(botToken, cqId, allToast);
      renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
      return;
    } else {
      var itemIdx = Number(parts[2]);
      if (!isFinite(itemIdx) || itemIdx < 0 || itemIdx >= draft.items.length) {
        answerCqSafe_(botToken, cqId, 'Item pratinjau tidak ditemukan.');
        return;
      }

      if (mappedOp === 'd_it') {
        answerCqSafe_(botToken, cqId, '');
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftItemEditorPayload_(draftId, draft, itemIdx));
        return;
      }

      if (mappedOp === 'd_rm') {
        draft.items.splice(itemIdx, 1);
        if (draft.items.length === 0) {
          cache.remove(cacheKey);
          answerCqSafe_(botToken, cqId, 'Semua item dihapus. Pratinjau dibatalkan.');
          editTelegramMessage_(botToken, chatId, messageId, '❌ <b>Pratinjau Dibatalkan</b>\n\nSemua item telah dihapus.', { inline_keyboard: [] });
          return;
        }
        annotateTelegramDraftDuplicates_(ss, draft.items);
        cache.put(cacheKey, JSON.stringify(draft), 900);
        answerCqSafe_(botToken, cqId, 'Item dihapus dari pratinjau.');
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
        return;
      }

      if (mappedOp === 'd_tp') {
        var tgtItem = draft.items[itemIdx];
        if (tgtItem.type === 'pemasukan') {
          tgtItem.type = 'pengeluaran';
          var dRules = readCategoryRulesFromSheet_(ss);
          tgtItem.category = (dRules[0] && dRules[0].name) || 'Lainnya';
          tgtItem.aiOriginalCategory = tgtItem.aiOriginalCategory || tgtItem.category;
          tgtItem.pendingLearnKeyword = '';
        } else {
          tgtItem.type = 'pemasukan';
          tgtItem.category = '';
          tgtItem.pendingLearnKeyword = '';
        }
        cache.put(cacheKey, JSON.stringify(draft), 900);
        answerCqSafe_(botToken, cqId, 'Tipe transaksi diubah.');
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftItemEditorPayload_(draftId, draft, itemIdx));
        return;
      }

      if (mappedOp === 'd_sc') {
        var dCatIdx = Number(parts[3]);
        var dCatRules = readCategoryRulesFromSheet_(ss);
        if (!dCatRules[dCatIdx]) {
          answerCqSafe_(botToken, cqId, 'Kategori tidak ditemukan.');
          return;
        }
        var targetDraftItem = draft.items[itemIdx];
        if (!targetDraftItem.aiOriginalCategory && targetDraftItem.type === 'pengeluaran') {
          targetDraftItem.aiOriginalCategory = targetDraftItem.category || '';
        }
        targetDraftItem.category = dCatRules[dCatIdx].name;
        targetDraftItem.pendingLearnKeyword = suggestCategoryKeywordFromCorrectionGas_(
          targetDraftItem,
          dCatRules,
          draft.sourceText
        );
        annotateTelegramDraftDuplicates_(ss, draft.items);
        cache.put(cacheKey, JSON.stringify(draft), 900);
        var cqMsg = targetDraftItem.pendingLearnKeyword
          ? 'Kategori diubah ke ' + dCatRules[dCatIdx].name + ' (+kata kunci: ' + targetDraftItem.pendingLearnKeyword + ')'
          : 'Kategori diubah ke ' + dCatRules[dCatIdx].name;
        answerCqSafe_(botToken, cqId, cqMsg);
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
        return;
      }

      if (mappedOp === 'd_sd') {
        var offDays = Number(parts[3]) || 0;
        draft.items[itemIdx].date = getTzNowIso_(ss, offDays);
        annotateTelegramDraftDuplicates_(ss, draft.items);
        cache.put(cacheKey, JSON.stringify(draft), 900);
        answerCqSafe_(botToken, cqId, 'Tanggal diubah ke ' + draft.items[itemIdx].date);
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
        return;
      }

      if (mappedOp === 'd_dm') {
        var modeCode = parts[3] === 'm' ? 'm' : 'b';
        var modeLabel = modeCode === 'm' ? 'Makan di tempat' : 'Bungkus';
        var dmItem = draft.items[itemIdx];
        dmItem.description = applyDiningModeToDescriptionGas_(dmItem.description, modeCode);
        var dmToast = 'Ditandai: ' + modeLabel;
        if (dmItem.type !== 'pemasukan') {
          var dmRules = readCategoryRulesFromSheet_(ss);
          var matchedCat = findDiningModeCategoryGas_(modeCode, dmRules);
          if (matchedCat && matchedCat !== dmItem.category) {
            dmItem.category = matchedCat;
            dmToast = 'Ditandai: ' + modeLabel + ' · Kategori: ' + matchedCat;
          }
        }
        annotateTelegramDraftDuplicates_(ss, draft.items);
        cache.put(cacheKey, JSON.stringify(draft), 900);
        answerCqSafe_(botToken, cqId, dmToast);
        renderInteractivePayload_(botToken, chatId, messageId, buildDraftPreviewPayload_(draftId, draft));
        return;
      }

      if (mappedOp === 'd_fn') {
        var dField = parts[3];
        if (dField === 'cat') {
          var dCatList = readCategoryRulesFromSheet_(ss);
          answerCqSafe_(botToken, cqId, '');
          renderInteractivePayload_(botToken, chatId, messageId, {
            text: '🏷 <b>Pilih Kategori</b> untuk <i>' + escapeTelegramHtml_(draft.items[itemIdx].description) + '</i>:',
            replyMarkup: buildCategoryButtonsGrid_(dCatList, 'd_sc:' + draftId + ':' + itemIdx, 'd_it:' + draftId + ':' + itemIdx)
          });
          return;
        }
        setTelegramChatState_(chatId, {
          mode: 'edit_draft',
          draftId: draftId,
          itemIndex: itemIdx,
          field: dField,
          messageId: messageId
        });
        answerCqSafe_(botToken, cqId, '');
        if (dField === 'dt') {
          renderInteractivePayload_(botToken, chatId, messageId, {
            text: '📅 <b>Ubah Tanggal Item #' + (itemIdx + 1) + '</b>\n\nPilih cepat atau ketik tanggal baru (contoh: <code>2026-12-08</code> atau <code>08/12/2026</code>):',
            replyMarkup: {
              inline_keyboard: [
                [
                  { text: '📅 Hari Ini', callback_data: 'd_sd:' + draftId + ':' + itemIdx + ':0' },
                  { text: '🗓 Kemarin', callback_data: 'd_sd:' + draftId + ':' + itemIdx + ':-1' }
                ],
                [{ text: '⬅️ Batal', callback_data: 'd_it:' + draftId + ':' + itemIdx }]
              ]
            }
          });
          return;
        }
        var dPromptText = dField === 'amt'
          ? '💰 <b>Ubah Nominal Item #' + (itemIdx + 1) + '</b> (saat ini: <b>' + escapeTelegramHtml_(formatLogCurrency(draft.items[itemIdx].amount)) + '</b>)\n\nKetik nominal baru (contoh: <code>15rb</code> atau <code>25000</code>):'
          : '📝 <b>Ubah Keterangan Item #' + (itemIdx + 1) + '</b> (saat ini: <i>' + escapeTelegramHtml_(draft.items[itemIdx].description) + '</i>)\n\nKetik keterangan baru:';
        renderInteractivePayload_(botToken, chatId, messageId, {
          text: dPromptText,
          replyMarkup: { inline_keyboard: [[{ text: '⬅️ Batal', callback_data: 'd_it:' + draftId + ':' + itemIdx }]] }
        });
        return;
      }
    }
  } finally {
    draftLock.releaseLock();
  }

  if (!shouldCommitSave) {
    answerCqSafe_(botToken, cqId, 'Pratinjau dibatalkan.');
    if (chatId && messageId) {
      editTelegramMessage_(
        botToken,
        chatId,
        messageId,
        '❌ <b>Dibatalkan</b>\n\nPratinjau transaksi dibatalkan dan tidak disimpan ke Google Sheets.',
        { inline_keyboard: [] }
      );
    }
    return;
  }

  try {
    var expenseRows = [];
    var incomeRows = [];
    for (var idxSave = 0; idxSave < draft.items.length; idxSave++) {
      var itSave = draft.items[idxSave];
      if (itSave.type === 'pemasukan') {
        incomeRows.push([itSave.date, itSave.description, itSave.amount]);
      } else {
        expenseRows.push([itSave.date, itSave.description, itSave.category || 'Lainnya', itSave.amount]);
      }
    }

    var tgSaveSource = formatChannelAiSource_('Bot Telegram', draft.usedApi);
    var tgSaveLock = LockService.getScriptLock();
    try {
      tgSaveLock.waitLock(8000);
    } catch (eTgSaveLock) {
      answerCqSafe_(botToken, cqId, 'Server sedang sibuk memproses data lain. Coba ketuk Simpan lagi.', true);
      return;
    }
    var learnedUpdates = [];
    try {
      if (expenseRows.length > 0) {
        appendTransactionsToSheet_(ss, 'input PENGELUARAN', expenseRows, true, tgSaveSource);
      }
      if (incomeRows.length > 0) {
        appendTransactionsToSheet_(ss, 'input PEMASUKAN', incomeRows, false, tgSaveSource);
      }

      var learnRules = null;
      var learnedByCat = {};
      var learnedCatOrder = [];
      for (var lIdx = 0; lIdx < draft.items.length; lIdx++) {
        var lItem = draft.items[lIdx];
        if (!lItem || lItem.type === 'pemasukan') continue;
        var origCatL = String(lItem.aiOriginalCategory || '').trim();
        var nextCatL = String(lItem.category || '').trim();
        if (!origCatL || !nextCatL || origCatL.toLowerCase() === nextCatL.toLowerCase()) continue;
        if (!learnRules) {
          learnRules = readCategoryRulesFromSheet_(ss);
        }
        var kwToLearn = String(
          lItem.pendingLearnKeyword ||
          suggestCategoryKeywordFromCorrectionGas_(lItem, learnRules, draft.sourceText)
        ).trim();
        if (!kwToLearn) continue;
        if (!learnedByCat[nextCatL]) {
          learnedByCat[nextCatL] = [];
          learnedCatOrder.push(nextCatL);
        }
        if (learnedByCat[nextCatL].indexOf(kwToLearn) === -1) {
          learnedByCat[nextCatL].push(kwToLearn);
        }
      }

      for (var lcIdx = 0; lcIdx < learnedCatOrder.length; lcIdx++) {
        var targetCatLearn = learnedCatOrder[lcIdx];
        var kwRes = appendCategoryKeywordsCore_(
          ss,
          'KATEGORI',
          targetCatLearn,
          learnedByCat[targetCatLearn],
          'Berhasil · Bot Telegram'
        );
        if (kwRes.ok && Array.isArray(kwRes.addedKeywords) && kwRes.addedKeywords.length > 0) {
          learnedUpdates.push({
            categoryName: kwRes.categoryName || targetCatLearn,
            addedKeywords: kwRes.addedKeywords
          });
        }
      }
    } finally {
      tgSaveLock.releaseLock();
    }

    answerCqSafe_(botToken, cqId, 'Berhasil disimpan ke Google Sheets!');
    if (chatId && messageId) {
      editTelegramMessage_(
        botToken,
        chatId,
        messageId,
        buildTelegramSavedMessage_(draft.items, learnedUpdates),
        {
          inline_keyboard: [[
            { text: '📊 Ringkasan Hari Ini', callback_data: 'm_sum:today' },
            { text: '📋 Riwayat', callback_data: 'tx_ls:all:0' }
          ]]
        }
      );
    }
  } catch (saveErr) {
    answerCqSafe_(botToken, cqId, 'Gagal menyimpan ke Sheet. Coba catat ulang.', true);
    sendTelegramMessage_(
      botToken,
      chatId,
      '⚠️ <b>Gagal Menyimpan ke Sheet</b>\n\n' + escapeTelegramHtml_(String((saveErr && saveErr.message) || saveErr))
    );
  }
}

function handleTelegramStateInput_(botToken, chatId, ss, rawText, state) {
  if (/^(batal|cancel)$/i.test(rawText)) {
    clearTelegramChatState_(chatId);
    sendTelegramMessage_(botToken, chatId, 'Input edit dibatalkan.', buildTelegramMainMenuPayload_().replyMarkup);
    return;
  }

  if (state.mode === 'edit_draft') {
    var cache = CacheService.getScriptCache();
    var cKey = 'TG_DRAFT_' + state.draftId;
    var rawDraft = cache.get(cKey);
    if (!rawDraft) {
      clearTelegramChatState_(chatId);
      sendTelegramMessage_(botToken, chatId, '⚠️ Pratinjau sudah kedaluwarsa. Silakan kirim ulang catatan transaksi Anda.');
      return;
    }
    var draft = JSON.parse(rawDraft);
    var item = draft && draft.items && draft.items[state.itemIndex];
    if (!item) {
      clearTelegramChatState_(chatId);
      sendTelegramMessage_(botToken, chatId, '⚠️ Item pratinjau tidak ditemukan.');
      return;
    }
    if (state.field === 'amt') {
      var parsedAmt = parseIndonesianAmountInput_(rawText);
      if (parsedAmt <= 0) {
        sendTelegramMessage_(botToken, chatId, '⚠️ Nominal tidak valid. Ketik angka misal <code>15rb</code> atau <code>25000</code> (atau ketik <code>batal</code>).');
        return;
      }
      item.amount = parsedAmt;
    } else if (state.field === 'dsc') {
      var cleanDsc = rawText.slice(0, 200).trim();
      if (!cleanDsc) {
        sendTelegramMessage_(botToken, chatId, '⚠️ Keterangan tidak boleh kosong.');
        return;
      }
      item.description = cleanDsc;
      if (item.type !== 'pemasukan' && item.aiOriginalCategory && item.aiOriginalCategory.toLowerCase() !== String(item.category || '').toLowerCase()) {
        item.pendingLearnKeyword = suggestCategoryKeywordFromCorrectionGas_(
          item,
          readCategoryRulesFromSheet_(ss),
          draft.sourceText
        );
      }
    } else if (state.field === 'dt') {
      var parsedDt = parseIndonesianDateInput_(rawText, ss);
      if (!parsedDt) {
        sendTelegramMessage_(botToken, chatId, '⚠️ Format tanggal tidak dikenali. Gunakan <code>YYYY-MM-DD</code> atau <code>DD/MM/YYYY</code> (contoh: <code>2026-12-09</code>).');
        return;
      }
      item.date = parsedDt;
    }
    clearTelegramChatState_(chatId);
    annotateTelegramDraftDuplicates_(ss, draft.items);
    cache.put(cKey, JSON.stringify(draft), 900);
    var previewObj = buildDraftPreviewPayload_(state.draftId, draft);
    sendTelegramMessage_(botToken, chatId, previewObj.text, previewObj.replyMarkup);
    return;
  }

  if (state.mode === 'edit_saved') {
    var lock = LockService.getScriptLock();
    try { lock.waitLock(5000); } catch (eLock) {
      sendTelegramMessage_(botToken, chatId, '⚠️ Server sedang sibuk, kirim ulang nilai edit Anda.');
      return;
    }
    try {
      var tx = readSingleSavedTx_(ss, state.kind, state.rowIndex);
      if (!tx || !verifyTxSnapshotMatches_(chatId, tx)) {
        clearTelegramChatState_(chatId);
        sendTelegramMessage_(botToken, chatId, '⚠️ Baris transaksi telah berubah/bergeser di Sheet. Buka ulang /riwayat.');
        return;
      }
      var nextDate = tx.dateIso;
      var nextDesc = tx.desc;
      var nextAmt = tx.amt;
      var diffText = '';

      if (state.field === 'amt') {
        var newAmt = parseIndonesianAmountInput_(rawText);
        if (newAmt <= 0) {
          sendTelegramMessage_(botToken, chatId, '⚠️ Nominal tidak valid. Ketik angka misal <code>15rb</code> atau <code>25000</code>.');
          return;
        }
        nextAmt = newAmt;
        diffText = 'Nominal: ' + formatLogCurrency(tx.amt) + ' -> ' + formatLogCurrency(nextAmt);
      } else if (state.field === 'dsc') {
        var newDesc = rawText.slice(0, 200).trim();
        if (!newDesc) {
          sendTelegramMessage_(botToken, chatId, '⚠️ Keterangan tidak boleh kosong.');
          return;
        }
        nextDesc = newDesc;
        diffText = 'Keterangan: "' + tx.desc + '" -> "' + nextDesc + '"';
      } else if (state.field === 'dt') {
        var newDt = parseIndonesianDateInput_(rawText, ss);
        if (!newDt) {
          sendTelegramMessage_(botToken, chatId, '⚠️ Format tanggal tidak dikenali. Gunakan <code>YYYY-MM-DD</code> atau <code>DD/MM/YYYY</code>.');
          return;
        }
        nextDate = newDt;
        diffText = 'Tanggal: ' + tx.dateIso + ' -> ' + nextDate;
      }

      clearTelegramChatState_(chatId);
      var oldSnap = formatTxLogSnapshot(tx.kind === 'E', tx.dateIso, tx.desc, tx.cat, tx.amt);
      var rowArr = tx.kind === 'E' ? [nextDate, nextDesc, tx.cat, nextAmt] : [nextDate, nextDesc, nextAmt];
      var parsedVals = parseRowValues(rowArr, tx.kind === 'E');
      tx.sheet.getRange(tx.rowIndex, 1, 1, parsedVals.length).setValues([parsedVals]);
      appendLogDataEntries(ss, [{
        action: 'Edit Transaksi',
        sheetTarget: tx.sheetName,
        rowTarget: 'Baris ' + tx.rowIndex,
        previousData: oldSnap,
        newData: formatTxLogSnapshot(tx.kind === 'E', nextDate, nextDesc, tx.cat, nextAmt),
        summary: diffText,
        statusSource: 'Berhasil · Bot Telegram'
      }]);

      var updatedTx = readSingleSavedTx_(ss, tx.kind, tx.rowIndex);
      if (updatedTx) {
        var detailObj = buildSavedTxDetailPayload_(chatId, updatedTx, state.filter, state.page);
        sendTelegramMessage_(botToken, chatId, '✅ <b>Perubahan Tersimpan</b>\n\n' + detailObj.text, detailObj.replyMarkup);
      }
    } finally {
      lock.releaseLock();
    }
  }
}

function handleTelegramUpdate_(update, e, isPolling) {
  var botToken = getTelegramBotToken_();
  if (!botToken) return;

  if (!isPolling) {
    var configuredSecret = getTelegramWebhookSecret_();
    if (configuredSecret) {
      var reqSecret = String((e && e.parameter && e.parameter.tg_secret) || '');
      if (!constantTimeEqual(reqSecret, configuredSecret)) {
        return;
      }
    }
  }

  if (update.update_id !== undefined && update.update_id !== null) {
    var updKey = 'TG_UPD_' + String(update.update_id);
    var updCache = CacheService.getScriptCache();
    if (updCache.get(updKey)) {
      return;
    }
    updCache.put(updKey, '1', 300);
  }

  if (update.callback_query) {
    handleTelegramCallbackQuery_(botToken, update.callback_query);
    return;
  }

  var msg = update.message;
  if (!msg || (msg.from && msg.from.is_bot)) return;

  var chatId = String((msg.chat && msg.chat.id) || '').trim();
  if (!chatId) return;

  var allowedIds = getAllowedTelegramChatIds_();
  if (allowedIds.length === 0) {
    sendTelegramMessage_(
      botToken,
      chatId,
      '🔒 <b>Bot Belum Diotorisasi</b>\n\nChat ID Anda: <code>' + escapeTelegramHtml_(chatId) + '</code>\n\nTambahkan properti berikut di <b>Apps Script &gt; Project Settings &gt; Script Properties</b>:\n• <code>TELEGRAM_ALLOWED_CHAT_ID</code> = <code>' + escapeTelegramHtml_(chatId) + '</code>\n\nSetelah disimpan, kirim ulang catatan transaksi Anda.'
    );
    return;
  }

  if (!isTelegramChatAuthorized_(chatId)) {
    sendTelegramMessage_(
      botToken,
      chatId,
      '⛔ Akses ditolak. Chat ID Anda (<code>' + escapeTelegramHtml_(chatId) + '</code>) belum terdaftar di <code>TELEGRAM_ALLOWED_CHAT_ID</code>.'
    );
    return;
  }

  var rawText = String(msg.text || msg.caption || '').trim();
  var tgMediaInfo = null;
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    var bestPhoto = msg.photo[msg.photo.length - 1];
    if (bestPhoto && bestPhoto.file_id) {
      tgMediaInfo = { kind: 'image', fileId: bestPhoto.file_id, mimeType: 'image/jpeg' };
    }
  } else if (msg.document && msg.document.file_id && /^image\//i.test(String(msg.document.mime_type || ''))) {
    tgMediaInfo = {
      kind: 'image',
      fileId: msg.document.file_id,
      mimeType: String(msg.document.mime_type || 'image/jpeg')
    };
  } else if (msg.voice && msg.voice.file_id) {
    tgMediaInfo = {
      kind: 'audio',
      fileId: msg.voice.file_id,
      mimeType: String(msg.voice.mime_type || 'audio/ogg')
    };
  } else if (msg.audio && msg.audio.file_id) {
    tgMediaInfo = {
      kind: 'audio',
      fileId: msg.audio.file_id,
      mimeType: String(msg.audio.mime_type || 'audio/mpeg')
    };
  }

  if (!rawText && !tgMediaInfo) {
    var menuEmpty = buildTelegramMainMenuPayload_();
    sendTelegramMessage_(botToken, chatId, menuEmpty.text, menuEmpty.replyMarkup);
    return;
  }

  var ss = getTargetSpreadsheet_();
  if (!ss) {
    sendTelegramMessage_(
      botToken,
      chatId,
      '⚠️ <b>Spreadsheet Tidak Terhubung</b>\n\nPastikan kode Apps Script dipasang di Google Spreadsheet Anda atau isi TARGET_SPREADSHEET_ID di Pengaturan.'
    );
    return;
  }
  ensureRequiredSheetsAndColumns_(ss);

  if (tgMediaInfo) {
    clearTelegramChatState_(chatId);
    var mediaWaitMsg = sendTelegramMessage_(
      botToken,
      chatId,
      tgMediaInfo.kind === 'image'
        ? '⏳ <i>Membaca struk / nota dengan AI...</i>'
        : '⏳ <i>Mendengarkan & menganalisa pesan suara dengan AI...</i>'
    );
    var mediaWaitId = mediaWaitMsg && mediaWaitMsg.ok && mediaWaitMsg.result ? mediaWaitMsg.result.message_id : null;
    try {
      var tgFileRes = callTelegramApi_(botToken, 'getFile', { file_id: tgMediaInfo.fileId });
      var tgFilePath = tgFileRes && tgFileRes.ok && tgFileRes.result && tgFileRes.result.file_path
        ? String(tgFileRes.result.file_path)
        : '';
      if (!tgFilePath) {
        throw new Error((tgFileRes && tgFileRes.error) || 'Gagal mengunduh berkas dari Telegram.');
      }
      var dlRes = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + botToken + '/' + tgFilePath, {
        muteHttpExceptions: true
      });
      if (dlRes.getResponseCode() < 200 || dlRes.getResponseCode() >= 300) {
        throw new Error('Gagal mengunduh file media Telegram (' + dlRes.getResponseCode() + ').');
      }
      var mediaBlob = dlRes.getBlob();
      var mediaBase64 = Utilities.base64Encode(mediaBlob.getBytes());
      var mediaRefDate = getTzNowIso_(ss, 0);
      var mediaRules = readCategoryRulesFromSheet_(ss);
      var mediaAiRules = readAiRulesFromSheet_(ss);
      var mediaParseRes = parseMediaTransactionsCore_({
        mediaKind: tgMediaInfo.kind,
        base64Data: mediaBase64,
        mimeType: tgMediaInfo.mimeType || mediaBlob.getContentType(),
        caption: rawText,
        categoryRules: mediaRules,
        referenceDate: mediaRefDate,
        aiRules: mediaAiRules
      });
      if (!mediaParseRes.ok) {
        renderInteractivePayload_(botToken, chatId, mediaWaitId, {
          text: '⚠️ <b>Gagal Memproses ' + (tgMediaInfo.kind === 'image' ? 'Foto Struk' : 'Pesan Suara') + '</b>\n\n' +
            escapeTelegramHtml_(mediaParseRes.error || 'Terjadi kesalahan.'),
          replyMarkup: {
            inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:today' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
          }
        });
        return;
      }
      var mediaDraftId = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      var mediaDraftItems = [];
      for (var mdi = 0; mdi < mediaParseRes.transactions.length; mdi++) {
        var mSrc = mediaParseRes.transactions[mdi];
        mediaDraftItems.push({
          type: mSrc.type,
          date: mSrc.date,
          description: mSrc.description,
          category: mSrc.category,
          amount: mSrc.amount,
          note: mSrc.note || '',
          aiOriginalCategory: mSrc.type === 'pengeluaran' ? (mSrc.category || '') : ''
        });
      }
      annotateTelegramDraftDuplicates_(ss, mediaDraftItems);
      var mediaDraftPayload = {
        chatId: chatId,
        createdAt: Date.now(),
        usedApi: mediaParseRes.usedApi || '',
        sourceText: mediaParseRes.transcript || rawText || (tgMediaInfo.kind === 'image' ? 'Foto Struk' : 'Pesan Suara'),
        items: mediaDraftItems
      };
      CacheService.getScriptCache().put('TG_DRAFT_' + mediaDraftId, JSON.stringify(mediaDraftPayload), 900);
      var mediaPreviewObj = buildDraftPreviewPayload_(mediaDraftId, mediaDraftPayload);
      renderInteractivePayload_(botToken, chatId, mediaWaitId, mediaPreviewObj);
    } catch (tgMediaErr) {
      renderInteractivePayload_(botToken, chatId, mediaWaitId, {
        text: '⚠️ <b>Gagal Mengambil Media</b>\n\n' + escapeTelegramHtml_(String((tgMediaErr && tgMediaErr.message) || tgMediaErr)),
        replyMarkup: { inline_keyboard: [[{ text: '🏠 Menu', callback_data: 'm_home' }]] }
      });
    }
    return;
  }

  var cmdMatch = rawText.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  var noteToParse = rawText;

  if (cmdMatch) {
    clearTelegramChatState_(chatId);
    var cmd = String(cmdMatch[1] || '').toLowerCase();
    var cmdArg = String(cmdMatch[2] || '').trim();

    if (cmd === 'start' || cmd === 'help' || cmd === 'menu') {
      var menuPayload = buildTelegramMainMenuPayload_();
      sendTelegramMessage_(botToken, chatId, menuPayload.text, menuPayload.replyMarkup);
      return;
    }
    if (cmd === 'id') {
      sendTelegramMessage_(botToken, chatId, '🆔 Chat ID Anda: <code>' + escapeTelegramHtml_(chatId) + '</code>');
      return;
    }
    if (cmd === 'kategori') {
      var catRulesList = readCategoryRulesFromSheet_(ss);
      var catLines = ['🏷 <b>Daftar Kategori (Sheet KATEGORI)</b>', ''];
      if (catRulesList.length === 0) {
        catLines.push('<i>Daftar kategori di sheet KATEGORI masih kosong.</i>');
      } else {
        for (var cIdx = 0; cIdx < catRulesList.length; cIdx++) {
          var guideSuffix = catRulesList[cIdx].guide ? ' — <i>' + escapeTelegramHtml_(catRulesList[cIdx].guide.slice(0, 70)) + '</i>' : '';
          catLines.push((cIdx + 1) + '. <b>' + escapeTelegramHtml_(catRulesList[cIdx].name) + '</b>' + guideSuffix);
        }
      }
      sendTelegramMessage_(botToken, chatId, catLines.join('\n'), {
        inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:month' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
      });
      return;
    }
    if (cmd === 'hariini' || cmd === 'ringkasan') {
      var sumToday = buildTelegramSummaryPayload_(ss, 'today');
      sendTelegramMessage_(botToken, chatId, sumToday.text, sumToday.replyMarkup);
      return;
    }
    if (cmd === 'bulanini') {
      var sumMonth = buildTelegramSummaryPayload_(ss, 'month');
      sendTelegramMessage_(botToken, chatId, sumMonth.text, sumMonth.replyMarkup);
      return;
    }
    if (cmd === 'saldo') {
      var sumAll = buildTelegramSummaryPayload_(ss, 'all');
      sendTelegramMessage_(botToken, chatId, sumAll.text, sumAll.replyMarkup);
      return;
    }
    if (cmd === 'riwayat' || cmd === 'edit' || cmd === 'hapus' || cmd === 'terbaru') {
      var listObj = buildSavedTxListPayload_(ss, 'all', 0, cmdArg);
      sendTelegramMessage_(botToken, chatId, listObj.text, listObj.replyMarkup);
      return;
    }
    if (cmd === 'tanya') {
      if (!cmdArg) {
        sendTelegramMessage_(botToken, chatId, 'Ketik pertanyaan setelah /tanya, contoh:\n<code>/tanya berapa pengeluaran makan bulan ini?</code>');
        return;
      }
      var qaWait = sendTelegramMessage_(botToken, chatId, '⏳ <i>Menganalisa data keuangan...</i>');
      var qaWaitId = qaWait && qaWait.ok && qaWait.result ? qaWait.result.message_id : null;
      var qaRes = answerTelegramDataQuestion_(ss, cmdArg);
      var qaText = qaRes.ok
        ? '🤖 <b>Jawaban Data Keuangan</b>\n\n' + escapeTelegramHtml_(qaRes.answer)
        : '⚠️ <b>Gagal Menjawab</b>\n\n' + escapeTelegramHtml_(qaRes.error);
      var qaMarkup = {
        inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:month' }, { text: '📋 Riwayat', callback_data: 'tx_ls:all:0' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
      };
      renderInteractivePayload_(botToken, chatId, qaWaitId, { text: qaText, replyMarkup: qaMarkup });
      return;
    }
    if (cmd === 'catat' && cmdArg) {
      noteToParse = cmdArg;
    } else {
      var fallbackMenu = buildTelegramMainMenuPayload_();
      sendTelegramMessage_(botToken, chatId, 'Perintah tidak dikenali. Pilih menu di bawah atau kirim catatan transaksi langsung:', fallbackMenu.replyMarkup);
      return;
    }
  } else {
    var activeState = getTelegramChatState_(chatId);
    if (activeState) {
      handleTelegramStateInput_(botToken, chatId, ss, rawText, activeState);
      return;
    }

    if (isLikelyEditOrDeleteRequest_(rawText)) {
      var kw = rawText.replace(/^(?:edit|ubah|ganti|koreksi|revisi|hapus|delete)\s*(?:transaksi|data|catatan)?\s*/i, '').trim();
      var edListObj = buildSavedTxListPayload_(ss, 'all', 0, kw);
      sendTelegramMessage_(botToken, chatId, edListObj.text, edListObj.replyMarkup);
      return;
    }

    if (isLikelyQuestion_(rawText)) {
      var qWait = sendTelegramMessage_(botToken, chatId, '⏳ <i>Membaca ringkasan data...</i>');
      var qWaitId = qWait && qWait.ok && qWait.result ? qWait.result.message_id : null;
      var qRes = answerTelegramDataQuestion_(ss, rawText);
      var qText = qRes.ok
        ? '🤖 <b>Ringkasan & Jawaban AI</b>\n\n' + escapeTelegramHtml_(qRes.answer)
        : '⚠️ <b>Gagal Memproses Pertanyaan</b>\n\n' + escapeTelegramHtml_(qRes.error);
      var qMarkup = {
        inline_keyboard: [[{ text: '📊 Ringkasan Periode', callback_data: 'm_sum:month' }, { text: '📋 Edit / Hapus Data', callback_data: 'tx_ls:all:0' }]]
      };
      renderInteractivePayload_(botToken, chatId, qWaitId, { text: qText, replyMarkup: qMarkup });
      return;
    }
  }

  var waitRes = sendTelegramMessage_(botToken, chatId, '⏳ <i>Menganalisa catatan transaksi...</i>');
  var waitMsgId = waitRes && waitRes.ok && waitRes.result ? waitRes.result.message_id : null;

  var refDate = getTzNowIso_(ss, 0);
  var rules = readCategoryRulesFromSheet_(ss);
  var aiRules = readAiRulesFromSheet_(ss);
  var parseRes = parseTransactionsCore_(noteToParse, rules, refDate, aiRules);

  if (!parseRes.ok) {
    var errHtml = '⚠️ <b>Gagal Menganalisa Catatan</b>\n\n' + escapeTelegramHtml_(parseRes.error || 'Terjadi kesalahan.') +
      '\n\n<i>Tip: Jika ingin bertanya soal data keuangan, tambahkan tanda tanya (?) atau ketuk Menu di bawah.</i>';
    renderInteractivePayload_(botToken, chatId, waitMsgId, {
      text: errHtml,
      replyMarkup: {
        inline_keyboard: [[{ text: '📊 Ringkasan', callback_data: 'm_sum:today' }, { text: '📋 Riwayat · Edit', callback_data: 'tx_ls:all:0' }, { text: '🏠 Menu', callback_data: 'm_home' }]]
      }
    });
    return;
  }

  var draftId = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  var draftItems = [];
  for (var di = 0; di < parseRes.transactions.length; di++) {
    var srcItem = parseRes.transactions[di];
    draftItems.push({
      type: srcItem.type,
      date: srcItem.date,
      description: srcItem.description,
      category: srcItem.category,
      amount: srcItem.amount,
      note: srcItem.note || '',
      aiOriginalCategory: srcItem.type === 'pengeluaran' ? (srcItem.category || '') : ''
    });
  }
  annotateTelegramDraftDuplicates_(ss, draftItems);
  var draftPayload = {
    chatId: chatId,
    createdAt: Date.now(),
    usedApi: parseRes.usedApi || '',
    sourceText: noteToParse,
    items: draftItems
  };
  CacheService.getScriptCache().put('TG_DRAFT_' + draftId, JSON.stringify(draftPayload), 900);

  var previewObj = buildDraftPreviewPayload_(draftId, draftPayload);
  var finalRes = renderInteractivePayload_(botToken, chatId, waitMsgId, previewObj);

  if (!finalRes || !finalRes.ok) {
    callTelegramApi_(botToken, 'sendMessage', {
      chat_id: chatId,
      text: '⚠️ Gagal menampilkan pratinjau (' + String((finalRes && finalRes.error) || 'unknown') + '). Coba ulangi catatan Anda.'
    });
  }
}

function registerTelegramCommands_(botToken) {
  callTelegramApi_(botToken, 'setMyCommands', {
    commands: [
      { command: 'menu', description: 'Menu interaktif utama (Catat, Edit, Ringkasan)' },
      { command: 'riwayat', description: 'Lihat, edit, atau hapus transaksi tersimpan' },
      { command: 'ringkasan', description: 'Ringkasan interaktif harian, bulanan & saldo' },
      { command: 'hariini', description: 'Ringkasan transaksi hari ini' },
      { command: 'bulanini', description: 'Ringkasan transaksi bulan ini' },
      { command: 'saldo', description: 'Ringkasan saldo keseluruhan' },
      { command: 'tanya', description: 'Tanya AI tentang data keuangan Anda' },
      { command: 'kategori', description: 'Lihat daftar kategori' },
      { command: 'catat', description: 'Catat transaksi (berguna di grup)' },
      { command: 'id', description: 'Cek Chat ID Telegram Anda' },
      { command: 'help', description: 'Panduan penggunaan bot' }
    ]
  });
}

function prosesAntreanTelegram() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(300)) {
    return;
  }
  try {
    invalidateScriptPropsCache();
    var botToken = getTelegramBotToken_();
    if (!botToken) return;

    var props = PropertiesService.getScriptProperties();
    var offset = Number(props.getProperty('TG_UPDATE_OFFSET') || 0) || 0;

    var res = callTelegramApi_(botToken, 'getUpdates', {
      offset: offset,
      limit: 20,
      timeout: 0,
      allowed_updates: ['message', 'callback_query']
    });

    if (!res.ok && /webhook/i.test(String(res.error || ''))) {
      callTelegramApi_(botToken, 'deleteWebhook', { drop_pending_updates: false });
      res = callTelegramApi_(botToken, 'getUpdates', {
        offset: offset,
        limit: 20,
        timeout: 0,
        allowed_updates: ['message', 'callback_query']
      });
    }

    var updates = (res.ok && Array.isArray(res.result)) ? res.result : [];
    if (updates.length === 0) {
      return;
    }

    for (var i = 0; i < updates.length; i++) {
      var upd = updates[i];
      if (upd && typeof upd.update_id === 'number') {
        offset = upd.update_id + 1;
        props.setProperty('TG_UPDATE_OFFSET', String(offset));
      }
      try {
        handleTelegramUpdate_(upd, null, true);
      } catch (itemErr) {
        Logger.log('Error proses update Telegram: ' + String((itemErr && itemErr.message) || itemErr));
      }
    }

    var followStart = Date.now();
    while (Date.now() - followStart < 20000) {
      var followRes = callTelegramApi_(botToken, 'getUpdates', {
        offset: offset,
        limit: 10,
        timeout: 12,
        allowed_updates: ['message', 'callback_query']
      });
      var followUpdates = (followRes.ok && Array.isArray(followRes.result)) ? followRes.result : [];
      if (followUpdates.length === 0) {
        break;
      }
      for (var j = 0; j < followUpdates.length; j++) {
        var fUpd = followUpdates[j];
        if (fUpd && typeof fUpd.update_id === 'number') {
          offset = fUpd.update_id + 1;
          props.setProperty('TG_UPDATE_OFFSET', String(offset));
        }
        try {
          handleTelegramUpdate_(fUpd, null, true);
        } catch (fErr) {
          Logger.log('Error proses follow-up Telegram: ' + String((fErr && fErr.message) || fErr));
        }
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function aktifkanPollingTelegram() {
  invalidateScriptPropsCache();
  var botToken = getTelegramBotToken_();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN belum diatur di Project Settings > Script Properties.');
  }

  var delRes = callTelegramApi_(botToken, 'deleteWebhook', { drop_pending_updates: true });
  if (!delRes.ok) {
    throw new Error('Gagal membersihkan webhook lama Telegram: ' + delRes.error);
  }

  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'prosesAntreanTelegram') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('prosesAntreanTelegram')
    .timeBased()
    .everyMinutes(1)
    .create();

  registerTelegramCommands_(botToken);
  Logger.log('Bot Telegram (Mode Polling Apps Script tiap 1 menit) berhasil diaktifkan! Webhook lama (302 Found) telah dibersihkan.');
}

function hapusPollingTelegram() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'prosesAntreanTelegram') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed += 1;
    }
  }
  Logger.log('Trigger polling Telegram dihapus: ' + removed);
}

function aktifkanWebhookTelegram() {
  invalidateScriptPropsCache();
  var botToken = getTelegramBotToken_();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN belum diatur di Project Settings > Script Properties.');
  }

  var props = PropertiesService.getScriptProperties();
  var webhookUrl = String(props.getProperty('TELEGRAM_WEBHOOK_PROXY_URL') || props.getProperty('TELEGRAM_WEBAPP_URL') || '').trim();
  if (!webhookUrl) {
    throw new Error('Isi TELEGRAM_WEBHOOK_PROXY_URL terlebih dahulu (atau jalankan "aktifkanPollingTelegram" agar berjalan langsung di Apps Script tanpa server tambahan).');
  }
  if (/^https:\/\/script\.google\.com\//i.test(webhookUrl)) {
    throw new Error('Telegram menolak redirect 302 Found dari URL script.google.com secara langsung. Jalankan fungsi "aktifkanPollingTelegram" agar bot berjalan langsung di Apps Script tanpa proxy!');
  }
  if (!/^https:\/\//i.test(webhookUrl)) {
    throw new Error('URL webhook proxy harus diawali https://');
  }

  var secret = String(props.getProperty('TELEGRAM_WEBHOOK_SECRET') || '').trim();
  if (!secret || secret.length < 16) {
    secret = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('TELEGRAM_WEBHOOK_SECRET', secret);
  }

  var sep = webhookUrl.indexOf('?') === -1 ? '?' : '&';
  var fullWebhookUrl = webhookUrl + sep + 'tg_secret=' + encodeURIComponent(secret);

  var res = callTelegramApi_(botToken, 'setWebhook', {
    url: fullWebhookUrl,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true
  });
  if (!res.ok) {
    throw new Error('Gagal mengatur webhook Telegram: ' + res.error);
  }

  hapusPollingTelegram();
  registerTelegramCommands_(botToken);
  Logger.log('Webhook Bot Telegram berhasil diaktifkan ke proxy: ' + webhookUrl);
}

function cekStatusTelegram() {
  invalidateScriptPropsCache();
  var botToken = getTelegramBotToken_();
  var aiCfg = getAiProviderConfig_();
  var groqKeys = aiCfg.groqKeys;
  var allowedIds = getAllowedTelegramChatIds_();
  var triggers = ScriptApp.getProjectTriggers();
  var pollingCount = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'prosesAntreanTelegram') {
      pollingCount += 1;
    }
  }
  Logger.log('GEMINI_API_KEY terpasang: ' + (aiCfg.geminiKey ? 'YA (' + aiCfg.geminiKey.slice(0, 6) + '...)' : 'TIDAK') + ' | Status: ' + (aiCfg.geminiEnabled ? 'ON' : 'OFF'));
  Logger.log('GROQ_API_KEY terpasang: ' + (groqKeys.length > 0 ? 'YA (' + groqKeys.length + ' key)' : 'TIDAK') + ' | Status: ' + (aiCfg.groqEnabled ? 'ON' : 'OFF'));
  Logger.log('TELEGRAM_ALLOWED_CHAT_ID: ' + (allowedIds.length > 0 ? allowedIds.join(', ') : '(kosong)'));
  Logger.log('Trigger Polling Telegram aktif: ' + (pollingCount > 0 ? 'YA (' + pollingCount + ' trigger)' : 'TIDAK'));
  if (!botToken) {
    Logger.log('TELEGRAM_BOT_TOKEN: TIDAK TERPASANG');
    return;
  }
  var meRes = callTelegramApi_(botToken, 'getMe', {});
  Logger.log('Bot getMe: ' + JSON.stringify(meRes));
  var hookRes = callTelegramApi_(botToken, 'getWebhookInfo', {});
  Logger.log('Webhook Info: ' + JSON.stringify(hookRes));
}

function hapusWebhookTelegram() {
  invalidateScriptPropsCache();
  var botToken = getTelegramBotToken_();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN belum diatur di Project Settings > Script Properties.');
  }
  var res = callTelegramApi_(botToken, 'deleteWebhook', { drop_pending_updates: false });
  if (!res.ok) {
    throw new Error('Gagal menghapus webhook Telegram: ' + res.error);
  }
  Logger.log('Webhook Bot Telegram berhasil dihapus.');
}

function parseTxLogSnapshot_(isExpense, rawStr) {
  var s = String(rawStr || '').replace(/^'/, '').trim();
  if (!s || s === '(tidak ada)' || s === '(data baru)' || s === '(dihapus)' || s === '(data terhapus)') {
    return null;
  }
  var m = isExpense
    ? s.match(/^Tanggal:\s*(.*?)\s*\|\s*Keterangan:\s*([\s\S]*?)\s*\|\s*Kategori:\s*(.*?)\s*\|\s*Nominal:\s*(.+)$/i)
    : s.match(/^Tanggal:\s*(.*?)\s*\|\s*Keterangan:\s*([\s\S]*?)\s*\|\s*Nominal:\s*(.+)$/i);
  if (!m) return null;

  var rawDate = String(m[1] || '').trim();
  var normDate = normalizeLogDate(rawDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normDate)) return null;

  var rawDesc = String(m[2] || '').trim();
  var desc = rawDesc === '(kosong)' ? '' : rawDesc;

  var cat = '';
  var amtRaw = '';
  if (isExpense) {
    var rawCat = String(m[3] || '').trim();
    cat = rawCat === '(kosong)' ? '' : rawCat;
    amtRaw = String(m[4] || '').trim();
  } else {
    amtRaw = String(m[3] || '').trim();
  }
  var amt = parseLogAmount(amtRaw);
  if (!isFinite(amt) || amt <= 0) return null;

  return {
    date: normDate,
    desc: desc,
    cat: cat,
    amt: amt
  };
}

function parseCatLogSnapshot_(rawStr) {
  var s = String(rawStr || '').replace(/^'/, '').trim();
  if (!s || s === '(tidak ada)' || s === '(data baru)' || s === '(dihapus)') return null;
  var m = s.match(/^Kategori:\s*(.*?)\s*\|\s*Keterangan AI:\s*([\s\S]*?)(?:\s*\|\s*Icon:\s*(.+))?$/i);
  if (!m) return null;
  var name = String(m[1] || '').trim();
  if (!name) return null;
  var rawGuide = String(m[2] || '').trim();
  var guide = rawGuide === '(kosong)' ? '' : rawGuide;
  var icon = m[3] ? String(m[3] || '').trim() : '';
  return { name: name, guide: guide, icon: icon, hasIcon: Boolean(m[3]) };
}

function doesSheetRowMatchSnapshot_(sheet, rowIndex, isExpense, snap, tz) {
  if (!sheet || !snap || rowIndex < 2 || rowIndex > sheet.getLastRow()) return false;
  var range = sheet.getRange(rowIndex, 1, 1, isExpense ? 4 : 3);
  var vals = range.getValues()[0] || [];
  var disps = range.getDisplayValues()[0] || [];
  var dIso = extractSheetDateIso_(vals[0], disps[0], tz);
  var desc = String(disps[1] || vals[1] || '').trim();
  var amt = extractSheetNumber_(vals[isExpense ? 3 : 2], disps[isExpense ? 3 : 2]);
  if (dIso !== snap.date || desc !== snap.desc || amt !== snap.amt) return false;
  if (isExpense) {
    var cat = String(disps[2] || vals[2] || '').trim();
    if (cat !== snap.cat) return false;
  }
  return true;
}

function handleRestoreFromLog_(ss, body) {
  if (!ss) {
    return jsonOutput({ ok: false, error: 'Spreadsheet tidak terhubung.' });
  }
  var actionType = String(body.actionType || '').trim();
  var sheetTarget = String(body.sheetTarget || '').trim();
  var rowTarget = String(body.rowTarget || '').trim();
  var previousData = String(body.previousData || '').trim();
  var newData = String(body.newData || '').trim();

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
  } catch (eLock) {
    return jsonOutput({ ok: false, error: 'Server sedang sibuk memproses perubahan lain. Coba lagi.' });
  }

  try {
    if (actionType === 'Edit Kategori') {
      if (sheetTarget === 'KATEGORI (Icon)') {
        var iconMatch = previousData.replace(/^'/, '').match(/^Icon:\s*(.+)$/i);
        if (!iconMatch) {
          return jsonOutput({ ok: false, error: 'Snapshot icon kategori pada log tidak valid.' });
        }
        var prevIconRaw = String(iconMatch[1] || '').trim();
        var nextIconKey = prevIconRaw === 'Otomatis' ? '' : prevIconRaw;
        setCategoryIconInProps(rowTarget, nextIconKey, '', true);
        appendLogDataEntries(ss, [{
          action: 'Pulihkan Data',
          sheetTarget: 'KATEGORI (Icon)',
          rowTarget: rowTarget,
          previousData: newData,
          newData: previousData,
          summary: 'Memulihkan icon kategori "' + rowTarget + '" ke ' + (prevIconRaw || 'Otomatis'),
          statusSource: 'Berhasil · Web App (Pulihkan Log)'
        }]);
        return jsonOutput({ ok: true, message: 'Icon kategori "' + rowTarget + '" dipulihkan.' });
      }

      var prevCat = parseCatLogSnapshot_(previousData);
      var newCat = parseCatLogSnapshot_(newData);
      if (!prevCat || !newCat) {
        return jsonOutput({ ok: false, error: 'Snapshot kategori pada log tidak dapat dipulihkan.' });
      }
      var catSheet = findSheet(ss, 'KATEGORI');
      if (!catSheet || catSheet.getLastRow() < 1) {
        return jsonOutput({ ok: false, error: 'Sheet KATEGORI tidak ditemukan.' });
      }
      var catVals = catSheet.getRange(1, 1, catSheet.getLastRow(), 2).getDisplayValues();
      var reqCatRowM = rowTarget.match(/Baris\s+(\d+)/i);
      var targetCatRow = 0;
      if (reqCatRowM) {
        var rCand = Number(reqCatRowM[1]);
        if (rCand >= 1 && rCand <= catVals.length && String(catVals[rCand - 1][0] || '').trim().toLowerCase() === newCat.name.toLowerCase()) {
          targetCatRow = rCand;
        }
      }
      if (targetCatRow === 0) {
        for (var ci = 0; ci < catVals.length; ci++) {
          if (String(catVals[ci][0] || '').trim().toLowerCase() === newCat.name.toLowerCase()) {
            targetCatRow = ci + 1;
            break;
          }
        }
      }
      if (targetCatRow === 0) {
        return jsonOutput({ ok: false, error: 'Kategori "' + newCat.name + '" sudah tidak ada atau namanya telah diubah lagi.' });
      }
      if (prevCat.name.toLowerCase() !== newCat.name.toLowerCase()) {
        for (var di = 0; di < catVals.length; di++) {
          if (di + 1 === targetCatRow) continue;
          if (String(catVals[di][0] || '').trim().toLowerCase() === prevCat.name.toLowerCase()) {
            return jsonOutput({ ok: false, error: 'Tidak dapat memulihkan karena nama "' + prevCat.name + '" sudah dipakai di baris lain.' });
          }
        }
      }
      catSheet.getRange(targetCatRow, 1, 1, 2).setValues([[prevCat.name, prevCat.guide]]);
      setCategoryIconInProps(prevCat.name, prevCat.icon, newCat.name, prevCat.hasIcon);
      var syncedBack = 0;
      if (prevCat.name !== newCat.name && sheetTarget.indexOf('input PENGELUARAN') !== -1) {
        var expCatSh = findSheet(ss, 'input PENGELUARAN');
        if (expCatSh && expCatSh.getLastRow() >= 2) {
          var rngC = expCatSh.getRange(2, 3, expCatSh.getLastRow() - 1, 1);
          var valsC = rngC.getValues();
          var changedC = false;
          for (var ei = 0; ei < valsC.length; ei++) {
            if (String(valsC[ei][0] || '').trim().toLowerCase() === newCat.name.toLowerCase()) {
              valsC[ei][0] = prevCat.name;
              changedC = true;
              syncedBack += 1;
            }
          }
          if (changedC) rngC.setValues(valsC);
        }
      }
      appendLogDataEntries(ss, [{
        action: 'Pulihkan Data',
        sheetTarget: catSheet.getName() + (syncedBack > 0 ? ' + input PENGELUARAN' : ''),
        rowTarget: 'Baris ' + targetCatRow + (syncedBack > 0 ? ' (+' + syncedBack + ' transaksi)' : ''),
        previousData: newData,
        newData: previousData,
        summary: 'Memulihkan kategori "' + prevCat.name + '" dari riwayat perubahan' + (syncedBack > 0 ? ' (+' + syncedBack + ' transaksi)' : ''),
        statusSource: 'Berhasil · Web App (Pulihkan Log)'
      }]);
      return jsonOutput({ ok: true, message: 'Kategori "' + prevCat.name + '" berhasil dipulihkan.' });
    }

    var sheet = findSheet(ss, sheetTarget);
    if (!sheet) {
      return jsonOutput({ ok: false, error: 'Sheet tujuan tidak ditemukan: ' + sheetTarget });
    }
    var sheetLower = sheet.getName().toLowerCase();
    var isExpense = sheetLower.indexOf('pengeluaran') !== -1;
    var isIncome = sheetLower.indexOf('pemasukan') !== -1;
    if (!isExpense && !isIncome) {
      return jsonOutput({ ok: false, error: 'Entri log pada sheet "' + sheetTarget + '" tidak mendukung pemulihan otomatis.' });
    }

    var prevSnap = parseTxLogSnapshot_(isExpense, previousData);
    if (!prevSnap) {
      return jsonOutput({ ok: false, error: 'Snapshot "Data Sebelumnya" tidak valid atau tidak berisi transaksi yang dapat dipulihkan.' });
    }

    var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'Asia/Jakarta';
    var restoreRowArr = isExpense
      ? [prevSnap.date, prevSnap.desc, prevSnap.cat, prevSnap.amt]
      : [prevSnap.date, prevSnap.desc, prevSnap.amt];
    var restoreVals = parseRowValues(restoreRowArr, isExpense);

    if (actionType === 'Hapus Transaksi') {
      var colA = sheet.getRange(1, 1, sheet.getMaxRows(), 1).getValues();
      var lastNonEmpty = 1;
      for (var ca = colA.length - 1; ca >= 0; ca--) {
        if (String(colA[ca][0]).trim() !== '') { lastNonEmpty = ca + 1; break; }
      }
      var insertedRow = lastNonEmpty + 1;
      sheet.getRange(insertedRow, 1, 1, restoreVals.length).setValues([restoreVals]);
      appendLogDataEntries(ss, [{
        action: 'Pulihkan Data',
        sheetTarget: sheet.getName(),
        rowTarget: 'Baris ' + insertedRow,
        previousData: '(data terhapus)',
        newData: formatTxLogSnapshot(isExpense, prevSnap.date, prevSnap.desc, prevSnap.cat, prevSnap.amt),
        summary: 'Memulihkan transaksi terhapus ke baris ' + insertedRow + ' (' + (prevSnap.desc || 'Tanpa keterangan') + ' · ' + formatLogCurrency(prevSnap.amt) + ')',
        statusSource: 'Berhasil · Web App (Pulihkan Log)'
      }]);
      return jsonOutput({
        ok: true,
        restoredRowIndex: insertedRow,
        message: 'Transaksi "' + (prevSnap.desc || 'Tanpa keterangan') + '" berhasil dipulihkan ke ' + sheet.getName() + ' (Baris ' + insertedRow + ').'
      });
    }

    if (actionType === 'Edit Transaksi' || actionType === 'Pulihkan Data') {
      var currSnap = parseTxLogSnapshot_(isExpense, newData);
      if (!currSnap) {
        return jsonOutput({ ok: false, error: 'Snapshot "Data Sesudahnya" tidak valid untuk verifikasi pemulihan.' });
      }
      var reqRowM = rowTarget.match(/Baris\s+(\d+)/i);
      var reqRow = reqRowM ? Number(reqRowM[1]) : 0;
      var matchedRow = 0;

      if (reqRow >= 2 && doesSheetRowMatchSnapshot_(sheet, reqRow, isExpense, currSnap, tz)) {
        matchedRow = reqRow;
      } else {
        var maxRow = sheet.getLastRow();
        for (var sr = maxRow; sr >= 2; sr--) {
          if (doesSheetRowMatchSnapshot_(sheet, sr, isExpense, currSnap, tz)) {
            matchedRow = sr;
            break;
          }
        }
      }

      if (matchedRow === 0) {
        return jsonOutput({
          ok: false,
          error: 'Baris transaksi di Google Sheets tidak lagi cocok dengan "Data Sesudahnya" (kemungkinan sudah diubah lagi atau dihapus). Pulihkan entri log yang lebih baru terlebih dahulu.'
        });
      }

      sheet.getRange(matchedRow, 1, 1, restoreVals.length).setValues([restoreVals]);
      appendLogDataEntries(ss, [{
        action: 'Pulihkan Data',
        sheetTarget: sheet.getName(),
        rowTarget: 'Baris ' + matchedRow,
        previousData: formatTxLogSnapshot(isExpense, currSnap.date, currSnap.desc, currSnap.cat, currSnap.amt),
        newData: formatTxLogSnapshot(isExpense, prevSnap.date, prevSnap.desc, prevSnap.cat, prevSnap.amt),
        summary: 'Mengembalikan baris ' + matchedRow + ' ke kondisi sebelum perubahan (' + (prevSnap.desc || 'Tanpa keterangan') + ' · ' + formatLogCurrency(prevSnap.amt) + ')',
        statusSource: 'Berhasil · Web App (Pulihkan Log)'
      }]);
      return jsonOutput({
        ok: true,
        restoredRowIndex: matchedRow,
        message: 'Baris ' + matchedRow + ' di ' + sheet.getName() + ' berhasil dikembalikan ke data sebelumnya.'
      });
    }

    return jsonOutput({ ok: false, error: 'Jenis log "' + actionType + '" tidak mendukung pemulihan.' });
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  invalidateScriptPropsCache();
  _currentWebDeviceLabel = '';
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (body && typeof body === 'object' && !body.action && (body.message || body.callback_query)) {
      _currentWebDeviceLabel = '';
      try {
        handleTelegramUpdate_(body, e);
      } catch (tgErr) {
        var tgErrText = String((tgErr && tgErr.message) || tgErr || 'Unknown error');
        Logger.log('Error Telegram webhook: ' + tgErrText);
        try {
          var errChatId = String(
            (body.message && body.message.chat && body.message.chat.id) ||
            (body.callback_query && body.callback_query.message && body.callback_query.message.chat && body.callback_query.message.chat.id) ||
            ''
          ).trim();
          var errToken = getTelegramBotToken_();
          if (errToken && errChatId && isTelegramChatAuthorized_(errChatId)) {
            callTelegramApi_(errToken, 'sendMessage', {
              chat_id: errChatId,
              text: '⚠️ Terjadi kesalahan saat memproses pesan di Apps Script: ' + tgErrText
            });
          }
        } catch (ignoreNotifyErr) {}
      }
      return jsonOutput({ ok: true });
    }

    _currentWebDeviceLabel = cleanWebDeviceLabel_(body && body.deviceLabel);

    if (body.action === 'getAuthStatus') {
      var authDisabledNow = isAuthDisabled_();
      var settingsLockDisabledNow = isSettingsAuthDisabled_();
      var cfgPass = getConfiguredPassword();
      var cfgSettingsPass = getConfiguredSettingsPassword_();
      return jsonOutput({
        ok: true,
        loginEnabled: !authDisabledNow,
        settingsLockEnabled: !settingsLockDisabledNow,
        passwordConfigured: Boolean(cfgPass && cfgPass !== 'GANTI_SANDI_ANDA'),
        settingsPasswordConfigured: Boolean(cfgSettingsPass)
      });
    }

    if (body.action === 'verifyPassword') {
      var expected = getConfiguredPassword();
      if (!expected || expected === 'GANTI_SANDI_ANDA') {
        return jsonOutput({
          ok: false,
          error: 'Sandi belum diatur di Apps Script. Ubah ACCESS_PASSWORD terlebih dahulu lalu Deploy New Version.'
        });
      }
      var supplied = String(body.password || '');
      if (constantTimeEqual(supplied, expected)) {
        var sessionMinutes = getConfiguredSessionMinutes(body.sessionDurationMinutes);
        var expiresAt = Date.now() + sessionMinutes * 60 * 1000;
        var token = signSessionToken(expiresAt);
        return jsonOutput({
          ok: true,
          token: token,
          expiresAt: expiresAt,
          sessionDurationMinutes: sessionMinutes
        });
      }
      return jsonOutput({ ok: false, error: 'Sandi yang Anda masukkan salah.' });
    }

    var authDisabled = isAuthDisabled_();
    var auth = verifySessionToken(body.token);
    if (!authDisabled && !auth) {
      return jsonOutput({
        ok: false,
        unauthorized: true,
        error: 'Sesi Anda telah berakhir atau belum masuk. Silakan masukkan sandi kembali.'
      });
    }

    if (body.action === 'ping') {
      return jsonOutput({ ok: true, loginEnabled: !authDisabled });
    }

    if (body.action === 'getDataRevision') {
      return jsonOutput({
        ok: true,
        revision: computeDataRevision_(getTargetSpreadsheet_())
      });
    }

    if (body.action === 'getAiProviderSettings') {
      var aiGetSummary = getAiProviderSummary_();
      aiGetSummary.ok = true;
      return jsonOutput(aiGetSummary);
    }

    if (body.action === 'updateAiProviderSettings') {
      var prevAiCfg = getAiProviderConfig_();
      var nextGeminiEnabled = body.geminiEnabled !== undefined
        ? Boolean(body.geminiEnabled)
        : prevAiCfg.geminiEnabled;
      var nextGroqEnabled = body.groqEnabled !== undefined
        ? Boolean(body.groqEnabled)
        : prevAiCfg.groqEnabled;

      var aiProps = PropertiesService.getScriptProperties();
      aiProps.setProperty('AI_GEMINI_ENABLED', nextGeminiEnabled ? 'true' : 'false');
      aiProps.setProperty('AI_GROQ_ENABLED', nextGroqEnabled ? 'true' : 'false');
      invalidateScriptPropsCache();

      if (prevAiCfg.geminiEnabled !== nextGeminiEnabled || prevAiCfg.groqEnabled !== nextGroqEnabled) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan AI',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (AI_GEMINI_ENABLED / AI_GROQ_ENABLED)',
          previousData: 'Gemini AI: ' + (prevAiCfg.geminiEnabled ? 'ON' : 'OFF') + ' | Groq AI: ' + (prevAiCfg.groqEnabled ? 'ON' : 'OFF'),
          newData: 'Gemini AI: ' + (nextGeminiEnabled ? 'ON' : 'OFF') + ' | Groq AI: ' + (nextGroqEnabled ? 'ON' : 'OFF'),
          summary: 'Mengubah status mesin AI (Web App & Bot Telegram): Gemini ' + (nextGeminiEnabled ? 'ON' : 'OFF') + ', Groq ' + (nextGroqEnabled ? 'ON' : 'OFF')
        }]);
      }

      var aiUpdSummary = getAiProviderSummary_();
      aiUpdSummary.ok = true;
      return jsonOutput(aiUpdSummary);
    }

    if (body.action === 'getNotificationSettings') {
      var notifGetSummary = getNotificationSettingsSummary_();
      notifGetSummary.ok = true;
      return jsonOutput(notifGetSummary);
    }

    if (body.action === 'updateNotificationSettings') {
      var prevTgNotifEnabled = isTelegramWebNotifEnabled_();
      var nextTgNotifEnabled = body.telegramWebNotifEnabled !== undefined
        ? Boolean(body.telegramWebNotifEnabled)
        : prevTgNotifEnabled;

      var notifProps = PropertiesService.getScriptProperties();
      notifProps.setProperty('TELEGRAM_WEB_NOTIF_ENABLED', nextTgNotifEnabled ? 'true' : 'false');
      invalidateScriptPropsCache();

      if (prevTgNotifEnabled !== nextTgNotifEnabled) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan Notifikasi',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (TELEGRAM_WEB_NOTIF_ENABLED)',
          previousData: 'Notifikasi Bot Telegram: ' + (prevTgNotifEnabled ? 'ON' : 'OFF'),
          newData: 'Notifikasi Bot Telegram: ' + (nextTgNotifEnabled ? 'ON' : 'OFF'),
          summary: 'Mengubah notifikasi perubahan Web App ke Bot Telegram menjadi ' + (nextTgNotifEnabled ? 'ON' : 'OFF')
        }]);
      }

      var notifUpdSummary = getNotificationSettingsSummary_();
      notifUpdSummary.ok = true;
      return jsonOutput(notifUpdSummary);
    }

    if (body.action === 'updateAiApiKeys') {
      var prevKeyCfg = getAiProviderConfig_();
      var keyProps = PropertiesService.getScriptProperties();
      var keyLogs = [];

      if (body.clearGeminiKey === true) {
        keyProps.deleteProperty('GEMINI_API_KEY');
        keyProps.deleteProperty('FASTEST_GEMINI_V6_ID');
        keyProps.deleteProperty('FASTEST_GEMINI_V6_TAG');
        keyLogs.push('GEMINI_API_KEY dihapus');
      } else if (body.geminiApiKey !== undefined) {
        var newGeminiKey = String(body.geminiApiKey || '').trim();
        if (!newGeminiKey || newGeminiKey.length < 10 || /[\r\n]/.test(newGeminiKey)) {
          return jsonOutput({
            ok: false,
            error: 'Format GEMINI_API_KEY tidak valid. Pastikan Anda menyalin API key lengkap tanpa baris baru.'
          });
        }
        keyProps.setProperty('GEMINI_API_KEY', newGeminiKey);
        keyProps.deleteProperty('FASTEST_GEMINI_V6_ID');
        keyProps.deleteProperty('FASTEST_GEMINI_V6_TAG');
        keyLogs.push('GEMINI_API_KEY diperbarui (' + maskSecretHint_(newGeminiKey) + ')');
      }

      if (body.clearGroqKey === true) {
        keyProps.deleteProperty('GROQ_API_KEY');
        keyProps.deleteProperty('GROQ_API_KEY_2');
        keyProps.deleteProperty('GROQ_API_KEY_BACKUP');
        keyLogs.push('GROQ_API_KEY dihapus');
      } else if (body.groqApiKey !== undefined) {
        var parsedGroqList = parseKeyListProp_(body.groqApiKey);
        if (parsedGroqList.length === 0) {
          return jsonOutput({
            ok: false,
            error: 'GROQ_API_KEY tidak boleh kosong. Masukkan minimal 1 API key Groq.'
          });
        }
        for (var gk = 0; gk < parsedGroqList.length; gk++) {
          if (parsedGroqList[gk].length < 10) {
            return jsonOutput({
              ok: false,
              error: 'Format GROQ_API_KEY tidak valid. Pastikan Anda menyalin API key Groq lengkap.'
            });
          }
        }
        keyProps.setProperty('GROQ_API_KEY', parsedGroqList.join(', '));
        keyProps.deleteProperty('GROQ_API_KEY_2');
        keyProps.deleteProperty('GROQ_API_KEY_BACKUP');
        keyLogs.push(
          'GROQ_API_KEY diperbarui (' +
            parsedGroqList.length +
            ' key: ' +
            maskSecretHint_(parsedGroqList[0]) +
            ')'
        );
      }

      invalidateScriptPropsCache();

      if (keyLogs.length > 0) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan API Key',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (API Key AI)',
          previousData:
            'Gemini: ' + (prevKeyCfg.geminiConfigured ? maskSecretHint_(prevKeyCfg.geminiKey) : '(kosong)') +
            ' | Groq: ' + (prevKeyCfg.groqConfigured ? prevKeyCfg.groqKeyCount + ' key' : '(kosong)'),
          newData: keyLogs.join(' | '),
          summary: keyLogs.join('; ')
        }]);
      }

      var afterKeySummary = getAiProviderSummary_();
      afterKeySummary.ok = true;
      return jsonOutput(afterKeySummary);
    }

    if (body.action === 'getTelegramSettings') {
      var tgGetSummary = getTelegramSettingsSummary_();
      tgGetSummary.ok = true;
      return jsonOutput(tgGetSummary);
    }

    if (body.action === 'updateTelegramSettings') {
      var prevTgToken = getTelegramBotToken_();
      var prevTgChats = getAllowedTelegramChatIds_().join(', ');
      var tgProps = PropertiesService.getScriptProperties();
      var tgLogs = [];
      var verifiedBotUsername = '';

      if (body.clearTelegramBotToken === true) {
        tgProps.deleteProperty('TELEGRAM_BOT_TOKEN');
        tgLogs.push('TELEGRAM_BOT_TOKEN dihapus');
      } else if (body.telegramBotToken !== undefined) {
        var newTgToken = String(body.telegramBotToken || '').trim();
        if (!/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(newTgToken)) {
          return jsonOutput({
            ok: false,
            error: 'Format Token Bot Telegram tidak valid. Token dari @BotFather biasanya berbentuk angka:huruf (contoh: 123456789:AAH...).'
          });
        }
        var verifyMe = callTelegramApi_(newTgToken, 'getMe', {});
        if (!verifyMe.ok) {
          return jsonOutput({
            ok: false,
            error: 'Token Bot Telegram ditolak oleh server Telegram: ' + (verifyMe.error || 'Token tidak valid')
          });
        }
        verifiedBotUsername = verifyMe.result && verifyMe.result.username
          ? '@' + String(verifyMe.result.username)
          : '';
        tgProps.setProperty('TELEGRAM_BOT_TOKEN', newTgToken);
        try {
          registerTelegramCommands_(newTgToken);
        } catch (ignoreCmdErr) {}
        tgLogs.push(
          'TELEGRAM_BOT_TOKEN diperbarui (' +
            maskSecretHint_(newTgToken) +
            (verifiedBotUsername ? ' · ' + verifiedBotUsername : '') +
            ')'
        );
      }

      if (body.telegramAllowedChatIds !== undefined) {
        var parsedChatIds = parseKeyListProp_(body.telegramAllowedChatIds);
        for (var ci = 0; ci < parsedChatIds.length; ci++) {
          if (!/^-?\d{4,20}$/.test(parsedChatIds[ci])) {
            return jsonOutput({
              ok: false,
              error: 'Chat ID Telegram tidak valid ("' + parsedChatIds[ci] + '"). Chat ID harus berupa angka (boleh diawali tanda - untuk grup), pisahkan dengan koma jika lebih dari satu.'
            });
          }
        }
        if (parsedChatIds.length === 0) {
          tgProps.deleteProperty('TELEGRAM_ALLOWED_CHAT_ID');
          tgLogs.push('TELEGRAM_ALLOWED_CHAT_ID dikosongkan');
        } else {
          tgProps.setProperty('TELEGRAM_ALLOWED_CHAT_ID', parsedChatIds.join(', '));
          tgLogs.push('TELEGRAM_ALLOWED_CHAT_ID diatur (' + parsedChatIds.length + ' chat)');
        }
      }

      invalidateScriptPropsCache();

      if (tgLogs.length > 0) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan Telegram',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (Bot Telegram)',
          previousData:
            'Token: ' + (prevTgToken ? maskSecretHint_(prevTgToken) : '(kosong)') +
            ' | Chat ID: ' + (prevTgChats || '(kosong)'),
          newData: tgLogs.join(' | '),
          summary: tgLogs.join('; ')
        }]);
      }

      var tgUpdSummary = getTelegramSettingsSummary_();
      tgUpdSummary.ok = true;
      if (verifiedBotUsername) {
        tgUpdSummary.botUsername = verifiedBotUsername;
      }
      return jsonOutput(tgUpdSummary);
    }

    if (body.action === 'verifySettingsPassword') {
      if (isSettingsAuthDisabled_()) {
        return jsonOutput({ ok: true, mode: 'disabled' });
      }
      var customSettingsPass = getConfiguredSettingsPassword_();
      var dashboardPass = getConfiguredPassword();
      var hasDashboardPass = Boolean(dashboardPass && dashboardPass !== 'GANTI_SANDI_ANDA');
      var expectedSettingsPass = customSettingsPass || (hasDashboardPass ? dashboardPass : '');
      if (!expectedSettingsPass) {
        return jsonOutput({
          ok: false,
          needsSettingsPasswordSetup: true,
          error: 'Sandi pengaturan belum diatur. Silakan buat sandi baru terlebih dahulu.'
        });
      }
      var suppliedSettingsPass = String(body.password || '');
      if (constantTimeEqual(suppliedSettingsPass, expectedSettingsPass)) {
        return jsonOutput({
          ok: true,
          mode: customSettingsPass ? 'custom' : 'dashboard'
        });
      }
      return jsonOutput({
        ok: false,
        error: 'Sandi pengaturan yang Anda masukkan salah.'
      });
    }

    if (body.action === 'updateSettingsLockMode') {
      var enableSettingsLock = body.enabled !== false;
      var slProps = PropertiesService.getScriptProperties();
      var wasSettingsDisabled = isSettingsAuthDisabled_();
      var slCustomPass = getConfiguredSettingsPassword_();
      var slDashPass = getConfiguredPassword();
      var slHasDash = Boolean(slDashPass && slDashPass !== 'GANTI_SANDI_ANDA');
      var slActiveExpected = slCustomPass || (slHasDash ? slDashPass : '');

      if (!enableSettingsLock) {
        if (!wasSettingsDisabled && slActiveExpected) {
          var suppliedSlCurr = String(body.currentPassword || '');
          if (!constantTimeEqual(suppliedSlCurr, slActiveExpected)) {
            return jsonOutput({
              ok: false,
              error: 'Sandi pengaturan saat ini yang Anda masukkan tidak sesuai.'
            });
          }
        }
        slProps.setProperty('SETTINGS_AUTH_DISABLED', 'true');
        invalidateScriptPropsCache();
        if (!wasSettingsDisabled) {
          appendLogDataEntries(getTargetSpreadsheet_(), [{
            action: 'Pengaturan Kunci',
            sheetTarget: 'Pengaturan Sistem',
            rowTarget: 'Script Properties (SETTINGS_AUTH_DISABLED)',
            previousData: 'Sandi Pengaturan: Aktif',
            newData: 'Sandi Pengaturan: Nonaktif (akses langsung)',
            summary: 'Menonaktifkan kunci sandi untuk membuka tab Pengaturan'
          }]);
        }
        return jsonOutput({
          ok: true,
          settingsLockEnabled: false
        });
      }

      var newLockPass = String(body.newPassword || '').trim();
      if (!slActiveExpected) {
        if (!newLockPass) {
          return jsonOutput({
            ok: false,
            needsSettingsPasswordSetup: true,
            error: 'Buat sandi pengaturan baru (minimal 4 karakter) sebelum mengaktifkan kunci sandi Pengaturan.'
          });
        }
        if (newLockPass.length < 4 || newLockPass.length > 128) {
          return jsonOutput({
            ok: false,
            needsSettingsPasswordSetup: true,
            error: 'Sandi pengaturan baru harus terdiri dari 4 hingga 128 karakter.'
          });
        }
        slProps.setProperty('SETTINGS_PASSWORD', newLockPass);
      }

      slProps.deleteProperty('SETTINGS_AUTH_DISABLED');
      invalidateScriptPropsCache();
      if (wasSettingsDisabled || newLockPass) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan Kunci',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (SETTINGS_AUTH_DISABLED)',
          previousData: 'Sandi Pengaturan: Nonaktif',
          newData: 'Sandi Pengaturan: Aktif' + (newLockPass ? ' · Sandi baru dibuat' : ''),
          summary: 'Mengaktifkan kembali kunci sandi tab Pengaturan'
        }]);
      }
      return jsonOutput({
        ok: true,
        settingsLockEnabled: true,
        settingsPasswordConfigured: Boolean(getConfiguredSettingsPassword_())
      });
    }

    if (body.action === 'updateSettingsPassword') {
      var settingsProps = PropertiesService.getScriptProperties();
      var existingCustomSettingsPass = getConfiguredSettingsPassword_();
      var existingDashPass = getConfiguredPassword();
      var hasDashPass = Boolean(existingDashPass && existingDashPass !== 'GANTI_SANDI_ANDA');
      var activeExpectedPass = existingCustomSettingsPass || (hasDashPass ? existingDashPass : '');
      var settingsMode = body.mode === 'followDashboard' ? 'followDashboard' : 'custom';

      if (activeExpectedPass && !isSettingsAuthDisabled_()) {
        var suppliedCurr = String(body.currentPassword || '');
        if (!constantTimeEqual(suppliedCurr, activeExpectedPass)) {
          return jsonOutput({
            ok: false,
            error: 'Sandi saat ini yang Anda masukkan tidak sesuai.'
          });
        }
      }

      if (settingsMode === 'followDashboard') {
        if (!hasDashPass) {
          return jsonOutput({
            ok: false,
            error: 'Sandi dashboard (ACCESS_PASSWORD) belum diatur sehingga sandi khusus pengaturan tetap diperlukan.'
          });
        }
        settingsProps.deleteProperty('SETTINGS_PASSWORD');
        invalidateScriptPropsCache();
        if (existingCustomSettingsPass) {
          appendLogDataEntries(getTargetSpreadsheet_(), [{
            action: 'Ubah Sandi Pengaturan',
            sheetTarget: 'Pengaturan Sistem',
            rowTarget: 'Script Properties (SETTINGS_PASSWORD)',
            previousData: 'Sandi khusus pengaturan aktif',
            newData: 'Mengikuti sandi masuk dashboard',
            summary: 'Mengembalikan sandi masuk Pengaturan agar mengikuti sandi dashboard'
          }]);
        }
        return jsonOutput({
          ok: true,
          settingsPasswordConfigured: false
        });
      }

      var newSettingsPass = String(body.newPassword || '').trim();
      if (newSettingsPass.length < 4 || newSettingsPass.length > 128) {
        return jsonOutput({
          ok: false,
          error: 'Sandi pengaturan harus terdiri dari 4 hingga 128 karakter.'
        });
      }
      settingsProps.setProperty('SETTINGS_PASSWORD', newSettingsPass);
      invalidateScriptPropsCache();
      appendLogDataEntries(getTargetSpreadsheet_(), [{
        action: 'Ubah Sandi Pengaturan',
        sheetTarget: 'Pengaturan Sistem',
        rowTarget: 'Script Properties (SETTINGS_PASSWORD)',
        previousData: existingCustomSettingsPass ? 'Sandi khusus pengaturan lama (disembunyikan)' : 'Mengikuti sandi dashboard / belum diatur',
        newData: 'Sandi khusus pengaturan diperbarui (' + newSettingsPass.length + ' karakter)',
        summary: 'Mengatur sandi khusus untuk membuka tab Pengaturan'
      }]);
      return jsonOutput({
        ok: true,
        settingsPasswordConfigured: true
      });
    }

    if (body.action === 'updateAuthMode') {
      var enableLogin = body.enabled !== false;
      var authProps = PropertiesService.getScriptProperties();

      if (!enableLogin) {
        if (!authDisabled) {
          var confirmPass = String(body.currentPassword || '');
          var expectedForDisable = getConfiguredPassword();
          if (!constantTimeEqual(confirmPass, expectedForDisable)) {
            return jsonOutput({
              ok: false,
              error: 'Sandi saat ini yang Anda masukkan tidak sesuai.'
            });
          }
        }
        authProps.setProperty('AUTH_DISABLED', 'true');
        invalidateScriptPropsCache();
        if (!authDisabled) {
          appendLogDataEntries(getTargetSpreadsheet_(), [{
            action: 'Pengaturan Login',
            sheetTarget: 'Pengaturan Sistem',
            rowTarget: 'Script Properties (AUTH_DISABLED)',
            previousData: 'Fitur Login: Aktif (wajib sandi)',
            newData: 'Fitur Login: Nonaktif (akses langsung)',
            summary: 'Menonaktifkan fitur login sandi melalui menu Pengaturan Web App'
          }]);
        }
        return jsonOutput({
          ok: true,
          loginEnabled: false
        });
      }

      var currentConfiguredPass = getConfiguredPassword();
      var needsPassSetup = !currentConfiguredPass || currentConfiguredPass === 'GANTI_SANDI_ANDA';
      var suppliedNewPass = String(body.newPassword || '').trim();
      var passChangedOnEnable = false;

      if (needsPassSetup) {
        if (!suppliedNewPass) {
          return jsonOutput({
            ok: false,
            needsPasswordSetup: true,
            error: 'Sandi masuk belum diatur di Apps Script. Buat sandi baru minimal 4 karakter untuk mengaktifkan login.'
          });
        }
        if (suppliedNewPass.length < 4 || suppliedNewPass.length > 128 || suppliedNewPass === 'GANTI_SANDI_ANDA') {
          return jsonOutput({
            ok: false,
            needsPasswordSetup: true,
            error: 'Sandi baru harus terdiri dari 4 hingga 128 karakter.'
          });
        }
        authProps.setProperty('ACCESS_PASSWORD', suppliedNewPass);
        authProps.setProperty('SESSION_SECRET', Utilities.getUuid() + '-' + Utilities.getUuid());
        passChangedOnEnable = true;
      }

      authProps.deleteProperty('AUTH_DISABLED');
      invalidateScriptPropsCache();

      var enMinutes = getConfiguredSessionMinutes(body.sessionDurationMinutes);
      var enExpiresAt = Date.now() + enMinutes * 60 * 1000;
      var enToken = signSessionToken(enExpiresAt);

      if (authDisabled || passChangedOnEnable) {
        appendLogDataEntries(getTargetSpreadsheet_(), [{
          action: 'Pengaturan Login',
          sheetTarget: 'Pengaturan Sistem',
          rowTarget: 'Script Properties (AUTH_DISABLED)',
          previousData: 'Fitur Login: Nonaktif (akses langsung)',
          newData: 'Fitur Login: Aktif (wajib sandi)' + (passChangedOnEnable ? ' · Sandi baru dibuat' : ''),
          summary: 'Mengaktifkan kembali fitur login sandi melalui menu Pengaturan Web App'
        }]);
      }

      return jsonOutput({
        ok: true,
        loginEnabled: true,
        token: enToken,
        expiresAt: enExpiresAt,
        sessionDurationMinutes: enMinutes
      });
    }

    if (body.action === 'changePassword') {
      var currentPass = String(body.currentPassword || '');
      var expectedPass = getConfiguredPassword();
      if (!constantTimeEqual(currentPass, expectedPass)) {
        return jsonOutput({
          ok: false,
          error: 'Sandi saat ini yang Anda masukkan tidak sesuai.'
        });
      }
      var newPass = String(body.newPassword || '').trim();
      if (newPass.length < 4 || newPass.length > 128 || newPass === 'GANTI_SANDI_ANDA') {
        return jsonOutput({
          ok: false,
          error: 'Sandi baru harus terdiri dari 4 hingga 128 karakter.'
        });
      }
      var props = PropertiesService.getScriptProperties();
      props.setProperty('ACCESS_PASSWORD', newPass);
      props.setProperty('SESSION_SECRET', Utilities.getUuid() + '-' + Utilities.getUuid());
      invalidateScriptPropsCache();
      var chMinutes = getConfiguredSessionMinutes(body.sessionDurationMinutes);
      var nextExpiresAt = Date.now() + chMinutes * 60 * 1000;
      var nextToken = signSessionToken(nextExpiresAt);
      appendLogDataEntries(getTargetSpreadsheet_(), [{
        action: 'Ubah Sandi',
        sheetTarget: 'Pengaturan Sistem',
        rowTarget: 'Script Properties (ACCESS_PASSWORD)',
        previousData: 'Sandi akses lama (disembunyikan demi keamanan)',
        newData: 'Sandi akses baru diperbarui (' + newPass.length + ' karakter)',
        summary: 'Mengubah sandi masuk Web App dan merotasi token sesi aktif'
      }]);
      return jsonOutput({
        ok: true,
        token: nextToken,
        expiresAt: nextExpiresAt,
        sessionDurationMinutes: chMinutes
      });
    }

    if (body.action === 'updateSessionDuration') {
      var nextMinutes = normalizeSessionMinutes(body.minutes);
      if (nextMinutes === null) {
        return jsonOutput({
          ok: false,
          error: 'Durasi sesi harus antara 5 menit hingga 10080 menit (7 hari).'
        });
      }
      var prevMinutes = getConfiguredSessionMinutes(null);
      PropertiesService.getScriptProperties().setProperty('SESSION_TTL_MINUTES', String(nextMinutes));
      invalidateScriptPropsCache();
      var refreshedExpiresAt = Date.now() + nextMinutes * 60 * 1000;
      var refreshedToken = signSessionToken(refreshedExpiresAt);
      appendLogDataEntries(getTargetSpreadsheet_(), [{
        action: 'Ubah Durasi Sesi',
        sheetTarget: 'Pengaturan Sistem',
        rowTarget: 'Script Properties (SESSION_TTL_MINUTES)',
        previousData: prevMinutes + ' menit',
        newData: nextMinutes + ' menit',
        summary: prevMinutes === nextMinutes
          ? 'Menetapkan ulang durasi sesi logout otomatis (' + nextMinutes + ' menit)'
          : 'Mengubah durasi sesi logout otomatis: ' + prevMinutes + ' menit -> ' + nextMinutes + ' menit'
      }]);
      return jsonOutput({
        ok: true,
        token: refreshedToken,
        expiresAt: refreshedExpiresAt,
        sessionDurationMinutes: nextMinutes
      });
    }

    if (body.action === 'setSpreadsheetConfig') {
      var rawSsInput = String(body.spreadsheetId || '').trim();
      var cfgProps = PropertiesService.getScriptProperties();
      var targetConfigSs = null;

      if (!rawSsInput) {
        cfgProps.deleteProperty('TARGET_SPREADSHEET_ID');
        invalidateScriptPropsCache();
        targetConfigSs = SpreadsheetApp.getActiveSpreadsheet();
        if (!targetConfigSs) {
          return jsonOutput({
            ok: false,
            error: 'Spreadsheet bawaan tidak ditemukan. Masukkan ID atau link Google Spreadsheet baru.'
          });
        }
      } else {
        var cleanTargetId = extractSpreadsheetId_(rawSsInput);
        if (!cleanTargetId) {
          return jsonOutput({
            ok: false,
            error: 'Format ID atau URL Google Spreadsheet tidak valid.'
          });
        }
        try {
          targetConfigSs = SpreadsheetApp.openById(cleanTargetId);
        } catch (openCfgErr) {
          return jsonOutput({
            ok: false,
            error: 'Tidak dapat membuka Spreadsheet tersebut. Pastikan ID benar dan akun Google pemilik Apps Script memiliki izin edit.'
          });
        }
        cfgProps.setProperty('TARGET_SPREADSHEET_ID', cleanTargetId);
        invalidateScriptPropsCache();
      }

      var createdOnBind = ensureRequiredSheetsAndColumns_(targetConfigSs);
      bumpDataRevision_();
      appendLogDataEntries(targetConfigSs, [{
        action: 'Hubungkan Spreadsheet',
        sheetTarget: 'Pengaturan Sistem',
        rowTarget: targetConfigSs.getName() || 'Spreadsheet Baru',
        previousData: 'Konfigurasi spreadsheet sebelumnya',
        newData: 'Terhubung ke "' + (targetConfigSs.getName() || 'Spreadsheet') + '"' + (createdOnBind.length > 0 ? ' (Sheet dibuat: ' + createdOnBind.join(', ') + ')' : ''),
        summary: 'Mengatur koneksi spreadsheet tujuan dan memeriksa struktur sheet otomatis'
      }]);
      return jsonOutput({
        ok: true,
        spreadsheetTitle: targetConfigSs.getName(),
        spreadsheetUrl: targetConfigSs.getUrl(),
        scriptEditorUrl: getAppsScriptEditorUrl_(),
        hasCustomSpreadsheetTarget: Boolean(rawSsInput),
        createdSheets: createdOnBind
      });
    }

    if (body.action === 'initializeSheets') {
      var ssInit = getTargetSpreadsheet_();
      if (!ssInit) {
        return jsonOutput({ ok: false, error: 'Spreadsheet tujuan tidak ditemukan.' });
      }
      var createdInit = ensureRequiredSheetsAndColumns_(ssInit);
      if (createdInit.length > 0) {
        bumpDataRevision_();
        appendLogDataEntries(ssInit, [{
          action: 'Inisialisasi Sheet',
          sheetTarget: createdInit.join(', '),
          rowTarget: 'Struktur Otomatis',
          previousData: '(belum lengkap)',
          newData: 'Sheet dibuat otomatis: ' + createdInit.join(', '),
          summary: 'Membuat sheet & kolom wajib yang belum ada secara otomatis'
        }]);
      }
      return jsonOutput({
        ok: true,
        spreadsheetTitle: ssInit.getName(),
        spreadsheetUrl: ssInit.getUrl(),
        scriptEditorUrl: getAppsScriptEditorUrl_(),
        createdSheets: createdInit
      });
    }

    if (body.action === 'readAll') {
      var ssRead = getTargetSpreadsheet_();
      if (!ssRead) {
        return jsonOutput({
          ok: false,
          error: 'Spreadsheet tujuan tidak ditemukan. Hubungkan ID Spreadsheet di Pengaturan -> Sheet & Log.'
        });
      }
      ensureRequiredSheetsAndColumns_(ssRead);
      return jsonOutput({
        ok: true,
        revision: computeDataRevision_(ssRead),
        spreadsheetTitle: ssRead.getName(),
        spreadsheetId: '',
        spreadsheetUrl: ssRead.getUrl(),
        scriptEditorUrl: getAppsScriptEditorUrl_(),
        hasCustomSpreadsheetTarget: Boolean(getScriptPropsMap()['TARGET_SPREADSHEET_ID']),
        categoryRows: readSheetDisplayRows(ssRead, 'KATEGORI', 2),
        aiRuleRows: readSheetDisplayRows(ssRead, AI_RULE_SHEET_NAME, 3),
        expenseRows: readSheetDisplayRows(ssRead, 'input PENGELUARAN', 4),
        incomeRows: readSheetDisplayRows(ssRead, 'input PEMASUKAN', 3),
        logRows: readTopSheetDisplayRows(ssRead, LOG_SHEET_NAME, LOG_DATA_HEADERS.length, 201),
        categoryIcons: getCategoryIconsMap()
      });
    }

    if (
      body.action === 'addAiRule' ||
      body.action === 'updateAiRule' ||
      body.action === 'deleteAiRule' ||
      body.action === 'resetAiRules'
    ) {
      var aiRuleLock = LockService.getScriptLock();
      try {
        aiRuleLock.waitLock(8000);
      } catch (eAiLock) {
        return jsonOutput({
          ok: false,
          busy: true,
          error: 'Server sedang sibuk memproses perubahan lain. Silakan coba lagi sebentar.'
        });
      }
      try {
        var ssRule = getTargetSpreadsheet_();
        ensureRequiredSheetsAndColumns_(ssRule);
        var ruleSheet = findSheet(ssRule, body.sheetTitle || AI_RULE_SHEET_NAME);
        if (!ruleSheet) {
          return jsonOutput({ ok: false, error: 'Sheet ATURAN_AI tidak ditemukan.' });
        }

        if (body.action === 'resetAiRules') {
          var lastRuleReset = ruleSheet.getLastRow();
          var prevCountReset = lastRuleReset > 1 ? lastRuleReset - 1 : 0;
          if (lastRuleReset > 1) {
            ruleSheet.deleteRows(2, lastRuleReset - 1);
          }
          ruleSheet.getRange(1, 1, 1, 3).setValues([['judul aturan', 'isi aturan', 'aktif']]);
          ruleSheet.getRange(2, 1, DEFAULT_AI_RULES_SEED_.length, 3).setValues(DEFAULT_AI_RULES_SEED_);
          appendLogDataEntries(ssRule, [{
            action: 'Reset Aturan AI',
            sheetTarget: ruleSheet.getName(),
            rowTarget: DEFAULT_AI_RULES_SEED_.length + ' aturan bawaan',
            previousData: prevCountReset + ' aturan sebelumnya',
            newData: DEFAULT_AI_RULES_SEED_.length + ' aturan bawaan aktif',
            summary: 'Mengembalikan daftar aturan AI ke setelan bawaan (' + DEFAULT_AI_RULES_SEED_.length + ' aturan)'
          }]);
          return jsonOutput({ ok: true, count: DEFAULT_AI_RULES_SEED_.length });
        }

        if (body.action === 'addAiRule') {
          var newRuleTitle = String(body.title || '').trim();
          var newRuleInst = String(body.instruction || '').trim();
          var newRuleEnabled = body.enabled !== false;
          if (!newRuleTitle || newRuleTitle.length > 80) {
            return jsonOutput({ ok: false, error: 'Judul aturan wajib diisi (maksimal 80 karakter).' });
          }
          if (!newRuleInst || newRuleInst.length > 500) {
            return jsonOutput({ ok: false, error: 'Isi instruksi aturan wajib diisi (maksimal 500 karakter).' });
          }
          var lastRuleAdd = ruleSheet.getLastRow();
          var existingRuleColA = lastRuleAdd > 0 ? ruleSheet.getRange(1, 1, lastRuleAdd, 1).getDisplayValues() : [];
          var lastNonEmptyRuleRow = 0;
          for (var raIdx = 0; raIdx < existingRuleColA.length; raIdx++) {
            var rCell = String(existingRuleColA[raIdx][0] || '').trim();
            if (rCell !== '') {
              lastNonEmptyRuleRow = raIdx + 1;
              var rNorm = rCell.toLowerCase();
              if (!(raIdx === 0 && (rNorm === 'judul aturan' || rNorm === 'aturan')) && rNorm === newRuleTitle.toLowerCase()) {
                return jsonOutput({ ok: false, error: 'Aturan dengan judul "' + rCell + '" sudah ada.' });
              }
            }
          }
          if (lastNonEmptyRuleRow === 0) {
            ruleSheet.getRange(1, 1, 1, 3).setValues([['judul aturan', 'isi aturan', 'aktif']]);
            lastNonEmptyRuleRow = 1;
          }
          var insertRuleRow = lastNonEmptyRuleRow + 1;
          var enabledLabelAdd = newRuleEnabled ? 'AKTIF' : 'NONAKTIF';
          ruleSheet.getRange(insertRuleRow, 1, 1, 3).setValues([[newRuleTitle, newRuleInst, enabledLabelAdd]]);
          appendLogDataEntries(ssRule, [{
            action: 'Tambah Aturan AI',
            sheetTarget: ruleSheet.getName(),
            rowTarget: 'Baris ' + insertRuleRow,
            previousData: '(data baru)',
            newData: 'Aturan: ' + newRuleTitle + ' [' + enabledLabelAdd + '] | Isi: ' + newRuleInst,
            summary: 'Menambah aturan AI baru "' + newRuleTitle + '" (' + enabledLabelAdd + ')'
          }]);
          return jsonOutput({ ok: true, rowIndex: insertRuleRow });
        }

        var lastRuleUpd = ruleSheet.getLastRow();
        if (lastRuleUpd < 1) {
          return jsonOutput({ ok: false, error: 'Data aturan AI belum tersedia di sheet ATURAN_AI.' });
        }
        var ruleCols = ruleSheet.getRange(1, 1, lastRuleUpd, 3).getDisplayValues();
        var oldRuleTitle = String(body.oldTitle || body.title || '').trim();
        var reqRuleRow = Number(body.rowIndex);
        var targetRuleRow = 0;
        if (isFinite(reqRuleRow) && reqRuleRow >= 2 && reqRuleRow <= lastRuleUpd) {
          var rowTitleAtReq = String(ruleCols[reqRuleRow - 1][0] || '').trim();
          if (!oldRuleTitle || rowTitleAtReq.toLowerCase() === oldRuleTitle.toLowerCase()) {
            targetRuleRow = reqRuleRow;
          }
        }
        if (targetRuleRow === 0 && oldRuleTitle) {
          for (var rfIdx = 1; rfIdx < ruleCols.length; rfIdx++) {
            var candR = String(ruleCols[rfIdx][0] || '').trim();
            if (candR && candR.toLowerCase() === oldRuleTitle.toLowerCase()) {
              targetRuleRow = rfIdx + 1;
              break;
            }
          }
        }
        if (targetRuleRow === 0) {
          return jsonOutput({ ok: false, error: 'Aturan AI "' + oldRuleTitle + '" tidak ditemukan di sheet ATURAN_AI.' });
        }

        var prevRuleTitle = String(ruleCols[targetRuleRow - 1][0] || '').trim();
        var prevRuleInst = String(ruleCols[targetRuleRow - 1][1] || '').trim();
        var prevRuleEnabledLabel = parseAiRuleEnabledCell_(ruleCols[targetRuleRow - 1][2]) ? 'AKTIF' : 'NONAKTIF';

        if (body.action === 'deleteAiRule') {
          ruleSheet.deleteRow(targetRuleRow);
          appendLogDataEntries(ssRule, [{
            action: 'Hapus Aturan AI',
            sheetTarget: ruleSheet.getName(),
            rowTarget: 'Baris ' + targetRuleRow,
            previousData: 'Aturan: ' + prevRuleTitle + ' [' + prevRuleEnabledLabel + '] | Isi: ' + prevRuleInst,
            newData: '(dihapus)',
            summary: 'Menghapus aturan AI "' + prevRuleTitle + '"'
          }]);
          return jsonOutput({ ok: true });
        }

        var updRuleTitle = String(body.title || '').trim();
        var updRuleInst = String(body.instruction || '').trim();
        var updRuleEnabled = body.enabled !== false;
        if (!updRuleTitle || updRuleTitle.length > 80) {
          return jsonOutput({ ok: false, error: 'Judul aturan wajib diisi (maksimal 80 karakter).' });
        }
        if (!updRuleInst || updRuleInst.length > 500) {
          return jsonOutput({ ok: false, error: 'Isi instruksi aturan wajib diisi (maksimal 500 karakter).' });
        }
        for (var rdIdx = 0; rdIdx < ruleCols.length; rdIdx++) {
          if (rdIdx + 1 === targetRuleRow) continue;
          var otherRuleTitle = String(ruleCols[rdIdx][0] || '').trim();
          var otherRuleNorm = otherRuleTitle.toLowerCase();
          if (rdIdx === 0 && (otherRuleNorm === 'judul aturan' || otherRuleNorm === 'aturan')) continue;
          if (otherRuleTitle && otherRuleNorm === updRuleTitle.toLowerCase()) {
            return jsonOutput({ ok: false, error: 'Judul aturan "' + otherRuleTitle + '" sudah digunakan di baris lain.' });
          }
        }
        var nextRuleEnabledLabel = updRuleEnabled ? 'AKTIF' : 'NONAKTIF';
        ruleSheet.getRange(targetRuleRow, 1, 1, 3).setValues([[updRuleTitle, updRuleInst, nextRuleEnabledLabel]]);
        appendLogDataEntries(ssRule, [{
          action: 'Edit Aturan AI',
          sheetTarget: ruleSheet.getName(),
          rowTarget: 'Baris ' + targetRuleRow,
          previousData: 'Aturan: ' + prevRuleTitle + ' [' + prevRuleEnabledLabel + '] | Isi: ' + prevRuleInst,
          newData: 'Aturan: ' + updRuleTitle + ' [' + nextRuleEnabledLabel + '] | Isi: ' + updRuleInst,
          summary: 'Memperbarui aturan AI "' + updRuleTitle + '" (' + nextRuleEnabledLabel + ')'
        }]);
        return jsonOutput({ ok: true, rowIndex: targetRuleRow });
      } finally {
        aiRuleLock.releaseLock();
      }
    }

    if (body.action === 'addCategory' || body.action === 'updateCategoryIcon' || body.action === 'updateCategory' || body.action === 'appendCategoryKeywords') {
      var catLock = LockService.getScriptLock();
      try {
        catLock.waitLock(8000);
      } catch (eCatLock) {
        return jsonOutput({
          ok: false,
          busy: true,
          error: 'Server sedang sibuk memproses perubahan lain. Silakan coba lagi sebentar.'
        });
      }
      try {
        if (body.action === 'addCategory') {
          var ssCatAdd = getTargetSpreadsheet_();
          var catSheetAdd = findSheet(ssCatAdd, body.sheetTitle || 'KATEGORI');
          if (!catSheetAdd) {
            ensureRequiredSheetsAndColumns_(ssCatAdd);
            catSheetAdd = findSheet(ssCatAdd, body.sheetTitle || 'KATEGORI');
          }
          if (!catSheetAdd) {
            return jsonOutput({ ok: false, error: 'Sheet KATEGORI tidak ditemukan.' });
          }
          var newCatName = String(body.name || '').trim();
          var newCatGuide = String(body.guide || '').trim();
          if (!newCatName || newCatName.length > 80) {
            return jsonOutput({ ok: false, error: 'Nama kategori wajib diisi (maksimal 80 karakter).' });
          }
          if (newCatGuide.length > 500) {
            return jsonOutput({ ok: false, error: 'Keterangan kategori maksimal 500 karakter.' });
          }
          var lastCatAdd = catSheetAdd.getLastRow();
          var existingColA = lastCatAdd > 0 ? catSheetAdd.getRange(1, 1, lastCatAdd, 1).getDisplayValues() : [];
          var lastNonEmptyCatRow = 0;
          for (var caIdx = 0; caIdx < existingColA.length; caIdx++) {
            var cCell = String(existingColA[caIdx][0] || '').trim();
            if (cCell !== '') {
              lastNonEmptyCatRow = caIdx + 1;
              var cNorm = cCell.toLowerCase();
              if (!(caIdx === 0 && (cNorm === 'kategori' || cNorm === 'category')) && cNorm === newCatName.toLowerCase()) {
                return jsonOutput({ ok: false, error: 'Kategori "' + cCell + '" sudah ada di sheet KATEGORI.' });
              }
            }
          }
          if (lastNonEmptyCatRow === 0) {
            catSheetAdd.getRange(1, 1, 1, 2).setValues([['kategori', 'keterangan kategori']]);
            lastNonEmptyCatRow = 1;
          }
          var insertCatRow = lastNonEmptyCatRow + 1;
          catSheetAdd.getRange(insertCatRow, 1, 1, 2).setValues([[newCatName, newCatGuide]]);
          var newCatIcon = typeof body.iconKey === 'string' ? String(body.iconKey || '').trim() : '';
          if (newCatIcon) {
            setCategoryIconInProps(newCatName, newCatIcon, '', true);
          }
          appendLogDataEntries(ssCatAdd, [{
            action: 'Tambah Kategori',
            sheetTarget: catSheetAdd.getName(),
            rowTarget: 'Baris ' + insertCatRow,
            previousData: '(data baru)',
            newData: 'Kategori: ' + newCatName + ' | Keterangan AI: ' + (newCatGuide || '(kosong)') + (newCatIcon ? ' | Icon: ' + newCatIcon : ''),
            summary: 'Menambah kategori baru "' + newCatName + '"' + (newCatGuide ? ' beserta keterangan acuan AI' : '')
          }]);
          return jsonOutput({ ok: true, rowIndex: insertCatRow });
        }

        if (body.action === 'updateCategoryIcon') {
          var iconCatName = String(body.name || '').trim();
          if (!iconCatName || iconCatName.length > 80) {
            return jsonOutput({ ok: false, error: 'Nama kategori tidak valid.' });
          }
          var nextIconVal = String(body.iconKey || '').trim().slice(0, 60);
          var iconRes = setCategoryIconInProps(iconCatName, nextIconVal, '', true);
          if (iconRes.prevIcon !== iconRes.nextIcon) {
            appendLogDataEntries(getTargetSpreadsheet_(), [{
              action: 'Edit Kategori',
              sheetTarget: 'KATEGORI (Icon)',
              rowTarget: iconCatName,
              previousData: 'Icon: ' + (iconRes.prevIcon || 'Otomatis'),
              newData: 'Icon: ' + (iconRes.nextIcon || 'Otomatis'),
              summary: 'Mengubah icon kategori "' + iconCatName + '": ' + (iconRes.prevIcon || 'Otomatis') + ' -> ' + (iconRes.nextIcon || 'Otomatis')
            }]);
          }
          return jsonOutput({ ok: true });
        }

        if (body.action === 'appendCategoryKeywords') {
          var ssCatKw = getTargetSpreadsheet_();
          var kwCoreRes = appendCategoryKeywordsCore_(
            ssCatKw,
            body.sheetTitle || 'KATEGORI',
            body.categoryName,
            body.keywords,
            'Berhasil · Web App'
          );
          if (!kwCoreRes.ok) {
            return jsonOutput({ ok: false, error: kwCoreRes.error || 'Gagal memperbarui keterangan kategori.' });
          }
          return jsonOutput({
            ok: true,
            rowIndex: kwCoreRes.rowIndex,
            updatedGuide: kwCoreRes.updatedGuide,
            addedKeywords: kwCoreRes.addedKeywords
          });
        }

        var ssCatUpd = getTargetSpreadsheet_();
        var catSheetUpd = findSheet(ssCatUpd, body.sheetTitle || 'KATEGORI');
        if (!catSheetUpd) {
          ensureRequiredSheetsAndColumns_(ssCatUpd);
          catSheetUpd = findSheet(ssCatUpd, body.sheetTitle || 'KATEGORI');
        }
        if (!catSheetUpd) {
          return jsonOutput({ ok: false, error: 'Sheet KATEGORI tidak ditemukan.' });
        }
        var oldCatName = String(body.oldName || '').trim();
        var updCatName = String(body.name || '').trim();
        var updCatGuide = String(body.guide || '').trim();
        if (!updCatName || updCatName.length > 80) {
          return jsonOutput({ ok: false, error: 'Nama kategori wajib diisi (maksimal 80 karakter).' });
        }
        if (updCatGuide.length > 500) {
          return jsonOutput({ ok: false, error: 'Keterangan kategori maksimal 500 karakter.' });
        }
        var lastCatUpd = catSheetUpd.getLastRow();
        if (lastCatUpd < 1) {
          return jsonOutput({ ok: false, error: 'Data kategori belum tersedia di sheet KATEGORI.' });
        }
        var catCols = catSheetUpd.getRange(1, 1, lastCatUpd, 2).getDisplayValues();
        var reqCatRow = Number(body.rowIndex);
        var targetCatRow = 0;
        if (isFinite(reqCatRow) && reqCatRow >= 1 && reqCatRow <= lastCatUpd) {
          var rowAtReq = String(catCols[reqCatRow - 1][0] || '').trim();
          if (!oldCatName || rowAtReq.toLowerCase() === oldCatName.toLowerCase()) {
            targetCatRow = reqCatRow;
          }
        }
        if (targetCatRow === 0 && oldCatName) {
          for (var fIdx = 0; fIdx < catCols.length; fIdx++) {
            var cand = String(catCols[fIdx][0] || '').trim();
            if (cand && cand.toLowerCase() === oldCatName.toLowerCase()) {
              targetCatRow = fIdx + 1;
              break;
            }
          }
        }
        if (targetCatRow === 0) {
          return jsonOutput({ ok: false, error: 'Kategori "' + oldCatName + '" tidak ditemukan di sheet KATEGORI.' });
        }
        for (var dIdx = 0; dIdx < catCols.length; dIdx++) {
          if (dIdx + 1 === targetCatRow) continue;
          var otherCat = String(catCols[dIdx][0] || '').trim();
          var otherNorm = otherCat.toLowerCase();
          if (dIdx === 0 && (otherNorm === 'kategori' || otherNorm === 'category')) continue;
          if (otherCat && otherNorm === updCatName.toLowerCase()) {
            return jsonOutput({ ok: false, error: 'Nama kategori "' + otherCat + '" sudah digunakan di baris lain.' });
          }
        }
        var prevCatNameLog = String(catCols[targetCatRow - 1][0] || '').trim();
        var prevCatGuideLog = String(catCols[targetCatRow - 1][1] || '').trim();
        catSheetUpd.getRange(targetCatRow, 1, 1, 2).setValues([[updCatName, updCatGuide]]);

        var syncedExpenseCount = 0;
        if (body.syncExpenseRows === true && oldCatName && oldCatName !== updCatName) {
          var expCatSheet = findSheet(ssCatUpd, 'input PENGELUARAN');
          if (expCatSheet && expCatSheet.getLastRow() >= 2) {
            var expRowsCount = expCatSheet.getLastRow() - 1;
            var expCatRange = expCatSheet.getRange(2, 3, expRowsCount, 1);
            var expCatValues = expCatRange.getValues();
            var anyChanged = false;
            for (var eIdx = 0; eIdx < expCatValues.length; eIdx++) {
              var existingCatVal = String(expCatValues[eIdx][0] || '').trim();
              if (existingCatVal.toLowerCase() === oldCatName.toLowerCase()) {
                expCatValues[eIdx][0] = updCatName;
                anyChanged = true;
                syncedExpenseCount += 1;
              }
            }
            if (anyChanged) {
              expCatRange.setValues(expCatValues);
            }
          }
        }
        var hasExplicitIcon = typeof body.iconKey === 'string';
        var iconSyncRes = setCategoryIconInProps(
          updCatName,
          hasExplicitIcon ? body.iconKey : '',
          prevCatNameLog || oldCatName,
          hasExplicitIcon
        );
        var catDiffs = [];
        if (prevCatNameLog !== updCatName) {
          catDiffs.push('Nama: "' + prevCatNameLog + '" -> "' + updCatName + '"');
        }
        if (prevCatGuideLog !== updCatGuide) {
          catDiffs.push('Keterangan AI: "' + (prevCatGuideLog || '(kosong)') + '" -> "' + (updCatGuide || '(kosong)') + '"');
        }
        if (hasExplicitIcon && iconSyncRes.prevIcon !== iconSyncRes.nextIcon) {
          catDiffs.push('Icon: ' + (iconSyncRes.prevIcon || 'Otomatis') + ' -> ' + (iconSyncRes.nextIcon || 'Otomatis'));
        }
        if (syncedExpenseCount > 0) {
          catDiffs.push('Menyesuaikan ' + syncedExpenseCount + ' baris pada input PENGELUARAN');
        }
        appendLogDataEntries(ssCatUpd, [{
          action: 'Edit Kategori',
          sheetTarget: catSheetUpd.getName() + (syncedExpenseCount > 0 ? ' + input PENGELUARAN' : ''),
          rowTarget: 'Baris ' + targetCatRow + (syncedExpenseCount > 0 ? ' (+' + syncedExpenseCount + ' transaksi)' : ''),
          previousData: 'Kategori: ' + prevCatNameLog + ' | Keterangan AI: ' + (prevCatGuideLog || '(kosong)') + (iconSyncRes.prevIcon ? ' | Icon: ' + iconSyncRes.prevIcon : ''),
          newData: 'Kategori: ' + updCatName + ' | Keterangan AI: ' + (updCatGuide || '(kosong)') + (iconSyncRes.nextIcon ? ' | Icon: ' + iconSyncRes.nextIcon : ''),
          summary: catDiffs.length > 0 ? catDiffs.join('; ') : 'Menyimpan ulang kategori "' + updCatName + '" tanpa perubahan isi'
        }]);
        return jsonOutput({
          ok: true,
          rowIndex: targetCatRow,
          updatedTransactionsCount: syncedExpenseCount
        });
      } finally {
        catLock.releaseLock();
      }
    }

    if (body.action === 'parseTransactions') {
      return handleParseTransactions(body);
    }

    if (body.action === 'parseReceiptImage') {
      return handleParseReceiptImage(body);
    }

    if (body.action === 'parseAudioTransactions') {
      return handleParseAudioTransactions(body);
    }

    if (body.action === 'customizeAppearance') {
      return handleCustomizeAppearance_(body);
    }

    if (body.action === 'restoreFromLog') {
      return handleRestoreFromLog_(getTargetSpreadsheet_(), body);
    }

    var txLock = LockService.getScriptLock();
    try {
      txLock.waitLock(8000);
    } catch (eTxLock) {
      return jsonOutput({
        ok: false,
        busy: true,
        error: 'Server sedang sibuk memproses perubahan lain (mungkin dari Bot Telegram atau perangkat lain). Silakan coba lagi.'
      });
    }

    try {
      var ss = getTargetSpreadsheet_();
      var sheet = findSheet(ss, body.sheetTitle);
      if (!sheet) {
        ensureRequiredSheetsAndColumns_(ss);
        sheet = findSheet(ss, body.sheetTitle);
      }
      if (!sheet) {
        return jsonOutput({ ok: false, error: 'Sheet tidak ditemukan: ' + body.sheetTitle });
      }
      var sheetLower = sheet.getName().toLowerCase();
      var isExpense = sheetLower.indexOf('pengeluaran') !== -1;
      var isIncome = sheetLower.indexOf('pemasukan') !== -1;
      if (!isExpense && !isIncome) {
        return jsonOutput({ ok: false, error: 'Sheet tujuan tidak diizinkan: ' + body.sheetTitle });
      }

      var readRowSnapshot = function(rowIdx) {
        var disp = sheet.getRange(rowIdx, 1, 1, isExpense ? 4 : 3).getDisplayValues()[0] || [];
        var rawDateDisp = String(disp[0] || '').trim();
        return {
          dateNorm: normalizeLogDate(rawDateDisp),
          rawDate: rawDateDisp,
          desc: String(disp[1] || '').trim(),
          cat: isExpense ? String(disp[2] || '').trim() : '',
          amt: parseLogAmount(disp[isExpense ? 3 : 2])
        };
      };

      var snapshotMatches = function(actual, expected) {
        if (!expected || typeof expected !== 'object') return true;
        var expDateNorm = normalizeLogDate(expected.date) || String(expected.date || '').trim();
        var expRawDate = String(expected.rawDate || '').trim();
        if (expDateNorm || expRawDate) {
          var dateOk =
            (expDateNorm && (actual.dateNorm === expDateNorm || actual.rawDate === expDateNorm)) ||
            (expRawDate && actual.rawDate === expRawDate);
          if (!dateOk) return false;
        }
        if (expected.description !== undefined) {
          if (actual.desc !== String(expected.description || '').trim()) return false;
        }
        if (isExpense && expected.category !== undefined) {
          if (actual.cat.toLowerCase() !== String(expected.category || '').trim().toLowerCase()) return false;
        }
        if (expected.amount !== undefined) {
          var expAmt = Math.round(Number(expected.amount) || 0);
          if (expAmt > 0 && actual.amt !== expAmt) return false;
        }
        return true;
      };

      if (body.action === 'append') {
        if (!Array.isArray(body.rows) || body.rows.length === 0 || body.rows.length > 500) {
          return jsonOutput({
            ok: false,
            error: 'Daftar baris transaksi tidak valid atau kosong (maksimal 500 baris per simpan).'
          });
        }
        appendTransactionsToSheet_(ss, sheet.getName(), body.rows, isExpense, formatWebAppendSource_(body.sourceApi));
      } else if (body.action === 'update') {
        var updateRowIdx = Number(body.rowIndex);
        var lastRowUpd = sheet.getLastRow();
        if (!isFinite(updateRowIdx) || Math.floor(updateRowIdx) !== updateRowIdx || updateRowIdx < 2) {
          return jsonOutput({
            ok: false,
            error: 'Nomor baris (rowIndex) tidak valid untuk diperbarui (minimal baris 2).'
          });
        }
        if (updateRowIdx > lastRowUpd) {
          return jsonOutput({
            ok: false,
            conflict: true,
            error: 'Baris #' + updateRowIdx + ' sudah terhapus atau bergeser di Google Sheets (kemungkinan dari Bot Telegram atau perangkat lain). Data akan disegarkan otomatis.'
          });
        }
        if (!Array.isArray(body.row)) {
          return jsonOutput({ ok: false, error: 'Data baris untuk pembaruan tidak valid.' });
        }
        var actualUpd = readRowSnapshot(updateRowIdx);
        if (!snapshotMatches(actualUpd, body.expected)) {
          return jsonOutput({
            ok: false,
            conflict: true,
            error: 'Data pada Baris #' + updateRowIdx + ' sudah diubah atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Tampilan disegarkan otomatis demi keamanan data.'
          });
        }

        var rowVal = parseRowValues(body.row, isExpense);
        sheet.getRange(updateRowIdx, 1, 1, rowVal.length).setValues([rowVal]);

        var newDateNorm = normalizeLogDate(body.row[0]) || String(body.row[0] || '').trim();
        var newDesc = String(body.row[1] || '').trim();
        var newCat = isExpense ? String(body.row[2] || '').trim() : '';
        var newAmt = Math.round(Number(body.row[isExpense ? 3 : 2]) || 0);

        var txDiffs = [];
        if ((actualUpd.dateNorm || actualUpd.rawDate) !== newDateNorm) {
          txDiffs.push('Tanggal: ' + (actualUpd.dateNorm || actualUpd.rawDate || '(kosong)') + ' -> ' + (newDateNorm || '(kosong)'));
        }
        if (actualUpd.desc !== newDesc) {
          txDiffs.push('Keterangan: "' + (actualUpd.desc || '(kosong)') + '" -> "' + (newDesc || '(kosong)') + '"');
        }
        if (isExpense && actualUpd.cat !== newCat) {
          txDiffs.push('Kategori: "' + (actualUpd.cat || '(kosong)') + '" -> "' + (newCat || '(kosong)') + '"');
        }
        if (actualUpd.amt !== newAmt) {
          txDiffs.push('Nominal: ' + formatLogCurrency(actualUpd.amt) + ' -> ' + formatLogCurrency(newAmt));
        }

        appendLogDataEntries(ss, [{
          action: 'Edit Transaksi',
          sheetTarget: sheet.getName(),
          rowTarget: 'Baris ' + updateRowIdx,
          previousData: formatTxLogSnapshot(isExpense, actualUpd.dateNorm || actualUpd.rawDate, actualUpd.desc, actualUpd.cat, actualUpd.amt),
          newData: formatTxLogSnapshot(isExpense, newDateNorm, newDesc, newCat, newAmt),
          summary: txDiffs.length > 0 ? txDiffs.join('; ') : 'Menyimpan ulang baris ' + updateRowIdx + ' tanpa perubahan nilai'
        }]);
      } else if (body.action === 'delete') {
        var deleteRowIdx = Number(body.rowIndex);
        if (!isFinite(deleteRowIdx) || Math.floor(deleteRowIdx) !== deleteRowIdx || deleteRowIdx < 2) {
          return jsonOutput({
            ok: false,
            error: 'Nomor baris (rowIndex) tidak valid untuk dihapus (minimal baris 2).'
          });
        }
        if (deleteRowIdx > sheet.getLastRow()) {
          return jsonOutput({
            ok: false,
            conflict: true,
            error: 'Baris #' + deleteRowIdx + ' sudah terhapus atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Tampilan disegarkan otomatis.'
          });
        }
        var actualDel = readRowSnapshot(deleteRowIdx);
        if (!snapshotMatches(actualDel, body.expected)) {
          return jsonOutput({
            ok: false,
            conflict: true,
            error: 'Data pada Baris #' + deleteRowIdx + ' baru saja diubah atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Penghapusan dibatalkan demi keamanan data.'
          });
        }

        sheet.deleteRow(deleteRowIdx);

        appendLogDataEntries(ss, [{
          action: 'Hapus Transaksi',
          sheetTarget: sheet.getName(),
          rowTarget: 'Baris ' + deleteRowIdx,
          previousData: formatTxLogSnapshot(isExpense, actualDel.dateNorm || actualDel.rawDate, actualDel.desc, actualDel.cat, actualDel.amt),
          newData: '(dihapus)',
          summary: 'Menghapus transaksi ' + (isExpense ? 'pengeluaran' : 'pemasukan') + ' (' + (actualDel.desc || 'Tanpa keterangan') + ' · ' + formatLogCurrency(actualDel.amt) + ')'
        }]);
      } else if (body.action === 'batchUpdate') {
        var batchUpdItems = Array.isArray(body.items) ? body.items : [];
        if (batchUpdItems.length === 0 || batchUpdItems.length > 200) {
          return jsonOutput({ ok: false, error: 'Daftar baris pembaruan masal tidak valid atau melebihi 200 baris.' });
        }
        var lastRowBatchUpd = sheet.getLastRow();
        var seenBatchUpdRows = {};
        var preparedUpd = [];
        for (var bu = 0; bu < batchUpdItems.length; bu++) {
          var bItem = batchUpdItems[bu] || {};
          var bRowIdx = Number(bItem.rowIndex);
          if (!isFinite(bRowIdx) || Math.floor(bRowIdx) !== bRowIdx || bRowIdx < 2) {
            return jsonOutput({ ok: false, error: 'Nomor baris tidak valid dalam pembaruan masal.' });
          }
          if (seenBatchUpdRows[bRowIdx]) {
            return jsonOutput({ ok: false, error: 'Terdapat duplikasi nomor baris dalam permintaan pembaruan masal.' });
          }
          seenBatchUpdRows[bRowIdx] = true;
          if (!Array.isArray(bItem.row)) {
            return jsonOutput({ ok: false, error: 'Format baris pembaruan masal tidak valid.' });
          }
          if (bRowIdx > lastRowBatchUpd) {
            return jsonOutput({
              ok: false,
              conflict: true,
              error: 'Sebagian data yang dipilih sudah terhapus atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Pembaruan masal dibatalkan.'
            });
          }
          var actualBatchUpd = readRowSnapshot(bRowIdx);
          if (!snapshotMatches(actualBatchUpd, bItem.expected)) {
            return jsonOutput({
              ok: false,
              conflict: true,
              error: 'Baris #' + bRowIdx + ' baru saja diubah atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Seluruh pembaruan masal dibatalkan demi keamanan data.'
            });
          }
          preparedUpd.push({
            rowIndex: bRowIdx,
            actual: actualBatchUpd,
            row: bItem.row,
            rowVal: parseRowValues(bItem.row, isExpense)
          });
        }

        var batchUpdLogs = [];
        for (var pu = 0; pu < preparedUpd.length; pu++) {
          var pItem = preparedUpd[pu];
          sheet.getRange(pItem.rowIndex, 1, 1, pItem.rowVal.length).setValues([pItem.rowVal]);
          var bNewDate = normalizeLogDate(pItem.row[0]) || String(pItem.row[0] || '').trim();
          var bNewDesc = String(pItem.row[1] || '').trim();
          var bNewCat = isExpense ? String(pItem.row[2] || '').trim() : '';
          var bNewAmt = Math.round(Number(pItem.row[isExpense ? 3 : 2]) || 0);
          var bDiffs = [];
          if ((pItem.actual.dateNorm || pItem.actual.rawDate) !== bNewDate) {
            bDiffs.push('Tanggal: ' + (pItem.actual.dateNorm || pItem.actual.rawDate || '(kosong)') + ' -> ' + (bNewDate || '(kosong)'));
          }
          if (pItem.actual.desc !== bNewDesc) {
            bDiffs.push('Keterangan: "' + (pItem.actual.desc || '(kosong)') + '" -> "' + (bNewDesc || '(kosong)') + '"');
          }
          if (isExpense && pItem.actual.cat !== bNewCat) {
            bDiffs.push('Kategori: "' + (pItem.actual.cat || '(kosong)') + '" -> "' + (bNewCat || '(kosong)') + '"');
          }
          if (pItem.actual.amt !== bNewAmt) {
            bDiffs.push('Nominal: ' + formatLogCurrency(pItem.actual.amt) + ' -> ' + formatLogCurrency(bNewAmt));
          }
          batchUpdLogs.push({
            action: 'Edit Transaksi',
            sheetTarget: sheet.getName(),
            rowTarget: 'Baris ' + pItem.rowIndex,
            previousData: formatTxLogSnapshot(isExpense, pItem.actual.dateNorm || pItem.actual.rawDate, pItem.actual.desc, pItem.actual.cat, pItem.actual.amt),
            newData: formatTxLogSnapshot(isExpense, bNewDate, bNewDesc, bNewCat, bNewAmt),
            summary: bDiffs.length > 0 ? bDiffs.join('; ') : 'Menyimpan ulang baris ' + pItem.rowIndex
          });
        }
        appendLogDataEntries(ss, batchUpdLogs);
      } else if (body.action === 'batchDelete') {
        var batchDelItems = Array.isArray(body.items) ? body.items : [];
        if (batchDelItems.length === 0 || batchDelItems.length > 200) {
          return jsonOutput({ ok: false, error: 'Daftar baris hapus masal tidak valid atau melebihi 200 baris.' });
        }
        var lastRowBatchDel = sheet.getLastRow();
        var seenBatchDelRows = {};
        var preparedDel = [];
        for (var bd = 0; bd < batchDelItems.length; bd++) {
          var dItem = batchDelItems[bd] || {};
          var dRowIdx = Number(dItem.rowIndex);
          if (!isFinite(dRowIdx) || Math.floor(dRowIdx) !== dRowIdx || dRowIdx < 2) {
            return jsonOutput({ ok: false, error: 'Nomor baris tidak valid dalam hapus masal.' });
          }
          if (seenBatchDelRows[dRowIdx]) {
            return jsonOutput({ ok: false, error: 'Terdapat duplikasi nomor baris dalam permintaan hapus masal.' });
          }
          seenBatchDelRows[dRowIdx] = true;
          if (dRowIdx > lastRowBatchDel) {
            return jsonOutput({
              ok: false,
              conflict: true,
              error: 'Sebagian data yang dipilih sudah terhapus atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Hapus masal dibatalkan.'
            });
          }
          var actualBatchDel = readRowSnapshot(dRowIdx);
          if (!snapshotMatches(actualBatchDel, dItem.expected)) {
            return jsonOutput({
              ok: false,
              conflict: true,
              error: 'Baris #' + dRowIdx + ' baru saja diubah atau bergeser di Google Sheets (kemungkinan dari Bot Telegram). Seluruh penghapusan masal dibatalkan demi keamanan data.'
            });
          }
          preparedDel.push({
            rowIndex: dRowIdx,
            actual: actualBatchDel
          });
        }

        preparedDel.sort(function(a, b) { return b.rowIndex - a.rowIndex; });
        var batchDelLogs = [];
        for (var pd = 0; pd < preparedDel.length; pd++) {
          var delTarget = preparedDel[pd];
          sheet.deleteRow(delTarget.rowIndex);
          batchDelLogs.push({
            action: 'Hapus Transaksi',
            sheetTarget: sheet.getName(),
            rowTarget: 'Baris ' + delTarget.rowIndex,
            previousData: formatTxLogSnapshot(isExpense, delTarget.actual.dateNorm || delTarget.actual.rawDate, delTarget.actual.desc, delTarget.actual.cat, delTarget.actual.amt),
            newData: '(dihapus)',
            summary: 'Menghapus transaksi ' + (isExpense ? 'pengeluaran' : 'pemasukan') + ' (' + (delTarget.actual.desc || 'Tanpa keterangan') + ' · ' + formatLogCurrency(delTarget.actual.amt) + ')'
          });
        }
        appendLogDataEntries(ss, batchDelLogs);
      } else {
        return jsonOutput({ ok: false, error: 'Aksi tidak dikenal: ' + body.action });
      }

      return jsonOutput({ ok: true });
    } finally {
      txLock.releaseLock();
    }
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: 'Kesalahan di Google Apps Script: ' + String((err && err.message) || err || 'Unknown error')
    });
  }
}

function getAppsScriptEditorUrl_() {
  try {
    var sid = ScriptApp.getScriptId();
    if (sid) {
      return 'https://script.google.com/d/' + sid + '/edit';
    }
  } catch (errSid) {}
  return '';
}
