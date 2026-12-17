/**
 * Backend Serverless untuk Personal Mobile Hub (MyDaily)
 * - doGet: Baca data tanpa PIN
 * - doPost:
 *   * Mutasi data wajib verifikasi SHA-256 PIN, kecuali create pada Doa/Kalender/Target/Keuangan/Catatan/Progres Ibadah, upsert DzikirLog, dan toggle HabitLog
 *   * DzikirCustom hanya dapat dikelola Admin dengan PIN
 *   * Pemantauan siklus dibaca dan diubah hanya setelah verifikasi PIN Admin
 *   * Aksi khusus viewer 'toggle_habit_log' pada sheet 'HabitLog' diizinkan tanpa PIN admin
 *   * Progres Ibadah dapat dibaca/ditambahkan pengguna aplikasi; penghapusan memerlukan PIN Admin
 * - initSheets / setupSheets_: Membuat tab & header sesuai ALLOWED_SHEETS
 */

const ALLOWED_SHEETS = {
  Doa: ['id', 'created_at', 'judul', 'kategori', 'arab', 'latin', 'arti'],
  Kalender: ['id', 'tanggal', 'judul', 'catatan', 'tag'],
  Habit: ['id', 'nama_habit', 'catatan_admin', 'created_at'],
  HabitLog: ['id', 'habit_id', 'tanggal', 'status', 'catatan_viewer'],
  Target: ['id', 'judul', 'kategori', 'progres', 'status', 'tenggat'],
  Keuangan: ['id', 'tanggal', 'jenis', 'kategori', 'nominal', 'keterangan', 'metode'],
  Catatan: ['id', 'tipe', 'judul', 'isi', 'status', 'created_at'],
  DzikirCustom: ['id', 'nama', 'latin', 'arab', 'arti', 'created_at'],
  DzikirLog: ['id', 'tanggal', 'dzikir_id', 'nama_dzikir', 'jumlah', 'target', 'updated_at'],
  JenisOlahraga: ['id', 'nama', 'created_at'],
  'Progres Ibadah': [
    'id', 'kind', 'date', 'surah', 'surah_id', 'ayat',
    'start_surah', 'start_surah_id', 'start_ayat',
    'end_surah', 'end_surah_id', 'end_ayat',
    'page', 'page_auto', 'juz', 'note', 'saved_at'
  ],
  'Pemantauan siklus': ['id', 'jenis', 'tanggal', 'start_date', 'cycle_length', 'period_length', 'status', 'symptoms', 'updated_at']
};

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input),
    Utilities.Charset.UTF_8
  );
  return bytes
    .map(b => {
      const v = b < 0 ? b + 256 : b;
      return v.toString(16).padStart(2, '0');
    })
    .join('');
}

function getExpectedPinHash_() {
  const propHash = PropertiesService.getScriptProperties().getProperty('APP_PIN_HASH');
  return propHash ? String(propHash).trim().toLowerCase() : '';
}

function isWriteAuthorized_(pin) {
  const expectedHash = getExpectedPinHash_();
  if (!expectedHash || pin === null || pin === undefined) return false;
  const cleanPin = String(pin).trim();
  if (!cleanPin) return false;
  const incomingHash = sha256Hex_(cleanPin);
  return incomingHash === expectedHash;
}

function sanitizeCell_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  let str = String(value).trim();
  if (str.length > 5000) str = str.substring(0, 5000);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return str;
}

function normalizeDateStr_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : str;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doOptions(e) {
  return ContentService
    .createTextOutput('')
    .setMimeType(ContentService.MimeType.TEXT);
}

function ensureSheetWithHeaders_(ss, sheetName) {
  const headers = ALLOWED_SHEETS[sheetName];
  if (!headers) return null;

  let sheet = ss.getSheetByName(sheetName);
  let created = false;

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    created = true;
  }

  const lastCol = headers.length;
  const currentHeaders = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    : [];

  const isHeaderMissingOrDifferent = headers.some((h, idx) => currentHeaders[idx] !== h);
  if (isHeaderMissingOrDifferent) {
    sheet.getRange(1, 1, 1, lastCol).setValues([headers]);
    sheet.getRange(1, 1, 1, lastCol).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  return { sheet, created };
}

function setupSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const createdSheets = [];

  Object.keys(ALLOWED_SHEETS).forEach(sheetName => {
    const res = ensureSheetWithHeaders_(ss, sheetName);
    if (res && res.created) {
      createdSheets.push(sheetName);
    }
  });

  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    const hasData = defaultSheet.getLastRow() > 1 ||
      defaultSheet.getDataRange().getValues().some(r => r.some(c => c !== '' && c !== null));
    if (!hasData) {
      ss.deleteSheet(defaultSheet);
    }
  }

  Logger.log('Setup selesai. Tab baru dibuat: ' + (createdSheets.length ? createdSheets.join(', ') : 'tidak ada'));
  return createdSheets;
}

function initSheets() {
  return setupSheets_();
}

function testPin() {
  const pin = '';
  const expected = getExpectedPinHash_();
  const actual = sha256Hex_(pin);
  Logger.log('Expected  : ' + expected);
  Logger.log('Actual    : ' + actual);
  Logger.log('Authorized: ' + isWriteAuthorized_(pin));
}

function doGet(e) {
  try {
    const params = e && e.parameter ? e.parameter : {};
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const targetSheet = params.sheet || 'all';

    if (targetSheet === 'all') {
      const result = {};
      Object.keys(ALLOWED_SHEETS).forEach(sheetName => {
        if (sheetName === 'Pemantauan siklus') return;
        result[sheetName] = readSheetData_(ss, sheetName);
      });
      return jsonResponse_({ ok: true, data: result, timestamp: new Date().toISOString() });
    }

    if (!ALLOWED_SHEETS[targetSheet]) {
      return jsonResponse_({ ok: false, error: 'Nama sheet tidak diizinkan.' });
    }
    if (targetSheet === 'Pemantauan siklus') {
      return jsonResponse_({ ok: false, error: 'Data siklus memerlukan verifikasi PIN Admin.' });
    }

    return jsonResponse_({
      ok: true,
      data: readSheetData_(ss, targetSheet),
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Server error: ' + err.message });
  }
}

function readSheetData_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const headers = ALLOWED_SHEETS[sheetName];
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values
    .filter(row => row[0] !== '' && row[0] !== null)
    .map(row => {
      const obj = {};
      headers.forEach((key, idx) => {
        let val = row[idx];
        if (val instanceof Date) {
          val = key === 'saved_at' || (sheetName === 'DzikirLog' && key === 'updated_at')
            ? val.toISOString()
            : Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        }
        obj[key] = val;
      });
      return obj;
    });
}

function upsertHabitLog_(sheet, payload) {
  const headers = ALLOWED_SHEETS.HabitLog;
  const habitId = sanitizeCell_(payload.habit_id || '');
  const tanggal = normalizeDateStr_(payload.tanggal || '');
  if (!habitId || !tanggal) {
    return { ok: false, error: 'habit_id dan tanggal wajib diisi.' };
  }

  const lastRow = sheet.getLastRow();
  let matchedRow = -1;
  let existingRowValues = null;

  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    for (let i = 0; i < rows.length; i++) {
      const rHabitId = String(rows[i][1] || '').trim();
      const rTanggal = normalizeDateStr_(rows[i][2]);
      if (rHabitId === String(habitId).trim() && rTanggal === tanggal) {
        matchedRow = i + 2;
        existingRowValues = rows[i];
        break;
      }
    }
  }

  const nextStatus = payload.status !== undefined
    ? sanitizeCell_(payload.status)
    : (existingRowValues ? existingRowValues[3] : 'pending');

  const nextCatatan = payload.catatan_viewer !== undefined
    ? sanitizeCell_(payload.catatan_viewer)
    : (existingRowValues ? existingRowValues[4] : '');

  if (matchedRow !== -1) {
    const logId = existingRowValues[0] || Utilities.getUuid();
    const updated = [logId, habitId, tanggal, nextStatus, nextCatatan];
    sheet.getRange(matchedRow, 1, 1, headers.length).setValues([updated]);
    return { ok: true, id: logId, message: 'Catatan habit harian diperbarui.' };
  } else {
    const newId = Utilities.getUuid();
    const rowData = [newId, habitId, tanggal, nextStatus, nextCatatan];
    sheet.appendRow(rowData);
    return { ok: true, id: newId, message: 'Catatan habit harian disimpan.' };
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Payload kosong.' });
    }

    const body = JSON.parse(e.postData.contents);
    const { action, sheet: sheetName, payload, id } = body;

    if (!ALLOWED_SHEETS[sheetName]) {
      return jsonResponse_({ ok: false, error: 'Target sheet tidak valid.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const ensured = ensureSheetWithHeaders_(ss, sheetName);
    const sheet = ensured ? ensured.sheet : ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse_({ ok: false, error: `Tab "${sheetName}" gagal disiapkan di Google Sheets.` });
    }

    // Aksi khusus viewer: mencentang status & mengisi catatan pelaksanaan habit harian tanpa PIN admin
    if (sheetName === 'HabitLog' && action === 'toggle_habit_log') {
      const res = upsertHabitLog_(sheet, payload || {});
      return jsonResponse_(res);
    }

    if (sheetName === 'Progres Ibadah' && action === 'create_ibadah_session') {
      return jsonResponse_(createIbadahSession_(sheet, payload || {}));
    }

    if (sheetName === 'DzikirLog' && action === 'upsert_dhikr_log') {
      return jsonResponse_(upsertDhikrLog_(ss, sheet, payload || {}));
    }

    if (sheetName === 'Target' && action === 'complete_target') {
      const targetId = String(id || (payload && payload.id) || '').trim();
      if (!targetId || targetId.length > 120) {
        return jsonResponse_({ ok: false, error: 'ID target tidak valid.' });
      }
      const rowIndex = findRowById_(sheet, targetId);
      if (rowIndex === -1) return jsonResponse_({ ok: false, error: 'Target tidak ditemukan.' });
      const statusColumn = ALLOWED_SHEETS.Target.indexOf('status') + 1;
      sheet.getRange(rowIndex, statusColumn).setValue('Selesai');
      return jsonResponse_({ ok: true, id: targetId, message: 'Target ditandai selesai.' });
    }

    const publicCreate = action === 'create' &&
      ['Doa', 'Kalender', 'Target', 'Keuangan', 'Catatan'].includes(sheetName);
    const providedPin = body.pin !== undefined ? body.pin : (body.payload && body.payload.pin);
    if (!publicCreate && !isWriteAuthorized_(providedPin)) {
      return jsonResponse_({ ok: false, error: 'PIN salah atau belum diisi untuk mengubah data.' });
    }

    if (sheetName === 'Progres Ibadah') {
      if (action === 'delete_ibadah_session') {
        const sessionId = String(id || '').trim();
        if (!/^[A-Za-z0-9._:-]{1,120}$/.test(sessionId)) {
          return jsonResponse_({ ok: false, error: 'ID sesi progres tidak valid.' });
        }
        const rowIndex = findRowById_(sheet, sessionId);
        if (rowIndex !== -1) sheet.deleteRow(rowIndex);
        return jsonResponse_({
          ok: true,
          id: sessionId,
          deleted: rowIndex !== -1,
          message: rowIndex === -1 ? 'Sesi sudah tidak ada.' : 'Sesi progres dihapus.'
        });
      }
      return jsonResponse_({ ok: false, error: 'Aksi progres ibadah tidak diizinkan.' });
    }

    if (sheetName === 'Pemantauan siklus' && action === 'read_cycle') {
      return jsonResponse_({
        ok: true,
        data: readSheetData_(ss, sheetName),
        timestamp: new Date().toISOString()
      });
    }

    if (sheetName === 'Pemantauan siklus' && action === 'upsert_cycle_record') {
      const cycleRecord = validateCycleRecord_(payload || {});
      if (!cycleRecord.ok) return jsonResponse_({ ok: false, error: cycleRecord.error });
      const headers = ALLOWED_SHEETS[sheetName];
      const rowData = headers.map(col => sanitizeCell_(cycleRecord.data[col]));
      const savedRecord = {};
      headers.forEach((col, index) => {
        savedRecord[col] = rowData[index];
      });
      const rowIndex = findRowById_(sheet, cycleRecord.data.id);
      if (rowIndex === -1) {
        sheet.appendRow(rowData);
      } else {
        sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowData]);
      }
      return jsonResponse_({
        ok: true,
        id: cycleRecord.data.id,
        data: savedRecord,
        message: 'Data siklus berhasil disimpan.'
      });
    }

    if (sheetName === 'Pemantauan siklus' && action === 'delete_cycle_record') {
      const cycleId = sanitizeCell_(id || '');
      const deleteDate = String(cycleId).replace(/^day:/, '');
      if (!/^day:\d{4}-\d{2}-\d{2}$/.test(String(cycleId)) || !isValidCycleDate_(deleteDate)) {
        return jsonResponse_({ ok: false, error: 'ID catatan tanggal siklus tidak valid.' });
      }
      const rowIndex = findRowById_(sheet, cycleId);
      if (rowIndex !== -1) sheet.deleteRow(rowIndex);
      return jsonResponse_({ ok: true, id: cycleId, message: 'Catatan tanggal siklus dihapus.' });
    }
    if (sheetName === 'Pemantauan siklus') {
      return jsonResponse_({ ok: false, error: 'Aksi siklus tidak diizinkan.' });
    }

    if (sheetName === 'DzikirCustom' && (action === 'create' || action === 'update')) {
      const custom = payload || {};
      if (!String(custom.nama || '').trim() || !String(custom.arti || '').trim()) {
        return jsonResponse_({ ok: false, error: 'Nama dzikir dan arti wajib diisi.' });
      }
      if (String(custom.nama).length > 120 ||
          String(custom.latin || '').length > 120 ||
          String(custom.arab || '').length > 300 ||
          String(custom.arti).length > 300) {
        return jsonResponse_({ ok: false, error: 'Batas karakter dzikir terlampaui.' });
      }
    }

    if (sheetName === 'JenisOlahraga' && (action === 'create' || action === 'update')) {
      const sportName = String(payload && payload.nama || '').trim();
      if (!sportName) {
        return jsonResponse_({ ok: false, error: 'Nama olahraga wajib diisi.' });
      }
      if (sportName.length > 80) {
        return jsonResponse_({ ok: false, error: 'Nama olahraga maksimal 80 karakter.' });
      }
      if (action === 'create') {
        const duplicate = readSheetData_(ss, sheetName).some(record =>
          String(record.nama || '').trim().toLowerCase() === sportName.toLowerCase()
        );
        if (duplicate) {
          return jsonResponse_({ ok: false, error: 'Jenis olahraga tersebut sudah tersedia.' });
        }
      }
    }

    if (sheetName === 'Keuangan' && (action === 'create' || action === 'update')) {
      const transaction = payload || {};
      const method = String(transaction.metode || 'Cash').trim();
      const amount = Number(transaction.nominal);
      if (!['Cash', 'QRIS', 'TF'].includes(method)) {
        return jsonResponse_({ ok: false, error: 'Metode pembayaran tidak valid.' });
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000000) {
        return jsonResponse_({ ok: false, error: 'Nominal transaksi harus lebih dari 0 dan maksimal Rp 1 triliun.' });
      }
    }

    const headers = ALLOWED_SHEETS[sheetName];

    if (action === 'create') {
      const newId = payload && payload.id ? sanitizeCell_(payload.id) : Utilities.getUuid();
      const existingRow = findRowById_(sheet, newId);
      if (existingRow !== -1) {
        return jsonResponse_({ ok: true, id: newId, duplicate: true, message: 'Data sudah pernah ditambahkan.' });
      }
      const rowData = headers.map(col => {
        if (col === 'id') return newId;
        if (col === 'created_at' && (!payload || !payload[col])) {
          return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
        }
        return sanitizeCell_(payload ? payload[col] : '');
      });
      sheet.appendRow(rowData);
      return jsonResponse_({ ok: true, id: newId, message: 'Data berhasil ditambahkan.' });
    }

    if (action === 'update') {
      if (!id) return jsonResponse_({ ok: false, error: 'ID wajib disertakan untuk update.' });
      const rowIndex = findRowById_(sheet, id);
      if (rowIndex === -1) return jsonResponse_({ ok: false, error: 'Data tidak ditemukan.' });

      const currentValues = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
      const updatedValues = headers.map((col, idx) => {
        if (col === 'id') return currentValues[0];
        if (payload && Object.prototype.hasOwnProperty.call(payload, col)) {
          return sanitizeCell_(payload[col]);
        }
        return currentValues[idx];
      });
      sheet.getRange(rowIndex, 1, 1, headers.length).setValues([updatedValues]);
      return jsonResponse_({ ok: true, id: id, message: 'Data berhasil diperbarui.' });
    }

    if (action === 'delete') {
      if (!id) return jsonResponse_({ ok: false, error: 'ID wajib disertakan untuk hapus.' });
      const rowIndex = findRowById_(sheet, id);
      if (rowIndex === -1) return jsonResponse_({ ok: false, error: 'Data tidak ditemukan.' });

      sheet.deleteRow(rowIndex);
      return jsonResponse_({ ok: true, id: id, message: 'Data berhasil dihapus.' });
    }

    return jsonResponse_({ ok: false, error: 'Action tidak dikenal.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Gagal memproses data: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

function upsertDhikrLog_(ss, sheet, payload) {
  const id = String(payload.id || '').trim();
  const date = normalizeDateStr_(payload.date || '');
  const dhikrId = String(payload.dhikrId || '').trim();
  const count = Number(payload.count);
  const target = Number(payload.target);
  if (!/^[A-Za-z0-9._:-]{1,120}$/.test(id)) {
    return { ok: false, error: 'ID progres dzikir tidak valid.' };
  }
  if (!isValidCycleDate_(date)) {
    return { ok: false, error: 'Tanggal progres dzikir tidak valid.' };
  }
  if (!['subhanallah', 'alhamdulillah', 'allahu-akbar', 'astaghfirullah', 'tahlil', 'custom']
    .includes(dhikrId) && !/^shared-[\w-]{1,120}$/.test(dhikrId)) {
    return { ok: false, error: 'Identitas dzikir tidak valid.' };
  }
  if (!Number.isInteger(count) || count < 0 || count > 1000000000 ||
      !Number.isInteger(target) || target < 1 || target > 100000) {
    return { ok: false, error: 'Jumlah atau target dzikir tidak valid.' };
  }

  const builtinNames = {
    subhanallah: 'Tasbih',
    alhamdulillah: 'Tahmid',
    'allahu-akbar': 'Takbir',
    astaghfirullah: 'Istighfar',
    tahlil: 'Tahlil'
  };
  let name = String(payload.name || '').trim();
  if (builtinNames[dhikrId]) {
    name = builtinNames[dhikrId];
  } else if (dhikrId.startsWith('shared-')) {
    const sharedId = dhikrId.slice('shared-'.length);
    const customEntry = readSheetData_(ss, 'DzikirCustom')
      .find(entry => String(entry.id) === sharedId);
    name = String(customEntry && customEntry.nama || name || 'Dzikir bersama').trim();
  }
  if (!name || name.length > 120) {
    return { ok: false, error: 'Nama dzikir wajib diisi dan maksimal 120 karakter.' };
  }

  const data = {
    id,
    tanggal: date,
    dzikir_id: dhikrId,
    nama_dzikir: sanitizeCell_(name),
    jumlah: count,
    target,
    updated_at: String(payload.updatedAt || new Date().toISOString()).slice(0, 40)
  };
  const headers = ALLOWED_SHEETS.DzikirLog;
  const rowData = headers.map(header => sanitizeCell_(data[header]));
  const rowIndex = findRowById_(sheet, id);
  if (rowIndex === -1) sheet.appendRow(rowData);
  else sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowData]);
  const savedRecord = {};
  headers.forEach((header, index) => {
    savedRecord[header] = rowData[index];
  });
  return { ok: true, id, data: savedRecord, message: 'Progres dzikir tersimpan.' };
}

function createIbadahSession_(sheet, payload) {
  const validation = validateIbadahSession_(payload);
  if (!validation.ok) return validation;

  const record = validation.data;
  const existingRow = findRowById_(sheet, record.id);
  const headers = ALLOWED_SHEETS['Progres Ibadah'];
  if (existingRow !== -1) {
    const values = sheet.getRange(existingRow, 1, 1, headers.length).getValues()[0];
    const existing = {};
    headers.forEach((header, index) => {
      existing[header] = values[index];
    });
    return { ok: true, id: record.id, duplicate: true, data: existing };
  }

  const rowData = headers.map(header => sanitizeCell_(record[header]));
  sheet.appendRow(rowData);
  const savedRecord = {};
  headers.forEach((header, index) => {
    savedRecord[header] = rowData[index];
  });
  return {
    ok: true,
    id: record.id,
    duplicate: false,
    data: savedRecord,
    message: 'Progres ibadah berhasil disimpan.'
  };
}

function validateIbadahSession_(payload) {
  const id = String(payload.id || '').trim();
  const kind = String(payload.kind || '').trim();
  const date = normalizeDateStr_(payload.date || '');
  if (!/^[A-Za-z0-9._:-]{1,120}$/.test(id)) {
    return { ok: false, error: 'ID sesi progres tidak valid.' };
  }
  if (!['reading', 'murojaah'].includes(kind)) {
    return { ok: false, error: 'Jenis progres ibadah tidak valid.' };
  }
  if (!isValidCycleDate_(date)) {
    return { ok: false, error: 'Tanggal progres ibadah tidak valid.' };
  }

  const optionalInteger = (value, min, max, label) => {
    if (value === '' || value === null || value === undefined) {
      return { ok: true, value: '' };
    }
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      return { ok: false, error: `${label} harus berupa angka ${min}–${max}.` };
    }
    return { ok: true, value: number };
  };
  const text = (value, max, label) => {
    const result = String(value || '').trim();
    return result.length <= max
      ? { ok: true, value: result }
      : { ok: false, error: `${label} maksimal ${max} karakter.` };
  };
  const readInteger = (value, min, max, label) => optionalInteger(value, min, max, label);
  const fields = {
    surah: text(payload.surah, 100, 'Nama surat'),
    surah_id: readInteger(payload.surahId, 1, 114, 'Nomor surat'),
    ayat: readInteger(payload.ayat, 1, 286, 'Ayat'),
    start_surah: text(payload.startSurah, 100, 'Surat awal'),
    start_surah_id: readInteger(payload.startSurahId, 1, 114, 'Nomor surat awal'),
    start_ayat: readInteger(payload.startAyat, 1, 286, 'Ayat awal'),
    end_surah: text(payload.endSurah, 100, 'Surat akhir'),
    end_surah_id: readInteger(payload.endSurahId, 1, 114, 'Nomor surat akhir'),
    end_ayat: readInteger(payload.endAyat, 1, 286, 'Ayat akhir'),
    page: readInteger(payload.page, 1, 604, 'Halaman'),
    juz: readInteger(payload.juz, 1, 30, 'Juz'),
    note: text(payload.note, 500, 'Catatan')
  };
  const invalidField = Object.keys(fields).find(key => !fields[key].ok);
  if (invalidField) return { ok: false, error: fields[invalidField].error };

  const data = {};
  Object.keys(fields).forEach(key => {
    data[key] = fields[key].value;
  });
  if (kind === 'reading') {
    if (!data.surah && !data.ayat && !data.page && !data.juz && !data.note) {
      return { ok: false, error: 'Isi setidaknya satu posisi atau catatan bacaan.' };
    }
    if (data.ayat && !data.surah) {
      return { ok: false, error: 'Surat diperlukan jika nomor ayat diisi.' };
    }
  } else {
    if (!data.start_surah || !data.end_surah || !data.start_ayat || !data.end_ayat) {
      return { ok: false, error: 'Surat dan ayat awal serta akhir wajib diisi.' };
    }
    if (data.start_surah_id && data.end_surah_id &&
        (data.end_surah_id < data.start_surah_id ||
          (data.end_surah_id === data.start_surah_id && data.end_ayat < data.start_ayat))) {
      return { ok: false, error: 'Posisi akhir muroja’ah tidak boleh sebelum posisi awal.' };
    }
  }

  return {
    ok: true,
    data: {
      id,
      kind,
      date,
      ...data,
      page_auto: payload.pageAuto === true,
      saved_at: String(payload.savedAt || new Date().toISOString()).slice(0, 40)
    }
  };
}

