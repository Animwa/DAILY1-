const PersonalTrackerModule = {
  defaultDhikrTargets: {
    subhanallah: 33,
    alhamdulillah: 33,
    'allahu-akbar': 33,
    astaghfirullah: 33,
    tahlil: 33
  },
  state: {
    dhikr: {
      selected: 'subhanallah',
      custom: { name: '', latin: '', arabic: '', meaning: '' },
      target: 33,
      targets: {
        subhanallah: 33,
        alhamdulillah: 33,
        'allahu-akbar': 33,
        astaghfirullah: 33,
        tahlil: 33
      },
      sound: false,
      days: {}
    },
    cycle: { startDate: '', cycleLength: 28, periodLength: 5, days: {}, private: false, settingsUpdatedAt: '', pendingDeletes: [] },
    ibadah: { reading: {}, murojaah: {} },
    wellness: { targetMl: 2000, days: {} }
  },
  dhikrSyncTimers: {},
  dhikrGlobalSyncTimer: null,
  dhikrSyncInFlight: false,
  dhikrSyncQueued: false,
  dhikrIsSaving: false,
  pendingDhikrSwitchKey: null,
  dhikrSessionResetMs: 2 * 60 * 60 * 1000,
  dhikrHistoryLimit: 14,
  ibadahHistoryLimit: 30,
  wellnessHistoryLimit: 14,
  ibadahHistoryMonth: typeof getCurrentMonthISO === 'function' ? getCurrentMonthISO() : new Date().toISOString().slice(0, 7),
  dhikrHistoryMonth: typeof getCurrentMonthISO === 'function' ? getCurrentMonthISO() : new Date().toISOString().slice(0, 7),
  wellnessHistoryMonth: typeof getCurrentMonthISO === 'function' ? getCurrentMonthISO() : new Date().toISOString().slice(0, 7),

  init() {
    this.load();
    this.mergeIbadahSheetRows(SheetsAPI.state['Progres Ibadah'] || []);
    this.renderCustomDhikrOptions();
    document.getElementById('dhikrSearchInput').addEventListener('input', () => {
      this.filterDhikrOptions();
      this.renderCustomDhikrList();
    });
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
      let shouldMigrateIbadah = !validObject(saved.ibadah) &&
        (validObject(saved.bacaan) || validObject(saved.quran));
      let shouldMigrateDhikr = false;
      if (validObject(saved.dhikr)) {
        Object.assign(this.state.dhikr, saved.dhikr);
        if (!validObject(this.state.dhikr.days)) this.state.dhikr.days = {};
        if (!validObject(this.state.dhikr.custom)) this.state.dhikr.custom = { name: '', latin: '', arabic: '', meaning: '' };
        ['name', 'latin', 'arabic', 'meaning'].forEach(key => {
          this.state.dhikr.custom[key] = String(this.state.dhikr.custom[key] || '');
        });
        const customName = this.state.dhikr.custom.name.trim().slice(0, 120);
        if (/^[=+\-@\t\r]/.test(customName)) {
          this.state.dhikr.custom.name = '';
          shouldMigrateDhikr = true;
        } else {
          this.state.dhikr.custom.name = customName;
        }
        if (!validObject(saved.dhikr.custom) ||
            !Object.prototype.hasOwnProperty.call(saved.dhikr.custom, 'name')) {
          shouldMigrateDhikr = true;
        }
        const selectedDhikr = String(this.state.dhikr.selected || '');
        if (!['subhanallah', 'alhamdulillah', 'allahu-akbar', 'astaghfirullah', 'tahlil'].includes(selectedDhikr) &&
            !/^shared-[\w-]{1,120}$/.test(selectedDhikr)) {
          this.state.dhikr.selected = 'subhanallah';
        } else {
          this.state.dhikr.selected = selectedDhikr;
        }
        const target = Number(this.state.dhikr.target);
        this.state.dhikr.target = Number.isInteger(target) && target >= 1 && target <= 100000 ? target : 33;
        const normalizedTargets = { ...this.defaultDhikrTargets };
        if (validObject(saved.dhikr.targets)) {
          Object.keys(saved.dhikr.targets).forEach(key => {
            const t = Number(saved.dhikr.targets[key]);
            if (Number.isInteger(t) && t >= 1 && t <= 100000) normalizedTargets[key] = t;
          });
        }
        this.state.dhikr.targets = normalizedTargets;
        this.state.dhikr.sound = Boolean(saved.dhikr.sound); // <-- Tambahan untuk opsi bunyi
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
              const identity = String(entry.dhikrId || id);
              entry.target = Number.isInteger(entryTarget) && entryTarget >= 1 && entryTarget <= 100000
                ? entryTarget
                : (this.defaultDhikrTargets[identity] || this.state.dhikr.target);
              const info = this.getDhikrInfoById(identity);
              const existingName = String(entry.name || '').trim();
              if (!existingName || existingName === info.latin || /^[=+\-@\t\r]/.test(existingName)) {
                entry.name = info.name;
                shouldMigrateDhikr = true;
              } else {
                entry.name = existingName.slice(0, 120);
              }
              entry.dhikrId = identity;
              if (!entry.recordId && String(id).startsWith('sheet-')) {
                entry.recordId = String(id).slice('sheet-'.length);
              }
              if (!entry.recordId) {
                entry.recordId = this.createDhikrRecordId();
                shouldMigrateDhikr = true;
              }
              entry.updatedAt = typeof entry.updatedAt === 'string' ? entry.updatedAt : '';
              const sessionNumber = Number(entry.sessionNumber);
              entry.sessionNumber = Number.isInteger(sessionNumber) && sessionNumber > 0 ? sessionNumber : 0;
              entry.sheetSynced = entry.sheetSynced === true;
              entry.shared = entry.shared === true;
              entry.dirty = entry.dirty === true || (!entry.sheetSynced && entry.count > 0);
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
        this.state.cycle.settingsUpdatedAt = typeof this.state.cycle.settingsUpdatedAt === 'string'
          ? this.state.cycle.settingsUpdatedAt
          : '';
        this.state.cycle.pendingDeletes = Array.isArray(this.state.cycle.pendingDeletes)
          ? this.state.cycle.pendingDeletes.filter(id => /^day:\d{4}-\d{2}-\d{2}$/.test(String(id)))
          : [];
        Object.keys(this.state.cycle.days).forEach(date => {
          const day = this.state.cycle.days[date];
          if (!this.isValidISODate(date) || !validObject(day)) {
            delete this.state.cycle.days[date];
            return;
          }
          if (!['', 'period', 'spotting', 'symptoms'].includes(String(day.status || ''))) day.status = '';
          day.symptoms = String(day.symptoms || '').slice(0, 500);
          day.updatedAt = typeof day.updatedAt === 'string' ? day.updatedAt : '';
        });
      }
      if (validObject(legacyIbadah)) {
        Object.assign(this.state.ibadah, legacyIbadah);
        if (!validObject(this.state.ibadah.reading)) this.state.ibadah.reading = {};
        if (!validObject(this.state.ibadah.murojaah)) this.state.ibadah.murojaah = {};
        ['reading', 'murojaah'].forEach(kind => {
          Object.keys(this.state.ibadah[kind]).forEach(date => {
            const stored = this.state.ibadah[kind][date];
            const sessions = Array.isArray(stored) ? stored : (validObject(stored) ? [stored] : []);
            if (!Array.isArray(stored) || sessions.some(session =>
              !validObject(session) || !session.id ||
              (kind === 'murojaah' && !session.startSurah)
            )) {
              shouldMigrateIbadah = true;
            }
            const validSessions = sessions.filter(session => validObject(session));
            if (!validSessions.length) {
              if (stored !== undefined) shouldMigrateIbadah = true;
              delete this.state.ibadah[kind][date];
              return;
            }
            this.state.ibadah[kind][date] = validSessions
              .map(session => this.normalizeIbadahSession(kind, session));
          });
        });
      }
      if (validObject(saved.wellness)) {
        Object.assign(this.state.wellness, saved.wellness);
        if (!validObject(this.state.wellness.days)) this.state.wellness.days = {};
        const waterTarget = Number(this.state.wellness.targetMl);
        this.state.wellness.targetMl = Number.isInteger(waterTarget) && waterTarget >= 250 && waterTarget <= 10000 ? waterTarget : 2000;
        Object.keys(this.state.wellness.days).forEach(date => {
          const day = this.state.wellness.days[date];
          if (!this.isValidISODate(date) || !validObject(day)) {
            delete this.state.wellness.days[date];
            return;
          }
          const waterMl = Number(day.waterMl);
          day.waterMl = Number.isInteger(waterMl) && waterMl >= 0 && waterMl <= 20000 ? waterMl : 0;
          const dayTarget = Number(day.waterTargetMl);
          day.waterTargetMl = Number.isInteger(dayTarget) && dayTarget >= 250 && dayTarget <= 10000
            ? dayTarget
            : this.state.wellness.targetMl;
          const legacyExercise = day.exerciseType ? [{
            id: `legacy-${date}`,
            type: day.exerciseType,
            duration: day.exerciseDuration,
            sets: day.exerciseSets,
            reps: day.exerciseReps,
            done: day.exerciseDone,
            savedAt: ''
          }] : [];
          const exerciseSessions = Array.isArray(day.exerciseSessions) && day.exerciseSessions.length
            ? day.exerciseSessions
            : legacyExercise;
          day.exerciseSessions = exerciseSessions
            .filter(session => validObject(session))
            .map((session, index) => {
              const sets = Number(session.sets !== undefined ? session.sets : session.exerciseSets);
              const reps = Number(session.reps !== undefined ? session.reps : session.exerciseReps);
              return {
                id: typeof session.id === 'string' && session.id ? session.id : `legacy-${date}-${index + 1}`,
                type: String(session.type || session.exerciseType || '').trim().slice(0, 80),
                duration: session.duration !== undefined ? session.duration : session.exerciseDuration,
                sets: Number.isInteger(sets) && sets >= 0 && sets <= 1000 ? sets : 0,
                reps: Number.isInteger(reps) && reps >= 0 && reps <= 10000 ? reps : 0,
                done: Boolean(session.done !== undefined ? session.done : session.exerciseDone),
                sessionNumber: Number.isInteger(Number(session.sessionNumber)) && Number(session.sessionNumber) > 0
                  ? Number(session.sessionNumber)
                  : 0,
                savedAt: typeof session.savedAt === 'string' ? session.savedAt : ''
              };
            })
            .filter(session => session.type);
          const sleepHours = day.sleepHours;
          day.sleepHours = sleepHours === '' || sleepHours == null
            ? ''
            : (Number.isFinite(Number(sleepHours)) && Number(sleepHours) >= 0 && Number(sleepHours) <= 24
              ? Number(sleepHours)
              : '');
          day.stretchDone = Boolean(day.stretchDone);
          day.healthyHabitName = String(day.healthyHabitName || '').slice(0, 80);
          day.healthyHabitDone = Boolean(day.healthyHabitDone);
        });
      }
      if (shouldMigrateIbadah || shouldMigrateDhikr) this.save();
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
      option.textContent = String(entry.nama || 'Dzikir bersama').slice(0, 120);
      select.appendChild(option);
    });
    const selectedExists = Array.from(select.options).some(option => option.value === this.state.dhikr.selected);
    if (!selectedExists) this.state.dhikr.selected = 'subhanallah';
    select.value = this.state.dhikr.selected;
    this.filterDhikrOptions();
  },

  filterDhikrOptions() {
    const select = document.getElementById('dhikrSelect');
    const keyword = document.getElementById('dhikrSearchInput').value.trim().toLocaleLowerCase();
    Array.from(select.options).forEach(option => {
      const matches = !keyword || option.textContent.toLocaleLowerCase().includes(keyword);
      option.hidden = !matches && option.value !== select.value;
    });
  },

  renderCustomDhikrList() {
    const container = document.getElementById('customDhikrList');
    if (!container) return;
    const entries = Array.isArray(SheetsAPI.state.DzikirCustom) ? SheetsAPI.state.DzikirCustom : [];
    const keyword = document.getElementById('dhikrSearchInput').value.trim().toLocaleLowerCase();
    const filteredEntries = entries.filter(entry =>
      [entry.nama, entry.arab, entry.latin, entry.arti]
        .some(value => String(value || '').toLocaleLowerCase().includes(keyword))
    );
    const optionCount = Array.from(document.getElementById('dhikrSelect').options)
      .filter(option => !keyword || option.textContent.toLocaleLowerCase().includes(keyword)).length;
    document.getElementById('dhikrSearchResults').textContent =
      `${optionCount} pilihan dzikir cocok · ${filteredEntries.length} dzikir bersama ditampilkan` +
      (keyword ? ` untuk “${keyword}”.` : '.');
    container.innerHTML = '';
    if (!entries.length) {
      container.innerHTML = '<p class="empty-state">Belum ada dzikir bersama. Admin dapat menambahkannya setelah tersambung ke Sheets.</p>';
      return;
    }
    if (!filteredEntries.length) {
      container.innerHTML = '<p class="empty-state">Tidak ada dzikir yang cocok. Coba kata kunci lain.</p>';
      return;
    }
    filteredEntries.forEach(entry => {
      const card = document.createElement('article');
      card.className = 'recap-day-card';
      const title = document.createElement('strong');
      title.textContent = String(entry.nama || 'Dzikir bersama');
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
      const entryTarget = Number(entry.target);
      if (Number.isInteger(entryTarget) && entryTarget >= 1 && entryTarget <= 100000) {
        const targetBadge = document.createElement('span');
        targetBadge.className = 'dhikr-target-badge';
        targetBadge.textContent = `Target ${entryTarget}x`;
        card.appendChild(targetBadge);
      }
      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'btn-secondary sm';
      selectBtn.textContent = 'Pilih dzikir';
      selectBtn.addEventListener('click', () => this.pindahDzikir(`shared-${String(entry.id)}`));
      card.appendChild(selectBtn);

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
      const targetEl = document.getElementById('customDhikrTarget');
      if (targetEl) targetEl.value = '';
      document.getElementById('customDhikrFormTitle').textContent = 'Tambah dzikir bersama';
      document.getElementById('btnSubmitCustomDhikr').textContent = 'Simpan dzikir';
      document.getElementById('btnCancelCustomDhikr').classList.add('hidden');
    };
    document.getElementById('btnCancelCustomDhikr').addEventListener('click', resetForm);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const targetInput = document.getElementById('customDhikrTarget');
      const rawTarget = targetInput ? targetInput.value.trim() : '';
      let parsedTarget = '';
      if (rawTarget !== '') {
        const numTarget = Number(rawTarget);
        if (!Number.isInteger(numTarget) || numTarget < 1 || numTarget > 100000) {
          showToast('Target custom dzikir harus berupa angka bulat 1–100.000.');
          return;
        }
        parsedTarget = numTarget;
      }
      const payload = {
        nama: document.getElementById('customDhikrName').value.trim(),
        latin: document.getElementById('customDhikrLatin').value.trim(),
        arab: document.getElementById('customDhikrArabic').value.trim(),
        arti: document.getElementById('customDhikrMeaning').value.trim(),
        target: parsedTarget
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
      const savedId = action === 'create' ? result.id : id;
      if (action === 'create') {
        rows.push({ ...payload, id: savedId, created_at: new Date().toISOString() });
      } else {
        const index = rows.findIndex(row => String(row.id) === String(id));
        if (index >= 0) rows[index] = { ...rows[index], ...payload };
      }
      if (!this.state.dhikr.targets || typeof this.state.dhikr.targets !== 'object') this.state.dhikr.targets = {};
      const sharedKey = `shared-${String(savedId)}`;
      if (parsedTarget) {
        this.state.dhikr.targets[sharedKey] = parsedTarget;
        if (this.state.dhikr.selected === sharedKey) {
          this.state.dhikr.target = parsedTarget;
          const activeEntry = this.getDhikrEntry();
          if (activeEntry) activeEntry.target = parsedTarget;
        }
      } else {
        delete this.state.dhikr.targets[sharedKey];
      }
      this.save();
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
    document.getElementById('customDhikrName').value = String(entry.nama || '');
    document.getElementById('customDhikrLatin').value = String(entry.latin || '');
    document.getElementById('customDhikrArabic').value = String(entry.arab || '');
    document.getElementById('customDhikrMeaning').value = String(entry.arti || '');
    const targetEl = document.getElementById('customDhikrTarget');
    if (targetEl) targetEl.value = entry.target ? String(entry.target) : '';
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
    if (this.state.dhikr.targets) delete this.state.dhikr.targets[`shared-${entry.id}`];
    if (this.state.dhikr.selected === `shared-${entry.id}`) this.state.dhikr.selected = 'subhanallah';
    SheetsAPI.saveCache();
    this.save();
    this.renderAll();
    await SheetsAPI.syncAll();
    this.renderAll();
  },

  getDhikrTargetById(dhikrId) {
    const id = String(dhikrId || this.state.dhikr.selected || '');
    if (id.startsWith('shared-')) {
      const customId = id.slice('shared-'.length);
      const entry = (SheetsAPI.state.DzikirCustom || []).find(item => String(item.id) === customId);
      const remoteTarget = Number(entry && entry.target);
      if (Number.isInteger(remoteTarget) && remoteTarget >= 1 && remoteTarget <= 100000) {
        return remoteTarget;
      }
    }
    const localMap = this.state.dhikr.targets;
    if (localMap && typeof localMap === 'object') {
      const localTarget = Number(localMap[id]);
      if (Number.isInteger(localTarget) && localTarget >= 1 && localTarget <= 100000) {
        return localTarget;
      }
    }
    if (Object.prototype.hasOwnProperty.call(this.defaultDhikrTargets, id)) {
      return this.defaultDhikrTargets[id];
    }
    const fallback = Number(this.state.dhikr.target);
    return Number.isInteger(fallback) && fallback >= 1 && fallback <= 100000 ? fallback : 33;
  },

  getDhikrInfo() {
    const items = {
      subhanallah: { name: 'Tasbih', latin: 'Subhanallah', arabic: 'سُبْحَانَ اللَّهِ', meaning: 'Mahasuci Allah.' },
      alhamdulillah: { name: 'Tahmid', latin: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلَّهِ', meaning: 'Segala puji bagi Allah.' },
      'allahu-akbar': { name: 'Takbir', latin: 'Allahu Akbar', arabic: 'اللَّهُ أَكْبَرُ', meaning: 'Allah Mahabesar.' },
      astaghfirullah: { name: 'Istighfar', latin: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللَّهَ', meaning: 'Aku memohon ampun kepada Allah.' },
      tahlil: { name: 'Tahlil', latin: 'Laa ilaaha illallah', arabic: 'لَا إِلَٰهَ إِلَّا اللَّهُ', meaning: 'Tiada sesembahan yang berhak disembah selain Allah.' }
    };
    if (String(this.state.dhikr.selected).startsWith('shared-')) {
      const id = this.state.dhikr.selected.slice('shared-'.length);
      const entry = (SheetsAPI.state.DzikirCustom || []).find(item => String(item.id) === id);
      if (entry) {
        return {
          name: String(entry.nama || 'Dzikir bersama'),
          latin: String(entry.latin || entry.nama || 'Dzikir bersama'),
          arabic: String(entry.arab || ''),
          meaning: String(entry.arti || '')
        };
      }
      return { name: 'Dzikir bersama', latin: '', arabic: '', meaning: '' };
    }
    return items[this.state.dhikr.selected] || items.subhanallah;
  },

  createDhikrRecordId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  },

  getDhikrUpdatedTimestamp(entry) {
    const timestamp = Date.parse(String(entry && entry.updatedAt || ''));
    return Number.isNaN(timestamp) ? 0 : timestamp;
  },

  formatDhikrSavedTime(value) {
    const timestamp = Date.parse(String(value || ''));
    if (Number.isNaN(timestamp)) return 'waktu tidak tersedia';
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(timestamp)).replace(':', '.');
  },

  isDhikrSessionExpired(entry, now = Date.now()) {
    const ts = this.getDhikrUpdatedTimestamp(entry);
    if (!ts) return false;
    const resetMs = Number(this.dhikrSessionResetMs) || (2 * 60 * 60 * 1000);
    return (now - ts) >= resetMs;
  },

  getDhikrEntry(date = getTodayISO()) {
    const days = this.state.dhikr.days;
    if (!days[date]) days[date] = {};
    const id = this.state.dhikr.selected;
    const info = this.getDhikrInfo();
    const defaultTarget = this.getDhikrTargetById(id);
    const now = Date.now();
    const matches = Object.keys(days[date])
      .filter(key => String(days[date][key] && (days[date][key].dhikrId || key)) === id)
      .sort((left, right) => {
        const leftEntry = days[date][left];
        const rightEntry = days[date][right];
        const leftExpired = this.isDhikrSessionExpired(leftEntry, now);
        const rightExpired = this.isDhikrSessionExpired(rightEntry, now);
        if (leftExpired !== rightExpired) return Number(leftExpired) - Number(rightExpired);
        const dirtyDiff = Number(Boolean(rightEntry && rightEntry.dirty)) -
          Number(Boolean(leftEntry && leftEntry.dirty));
        if (dirtyDiff !== 0) return dirtyDiff;
        const leftFresh = !this.getDhikrUpdatedTimestamp(leftEntry) && !leftEntry.sheetSynced && Number(leftEntry.count) === 0;
        const rightFresh = !this.getDhikrUpdatedTimestamp(rightEntry) && !rightEntry.sheetSynced && Number(rightEntry.count) === 0;
        if (leftFresh !== rightFresh) return Number(rightFresh) - Number(leftFresh);
        return this.getDhikrUpdatedTimestamp(rightEntry) - this.getDhikrUpdatedTimestamp(leftEntry) ||
          left.localeCompare(right);
      });

    if (!matches.length) {
      days[date][id] = {
        count: 0,
        target: defaultTarget,
        name: info.name,
        dhikrId: id,
        recordId: this.createDhikrRecordId(),
        updatedAt: '',
        sessionNumber: 1,
        sheetSynced: false,
        dirty: false
      };
      return days[date][id];
    }

    const topEntry = days[date][matches[0]];
    if (this.isDhikrSessionExpired(topEntry, now)) {
      const maxSession = matches.reduce((max, key) =>
        Math.max(max, Number(days[date][key] && days[date][key].sessionNumber) || 0), 0) || matches.length;
      const nextSessionNumber = maxSession + 1;
      const nextKey = `${id}-session-${nextSessionNumber}`;
      days[date][nextKey] = {
        count: 0,
        target: defaultTarget,
        name: info.name,
        dhikrId: id,
        recordId: this.createDhikrRecordId(),
        updatedAt: '',
        sessionNumber: nextSessionNumber,
        sheetSynced: false,
        dirty: false
      };
      return days[date][nextKey];
    }

    if (!topEntry.name || topEntry.name === info.latin) topEntry.name = info.name;
    topEntry.dhikrId = id;
    if (!topEntry.recordId) topEntry.recordId = this.createDhikrRecordId();
    if (!topEntry.sheetSynced && !topEntry.dirty && Number(topEntry.count) === 0) {
      topEntry.target = defaultTarget;
    }
    topEntry.sheetSynced = topEntry.sheetSynced === true;
    topEntry.dirty = topEntry.dirty === true;
    return topEntry;
  },

  getDhikrEntryForSave(date = getTodayISO()) {
    const days = this.state.dhikr.days;
    if (!days[date]) days[date] = {};
    const dhikrId = this.state.dhikr.selected;
    const defaultTarget = this.getDhikrTargetById(dhikrId);
    const resetMs = Number(this.dhikrSessionResetMs) || (2 * 60 * 60 * 1000);
    const entries = Object.keys(days[date])
      .filter(key => String(days[date][key] && (days[date][key].dhikrId || key)) === dhikrId)
      .map(key => ({ key, entry: days[date][key] }))
      .sort((left, right) => {
        const leftFresh = !this.getDhikrUpdatedTimestamp(left.entry) && !left.entry.sheetSynced && Number(left.entry.count) === 0;
        const rightFresh = !this.getDhikrUpdatedTimestamp(right.entry) && !right.entry.sheetSynced && Number(right.entry.count) === 0;
        if (leftFresh !== rightFresh) return Number(rightFresh) - Number(leftFresh);
        return this.getDhikrUpdatedTimestamp(right.entry) - this.getDhikrUpdatedTimestamp(left.entry) ||
          left.key.localeCompare(right.key);
      });
    const latest = entries[0];
    const now = Date.now();
    const latestTimestamp = latest ? this.getDhikrUpdatedTimestamp(latest.entry) : 0;
    const elapsed = now - latestTimestamp;
    if (latest && !latestTimestamp && Number(latest.entry.count) === 0 && !latest.entry.sheetSynced) {
      latest.entry.sessionNumber = Number(latest.entry.sessionNumber) || entries.length || 1;
      latest.entry.target = defaultTarget;
      return latest.entry;
    }
    if (latest && latestTimestamp && elapsed >= 0 && elapsed < resetMs) {
      latest.entry.sessionNumber = Number(latest.entry.sessionNumber) || entries.length || 1;
      return latest.entry;
    }

    if (!latest) return this.getDhikrEntry(date);
    const sessionNumber = entries.reduce((max, item) =>
      Math.max(max, Number(item.entry.sessionNumber) || 0), 0) || entries.length;
    const key = `${dhikrId}-session-${sessionNumber + 1}`;
    const info = this.getDhikrInfo();
    const entry = {
      count: 0,
      target: defaultTarget,
      name: info.name,
      dhikrId,
      recordId: this.createDhikrRecordId(),
      updatedAt: '',
      sessionNumber: sessionNumber + 1,
      sheetSynced: false,
      dirty: false
    };
    days[date][key] = entry;
    return entry;
  },

  setDhikrSyncStatus(message, state) {
    const status = document.getElementById('dhikrSyncStatus');
    if (!status) return;
    status.textContent = message;
    status.dataset.state = state;
  },

  hasDirtyDhikr() {
    const days = this.state.dhikr && this.state.dhikr.days || {};
    return Object.keys(days).some(date =>
      Object.values(days[date] || {}).some(entry => entry && entry.dirty === true)
    );
  },

  isCurrentDhikrDirty(date = getTodayISO()) {
    const entry = this.getDhikrEntry(date);
    return Boolean(entry && entry.dirty === true);
  },

  setDhikrSaveButtonsLocked(locked) {
    const btnSaveNext = document.getElementById('btnSyncDhikr');
    const btnAdd = document.getElementById('btnDhikrAdd');
    const btnReset = document.getElementById('btnDhikrReset');
    const select = document.getElementById('dhikrSelect');
    const targetSelect = document.getElementById('dhikrTargetSelect');
    const customTarget = document.getElementById('dhikrCustomTarget');
    if (btnSaveNext) {
      btnSaveNext.disabled = locked;
      btnSaveNext.textContent = locked ? 'Menyimpan...' : 'Simpan & Selanjutnya';
    }
    if (btnAdd) btnAdd.disabled = locked;
    if (btnReset) btnReset.disabled = locked;
    if (select) select.disabled = locked;
    if (targetSelect) targetSelect.disabled = locked;
    if (customTarget) customTarget.disabled = locked;
  },

  scheduleDhikrSync() {
    // Hitungan hanya disimpan lokal di state dan localStorage tanpa fetch/sync otomatis.
    this.setDhikrSyncStatus(
      'Hitungan tersimpan lokal (belum dikirim). Tekan "Simpan & Selanjutnya" untuk menyimpan.',
      'local'
    );
  },

  applyDhikrSwitch(targetKey) {
    const select = document.getElementById('dhikrSelect');
    if (!targetKey) return;
    this.state.dhikr.selected = targetKey;
    if (select) select.value = targetKey;
    const nextTarget = this.getDhikrTargetById(targetKey);
    const entry = this.getDhikrEntry();
    this.state.dhikr.target = (entry && entry.target && (entry.count > 0 || entry.dirty))
      ? entry.target
      : nextTarget;
    if (entry && !entry.dirty && !entry.sheetSynced && Number(entry.count) === 0) {
      entry.target = nextTarget;
    }
    this.renderDhikr();
    this.save();
    if (this.isCurrentDhikrDirty()) {
      this.setDhikrSyncStatus(
        'Ada hitungan lokal belum dikirim untuk dzikir ini. Tekan "Simpan & Selanjutnya".',
        'local'
      );
    } else {
      this.setDhikrSyncStatus(
        'Hitungan disimpan di perangkat. Tekan "Simpan & Selanjutnya" untuk mengirim ke spreadsheet.',
        'local'
      );
    }
  },

  pindahDzikir(targetKey) {
    const select = document.getElementById('dhikrSelect');
    const currentKey = this.state.dhikr.selected;
    if (!targetKey || targetKey === currentKey) return false;
    if (this.dhikrIsSaving) {
      if (select) select.value = currentKey;
      showToast('Tunggu proses simpan dzikir selesai terlebih dahulu.');
      return false;
    }
    // Pindah manual tidak menampilkan popup — progres lokal tiap dzikir tetap tersimpan.
    this.applyDhikrSwitch(targetKey);
    return true;
  },

  openDhikrSaveNextModal() {
    if (this.dhikrIsSaving) {
      showToast('Tunggu proses simpan dzikir selesai terlebih dahulu.');
      return false;
    }
    const currentKey = this.state.dhikr.selected;
    const currentInfo = this.getDhikrInfo();
    const entry = this.getDhikrEntry();
    const nextKey = this.getNextDhikrKey();
    const nextInfo = this.getDhikrInfoById(nextKey);
    const modal = document.getElementById('dhikrDirtyModal');
    const msg = document.getElementById('dhikrDirtyMessage');
    if (modal && msg) {
      this.pendingDhikrSwitchKey = nextKey;
      const count = Math.max(0, Number(entry.count) || 0);
      const nextText = nextKey && nextKey !== currentKey
        ? ` lalu otomatis lanjut ke ${nextInfo.name}`
        : '';
      msg.textContent = `Simpan hitungan ${currentInfo.name} (${count}x) ke spreadsheet${nextText}?`;
      if (!modal.open) modal.showModal();
      return true;
    }
    return this.saveCurrentDhikrAndNext();
  },

  getNextDhikrKey() {
    const select = document.getElementById('dhikrSelect');
    if (!select) return this.state.dhikr.selected;
    const allOptions = Array.from(select.options).filter(option => !option.disabled);
    const visibleOptions = allOptions.filter(option => !option.hidden);
    const options = visibleOptions.length > 1 ? visibleOptions : allOptions;
    if (options.length <= 1) return this.state.dhikr.selected;
    const currentIndex = options.findIndex(option => option.value === this.state.dhikr.selected);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % options.length : 0;
    return options[nextIndex].value;
  },

  async saveCurrentDhikr() {
    if (this.dhikrIsSaving) return false;
    const today = getTodayISO();
    const dhikrId = this.state.dhikr.selected;
    const entry = this.getDhikrEntry(today);
    const count = Math.max(0, Number(entry.count) || 0);

    // Jika tidak ada perubahan baru (sudah tersinkron atau masih 0 dan bersih), tidak perlu fetch ulang
    if (!entry.dirty && (entry.sheetSynced || count === 0)) {
      this.setDhikrSyncStatus(
        entry.sheetSynced
          ? `${entry.name || 'Dzikir'} sudah tersimpan di spreadsheet.`
          : 'Belum ada hitungan baru untuk disimpan.',
        entry.sheetSynced ? 'synced' : 'local'
      );
      return true;
    }

    if (!getApiUrl()) {
      if (typeof window.promptApiUrlForSync === 'function') {
        const url = await window.promptApiUrlForSync();
        if (!url) return false;
      } else {
        showToast('Atur URL spreadsheet terlebih dahulu.');
        return false;
      }
    }
    if (SheetsAPI.hasDhikrLogSheet === false) {
      this.setDhikrSyncStatus(
        'Backend belum mendukung riwayat dzikir. Perbarui Code.gs dan deploy ulang Web App.',
        'error'
      );
      showToast('Backend belum mendukung riwayat dzikir.');
      return false;
    }

    this.dhikrIsSaving = true;
    this.setDhikrSaveButtonsLocked(true);
    this.setDhikrSyncStatus(`Menyimpan ${entry.name || 'dzikir'} ke spreadsheet…`, 'loading');
    try {
      const result = await SheetsAPI.upsertDhikrLog(today, dhikrId, entry);
      if (!result || !result.ok) {
        entry.dirty = true;
        this.save();
        const reason = (result && result.error) || 'periksa koneksi';
        this.setDhikrSyncStatus(
          `Gagal menyimpan ke spreadsheet: ${reason}. Angka lokal tetap aman.`,
          'error'
        );
        return false;
      }
      entry.dirty = false;
      entry.sheetSynced = true;
      if (result.data && result.data.nama_dzikir) entry.name = String(result.data.nama_dzikir);
      if (result.data && result.data.updated_at && !Number.isNaN(Date.parse(String(result.data.updated_at)))) {
        entry.updatedAt = String(result.data.updated_at);
      }
      // Bersihkan flag dirty jika ada duplikat lokal dengan recordId sama
      Object.values(this.state.dhikr.days[today] || {}).forEach(item => {
        if (item && entry.recordId && String(item.recordId) === String(entry.recordId)) {
          item.dirty = false;
          item.sheetSynced = true;
        }
      });
      this.save();
      this.renderDhikrHistory();
      this.setDhikrSyncStatus(`${entry.name || 'Dzikir'} berhasil disimpan ke spreadsheet.`, 'synced');
      showToast(`${entry.name || 'Dzikir'} (${count}x) tersimpan.`);
      return true;
    } catch (error) {
      entry.dirty = true;
      this.save();
      this.setDhikrSyncStatus(`Gagal menyimpan: ${error.message}. Angka lokal tetap aman.`, 'error');
      return false;
    } finally {
      this.dhikrIsSaving = false;
      this.setDhikrSaveButtonsLocked(false);
    }
  },

  async saveCurrentDhikrAndNext() {
    if (this.dhikrIsSaving) return false;
    const savedKey = this.state.dhikr.selected;
    const savedName = this.getDhikrInfo().name;
    const ok = await this.saveCurrentDhikr();
    if (!ok) return false;
    const nextKey = this.getNextDhikrKey();
    if (nextKey && nextKey !== savedKey) {
      const searchInput = document.getElementById('dhikrSearchInput');
      if (searchInput && searchInput.value.trim()) {
        const nextOpt = Array.from(document.getElementById('dhikrSelect')?.options || [])
          .find(option => option.value === nextKey);
        if (nextOpt && nextOpt.hidden) {
          searchInput.value = '';
          this.filterDhikrOptions();
        }
      }
      this.applyDhikrSwitch(nextKey);
      const nextName = this.getDhikrInfo().name;
      this.setDhikrSyncStatus(`${savedName} tersimpan! Lanjut ke ${nextName}.`, 'synced');
    }
    return true;
  },

  async syncDhikrLogsFromSheets(options = {}) {
    if (!getApiUrl()) {
      this.setDhikrSyncStatus(
        'Progres dzikir tersimpan di perangkat. Atur URL spreadsheet untuk menyinkronkannya.',
        'local'
      );
      return false;
    }
    if (SheetsAPI.hasDhikrLogSheet === false) {
      this.setDhikrSyncStatus(
        'Backend belum mendukung riwayat dzikir. Perbarui Code.gs dan deploy ulang Web App.',
        'error'
      );
      return false;
    }

    if (options.manual !== true && (this.dhikrIsSaving || this.hasDirtyDhikr())) {
      this.setDhikrSyncStatus(
        'Auto-pull dilewati karena ada hitungan dzikir lokal yang belum disimpan.',
        'local'
      );
      return false;
    }

    if (this.dhikrSyncInFlight) {
      this.dhikrSyncQueued = true;
      return true;
    }

    this.dhikrSyncInFlight = true;
    try {
      this.setDhikrSyncStatus('Menggabungkan riwayat dzikir dan mengirim perubahan…', 'loading');
    const localRecords = [];
    Object.keys(this.state.dhikr.days).forEach(date => {
      Object.keys(this.state.dhikr.days[date] || {}).forEach(key => {
        const entry = this.state.dhikr.days[date][key];
        if (entry && typeof entry === 'object') localRecords.push({ date, key, entry });
      });
    });
    const localById = new Map(localRecords
      .filter(record => record.entry.recordId)
      .map(record => [String(record.entry.recordId), record]));
    const mergedDays = {};
    Object.keys(this.state.dhikr.days).forEach(date => {
      mergedDays[date] = { ...(this.state.dhikr.days[date] || {}) };
    });
    const remoteIds = new Set();
    const pending = [];
    let invalidRows = 0;
    const timestamp = value => {
      const parsed = new Date(value || 0).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    (Array.isArray(SheetsAPI.state.DzikirLog) ? SheetsAPI.state.DzikirLog : []).forEach(row => {
      const date = normalizeDateISO(row && row.tanggal);
      const recordId = String(row && row.id || '');
      const dhikrId = String(row && row.dzikir_id || '');
      const count = Number(row && row.jumlah);
      const target = Number(row && row.target);
      if (!recordId || !this.isValidISODate(date) || !dhikrId ||
          !Number.isInteger(count) || count < 0 ||
          !Number.isInteger(target) || target < 1 || target > 100000) {
        invalidRows += 1;
        return;
      }

      remoteIds.add(recordId);
      const local = localById.get(recordId);
      const remoteUpdatedAt = String(row.updated_at || '');
      const localWins = Boolean(local && local.entry.dirty === true &&
        timestamp(local.entry.updatedAt) >= timestamp(remoteUpdatedAt));
      const info = this.getDhikrInfoById(dhikrId);
      const name = ['subhanallah', 'alhamdulillah', 'allahu-akbar', 'astaghfirullah', 'tahlil'].includes(dhikrId)
        ? info.name
        : String(row.nama_dzikir || info.name || 'Dzikir').slice(0, 120);
      const entry = localWins
        ? { ...local.entry, sheetSynced: true, dirty: true }
        : {
            count,
            target,
            name,
            dhikrId,
            recordId,
            updatedAt: remoteUpdatedAt,
            sessionNumber: Number(row.sesi) || 0,
            sheetSynced: true,
            dirty: false,
            shared: !local
          };
      const dateEntries = mergedDays[date] || (mergedDays[date] = {});
      if (local) {
        if (local.date !== date) delete mergedDays[local.date][local.key];
        dateEntries[local.key] = entry;
      } else {
        dateEntries[`sheet-${recordId}`] = entry;
      }
      if (localWins) pending.push({ date, dhikrId: local.entry.dhikrId || dhikrId, entry });
    });

    localRecords.forEach(({ date, key, entry }) => {
      const recordId = String(entry.recordId || '');
      if (remoteIds.has(recordId)) return;
      if (entry.shared || entry.sheetSynced) {
        if (mergedDays[date]) delete mergedDays[date][key];
        return;
      }
      if (entry.dirty || Number(entry.count) > 0) {
        entry.dhikrId = String(entry.dhikrId || key);
        entry.name = String(entry.name || this.getDhikrInfoById(entry.dhikrId).name || 'Dzikir').slice(0, 120);
        entry.recordId = recordId || this.createDhikrRecordId();
        entry.updatedAt = entry.updatedAt || new Date().toISOString();
        entry.dirty = true;
        entry.sheetSynced = false;
        if (!mergedDays[date]) mergedDays[date] = {};
        mergedDays[date][key] = entry;
        pending.push({ date, dhikrId: entry.dhikrId, entry });
      }
    });

    this.state.dhikr.days = mergedDays;
    if (!this.save()) {
      this.setDhikrSyncStatus('Riwayat dzikir tetap tersedia di perangkat, tetapi cache lokal gagal disimpan.', 'error');
      return false;
    }
    this.renderDhikrHistory();

    let failed = false;
    for (const item of pending) {
      const result = await SheetsAPI.upsertDhikrLog(item.date, item.dhikrId, item.entry);
      if (!result.ok) {
        failed = true;
        continue;
      }
      item.entry.sheetSynced = true;
      item.entry.dirty = false;
      if (result.data && result.data.nama_dzikir) item.entry.name = String(result.data.nama_dzikir);
      if (result.data && result.data.updated_at) item.entry.updatedAt = String(result.data.updated_at);
    }

    if (!this.save()) {
      this.setDhikrSyncStatus('Spreadsheet tersinkron, tetapi cache lokal gagal diperbarui.', 'error');
      return false;
    }
    this.renderDhikrHistory();
    const errors = [];
    if (failed) errors.push('sebagian progres masih tersimpan lokal');
    if (invalidRows) errors.push(`${invalidRows} baris spreadsheet tidak valid`);
    const hasErrors = errors.length > 0;
      this.setDhikrSyncStatus(
        hasErrors
          ? `${errors.join('; ')}. Periksa data lalu sinkronkan kembali.`
          : 'Riwayat dzikir tersinkron dengan spreadsheet.',
        hasErrors ? 'error' : 'synced'
      );
      return !hasErrors;
    } finally {
      this.dhikrSyncInFlight = false;
      if (this.dhikrSyncQueued) {
        this.dhikrSyncQueued = false;
        clearTimeout(this.dhikrGlobalSyncTimer);
        this.dhikrGlobalSyncTimer = setTimeout(() => {
          this.dhikrGlobalSyncTimer = null;
          this.syncDhikrLogsFromSheets().catch(error => {
            console.error('Sinkronisasi ulang riwayat dzikir gagal:', error);
            this.setDhikrSyncStatus(`Progres tersimpan lokal. Sinkronisasi gagal: ${error.message}`, 'error');
          });
        }, 250);
      }
    }
  },

 playTargetSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
      osc.onended = () => ctx.close().catch(() => {});
    } catch (_) {}
  },

  bindDhikr() {
    const select = document.getElementById('dhikrSelect');
    select.value = this.state.dhikr.selected;
    select.addEventListener('change', () => {
      this.pindahDzikir(select.value);
    });
    const dirtyModal = document.getElementById('dhikrDirtyModal');
    const switchToNextAfterModal = (targetKey, savedName, wasSaved) => {
      if (!targetKey || targetKey === this.state.dhikr.selected) return;
      const searchInput = document.getElementById('dhikrSearchInput');
      if (searchInput && searchInput.value.trim()) {
        const nextOpt = Array.from(document.getElementById('dhikrSelect')?.options || [])
          .find(option => option.value === targetKey);
        if (nextOpt && nextOpt.hidden) {
          searchInput.value = '';
          this.filterDhikrOptions();
        }
      }
      this.applyDhikrSwitch(targetKey);
      if (wasSaved) {
        const nextName = this.getDhikrInfo().name;
        this.setDhikrSyncStatus(`${savedName} tersimpan! Lanjut ke ${nextName}.`, 'synced');
      }
    };
    document.getElementById('btnDhikrModalSave')?.addEventListener('click', async () => {
      const targetKey = this.pendingDhikrSwitchKey || this.getNextDhikrKey();
      const savedName = this.getDhikrInfo().name;
      const saved = await this.saveCurrentDhikr();
      if (saved) {
        this.pendingDhikrSwitchKey = null;
        if (dirtyModal && dirtyModal.open) dirtyModal.close();
        switchToNextAfterModal(targetKey, savedName, true);
      }
    });
    document.getElementById('btnDhikrModalDiscard')?.addEventListener('click', () => {
      const targetKey = this.pendingDhikrSwitchKey || this.getNextDhikrKey();
      this.pendingDhikrSwitchKey = null;
      if (dirtyModal && dirtyModal.open) dirtyModal.close();
      switchToNextAfterModal(targetKey, '', false);
    });
    document.getElementById('btnDhikrModalCancel')?.addEventListener('click', () => {
      this.pendingDhikrSwitchKey = null;
      if (dirtyModal && dirtyModal.open) dirtyModal.close();
    });
    dirtyModal?.addEventListener('cancel', () => {
      this.pendingDhikrSwitchKey = null;
    });
    const dhikrMonthPicker = document.getElementById('dhikrHistoryMonthPicker');
    if (dhikrMonthPicker) {
      dhikrMonthPicker.value = this.dhikrHistoryMonth;
      dhikrMonthPicker.addEventListener('change', () => {
        this.dhikrHistoryMonth = dhikrMonthPicker.value || '';
        this.dhikrHistoryLimit = 14;
        this.renderDhikrHistory();
      });
    }
    document.getElementById('btnDhikrHistoryAllMonths')?.addEventListener('click', () => {
      this.dhikrHistoryMonth = '';
      if (dhikrMonthPicker) dhikrMonthPicker.value = '';
      this.dhikrHistoryLimit = 14;
      this.renderDhikrHistory();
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
    const soundToggle = document.getElementById('dhikrSound');
    soundToggle.checked = Boolean(this.state.dhikr.sound);
    soundToggle.addEventListener('change', event => {
      this.state.dhikr.sound = event.target.checked;
      this.save();
    });
    document.getElementById('btnDhikrAdd').addEventListener('click', () => {
      if (this.dhikrIsSaving) return;
      const entry = this.getDhikrEntryForSave();
      entry.count = Math.min(1000000000, Math.max(0, Number(entry.count) || 0) + 1);
      entry.name = this.getDhikrInfo().name;
      entry.updatedAt = new Date().toISOString();
      entry.dirty = true;
      this.renderDhikr();
      this.save();
      this.scheduleDhikrSync(entry);
      if (typeof navigator.vibrate === 'function') navigator.vibrate(18);
      if (entry.count === entry.target) {
        if (typeof navigator.vibrate === 'function') navigator.vibrate([90, 45, 120]);
        if (this.state.dhikr.sound) this.playTargetSound();
        showToast('Target dzikir tercapai.');
      }
    });
    document.getElementById('btnDhikrReset').addEventListener('click', () => {
      if (this.dhikrIsSaving) return;
      if (!window.confirm('Ulangi hitungan dzikir hari ini?')) return;
      const entry = this.getDhikrEntryForSave();
      entry.count = 0;
      entry.updatedAt = new Date().toISOString();
      entry.dirty = true;
      this.renderDhikr();
      this.save();
      this.scheduleDhikrSync(entry);
    });
    document.getElementById('btnDhikrHistoryMore').addEventListener('click', () => {
      this.dhikrHistoryLimit += 14;
      this.renderDhikrHistory();
    });
    this.renderDhikr();
  },

  setDhikrTarget(target) {
    if (!Number.isInteger(target) || target < 1 || target > 100000) {
      showToast('Target harus berupa angka 1–100.000.');
      return;
    }
    this.state.dhikr.target = target;
    if (!this.state.dhikr.targets || typeof this.state.dhikr.targets !== 'object') this.state.dhikr.targets = {};
    this.state.dhikr.targets[this.state.dhikr.selected] = target;
    const entry = this.getDhikrEntryForSave();
    entry.target = target;
    entry.updatedAt = new Date().toISOString();
    entry.dirty = true;
    this.renderDhikr();
    this.save();
    this.scheduleDhikrSync(entry);
  },
  
  renderDhikrText() {
    const info = this.getDhikrInfo();
    document.getElementById('dhikrName').textContent = info.name;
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
    if (!this.dhikrIsSaving && entry.dirty === true) {
      this.setDhikrSyncStatus(
        'Ada hitungan lokal belum dikirim. Tekan "Simpan & Selanjutnya" untuk menyimpan.',
        'local'
      );
    }
    this.renderDhikrHistory();
  },

  renderDhikrHistory() {
    const container = document.getElementById('dhikrHistory');
    const selectedMonth = this.dhikrHistoryMonth || '';
    const monthPicker = document.getElementById('dhikrHistoryMonthPicker');
    if (monthPicker && monthPicker.value !== selectedMonth) monthPicker.value = selectedMonth;
    const allDays = Object.keys(this.state.dhikr.days).sort().reverse()
      .filter(date => (!selectedMonth || date.startsWith(selectedMonth)) &&
        Object.values(this.state.dhikr.days[date] || {}).some(entry => Number(entry && entry.count) > 0));
    const days = allDays.slice(0, this.dhikrHistoryLimit);
    container.innerHTML = '';
    if (!days.length) {
      container.innerHTML = selectedMonth
        ? '<p class="empty-state">Tidak ada riwayat dzikir pada bulan ini. Pilih bulan lain atau tekan "Semua".</p>'
        : '<p class="empty-state">Riwayat dzikir akan muncul setelah hitungan disimpan.</p>';
      document.getElementById('btnDhikrHistoryMore').classList.add('hidden');
      return;
    }
    days.forEach(date => {
      const data = this.state.dhikr.days[date] || {};
      const validKeys = Object.keys(data).filter(key => Number(data[key] && data[key].count) > 0);
      if (!validKeys.length) return;

      const sessionMap = new Map();
      validKeys.forEach(key => {
        const entry = data[key];
        const sessionNumber = Number(entry.sessionNumber) > 0 ? Number(entry.sessionNumber) : 1;
        if (!sessionMap.has(sessionNumber)) sessionMap.set(sessionNumber, []);
        sessionMap.get(sessionNumber).push({ key, entry });
      });

      const row = document.createElement('div');
      row.className = 'recap-day-card dhikr-day-card';
      const title = document.createElement('strong');
      title.textContent = formatDateLongID(date);
      row.appendChild(title);

      const sessionList = document.createElement('div');
      sessionList.className = 'dhikr-session-list';

      const sortedSessions = Array.from(sessionMap.entries()).sort((a, b) => a[0] - b[0]);
      sortedSessions.forEach(([sessionNumber, items]) => {
        const sortedItems = items.sort((left, right) =>
          this.getDhikrUpdatedTimestamp(left.entry) - this.getDhikrUpdatedTimestamp(right.entry) ||
          left.key.localeCompare(right.key)
        );

        const sessionBox = document.createElement('section');
        sessionBox.className = 'dhikr-session-box';

        const sessionHeader = document.createElement('div');
        sessionHeader.className = 'dhikr-session-header';
        const sessionTitle = document.createElement('span');
        sessionTitle.className = 'dhikr-session-title';
        sessionTitle.textContent = `Sesi ${sessionNumber}`;
        const sessionCount = document.createElement('span');
        sessionCount.className = 'dhikr-session-count';
        sessionCount.textContent = `${sortedItems.length} dzikir`;
        sessionHeader.append(sessionTitle, sessionCount);

        const grid = document.createElement('div');
        grid.className = 'dhikr-session-grid';

        sortedItems.forEach(({ key, entry }) => {
          const info = this.getDhikrInfoById(entry.dhikrId || key);
          const tile = document.createElement('div');
          tile.className = 'dhikr-grid-tile';

          const top = document.createElement('div');
          top.className = 'dhikr-grid-tile-top';
          const name = String(entry.name || info.name || 'Dzikir');
          const summary = document.createElement('span');
          summary.className = 'dhikr-history-summary';
          summary.textContent = name;
          const qty = document.createElement('span');
          qty.className = 'dhikr-history-qty';
          qty.textContent = `${Number(entry.count) || 0}x`;
          top.append(summary, qty);

          const savedTime = document.createElement('time');
          savedTime.className = 'dhikr-history-time';
          const updatedTimestamp = this.getDhikrUpdatedTimestamp(entry);
          const timeText = updatedTimestamp
            ? `Pukul ${this.formatDhikrSavedTime(entry.updatedAt)}`
            : 'waktu tidak tersedia';
          savedTime.textContent = entry.dirty === true ? `${timeText} · lokal` : timeText;
          if (updatedTimestamp) savedTime.dateTime = new Date(updatedTimestamp).toISOString();

          const adminActions = document.createElement('div');
          adminActions.className = 'admin-inline-actions admin-only-block';
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'edit-btn sm';
          editBtn.dataset.action = 'edit';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', () => this.editDhikrHistoryEntry(date, key, entry));
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'danger-btn sm';
          delBtn.dataset.action = 'delete';
          delBtn.textContent = 'Hapus';
          delBtn.addEventListener('click', () => this.deleteDhikrHistoryEntry(date, key, entry));
          adminActions.append(editBtn, delBtn);

          tile.append(top, savedTime, adminActions);
          grid.appendChild(tile);
        });

        sessionBox.append(sessionHeader, grid);
        sessionList.appendChild(sessionBox);
      });

      row.appendChild(sessionList);
      container.appendChild(row);
    });
    if (!container.childElementCount) {
      container.innerHTML = '<p class="empty-state">Riwayat dzikir akan muncul setelah hitungan disimpan.</p>';
    }
    document.getElementById('btnDhikrHistoryMore').classList.toggle('hidden', allDays.length <= this.dhikrHistoryLimit);
  },

  editDhikrHistoryEntry(date, key, entry) {
    if (typeof window.openAdminEditModal !== 'function') return;
    window.openAdminEditModal({
      title: 'Edit Riwayat Dzikir',
      fields: [
        { name: 'name', label: 'Nama Dzikir', type: 'text', value: entry.name || '', required: true, maxLength: 120 },
        { name: 'count', label: 'Jumlah Hitungan', type: 'number', value: Number(entry.count) || 0, min: 0, max: 1000000000, required: true },
        { name: 'target', label: 'Target', type: 'number', value: Number(entry.target) || 33, min: 1, max: 100000, required: true },
        { name: 'sessionNumber', label: 'Nomor Sesi', type: 'number', value: Number(entry.sessionNumber) || 1, min: 1, max: 100, required: true }
      ],
      onSave: async values => {
        const updatedAt = new Date().toISOString();
        const payload = {
          nama_dzikir: values.name,
          jumlah: Math.max(0, Math.floor(Number(values.count) || 0)),
          target: Math.max(1, Math.floor(Number(values.target) || 33)),
          sesi: Math.max(1, Math.floor(Number(values.sessionNumber) || 1)),
          updated_at: updatedAt
        };
        if (entry.recordId && entry.sheetSynced) {
          const res = await SheetsAPI.mutate('DzikirLog', 'update', payload, entry.recordId);
          if (!res || !res.ok) return false;
        }
        entry.name = payload.nama_dzikir;
        entry.count = payload.jumlah;
        entry.target = payload.target;
        entry.sessionNumber = payload.sesi;
        entry.updatedAt = updatedAt;
        entry.dirty = false;
        const row = (SheetsAPI.state.DzikirLog || []).find(item => String(item.id) === String(entry.recordId));
        if (row) Object.assign(row, payload);
        SheetsAPI.saveCache();
        this.save();
        this.renderDhikr();
        showToast('Riwayat dzikir diperbarui.');
        return true;
      }
    });
  },

  async deleteDhikrHistoryEntry(date, key, entry) {
    if (!window.confirm(`Hapus riwayat ${entry.name || 'dzikir'} (${Number(entry.count) || 0}x)?`)) return;
    if (entry.recordId && entry.sheetSynced) {
      const res = await SheetsAPI.mutate('DzikirLog', 'delete', {}, entry.recordId);
      if (!res || !res.ok) return;
    }
    if (this.state.dhikr.days[date]) {
      delete this.state.dhikr.days[date][key];
      if (!Object.keys(this.state.dhikr.days[date]).length) delete this.state.dhikr.days[date];
    }
    if (entry.recordId) {
      SheetsAPI.state.DzikirLog = (SheetsAPI.state.DzikirLog || [])
        .filter(item => String(item.id) !== String(entry.recordId));
      SheetsAPI.saveCache();
    }
    this.save();
    this.renderDhikr();
    showToast('Riwayat dzikir dihapus.');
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
    document.getElementById('btnSyncCycle').addEventListener('click', () => this.syncCycleFromSheets(true));
    document.getElementById('formCycleSettings').addEventListener('submit', async event => {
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
      this.state.cycle.settingsUpdatedAt = new Date().toISOString();
      if (!this.save()) return;
      this.renderCycleSettings();
      this.renderCycleDate(TrackerKeuanganModule.selectedDate);
      TrackerKeuanganModule.renderCalendar();
      await this.persistCycleSettings();
    });
    document.getElementById('formCycleDay').addEventListener('submit', async event => {
      event.preventDefault();
      const date = TrackerKeuanganModule.selectedDate;
      const status = document.getElementById('cycleStatus').value;
      const symptoms = document.getElementById('cycleSymptoms').value.trim().slice(0, 500);
      if (!this.isValidISODate(date)) {
        showToast('Tanggal kalender tidak valid.');
        return;
      }
      const existingDay = this.state.cycle.days[date];
      let cycleSettingsChanged = false;
      if (!status && !symptoms) {
        delete this.state.cycle.days[date];
      } else {
        this.state.cycle.days[date] = { status, symptoms, updatedAt: new Date().toISOString() };
      }
      if (status === 'period' && this.state.cycle.startDate !== date) {
        this.state.cycle.startDate = date;
        this.state.cycle.settingsUpdatedAt = new Date().toISOString();
        cycleSettingsChanged = true;
      }
      if (!status && !symptoms && (existingDay || this.hasCycleRemoteRecord(`day:${date}`))) {
        if (!this.state.cycle.pendingDeletes.includes(`day:${date}`)) {
          this.state.cycle.pendingDeletes.push(`day:${date}`);
        }
      }
      if (!this.save()) return;
      this.renderCycleSettings();
      this.renderCycleDate(date);
      TrackerKeuanganModule.renderCalendar();
      if (status || symptoms) await this.persistCycleDay(date);
      else if (this.state.cycle.pendingDeletes.includes(`day:${date}`)) await this.persistCycleDelete(date);
      else this.setCycleSyncStatus('Tidak ada catatan siklus untuk tanggal ini.', 'local');
      if (cycleSettingsChanged) await this.persistCycleSettings();
    });
    document.getElementById('cyclePrivateDetails').classList.toggle('hidden', Boolean(this.state.cycle.private));
    this.renderCycleSettings();
    const hasApiUrl = typeof getApiUrl === 'function' && Boolean(getApiUrl());
    const hasPin = typeof getSessionPin === 'function' && Boolean(getSessionPin());
    if (hasApiUrl && hasPin) {
      this.setCycleSyncStatus('Memuat data siklus dari Sheets…', 'loading');
    } else {
      this.setCycleSyncStatus('Data lokal tersedia. Sinkronisasi memerlukan URL Sheets dan verifikasi Admin.', 'local');
    }
  },

  setCycleSyncStatus(message, state) {
    const status = document.getElementById('cycleSyncStatus');
    if (!status) return;
    status.textContent = message;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
  },

  hasCycleRemoteRecord(id) {
    return (SheetsAPI.state['Pemantauan siklus'] || [])
      .some(record => String(record.id) === String(id));
  },

  getCycleSettingsRecord(cycle = this.state.cycle) {
    return {
      id: 'settings',
      jenis: 'settings',
      tanggal: '',
      start_date: cycle.startDate || '',
      cycle_length: cycle.cycleLength,
      period_length: cycle.periodLength,
      status: '',
      symptoms: '',
      updated_at: cycle.settingsUpdatedAt || new Date().toISOString()
    };
  },

  getCycleDayRecord(date, day = this.state.cycle.days[date]) {
    return {
      id: `day:${date}`,
      jenis: 'day',
      tanggal: date,
      start_date: '',
      cycle_length: '',
      period_length: '',
      status: day.status || '',
      symptoms: day.symptoms || '',
      updated_at: day.updatedAt || new Date().toISOString()
    };
  },

  async persistCycleSettings() {
    this.setCycleSyncStatus('Pengaturan tersimpan lokal; menyinkronkan ke Sheets…', 'loading');
    const result = await SheetsAPI.upsertCycleRecord(this.getCycleSettingsRecord());
    if (!result.ok) {
      this.setCycleSyncStatus(`Tersimpan lokal; sinkronisasi tertunda. ${result.error || 'Periksa koneksi dan PIN Admin.'}`, 'error');
      return false;
    }
    if (result.data && result.data.updated_at) {
      this.state.cycle.settingsUpdatedAt = String(result.data.updated_at);
      this.save();
    }
    this.setCycleSyncStatus('Pengaturan siklus tersinkron ke “Pemantauan siklus”.', 'synced');
    showToast('Pengaturan siklus tersimpan dan tersinkron.');
    return true;
  },

  async persistCycleDay(date) {
    this.setCycleSyncStatus('Catatan tersimpan lokal; menyinkronkan ke Sheets…', 'loading');
    const result = await SheetsAPI.upsertCycleRecord(this.getCycleDayRecord(date));
    if (!result.ok) {
      this.setCycleSyncStatus(`Tersimpan lokal; sinkronisasi tertunda. ${result.error || 'Periksa koneksi dan PIN Admin.'}`, 'error');
      return false;
    }
    const day = this.state.cycle.days[date];
    if (day && result.data && result.data.updated_at) {
      day.updatedAt = String(result.data.updated_at);
      this.save();
    }
    this.setCycleSyncStatus('Catatan siklus tersinkron ke “Pemantauan siklus”.', 'synced');
    showToast('Catatan siklus tersimpan dan tersinkron.');
    return true;
  },

  async persistCycleDelete(date) {
    const id = `day:${date}`;
    if (!this.state.cycle.pendingDeletes.includes(id)) this.state.cycle.pendingDeletes.push(id);
    this.save();
    if (!this.hasCycleRemoteRecord(id)) {
      this.setCycleSyncStatus('Penghapusan tersimpan lokal dan menunggu sinkronisasi.', 'local');
      return false;
    }
    this.setCycleSyncStatus('Menghapus catatan siklus dari Sheets…', 'loading');
    const result = await SheetsAPI.deleteCycleRecord(id);
    if (!result.ok) {
      this.setCycleSyncStatus(`Penghapusan tersimpan lokal; sinkronisasi tertunda. ${result.error || ''}`, 'error');
      return false;
    }
    this.state.cycle.pendingDeletes = this.state.cycle.pendingDeletes.filter(item => item !== id);
    this.save();
    this.setCycleSyncStatus('Catatan siklus dihapus dari Sheets.', 'synced');
    showToast('Catatan siklus dihapus.');
    return true;
  },

  parseRemoteCycleRecords(records) {
    const remote = {
      startDate: '',
      cycleLength: 28,
      periodLength: 5,
      settingsUpdatedAt: '',
      days: {}
    };
    (Array.isArray(records) ? records : []).forEach(record => {
      if (!record || typeof record !== 'object') return;
      if (record.jenis === 'settings' || record.id === 'settings') {
        const cycleLength = Number(record.cycle_length);
        const periodLength = Number(record.period_length);
        remote.startDate = this.isValidISODate(String(record.start_date || ''))
          ? String(record.start_date)
          : '';
        remote.cycleLength = Number.isInteger(cycleLength) && cycleLength >= 15 && cycleLength <= 60 ? cycleLength : 28;
        remote.periodLength = Number.isInteger(periodLength) && periodLength >= 1 && periodLength <= 10 ? periodLength : 5;
        remote.settingsUpdatedAt = String(record.updated_at || '');
        return;
      }
      const date = String(record.tanggal || '');
      const status = String(record.status || '');
      if (record.jenis !== 'day' || !this.isValidISODate(date) ||
          !['', 'period', 'spotting', 'symptoms'].includes(status)) return;
      remote.days[date] = {
        status,
        symptoms: String(record.symptoms || '').slice(0, 500),
        updatedAt: String(record.updated_at || '')
      };
    });
    return remote;
  },

  cycleTimestamp(value) {
    const timestamp = Date.parse(value || '');
    return Number.isFinite(timestamp) ? timestamp : 0;
  },

  mergeCycleData(local, remote) {
    const merged = {
      startDate: remote.startDate,
      cycleLength: remote.cycleLength,
      periodLength: remote.periodLength,
      settingsUpdatedAt: remote.settingsUpdatedAt,
      days: {},
      private: Boolean(local.private),
      pendingDeletes: [...new Set(local.pendingDeletes || [])]
    };
    const uploads = [];
    const localHasSettings = Boolean(local.settingsUpdatedAt || local.startDate ||
      local.cycleLength !== 28 || local.periodLength !== 5);
    const localSettingsWin = localHasSettings &&
      (!remote.settingsUpdatedAt || !local.settingsUpdatedAt ||
        this.cycleTimestamp(local.settingsUpdatedAt) >= this.cycleTimestamp(remote.settingsUpdatedAt));
    if (localSettingsWin) {
      merged.startDate = local.startDate;
      merged.cycleLength = local.cycleLength;
      merged.periodLength = local.periodLength;
      merged.settingsUpdatedAt = local.settingsUpdatedAt || new Date().toISOString();
      uploads.push(this.getCycleSettingsRecord(merged));
    }

    const pending = new Set(merged.pendingDeletes);
    const dates = new Set([...Object.keys(local.days || {}), ...Object.keys(remote.days || {})]);
    dates.forEach(date => {
      if (pending.has(`day:${date}`)) return;
      const localDay = local.days[date];
      const remoteDay = remote.days[date];
      const localWins = Boolean(localDay) && (!remoteDay || !localDay.updatedAt ||
        this.cycleTimestamp(localDay.updatedAt) >= this.cycleTimestamp(remoteDay.updatedAt));
      if (localWins) {
        merged.days[date] = {
          status: localDay.status || '',
          symptoms: String(localDay.symptoms || '').slice(0, 500),
          updatedAt: localDay.updatedAt || new Date().toISOString()
        };
        uploads.push(this.getCycleDayRecord(date, merged.days[date]));
      } else if (remoteDay) {
        merged.days[date] = { ...remoteDay };
      }
    });
    return { cycle: merged, uploads };
  },

  async syncCycleFromSheets(promptForCredentials) {
    this.setCycleSyncStatus('Memuat dan menggabungkan data siklus…', 'loading');
    const result = await SheetsAPI.readCycle(Boolean(promptForCredentials));
    if (!result.ok) {
      const message = result.skipped
        ? 'Data lokal tersedia. Sinkronisasi memerlukan URL Sheets dan verifikasi Admin.'
        : `Data lokal tetap tersedia. ${result.error || 'Gagal memuat data siklus.'}`;
      this.setCycleSyncStatus(message, result.skipped ? 'local' : 'error');
      return false;
    }

    const local = JSON.parse(JSON.stringify(this.state.cycle));
    const pendingDeletes = new Set(local.pendingDeletes || []);
    const remoteRows = (result.data || []).filter(record => !pendingDeletes.has(String(record.id)));
    const remote = this.parseRemoteCycleRecords(remoteRows);
    const merged = this.mergeCycleData(local, remote);
    this.state.cycle = merged.cycle;
    if (!this.save()) {
      this.setCycleSyncStatus('Data Sheets dimuat, tetapi cache lokal gagal disimpan.', 'error');
      return false;
    }
    this.renderCycleSettings();
    this.renderCycleDate(TrackerKeuanganModule.selectedDate);
    TrackerKeuanganModule.renderCalendar();

    let failed = false;
    for (const id of [...this.state.cycle.pendingDeletes]) {
      const deleted = await SheetsAPI.deleteCycleRecord(id);
      if (deleted.ok) {
        this.state.cycle.pendingDeletes = this.state.cycle.pendingDeletes.filter(item => item !== id);
      } else {
        failed = true;
      }
    }
    for (const record of merged.uploads) {
      const saved = await SheetsAPI.upsertCycleRecord(record);
      if (!saved.ok) {
        failed = true;
        continue;
      }
      if (record.id === 'settings' && saved.data && saved.data.updated_at) {
        this.state.cycle.settingsUpdatedAt = String(saved.data.updated_at);
      } else if (saved.data && saved.data.updated_at) {
        const date = String(record.tanggal || '');
        if (this.state.cycle.days[date]) this.state.cycle.days[date].updatedAt = String(saved.data.updated_at);
      }
    }
    this.save();
    this.renderCycleSettings();
    this.renderCycleDate(TrackerKeuanganModule.selectedDate);
    TrackerKeuanganModule.renderCalendar();
    if (failed) {
      this.setCycleSyncStatus('Sebagian data masih tersimpan lokal dan akan dicoba lagi saat sinkronisasi berikutnya.', 'error');
      return false;
    }
    this.setCycleSyncStatus('Data siklus tersinkron dengan sheet “Pemantauan siklus”.', 'synced');
    return true;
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
      summary.textContent = 'Detail siklus disembunyikan di layar; sinkronisasi tetap aktif.';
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
    const monthPicker = document.getElementById('ibadahHistoryMonthPicker');
    if (monthPicker) {
      monthPicker.value = this.ibadahHistoryMonth;
      monthPicker.addEventListener('change', () => {
        this.ibadahHistoryMonth = monthPicker.value || '';
        this.ibadahHistoryLimit = 30;
        this.renderIbadahHistory();
      });
    }
    document.getElementById('btnIbadahHistoryAllMonths')?.addEventListener('click', () => {
      this.ibadahHistoryMonth = '';
      if (monthPicker) monthPicker.value = '';
      this.ibadahHistoryLimit = 30;
      this.renderIbadahHistory();
    });
    document.getElementById('btnIbadahHistoryMore').addEventListener('click', () => {
      this.ibadahHistoryLimit += 30;
      this.renderIbadahHistory();
    });
    ['reading', 'murojaah'].forEach(kind => this.bindIbadahKind(kind));
  },

  bookmarkReading(surah, verse) {
    if (!surah || !Number.isInteger(Number(verse)) || Number(verse) < 1 ||
        Number(verse) > Number(surah.total_verses)) {
      showToast('Posisi ayat tidak valid.');
      return;
    }
    document.getElementById('ibadahReadingDate').value = getTodayISO();
    const endpoint = this.getIbadahEndpoint('reading');
    endpoint.surahInput.value = `${surah.id}. ${surah.transliteration}`;
    endpoint.ayahInput.value = String(verse);
    document.getElementById('ibadahReadingNote').value = '';
    this.syncIbadahSurah('reading', false);
    this.updateIbadahPosition('reading');
    this.saveReadingSession();
  },

  bindIbadahKind(kind) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const dateInput = document.getElementById(`${prefix}Date`);
    dateInput.value = getTodayISO();
    dateInput.addEventListener('change', () => this.fillIbadahForm(kind));

    if (kind === 'reading') {
      const surah = this.getIbadahEndpoint(kind);
      surah.surahInput.addEventListener('input', () => this.syncIbadahSurah(kind, true));
      surah.ayahInput.addEventListener('input', () => this.updateIbadahPosition(kind));
    } else {
      ['start', 'end'].forEach(point => {
        const endpoint = this.getIbadahEndpoint(kind, point);
        endpoint.surahInput.addEventListener('input', () => this.syncIbadahSurah(kind, true, point));
        endpoint.ayahInput.addEventListener('input', () => this.updateIbadahPosition(kind, point));
      });
    }

    document.getElementById(kind === 'reading' ? 'formIbadahReading' : 'formIbadahMurojaah')
      .addEventListener('submit', event => {
        event.preventDefault();
        if (kind === 'reading') this.saveReadingSession();
        else this.saveMurojaahSession();
      });
    this.fillIbadahForm(kind);
  },

  getIbadahEndpoint(kind, point) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const suffix = kind === 'reading' ? '' : (point === 'start' ? 'Start' : 'End');
    return {
      surahInput: document.getElementById(`${prefix}${suffix}Surah`),
      ayahInput: document.getElementById(`${prefix}${suffix}Ayat`),
      meta: document.getElementById(`${prefix}${suffix}SurahMeta`)
    };
  },

  getIbadahPosition(surahId, ayah) {
    const position = {
      juz: QuranModule.estimateJuz(surahId, ayah),
      page: QuranModule.estimatePage(surahId, ayah),
      estimated: true
    };
    const metadata = QuranModule.verseMetadataCache[String(Number(surahId))];
    const exactPosition = metadata && metadata[Number(ayah) - 1];
    if (exactPosition) {
      if (Number.isInteger(exactPosition.juz) && exactPosition.juz >= 1 && exactPosition.juz <= 30) {
        position.juz = exactPosition.juz;
      }
      if (Number.isInteger(exactPosition.page) && exactPosition.page >= 1 && exactPosition.page <= 604) {
        position.page = exactPosition.page;
      }
      position.estimated = false;
    }
    return position;
  },

  getIbadahSessionPosition(kind, session) {
    const surahValue = kind === 'reading'
      ? session.surahId || session.surah
      : session.endSurahId || session.endSurah;
    const ayah = kind === 'reading' ? session.ayat : session.endAyat;
    const surah = QuranModule.findSurah(String(surahValue || ''));
    const calculated = surah && Number.isInteger(Number(ayah)) && Number(ayah) >= 1
      ? this.getIbadahPosition(surah.id, Number(ayah))
      : {};
    const page = Number(session.page);
    const juz = Number(session.juz);
    return {
      page: Number.isInteger(page) && page >= 1 && page <= 604 ? page : calculated.page || '',
      juz: Number.isInteger(juz) && juz >= 1 && juz <= 30 ? juz : calculated.juz || ''
    };
  },

  createIbadahSessionId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  },

  normalizeIbadahSession(kind, session) {
    const savedAt = typeof session.savedAt === 'string' ? session.savedAt : '';
    const common = {
      id: typeof session.id === 'string' && session.id ? session.id : this.createIbadahSessionId(),
      page: session.page === '' || session.page == null ? '' : Number(session.page),
      pageAuto: session.pageAuto === true,
      juz: session.juz === '' || session.juz == null ? '' : Number(session.juz),
      note: typeof session.note === 'string' ? session.note.slice(0, 500) : '',
      savedAt,
      sheetSynced: session.sheetSynced === true
    };
    if (kind === 'reading') {
      return {
        ...common,
        surah: typeof session.surah === 'string' ? session.surah.slice(0, 100) : '',
        surahId: Number(session.surahId) || '',
        ayat: session.ayat === '' || session.ayat == null ? '' : Number(session.ayat)
      };
    }
    const legacySurah = typeof session.surah === 'string' ? session.surah : '';
    const legacySurahId = Number(session.surahId) || '';
    const legacyAyat = session.ayat === '' || session.ayat == null ? '' : Number(session.ayat);
    return {
      ...common,
      startSurah: String(session.startSurah || session.fromSurah || legacySurah).slice(0, 100),
      startSurahId: Number(session.startSurahId || session.fromSurahId || legacySurahId) || '',
      startAyat: session.startAyat == null || session.startAyat === ''
        ? (session.fromAyat == null || session.fromAyat === '' ? legacyAyat : Number(session.fromAyat))
        : Number(session.startAyat),
      endSurah: String(session.endSurah || session.toSurah || legacySurah).slice(0, 100),
      endSurahId: Number(session.endSurahId || session.toSurahId || legacySurahId) || '',
      endAyat: session.endAyat == null || session.endAyat === ''
        ? (session.toAyat == null || session.toAyat === '' ? legacyAyat : Number(session.toAyat))
        : Number(session.endAyat)
    };
  },

  getIbadahSessions(kind, date) {
    const sessions = this.state.ibadah[kind][date];
    return Array.isArray(sessions) ? sessions : [];
  },

  setIbadahSyncStatus(message, state) {
    const status = document.getElementById('ibadahSyncStatus');
    if (!status) return;
    status.textContent = message;
    status.dataset.state = state;
  },

  mergeIbadahSheetRows(rows) {
    const merged = { reading: {}, murojaah: {} };
    const remoteIds = new Set();
    const pending = [];
    const addSession = (kind, date, session) => {
      if (!merged[kind][date]) merged[kind][date] = [];
      merged[kind][date].push(session);
    };

    (Array.isArray(rows) ? rows : []).forEach(row => {
      if (!row || !['reading', 'murojaah'].includes(String(row.kind || ''))) return;
      const kind = String(row.kind);
      const date = normalizeDateISO(row.date);
      const id = String(row.id || '');
      if (!id || !this.isValidISODate(date)) return;
      const session = this.normalizeIbadahSession(kind, {
        id,
        surah: row.surah,
        surahId: row.surah_id,
        ayat: row.ayat,
        startSurah: row.start_surah,
        startSurahId: row.start_surah_id,
        startAyat: row.start_ayat,
        endSurah: row.end_surah,
        endSurahId: row.end_surah_id,
        endAyat: row.end_ayat,
        page: row.page,
        pageAuto: row.page_auto === true || String(row.page_auto).toLowerCase() === 'true',
        juz: row.juz,
        note: row.note,
        savedAt: typeof row.saved_at === 'string' ? row.saved_at : '',
        sheetSynced: true
      });
      session.sheetSynced = true;
      remoteIds.add(id);
      addSession(kind, date, session);
    });

    ['reading', 'murojaah'].forEach(kind => {
      Object.keys(this.state.ibadah[kind]).forEach(date => {
        this.getIbadahSessions(kind, date).forEach(existing => {
          if (remoteIds.has(String(existing.id)) || existing.sheetSynced === true) return;
          const session = this.normalizeIbadahSession(kind, existing);
          session.sheetSynced = false;
          addSession(kind, date, session);
          pending.push({ kind, date, session });
        });
      });
    });

    this.state.ibadah = merged;
    return pending;
  },

  async syncIbadahFromSheets() {
    if (!getApiUrl()) {
      this.setIbadahSyncStatus(
        'Progres tersimpan di perangkat. Atur URL spreadsheet untuk menyinkronkannya.',
        'local'
      );
      return false;
    }
    if (SheetsAPI.hasIbadahSheet === false) {
      this.setIbadahSyncStatus(
        'Backend spreadsheet belum mendukung progres ibadah. Perbarui Code.gs dan deploy ulang Web App.',
        'error'
      );
      return false;
    }

    this.setIbadahSyncStatus('Menggabungkan progres dan mengirim sesi yang tertunda…', 'loading');
    const pending = this.mergeIbadahSheetRows(SheetsAPI.state['Progres Ibadah'] || []);
    if (!this.save()) {
      this.setIbadahSyncStatus('Progres tetap tersedia di perangkat, tetapi cache lokal gagal disimpan.', 'error');
      return false;
    }
    this.renderIbadahHistory();

    let failed = false;
    for (const item of pending) {
      const result = await SheetsAPI.createIbadahSession(item.kind, item.date, item.session);
      if (!result.ok) {
        failed = true;
        continue;
      }
      const saved = this.getIbadahSessions(item.kind, item.date)
        .find(session => session.id === item.session.id);
      if (saved) saved.sheetSynced = true;
    }

    if (!this.save()) {
      this.setIbadahSyncStatus('Spreadsheet tersinkron, tetapi cache lokal gagal diperbarui.', 'error');
      return false;
    }
    this.renderIbadahHistory();
    this.setIbadahSyncStatus(
      failed
        ? 'Sebagian progres masih lokal; sinkronisasi ulang untuk mencoba kembali.'
        : 'Progres baca dan muroja’ah tersinkron dengan spreadsheet.',
      failed ? 'error' : 'synced'
    );
    return !failed;
  },

  appendIbadahSession(kind, date, session) {
    const existing = this.getIbadahSessions(kind, date);
    const next = [...existing, session];
    this.state.ibadah[kind][date] = next;
    if (!this.save()) {
      if (existing.length) this.state.ibadah[kind][date] = existing;
      else delete this.state.ibadah[kind][date];
      return false;
    }
    this.renderIbadahHistory();
    this.syncIbadahFromSheets().catch(error => {
      console.error('Sinkronisasi progres ibadah gagal:', error);
      this.setIbadahSyncStatus(`Progres tersimpan lokal. Sinkronisasi gagal: ${error.message}`, 'error');
    });
    return true;
  },

  saveReadingSession() {
    const date = document.getElementById('ibadahReadingDate').value;
    const endpoint = this.getIbadahEndpoint('reading');
    const surah = QuranModule.findSurah(endpoint.surahInput.value.trim());
    const ayahText = endpoint.ayahInput.value;
    const note = document.getElementById('ibadahReadingNote').value.trim().slice(0, 500);
    if (!this.isValidISODate(date)) {
      showToast('Pilih tanggal yang valid untuk sesi bacaan.');
      return;
    }
    if (endpoint.surahInput.value.trim() && !surah) {
      showToast('Pilih surat dari daftar saran nomor/nama surat.');
      endpoint.surahInput.focus();
      return;
    }
    if (ayahText && !surah) {
      showToast('Pilih surat terlebih dahulu untuk memvalidasi nomor ayat.');
      endpoint.surahInput.focus();
      return;
    }
    if (!surah && !ayahText && !note) {
      showToast('Isi setidaknya satu posisi atau catatan bacaan.');
      return;
    }
    if (ayahText && (!Number.isInteger(Number(ayahText)) || Number(ayahText) < 1 || Number(ayahText) > surah.total_verses)) {
      showToast(`Nomor ayat harus berada pada rentang 1–${surah.total_verses}.`);
      endpoint.ayahInput.focus();
      return;
    }
    const position = surah && ayahText ? this.getIbadahPosition(surah.id, Number(ayahText)) : null;
    const session = {
      id: this.createIbadahSessionId(),
      surah: surah ? `${surah.id}. ${surah.transliteration}` : '',
      surahId: surah ? surah.id : '',
      ayat: ayahText ? Number(ayahText) : '',
      page: position ? position.page : '',
      pageAuto: true,
      juz: position ? position.juz : '',
      note,
      savedAt: new Date().toISOString()
    };
    if (this.appendIbadahSession('reading', date, session)) {
      showToast('Sesi membaca disimpan. Sinkronisasi spreadsheet akan dicoba.');
    }
  },

  saveMurojaahSession() {
    const date = document.getElementById('ibadahMurojaahDate').value;
    const start = this.getIbadahEndpoint('murojaah', 'start');
    const end = this.getIbadahEndpoint('murojaah', 'end');
    const startSurah = QuranModule.findSurah(start.surahInput.value.trim());
    const endSurah = QuranModule.findSurah(end.surahInput.value.trim());
    const startAyah = Number(start.ayahInput.value);
    const endAyah = Number(end.ayahInput.value);
    if (!this.isValidISODate(date)) {
      showToast('Pilih tanggal yang valid untuk sesi muroja’ah.');
      return;
    }
    if (!startSurah || !endSurah) {
      showToast('Pilih surat awal dan akhir dari daftar saran.');
      (!startSurah ? start.surahInput : end.surahInput).focus();
      return;
    }
    if (!Number.isInteger(startAyah) || startAyah < 1 || startAyah > startSurah.total_verses) {
      showToast(`Ayat awal harus berada pada rentang 1–${startSurah.total_verses}.`);
      start.ayahInput.focus();
      return;
    }
    if (!Number.isInteger(endAyah) || endAyah < 1 || endAyah > endSurah.total_verses) {
      showToast(`Ayat akhir harus berada pada rentang 1–${endSurah.total_verses}.`);
      end.ayahInput.focus();
      return;
    }
    if (endSurah.id < startSurah.id || (endSurah.id === startSurah.id && endAyah < startAyah)) {
      showToast('Posisi akhir muroja’ah harus sama dengan atau setelah posisi awal.');
      end.ayahInput.focus();
      return;
    }
    const position = this.getIbadahPosition(endSurah.id, endAyah);
    const session = {
      id: this.createIbadahSessionId(),
      startSurah: `${startSurah.id}. ${startSurah.transliteration}`,
      startSurahId: startSurah.id,
      startAyat: startAyah,
      endSurah: `${endSurah.id}. ${endSurah.transliteration}`,
      endSurahId: endSurah.id,
      endAyat: endAyah,
      page: position.page,
      pageAuto: true,
      juz: position.juz,
      note: document.getElementById('ibadahMurojaahNote').value.trim().slice(0, 500),
      savedAt: new Date().toISOString()
    };
    if (this.appendIbadahSession('murojaah', date, session)) {
      showToast('Sesi muroja’ah disimpan. Sinkronisasi spreadsheet akan dicoba.');
    }
  },

  fillIbadahForm(kind) {
    const prefix = kind === 'reading' ? 'ibadahReading' : 'ibadahMurojaah';
    const date = document.getElementById(`${prefix}Date`).value || getTodayISO();
    const records = this.state.ibadah[kind];
    const sourceDate = this.getIbadahSessions(kind, date).length
      ? date
      : Object.keys(records).filter(key => key < date && this.getIbadahSessions(kind, key).length).sort().reverse()[0];
    const sessions = sourceDate ? this.getIbadahSessions(kind, sourceDate) : [];
    const entry = sessions.length ? sessions[sessions.length - 1] : {};
    document.getElementById(`${prefix}Note`).value = entry.note || '';
    if (kind === 'reading') {
      const endpoint = this.getIbadahEndpoint(kind);
      const surah = QuranModule.findSurah(String(entry.surahId || entry.surah || ''));
      endpoint.surahInput.value = surah ? `${surah.id}. ${surah.transliteration}` : (entry.surah || '');
      endpoint.ayahInput.value = entry.ayat || '';
      this.syncIbadahSurah(kind, false);
      return;
    }
    const start = this.getIbadahEndpoint(kind, 'start');
    const end = this.getIbadahEndpoint(kind, 'end');
    const startSurah = QuranModule.findSurah(String(entry.startSurahId || entry.startSurah || ''));
    const endSurah = QuranModule.findSurah(String(entry.endSurahId || entry.endSurah || ''));
    start.surahInput.value = startSurah ? `${startSurah.id}. ${startSurah.transliteration}` : (entry.startSurah || '');
    start.ayahInput.value = entry.startAyat || '';
    end.surahInput.value = endSurah ? `${endSurah.id}. ${endSurah.transliteration}` : (entry.endSurah || '');
    end.ayahInput.value = entry.endAyat || '';
    this.syncIbadahSurah(kind, false, 'start');
    this.syncIbadahSurah(kind, false, 'end');
  },

  syncIbadahSurah(kind, userChanged, point) {
    const endpoint = this.getIbadahEndpoint(kind, point);
    const surah = QuranModule.findSurah(endpoint.surahInput.value);
    if (!surah) {
      endpoint.ayahInput.removeAttribute('max');
      endpoint.meta.textContent = endpoint.surahInput.value
        ? 'Pilih surat yang cocok dari saran daftar 114 surat.'
        : 'Pilih surat untuk melihat jumlah ayat.';
      return;
    }

    endpoint.ayahInput.max = String(surah.total_verses);
    endpoint.meta.textContent = `Maks. ${surah.total_verses} ayat`;
    if (userChanged) {
      const currentAyat = Number(endpoint.ayahInput.value);
      if (!currentAyat || currentAyat > surah.total_verses || currentAyat < 1) endpoint.ayahInput.value = '1';
    }
    this.updateIbadahPosition(kind, point);
  },

  async updateIbadahPosition(kind, point) {
    const endpoint = this.getIbadahEndpoint(kind, point);
    const surah = QuranModule.findSurah(endpoint.surahInput.value);
    const ayah = Number(endpoint.ayahInput.value);
    if (!surah || !Number.isInteger(ayah) || ayah < 1 || ayah > surah.total_verses) return;

    const fallback = this.getIbadahPosition(surah.id, ayah);
    endpoint.meta.textContent = `Maks. ${surah.total_verses} ayat · Juz ${fallback.juz} · Hal. ${fallback.estimated ? '~' : ''}${fallback.page}`;
    await QuranModule.getVerseMetadata(surah.id);
    if (QuranModule.findSurah(endpoint.surahInput.value)?.id !== surah.id) return;
    if (Number(endpoint.ayahInput.value) !== ayah) return;
    const position = this.getIbadahPosition(surah.id, ayah);
    endpoint.meta.textContent = `Maks. ${surah.total_verses} ayat · Juz ${position.juz} · Hal. ${position.page}`;
  },

  async deleteIbadahSession(kind, date, id) {
    if (!document.body.classList.contains('is-synced-admin')) {
      showToast('Hapus progres hanya tersedia untuk admin yang tersinkronisasi.');
      return;
    }
    if (!confirm('Hapus sesi ini? Sesi lain pada tanggal yang sama tidak akan terpengaruh.')) return;
    const existing = this.getIbadahSessions(kind, date);
    const target = existing.find(session => session.id === id);
    if (!target) return;
    if (target.sheetSynced) {
      const result = await SheetsAPI.deleteIbadahSession(id);
      if (!result.ok) return;
    }
    const next = existing.filter(session => session.id !== id);
    if (next.length === existing.length) return;
    if (next.length) this.state.ibadah[kind][date] = next;
    else delete this.state.ibadah[kind][date];
    if (!this.save()) {
      this.state.ibadah[kind][date] = existing;
      return;
    }
    this.renderIbadahHistory();
    this.setIbadahSyncStatus(
      target.sheetSynced ? 'Sesi dihapus dari perangkat dan spreadsheet.' : 'Sesi lokal dihapus.',
      target.sheetSynced ? 'synced' : 'local'
    );
  },

  renderIbadahHistory() {
    const container = document.getElementById('ibadahProgressHistory');
    const selectedMonth = this.ibadahHistoryMonth || '';
    const monthPicker = document.getElementById('ibadahHistoryMonthPicker');
    if (monthPicker && monthPicker.value !== selectedMonth) monthPicker.value = selectedMonth;
    const dates = Array.from(new Set([
      ...Object.keys(this.state.ibadah.reading),
      ...Object.keys(this.state.ibadah.murojaah)
    ]))
      .filter(date => !selectedMonth || date.startsWith(selectedMonth))
      .sort((a, b) => b.localeCompare(a));
    container.innerHTML = '';
    if (!dates.length) {
      container.innerHTML = selectedMonth
        ? '<p class="empty-state">Tidak ada riwayat bacaan/murojaah pada bulan ini. Pilih bulan lain atau tekan "Semua".</p>'
        : '<p class="empty-state">Riwayat akan muncul setelah progres bacaan disimpan.</p>';
      document.getElementById('btnIbadahHistoryMore').classList.add('hidden');
      return;
    }
    dates.slice(0, this.ibadahHistoryLimit).forEach(date => {
      const reading = this.getIbadahSessions('reading', date);
      const murojaah = this.getIbadahSessions('murojaah', date);
      const card = document.createElement('div');
      card.className = 'recap-day-card ibadah-day-card';
      const title = document.createElement('strong');
      title.textContent = formatDateLongID(date);
      card.appendChild(title);
      [
        { kind: 'reading', title: "Membaca Al-Qur'an", sessions: reading },
        { kind: 'murojaah', title: "Muroja'ah", sessions: murojaah }
      ].forEach(group => {
        if (!group.sessions.length) return;
        const section = document.createElement('section');
        section.className = 'ibadah-session-group';
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        section.appendChild(heading);
        const list = document.createElement('div');
        list.className = 'ibadah-session-list';
        group.sessions.forEach((session, index) => {
          const position = this.getIbadahSessionPosition(group.kind, session);
          const row = document.createElement('div');
          row.className = 'ibadah-session-row';
          const content = document.createElement('div');
          const label = document.createElement('strong');
          label.className = 'ibadah-session-label';
          label.textContent = `Sesi ${index + 1}`;
          content.appendChild(label);
          if (group.kind === 'murojaah') {
            const details = document.createElement('div');
            details.className = 'murojaah-session-details';
            [
              ['Awal', session.startSurah, session.startAyat],
              ['Akhir', session.endSurah, session.endAyat]
            ].forEach(([point, surah, ayat]) => {
              const endpoint = document.createElement('div');
              endpoint.className = 'murojaah-endpoint';
              const endpointLabel = document.createElement('span');
              endpointLabel.className = 'murojaah-endpoint-label';
              endpointLabel.textContent = point;
              const endpointValue = document.createElement('span');
              endpointValue.className = 'murojaah-endpoint-value';
              endpointValue.textContent = `${surah || '—'} · Ayat ${ayat || '—'}`;
              endpoint.append(endpointLabel, endpointValue);
              details.appendChild(endpoint);
            });
            const metadata = [
              position.page ? `Halaman akhir ${position.page}` : '',
              position.juz ? `Juz akhir ${position.juz}` : ''
            ].filter(Boolean);
            if (session.savedAt) {
              const savedDate = new Date(session.savedAt);
              if (!Number.isNaN(savedDate.getTime())) {
                metadata.push(`Pukul ${new Intl.DateTimeFormat('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit'
                }).format(savedDate)}`);
              }
            }
            if (metadata.length) {
              const meta = document.createElement('p');
              meta.className = 'murojaah-session-meta';
              meta.textContent = metadata.join(' · ');
              details.appendChild(meta);
            }
            if (session.note) {
              const note = document.createElement('p');
              note.className = 'murojaah-session-note';
              note.textContent = session.note;
              details.appendChild(note);
            }
            content.appendChild(details);
          } else {
            const text = document.createElement('p');
            text.className = 'recap-item';
            text.textContent = [
              [
                session.surah,
                session.ayat ? `ayat ${session.ayat}` : '',
                position.page ? `hal. ${position.page}` : '',
                position.juz ? `juz ${position.juz}` : ''
              ].filter(Boolean).join(' · '),
              session.note
            ].filter(Boolean).join(' — ');
            content.appendChild(text);
            if (session.savedAt) {
              const savedDate = new Date(session.savedAt);
              if (!Number.isNaN(savedDate.getTime())) {
                const savedTime = document.createElement('p');
                savedTime.className = 'ibadah-session-meta';
                savedTime.textContent = `Disimpan pukul ${new Intl.DateTimeFormat('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit'
                }).format(savedDate)}`;
                content.appendChild(savedTime);
              }
            }
          }
          const actionWrap = document.createElement('div');
          actionWrap.className = 'admin-inline-actions admin-only-block';
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'edit-btn sm';
          editBtn.dataset.action = 'edit';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', () => this.editIbadahSession(group.kind, date, session));
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'ibadah-session-remove';
          remove.textContent = 'Hapus';
          remove.setAttribute('aria-label', `Hapus sesi ${group.title} ${index + 1} tanggal ${formatDateLongID(date)}`);
          remove.addEventListener('click', () => this.deleteIbadahSession(group.kind, date, session.id));
          actionWrap.append(editBtn, remove);
          row.append(content, actionWrap);
          list.appendChild(row);
        });
        section.appendChild(list);
        card.appendChild(section);
      });
      container.appendChild(card);
    });
    document.getElementById('btnIbadahHistoryMore').classList.toggle('hidden', dates.length <= this.ibadahHistoryLimit);
  },

  editIbadahSession(kind, date, session) {
    if (typeof window.openAdminEditModal !== 'function') return;
    const isMurojaah = kind === 'murojaah';
    const fields = isMurojaah
      ? [
          { name: 'startSurah', label: 'Surat Awal', type: 'text', value: session.startSurah || '', required: true, maxLength: 100 },
          { name: 'startAyat', label: 'Ayat Awal', type: 'number', value: Number(session.startAyat) || 1, min: 1, max: 300, required: true },
          { name: 'endSurah', label: 'Surat Akhir', type: 'text', value: session.endSurah || '', required: true, maxLength: 100 },
          { name: 'endAyat', label: 'Ayat Akhir', type: 'number', value: Number(session.endAyat) || 1, min: 1, max: 300, required: true },
          { name: 'note', label: 'Catatan', type: 'textarea', value: session.note || '', rows: 2, maxLength: 500 }
        ]
      : [
          { name: 'surah', label: 'Surat', type: 'text', value: session.surah || '', required: true, maxLength: 100 },
          { name: 'ayat', label: 'Ayat', type: 'number', value: Number(session.ayat) || 1, min: 1, max: 300, required: true },
          { name: 'note', label: 'Catatan', type: 'textarea', value: session.note || '', rows: 2, maxLength: 500 }
        ];
    window.openAdminEditModal({
      title: isMurojaah ? "Edit Sesi Muroja'ah" : "Edit Progres Bacaan",
      fields,
      onSave: async values => {
        const updated = {
          ...session,
          id: session.id,
          kind,
          date,
          savedAt: session.savedAt || new Date().toISOString(),
          note: values.note || ''
        };
        if (isMurojaah) {
          const startSurahObj = typeof QuranModule !== 'undefined' ? QuranModule.findSurah(String(values.startSurah || '')) : null;
          const endSurahObj = typeof QuranModule !== 'undefined' ? QuranModule.findSurah(String(values.endSurah || '')) : null;
          updated.startSurah = startSurahObj ? `${startSurahObj.id}. ${startSurahObj.transliteration}` : values.startSurah;
          updated.startSurahId = startSurahObj ? startSurahObj.id : updated.startSurahId;
          updated.startAyat = Number(values.startAyat) || 1;
          updated.endSurah = endSurahObj ? `${endSurahObj.id}. ${endSurahObj.transliteration}` : values.endSurah;
          updated.endSurahId = endSurahObj ? endSurahObj.id : updated.endSurahId;
          updated.endAyat = Number(values.endAyat) || 1;
          if (endSurahObj) {
            const pos = this.getIbadahPosition(endSurahObj.id, updated.endAyat);
            if (pos) {
              updated.page = pos.page || updated.page;
              updated.juz = pos.juz || updated.juz;
              updated.pageAuto = true;
            }
          }
        } else {
          const surahObj = typeof QuranModule !== 'undefined' ? QuranModule.findSurah(String(values.surah || '')) : null;
          updated.surah = surahObj ? `${surahObj.id}. ${surahObj.transliteration}` : values.surah;
          updated.surahId = surahObj ? surahObj.id : updated.surahId;
          updated.ayat = Number(values.ayat) || 1;
          if (surahObj) {
            const pos = this.getIbadahPosition(surahObj.id, updated.ayat);
            if (pos) {
              updated.page = pos.page || updated.page;
              updated.juz = pos.juz || updated.juz;
              updated.pageAuto = true;
            }
          }
        }
        const payload = {
          id: updated.id,
          kind,
          date,
          surah: updated.surah || '',
          surahId: updated.surahId || '',
          ayat: updated.ayat || '',
          startSurah: updated.startSurah || '',
          startSurahId: updated.startSurahId || '',
          startAyat: updated.startAyat || '',
          endSurah: updated.endSurah || '',
          endSurahId: updated.endSurahId || '',
          endAyat: updated.endAyat || '',
          page: updated.page || '',
          pageAuto: updated.pageAuto === true,
          juz: updated.juz || '',
          note: updated.note || '',
          savedAt: updated.savedAt
        };
        const res = await SheetsAPI.mutate('Progres Ibadah', 'update_ibadah_session', payload, session.id);
        if (!res || !res.ok) return false;
        const sessions = this.getIbadahSessions(kind, date);
        const idx = sessions.findIndex(item => String(item.id) === String(session.id));
        if (idx >= 0) sessions[idx] = { ...sessions[idx], ...updated };
        this.save();
        this.renderIbadahHistory();
        showToast('Sesi progres ibadah diperbarui.');
        return true;
      }
    });
  },

  bindWellness() {
    const dateInput = document.getElementById('wellnessDate');
    dateInput.value = getTodayISO();
    dateInput.addEventListener('change', () => this.renderWellness());
    document.getElementById('waterMl').addEventListener('input', () => this.renderWater());
    document.getElementById('waterTarget').addEventListener('input', () => this.renderWater());
    document.getElementById('waterMl').addEventListener('change', () => this.saveWater(false));
    document.getElementById('waterTarget').addEventListener('change', () => this.saveWater(false));
    document.getElementById('btnAddWater').addEventListener('click', () => {
      const current = Number(document.getElementById('waterMl').value) || 0;
      document.getElementById('waterMl').value = Math.min(20000, current + 250);
      this.renderWater();
      this.saveWater();
    });
    document.getElementById('formWater').addEventListener('submit', event => {
      event.preventDefault();
      this.saveWater();
    });
    document.getElementById('formExercise').addEventListener('submit', event => {
      event.preventDefault();
      this.saveExercise();
    });
    document.getElementById('formHealthyHabits').addEventListener('submit', event => {
      event.preventDefault();
      this.saveHealthyHabits();
    });
    document.getElementById('formExerciseType').addEventListener('submit', event => {
      event.preventDefault();
      this.addExerciseType();
    });
    const wellnessMonthPicker = document.getElementById('wellnessHistoryMonthPicker');
    if (wellnessMonthPicker) {
      wellnessMonthPicker.value = this.wellnessHistoryMonth;
      wellnessMonthPicker.addEventListener('change', () => {
        this.wellnessHistoryMonth = wellnessMonthPicker.value || '';
        this.wellnessHistoryLimit = 14;
        this.renderWellnessHistory();
      });
    }
    document.getElementById('btnWellnessHistoryAllMonths')?.addEventListener('click', () => {
      this.wellnessHistoryMonth = '';
      if (wellnessMonthPicker) wellnessMonthPicker.value = '';
      this.wellnessHistoryLimit = 14;
      this.renderWellnessHistory();
    });
    document.getElementById('btnWellnessHistoryMore').addEventListener('click', () => {
      this.wellnessHistoryLimit += 14;
      this.renderWellnessHistory();
    });
    this.renderWellness();
  },

  getWellnessDay(date) {
    if (!this.state.wellness.days[date]) {
      this.state.wellness.days[date] = {
        waterMl: 0,
        waterTargetMl: this.state.wellness.targetMl || 2000,
        exerciseSessions: [],
        sleepHours: '',
        stretchDone: false,
        healthyHabitName: '',
        healthyHabitDone: false
      };
    }
    return this.state.wellness.days[date];
  },

  createExerciseSessionId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  },

  formatSavedTime(value) {
    const timestamp = Date.parse(String(value || ''));
    if (Number.isNaN(timestamp)) return 'waktu tidak tersedia';
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(timestamp)).replace(':', '.');
  },

  async syncWellnessRecord(date, kind, data, savedAt) {
    const id = SheetsAPI.createMutationId();
    const payload = {
      id,
      tanggal: date,
      jenis: kind,
      data: JSON.stringify(data),
      saved_at: savedAt
    };
    const result = await SheetsAPI.mutate('HidupSehatLog', 'create', payload, id);
    if (result && result.ok) {
      const savedId = String(result.id || id);
      const savedRow = { ...payload, id: savedId };
      const rows = SheetsAPI.state.HidupSehatLog || [];
      if (!rows.some(row => String(row.id) === savedId)) {
        SheetsAPI.state.HidupSehatLog = [...rows, savedRow];
        SheetsAPI.saveCache();
      }
      return { ...result, id: savedId };
    }
    return result;
  },

  syncWellnessFromSheets() {
    let changed = false;
    (SheetsAPI.state.HidupSehatLog || []).forEach(row => {
      const date = normalizeDateISO(row && row.tanggal);
      if (!this.isValidISODate(date)) return;
      let data;
      try {
        data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      } catch (error) {
        console.error('Catatan Hidup Sehat dari Sheets tidak valid:', error);
        return;
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return;
      const day = this.getWellnessDay(date);
      const remoteTime = Date.parse(String(row.saved_at || ''));
      if (row.jenis === 'water') {
        const localTime = Date.parse(String(day.waterSavedAt || ''));
        if (Number.isFinite(remoteTime) && (!Number.isFinite(localTime) || remoteTime > localTime)) {
          day.waterMl = Number(data.waterMl) || 0;
          day.waterTargetMl = Number(data.waterTargetMl) || this.state.wellness.targetMl;
          day.waterSavedAt = String(row.saved_at);
          day.waterRecordId = String(row.id || '');
          changed = true;
        } else if (!day.waterRecordId && row.id && remoteTime === localTime) {
          day.waterRecordId = String(row.id);
        }
      } else if (row.jenis === 'habits') {
        const localTime = Date.parse(String(day.healthySavedAt || ''));
        if (Number.isFinite(remoteTime) && (!Number.isFinite(localTime) || remoteTime > localTime)) {
          day.sleepHours = data.sleepHours === '' ? '' : Number(data.sleepHours);
          day.stretchDone = Boolean(data.stretchDone);
          day.healthyHabitName = String(data.healthyHabitName || '');
          day.healthyHabitDone = Boolean(data.healthyHabitDone);
          day.healthySavedAt = String(row.saved_at);
          day.healthyRecordId = String(row.id || '');
          changed = true;
        } else if (!day.healthyRecordId && row.id && remoteTime === localTime) {
          day.healthyRecordId = String(row.id);
        }
      } else if (row.jenis === 'exercise' && data.session && typeof data.session === 'object') {
        const session = { ...data.session, recordId: String(row.id || data.session.recordId || '') };
        const sessions = Array.isArray(day.exerciseSessions) ? day.exerciseSessions : (day.exerciseSessions = []);
        const existingIndex = sessions.findIndex(item => String(item.id) === String(session.id));
        if (existingIndex < 0) {
          sessions.push(session);
          changed = true;
        } else {
          const localTime = Date.parse(String(sessions[existingIndex].savedAt || ''));
          if (Number.isFinite(remoteTime) && (!Number.isFinite(localTime) || remoteTime > localTime)) {
            sessions[existingIndex] = session;
            changed = true;
          } else if (!sessions[existingIndex].recordId && session.recordId) {
            sessions[existingIndex].recordId = session.recordId;
          }
        }
      }
    });
    if (changed) {
      this.save();
      this.renderWellness();
    }
  },

  saveWater(showConfirmation = true) {
    const date = document.getElementById('wellnessDate').value;
    const waterMlText = document.getElementById('waterMl').value;
    const targetText = document.getElementById('waterTarget').value;
    const waterMl = Number(waterMlText);
    const targetMl = Number(targetText);
    if (!this.isValidISODate(date) || waterMlText === '' || !Number.isInteger(waterMl) ||
        waterMl < 0 || waterMl > 20000 || !Number.isInteger(targetMl) ||
        targetMl < 250 || targetMl > 10000) {
      showToast('Periksa tanggal, jumlah air (0–20.000 ml), dan target (250–10.000 ml).');
      return false;
    }
    const hadDay = Boolean(this.state.wellness.days[date]);
    const previousDay = hadDay ? { ...this.state.wellness.days[date] } : null;
    const previousTarget = this.state.wellness.targetMl;
    const day = this.getWellnessDay(date);
    day.waterMl = waterMl;
    day.waterTargetMl = targetMl;
    const savedAt = new Date().toISOString();
    day.waterSavedAt = savedAt;
    this.state.wellness.targetMl = targetMl;
    if (!this.save()) {
      if (previousDay) this.state.wellness.days[date] = previousDay;
      else delete this.state.wellness.days[date];
      this.state.wellness.targetMl = previousTarget;
      return false;
    }
    this.renderWater();
    this.renderWellnessHistory();
    this.syncWellnessRecord(date, 'water', { waterMl, waterTargetMl: targetMl }, savedAt)
      .then(result => {
        if (result && result.ok && result.id) {
          day.waterRecordId = String(result.id);
          this.save();
        }
      })
      .catch(error => {
        console.error('Sinkronisasi progres Hidup Sehat gagal:', error);
        showToast(`Progres air tersimpan lokal, tetapi gagal dikirim ke Sheets: ${error.message}`);
      });
    if (showConfirmation) showToast('Progres air putih disimpan terpisah.');
    return true;
  },

  saveExercise() {
    const date = document.getElementById('wellnessDate').value;
    const type = document.getElementById('exerciseType').value.trim().slice(0, 80);
    if (!this.isValidISODate(date) || !type) {
      showToast('Pilih tanggal dan jenis olahraga terlebih dahulu.');
      return false;
    }
    const boundedNumbers = [
      ['exerciseSets', 1000, 'jumlah set'],
      ['exerciseReps', 10000, 'jumlah repetisi']
    ];
    const values = {};
    for (const [id, max, label] of boundedNumbers) {
      const text = document.getElementById(id).value;
      if (text !== '' && (!Number.isInteger(Number(text)) || Number(text) < 0 || Number(text) > max)) {
        showToast(`${label} harus berupa bilangan bulat 0–${max}.`);
        return false;
      }
      values[id] = text === '' ? 0 : Number(text);
    }
    const hadDay = Boolean(this.state.wellness.days[date]);
    const previousDay = hadDay ? { ...this.state.wellness.days[date] } : null;
    const day = this.getWellnessDay(date);
    if (!Array.isArray(day.exerciseSessions)) day.exerciseSessions = [];
    const sessions = day.exerciseSessions;
    const savedAt = new Date().toISOString();
    const now = Date.parse(savedAt);
    const oneHourMs = 60 * 60 * 1000;
    const normalizedType = type.toLowerCase();
    const sameTypeIndex = sessions.reduce((latest, item, index) => {
      const itemType = String(item.type || '').trim().toLowerCase();
      if (itemType !== normalizedType) return latest;
      const itemTime = Date.parse(String(item.savedAt || ''));
      if (!Number.isFinite(itemTime) || now - itemTime < 0 || now - itemTime > oneHourMs) return latest;
      if (latest < 0 || itemTime > Date.parse(String(sessions[latest].savedAt || ''))) return index;
      return latest;
    }, -1);
    const latestIndex = sessions.reduce((latest, item, index) => {
      const itemTime = Date.parse(String(item.savedAt || ''));
      if (!Number.isFinite(itemTime)) return latest;
      if (latest < 0 || itemTime > Date.parse(String(sessions[latest].savedAt || ''))) return index;
      return latest;
    }, -1);
    const latest = latestIndex >= 0 ? sessions[latestIndex] : null;
    const latestTime = latest ? Date.parse(String(latest.savedAt || '')) : NaN;
    const withinActiveSession = Boolean(
      latest && Number.isFinite(latestTime) && now - latestTime >= 0 && now - latestTime <= oneHourMs
    );
    const updateExisting = sameTypeIndex >= 0;
    const maxSessionNumber = sessions.reduce(
      (max, item, index) => Math.max(max, Number(item.sessionNumber) || index + 1),
      0
    );
    const sessionNumber = updateExisting
      ? Number(sessions[sameTypeIndex].sessionNumber) || sameTypeIndex + 1
      : withinActiveSession
        ? Number(latest.sessionNumber) || maxSessionNumber || 1
        : maxSessionNumber + 1;
    const session = {
      id: updateExisting ? sessions[sameTypeIndex].id : this.createExerciseSessionId(),
      type,
      sets: values.exerciseSets,
      reps: values.exerciseReps,
      sessionNumber,
      savedAt
    };
    if (updateExisting) sessions[sameTypeIndex] = session;
    else sessions.push(session);
    if (!this.save()) {
      if (previousDay) this.state.wellness.days[date] = previousDay;
      else delete this.state.wellness.days[date];
      return false;
    }
    this.renderWellness();
    this.syncWellnessRecord(date, 'exercise', { session }, savedAt)
      .then(result => {
        if (result && result.ok && result.id) {
          session.recordId = String(result.id);
          this.save();
        }
      })
      .catch(error => {
        console.error('Sinkronisasi sesi olahraga gagal:', error);
        showToast(`Sesi olahraga tersimpan lokal, tetapi gagal dikirim ke Sheets: ${error.message}`);
      });
    showToast(updateExisting ? 'Log olahraga diperbarui.' : 'Log olahraga ditambahkan.');
    return true;
  },

  saveHealthyHabits() {
    const date = document.getElementById('wellnessDate').value;
    const sleepText = document.getElementById('sleepHours').value;
    const sleepHours = sleepText === '' ? '' : Number(sleepText);
    const stretchDone = document.getElementById('stretchDone').checked;
    const healthyHabitName = document.getElementById('healthyHabitName').value.trim().slice(0, 80);
    const healthyHabitDone = document.getElementById('healthyHabitDone').checked;
    if (!this.isValidISODate(date)) {
      showToast('Pilih tanggal yang valid.');
      return false;
    }
    if (sleepText !== '' && (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24)) {
      showToast('Jam tidur harus berada pada rentang 0–24.');
      return false;
    }
    if (sleepHours === '' && !stretchDone && !healthyHabitName && !healthyHabitDone) {
      showToast('Isi jam tidur atau tandai kebiasaan sehat sebelum menyimpan.');
      return false;
    }
    const hadDay = Boolean(this.state.wellness.days[date]);
    const previousDay = hadDay ? { ...this.state.wellness.days[date] } : null;
    const day = this.getWellnessDay(date);
    day.sleepHours = sleepHours;
    day.stretchDone = stretchDone;
    day.healthyHabitName = healthyHabitName;
    day.healthyHabitDone = healthyHabitDone;
    const savedAt = new Date().toISOString();
    day.healthySavedAt = savedAt;
    if (!this.save()) {
      if (previousDay) this.state.wellness.days[date] = previousDay;
      else delete this.state.wellness.days[date];
      return false;
    }
    this.renderWellnessHistory();
    this.syncWellnessRecord(date, 'habits', {
      sleepHours,
      stretchDone,
      healthyHabitName,
      healthyHabitDone
    }, savedAt).then(result => {
      if (result && result.ok && result.id) {
        day.healthyRecordId = String(result.id);
        this.save();
      }
    }).catch(error => {
      console.error('Sinkronisasi kebiasaan Hidup Sehat gagal:', error);
      showToast(`Kebiasaan sehat tersimpan lokal, tetapi gagal dikirim ke Sheets: ${error.message}`);
    });
    showToast('Kebiasaan sehat disimpan terpisah.');
    return true;
  },

  renderExerciseTypes(preferredType) {
    const select = document.getElementById('exerciseType');
    const status = document.getElementById('exerciseTypeSyncStatus');
    const adminStatus = document.getElementById('exerciseTypeAdminStatus');
    const adminList = document.getElementById('exerciseTypeAdminList');
    if (!select) return;
    const previous = preferredType || select.value;
    const defaults = ['Running', 'Push Up', 'Sit Up', 'Jalan Kaki', 'Kalisthenics'];
    const shared = Array.isArray(SheetsAPI.state.JenisOlahraga) ? SheetsAPI.state.JenisOlahraga : [];
    const names = new Map();
    defaults.concat(shared.map(item => String(item.nama || '').trim())).forEach(name => {
      const clean = String(name || '').trim().slice(0, 80);
      if (clean && !names.has(clean.toLocaleLowerCase('id-ID'))) names.set(clean.toLocaleLowerCase('id-ID'), clean);
    });
    select.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Pilih jenis olahraga';
    select.appendChild(placeholder);
    names.forEach(name => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
    if (previous && !names.has(previous.toLocaleLowerCase('id-ID'))) {
      const legacy = document.createElement('option');
      legacy.value = previous;
      legacy.textContent = `${previous} (tersimpan sebelumnya)`;
      select.appendChild(legacy);
    }
    select.value = previous || '';
    if (status) {
      status.textContent = SheetsAPI.isSynced
        ? 'Pilihan bawaan dan jenis olahraga bersama sudah dimuat.'
        : 'Pilihan bawaan/cache tersedia; jenis tambahan Admin dimuat saat tersambung.';
    }
    if (!adminList) return;
    adminList.innerHTML = '';
    shared.forEach(item => {
      const row = document.createElement('div');
      row.className = 'exercise-type-admin-row';
      const label = document.createElement('span');
      label.textContent = item.nama || '';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'delete-btn';
      remove.textContent = 'Hapus';
      remove.setAttribute('aria-label', `Hapus jenis olahraga ${item.nama || ''}`);
      remove.addEventListener('click', () => this.deleteExerciseType(item));
      row.append(label, remove);
      adminList.appendChild(row);
    });
    if (adminStatus && !adminStatus.textContent) {
      adminStatus.textContent = shared.length ? 'Jenis bersama tersimpan di Sheets.' : 'Belum ada jenis tambahan dari Admin.';
    }
  },

  async addExerciseType() {
    const input = document.getElementById('exerciseTypeName');
    const name = input.value.trim().slice(0, 80);
    if (!name) {
      showToast('Nama jenis olahraga wajib diisi.');
      return;
    }
    const builtIns = ['Running', 'Push Up', 'Sit Up', 'Jalan Kaki', 'Kalisthenics'];
    const existing = builtIns.concat((SheetsAPI.state.JenisOlahraga || []).map(item => item.nama || ''))
      .some(item => String(item).trim().toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'));
    if (existing) {
      showToast('Jenis olahraga tersebut sudah tersedia.');
      input.focus();
      return;
    }
    const adminStatus = document.getElementById('exerciseTypeAdminStatus');
    adminStatus.textContent = 'Menyimpan jenis olahraga ke Sheets…';
    const result = await SheetsAPI.mutate('JenisOlahraga', 'create', { nama: name });
    if (!result.ok) {
      adminStatus.textContent = `Jenis olahraga belum tersimpan. ${result.error || 'Periksa koneksi dan PIN Admin.'}`;
      return;
    }
    SheetsAPI.state.JenisOlahraga = [...(SheetsAPI.state.JenisOlahraga || []), {
      id: result.id,
      nama: name,
      created_at: new Date().toISOString()
    }];
    SheetsAPI.saveCache();
    input.value = '';
    adminStatus.textContent = 'Jenis olahraga berhasil disimpan dan tersedia untuk Viewer.';
    this.renderExerciseTypes();
  },

  async deleteExerciseType(item) {
    if (!item || !item.id || !confirm(`Hapus jenis olahraga "${item.nama || ''}" dari daftar bersama?`)) return;
    const adminStatus = document.getElementById('exerciseTypeAdminStatus');
    adminStatus.textContent = 'Menghapus jenis olahraga dari Sheets…';
    const result = await SheetsAPI.mutate('JenisOlahraga', 'delete', {}, item.id);
    if (!result.ok) {
      adminStatus.textContent = `Jenis olahraga belum terhapus. ${result.error || 'Periksa koneksi dan PIN Admin.'}`;
      return;
    }
    SheetsAPI.state.JenisOlahraga = (SheetsAPI.state.JenisOlahraga || [])
      .filter(entry => String(entry.id) !== String(item.id));
    SheetsAPI.saveCache();
    adminStatus.textContent = 'Jenis olahraga dihapus dari daftar bersama.';
    this.renderExerciseTypes();
  },

  renderWellness() {
    const date = document.getElementById('wellnessDate').value || getTodayISO();
    const data = this.state.wellness.days[date] || {};
    const sessions = Array.isArray(data.exerciseSessions) && data.exerciseSessions.length
      ? data.exerciseSessions
      : (data.exerciseType ? [{
          type: data.exerciseType,
          sets: data.exerciseSets,
          reps: data.exerciseReps
        }] : []);
    const latestExercise = sessions.length ? sessions[sessions.length - 1] : {};
    document.getElementById('waterMl').value = data.waterMl || 0;
    document.getElementById('waterTarget').value = data.waterTargetMl || this.state.wellness.targetMl || 2000;
    this.renderExerciseTypes(latestExercise.type || '');
    document.getElementById('exerciseSets').value = latestExercise.sets || '';
    document.getElementById('exerciseReps').value = latestExercise.reps || '';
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
    this.renderWellnessWeeklyChart();
    const selectedMonth = this.wellnessHistoryMonth || '';
    const monthPicker = document.getElementById('wellnessHistoryMonthPicker');
    if (monthPicker && monthPicker.value !== selectedMonth) monthPicker.value = selectedMonth;
    const allDates = Object.keys(this.state.wellness.days)
      .filter(date => !selectedMonth || date.startsWith(selectedMonth))
      .sort().reverse();
    const dates = allDates.slice(0, this.wellnessHistoryLimit);
    container.innerHTML = '';
    if (!dates.length) {
      container.innerHTML = selectedMonth
        ? '<p class="empty-state">Tidak ada riwayat kesehatan pada bulan ini. Pilih bulan lain atau tekan "Semua".</p>'
        : '<p class="empty-state">Riwayat kesehatan akan muncul setelah disimpan.</p>';
      document.getElementById('btnWellnessHistoryMore').classList.add('hidden');
      return;
    }
    dates.forEach(date => {
      const data = this.state.wellness.days[date];
      const card = document.createElement('div');
      card.className = 'recap-day-card wellness-day-card';
      const title = document.createElement('strong');
      title.textContent = formatDateLongID(date);
      card.appendChild(title);
      const createSavedTimeEl = value => {
        const timeEl = document.createElement('time');
        timeEl.className = 'history-saved-time';
        const timestamp = Date.parse(String(value || ''));
        timeEl.textContent = Number.isNaN(timestamp)
          ? 'waktu tidak tersedia'
          : `Pukul ${this.formatSavedTime(value)}`;
        if (!Number.isNaN(timestamp)) timeEl.dateTime = new Date(timestamp).toISOString();
        return timeEl;
      };

      const water = document.createElement('section');
      water.className = 'wellness-history-section';
      const waterTitle = document.createElement('h3');
      waterTitle.textContent = 'Minum air putih';
      const waterAmount = Number(data.waterMl) || 0;
      const waterTarget = Number(data.waterTargetMl) || Number(this.state.wellness.targetMl) || 2000;
      const waterText = document.createElement('div');
      waterText.className = 'history-entry-row';
      const waterContent = document.createElement('span');
      waterContent.className = 'history-entry-content';
      waterContent.textContent = `${waterAmount} ml dari target ${waterTarget} ml`;
      waterText.append(waterContent, createSavedTimeEl(data.waterSavedAt));
      const progressTrack = document.createElement('div');
      progressTrack.className = 'progress-track wellness-history-progress';
      const progressFill = document.createElement('div');
      progressFill.className = 'progress-fill';
      progressFill.style.width = `${Math.min(100, Math.round(waterAmount / waterTarget * 100))}%`;
      progressTrack.appendChild(progressFill);
      water.append(waterTitle, waterText, progressTrack);
      const waterActions = document.createElement('div');
      waterActions.className = 'admin-inline-actions admin-only-block';
      const waterEditBtn = document.createElement('button');
      waterEditBtn.type = 'button';
      waterEditBtn.className = 'edit-btn sm';
      waterEditBtn.dataset.action = 'edit';
      waterEditBtn.textContent = 'Edit';
      waterEditBtn.addEventListener('click', () => this.editWellnessWater(date, data));
      const waterDelBtn = document.createElement('button');
      waterDelBtn.type = 'button';
      waterDelBtn.className = 'danger-btn sm';
      waterDelBtn.dataset.action = 'delete';
      waterDelBtn.textContent = 'Hapus';
      waterDelBtn.addEventListener('click', () => this.deleteWellnessWater(date, data));
      waterActions.append(waterEditBtn, waterDelBtn);
      water.appendChild(waterActions);
      card.appendChild(water);

      const sessions = Array.isArray(data.exerciseSessions) && data.exerciseSessions.length
        ? data.exerciseSessions
        : (data.exerciseType ? [{
            type: data.exerciseType,
            sets: data.exerciseSets,
            reps: data.exerciseReps
          }] : []);
      if (sessions.length) {
        const exercise = document.createElement('section');
        exercise.className = 'wellness-history-section';
        const exerciseTitle = document.createElement('h3');
        exerciseTitle.textContent = 'Olahraga';
        const list = document.createElement('div');
        list.className = 'wellness-exercise-list';
        sessions.forEach((session, index) => {
          const item = document.createElement('div');
          item.className = 'wellness-exercise-item';
          const topRow = document.createElement('div');
          topRow.className = 'history-entry-row';
          const content = document.createElement('span');
          content.className = 'history-entry-content';
          const details = [
            session.sets ? `${session.sets} set` : '',
            session.reps ? `${session.reps} repetisi` : ''
          ].filter(Boolean);
          const sessionNumber = Number(session.sessionNumber) || index + 1;
          content.textContent = `Sesi ${sessionNumber} · ${session.type || data.exerciseType || 'Olahraga'}${details.length ? ` · ${details.join(' · ')}` : ''}`;
          topRow.append(content, createSavedTimeEl(session.savedAt));
          const exActions = document.createElement('div');
          exActions.className = 'admin-inline-actions admin-only-block';
          const exEditBtn = document.createElement('button');
          exEditBtn.type = 'button';
          exEditBtn.className = 'edit-btn sm';
          exEditBtn.dataset.action = 'edit';
          exEditBtn.textContent = 'Edit';
          exEditBtn.addEventListener('click', () => this.editWellnessExercise(date, session, index));
          const exDelBtn = document.createElement('button');
          exDelBtn.type = 'button';
          exDelBtn.className = 'danger-btn sm';
          exDelBtn.dataset.action = 'delete';
          exDelBtn.textContent = 'Hapus';
          exDelBtn.addEventListener('click', () => this.deleteWellnessExercise(date, session, index));
          exActions.append(exEditBtn, exDelBtn);
          item.append(topRow, exActions);
          list.appendChild(item);
        });
        exercise.append(exerciseTitle, list);
        card.appendChild(exercise);
      }

      const habits = [];
      if (data.sleepHours !== '' && data.sleepHours !== undefined) habits.push(`Tidur ${data.sleepHours} jam`);
      if (data.stretchDone) habits.push('Peregangan ✓');
      if (data.healthyHabitName) habits.push(`${data.healthyHabitName}${data.healthyHabitDone ? ' ✓' : ''}`);
      else if (data.healthyHabitDone) habits.push('Kebiasaan sehat lain ✓');
      if (habits.length) {
        const healthy = document.createElement('section');
        healthy.className = 'wellness-history-section';
        const healthyTitle = document.createElement('h3');
        healthyTitle.textContent = 'Kebiasaan sehat';
        const healthyText = document.createElement('div');
        healthyText.className = 'history-entry-row';
        const healthyContent = document.createElement('span');
        healthyContent.className = 'history-entry-content';
        healthyContent.textContent = habits.join(' · ');
        healthyText.append(healthyContent, createSavedTimeEl(data.healthySavedAt));
        const habitActions = document.createElement('div');
        habitActions.className = 'admin-inline-actions admin-only-block';
        const hEditBtn = document.createElement('button');
        hEditBtn.type = 'button';
        hEditBtn.className = 'edit-btn sm';
        hEditBtn.dataset.action = 'edit';
        hEditBtn.textContent = 'Edit';
        hEditBtn.addEventListener('click', () => this.editWellnessHabits(date, data));
        const hDelBtn = document.createElement('button');
        hDelBtn.type = 'button';
        hDelBtn.className = 'danger-btn sm';
        hDelBtn.dataset.action = 'delete';
        hDelBtn.textContent = 'Hapus';
        hDelBtn.addEventListener('click', () => this.deleteWellnessHabits(date, data));
        habitActions.append(hEditBtn, hDelBtn);
        healthy.append(healthyTitle, healthyText, habitActions);
        card.appendChild(healthy);
      }
      container.appendChild(card);
    });
    document.getElementById('btnWellnessHistoryMore').classList.toggle('hidden', allDates.length <= this.wellnessHistoryLimit);
  },

  findWellnessRowId(date, jenis, sessionId = null) {
    const rows = Array.isArray(SheetsAPI.state.HidupSehatLog) ? SheetsAPI.state.HidupSehatLog : [];
    const matches = rows.filter(row =>
      normalizeDateISO(row && row.tanggal) === date && String(row && row.jenis || '') === jenis
    );
    if (jenis === 'exercise' && sessionId) {
      const exact = matches.find(row => {
        try {
          const parsed = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
          return parsed && parsed.session && String(parsed.session.id) === String(sessionId);
        } catch (_) {
          return false;
        }
      });
      return exact ? String(exact.id) : '';
    }
    if (!matches.length) return '';
    matches.sort((a, b) => Date.parse(String(b.saved_at || '')) - Date.parse(String(a.saved_at || '')));
    return String(matches[0].id || '');
  },

  editWellnessWater(date, data) {
    if (typeof window.openAdminEditModal !== 'function') return;
    window.openAdminEditModal({
      title: 'Edit Progres Air Putih',
      fields: [
        { name: 'waterMl', label: 'Air Minum (ml)', type: 'number', value: Number(data.waterMl) || 0, min: 0, max: 20000, step: 50, required: true },
        { name: 'waterTargetMl', label: 'Target Harian (ml)', type: 'number', value: Number(data.waterTargetMl) || this.state.wellness.targetMl || 2000, min: 250, max: 10000, step: 250, required: true }
      ],
      onSave: async values => {
        const savedAt = new Date().toISOString();
        const recordId = data.waterRecordId || this.findWellnessRowId(date, 'water');
        const payloadData = { waterMl: Number(values.waterMl) || 0, waterTargetMl: Number(values.waterTargetMl) || 2000 };
        if (recordId) {
          const res = await SheetsAPI.mutate('HidupSehatLog', 'update', {
            tanggal: date, jenis: 'water', data: JSON.stringify(payloadData), saved_at: savedAt
          }, recordId);
          if (!res || !res.ok) return false;
          const row = (SheetsAPI.state.HidupSehatLog || []).find(item => String(item.id) === recordId);
          if (row) { row.data = JSON.stringify(payloadData); row.saved_at = savedAt; }
          SheetsAPI.saveCache();
        }
        data.waterMl = payloadData.waterMl;
        data.waterTargetMl = payloadData.waterTargetMl;
        data.waterSavedAt = savedAt;
        this.save();
        this.renderWellness();
        showToast('Progres air putih diperbarui.');
        return true;
      }
    });
  },

  async deleteWellnessWater(date, data) {
    if (!window.confirm(`Hapus catatan air putih tanggal ${formatDateLongID(date)}?`)) return;
    const recordId = data.waterRecordId || this.findWellnessRowId(date, 'water');
    if (recordId) {
      const res = await SheetsAPI.mutate('HidupSehatLog', 'delete', {}, recordId);
      if (!res || !res.ok) return;
      SheetsAPI.state.HidupSehatLog = (SheetsAPI.state.HidupSehatLog || []).filter(item => String(item.id) !== recordId);
      SheetsAPI.saveCache();
    }
    data.waterMl = 0;
    data.waterSavedAt = '';
    data.waterRecordId = '';
    this.save();
    this.renderWellness();
    showToast('Catatan air putih dihapus.');
  },

  editWellnessExercise(date, session, index) {
    if (typeof window.openAdminEditModal !== 'function') return;
    window.openAdminEditModal({
      title: 'Edit Sesi Olahraga',
      fields: [
        { name: 'type', label: 'Jenis Olahraga', type: 'text', value: session.type || '', required: true, maxLength: 80 },
        { name: 'sets', label: 'Set', type: 'number', value: Number(session.sets) || 0, min: 0, max: 1000, required: true },
        { name: 'reps', label: 'Repetisi', type: 'number', value: Number(session.reps) || 0, min: 0, max: 10000, required: true },
        { name: 'sessionNumber', label: 'Nomor Sesi', type: 'number', value: Number(session.sessionNumber) || index + 1, min: 1, max: 100, required: true }
      ],
      onSave: async values => {
        const savedAt = new Date().toISOString();
        const updatedSession = {
          ...session,
          type: values.type,
          sets: Math.max(0, Math.floor(Number(values.sets) || 0)),
          reps: Math.max(0, Math.floor(Number(values.reps) || 0)),
          sessionNumber: Math.max(1, Math.floor(Number(values.sessionNumber) || 1)),
          savedAt
        };
        const recordId = session.recordId || this.findWellnessRowId(date, 'exercise', session.id);
        if (recordId) {
          const res = await SheetsAPI.mutate('HidupSehatLog', 'update', {
            tanggal: date, jenis: 'exercise', data: JSON.stringify({ session: updatedSession }), saved_at: savedAt
          }, recordId);
          if (!res || !res.ok) return false;
          const row = (SheetsAPI.state.HidupSehatLog || []).find(item => String(item.id) === recordId);
          if (row) { row.data = JSON.stringify({ session: updatedSession }); row.saved_at = savedAt; }
          SheetsAPI.saveCache();
        }
        const day = this.getWellnessDay(date);
        if (Array.isArray(day.exerciseSessions) && day.exerciseSessions[index]) {
          day.exerciseSessions[index] = updatedSession;
        }
        this.save();
        this.renderWellness();
        showToast('Sesi olahraga diperbarui.');
        return true;
      }
    });
  },

  async deleteWellnessExercise(date, session, index) {
    if (!window.confirm(`Hapus sesi olahraga ${session.type || ''} tanggal ${formatDateLongID(date)}?`)) return;
    const recordId = session.recordId || this.findWellnessRowId(date, 'exercise', session.id);
    if (recordId) {
      const res = await SheetsAPI.mutate('HidupSehatLog', 'delete', {}, recordId);
      if (!res || !res.ok) return;
      SheetsAPI.state.HidupSehatLog = (SheetsAPI.state.HidupSehatLog || []).filter(item => String(item.id) !== recordId);
      SheetsAPI.saveCache();
    }
    const day = this.getWellnessDay(date);
    if (Array.isArray(day.exerciseSessions)) {
      day.exerciseSessions = day.exerciseSessions.filter((item, idx) =>
        session.id ? String(item.id) !== String(session.id) : idx !== index
      );
    }
    this.save();
    this.renderWellness();
    showToast('Sesi olahraga dihapus.');
  },

  editWellnessHabits(date, data) {
    if (typeof window.openAdminEditModal !== 'function') return;
    window.openAdminEditModal({
      title: 'Edit Kebiasaan Sehat',
      fields: [
        { name: 'sleepHours', label: 'Tidur (jam)', type: 'number', value: data.sleepHours !== undefined ? data.sleepHours : '', min: 0, max: 24, step: 0.25 },
        { name: 'stretchDone', label: 'Peregangan dilakukan', type: 'checkbox', value: Boolean(data.stretchDone) },
        { name: 'healthyHabitName', label: 'Kebiasaan sehat lain', type: 'text', value: data.healthyHabitName || '', maxLength: 80 },
        { name: 'healthyHabitDone', label: 'Kebiasaan sehat lain dilakukan', type: 'checkbox', value: Boolean(data.healthyHabitDone) }
      ],
      onSave: async values => {
        const savedAt = new Date().toISOString();
        const payloadData = {
          sleepHours: values.sleepHours === '' ? '' : Number(values.sleepHours),
          stretchDone: Boolean(values.stretchDone),
          healthyHabitName: values.healthyHabitName || '',
          healthyHabitDone: Boolean(values.healthyHabitDone)
        };
        const recordId = data.healthyRecordId || this.findWellnessRowId(date, 'habits');
        if (recordId) {
          const res = await SheetsAPI.mutate('HidupSehatLog', 'update', {
            tanggal: date, jenis: 'habits', data: JSON.stringify(payloadData), saved_at: savedAt
          }, recordId);
          if (!res || !res.ok) return false;
          const row = (SheetsAPI.state.HidupSehatLog || []).find(item => String(item.id) === recordId);
          if (row) { row.data = JSON.stringify(payloadData); row.saved_at = savedAt; }
          SheetsAPI.saveCache();
        }
        data.sleepHours = payloadData.sleepHours;
        data.stretchDone = payloadData.stretchDone;
        data.healthyHabitName = payloadData.healthyHabitName;
        data.healthyHabitDone = payloadData.healthyHabitDone;
        data.healthySavedAt = savedAt;
        this.save();
        this.renderWellness();
        showToast('Kebiasaan sehat diperbarui.');
        return true;
      }
    });
  },

  async deleteWellnessHabits(date, data) {
    if (!window.confirm(`Hapus catatan kebiasaan sehat tanggal ${formatDateLongID(date)}?`)) return;
    const recordId = data.healthyRecordId || this.findWellnessRowId(date, 'habits');
    if (recordId) {
      const res = await SheetsAPI.mutate('HidupSehatLog', 'delete', {}, recordId);
      if (!res || !res.ok) return;
      SheetsAPI.state.HidupSehatLog = (SheetsAPI.state.HidupSehatLog || []).filter(item => String(item.id) !== recordId);
      SheetsAPI.saveCache();
    }
    data.sleepHours = '';
    data.stretchDone = false;
    data.healthyHabitName = '';
    data.healthyHabitDone = false;
    data.healthySavedAt = '';
    data.healthyRecordId = '';
    this.save();
    this.renderWellness();
    showToast('Catatan kebiasaan sehat dihapus.');
  },

  renderWellnessWeeklyChart() {
    const container = document.getElementById('wellnessWeeklyChart');
    if (!container) return;
    container.replaceChildren();
    const today = getTodayISO();
    const dates = Array.from({ length: 7 }, (_, index) => this.addDays(today, index - 6));
    dates.forEach(date => {
      const data = this.state.wellness.days[date] || {};
      const water = Math.max(0, Number(data.waterMl) || 0);
      const sleep = Math.max(0, Math.min(24, Number(data.sleepHours) || 0));
      const day = document.createElement('div');
      day.className = 'weekly-day';
      day.setAttribute('role', 'listitem');
      day.setAttribute('aria-label', `${formatDateLongID(date)}: air ${water} ml, tidur ${sleep} jam`);
      const bars = document.createElement('div');
      bars.className = 'weekly-bars';
      const waterBar = document.createElement('span');
      waterBar.className = 'weekly-bar';
      waterBar.style.height = `${Math.min(100, Math.round(water / 3000 * 100))}%`;
      waterBar.title = `Air: ${water} ml`;
      waterBar.setAttribute('aria-label', `Air ${water} mililiter`);
      const sleepBar = document.createElement('span');
      sleepBar.className = 'weekly-bar sleep';
      sleepBar.style.height = `${Math.min(100, Math.round(sleep / 12 * 100))}%`;
      sleepBar.title = `Tidur: ${sleep} jam`;
      sleepBar.setAttribute('aria-label', `Tidur ${sleep} jam`);
      bars.append(waterBar, sleepBar);
      const label = document.createElement('span');
      label.className = 'weekly-day-label';
      label.textContent = new Intl.DateTimeFormat('id-ID', { weekday: 'short' })
        .format(new Date(`${date}T12:00:00`));
      day.append(bars, label);
      container.appendChild(day);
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
