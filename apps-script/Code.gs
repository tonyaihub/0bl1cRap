/**
 * 0bl1cRap — Google Drive / Google Sheets connector for Apps Script.
 *
 * Deploy as a Web App ("Execute as: Me", "Who has access: Anyone"),
 * then put the /exec URL into Settings -> "Google Диск (Apps Script)".
 *
 * Endpoints (GET or POST, JSON response):
 *   ?action=ping                      -> health check + list of tables
 *   ?action=read&table=<key>          -> all rows of one table
 *   ?action=write&table=<key>         -> upsert rows (POST body: { rows: [...] })
 *   ?action=replace&table=<key>       -> replace all rows (POST body: { rows: [...] })
 */

var CONFIG = {
  FOLDER_NAME: '0bl1cRap',
  SPREADSHEET_NAME: '0bl1cRap Tables',
  // Leave empty to disable the shared token check.
  TOKEN: '',
  TABLES: {
    users: {
      sheetTitle: 'Особовий склад',
      title: 'Особовий склад',
      aliases: ['users'],
      columns: [
        'id', 'ПІБ', 'Позивний', 'Звання', 'Посада', 'Телефон', 'Email', 'Відділ',
        'Дата народження', 'Дата прийому до підрозділу', 'Примітки'
      ]
    },
    maino: {
      sheetTitle: 'Майно',
      title: 'Майно',
      aliases: ['maino'],
      columns: [
        'id', 'Назва', 'Категорія', 'Серійний номер', 'Видав', 'Прийняв', 'Локація',
        'Стан', 'Статус', 'Дата видачі', 'Дата повернення'
      ]
    },
    vacation: {
      sheetTitle: 'Відпустки',
      title: 'Відпустки',
      aliases: ['vacation'],
      columns: [
        'id', 'Співробітник', 'Тип відпустки', 'Дата початку', 'Дата закінчення',
        'Кількість днів', 'Статус', 'Примітки'
      ]
    },
    work: {
      sheetTitle: 'Графік робіт',
      title: 'Графік робіт',
      aliases: ['work'],
      columns: [
        'id', 'Тип запису', 'Співробітник', 'Дата', 'Вид зайнятості', 'Вид дії',
        'Локація', 'Початок', 'Кінець', 'Годин', 'Статус', 'Примітки'
      ]
    },
    loc: {
      sheetTitle: 'Локації',
      title: 'Локації',
      aliases: ['loc'],
      columns: [
        'id', 'Код', 'Назва', 'Тип', 'Статус', 'Адреса', 'Опис', 'Керівник',
        'Дозволені дії'
      ]
    },
  },
};

function doGet(e) {
  return handleRequest(e, null);
}

function doPost(e) {
  var body = null;
  try {
    body = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : null;
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' });
  }
  return handleRequest(e, body);
}

