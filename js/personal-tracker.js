const PersonalTrackerModule = {
  state: {
    dhikr: { selected: 'subhanallah', custom: { latin: '', arabic: '', meaning: '' }, target: 33, haptic: false, days: {} },
    cycle: { startDate: '', cycleLength: 28, periodLength: 5, days: {}, private: false },
    ibadah: { reading: {}, murojaah: {} },
    wellness: { targetMl: 2000, days: {} }
  },

  init() {
    this.load();
    this.renderCustomDhikrOptions();
    this.bindDhikr();
    this.bindCustomDhikrAdmin();
    this.bindCycle();
    this.bindIbadahProgress();
    this.bindWellness();
    this.renderAll();
  },

  load() {
    try {
      let raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.PERSONAL_TRACKER);
      if (!raw) {
        const legacyRaw = localStorage.getItem('mydaily_bacaan');
        if (legacyRaw) {
          const legacyData = JSON.parse(legacyRaw);
          const legacyProgress = legacyData && (legacyData.ibadah || legacyData.bacaan || legacyData.quran)
            ? (legacyData.ibadah || legacyData.bacaan || legacyData.quran)
            : legacyData;
          raw = JSON.stringify({ bacaan: legacyProgress });
        }
      }
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') throw new Error('format data tidak valid');
      const validObject = value => value && typeof value === 'object' && !Array.isArray(value);
      const legacyIbadah = validObject(saved.ibadah)
        ? saved.ibadah
        : (validObject(saved.bacaan) ? saved.bacaan : saved.quran);
      const shouldMigrateIbadah = !validObject(saved.ibadah) &&
        (validObject(saved.bacaan) || validObject(saved.quran));
      if (validObject(saved.dhikr)) {
        Object.assign(this.state.dhikr, saved.dhikr);
        if (!validObject(this.state.dhikr.days)) this.state.dhikr.days = {};
        if (!validObject(this.state.dhikr.custom)) this.state.dhikr.custom = { latin: '', arabic: '', meaning: '' };
        ['latin', 'arabic', 'meaning'].forEach(key => {
          this.state.dhikr.custom[key] = String(this.state.dhikr.custom[key] || '');
        });
        const selectedDhikr = String(this.state.dhikr.selected || '');
        if (!['subhanallah', 'alhamdulillah', 'allahu-akbar', 'astaghfirullah', 'tahlil', 'custom'].includes(selectedDhikr) &&
            !/^shared-[\w-]{1,120}$/.test(selectedDhikr)) {
          this.state.dhikr.selected = 'subhanallah';
        } else {
          this.state.dhikr.selected = selectedDhikr;
        }
        const target = Number(this.state.dhikr.target);
        this.state.dhikr.target = Number.isInteger(target) && target >= 1 && target <= 100000 ? target : 33;
        Object.keys(this.state.dhikr.days).forEach(date => {
          if (!validObject(this.state.dhikr.days[date])) {
            delete this.state.dhikr.days[date];
            return;
          }
          Object.keys(this.state.dhikr.days[date]).forEach(id => {
            const entry = this.state.dhikr.days[date][id];
            const count = Number(entry && entry.count);
            const entryTarget = Number(entry && entry.target);
            if (!validObject(entry)) {
              delete this.state.dhikr.days[date][id];
            } else {
              entry.count = Number.isInteger(count) && count >= 0 ? count : 0;
              entry.target = Number.isInteger(entryTarget) && entryTarget >= 1 && entryTarget <= 100000 ? entryTarget : this.state.dhikr.target;
            }
          });
        });
      }
      if (validObject(saved.cycle)) {
        Object.assign(this.state.cycle, saved.cycle);
        if (!validObject(this.state.cycle.days)) this.state.cycle.days = {};
        const cycleLength = Number(this.state.cycle.cycleLength);
        const periodLength = Number(this.state.cycle.periodLength);
        this.state.cycle.cycleLength = Number.isInteger(cycleLength) && cycleLength >= 15 && cycleLength <= 60 ? cycleLength : 28;
        this.state.cycle.periodLength = Number.isInteger(periodLength) && periodLength >= 1 && periodLength <= 10 ? periodLength : 5;
        this.state.cycle.startDate = this.isValidISODate(this.state.cycle.startDate) ? this.state.cycle.startDate : '';
        this.state.cycle.private = Boolean(this.state.cycle.private);
        Object.keys(this.state.cycle.days).forEach(date => {
          if (!validObject(this.state.cycle.days[date])) delete this.state.cycle.days[date];
        });
      }
      if (validObject(legacyIbadah)) {
        Object.assign(this.state.ibadah, legacyIbadah);
        if (!validObject(this.state.ibadah.reading)) this.state.ibadah.reading = {};
        if (!validObject(this.state.ibadah.murojaah)) this.state.ibadah.murojaah = {};
        ['reading', 'murojaah'].forEach(kind => {
          Object.keys(this.state.ibadah[kind]).forEach(date => {
            if (!validObject(this.state.ibadah[kind][date])) delete this.state.ibadah[kind][date];
          });
        });
      }
      if (validObject(saved.wellness)) {
        Object.assign(this.state.wellness, saved.wellness);
        if (!validObject(this.state.wellness.days)) this.state.wellness.days = {};
        const waterTarget = Number(this.state.wellness.targetMl);
        this.state.wellness.targetMl = Number.isInteger(waterTarget) && waterTarget >= 250 && waterTarget <= 10000 ? waterTarget : 2000;
        Object.keys(this.state.wellness.days).forEach(date => {
          if (!validObject(this.state.wellness.days[date])) delete this.state.wellness.days[date];
        });
      }
      if (shouldMigrateIbadah) this.save();
    } catch (error) {
      showToast(`Data tracker lokal tidak dapat dibaca: ${error.message}`);
    }
  },

  save() {
    try {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.PERSONAL_TRACKER, JSON.stringify(this.state));
      return true;
    } catch (error) {
      showToast(`Gagal menyimpan data lokal: ${error.message}`);
      return false;
    }
  },

  renderAll() {
    this.renderCustomDhikrOptions();
    this.renderCustomDhikrList();
    this.renderDhikr();
    this.renderCycleSettings();
    this.renderCycleDate(TrackerKeuanganModule.selectedDate);
    this.renderIbadahHistory();
    this.renderWellness();
  },

  renderCustomDhikrOptions() {
    const select = document.getElementById('dhikrSelect');
    if (!select) return;
    select.querySelectorAll('option[data-shared-dhikr]').forEach(option => option.remove());
    const entries = Array.isArray(SheetsAPI.state.DzikirCustom) ? SheetsAPI.state.DzikirCustom : [];
    entries.forEach(entry => {
      if (!entry || !entry.id) return;
      const option = document.createElement('option');
      option.value = `shared-${String(entry.id)}`;
      option.dataset.sharedDhikr = 'true';
      option.textContent = String(entry.nama || entry.latin || 'Dzikir bersama').slice(0, 120);
      select.appendChild(option);
    });
    const selectedExists = Array.from(select.options).some(option => option.value === this.state.dhikr.selected);
    if (!selectedExists) this.state.dhikr.selected = 'subhanallah';
    select.value = this.state.dhikr.selected;
  },

  renderCustomDhikrList() {
    const container = document.getElementById('customDhikrList');
    if (!container) return;
    const entries = Array.isArray(SheetsAPI.state.DzikirCustom) ? SheetsAPI.state.DzikirCustom : [];
    container.innerHTML = '';
    if (!entries.length) {
      container.innerHTML = '<p class="empty-state">Belum ada dzikir bersama. Admin dapat menambahkannya setelah tersambung ke Sheets.</p>';
      return;
    }
    entries.forEach(entry => {
      const card = document.createElement('article');
      card.className = 'recap-day-card';
      const title = document.createElement('strong');
      title.textContent = String(entry.nama || entry.latin || 'Dzikir');
      card.appendChild(title);
      if (entry.arab) {
        const arab = document.createElement('p');
        arab.className = 'arabic-text sm';
        arab.dir = 'rtl';
        arab.textContent = String(entry.arab);
        card.appendChild(arab);
      }
      if (entry.latin && entry.latin !== entry.nama) {
        const latin = document.createElement('p');
        latin.className = 'latin-text';
        latin.textContent = String(entry.latin);
        card.appendChild(latin);
      }
      if (entry.arti) {
        const meaning = document.createElement('p');
        meaning.className = 'card-sub';
        meaning.textContent = String(entry.arti);
        card.appendChild(meaning);
      }
      const actions = document.createElement('div');
      actions.className = 'form-row admin-only-block';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'edit-btn';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => this.editCustomDhikr(entry));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger-btn';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', () => this.deleteCustomDhikr(entry));
      actions.append(edit, remove);
      card.appendChild(actions);
      container.appendChild(card);
    });
  },

  bindCustomDhikrAdmin() {
    const form = document.getElementById('formCustomDhikr');
    const resetForm = () => {
      form.reset();
      document.getElementById('customDhikrId').value = '';
      document.getElementById('customDhikrFormTitle').textContent = 'Tambah dzikir bersama';
      document.getElementById('btnSubmitCustomDhikr').textContent = 'Simpan dzikir';
      document.getElementById('btnCancelCustomDhikr').classList.add('hidden');
    };
    document.getElementById('btnCancelCustomDhikr').addEventListener('click', resetForm);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const payload = {
        nama: document.getElementById('customDhikrName').value.trim(),
        latin: document.getElementById('customDhikrLatin').value.trim(),
        arab: document.getElementById('customDhikrArabic').value.trim(),
        arti: document.getElementById('customDhikrMeaning').value.trim()
      };
      const fields = [payload.nama, payload.latin, payload.arab, payload.arti];
      if (!payload.nama || !payload.arti ||
          fields.some(value => value.length > 300 || /^[=+\-@\t\r]/.test(value))) {
        showToast('Nama dan arti wajib diisi; teks tidak boleh diawali karakter formula.');
        return;
      }
      if (payload.nama.length > 120 || payload.latin.length > 120 || payload.arab.length > 300 || payload.arti.length > 300) {
        showToast('Nama/Latin maksimal 120 karakter; teks Arab dan arti maksimal 300 karakter.');
        return;
      }
      const id = document.getElementById('customDhikrId').value;
      const action = id ? 'update' : 'create';
      const result = await SheetsAPI.mutate('DzikirCustom', action, payload, id || null);
      if (!result || !result.ok) return;
      const rows = SheetsAPI.state.DzikirCustom || [];
      if (action === 'create') {
        rows.push({ ...payload, id: result.id, created_at: new Date().toISOString() });
      } else {
        const index = rows.findIndex(row => String(row.id) === String(id));
        if (index >= 0) rows[index] = { ...rows[index], ...payload };
      }
      SheetsAPI.state.DzikirCustom = rows;
      SheetsAPI.saveCache();
      resetForm();
      this.renderAll();
      await SheetsAPI.syncAll();
      this.renderAll();
    });
  },

  editCustomDhikr(entry) {
    document.getElementById('customDhikrId').value = String(entry.id);
    document.getElementById('customDhikrName').value = String(entry.nama || entry.latin || '');
    document.getElementById('customDhikrLatin').value = String(entry.latin || '');
    document.getElementById('customDhikrArabic').value = String(entry.arab || '');
    document.getElementById('customDhikrMeaning').value = String(entry.arti || '');
    document.getElementById('customDhikrFormTitle').textContent = 'Edit dzikir bersama';
    document.getElementById('btnSubmitCustomDhikr').textContent = 'Perbarui dzikir';
    document.getElementById('btnCancelCustomDhikr').classList.remove('hidden');
    document.getElementById('customDhikrName').focus();
  },

  async deleteCustomDhikr(entry) {
    if (!window.confirm(`Hapus dzikir "${entry.nama || entry.latin || 'Dzikir'}" dari daftar bersama?`)) return;
    const result = await SheetsAPI.mutate('DzikirCustom', 'delete', {}, entry.id);
    if (!result || !result.ok) return;
    SheetsAPI.state.DzikirCustom = (SheetsAPI.state.DzikirCustom || [])
      .filter(row => String(row.id) !== String(entry.id));
    if (this.state.dhikr.selected === `shared-${entry.id}`) this.state.dhikr.selected = 'subhanallah';
    SheetsAPI.saveCache();
    this.save();
    this.renderAll();
    await SheetsAPI.syncAll();
    this.renderAll();
  },

  getDhikrInfo() {
    const items = {
      subhanallah: { latin: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', meaning: 'Mahasuci Allah.' },
      alhamdulillah: { latin: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', meaning: 'Segala puji bagi Allah.' },
      'allahu-akbar': { latin: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ', meaning: 'Allah Mahabesar.' },
      astaghfirullah: { latin: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّهَ', meaning: 'Aku memohon ampun kepada Allah.' },
      tahlil: { latin: 'Laa ilaaha illallah', arabic: 'لَا إِلَٰهَ إِلَّا اللَّهُ', meaning: 'Tiada sesembahan yang berhak disembah selain Allah.' }
    };
    if (this.state.dhikr.selected === 'custom') {
      return {
        latin: this.state.dhikr.custom.latin.trim() || 'Dzikir kustom',
        arabic: this.state.dhikr.custom.arabic.trim(),
        meaning: this.state.dhikr.custom.meaning.trim()
      };
    }
    if (String(this.state.dhikr.selected).startsWith('shared-')) {
      const id = this.state.dhikr.selected.slice('shared-'.length);
      const entry = (SheetsAPI.state.DzikirCustom || []).find(item => String(item.id) === id);
      if (entry) {
        return {
          latin: String(entry.latin || entry.nama || 'Dzikir bersama'),
          arabic: String(entry.arab || ''),
          meaning: String(entry.arti || '')
        };
      }
      return { latin: 'Dzikir bersama (tidak tersedia)', arabic: '', meaning: '' };
    }
    return items[this.state.dhikr.selected] || items.subhanallah;
  },

  getDhikrEntry(date = getTodayISO()) {
    const days = this.state.dhikr.days;
    if (!days[date]) days[date] = {};
    const id = this.state.dhikr.selected;
    if (!days[date][id]) {
      days[date][id] = { count: 0, target: this.state.dhikr.target };
    }
    return days[date][id];
  },

  bindDhikr() {
    const select = document.getElementById('dhikrSelect');
    const customFields = document.getElementById('dhikrCustomFields');
    select.value = this.state.dhikr.selected;
    const customInputs = {
      latin: document.getElementById('dhikrCustomLatin'),
      arabic: document.getElementById('dhikrCustomArabic'),
      meaning: document.getElementById('dhikrCustomMeaning')
    };
    Object.keys(customInputs).forEach(key => { customInputs[key].value = this.state.dhikr.custom[key] || ''; });
    select.addEventListener('change', () => {
      this.state.dhikr.selected = select.value;
      customFields.classList.toggle('hidden', select.value !== 'custom');
      this.state.dhikr.target = this.getDhikrEntry().target || this.state.dhikr.target;
      this.renderDhikr();
      this.save();
    });
    Object.keys(customInputs).forEach(key => {
      customInputs[key].addEventListener('input', () => {
        this.state.dhikr.custom[key] = customInputs[key].value;
        this.renderDhikrText();
        this.save();
      });
    });
    const targetSelect = document.getElementById('dhikrTargetSelect');
    const customTarget = document.getElementById('dhikrCustomTarget');
    targetSelect.addEventListener('change', () => {
      customTarget.classList.toggle('hidden', targetSelect.value !== 'custom');
      if (targetSelect.value !== 'custom') {
        this.setDhikrTarget(Number(targetSelect.value));
      } else {
        customTarget.value = '';
        customTarget.focus();
      }
    });
    customTarget.addEventListener('change', () => {
      const target = Number(customTarget.value);
      if (!Number.isInteger(target) || target < 1 || target > 100000) {
        showToast('Target custom harus berupa angka 1–100.000.');
        return;
      }
      this.setDhikrTarget(target);
    });
    document.getElementById('dhikrHaptic').checked = Boolean(this.state.dhikr.haptic);
    document.getElementById('dhikrHaptic').addEventListener('change', event => {
      this.state.dhikr.haptic = event.target.checked;
      this.save();
    });
    document.getElementById('btnDhikrAdd').addEventListener('click', () => {
      const entry = this.getDhikrEntry();
      entry.count = Math.min(1000000000, Math.max(0, Number(entry.count) || 0) + 1);
      this.renderDhikr();
      this.save();
      if (this.state.dhikr.haptic && 'vibrate' in navigator) navigator.vibrate(18);
      if (entry.count === entry.target) showToast('Target dzikir tercapai.');
    });
    document.getElementById('btnDhikrReset').addEventListener('click', () => {
      if (!window.confirm('Ulangi hitungan dzikir hari ini?')) return;
      this.getDhikrEntry().count = 0;
      this.renderDhikr();
      this.save();
    });
    customFields.classList.toggle('hidden', select.value !== 'custom');
    this.renderDhikr();
  },

  setDhikrTarget(target) {
    if (!Number.isInteger(target) || target < 1 || target > 100000) {
      showToast('Target harus berupa angka 1–100.000.');
      return;
    }
    this.state.dhikr.target = target;
    this.getDhikrEntry().target = target;
    this.renderDhikr();
    this.save();
  },

  renderDhikrText() {
    const info = this.getDhikrInfo();
    document.getElementById('dhikrArabic').textContent = info.arabic;
    document.getElementById('dhikrLatin').textContent = info.latin;
    document.getElementById('dhikrMeaning').textContent = info.meaning;
  },

  renderDhikr() {
    this.renderDhikrText();
    const entry = this.getDhikrEntry();
    const target = Math.max(1, Number(entry.target) || Number(this.state.dhikr.target) || 33);
    const count = Math.max(0, Number(entry.count) || 0);
    this.state.dhikr.target = target;
    const countDisplay = document.getElementById('dhikrCount');
    countDisplay.textContent = String(count).padStart(4, '0');
    countDisplay.classList.toggle('compact', String(count).length > 4);
    document.getElementById('dhikrProgress').style.width = `${Math.min(100, Math.round(count / target * 100))}%`;
    document.getElementById('dhikrProgressLabel').textContent = `${count} dari ${target}`;
    const targetSelect = document.getElementById('dhikrTargetSelect');
    const preset = ['33', '66', '99', '100'].includes(String(target));
    targetSelect.value = preset ? String(target) : 'custom';
    const customTarget = document.getElementById('dhikrCustomTarget');
    customTarget.classList.toggle('hidden', preset);
    if (!preset) customTarget.value = String(target);
    this.renderDhikrHistory();
  },

  renderDhikrHistory() {
    const container = document.getElementById('dhikrHistory');
    const days = Object.keys(this.state.dhikr.days).sort().reverse().slice(0, 14);
    container.innerHTML = '';
    if (!days.length) {
      container.innerHTML = '<p class="empty-state">Riwayat dzikir akan muncul setelah hitungan disimpan.</p>';
      return;
    }
    days.forEach(date => {
      const data = this.state.dhikr.days[date] || {};
      const entries = Object.keys(data).filter(key => Number(data[key].count) > 0);
      if (!entries.length) return;
      const row = document.createElement('div');
      row.className = 'recap-day-card';
      const title = document.createElement('strong');
      title.textContent = formatDateLongID(date);
      row.appendChild(title);
      entries.forEach(key => {
        const info = key === 'custom'
          ? { latin: this.state.dhikr.custom.latin || 'Dzikir kustom' }
          : this.getDhikrInfoById(key);
        const item = document.createElement('p');
        item.className = 'recap-item';
        item.textContent = `${info.latin}: ${Number(data[key].count) || 0} kali`;
        row.appendChild(item);
      });
      container.appendChild(row);
    });
    if (!container.childElementCount) {
      container.innerHTML = '<p class="empty-state">Riwayat dzikir akan muncul setelah hitungan disimpan.</p>';
    }
  },

  getDhikrInfoById(id) {
    const active = this.state.dhikr.selected;
    this.state.dhikr.selected = id;
    const info = this.getDhikrInfo();
    this.state.dhikr.selected = active;
    return info;
  },

  bindCycle() {
    document.getElementById('cyclePrivacyToggle').checked = Boolean(this.state.cycle.private);
    document.getElementById('cyclePrivacyToggle').addEventListener('change', event => {
      this.state.cycle.private = event.target.checked;
      document.getElementById('cyclePrivateDetails').classList.toggle('hidden', event.target.checked);
      this.save();
      TrackerKeuanganModule.renderCalendar();
    });
    document.getElementById('formCycleSettings').addEventListener('submit', event => {
      event.preventDefault();
      const start = document.getElementById('cycleStartDate').value;
      const cycleLength = Number(document.getElementById('cycleLength').value);
      const periodLength = Number(document.getElementById('periodLength').value);
      if (start && !this.isValidISODate(start)) {
        showToast('Tanggal mulai siklus tidak valid.');
        return;
      }
      if (!Number.isInteger(cycleLength) || cycleLength < 15 || cycleLength > 60 ||
          !Number.isInteger(periodLength) || periodLength < 1 || periodLength > 10) {
        showToast('Panjang siklus harus 15–60 hari dan lama haid 1–10 hari.');
        return;
      }
      this.state.cycle.startDate = start;
      this.state.cycle.cycleLength = cycleLength;
      this.state.cycle.periodLength = periodLength;
      this.save();
      this.renderCycleSettings();
      this.renderCycleDate(TrackerKeuanganModule.selectedDate);
      TrackerKeuanganModule.renderCalendar();
      showToast('Pengaturan siklus disimpan di perangkat ini.');
    });
    document.getElementById('formCycleDay').addEventListener('submit', event => {
      event.preventDefault();
      const date = TrackerKeuanganModule.selectedDate;
      const status = document.getElementById('cycleStatus').value;
      const symptoms = document.getElementById('cycleSymptoms').value.trim();
      if (!this.isValidISODate(date)) {
        showToast('Tanggal kalender tidak valid.');
        return;
      }
      if (!status && !symptoms) {
        delete this.state.cycle.days[date];
      } else {
        this.state.cycle.days[date] = { status, symptoms };
      }
      if (status === 'period') this.state.cycle.startDate = date;
      this.save();
      this.renderCycleSettings();
      this.renderCycleDate(date);
      TrackerKeuanganModule.renderCalendar();
      showToast('Catatan siklus disimpan di perangkat ini.');
    });
    document.getElementById('cyclePrivateDetails').classList.toggle('hidden', Boolean(this.state.cycle.private));
    this.renderCycleSettings();
  },

  renderCycleSettings() {
    const cycle = this.state.cycle;
    document.getElementById('cycleStartDate').value = cycle.startDate || '';
    document.getElementById('cycleLength').value = Number(cycle.cycleLength) || 28;
    document.getElementById('periodLength').value = Number(cycle.periodLength) || 5;
    const phase = document.getElementById('cyclePhaseLabel');
    if (!cycle.startDate || !this.isValidISODate(cycle.startDate)) {
      phase.textContent = 'Belum ada data siklus';
      return;
    }
    const todayDelta = this.daysBetween(cycle.startDate, getTodayISO());
    const cycleDay = ((todayDelta % cycle.cycleLength) + cycle.cycleLength) % cycle.cycleLength + 1;
    const nextStart = this.addDays(getTodayISO(), cycle.cycleLength - ((todayDelta % cycle.cycleLength + cycle.cycleLength) % cycle.cycleLength));
    phase.textContent = `Hari ke-${cycleDay} · Estimasi periode berikutnya: ${formatDateLongID(nextStart)}`;
  },

  renderCycleDate(date) {
    const day = this.state.cycle.days[date] || {};
    document.getElementById('cycleSelectedDateLabel').textContent = formatDateLongID(date);
    const status = document.getElementById('cycleStatus');
    const symptoms = document.getElementById('cycleSymptoms');
    if (status) status.value = day.status || '';
    if (symptoms) symptoms.value = day.symptoms || '';
    const summary = document.getElementById('cycleSelectedSummary');
    if (!summary) return;
    if (this.state.cycle.private) {
      summary.textContent = 'Detail siklus disembunyikan.';
      return;
    }
    const marker = this.getCycleMarker(date);
    const labels = { period: 'Haid tercatat', estimate: 'Perkiraan periode', spotting: 'Flek tercatat', symptoms: 'Catatan gejala' };
    summary.textContent = labels[day.status] || (marker === 'estimate' ? 'Perkiraan periode berdasarkan siklus terakhir.' : 'Belum ada catatan siklus untuk tanggal ini.');
  },

  getCycleMarker(date) {
    const cycle = this.state.cycle;
    if (cycle.private) return '';
    const logged = cycle.days[date];
    if (logged && logged.status === 'period') return 'period';
    if (logged && logged.status) return '';
    if (!cycle.startDate || !this.isValidISODate(cycle.startDate)) return '';
    const delta = this.daysBetween(cycle.startDate, date);
    if (delta < 0) return '';
    const dayInCycle = delta % cycle.cycleLength;
    if (dayInCycle < cycle.periodLength) {
      return delta < cycle.cycleLength ? 'period' : 'estimate';
    }
    return '';
  },

  bindIbadahProgress() {
    ['reading', 'murojaah'].forEach(kind => {
      const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
      const dateInput = document.getElementById(`${prefix}Date`);
      const surahInput = document.getElementById(`${prefix}Surah`);
      const ayatInput = document.getElementById(`${prefix}Ayat`);
      const pageInput = document.getElementById(`${prefix}Page`);
      dateInput.value = getTodayISO();
      dateInput.addEventListener('change', () => this.fillIbadahForm(kind));
      surahInput.addEventListener('input', () => this.syncIbadahSurah(kind, true));
      ayatInput.addEventListener('input', () => this.updateIbadahPosition(kind));
      pageInput.addEventListener('input', () => {
        pageInput.dataset.userEditedPage = pageInput.value ? 'true' : 'false';
        if (!pageInput.value) this.updateIbadahPosition(kind);
      });
      const form = document.getElementById(kind === 'reading' ? 'formIbadahReading' : 'formIbadahMurojaah');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const date = dateInput.value;
        const enteredSurah = surahInput.value.trim();
        const surah = QuranModule.findSurah(enteredSurah);
        const entry = {
          surah: surah ? `${surah.id}. ${surah.transliteration}` : enteredSurah,
          surahId: surah ? surah.id : '',
          ayat: ayatInput.value,
          page: pageInput.value,
          pageAuto: pageInput.dataset.userEditedPage !== 'true',
          juz: document.getElementById(`${prefix}Juz`).value,
          note: document.getElementById(`${prefix}Note`).value.trim()
        };
        if (!this.isValidISODate(date)) {
          showToast('Pilih tanggal yang valid untuk progres bacaan.');
          return;
        }
        if (enteredSurah && !surah) {
          showToast('Pilih surat dari daftar saran nomor/nama surat.');
          surahInput.focus();
          return;
        }
        if (entry.ayat && !surah) {
          showToast('Pilih surat terlebih dahulu untuk memvalidasi nomor ayat.');
          surahInput.focus();
          return;
        }
        if (!entry.surah && !entry.ayat && !entry.page && !entry.juz && !entry.note) {
          showToast('Isi setidaknya satu posisi atau catatan bacaan.');
          return;
        }
        const ranges = [['page', 1, 604], ['juz', 1, 30]];
        for (const [field, min, max] of ranges) {
          if (entry[field] !== '' && (!Number.isInteger(Number(entry[field])) || Number(entry[field]) < min || Number(entry[field]) > max)) {
            showToast(`${field} harus berupa angka ${min}–${max}.`);
            return;
          }
          if (entry[field] !== '') entry[field] = Number(entry[field]);
        }
        if (entry.ayat !== '') {
          const maxAyat = surah ? surah.total_verses : 0;
          if (!Number.isInteger(Number(entry.ayat)) || Number(entry.ayat) < 1 || Number(entry.ayat) > maxAyat) {
            showToast(`Nomor ayat harus berada pada rentang 1–${maxAyat || 'jumlah ayat surat'}.`);
            ayatInput.focus();
            return;
          }
          entry.ayat = Number(entry.ayat);
        }
        this.state.ibadah[kind][date] = entry;
        if (!this.save()) return;
        this.renderIbadahHistory();
        showToast('Catatan ibadah disimpan di perangkat ini.');
      });
      this.fillIbadahForm(kind);
    });
  },

  fillIbadahForm(kind) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const date = document.getElementById(`${prefix}Date`).value || getTodayISO();
    const records = this.state.ibadah[kind];
    const sourceDate = records[date] ? date : Object.keys(records).filter(key => key < date).sort().reverse()[0];
    const entry = sourceDate ? records[sourceDate] : {};
    const surah = QuranModule.findSurah(String(entry.surahId || entry.surah || ''));
    document.getElementById(`${prefix}Surah`).value = surah
      ? `${surah.id}. ${surah.transliteration}`
      : (entry.surah || '');
    document.getElementById(`${prefix}Ayat`).value = entry.ayat || '';
    const pageInput = document.getElementById(`${prefix}Page`);
    pageInput.value = entry.page || '';
    pageInput.dataset.userEditedPage = entry.page && entry.pageAuto !== true ? 'true' : 'false';
    document.getElementById(`${prefix}Juz`).value = entry.juz || '';
    document.getElementById(`${prefix}Note`).value = entry.note || '';
    this.syncIbadahSurah(kind, false);
  },

  syncIbadahSurah(kind, userChanged) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const surahInput = document.getElementById(`${prefix}Surah`);
    const ayatInput = document.getElementById(`${prefix}Ayat`);
    const pageInput = document.getElementById(`${prefix}Page`);
    const meta = document.getElementById(`${prefix}SurahMeta`);
    const surah = QuranModule.findSurah(surahInput.value);
    if (!surah) {
      ayatInput.removeAttribute('max');
      meta.textContent = surahInput.value
        ? 'Pilih surat yang cocok dari saran daftar 114 surat.'
        : 'Pilih surat untuk melihat jumlah ayat.';
      return;
    }

    ayatInput.max = String(surah.total_verses);
    meta.textContent = `Maks. ${surah.total_verses} ayat`;
    if (userChanged) {
      const currentAyat = Number(ayatInput.value);
      if (!currentAyat || currentAyat > surah.total_verses || currentAyat < 1) ayatInput.value = '1';
      pageInput.dataset.userEditedPage = 'false';
      pageInput.value = '';
    }
    this.updateIbadahPosition(kind);
  },

  async updateIbadahPosition(kind) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const surahInput = document.getElementById(`${prefix}Surah`);
    const ayatInput = document.getElementById(`${prefix}Ayat`);
    const pageInput = document.getElementById(`${prefix}Page`);
    const juzInput = document.getElementById(`${prefix}Juz`);
    const meta = document.getElementById(`${prefix}SurahMeta`);
    const surah = QuranModule.findSurah(surahInput.value);
    const ayah = Number(ayatInput.value);
    if (!surah || !Number.isInteger(ayah) || ayah < 1 || ayah > surah.total_verses) return;

    const fallbackJuz = QuranModule.estimateJuz(surah.id, ayah);
    const fallbackPage = QuranModule.estimatePage(surah.id, ayah);
    juzInput.value = String(fallbackJuz);
    if (pageInput.dataset.userEditedPage !== 'true') pageInput.value = String(fallbackPage);
    meta.textContent = `Maks. ${surah.total_verses} ayat · Juz ${fallbackJuz} · Hal. ~${fallbackPage}`;

    const metadata = await QuranModule.getVerseMetadata(surah.id);
    if (surahInput.value !== `${surah.id}. ${surah.transliteration}` && QuranModule.findSurah(surahInput.value)?.id !== surah.id) return;
    if (Number(ayatInput.value) !== ayah || !metadata || !metadata[ayah - 1]) return;
    const position = metadata[ayah - 1];
    if (Number.isInteger(position.juz) && position.juz >= 1 && position.juz <= 30) juzInput.value = String(position.juz);
    if (pageInput.dataset.userEditedPage !== 'true' && Number.isInteger(position.page) && position.page >= 1 && position.page <= 604) {
      pageInput.value = String(position.page);
    }
    meta.textContent = `Maks. ${surah.total_verses} ayat · Juz ${juzInput.value} · Hal. ${pageInput.value}`;
  },

  renderIbadahHistory() {
    const container = document.getElementById('ibadahProgressHistory');
    const entries = [];
    ['reading', 'murojaah'].forEach(kind => {
      Object.keys(this.state.ibadah[kind]).forEach(date => {
        entries.push({ kind, date, data: this.state.ibadah[kind][date] });
      });
    });
    entries.sort((a, b) => b.date.localeCompare(a.date));
    container.innerHTML = '';
    if (!entries.length) {
      container.innerHTML = '<p class="empty-state">Riwayat akan muncul setelah progres bacaan disimpan.</p>';
      return;
    }
    entries.slice(0, 30).forEach(entry => {
      const card = document.createElement('div');
      card.className = 'recap-day-card';
      const title = document.createElement('strong');
      title.textContent = `${formatDateLongID(entry.date)} · ${entry.kind === 'reading' ? "Ibadah: Membaca Al-Qur'an" : "Ibadah: Muroja'ah"}`;
      const details = [];
      if (entry.data.surah) details.push(entry.data.surah);
      if (entry.data.ayat) details.push(`ayat ${entry.data.ayat}`);
      if (entry.data.page) details.push(`hal. ${entry.data.page}`);
      if (entry.data.juz) details.push(`juz ${entry.data.juz}`);
      const text = document.createElement('p');
      text.className = 'recap-item';
      text.textContent = [details.join(' · '), entry.data.note].filter(Boolean).join(' — ');
      card.append(title, text);
      container.appendChild(card);
    });
  },

  bindWellness() {
    const dateInput = document.getElementById('wellnessDate');
    dateInput.value = getTodayISO();
    dateInput.addEventListener('change', () => this.renderWellness());
    document.getElementById('waterMl').addEventListener('input', () => this.renderWater());
    document.getElementById('waterTarget').addEventListener('input', () => this.renderWater());
    document.getElementById('btnAddWater').addEventListener('click', () => {
      const current = Number(document.getElementById('waterMl').value) || 0;
      document.getElementById('waterMl').value = Math.min(20000, current + 250);
      this.renderWater();
    });
    document.getElementById('formWellness').addEventListener('submit', event => {
      event.preventDefault();
      const date = dateInput.value;
      const waterMl = Number(document.getElementById('waterMl').value);
      const targetMl = Number(document.getElementById('waterTarget').value);
      const sleepHours = document.getElementById('sleepHours').value;
      if (!this.isValidISODate(date) || !Number.isInteger(waterMl) || waterMl < 0 || waterMl > 20000 ||
          !Number.isInteger(targetMl) || targetMl < 250 || targetMl > 10000) {
        showToast('Periksa tanggal, jumlah air (0–20.000 ml), dan target (250–10.000 ml).');
        return;
      }
      if (sleepHours !== '' && (!Number.isFinite(Number(sleepHours)) || Number(sleepHours) < 0 || Number(sleepHours) > 24)) {
        showToast('Jam tidur harus berada pada rentang 0–24.');
        return;
      }
      const boundedNumbers = [
        ['exerciseDuration', 1440, 'durasi olahraga'],
        ['exerciseSets', 1000, 'jumlah set'],
        ['exerciseReps', 10000, 'jumlah repetisi']
      ];
      for (const [id, max, label] of boundedNumbers) {
        const value = document.getElementById(id).value;
        if (value !== '' && (!Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > max)) {
          showToast(`${label} harus berupa bilangan bulat 0–${max}.`);
          return;
        }
      }
      this.state.wellness.targetMl = targetMl;
      this.state.wellness.days[date] = {
        waterMl,
        exerciseType: document.getElementById('exerciseType').value.trim(),
        exerciseDuration: Number(document.getElementById('exerciseDuration').value) || 0,
        exerciseSets: Number(document.getElementById('exerciseSets').value) || 0,
        exerciseReps: Number(document.getElementById('exerciseReps').value) || 0,
        exerciseDone: document.getElementById('exerciseDone').checked,
        sleepHours: sleepHours === '' ? '' : Number(sleepHours),
        stretchDone: document.getElementById('stretchDone').checked,
        healthyHabitName: document.getElementById('healthyHabitName').value.trim(),
        healthyHabitDone: document.getElementById('healthyHabitDone').checked
      };
      if (!this.save()) return;
      this.renderWellness();
      showToast('Catatan hidup sehat disimpan di perangkat ini.');
    });
    this.renderWellness();
  },

  renderWellness() {
    const date = document.getElementById('wellnessDate').value || getTodayISO();
    const data = this.state.wellness.days[date] || {};
    document.getElementById('waterMl').value = data.waterMl || 0;
    document.getElementById('waterTarget').value = this.state.wellness.targetMl || 2000;
    document.getElementById('exerciseType').value = data.exerciseType || '';
    document.getElementById('exerciseDuration').value = data.exerciseDuration || '';
    document.getElementById('exerciseSets').value = data.exerciseSets || '';
    document.getElementById('exerciseReps').value = data.exerciseReps || '';
    document.getElementById('exerciseDone').checked = Boolean(data.exerciseDone);
    document.getElementById('sleepHours').value = data.sleepHours === 0 ? '0' : (data.sleepHours || '');
    document.getElementById('stretchDone').checked = Boolean(data.stretchDone);
    document.getElementById('healthyHabitName').value = data.healthyHabitName || '';
    document.getElementById('healthyHabitDone').checked = Boolean(data.healthyHabitDone);
    this.renderWater();
    this.renderWellnessHistory();
  },

  renderWater() {
    const amount = Math.max(0, Number(document.getElementById('waterMl').value) || 0);
    const target = Math.max(1, Number(document.getElementById('waterTarget').value) || 2000);
    document.getElementById('waterProgress').style.width = `${Math.min(100, Math.round(amount / target * 100))}%`;
    document.getElementById('waterProgressLabel').textContent = `${amount} / ${target} ml`;
  },

  renderWellnessHistory() {
    const container = document.getElementById('wellnessHistory');
    const dates = Object.keys(this.state.wellness.days).sort().reverse().slice(0, 14);
    container.innerHTML = '';
    if (!dates.length) {
      container.innerHTML = '<p class="empty-state">Riwayat kesehatan akan muncul setelah disimpan.</p>';
      return;
    }
    dates.forEach(date => {
      const data = this.state.wellness.days[date];
      const row = document.createElement('div');
      row.className = 'recap-day-card';
      const title = document.createElement('strong');
      title.textContent = formatDateLongID(date);
      const info = [];
      info.push(`Air ${Number(data.waterMl) || 0} ml`);
      if (data.exerciseType) info.push(`${data.exerciseType}${data.exerciseDuration ? `, ${data.exerciseDuration} menit` : ''}${data.exerciseDone ? ' ✓' : ''}`);
      if (data.sleepHours !== '' && data.sleepHours !== undefined) info.push(`Tidur ${data.sleepHours} jam`);
      if (data.stretchDone) info.push('Peregangan ✓');
      if (data.healthyHabitName) info.push(`${data.healthyHabitName}${data.healthyHabitDone ? ' ✓' : ''}`);
      const text = document.createElement('p');
      text.className = 'recap-item';
      text.textContent = info.join(' · ');
      row.append(title, text);
      container.appendChild(row);
    });
  },

  isValidISODate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  },

  daysBetween(from, to) {
    const parse = value => {
      const [year, month, day] = value.split('-').map(Number);
      return Date.UTC(year, month - 1, day);
    };
    return Math.round((parse(to) - parse(from)) / 86400000);
  },

  addDays(date, amount) {
    const [year, month, day] = date.split('-').map(Number);
    const result = new Date(year, month - 1, day + amount);
    return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-${String(result.getDate()).padStart(2, '0')}`;
  }
};
