const SheetsAPI = {
  state: {
    Doa: [],
    Kalender: [],
    Habit: [],
    Target: [],
    Olahraga: [],
    Keuangan: [],
    Catatan: []
  },

  loadCache() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.CACHE_DATA);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = { ...this.state, ...parsed };
      }
    } catch (_) {}
  },

  saveCache() {
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.CACHE_DATA, JSON.stringify(this.state));
  },

  // Baca data: tanpa PIN
  async syncAll() {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      showToast('Isi URL Web App Apps Script di ikon ⚙');
      return false;
    }

    try {
      showToast('Memuat data...');
      const url = `${apiUrl}?sheet=all`;
      const res = await fetch(url, { method: 'GET', redirect: 'follow' });
      const json = await res.json();

      if (!json.ok) {
        showToast(json.error || 'Gagal memuat data.');
        return false;
      }

      this.state = { ...this.state, ...json.data };
      this.saveCache();
      showToast('Data tersinkronisasi');
      return true;
    } catch (_) {
      showToast('Mode offline: menampilkan data cache');
      return false;
    }
  },

  // Edit data (create/update/delete): wajib PIN yang akan di-hash SHA-256 di Apps Script
  async mutate(sheet, action, payload = {}, id = null) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      showToast('Isi URL Web App Apps Script terlebih dahulu (⚙)');
      return { ok: false };
    }

    let pin = getSessionPin();
    if (!pin && typeof window.promptPinForEdit === 'function') {
      pin = await window.promptPinForEdit();
    }
    if (!pin) {
      showToast('PIN diperlukan untuk menyimpan perubahan.');
      return { ok: false };
    }

    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ pin, sheet, action, payload, id })
      });
      const json = await res.json();
      if (!json.ok) {
        sessionStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
        showToast(json.error || 'PIN tidak valid.');
      }
      return json;
    } catch (_) {
      showToast('Koneksi gagal saat menyimpan.');
      return { ok: false };
    }
  }
};