const SheetsAPI = {
  isSynced: false,

  state: {
    Doa: [],
    Kalender: [],
    Habit: [],
    HabitLog: [],
    Target: [],
    Keuangan: [],
    Catatan: [],
    DzikirCustom: [],
    JenisOlahraga: [],
    'Pemantauan siklus': []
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
          JenisOlahraga: Array.isArray(parsed.JenisOlahraga) ? parsed.JenisOlahraga : [],
          'Pemantauan siklus': Array.isArray(parsed['Pemantauan siklus']) ? parsed['Pemantauan siklus'] : []
        };
      }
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
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      this.isSynced = false;
      window.updateAdminUiState?.();
      showToast('Belum terhubung ke spreadsheet.');
      return false;
    }

    try {
      showToast('Memuat data...');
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
      const cachedCustomDhikr = this.state.DzikirCustom || [];
      const cachedExerciseTypes = this.state.JenisOlahraga || [];
      const cachedCycleData = this.state['Pemantauan siklus'] || [];
      this.state = {
        Doa: Array.isArray(incoming.Doa) ? incoming.Doa : [],
        Kalender: Array.isArray(incoming.Kalender) ? incoming.Kalender : [],
        Habit: Array.isArray(incoming.Habit) ? incoming.Habit : [],
        HabitLog: Array.isArray(incoming.HabitLog) ? incoming.HabitLog : [],
        Target: Array.isArray(incoming.Target) ? incoming.Target : [],
        Keuangan: Array.isArray(incoming.Keuangan) ? incoming.Keuangan : [],
        Catatan: Array.isArray(incoming.Catatan) ? incoming.Catatan : [],
        DzikirCustom: Array.isArray(incoming.DzikirCustom) ? incoming.DzikirCustom : cachedCustomDhikr,
        JenisOlahraga: Array.isArray(incoming.JenisOlahraga) ? incoming.JenisOlahraga : cachedExerciseTypes,
        'Pemantauan siklus': Array.isArray(incoming['Pemantauan siklus'])
          ? incoming['Pemantauan siklus']
          : cachedCycleData
      };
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
        clearSessionPin();
        window.updateAdminUiState?.();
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

  // Aksi khusus viewer: mencentang status & mengisi catatan pelaksanaan habit harian tanpa PIN admin
  async toggleHabitLog(payload = {}) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      showToast('Belum terhubung ke spreadsheet.');
      return { ok: false };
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
    } catch (_) {
      showToast('Koneksi gagal saat menyimpan catatan habit.');
      return { ok: false };
    }
  },

  // Create Doa, agenda, target, transaksi, dan item cepat boleh tanpa PIN.
  async mutate(sheet, action, payload = {}, id = null) {
    let apiUrl = getApiUrl();
    if (!apiUrl) {
      if (typeof window.promptApiUrlForSync !== 'function') {
        showToast('Belum terhubung ke spreadsheet.');
        return { ok: false };
      }
      apiUrl = await window.promptApiUrlForSync();
      if (!apiUrl) return { ok: false };
    }

    const requiresPin = !(action === 'create' &&
      ['Doa', 'Kalender', 'Target', 'Keuangan', 'Catatan'].includes(sheet));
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
        body: JSON.stringify({ ...(pin ? { pin } : {}), sheet, action, payload, id })
      });
      const json = await res.json();
      if (!json.ok) {
        if (requiresPin) {
          clearSessionPin();
          window.updateAdminUiState?.();
        }
        showToast(json.error || 'PIN tidak valid.');
      } else {
        if (pin) setSessionPinForToday(pin);
        this.isSynced = true;
        window.updateAdminUiState?.();
      }
      return json;
    } catch (_) {
      showToast('Koneksi gagal saat menyimpan.');
      return { ok: false };
    }
  }
};