function handleRequest(e, body) {
  try {
    var params = (e && e.parameter) || {};
    var action = (params.action || (body && body.action) || 'ping').toString();
    var token = (params.token || (body && body.token) || '').toString();

    if (CONFIG.TOKEN && token !== CONFIG.TOKEN) {
      return jsonResponse({ ok: false, error: 'Invalid token' });
    }

    if (action === 'ping') {
      return ping();
    }
    if (action === 'read' || action === 'list') {
      return readTable(params.table || body && body.table);
    }
    if (action === 'write') {
      if (!body || !Array.isArray(body.rows)) {
        return jsonResponse({ ok: false, error: 'Body must contain "rows" array' });
      }
      return writeTable(params.table || body.table, body.rows, false);
    }
    if (action === 'replace') {
      if (!body || !Array.isArray(body.rows)) {
        return jsonResponse({ ok: false, error: 'Body must contain "rows" array' });
      }
      return writeTable(params.table || body.table, body.rows, true);
    }
    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function ping() {
  var ss = getSpreadsheet_();
  return jsonResponse({
    ok: true,
    app: '0bl1cRap',
    version: 1,
    timestamp: new Date().toISOString(),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    folderName: CONFIG.FOLDER_NAME,
    tables: Object.keys(CONFIG.TABLES).map(function (key) {
      return { key: key, title: CONFIG.TABLES[key].title, sheetTitle: CONFIG.TABLES[key].sheetTitle };
    }),
  });
}

function readTable(tableKey) {
  var table = requireTable_(tableKey);
  var sheet = getSheet_(table);
  var values = sheet.getDataRange().getValues();
  var rows = [];
  if (values.length > 1) {
    var headers = values[0];
    for (var i = 1; i < values.length; i++) {
      var raw = values[i];
      var empty = true;
      var row = {};
      for (var c = 0; c < headers.length; c++) {
        var key = String(headers[c] || ('col' + c));
        var value = raw[c];
        if (value !== '' && value !== null && value !== undefined) empty = false;
        row[key] = value;
      }
      if (!empty) rows.push(row);
    }
  }
  return jsonResponse({ ok: true, table: tableKey, rows: rows, count: rows.length });
}

function writeTable(tableKey, rows, replaceAll) {
  var table = requireTable_(tableKey);
  var sheet = getSheet_(table);
  var normalized = rows.map(function (r) {
    return r && typeof r === 'object' ? r : {};
  });

  if (table.columns && table.columns.length) {
    return writeFixedColumns_(tableKey, table, sheet, normalized, replaceAll);
  }

  if (replaceAll || sheet.getLastRow() <= 1) {
    var headers = collectHeaders_(normalized, sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0]);
    sheet.clearContents();
    writeHeaders_(sheet, headers);
    if (normalized.length > 0) {
      var matrix = normalized.map(function (row) {
        return headers.map(function (h) { return toCell_(row[h]); });
      });
      sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
    }
    return jsonResponse({ ok: true, table: tableKey, written: normalized.length, replaced: true });
  }

  var current = sheet.getDataRange().getValues();
  var existingHeaders = current.length > 0 ? current[0].map(String) : [];
  var headers2 = collectHeaders_(normalized, current.length > 0 ? current[0] : []);
  if (headers2.length > existingHeaders.length) {
    writeHeaders_(sheet, headers2);
  }
  var idCol = headers2.indexOf('id');
  var indexById = {};
  for (var i = 1; i < current.length; i++) {
    if (idCol >= 0 && current[i][idCol] !== '' && current[i][idCol] !== null) {
      indexById[String(current[i][idCol])] = i + 1;
    }
  }

  var appended = 0;
  var updated = 0;
  normalized.forEach(function (row) {
    var values = headers2.map(function (h) { return toCell_(row[h]); });
    var rowNum = idCol >= 0 ? indexById[String(row.id)] : undefined;
    if (rowNum) {
      var existing = sheet.getRange(rowNum, 1, 1, values.length).getValues()[0];
      for (var c = 0; c < headers2.length; c++) {
        if (row[headers2[c]] === undefined) values[c] = existing[c];
      }
      sheet.getRange(rowNum, 1, 1, values.length).setValues([values]);
      updated++;
    } else {
      sheet.appendRow(values);
      appended++;
    }
  });

  return jsonResponse({ ok: true, table: tableKey, appended: appended, updated: updated });
}

function writeFixedColumns_(tableKey, table, sheet, rows, replaceAll) {
  var columns = table.columns;
  var current = sheet.getDataRange().getValues();
  var existingHeaders = current.length > 0 ? current[0].map(String) : [];
  var layoutMatches =
    existingHeaders.length === columns.length &&
    columns.every(function (col, i) { return existingHeaders[i] === col; });

  if (replaceAll || !layoutMatches) {
    sheet.clearContents();
    writeHeaders_(sheet, columns);
    if (rows.length > 0) {
      var matrix = rows.map(function (row) {
        return columns.map(function (col) { return toCell_(row[col]); });
      });
      sheet.getRange(2, 1, matrix.length, columns.length).setValues(matrix);
    }
    return jsonResponse({ ok: true, table: tableKey, written: rows.length, replaced: true });
  }

  var idCol = columns.indexOf('id');
  var indexById = {};
  for (var i = 1; i < current.length; i++) {
    if (idCol >= 0 && current[i][idCol] !== '' && current[i][idCol] !== null) {
      indexById[String(current[i][idCol])] = i + 1;
    }
  }

  var appended = 0;
  var updated = 0;
  rows.forEach(function (row) {
    var values = columns.map(function (col) { return toCell_(row[col]); });
    var rowNum = idCol >= 0 ? indexById[String(row.id)] : undefined;
    if (rowNum) {
      var existing = sheet.getRange(rowNum, 1, 1, values.length).getValues()[0];
      for (var c = 0; c < columns.length; c++) {
        if (row[columns[c]] === undefined) values[c] = existing[c];
      }
      sheet.getRange(rowNum, 1, 1, values.length).setValues([values]);
      updated++;
    } else {
      sheet.appendRow(values);
      appended++;
    }
  });

  return jsonResponse({ ok: true, table: tableKey, appended: appended, updated: updated });
}

function requireTable_(tableKey) {
  var key = String(tableKey || '').trim();
  if (!key || !CONFIG.TABLES[key]) {
    throw new Error('Unknown table: ' + key + '. Allowed: ' + Object.keys(CONFIG.TABLES).join(', '));
  }
  return CONFIG.TABLES[key];
}

function getSpreadsheet_() {
  var folder = getFolder_();
  var files = folder.getFilesByName(CONFIG.SPREADSHEET_NAME);
  while (files.hasNext()) {
    var file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      return SpreadsheetApp.open(file);
    }
  }
  var created = SpreadsheetApp.create(CONFIG.SPREADSHEET_NAME);
  DriveApp.getFileById(created.getId()).moveTo(folder);
  return created;
}

function getFolder_() {
  var folders = DriveApp.getFoldersByName(CONFIG.FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(CONFIG.FOLDER_NAME);
}

function getSheet_(table) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(table.sheetTitle);
  if (!sheet && table.aliases && table.aliases.length) {
    for (var i = 0; i < table.aliases.length; i++) {
      var legacy = ss.getSheetByName(table.aliases[i]);
      if (legacy) {
        legacy.setName(table.sheetTitle);
        sheet = legacy;
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(table.sheetTitle);
  }
  if (sheet.getLastRow() === 0) {
    writeHeaders_(sheet, table.columns && table.columns.length ? table.columns : ['id', 'updatedAt', 'updatedBy']);
  }
  return sheet;
}

function writeHeaders_(sheet, headers) {
  if (!headers || headers.length === 0) return;
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function collectHeaders_(rows, existing) {
  var headers = [];
  var seen = {};
  (existing || []).forEach(function (h) {
    var key = String(h || '').trim();
    if (key && !seen[key]) {
      seen[key] = true;
      headers.push(key);
    }
  });
  rows.forEach(function (row) {
    Object.keys(row).forEach(function (key) {
      var k = String(key || '').trim();
      if (k && !seen[k]) {
        seen[k] = true;
        headers.push(k);
      }
    });
  });
  return headers;
}

function toCell_(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
