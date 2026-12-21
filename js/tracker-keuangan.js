const TrackerKeuanganModule = {
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  selectedDate: getTodayISO(),
  habitSelectedDate: getTodayISO(),
  habitSelectedMonth: getCurrentMonthISO(),
  financeSelectedMonth: getCurrentMonthISO(),
  financeVisibleCount: 20,
  financeCashflowWeek: Math.ceil(new Date().getDate() / 7),
  targetHomeFilter: 'active',
  trackerTargetFilter: 'active',
  editingHabitId: null,

  init() {
    document.getElementById('finTanggal').value = getTodayISO();
    document.getElementById('selectedDateLabel').textContent = formatDateLongID(this.selectedDate);
    document.getElementById('habitDatePicker').value = this.habitSelectedDate;
    document.getElementById('habitMonthPicker').value = this.habitSelectedMonth;
    const financeMonthPicker = document.getElementById('financeMonthPicker');
    financeMonthPicker.value = this.financeSelectedMonth;
    financeMonthPicker.addEventListener('change', () => {
      this.financeSelectedMonth = /^\d{4}-\d{2}$/.test(financeMonthPicker.value)
        ? financeMonthPicker.value
        : getCurrentMonthISO();
      this.financeVisibleCount = 20;
      this.financeCashflowWeek = 1;
      this.renderFinance();
    });
    document.getElementById('financeCashflowWeekFilter').addEventListener('change', event => {
      this.financeCashflowWeek = Number(event.target.value) || 1;
      this.renderFinance();
    });
    document.getElementById('btnFinanceLoadMore').addEventListener('click', () => {
      this.financeVisibleCount += 20;
      this.renderFinance();
    });
    document.getElementById('btnExportFinanceCsv').addEventListener('click', () => this.exportFinanceCsv());
    document.querySelectorAll('[data-target-home-filter]').forEach(button => {
      button.addEventListener('click', () => {
        this.targetHomeFilter = button.dataset.targetHomeFilter;
        this.renderTargets();
      });
    });
    document.querySelectorAll('[data-target-view-filter]').forEach(button => {
      button.addEventListener('click', () => {
        this.trackerTargetFilter = button.dataset.targetViewFilter;
        this.renderTargets();
      });
    });

    // Navigasi Kalender
    document.getElementById('calPrevMonth').addEventListener('click', () => {
      this.currentMonth--;
      if (this.currentMonth < 0) { this.currentMonth = 11; this.currentYear--; }
      this.renderCalendar();
    });
    document.getElementById('calNextMonth').addEventListener('click', () => {
      this.currentMonth++;
      if (this.currentMonth > 11) { this.currentMonth = 0; this.currentYear++; }
      this.renderCalendar();
    });

    document.getElementById('formKalender').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Kalender', 'create', {
        tanggal: this.selectedDate,
        judul: document.getElementById('calJudul').value,
        catatan: document.getElementById('calCatatan').value,
        tag: 'agenda'
      });
      if (res.ok) {
        e.target.reset();
        await this.refresh();
      }
    });

    // Habit Master (Admin: Tambah & Edit)
    document.getElementById('formHabitMaster').addEventListener('submit', async (e) => {
      e.preventDefault();
      const namaHabit = document.getElementById('habitNameInput').value.trim();
      const catatanAdmin = document.getElementById('habitAdminNoteInput').value.trim();
      if (!namaHabit) return;

      let res;
      if (this.editingHabitId) {
        res = await SheetsAPI.mutate('Habit', 'update', {
          nama_habit: namaHabit,
          catatan_admin: catatanAdmin
        }, this.editingHabitId);
      } else {
        res = await SheetsAPI.mutate('Habit', 'create', {
          nama_habit: namaHabit,
          catatan_admin: catatanAdmin
        });
      }

      if (res && res.ok) {
        this.resetHabitMasterForm();
        await this.refresh();
      }
    });

    document.getElementById('btnCancelEditHabit').addEventListener('click', () => {
      this.resetHabitMasterForm();
    });

    // Habit Viewer: Tanggal & Bulan Rekap
    document.getElementById('habitDatePicker').addEventListener('change', (e) => {
      this.habitSelectedDate = normalizeDateISO(e.target.value) || getTodayISO();
      this.renderHabits();
    });

    document.getElementById('habitMonthPicker').addEventListener('change', (e) => {
      this.habitSelectedMonth = e.target.value || getCurrentMonthISO();
      this.renderHabitMonthlyRecap();
    });

    // Target (Nama Target & Tanggal)
    document.getElementById('formTarget').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Target', 'create', {
        judul: document.getElementById('targetJudul').value.trim(),
        kategori: 'Umum',
        progres: 0,
        status: 'Aktif',
        tenggat: normalizeDateISO(document.getElementById('targetTenggat').value)
      });
      if (res.ok) {
        e.target.reset();
        await this.refresh();
      }
    });

    // Keuangan (Metode Cash / QRIS / TF)
    document.getElementById('formKeuangan').addEventListener('submit', async (e) => {
      e.preventDefault();
      const metode = document.getElementById('finMetode').value || 'Cash';
      const noteTambahan = document.getElementById('finKeterangan').value.trim();

      const res = await SheetsAPI.mutate('Keuangan', 'create', {
        tanggal: normalizeDateISO(document.getElementById('finTanggal').value),
        jenis: document.getElementById('finJenis').value,
        kategori: document.getElementById('finKategori').value.trim(),
        nominal: Number(document.getElementById('finNominal').value) || 0,
        keterangan: noteTambahan,
        metode
      });
      if (res.ok) {
        e.target.reset();
        document.getElementById('finTanggal').value = getTodayISO();
        document.getElementById('finMetode').value = 'Cash';
        await this.refresh();
      }
    });

    // Catatan (Quick Note & Link saja)
    document.getElementById('formCatatan').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Catatan', 'create', {
        tipe: document.getElementById('noteTipe').value,
        judul: document.getElementById('noteJudul').value.trim(),
        isi: document.getElementById('noteIsi').value.trim(),
        status: 'aktif'
      });
      if (res.ok) {
        e.target.reset();
        await this.refresh();
      }
    });
  },

  getHabitStreak(habitId, throughDate) {
    let cursor = normalizeDateISO(throughDate) || getTodayISO();
    const today = getTodayISO();
    if (cursor > today) return 0;
    if (cursor === today) {
      const todayLog = this.findHabitLog(habitId, cursor);
      if (!todayLog || todayLog.status !== 'done') {
        const [year, month, day] = cursor.split('-').map(Number);
        const previous = new Date(year, month - 1, day - 1);
        cursor = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}-${String(previous.getDate()).padStart(2, '0')}`;
      }
    }
    let streak = 0;
    for (let checked = 0; checked < 3660; checked += 1) {
      const log = this.findHabitLog(habitId, cursor);
      if (!log || log.status !== 'done') break;
      streak += 1;
      const [year, month, day] = cursor.split('-').map(Number);
      const previous = new Date(year, month - 1, day - 1);
      cursor = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}-${String(previous.getDate()).padStart(2, '0')}`;
    }
    return streak;
  },

  resetHabitMasterForm() {
    this.editingHabitId = null;
    document.getElementById('formHabitMaster').reset();
    document.getElementById('habitFormTitle').textContent = 'Tambah Kegiatan Habit (Admin)';
    document.getElementById('btnSubmitHabitMaster').textContent = 'Simpan Kegiatan';
    document.getElementById('btnCancelEditHabit').classList.add('hidden');
  },

  startEditHabit(habit) {
    this.editingHabitId = habit.id;
    document.getElementById('habitNameInput').value = habit.nama_habit || '';
    document.getElementById('habitAdminNoteInput').value = habit.catatan_admin || '';
    document.getElementById('habitFormTitle').textContent = 'Edit Kegiatan Habit (Admin)';
    document.getElementById('btnSubmitHabitMaster').textContent = 'Perbarui Kegiatan';
    document.getElementById('btnCancelEditHabit').classList.remove('hidden');
    document.getElementById('habitNameInput').focus();
  },

  async refresh() {
    await SheetsAPI.syncAll();
    this.renderAll();
  },

  renderAll() {
    this.renderCalendar();
    this.renderTodayAgenda();
    this.renderHabits();
    this.renderHabitMonthlyRecap();
    this.renderTargets();
    this.renderFinance();
    this.renderNotesAndLinks();
    window.updateAdminUiState?.();
  },

  renderTodayAgenda() {
    const today = getTodayISO();
    const listEl = document.getElementById('todayAgendaList');
    const countBadge = document.getElementById('todayAgendaCount');
    const items = (SheetsAPI.state.Kalender || []).filter(
      item => normalizeDateISO(item.tanggal) === today
    );

    countBadge.textContent = `${items.length} agenda`;
    listEl.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-state-card';
      const icon = document.createElement('span');
      icon.className = 'empty-state-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '☀';
      const message = document.createElement('p');
      message.className = 'empty-state';
      message.textContent = 'Hari ini belum ada agenda. Gunakan tombol Buka kalender di bawah untuk merencanakan kegiatan.';
      empty.append(icon, message);
      listEl.appendChild(empty);
      return;
    }

    items.forEach(item => {
      const li = document.createElement('li');
      li.className = 'list-row';
      const wrap = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = item.judul || 'Agenda';
      wrap.appendChild(strong);
      if (item.catatan) {
        const sub = document.createElement('p');
        sub.className = 'card-sub';
        sub.textContent = item.catatan;
        wrap.appendChild(sub);
      }
      li.appendChild(wrap);
      listEl.appendChild(li);
    });
  },

  renderCalendar() {
    const monthNames = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    document.getElementById('calMonthLabel').textContent = `${monthNames[this.currentMonth]} ${this.currentYear}`;

    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';
    ['Min','Sen','Sel','Rab','Kam','Jum','Sab'].forEach(d => {
      const h = document.createElement('div');
      h.className = 'cal-day-head';
      h.textContent = d;
      grid.appendChild(h);
    });

    const firstDay = new Date(this.currentYear, this.currentMonth, 1).getDay();
    const daysInMonth = new Date(this.currentYear, this.currentMonth + 1, 0).getDate();
    const notes = SheetsAPI.state.Kalender || [];

    for (let i = 0; i < firstDay; i++) {
      grid.appendChild(document.createElement('div'));
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${this.currentYear}-${String(this.currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-cell';
      btn.setAttribute('aria-label', formatDateLongID(iso));
      if (iso === this.selectedDate) btn.classList.add('selected');
      if (notes.some(n => normalizeDateISO(n.tanggal) === iso)) btn.classList.add('has-note');
      const cycleMarker = PersonalTrackerModule.getCycleMarker(iso);
      if (cycleMarker) {
        btn.classList.add(cycleMarker === 'period' ? 'cycle-period' : 'cycle-estimate');
        btn.title = cycleMarker === 'period' ? 'Haid tercatat' : 'Estimasi periode';
      }
      btn.textContent = day;
      btn.addEventListener('click', () => {
        this.selectedDate = iso;
        document.getElementById('selectedDateLabel').textContent = formatDateLongID(iso);
        this.renderCalendar();
        PersonalTrackerModule.renderCycleDate(iso);
      });
      grid.appendChild(btn);
    }

    const listEl = document.getElementById('calendarNotesList');
    const filtered = notes.filter(n => normalizeDateISO(n.tanggal) === this.selectedDate);
    listEl.innerHTML = '';
    PersonalTrackerModule.renderCycleDate(this.selectedDate);
    if (!filtered.length) {
      listEl.innerHTML = '<p class="empty-state">Tidak ada agenda pada tanggal ini.</p>';
      return;
    }
    filtered.forEach(item => {
      listEl.appendChild(this.createSimpleCard(item.judul, item.catatan, 'Kalender', item.id));
    });
  },

  findHabitLog(habitId, dateISO) {
    const logs = SheetsAPI.state.HabitLog || [];
    return logs.find(
      l => String(l.habit_id).trim() === String(habitId).trim() &&
           normalizeDateISO(l.tanggal) === dateISO
    ) || null;
  },

  renderHabits() {
    const targetDate = normalizeDateISO(this.habitSelectedDate) || getTodayISO();
    const habits = SheetsAPI.state.Habit || [];
    const container = document.getElementById('habitListContainer');

    let doneCount = 0;
    habits.forEach(h => {
      const log = this.findHabitLog(h.id, targetDate);
      if (log && log.status === 'done') doneCount++;
    });

    const pct = habits.length ? Math.round((doneCount / habits.length) * 100) : 0;
    document.getElementById('habitConsistencyBadge').textContent = `${pct}% (${doneCount}/${habits.length})`;

    container.innerHTML = '';
    if (!habits.length) {
      container.innerHTML = '<p class="empty-state">Belum ada kegiatan habit untuk ditampilkan.</p>';
      return;
    }

    habits.forEach(habit => {
      const log = this.findHabitLog(habit.id, targetDate);
      const isDone = log ? log.status === 'done' : false;
      const viewerNoteText = log && log.catatan_viewer ? log.catatan_viewer : '';

      const card = document.createElement('article');
      card.className = 'card';

      const top = document.createElement('div');
      top.className = 'card-header';

      const checkLabel = document.createElement('label');
      checkLabel.style.display = 'flex';
      checkLabel.style.gap = '8px';
      checkLabel.style.alignItems = 'center';
      checkLabel.style.cursor = 'pointer';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isDone;

      const titleSpan = document.createElement('strong');
      titleSpan.textContent = habit.nama_habit || 'Kegiatan';
      checkLabel.append(cb, titleSpan);

      const adminActions = document.createElement('div');
      adminActions.style.display = 'flex';
      adminActions.style.gap = '6px';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'edit-btn';
      editBtn.dataset.action = 'edit';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => this.startEditHabit(habit));

      const delBtn = this.createDeleteBtn('Habit', habit.id);
      adminActions.append(editBtn, delBtn);

      top.appendChild(checkLabel);
      card.appendChild(top);

      if (habit.catatan_admin) {
        const adminGuide = document.createElement('p');
        adminGuide.className = 'card-sub';
        adminGuide.textContent = `Panduan: ${habit.catatan_admin}`;
        card.appendChild(adminGuide);
      }

      const statusBadge = document.createElement('span');
      statusBadge.className = 'badge';
      statusBadge.textContent = isDone
        ? `Sudah dilaksanakan (${formatDateLongID(targetDate)}${log && log.saved_at ? ` · ${this.formatSavedTime(log.saved_at)}` : ''})`
        : `Belum dilaksanakan (${formatDateLongID(targetDate)})`;
      card.appendChild(statusBadge);
      const streak = this.getHabitStreak(habit.id, targetDate);
      const streakLabel = document.createElement('p');
      streakLabel.className = 'card-sub';
      streakLabel.textContent = `Streak: ${streak} hari${streak ? ' berturut-turut' : ''}`;
      card.appendChild(streakLabel);
      card.appendChild(adminActions);

      // Catatan pelaksanaan oleh viewer (tanpa PIN admin)
      const noteRow = document.createElement('div');
      noteRow.className = 'form-row';

      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.className = 'input';
      noteInput.placeholder = 'Catatan pelaksanaan (opsional)...';
      noteInput.value = viewerNoteText;

      const saveNoteBtn = document.createElement('button');
      saveNoteBtn.type = 'button';
      saveNoteBtn.className = 'btn-secondary sm';
      saveNoteBtn.textContent = 'Simpan Catatan';

      const persistLog = async (nextStatus, nextNote) => {
        const res = await SheetsAPI.toggleHabitLog({
          habit_id: habit.id,
          tanggal: targetDate,
          status: nextStatus ? 'done' : 'pending',
          catatan_viewer: nextNote,
          saved_at: new Date().toISOString()
        });
        if (res && res.ok) {
          showToast('Status & catatan habit tersimpan');
          await this.refresh();
        }
      };

      cb.addEventListener('change', async () => {
        cb.disabled = true;
        await persistLog(cb.checked, noteInput.value.trim());
        cb.disabled = false;
      });

      saveNoteBtn.addEventListener('click', async () => {
        saveNoteBtn.disabled = true;
        await persistLog(cb.checked, noteInput.value.trim());
        saveNoteBtn.disabled = false;
      });

      noteRow.append(noteInput, saveNoteBtn);
      card.appendChild(noteRow);
      container.appendChild(card);
    });
  },

  renderHabitMonthlyRecap() {
    const monthStr = this.habitSelectedMonth || getCurrentMonthISO();
    const habits = SheetsAPI.state.Habit || [];
    const monthlyLogs = (SheetsAPI.state.HabitLog || []).filter(
      l => normalizeDateISO(l.tanggal).startsWith(monthStr)
    );
    const completedLogs = monthlyLogs.filter(l => l.status === 'done');
    const recapLogs = monthlyLogs.filter(
      l => l.status === 'done' || String(l.catatan_viewer || '').trim()
    );

    const habitMap = {};
    habits.forEach(h => {
      habitMap[String(h.id).trim()] = h.nama_habit || 'Kegiatan';
    });

    const [yStr, mStr] = monthStr.split('-');
    const yearNum = Number(yStr) || new Date().getFullYear();
    const monthNum = Number(mStr) || (new Date().getMonth() + 1);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

    const totalPossible = habits.length * daysInMonth;
    const pct = totalPossible > 0 ? Math.min(100, Math.round((completedLogs.length / totalPossible) * 100)) : 0;

    document.getElementById('habitMonthlyPctBadge').textContent = `${pct}%`;
    document.getElementById('habitMonthlyBar').style.width = `${pct}%`;
    const monthLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric'
    }).format(new Date(yearNum, monthNum - 1, 1));
    document.getElementById('habitMonthlySummary').textContent =
      `${completedLogs.length} pelaksanaan tercatat di bulan ${monthLabel} (${habits.length} habit × ${daysInMonth} hari)`;

    const groupedByDate = {};
    recapLogs.forEach(l => {
      const d = normalizeDateISO(l.tanggal);
      if (!groupedByDate[d]) groupedByDate[d] = [];
      const hName = habitMap[String(l.habit_id).trim()] || 'Kegiatan';
      groupedByDate[d].push({
        nama: hName,
        selesai: l.status === 'done',
        catatan: l.catatan_viewer ? String(l.catatan_viewer).trim() : '',
        savedAt: l.saved_at || ''
      });
    });

    const datesSorted = Object.keys(groupedByDate).sort().reverse();
    const recapContainer = document.getElementById('habitMonthlyRecapList');
    recapContainer.innerHTML = '';

    if (!datesSorted.length) {
      recapContainer.innerHTML = '<p class="empty-state">Belum ada habit yang ditandai selesai pada bulan ini.</p>';
      return;
    }

    datesSorted.forEach(dateKey => {
      const box = document.createElement('div');
      box.className = 'recap-day-card';

      const head = document.createElement('strong');
      head.style.fontSize = '0.84rem';
      const completedCount = groupedByDate[dateKey].filter(entry => entry.selesai).length;
      head.textContent = `${formatDateLongID(dateKey)} (${completedCount} habit selesai)`;
      box.appendChild(head);

      groupedByDate[dateKey].forEach(entry => {
        const p = document.createElement('div');
        p.className = 'recap-item history-entry-row';
        const content = document.createElement('span');
        content.className = 'history-entry-content';
        const statusMark = entry.selesai ? '✓' : '•';
        const statusText = entry.selesai ? 'Selesai' : 'Belum selesai';
        content.textContent = entry.catatan
          ? `${statusMark} ${entry.nama} - ${statusText} — ${entry.catatan}`
          : `${statusMark} ${entry.nama} - ${statusText}`;
        p.appendChild(content);

        if (entry.savedAt) {
          const savedTime = document.createElement('time');
          savedTime.className = 'history-saved-time';
          const formatted = this.formatSavedTime(entry.savedAt);
          const timestamp = Date.parse(String(entry.savedAt || ''));
          savedTime.textContent = Number.isNaN(timestamp) ? formatted : `Pukul ${formatted}`;
          if (!Number.isNaN(timestamp)) savedTime.dateTime = new Date(timestamp).toISOString();
          p.appendChild(savedTime);
        }
        box.appendChild(p);
      });

      recapContainer.appendChild(box);
    });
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

  renderTargets() {
    const container = document.getElementById('targetListContainer');
    const homeList = document.getElementById('todayTargetList');
    const homeCount = document.getElementById('todayTargetCount');
    const targetViewSummary = document.getElementById('targetViewSummary');
    const targets = SheetsAPI.state.Target || [];
    const activeTargets = targets.filter(target => !this.isTargetCompleted(target));
    const completedTargets = targets.filter(target => this.isTargetCompleted(target));
    const today = getTodayISO();
    const upcomingTargets = activeTargets.filter(target => {
      const deadline = normalizeDateISO(target.tenggat);
      return !deadline || deadline >= today;
    });
    const overdueTargets = activeTargets.filter(target => {
      const deadline = normalizeDateISO(target.tenggat);
      return deadline && deadline < today;
    });
    const homeFilterLabels = {
      active: `Semua aktif (${activeTargets.length})`,
      upcoming: `Mendatang (${upcomingTargets.length})`,
      overdue: `Perlu ditinjau (${overdueTargets.length})`
    };
    document.querySelectorAll('[data-target-home-filter]').forEach(button => {
      const selected = button.dataset.targetHomeFilter === this.targetHomeFilter;
      button.textContent = homeFilterLabels[button.dataset.targetHomeFilter];
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    const filteredTargets = activeTargets.filter(target => {
      const deadline = normalizeDateISO(target.tenggat);
      if (this.targetHomeFilter === 'upcoming') return !deadline || deadline >= today;
      if (this.targetHomeFilter === 'overdue') return deadline && deadline < today;
      return true;
    });

    homeCount.textContent = `${activeTargets.length} target aktif`;
    homeList.innerHTML = '';
    if (!activeTargets.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-state-card';
      const icon = document.createElement('span');
      icon.className = 'empty-state-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '◎';
      const message = document.createElement('p');
      message.className = 'empty-state';
      message.textContent = 'Belum ada target aktif. Anda dapat menambahkannya melalui menu Target di Tracker.';
      empty.append(icon, message);
      homeList.appendChild(empty);
    } else if (!filteredTargets.length) {
      homeList.innerHTML = `<li class="empty-state">${this.targetHomeFilter === 'overdue'
        ? 'Tidak ada target yang perlu ditinjau. Pertahankan progres baik Anda.'
        : 'Tidak ada target mendatang untuk saat ini.'}</li>`;
    } else {
      filteredTargets.forEach(t => {
        const li = document.createElement('li');
        li.className = 'list-row target-home-row';
        const info = document.createElement('div');
        info.className = 'target-home-info';
        const nameEl = document.createElement('strong');
        nameEl.textContent = t.judul || 'Target';
        const dateEl = document.createElement('span');
        dateEl.className = 'badge';
        const dateISO = normalizeDateISO(t.tenggat);
        dateEl.textContent = dateISO
          ? (dateISO < today ? 'Perlu ditinjau · ' : 'Tenggat · ') + formatDateLongID(dateISO)
          : 'Belum ada tenggat';
        info.append(nameEl, dateEl);
        const completeBtn = document.createElement('button');
        completeBtn.type = 'button';
        completeBtn.className = 'btn-secondary sm';
        completeBtn.textContent = 'Tandai selesai';
        completeBtn.setAttribute('aria-label', `Tandai ${t.judul || 'target'} selesai`);
        completeBtn.addEventListener('click', () => this.completeTarget(t.id));
        li.append(info, completeBtn);
        homeList.appendChild(li);
      });
    }

    const selectedView = this.trackerTargetFilter;
    document.querySelectorAll('[data-target-view-filter]').forEach(button => {
      const selected = button.dataset.targetViewFilter === selectedView;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    const trackerTargets = targets.filter(target => {
      const completed = this.isTargetCompleted(target);
      if (selectedView === 'completed') return completed;
      if (completed) return false;
      if (selectedView === 'overdue') {
        const deadline = normalizeDateISO(target.tenggat);
        return deadline && deadline < today;
      }
      const deadline = normalizeDateISO(target.tenggat);
      return !deadline || deadline >= today;
    });
    targetViewSummary.textContent =
      `${upcomingTargets.length} aktif · ${completedTargets.length} selesai · ${overdueTargets.length} perlu ditinjau`;

    container.innerHTML = '';
    if (!targets.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Belum ada target. Tambahkan target baru menggunakan formulir di atas.';
      container.appendChild(empty);
      return;
    }

    if (!trackerTargets.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = selectedView === 'completed'
        ? 'Belum ada target selesai. Setiap langkah yang tuntas akan tersimpan di sini.'
        : selectedView === 'overdue'
          ? 'Tidak ada target yang perlu ditinjau. Pertahankan progres baik Anda.'
          : overdueTargets.length
            ? 'Tidak ada target aktif dengan tenggat yang masih berjalan. Periksa kategori “Perlu ditinjau”.'
            : 'Semua target sudah selesai. Silakan buat target baru jika diperlukan.';
      container.appendChild(empty);
      return;
    }

    trackerTargets.forEach(target => {
      const completed = this.isTargetCompleted(target);
      const deadline = normalizeDateISO(target.tenggat);
      const dateStr = formatDateLongID(target.tenggat) || 'Tanpa tenggat';
      const statusLabel = completed ? 'Selesai' : deadline && deadline < today ? 'Perlu ditinjau' : 'Aktif';
      const card = this.createSimpleCard(
        target.judul || 'Target',
        `${statusLabel} · Tenggat: ${dateStr}`,
        'Target',
        target.id
      );
      if (!completed) {
        const completeBtn = document.createElement('button');
        completeBtn.type = 'button';
        completeBtn.className = 'btn-secondary sm';
        completeBtn.textContent = 'Tandai selesai';
        completeBtn.setAttribute('aria-label', `Tandai ${target.judul || 'target'} selesai`);
        completeBtn.addEventListener('click', () => this.completeTarget(target.id));
        card.querySelector('.card-header').appendChild(completeBtn);
      }
      container.appendChild(card);
    });
  },

  isTargetCompleted(target) {
    return ['selesai', 'completed', 'complete', 'done'].includes(
      String(target.status || '').trim().toLowerCase()
    );
  },

  async completeTarget(id) {
    const result = await SheetsAPI.mutate('Target', 'complete_target', {}, id);
    if (!result.ok) return;
    await this.refresh();
    if (!result.queued) showToast('Target ditandai selesai. Terima kasih sudah menuntaskan langkah ini.');
  },

  renderFinance() {
    const allRows = SheetsAPI.state.Keuangan || [];
    const month = this.financeSelectedMonth || getCurrentMonthISO();
    const rows = allRows.filter(row => normalizeDateISO(row.tanggal).slice(0, 7) === month);
    let totalIn = 0, totalOut = 0, totalPiutang = 0;
    const categories = new Map();

    rows.forEach(r => {
      const nom = Number(r.nominal) || 0;
      if (r.jenis === 'masuk') totalIn += nom;
      else if (r.jenis === 'keluar') {
        totalOut += nom;
        const category = String(r.kategori || 'Lainnya').trim() || 'Lainnya';
        categories.set(category, (categories.get(category) || 0) + nom);
      }
      else if (r.jenis === 'piutang') totalPiutang += nom;
    });

    document.getElementById('finTotalIn').textContent = formatRupiah(totalIn);
    document.getElementById('finTotalOut').textContent = formatRupiah(totalOut);
    document.getElementById('finTotalPiutang').textContent = formatRupiah(totalPiutang);

    const periodDate = new Date(`${month}-01T00:00:00`);
    const periodLabel = periodDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    document.getElementById('todayFinancePeriod').textContent = periodLabel;
    document.getElementById('todayFinanceIncome').textContent = formatRupiah(totalIn);
    document.getElementById('todayFinanceExpense').textContent = formatRupiah(totalOut);
    this.renderFinanceCategoryChart(categories, totalOut);
    this.renderFinanceCashflowChart(rows, month);

    const container = document.getElementById('financeListContainer');
    container.innerHTML = '';
    const sortedRows = [...rows].reverse();
    if (!sortedRows.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Belum ada transaksi pada periode yang dipilih.';
      container.appendChild(empty);
    }
    sortedRows.slice(0, this.financeVisibleCount).forEach(r => {
      const prefix = r.jenis === 'masuk' ? '+' : r.jenis === 'keluar' ? '-' : '•';
      const dateStr = formatDateLongID(r.tanggal) || normalizeDateISO(r.tanggal);
      const method = r.metode || this.getLegacyPaymentMethod(r.keterangan);
      const note = this.getLegacyPaymentMethod(r.keterangan)
        ? String(r.keterangan || '').replace(/^(Cash|QRIS|TF)\s*·?\s*/, '')
        : String(r.keterangan || '');
      container.appendChild(this.createSimpleCard(
        `${r.kategori} (${prefix} ${formatRupiah(r.nominal)})`,
        `${dateStr}${method ? ` · ${method}` : ''}${note ? ` · ${note}` : ''}`,
        'Keuangan',
        r.id
      ));
    });
    const loadMore = document.getElementById('btnFinanceLoadMore');
    loadMore.classList.toggle('hidden', sortedRows.length <= this.financeVisibleCount);
  },

  getLegacyPaymentMethod(note) {
    const match = String(note || '').match(/^(Cash|QRIS|TF)(?:\s*·|$)/);
    return match ? match[1] : '';
  },

  renderFinanceCategoryChart(categories, totalOut) {
    const container = document.getElementById('financeCategoryChart');
    container.replaceChildren();
    const entries = [...categories.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (!entries.length || totalOut <= 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Belum ada pengeluaran pada periode ini.';
      container.appendChild(empty);
      return;
    }
    entries.forEach(([category, amount]) => {
      const row = document.createElement('div');
      row.className = 'chart-row';
      row.setAttribute('role', 'listitem');
      const label = document.createElement('span');
      label.textContent = category;
      const track = document.createElement('div');
      track.className = 'progress-track';
      const fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = `${Math.max(2, Math.round(amount / totalOut * 100))}%`;
      track.appendChild(fill);
      const value = document.createElement('strong');
      value.textContent = `${formatRupiah(amount)} (${Math.round(amount / totalOut * 100)}%)`;
      row.append(label, track, value);
      container.appendChild(row);
    });
  },

  renderFinanceCashflowChart(rows, month) {
    const container = document.getElementById('financeCashflowChart');
    const weekFilter = document.getElementById('financeCashflowWeekFilter');
    container.replaceChildren();
    const [year, monthNumber] = month.split('-').map(Number);
    const daysInMonth = new Date(year, monthNumber, 0).getDate();
    const weekCount = Math.ceil(daysInMonth / 7);
    const selectedWeek = Math.min(Math.max(1, this.financeCashflowWeek), weekCount);
    this.financeCashflowWeek = selectedWeek;
    weekFilter.replaceChildren();
    for (let week = 1; week <= weekCount; week += 1) {
      const option = document.createElement('option');
      option.value = String(week);
      option.textContent = `Pekan ${week}`;
      weekFilter.appendChild(option);
    }
    weekFilter.value = String(selectedWeek);
    const startDay = (selectedWeek - 1) * 7 + 1;
    const endDay = Math.min(daysInMonth, startDay + 6);
    const days = Array.from({ length: endDay - startDay + 1 }, (_, index) => ({
      day: startDay + index,
      income: 0,
      expense: 0
    }));
    const dayByNumber = new Map(days.map(day => [day.day, day]));
    container.style.setProperty('--finance-cashflow-days', String(days.length));
    const periodDate = new Date(year, monthNumber - 1, 1);
    const periodLabel = periodDate.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    document.getElementById('financeCashflowPeriodSummary').textContent =
      `${periodLabel} · Pekan ${selectedWeek}, tanggal ${startDay}–${endDay}`;
    container.setAttribute('aria-label', `Tren pemasukan dan pengeluaran harian, Pekan ${selectedWeek} pada ${periodLabel}`);
    rows.forEach(row => {
      const date = normalizeDateISO(row.tanggal);
      const day = Number(date.slice(8, 10));
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth) return;
      const dailyTotal = dayByNumber.get(day);
      if (!dailyTotal) return;
      const amount = Math.max(0, Number(row.nominal) || 0);
      if (row.jenis === 'masuk') dailyTotal.income += amount;
      else if (row.jenis === 'keluar') dailyTotal.expense += amount;
    });
    const maxAmount = Math.max(1, ...days.flatMap(day => [day.income, day.expense]));
    days.forEach(day => {
      const weekday = new Date(year, monthNumber - 1, day.day).toLocaleDateString('id-ID', { weekday: 'short' });
      const item = document.createElement('div');
      item.className = 'weekly-day';
      item.setAttribute('role', 'listitem');
      item.setAttribute('aria-label', `${weekday}, ${day.day} ${periodLabel}: pemasukan ${formatRupiah(day.income)}, pengeluaran ${formatRupiah(day.expense)}`);
      const bars = document.createElement('div');
      bars.className = 'weekly-bars';
      [
        { amount: day.income, label: 'Pemasukan', className: 'weekly-bar' },
        { amount: day.expense, label: 'Pengeluaran', className: 'weekly-bar outflow' }
      ].forEach(series => {
        const bar = document.createElement('span');
        bar.className = series.className;
        bar.style.height = series.amount > 0
          ? `${Math.max(3, Math.round(series.amount / maxAmount * 100))}%`
          : '0%';
        bar.title = `${series.label}: ${formatRupiah(series.amount)}`;
        bar.setAttribute('aria-label', `${series.label} ${formatRupiah(series.amount)}`);
        bars.appendChild(bar);
      });
      const label = document.createElement('span');
      label.className = 'weekly-day-label';
      label.textContent = `${day.day} ${weekday}`;
      label.title = `${weekday}, ${day.day} ${periodLabel}`;
      item.append(bars, label);
      container.appendChild(item);
    });
  },

  exportFinanceCsv() {
    const month = this.financeSelectedMonth || getCurrentMonthISO();
    const rows = (SheetsAPI.state.Keuangan || [])
      .filter(row => normalizeDateISO(row.tanggal).slice(0, 7) === month);
    if (!rows.length) {
      showToast('Tidak ada transaksi pada periode yang dipilih.');
      return;
    }
    const protect = value => {
      let text = String(value == null ? '' : value);
      if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const lines = [
      ['Tanggal', 'Jenis', 'Kategori', 'Nominal', 'Metode', 'Keterangan'].map(protect).join(';'),
      ...rows.map(row => [
        normalizeDateISO(row.tanggal),
        row.jenis,
        row.kategori,
        Number(row.nominal) || 0,
        row.metode || this.getLegacyPaymentMethod(row.keterangan),
        this.getLegacyPaymentMethod(row.keterangan)
          ? String(row.keterangan || '').replace(/^(Cash|QRIS|TF)\s*·?\s*/, '')
          : row.keterangan
      ].map(protect).join(';'))
    ];
    const blob = new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mydaily-keuangan-${month}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  renderNotesAndLinks() {
    const items = SheetsAPI.state.Catatan || [];
    const notes = items.filter(i => i.tipe === 'note');
    const links = items.filter(i => i.tipe === 'link');

    const noteBox = document.getElementById('notesListContainer');
    noteBox.innerHTML = '';
    if (!notes.length) {
      noteBox.innerHTML = '<p class="empty-state">Belum ada catatan atau ide.</p>';
    } else {
      notes.forEach(n => noteBox.appendChild(this.createSimpleCard(n.judul, n.isi, 'Catatan', n.id)));
    }

    const linkBox = document.getElementById('linksListContainer');
    linkBox.innerHTML = '';
    if (!links.length) {
      linkBox.innerHTML = '<p class="empty-state">Belum ada pintasan tautan.</p>';
    } else {
      links.forEach(l => {
        const card = document.createElement('article');
        card.className = 'card';
        const top = document.createElement('div');
        top.className = 'card-header';

        const a = document.createElement('a');
        const safeHref = /^https?:\/\//i.test(l.isi) ? l.isi : '#';
        a.href = safeHref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = `↗ ${l.judul}`;
        a.style.fontWeight = '700';
        a.style.color = 'var(--primary)';
        a.style.textDecoration = 'none';

        top.append(a, this.createDeleteBtn('Catatan', l.id));
        card.appendChild(top);
        linkBox.appendChild(card);
      });
    }
  },

  createSimpleCard(titleText, subText, sheetName, id) {
    const card = document.createElement('article');
    card.className = 'card';
    const top = document.createElement('div');
    top.className = 'card-header';
    const strong = document.createElement('strong');
    strong.textContent = titleText;
    top.append(strong, this.createDeleteBtn(sheetName, id));

    const p = document.createElement('p');
    p.className = 'card-sub';
    p.textContent = subText;
    card.append(top, p);
    return card;
  },

  createDeleteBtn(sheetName, id) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danger-btn';
    btn.dataset.action = 'delete';
    btn.textContent = 'Hapus';
    btn.addEventListener('click', async () => {
      const res = await SheetsAPI.mutate(sheetName, 'delete', {}, id);
      if (res.ok) await this.refresh();
    });
    return btn;
  }
};
