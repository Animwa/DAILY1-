const AppToolsModule = {
  themeKey: 'mydaily_theme',
  backupKeys: [
    APP_CONFIG.STORAGE_KEYS.CACHE_DATA,
    APP_CONFIG.STORAGE_KEYS.OUTBOX,
    APP_CONFIG.STORAGE_KEYS.PERSONAL_TRACKER,
    APP_CONFIG.STORAGE_KEYS.QURAN_INDEX,
    APP_CONFIG.STORAGE_KEYS.QURAN_VERSE_META,
    APP_CONFIG.STORAGE_KEYS.BUDGET_LIMIT,
    'mydaily_theme',
    'mydaily_guided_dhikr_v1',
    'mydaily_prayer_reminder_lead'
  ],

  init() {
    this.applyTheme(localStorage.getItem(this.themeKey) || this.getSystemTheme());
    document.getElementById('btnThemeToggle').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(this.themeKey, next);
      } catch (error) {
        showToast(`Tema berubah, tetapi preferensi tidak dapat disimpan: ${error.message}`);
      }
      this.applyTheme(next);
    });
    document.getElementById('btnExportBackup').addEventListener('click', () => this.exportBackup());
    document.getElementById('btnImportBackup').addEventListener('click', () => {
      document.getElementById('backupFileInput').click();
    });
    document.getElementById('backupFileInput').addEventListener('change', event => {
      this.importBackup(event.target.files && event.target.files[0]);
    });
    this.updateOutboxStatus();
    window.addEventListener('mydaily-outbox-change', () => this.updateOutboxStatus());
    window.addEventListener('online', () => this.updateOutboxStatus());
  },

  getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  },

  applyTheme(theme) {
    const selected = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = selected;
    const button = document.getElementById('btnThemeToggle');
    button.textContent = selected === 'dark' ? '☀' : '◐';
    button.setAttribute('aria-label', selected === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap');
    button.title = selected === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap';
    document.querySelector('meta[name="theme-color"]').content = selected === 'dark' ? '#111916' : '#0f5c4c';
  },

  exportBackup() {
    const data = {};
    this.backupKeys.forEach(key => {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    });
    const backup = {
      format: 'mydaily-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      data
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mydaily-backup-${getTodayISO()}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Cadangan lokal berhasil diekspor.');
  },

  async importBackup(file) {
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Berkas cadangan melebihi batas 10 MB.');
      const backup = JSON.parse(await file.text());
      if (!backup || backup.format !== 'mydaily-backup' || backup.version !== 1 ||
          !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
        throw new Error('Format atau versi cadangan tidak didukung.');
      }

      const entries = Object.entries(backup.data).filter(([key]) => this.backupKeys.includes(key));
      if (!entries.length) throw new Error('Tidak ada data aplikasi yang dikenali dalam cadangan.');
      let totalLength = 0;
      const parsedValues = new Map();
      entries.forEach(([key, value]) => {
        if (typeof value !== 'string') throw new Error(`Nilai cadangan ${key} tidak valid.`);
        totalLength += value.length;
        if (key !== this.themeKey) {
          try {
            parsedValues.set(key, JSON.parse(value));
          } catch (_) {
            throw new Error(`Isi cadangan ${key} bukan JSON yang valid.`);
          }
        }
      });
      if (totalLength > 10 * 1024 * 1024) throw new Error('Data dalam cadangan melebihi batas 10 MB.');
      const cache = parsedValues.get(APP_CONFIG.STORAGE_KEYS.CACHE_DATA);
      const personal = parsedValues.get(APP_CONFIG.STORAGE_KEYS.PERSONAL_TRACKER);
      const quranIndex = parsedValues.get(APP_CONFIG.STORAGE_KEYS.QURAN_INDEX);
      const verseMetadata = parsedValues.get(APP_CONFIG.STORAGE_KEYS.QURAN_VERSE_META);
      const outbox = parsedValues.get(APP_CONFIG.STORAGE_KEYS.OUTBOX);
      if (cache !== undefined && (!cache || typeof cache !== 'object' || Array.isArray(cache))) {
        throw new Error('Cache data cadangan tidak memiliki format yang benar.');
      }
      if (personal !== undefined && (!personal || typeof personal !== 'object' || Array.isArray(personal))) {
        throw new Error('Data tracker cadangan tidak memiliki format yang benar.');
      }
      if (quranIndex !== undefined && !Array.isArray(quranIndex)) {
        throw new Error('Indeks Al-Qur’an cadangan tidak memiliki format yang benar.');
      }
      if (verseMetadata !== undefined && (!verseMetadata || typeof verseMetadata !== 'object' || Array.isArray(verseMetadata))) {
        throw new Error('Metadata ayat cadangan tidak memiliki format yang benar.');
      }
      if (outbox !== undefined && (!Array.isArray(outbox) || outbox.some(item =>
        !item || typeof item !== 'object' || !this.isSafeOutboxEntry(item)
      ))) {
        throw new Error('Antrean perubahan cadangan tidak valid.');
      }
      const budget = parsedValues.get(APP_CONFIG.STORAGE_KEYS.BUDGET_LIMIT);
      if (budget !== undefined && (!Number.isFinite(Number(budget)) || Number(budget) < 0)) {
        throw new Error('Batas anggaran pada cadangan tidak valid.');
      }
      if (backup.data[this.themeKey] && !['light', 'dark'].includes(backup.data[this.themeKey])) {
        throw new Error('Tema pada cadangan tidak valid.');
      }
      const lead = parsedValues.get('mydaily_prayer_reminder_lead');
      if (lead !== undefined && ![0, 5, 10].includes(Number(lead))) {
        throw new Error('Pengaturan pengingat sholat pada cadangan tidak valid.');
      }
      if (!window.confirm('Pulihkan cadangan lokal? Data lokal saat ini pada kunci yang sama akan diganti. URL spreadsheet dan PIN tidak termasuk.')) return;

      const originals = entries.map(([key]) => [key, localStorage.getItem(key)]);
      try {
        entries.forEach(([key, value]) => localStorage.setItem(key, value));
      } catch (error) {
        originals.forEach(([key, value]) => {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        });
        throw error;
      }
      window.location.reload();
    } catch (error) {
      showToast(`Cadangan gagal dipulihkan: ${error.message}`);
    } finally {
      document.getElementById('backupFileInput').value = '';
    }
  },

  updateOutboxStatus() {
    const status = document.getElementById('outboxStatus');
    if (!status || typeof SheetsAPI === 'undefined') return;
    const count = SheetsAPI.getOutbox().length;
    status.textContent = count
      ? `${count} perubahan menunggu sinkronisasi${!getApiUrl() ? '; atur URL spreadsheet untuk mengirimnya.' : (navigator.onLine ? '; akan dicoba saat koneksi tersedia.' : ' karena perangkat sedang offline.')}`
      : 'Belum ada perubahan tertunda.';
  },

  isSafeOutboxEntry(item) {
    const publicCreate = item.action === 'create' &&
      ['Doa', 'Kalender', 'Target', 'Keuangan', 'Catatan'].includes(item.sheet);
    const habitToggle = item.sheet === 'HabitLog' && item.action === 'toggle_habit_log';
    return (publicCreate || habitToggle) &&
      typeof item.id === 'string' &&
      item.payload && typeof item.payload === 'object' && !Array.isArray(item.payload) &&
      !Object.prototype.hasOwnProperty.call(item.payload, 'pin');
  }
};