function validateCycleRecord_(payload) {
  const id = String(payload.id || '').trim();
  const updatedAt = new Date().toISOString();
  if (id === 'settings') {
    const startDate = normalizeDateStr_(payload.start_date || '');
    const cycleLength = Number(payload.cycle_length);
    const periodLength = Number(payload.period_length);
    if (startDate && !isValidCycleDate_(startDate)) {
      return { ok: false, error: 'Tanggal mulai siklus tidak valid.' };
    }
    if (!Number.isInteger(cycleLength) || cycleLength < 15 || cycleLength > 60 ||
        !Number.isInteger(periodLength) || periodLength < 1 || periodLength > 10) {
      return { ok: false, error: 'Panjang siklus harus 15–60 hari dan lama haid 1–10 hari.' };
    }
    return {
      ok: true,
      data: {
        id: 'settings',
        jenis: 'settings',
        tanggal: '',
        start_date: startDate,
        cycle_length: cycleLength,
        period_length: periodLength,
        status: '',
        symptoms: '',
        updated_at: updatedAt
      }
    };
  }

  const date = normalizeDateStr_(payload.tanggal || '');
  const status = String(payload.status || '').trim();
  const symptoms = String(payload.symptoms || '').trim();
  if (!/^day:\d{4}-\d{2}-\d{2}$/.test(id) || id !== `day:${date}` || !isValidCycleDate_(date)) {
    return { ok: false, error: 'Tanggal catatan siklus tidak valid.' };
  }
  if (!['', 'period', 'spotting', 'symptoms'].includes(status)) {
    return { ok: false, error: 'Status siklus tidak valid.' };
  }
  if (symptoms.length > 500) {
    return { ok: false, error: 'Catatan gejala maksimal 500 karakter.' };
  }
  return {
    ok: true,
    data: {
      id,
      jenis: 'day',
      tanggal: date,
      start_date: '',
      cycle_length: '',
      period_length: '',
      status,
      symptoms,
      updated_at: updatedAt
    }
  };
}

function isValidCycleDate_(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const parsed = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  return parsed.getUTCFullYear() === Number(match[1]) &&
    parsed.getUTCMonth() + 1 === Number(match[2]) &&
    parsed.getUTCDate() === Number(match[3]);
}

function findRowById_(sheet, targetId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(targetId).trim()) {
      return i + 2;
    }
  }
  return -1;
}
