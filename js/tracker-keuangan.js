const TrackerKeuanganModule = {
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  selectedDate: getTodayISO(),
  habitSelectedDate: getTodayISO(),
  habitSelectedMonth: getCurrentMonthISO(),
  editingHabitId: null,

  init() {
    document.getElementById('finTanggal').value = getTodayISO();
    document.getElementById('selectedDateLabel').textContent = formatDateLongID(this.selectedDate);
    document.getElementById('habitDatePicker').value = this.habitSelectedDate;
    document.getElementById('habitMonthPicker').value = this.habitSelectedMonth;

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
      const keteranganGabungan = noteTambahan ? `${metode} · ${noteTambahan}` : metode;

      const res = await SheetsAPI.mutate('Keuangan', 'create', {
        tanggal: normalizeDateISO(document.getElementById('finTanggal').value),
        jenis: document.getElementById('finJenis').value,
        kategori: document.getElementById('finKategori').value.trim(),
        nominal: Number(document.getElementById('finNominal').value) || 0,
        keterangan: keteranganGabungan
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
      listEl.innerHTML = '<li class="empty-state">Tidak ada agenda kalender hari ini.</li>';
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
        ? `Sudah dilaksanakan (${formatDateLongID(targetDate)})`
        : `Belum dilaksanakan (${formatDateLongID(targetDate)})`;
      card.appendChild(statusBadge);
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
          catatan_viewer: nextNote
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
        catatan: l.catatan_viewer ? String(l.catatan_viewer).trim() : ''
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
        const p = document.createElement('p');
        p.className = 'recap-item';
        const statusMark = entry.selesai ? '✓' : '•';
        p.textContent = entry.catatan
          ? `${statusMark} ${entry.nama} — ${entry.catatan}`
          : `${statusMark} ${entry.nama}`;
        box.appendChild(p);
      });

      recapContainer.appendChild(box);
    });
  },

  renderTargets() {
    const container = document.getElementById('targetListContainer');
    const homeList = document.getElementById('todayTargetList');
    const homeCount = document.getElementById('todayTargetCount');
    const targets = SheetsAPI.state.Target || [];
    const targetDateFormatter = new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    homeCount.textContent = `${targets.length} target`;
    homeList.innerHTML = '';
    if (!targets.length) {
      homeList.innerHTML = '<li class="empty-state">Belum ada target terdaftar.</li>';
    } else {
      targets.forEach(t => {
        const li = document.createElement('li');
        li.className = 'list-row';
        const nameEl = document.createElement('strong');
        nameEl.textContent = t.judul || 'Target';
        const dateEl = document.createElement('span');
        dateEl.className = 'badge';
        const dateISO = normalizeDateISO(t.tenggat);
        const dateParts = dateISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (dateParts) {
          const [year, month, day] = dateParts.slice(1).map(Number);
          const date = new Date(year, month - 1, day);
          const isValidDate = date.getFullYear() === year &&
            date.getMonth() === month - 1 &&
            date.getDate() === day;
          dateEl.textContent = isValidDate ? targetDateFormatter.format(date) : dateISO;
        } else {
          dateEl.textContent = dateISO || 'Tanpa tanggal';
        }
        li.append(nameEl, dateEl);
        homeList.appendChild(li);
      });
    }

    container.innerHTML = '';
    if (!targets.length) {
      container.innerHTML = '<p class="empty-state">Belum ada target terdaftar.</p>';
      return;
    }

    targets.forEach(t => {
      const dateStr = formatDateLongID(t.tenggat) || 'Tanpa tanggal';
      container.appendChild(
        this.createSimpleCard(t.judul || 'Target', `Tanggal Target: ${dateStr}`, 'Target', t.id)
      );
    });
  },

  renderFinance() {
    const rows = SheetsAPI.state.Keuangan || [];
    let totalIn = 0, totalOut = 0, totalPiutang = 0;

    rows.forEach(r => {
      const nom = Number(r.nominal) || 0;
      if (r.jenis === 'masuk') totalIn += nom;
      else if (r.jenis === 'keluar') totalOut += nom;
      else if (r.jenis === 'piutang') totalPiutang += nom;
    });

    const saldo = totalIn - totalOut;
    const budgetLimit = getBudgetLimit();
    const budgetPct = Math.min(100, Math.round((totalOut / budgetLimit) * 100));

    document.getElementById('finTotalIn').textContent = formatRupiah(totalIn);
    document.getElementById('finTotalOut').textContent = formatRupiah(totalOut);
    document.getElementById('finTotalPiutang').textContent = formatRupiah(totalPiutang);

    document.getElementById('todayBalance').textContent = formatRupiah(saldo);
    document.getElementById('todayBudgetPct').textContent = `${budgetPct}% Anggaran`;
    document.getElementById('todayBudgetBar').style.width = `${budgetPct}%`;
    document.getElementById('todayCashflowSummary').textContent = `Masuk: ${formatRupiah(totalIn)} · Keluar: ${formatRupiah(totalOut)}`;

    const container = document.getElementById('financeListContainer');
    container.innerHTML = '';
    [...rows].reverse().forEach(r => {
      const prefix = r.jenis === 'masuk' ? '+' : r.jenis === 'keluar' ? '-' : '•';
      const dateStr = formatDateLongID(r.tanggal) || normalizeDateISO(r.tanggal);
      container.appendChild(this.createSimpleCard(
        `${r.kategori} (${prefix} ${formatRupiah(r.nominal)})`,
        `${dateStr}${r.keterangan ? ' · ' + r.keterangan : ''}`,
        'Keuangan',
        r.id
      ));
    });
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
