const TrackerKeuanganModule = {
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  selectedDate: getTodayISO(),
  habitSelectedDate: getTodayISO(),
  habitSelectedMonth: getCurrentMonthISO(),
  homeHabitMonth: getCurrentMonthISO(),
  homeHabitWeek: 'ALL',
  habitSearchQuery: '',
  habitSelectedId: '',
  habitSearchDropdownOpen: false,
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
    const homeHabitMonthPicker = document.getElementById('homeHabitMonthPicker');
    if (homeHabitMonthPicker) {
      homeHabitMonthPicker.value = this.homeHabitMonth;
      homeHabitMonthPicker.addEventListener('change', () => {
        this.homeHabitMonth = /^\d{4}-\d{2}$/.test(homeHabitMonthPicker.value)
          ? homeHabitMonthPicker.value
          : getCurrentMonthISO();
        this.homeHabitWeek = 'ALL';
        const weekSelect = document.getElementById('homeHabitWeekFilter');
        if (weekSelect) weekSelect.value = 'ALL';
        this.renderHomeHabitMonthlyGrid();
      });
    }
    const homeHabitWeekFilter = document.getElementById('homeHabitWeekFilter');
    if (homeHabitWeekFilter) {
      homeHabitWeekFilter.value = this.homeHabitWeek;
      homeHabitWeekFilter.addEventListener('change', () => {
        this.homeHabitWeek = homeHabitWeekFilter.value || 'ALL';
        this.renderHomeHabitMonthlyGrid();
      });
    }
    this.bindHabitSearchDropdown();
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
      this.homeHabitMonth = this.habitSelectedMonth;
      const homePicker = document.getElementById('homeHabitMonthPicker');
      if (homePicker) homePicker.value = this.homeHabitMonth;
      this.renderHabitMonthlyRecap();
      this.renderHomeHabitMonthlyGrid();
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
    this.renderHomeHabitMonthlyGrid();
    this.renderTargets();
    this.renderFinance();
    this.renderNotesAndLinks();
    window.updateAdminUiState?.();
  },

  bindHabitSearchDropdown() {
    const input = document.getElementById('habitSearchInput');
    const clearBtn = document.getElementById('btnClearHabitFilter');
    if (!input) return;
    input.addEventListener('focus', () => {
      this.habitSearchDropdownOpen = true;
      this.renderHabitSearchDropdown();
    });
    input.addEventListener('click', () => {
      if (this.habitSearchDropdownOpen) return;
      this.habitSearchDropdownOpen = true;
      this.renderHabitSearchDropdown();
    });
    input.addEventListener('input', () => {
      this.habitSearchQuery = input.value;
      this.habitSelectedId = '';
      this.habitSearchDropdownOpen = true;
      this.renderHabits();
    });
    clearBtn?.addEventListener('click', () => {
      this.habitSearchQuery = '';
      this.habitSelectedId = '';
      input.value = '';
      this.closeHabitSearchDropdown();
      this.renderHabits();
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.habit-search-control')) this.closeHabitSearchDropdown();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.habitSearchDropdownOpen) {
        event.preventDefault();
        this.closeHabitSearchDropdown();
      }
    });
  },

  closeHabitSearchDropdown() {
    this.habitSearchDropdownOpen = false;
    const dropdown = document.getElementById('habitSearchDropdown');
    const input = document.getElementById('habitSearchInput');
    dropdown?.classList.add('hidden');
    input?.setAttribute('aria-expanded', 'false');
  },

  getFilteredHabits(habits = SheetsAPI.state.Habit || []) {
    if (this.habitSelectedId) {
      const match = habits.filter(h => String(h.id) === String(this.habitSelectedId));
      if (match.length) return match;
    }
    const keyword = String(this.habitSearchQuery || '').trim().toLocaleLowerCase();
    if (!keyword) return habits;
    return habits.filter(h =>
      [h.nama_habit, h.catatan_admin].some(val =>
        String(val || '').toLocaleLowerCase().includes(keyword)
      )
    );
  },

  renderHabitSearchDropdown() {
    const dropdown = document.getElementById('habitSearchDropdown');
    const input = document.getElementById('habitSearchInput');
    const clearBtn = document.getElementById('btnClearHabitFilter');
    if (!dropdown || !input) return;
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !this.habitSelectedId && !String(this.habitSearchQuery || '').trim());
    }
    dropdown.replaceChildren();
    if (!this.habitSearchDropdownOpen) {
      dropdown.classList.add('hidden');
      input.setAttribute('aria-expanded', 'false');
      return;
    }
    const habits = SheetsAPI.state.Habit || [];
    const keyword = String(this.habitSearchQuery || '').trim().toLocaleLowerCase();
    const matched = keyword
      ? habits.filter(h =>
          [h.nama_habit, h.catatan_admin].some(val =>
            String(val || '').toLocaleLowerCase().includes(keyword)
          )
        )
      : habits;

    dropdown.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');

    if (!matched.length) {
      const empty = document.createElement('p');
      empty.className = 'doa-search-empty';
      empty.textContent = 'Tidak ada habit yang cocok.';
      dropdown.appendChild(empty);
      return;
    }

    const allOption = document.createElement('button');
    allOption.type = 'button';
    allOption.className = 'doa-search-option habit-search-option';
    allOption.setAttribute('role', 'option');
    allOption.setAttribute('aria-selected', String(!this.habitSelectedId));
    const allTitle = document.createElement('span');
    allTitle.className = 'doa-search-option-title';
    allTitle.textContent = `Semua habit (${habits.length})`;
    allOption.appendChild(allTitle);
    allOption.addEventListener('click', () => {
      this.habitSelectedId = '';
      this.habitSearchQuery = '';
      input.value = '';
      this.closeHabitSearchDropdown();
      this.renderHabits();
    });
    dropdown.appendChild(allOption);

    matched.forEach(habit => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'doa-search-option habit-search-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(String(this.habitSelectedId) === String(habit.id)));

      const body = document.createElement('div');
      body.className = 'habit-search-option-body';
      const title = document.createElement('span');
      title.className = 'doa-search-option-title habit-search-option-name';
      title.textContent = habit.nama_habit || 'Kegiatan';
      body.appendChild(title);
      if (habit.catatan_admin) {
        const guide = document.createElement('span');
        guide.className = 'habit-search-option-guide';
        guide.textContent = `Panduan: ${habit.catatan_admin}`;
        body.appendChild(guide);
      }
      option.appendChild(body);
      option.addEventListener('click', () => {
        this.habitSelectedId = String(habit.id);
        this.habitSearchQuery = habit.nama_habit || '';
        input.value = habit.nama_habit || '';
        this.closeHabitSearchDropdown();
        this.renderHabits();
      });
      dropdown.appendChild(option);
    });
  },

  renderHomeHabitMonthlyGrid() {
    const container = document.getElementById('homeHabitHorizontalGrid');
    const monthLabelEl = document.getElementById('homeHabitMonthLabel');
    const monthPicker = document.getElementById('homeHabitMonthPicker');
    const weekSelect = document.getElementById('homeHabitWeekFilter');
    if (!container) return;

    const monthStr = this.homeHabitMonth || this.habitSelectedMonth || getCurrentMonthISO();
    if (monthPicker && monthPicker.value !== monthStr) monthPicker.value = monthStr;
    const [yStr, mStr] = monthStr.split('-');
    const yearNum = Number(yStr) || new Date().getFullYear();
    const monthNum = Number(mStr) || (new Date().getMonth() + 1);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const today = getTodayISO();
    const weekFilter = this.homeHabitWeek || 'ALL';
    if (weekSelect) {
      const hasWeek5 = daysInMonth > 28;
      const week5Opt = Array.from(weekSelect.options).find(o => o.value === '5');
      if (week5Opt) week5Opt.disabled = !hasWeek5;
      if (weekFilter === '5' && !hasWeek5) this.homeHabitWeek = 'ALL';
      weekSelect.value = this.homeHabitWeek;
    }
    const activeWeek = this.homeHabitWeek || 'ALL';
    let rangeStart = 1;
    let rangeEnd = daysInMonth;
    if (activeWeek !== 'ALL') {
      const w = Number(activeWeek);
      if (w >= 1 && w <= 5) {
        rangeStart = (w - 1) * 7 + 1;
        rangeEnd = Math.min(daysInMonth, w * 7);
      }
    }

    const monthLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric'
    }).format(new Date(yearNum, monthNum - 1, 1));
    if (monthLabelEl) {
      monthLabelEl.textContent = activeWeek === 'ALL'
        ? `${monthLabel} · Semua pekan`
        : `${monthLabel} · Pekan ${activeWeek} (tgl ${rangeStart}–${rangeEnd})`;
    }

    const habits = SheetsAPI.state.Habit || [];
    container.replaceChildren();
    if (!habits.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'Belum ada kegiatan habit. Tambahkan di menu Habit pada tab Tracker.';
      container.appendChild(empty);
      return;
    }

    habits.forEach(habit => {
      const habitRow = document.createElement('article');
      habitRow.className = 'home-habit-item';

      // Baris 1: Nama habit + panduan
      const infoRow = document.createElement('div');
      infoRow.className = 'home-habit-info-row';
      const title = document.createElement('strong');
      title.className = 'home-habit-name';
      title.textContent = habit.nama_habit || 'Kegiatan';
      infoRow.appendChild(title);
      if (habit.catatan_admin) {
        const guide = document.createElement('span');
        guide.className = 'home-habit-guide';
        guide.textContent = habit.catatan_admin;
        infoRow.appendChild(guide);
      }

      // Hitung status harian, streak berjalan, streak hangus, total bulan, dan streak tertinggi
      const dayStates = [];
      let totalDone = 0;
      let runningStreak = 0;
      let bestStreak = 0;
      let lastBrokenStreak = 0;

      for (let day = 1; day <= daysInMonth; day += 1) {
        const dateISO = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const log = this.findHabitLog(habit.id, dateISO);
        const isDone = Boolean(log && log.status === 'done');
        const isFuture = dateISO > today;
        let brokenAfter = 0;

        if (isDone) {
          runningStreak += 1;
          totalDone += 1;
          if (runningStreak > bestStreak) bestStreak = runningStreak;
        } else {
          if (runningStreak > 0 && !isFuture) {
            brokenAfter = runningStreak;
            lastBrokenStreak = runningStreak;
          }
          runningStreak = 0;
        }

        dayStates.push({
          day,
          dateISO,
          isDone,
          isFuture,
          isToday: dateISO === today,
          streakCount: runningStreak,
          brokenAfter
        });
      }

      const activeStreak = this.getHabitStreak(habit.id, today);

      // Baris 2: Garis horizontal (scrollable) + kolom kanan ringkasan
      const trackRow = document.createElement('div');
      trackRow.className = 'home-habit-track-row';

      const isWeekView = activeWeek !== 'ALL';
      const scroller = document.createElement('div');
      scroller.className = `home-habit-scroller${isWeekView ? ' is-week-view' : ''}`;
      scroller.setAttribute('role', 'list');
      scroller.setAttribute(
        'aria-label',
        isWeekView
          ? `Progres harian ${habit.nama_habit || 'habit'} bulan ${monthLabel} pekan ${activeWeek}`
          : `Progres harian ${habit.nama_habit || 'habit'} bulan ${monthLabel}`
      );

      const visibleDayStates = isWeekView
        ? dayStates.filter(cell => cell.day >= rangeStart && cell.day <= rangeEnd)
        : dayStates;

      const strip = document.createElement('div');
      strip.className = `home-habit-days-strip${isWeekView ? ' is-week-view' : ''}`;
      strip.style.setProperty('--visible-days', String(visibleDayStates.length || 1));

      visibleDayStates.forEach(cell => {
        const node = document.createElement('div');
        node.className = 'habit-day-node';
        node.setAttribute('role', 'listitem');
        if (cell.isDone) node.classList.add('is-done');
        if (cell.isToday) node.classList.add('is-today');
        if (cell.isFuture) node.classList.add('is-future');

        const line = document.createElement('div');
        line.className = 'habit-streak-line';
        if (cell.isDone) {
          line.classList.add('is-burning');
          line.style.setProperty('--streak-intensity', String(Math.min(1, 0.35 + cell.streakCount * 0.1)));
          line.title = `${formatDateLongID(cell.dateISO)} · Selesai (streak ke-${cell.streakCount})`;
        } else if (!cell.isFuture) {
          line.classList.add('is-burnt');
          line.title = cell.brokenAfter
            ? `${formatDateLongID(cell.dateISO)} · Hangus (${cell.brokenAfter}x streak)`
            : `${formatDateLongID(cell.dateISO)} · Belum selesai`;
        } else {
          line.classList.add('is-upcoming');
        }

        const badgeWrap = document.createElement('div');
        badgeWrap.className = 'habit-day-marker';
        if (cell.isDone) {
          const flame = document.createElement('span');
          flame.className = 'habit-mini-flame';
          flame.setAttribute('aria-hidden', 'true');
          flame.textContent = '🔥';
          badgeWrap.appendChild(flame);
        } else if (cell.brokenAfter > 0) {
          const ash = document.createElement('span');
          ash.className = 'habit-burnt-tag';
          ash.textContent = `${cell.brokenAfter}x`;
          ash.title = `Streak hangus setelah ${cell.brokenAfter} kali`;
          badgeWrap.appendChild(ash);
        } else {
          const dot = document.createElement('span');
          dot.className = 'habit-day-dot';
          badgeWrap.appendChild(dot);
        }

        const dayNum = document.createElement('span');
        dayNum.className = 'habit-day-num';
        dayNum.textContent = String(cell.day);

        node.append(badgeWrap, line, dayNum);
        strip.appendChild(node);
      });

      scroller.appendChild(strip);

      // Kolom kanan (sticky): Total bulan + badge animasi Streak tertinggi X hari
      const summaryCol = document.createElement('div');
      summaryCol.className = 'home-habit-summary-col';

      const totalBox = document.createElement('div');
      totalBox.className = 'home-habit-total';
      const totalValue = document.createElement('strong');
      totalValue.textContent = `${totalDone}/${daysInMonth}`;
      const totalLabel = document.createElement('span');
      totalLabel.textContent = 'total bulan';
      totalBox.append(totalValue, totalLabel);

      const bestBadge = document.createElement('span');
      bestBadge.className = `home-habit-best-badge ${bestStreak > 0 ? 'has-streak' : 'is-burnt'}`;
      if (bestStreak > 0) {
        bestBadge.textContent = `🔥 Streak tertinggi ${bestStreak} hari`;
      } else {
        bestBadge.textContent = lastBrokenStreak > 0
          ? `Hangus · ${lastBrokenStreak}x streak`
          : 'Streak 0 hari';
      }

      const statusNote = document.createElement('span');
      statusNote.className = 'home-habit-status-note';
      if (activeStreak > 0) {
        statusNote.classList.add('is-active');
        statusNote.textContent = `🔥 ${activeStreak}x berjalan`;
      } else {
        statusNote.classList.add('is-burnt');
        statusNote.textContent = lastBrokenStreak > 0
          ? `Hangus · ${lastBrokenStreak}x streak`
          : 'Belum ada streak';
      }

      summaryCol.append(totalBox, statusNote, bestBadge);
      trackRow.append(scroller, summaryCol);
      habitRow.append(infoRow, trackRow);
      container.appendChild(habitRow);

      // Scroll otomatis ke dekat hari ini hanya saat menampilkan semua pekan bulan berjalan
      const todayIndex = Math.max(0, Number(today.slice(8, 10)) - 1);
      if (activeWeek === 'ALL' && monthStr === getCurrentMonthISO() && todayIndex > 4) {
        window.requestAnimationFrame(() => {
          scroller.scrollLeft = Math.max(0, (todayIndex - 4) * 32);
        });
      } else {
        scroller.scrollLeft = 0;
      }
    });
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
      listEl.appendChild(this.createSimpleCard(item.judul, item.catatan, 'Kalender', item.id, () => {
        if (typeof window.openAdminEditModal !== 'function') return;
        window.openAdminEditModal({
          title: 'Edit Agenda Kalender',
          fields: [
            { name: 'tanggal', label: 'Tanggal', type: 'date', value: normalizeDateISO(item.tanggal) || this.selectedDate, required: true },
            { name: 'judul', label: 'Judul Agenda', type: 'text', value: item.judul || '', required: true, maxLength: 160 },
            { name: 'catatan', label: 'Detail / Catatan', type: 'textarea', value: item.catatan || '', rows: 3, required: true }
          ],
          onSave: async values => {
            const res = await SheetsAPI.mutate('Kalender', 'update', {
              tanggal: normalizeDateISO(values.tanggal),
              judul: values.judul,
              catatan: values.catatan,
              tag: item.tag || 'agenda'
            }, item.id);
            if (!res || !res.ok) return false;
            await this.refresh();
            showToast('Agenda kalender diperbarui.');
            return true;
          }
        });
      }));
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
    this.renderHabitSearchDropdown();
    if (!habits.length) {
      container.innerHTML = '<p class="empty-state">Belum ada kegiatan habit untuk ditampilkan.</p>';
      return;
    }

    const visibleHabits = this.getFilteredHabits(habits);
    if (!visibleHabits.length) {
      container.innerHTML = '<p class="empty-state">Tidak ada habit yang cocok dengan pencarian.</p>';
      return;
    }

    visibleHabits.forEach(habit => {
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
        id: l.id,
        habit_id: l.habit_id,
        tanggal: d,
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

        const rightWrap = document.createElement('div');
        rightWrap.className = 'history-entry-right';

        if (entry.savedAt) {
          const savedTime = document.createElement('time');
          savedTime.className = 'history-saved-time';
          const formatted = this.formatSavedTime(entry.savedAt);
          const timestamp = Date.parse(String(entry.savedAt || ''));
          savedTime.textContent = Number.isNaN(timestamp) ? formatted : `Pukul ${formatted}`;
          if (!Number.isNaN(timestamp)) savedTime.dateTime = new Date(timestamp).toISOString();
          rightWrap.appendChild(savedTime);
        }

        if (entry.id) {
          const adminActions = document.createElement('div');
          adminActions.className = 'admin-inline-actions admin-only-block';
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'edit-btn sm';
          editBtn.dataset.action = 'edit';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', () => {
            if (typeof window.openAdminEditModal !== 'function') return;
            window.openAdminEditModal({
              title: `Edit Log Habit: ${entry.nama}`,
              fields: [
                { name: 'tanggal', label: 'Tanggal', type: 'date', value: entry.tanggal, required: true },
                { name: 'status', label: 'Status', type: 'select', value: entry.selesai ? 'done' : 'pending', options: [
                  { value: 'done', label: 'Selesai' },
                  { value: 'pending', label: 'Belum selesai' }
                ] },
                { name: 'catatan_viewer', label: 'Catatan Pelaksanaan', type: 'textarea', value: entry.catatan || '', rows: 2 }
              ],
              onSave: async values => {
                const res = await SheetsAPI.mutate('HabitLog', 'update', {
                  habit_id: entry.habit_id,
                  tanggal: normalizeDateISO(values.tanggal),
                  status: values.status,
                  catatan_viewer: values.catatan_viewer || '',
                  saved_at: new Date().toISOString()
                }, entry.id);
                if (!res || !res.ok) return false;
                await this.refresh();
                showToast('Riwayat habit diperbarui.');
                return true;
              }
            });
          });
          const delBtn = this.createDeleteBtn('HabitLog', entry.id, `riwayat habit ${entry.nama}`);
          delBtn.classList.add('sm');
          adminActions.append(editBtn, delBtn);
          rightWrap.appendChild(adminActions);
        }

        p.appendChild(rightWrap);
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
    const compareNearestDate = (a, b) => {
      const dateA = normalizeDateISO(a.tenggat);
      const dateB = normalizeDateISO(b.tenggat);
      if (!dateA && !dateB) return String(a.judul || '').localeCompare(String(b.judul || ''));
      if (!dateA) return 1;
      if (!dateB) return -1;
      const toMs = iso => {
        const [y, m, d] = iso.split('-').map(Number);
        return new Date(y, m - 1, d).getTime();
      };
      const todayMs = toMs(today);
      const diffA = toMs(dateA) - todayMs;
      const diffB = toMs(dateB) - todayMs;
      const absA = Math.abs(diffA);
      const absB = Math.abs(diffB);
      if (absA !== absB) return absA - absB;
      if ((diffA >= 0) !== (diffB >= 0)) return diffA >= 0 ? -1 : 1;
      return dateA.localeCompare(dateB) || String(a.judul || '').localeCompare(String(b.judul || ''));
    };

    const filteredTargets = activeTargets
      .filter(target => {
        const deadline = normalizeDateISO(target.tenggat);
        if (this.targetHomeFilter === 'upcoming') return !deadline || deadline >= today;
        if (this.targetHomeFilter === 'overdue') return deadline && deadline < today;
        return true;
      })
      .sort(compareNearestDate);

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
    const trackerTargets = targets
      .filter(target => {
        const completed = this.isTargetCompleted(target);
        if (selectedView === 'completed') return completed;
        if (completed) return false;
        if (selectedView === 'overdue') {
          const deadline = normalizeDateISO(target.tenggat);
          return deadline && deadline < today;
        }
        const deadline = normalizeDateISO(target.tenggat);
        return !deadline || deadline >= today;
      })
      .sort(compareNearestDate);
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
        target.id,
        () => {
          if (typeof window.openAdminEditModal !== 'function') return;
          window.openAdminEditModal({
            title: 'Edit Target',
            fields: [
              { name: 'judul', label: 'Nama Target', type: 'text', value: target.judul || '', required: true, maxLength: 160 },
              { name: 'tenggat', label: 'Tanggal Target', type: 'date', value: normalizeDateISO(target.tenggat) || '', required: false },
              { name: 'status', label: 'Status', type: 'select', value: completed ? 'Selesai' : 'Aktif', options: ['Aktif', 'Selesai'] }
            ],
            onSave: async values => {
              const res = await SheetsAPI.mutate('Target', 'update', {
                judul: values.judul,
                tenggat: normalizeDateISO(values.tenggat),
                status: values.status
              }, target.id);
              if (!res || !res.ok) return false;
              await this.refresh();
              showToast('Target berhasil diperbarui.');
              return true;
            }
          });
        }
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
        r.id,
        () => {
          if (typeof window.openAdminEditModal !== 'function') return;
          window.openAdminEditModal({
            title: 'Edit Transaksi Keuangan',
            fields: [
              { name: 'tanggal', label: 'Tanggal', type: 'date', value: normalizeDateISO(r.tanggal) || getTodayISO(), required: true },
              { name: 'jenis', label: 'Jenis', type: 'select', value: r.jenis || 'keluar', options: [
                { value: 'keluar', label: 'Pengeluaran (-)' },
                { value: 'masuk', label: 'Pemasukan (+)' },
                { value: 'piutang', label: 'Piutang / Titipan' }
              ] },
              { name: 'kategori', label: 'Kategori', type: 'text', value: r.kategori || '', required: true, maxLength: 80 },
              { name: 'nominal', label: 'Nominal (Rp)', type: 'number', value: Number(r.nominal) || 1, min: 1, step: 'any', required: true },
              { name: 'metode', label: 'Metode Pembayaran', type: 'select', value: method || 'Cash', options: ['Cash', 'QRIS', 'TF'] },
              { name: 'keterangan', label: 'Keterangan', type: 'text', value: note || '' }
            ],
            onSave: async values => {
              const res = await SheetsAPI.mutate('Keuangan', 'update', {
                tanggal: normalizeDateISO(values.tanggal),
                jenis: values.jenis,
                kategori: values.kategori,
                nominal: Number(values.nominal) || 0,
                metode: values.metode,
                keterangan: values.keterangan || ''
              }, r.id);
              if (!res || !res.ok) return false;
              await this.refresh();
              showToast('Transaksi berhasil diperbarui.');
              return true;
            }
          });
        }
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
      notes.forEach(n => noteBox.appendChild(this.createSimpleCard(n.judul, n.isi, 'Catatan', n.id, () => {
        if (typeof window.openAdminEditModal !== 'function') return;
        window.openAdminEditModal({
          title: 'Edit Catatan',
          fields: [
            { name: 'judul', label: 'Judul', type: 'text', value: n.judul || '', required: true, maxLength: 160 },
            { name: 'isi', label: 'Isi Catatan', type: 'textarea', value: n.isi || '', rows: 3, required: true }
          ],
          onSave: async values => {
            const res = await SheetsAPI.mutate('Catatan', 'update', {
              tipe: 'note',
              judul: values.judul,
              isi: values.isi
            }, n.id);
            if (!res || !res.ok) return false;
            await this.refresh();
            showToast('Catatan diperbarui.');
            return true;
          }
        });
      })));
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

        const actions = document.createElement('div');
        actions.className = 'admin-inline-actions admin-only-block';
        const editBtn = this.createEditBtn(() => {
          if (typeof window.openAdminEditModal !== 'function') return;
          window.openAdminEditModal({
            title: 'Edit Pintasan Tautan',
            fields: [
              { name: 'judul', label: 'Judul Tautan', type: 'text', value: l.judul || '', required: true, maxLength: 160 },
              { name: 'isi', label: 'URL (https://...)', type: 'text', value: l.isi || '', required: true }
            ],
            onSave: async values => {
              let safeUrl = String(values.isi || '').trim();
              if (safeUrl && !/^https?:\/\//i.test(safeUrl)) safeUrl = `https://${safeUrl}`;
              const res = await SheetsAPI.mutate('Catatan', 'update', {
                tipe: 'link',
                judul: values.judul,
                isi: safeUrl
              }, l.id);
              if (!res || !res.ok) return false;
              await this.refresh();
              showToast('Tautan diperbarui.');
              return true;
            }
          });
        });
        actions.append(editBtn, this.createDeleteBtn('Catatan', l.id, l.judul));
        top.append(a, actions);
        card.appendChild(top);
        linkBox.appendChild(card);
      });
    }
  },

  createSimpleCard(titleText, subText, sheetName, id, onEdit = null) {
    const card = document.createElement('article');
    card.className = 'card';
    const top = document.createElement('div');
    top.className = 'card-header';
    const strong = document.createElement('strong');
    strong.textContent = titleText;
    const actions = document.createElement('div');
    actions.className = 'admin-inline-actions admin-only-block';
    if (typeof onEdit === 'function') actions.appendChild(this.createEditBtn(onEdit));
    actions.appendChild(this.createDeleteBtn(sheetName, id, titleText));
    top.append(strong, actions);

    const p = document.createElement('p');
    p.className = 'card-sub';
    p.textContent = subText;
    card.append(top, p);
    return card;
  },

  createEditBtn(onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'edit-btn sm';
    btn.dataset.action = 'edit';
    btn.textContent = 'Edit';
    btn.addEventListener('click', onClick);
    return btn;
  },

  createDeleteBtn(sheetName, id, label = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danger-btn';
    btn.dataset.action = 'delete';
    btn.textContent = 'Hapus';
    btn.addEventListener('click', async () => {
      const promptMsg = label ? `Hapus "${label}"?` : 'Hapus data ini?';
      if (!window.confirm(promptMsg)) return;
      const res = await SheetsAPI.mutate(sheetName, 'delete', {}, id);
      if (res.ok) await this.refresh();
    });
    return btn;
  }
};
