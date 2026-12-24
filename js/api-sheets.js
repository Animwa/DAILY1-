const SheetsAPI = {
  isSynced: false,
  isSyncing: false,
  hasIbadahSheet: null,
  hasDhikrLogSheet: null,

  state: {
    Doa: [],
    Kalender: [],
    Habit: [],
    HabitLog: [],
    Target: [],
    Keuangan: [],
    Catatan: [],
    DzikirCustom: [],
    DzikirLog: [],
    JenisOlahraga: [],
    HidupSehatLog: [],
    'Progres Ibadah': [],
    'Pemantauan siklus': []
  },

  outboxBusy: false,

  initOutbox() {
    window.addEventListener('online', () => this.flushOutbox());
    this.flushOutbox();
  },

  getOutbox() {
    try {
      const parsed = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.OUTBOX) || '[]');
      if (!Array.isArray(parsed)) throw new Error('format antrean bukan daftar');
      const valid = parsed.filter(item =>
        item && typeof item === 'object' &&
        this.isQueueable(item.sheet, item.action) &&
        typeof item.id === 'string' &&
        item.payload && typeof item.payload === 'object' && !Array.isArray(item.payload) &&
        !Object.prototype.hasOwnProperty.call(item.payload, 'pin')
      );
      if (valid.length !== parsed.length) {
        showToast('Sebagian isi antrean offline tidak valid dan tidak akan dikirim.');
      }
      return valid;
    } catch (error) {
      showToast(`Antrean offline tidak dapat dibaca: ${error.message}`);
      return [];
    }
  },

  saveOutbox(queue) {
    try {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.OUTBOX, JSON.stringify(queue));
      window.dispatchEvent(new Event('mydaily-outbox-change'));
      return true;
    } catch (error) {
      showToast(`Antrean offline tidak dapat disimpan: ${error.message}`);
      return false;
    }
  },

  createMutationId() {
    return window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  },

  isQueueable(sheet, action) {
    return (action === 'create' &&
      ['Doa', 'Kalender', 'Target', 'Keuangan', 'Catatan', 'HidupSehatLog'].includes(sheet)) ||
      (sheet === 'Target' && action === 'complete_target') ||
      (sheet === 'HabitLog' && action === 'toggle_habit_log');
  },

  addOptimisticRecord(entry) {
    if (entry.sheet === 'Target' && entry.action === 'complete_target') {
      const target = (this.state.Target || []).find(item => String(item.id) === String(entry.id));
      if (target) target.status = 'Selesai';
      this.saveCache();
      return;
    }

    if (entry.sheet === 'HabitLog') {
      const payload = entry.payload || {};
      const rows = this.state.HabitLog || [];
      const index = rows.findIndex(row =>
        String(row.habit_id) === String(payload.habit_id) &&
        normalizeDateISO(row.tanggal) === normalizeDateISO(payload.tanggal)
      );
      const row = { ...payload, id: entry.id || `${payload.habit_id}:${payload.tanggal}` };
      if (index >= 0) rows[index] = row;
      else rows.push(row);
      this.state.HabitLog = rows;
      this.saveCache();
      return;
    }

    const rows = this.state[entry.sheet] || [];
    if (rows.some(row => String(row.id) === String(entry.id))) return;
    rows.push({ ...(entry.payload || {}), id: entry.id });
    this.state[entry.sheet] = rows;
    this.saveCache();
  },

  enqueueMutation(entry) {
    const queue = this.getOutbox();
    const existing = queue.findIndex(item =>
      item.sheet === entry.sheet && item.action === entry.action && String(item.id) === String(entry.id)
    );
    if (existing >= 0) queue[existing] = entry;
    else queue.push(entry);
    if (queue.length > 500) {
      showToast('Antrean offline mencapai 500 perubahan. Sinkronkan sebelum menambah data lagi.');
      return { ok: false, error: 'Antrean offline mencapai batas penyimpanan.' };
    }
    if (!this.saveOutbox(queue)) return { ok: false, error: 'Perubahan tidak dapat dimasukkan ke antrean lokal.' };
    this.addOptimisticRecord(entry);
    showToast('Disimpan di perangkat; menunggu sinkronisasi.');
    return { ok: true, queued: true, id: entry.id, message: 'Perubahan disimpan ke antrean offline.' };
  },

  async sendQueuedMutation(entry, apiUrl) {
    const body = entry.action === 'toggle_habit_log'
      ? { sheet: entry.sheet, action: entry.action, payload: entry.payload }
      : { sheet: entry.sheet, action: entry.action, payload: { ...entry.payload, id: entry.id }, id: entry.id };
    const response = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error || 'Server menolak perubahan tertunda.');
    return result;
  },

  async flushOutbox() {
    const apiUrl = getApiUrl();
    if (!apiUrl || !navigator.onLine || this.outboxBusy) return false;
    const queue = this.getOutbox();
    if (!queue.length) return true;
    this.outboxBusy = true;
    try {
      while (queue.length) {
        await this.sendQueuedMutation(queue[0], apiUrl);
        queue.shift();
        if (!this.saveOutbox(queue)) return false;
      }
      showToast('Perubahan offline berhasil disinkronkan.');
      return true;
    } catch (error) {
      console.error('Sinkronisasi antrean offline gagal:', error);
      showToast(`Ada perubahan tertunda: ${error.message}`);
      return false;
    } finally {
      this.outboxBusy = false;
    }
  },

  loadCache() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.CACHE_DATA);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = {
          Doa: Array.isArray(parsed.Doa) ? parsed.Doa : [],
          Kalender: Array.isArray(parsed.Kalender) ? parsed.Kalender : [],
          Habit: Array.isArray(parsed.Habit) ? parsed.Habit : [],
          HabitLog: Array.isArray(parsed.HabitLog) ? parsed.HabitLog : [],
          Target: Array.isArray(parsed.Target) ? parsed.Target : [],
          Keuangan: Array.isArray(parsed.Keuangan) ? parsed.Keuangan : [],
          Catatan: Array.isArray(parsed.Catatan) ? parsed.Catatan : [],
          DzikirCustom: Array.isArray(parsed.DzikirCustom) ? parsed.DzikirCustom : [],
          DzikirLog: Array.isArray(parsed.DzikirLog) ? parsed.DzikirLog : [],
          JenisOlahraga: Array.isArray(parsed.JenisOlahraga) ? parsed.JenisOlahraga : [],
          HidupSehatLog: Array.isArray(parsed.HidupSehatLog) ? parsed.HidupSehatLog : [],
          'Progres Ibadah': Array.isArray(parsed['Progres Ibadah']) ? parsed['Progres Ibadah'] : [],
          'Pemantauan siklus': Array.isArray(parsed['Pemantauan siklus']) ? parsed['Pemantauan siklus'] : []
        };
      }
      this.getOutbox().forEach(entry => this.addOptimisticRecord(entry));
    } catch (error) {
      showToast(`Cache lokal tidak dapat dibaca: ${error.message}`);
    }
  },

  saveCache() {
    try {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.CACHE_DATA, JSON.stringify(this.state));
      return true;
    } catch (error) {
      showToast(`Cache lokal tidak dapat disimpan: ${error.message}`);
      return false;
    }
  },

  // Data umum dibaca tanpa PIN; data siklus memakai endpoint khusus ber-PIN.
  async syncAll() {
    this.isSyncing = true;
    window.dispatchEvent(new Event('mydaily-sync-change'));
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      this.isSynced = false;
      this.isSyncing = false;
      window.dispatchEvent(new Event('mydaily-sync-change'));
      window.updateAdminUiState?.();
      const pendingCount = this.getOutbox().length;
      showToast(pendingCount
        ? `${pendingCount} perubahan tersimpan lokal dan menunggu URL spreadsheet.`
        : 'Belum terhubung ke spreadsheet.');
      return false;
    }

    try {
      showToast('Memuat data...');
      await this.flushOutbox();
      const url = `${apiUrl}?sheet=all`;
      const res = await fetch(url, { method: 'GET', redirect: 'follow' });
      const json = await res.json();

      if (!json.ok) {
        this.isSynced = false;
        window.updateAdminUiState?.();
        showToast(json.error || 'Gagal memuat data.');
        return false;
      }

      const incoming = json.data || {};
      this.hasIbadahSheet = Array.isArray(incoming['Progres Ibadah']);
      this.hasDhikrLogSheet = Array.isArray(incoming.DzikirLog);
      const cachedCustomDhikr = this.state.DzikirCustom || [];
      const cachedDhikrLog = this.state.DzikirLog || [];
      const cachedExerciseTypes = this.state.JenisOlahraga || [];
      const cachedWellnessLog = this.state.HidupSehatLog || [];
      const cachedIbadahProgress = this.state['Progres Ibadah'] || [];
      const cachedCycleData = this.state['Pemantauan siklus'] || [];
      const dhikrProtected = typeof PersonalTrackerModule !== 'undefined' &&
        (PersonalTrackerModule.dhikrIsSaving || PersonalTrackerModule.hasDirtyDhikr?.());
      this.state = {
        Doa: Array.isArray(incoming.Doa) ? incoming.Doa : [],
        Kalender: Array.isArray(incoming.Kalender) ? incoming.Kalender : [],
        Habit: Array.isArray(incoming.Habit) ? incoming.Habit : [],
        HabitLog: Array.isArray(incoming.HabitLog) ? incoming.HabitLog : [],
        Target: Array.isArray(incoming.Target) ? incoming.Target : [],
        Keuangan: Array.isArray(incoming.Keuangan) ? incoming.Keuangan : [],
        Catatan: Array.isArray(incoming.Catatan) ? incoming.Catatan : [],
        DzikirCustom: Array.isArray(incoming.DzikirCustom) ? incoming.DzikirCustom : cachedCustomDhikr,
        DzikirLog: dhikrProtected
          ? cachedDhikrLog
          : (Array.isArray(incoming.DzikirLog) ? incoming.DzikirLog : cachedDhikrLog),
        JenisOlahraga: Array.isArray(incoming.JenisOlahraga) ? incoming.JenisOlahraga : cachedExerciseTypes,
        HidupSehatLog: Array.isArray(incoming.HidupSehatLog) ? incoming.HidupSehatLog : cachedWellnessLog,
        'Progres Ibadah': Array.isArray(incoming['Progres Ibadah'])
          ? incoming['Progres Ibadah']
          : cachedIbadahProgress,
        'Pemantauan siklus': Array.isArray(incoming['Pemantauan siklus'])
          ? incoming['Pemantauan siklus']
          : cachedCycleData
      };
      this.getOutbox().forEach(entry => this.addOptimisticRecord(entry));
      this.saveCache();
      this.isSynced = true;
      window.updateAdminUiState?.();
      showToast('Data tersinkronisasi');
      return true;
    } catch (_) {
      this.isSynced = false;
      window.updateAdminUiState?.();
      showToast('Mode offline: menampilkan data cache');
      return false;
    } finally {
      this.isSyncing = false;
      window.dispatchEvent(new Event('mydaily-sync-change'));
    }
  },

  async readCycle(promptForCredentials = false) {
    let apiUrl = getApiUrl();
    if (!apiUrl && promptForCredentials && typeof window.promptApiUrlForSync === 'function') {
      apiUrl = await window.promptApiUrlForSync();
    }
    if (!apiUrl) {
      return { ok: false, skipped: true, error: 'Atur URL spreadsheet untuk memuat data siklus.' };
    }

    let pin = getSessionPin();
    if (!pin && promptForCredentials && typeof window.promptPinForEdit === 'function') {
      pin = await window.promptPinForEdit();
    }
    if (!pin) {
      return { ok: false, skipped: true, error: 'Verifikasi PIN Admin diperlukan untuk mengakses data siklus.' };
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ sheet: 'Pemantauan siklus', action: 'read_cycle', pin })
      });
      const json = await res.json();
      if (!json.ok) {
        if (/PIN/i.test(String(json.error || ''))) {
          clearSessionPin();
          window.updateAdminUiState?.();
        }
        return { ok: false, error: json.error || 'Gagal memuat data siklus.' };
      }

      this.state['Pemantauan siklus'] = Array.isArray(json.data) ? json.data : [];
      this.saveCache();
      setSessionPinForToday(pin);
      this.isSynced = true;
      window.updateAdminUiState?.();
      return { ok: true, data: this.state['Pemantauan siklus'] };
    } catch (error) {
      return { ok: false, error: `Koneksi gagal saat memuat data siklus: ${error.message}` };
    }
  },

  async upsertCycleRecord(payload) {
    const result = await this.mutate('Pemantauan siklus', 'upsert_cycle_record', payload, payload.id);
    if (!result.ok) return result;
    const rows = [...(this.state['Pemantauan siklus'] || [])];
    const index = rows.findIndex(row => String(row.id) === String(payload.id));
    const savedRow = result.data || { ...payload, updated_at: new Date().toISOString() };
    if (index >= 0) rows[index] = savedRow;
    else rows.push(savedRow);
    this.state['Pemantauan siklus'] = rows;
    this.saveCache();
    return result;
  },

  async deleteCycleRecord(id) {
    const result = await this.mutate('Pemantauan siklus', 'delete_cycle_record', {}, id);
    if (!result.ok) return result;
    this.state['Pemantauan siklus'] = (this.state['Pemantauan siklus'] || [])
      .filter(row => String(row.id) !== String(id));
    this.saveCache();
    return result;
  },

  async createIbadahSession(kind, date, session) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      return { ok: false, skipped: true, error: 'Atur URL spreadsheet untuk menyinkronkan progres.' };
    }

    const payload = {
      id: session.id,
      kind,
      date,
      surah: session.surah || '',
      surahId: session.surahId || '',
      ayat: session.ayat || '',
      startSurah: session.startSurah || '',
      startSurahId: session.startSurahId || '',
      startAyat: session.startAyat || '',
      endSurah: session.endSurah || '',
      endSurahId: session.endSurahId || '',
      endAyat: session.endAyat || '',
      page: session.page || '',
      pageAuto: session.pageAuto === true,
      juz: session.juz || '',
      note: session.note || '',
      savedAt: session.savedAt || ''
    };

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          sheet: 'Progres Ibadah',
          action: 'create_ibadah_session',
          payload
        })
      });
      const result = await response.json();
      if (!result.ok) {
        showToast(result.error || 'Gagal menyinkronkan progres ibadah.');
        return result;
      }

      const row = result.data || {
        id: payload.id,
        kind: payload.kind,
        date: payload.date,
        surah: payload.surah,
        surah_id: payload.surahId,
        ayat: payload.ayat,
        start_surah: payload.startSurah,
        start_surah_id: payload.startSurahId,
        start_ayat: payload.startAyat,
        end_surah: payload.endSurah,
        end_surah_id: payload.endSurahId,
        end_ayat: payload.endAyat,
        page: payload.page,
        page_auto: payload.pageAuto,
        juz: payload.juz,
        note: payload.note,
        saved_at: payload.savedAt
      };
      const rows = [...(this.state['Progres Ibadah'] || [])];
      const rowIndex = rows.findIndex(item => String(item.id) === String(row.id));
      if (rowIndex >= 0) rows[rowIndex] = row;
      else rows.push(row);
      this.state['Progres Ibadah'] = rows;
      this.saveCache();
      return result;
    } catch (error) {
      showToast(`Koneksi gagal saat menyinkronkan progres: ${error.message}`);
      return { ok: false, error: error.message };
    }
  },

  async deleteIbadahSession(id) {
    const result = await this.mutate('Progres Ibadah', 'delete_ibadah_session', {}, id);
    if (!result.ok) return result;
    this.state['Progres Ibadah'] = (this.state['Progres Ibadah'] || [])
      .filter(row => String(row.id) !== String(id));
    this.saveCache();
    return result;
  },

  async upsertDhikrLog(date, dhikrId, entry) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      return { ok: false, skipped: true, error: 'Atur URL spreadsheet untuk menyinkronkan progres dzikir.' };
    }

    const payload = {
      id: entry.recordId,
      date,
      dhikrId,
      name: entry.name,
      count: Number(entry.count) || 0,
      target: Number(entry.target) || 33,
      sessionNumber: Number(entry.sessionNumber) || 1,
      updatedAt: entry.updatedAt || new Date().toISOString()
    };
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({ sheet: 'DzikirLog', action: 'upsert_dhikr_log', payload })
      });
      const rawText = await response.text();
      let result;
      try {
        result = JSON.parse(rawText);
      } catch (_) {
        const msg = 'Balasan spreadsheet tidak valid. Pastikan Code.gs sudah dideploy ulang.';
        showToast(msg);
        return { ok: false, error: msg };
      }
      if (!result.ok) {
        showToast(result.error || 'Gagal menyinkronkan progres dzikir.');
        return result;
      }

      const row = result.data || {
        id: payload.id,
        tanggal: payload.date,
        dzikir_id: payload.dhikrId,
        nama_dzikir: payload.name,
        jumlah: payload.count,
        target: payload.target,
        sesi: payload.sessionNumber,
        updated_at: payload.updatedAt
      };
      const rows = [...(this.state.DzikirLog || [])];
      const rowIndex = rows.findIndex(item => String(item.id) === String(row.id));
      if (rowIndex >= 0) rows[rowIndex] = row;
      else rows.push(row);
      this.state.DzikirLog = rows;
      this.saveCache();
      return result;
    } catch (error) {
      const message = error && error.name === 'AbortError'
        ? 'Waktu simpan habis (timeout). Coba tekan Simpan & Selanjutnya lagi.'
        : error.message;
      showToast(`Koneksi gagal saat menyinkronkan dzikir: ${message}`);
      return { ok: false, error: message };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  // Aksi khusus viewer: mencentang status & mengisi catatan pelaksanaan habit harian tanpa PIN admin
  async toggleHabitLog(payload = {}) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      return this.enqueueMutation({
        sheet: 'HabitLog',
        action: 'toggle_habit_log',
        payload,
        id: `${payload.habit_id}:${normalizeDateISO(payload.tanggal)}`
      });
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          sheet: 'HabitLog',
          action: 'toggle_habit_log',
          payload
        })
      });
      const json = await res.json();
      if (!json.ok) {
        showToast(json.error || 'Gagal menyimpan catatan habit.');
      }
      return json;
    } catch (error) {
      return this.enqueueMutation({
        sheet: 'HabitLog',
        action: 'toggle_habit_log',
        payload,
        id: `${payload.habit_id}:${normalizeDateISO(payload.tanggal)}`
      });
    }
  },

  // Create Doa, agenda, target, transaksi, dan item cepat boleh tanpa PIN.
  async mutate(sheet, action, payload = {}, id = null) {
    let apiUrl = getApiUrl();
    const publicCreate = action === 'create' &&
      ['Doa', 'Kalender', 'Target', 'Keuangan', 'Catatan', 'HidupSehatLog'].includes(sheet);
    const mutationId = id || payload.id || (publicCreate ? this.createMutationId() : null);
    const mutationPayload = publicCreate ? { ...payload, id: mutationId } : payload;
    if (!apiUrl) {
      if (this.isQueueable(sheet, action)) {
        return this.enqueueMutation({
          sheet,
          action,
          payload: mutationPayload,
          id: mutationId
        });
      }
      if (typeof window.promptApiUrlForSync !== 'function') {
        showToast('Belum terhubung ke spreadsheet.');
        return { ok: false };
      }
      apiUrl = await window.promptApiUrlForSync();
      if (!apiUrl) return { ok: false };
    }

    const publicTargetCompletion = sheet === 'Target' && action === 'complete_target';
    const requiresPin = !publicCreate && !publicTargetCompletion;
    let pin = '';
    if (requiresPin) {
      pin = getSessionPin();
      if (!pin && typeof window.promptPinForEdit === 'function') {
        pin = await window.promptPinForEdit();
      }
      if (!pin) {
        showToast('PIN diperlukan untuk menyimpan perubahan.');
        return { ok: false };
      }
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...(pin ? { pin } : {}), sheet, action, payload: mutationPayload, id: mutationId })
      });
      const json = await res.json();
      if (!json.ok) {
        if (requiresPin && /PIN/i.test(String(json.error || ''))) {
          clearSessionPin();
          window.updateAdminUiState?.();
        }
        showToast(json.error || 'Gagal menyimpan perubahan.');
      } else {
        if (sheet === 'HidupSehatLog' && action === 'create') {
          const row = { ...mutationPayload, id: json.id || mutationId };
          if (!(this.state.HidupSehatLog || []).some(item => String(item.id) === String(row.id))) {
            this.state.HidupSehatLog = [...(this.state.HidupSehatLog || []), row];
            this.saveCache();
          }
        } else if (Array.isArray(this.state[sheet])) {
          if (action === 'update' || action === 'update_ibadah_session') {
            const rows = [...this.state[sheet]];
            const idx = rows.findIndex(item => String(item.id) === String(mutationId));
            if (idx >= 0) {
              rows[idx] = json.data ? { ...rows[idx], ...json.data } : { ...rows[idx], ...mutationPayload };
              this.state[sheet] = rows;
              this.saveCache();
            }
          } else if (action === 'delete' || action === 'delete_ibadah_session') {
            this.state[sheet] = this.state[sheet].filter(item => String(item.id) !== String(mutationId));
            this.saveCache();
          }
        }
        if (pin) setSessionPinForToday(pin);
        this.isSynced = true;
        window.updateAdminUiState?.();
      }
      return json;
    } catch (error) {
      if (this.isQueueable(sheet, action)) {
        return this.enqueueMutation({
          sheet,
          action,
          payload: mutationPayload,
          id: mutationId
        });
      }
      showToast(`Koneksi gagal saat menyimpan: ${error.message}`);
      return { ok: false, error: error.message };
    }
  }
};
