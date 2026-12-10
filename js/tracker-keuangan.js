const TrackerKeuanganModule = {
  currentMonth: new Date().getMonth(),
  currentYear: new Date().getFullYear(),
  selectedDate: getTodayISO(),

  init() {
    document.getElementById('finTanggal').value = getTodayISO();
    document.getElementById('selectedDateLabel').textContent = this.selectedDate;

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
        tag: 'jurnal'
      });
      if (res.ok) { e.target.reset(); await this.refresh(); }
    });

    document.getElementById('formHabit').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Habit', 'create', {
        tanggal: getTodayISO(),
        nama_habit: document.getElementById('habitNameInput').value,
        status: 'done'
      });
      if (res.ok) { e.target.reset(); await this.refresh(); }
    });

    document.getElementById('formTarget').addEventListener('submit', async (e) => {
      e.preventDefault();
      const progres = Number(document.getElementById('targetProgres').value) || 0;
      const res = await SheetsAPI.mutate('Target', 'create', {
        judul: document.getElementById('targetJudul').value,
        kategori: 'Umum',
        progres: progres,
        status: progres >= 100 ? 'Selesai' : 'Berjalan',
        tenggat: document.getElementById('targetTenggat').value
      });
      if (res.ok) { e.target.reset(); await this.refresh(); }
    });

    document.getElementById('formOlahraga').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Olahraga', 'create', {
        tanggal: getTodayISO(),
        jenis: document.getElementById('sportJenis').value,
        durasi_menit: Number(document.getElementById('sportDurasi').value) || 0,
        catatan: document.getElementById('sportCatatan').value
      });
      if (res.ok) { e.target.reset(); await this.refresh(); }
    });

    document.getElementById('formKeuangan').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Keuangan', 'create', {
        tanggal: document.getElementById('finTanggal').value,
        jenis: document.getElementById('finJenis').value,
        kategori: document.getElementById('finKategori').value,
        nominal: Number(document.getElementById('finNominal').value) || 0,
        keterangan: document.getElementById('finKeterangan').value
      });
      if (res.ok) {
        e.target.reset();
        document.getElementById('finTanggal').value = getTodayISO();
        await this.refresh();
      }
    });

    document.getElementById('formCatatan').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await SheetsAPI.mutate('Catatan', 'create', {
        tipe: document.getElementById('noteTipe').value,
        judul: document.getElementById('noteJudul').value,
        isi: document.getElementById('noteIsi').value,
        status: 'aktif'
      });
      if (res.ok) { e.target.reset(); await this.refresh(); }
    });
  },

  async refresh() {
    await SheetsAPI.syncAll();
    this.renderAll();
  },

  renderAll() {
    this.renderCalendar();
    this.renderHabits();
    this.renderTargets();
    this.renderSports();
    this.renderFinance();
    this.renderNotesAndTodos();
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
      if (notes.some(n => n.tanggal === iso)) btn.classList.add('has-note');
      btn.textContent = day;
      btn.addEventListener('click', () => {
        this.selectedDate = iso;
        document.getElementById('selectedDateLabel').textContent = iso;
        this.renderCalendar();
      });
      grid.appendChild(btn);
    }

    const listEl = document.getElementById('calendarNotesList');
    const filtered = notes.filter(n => n.tanggal === this.selectedDate);
    listEl.innerHTML = '';
    if (!filtered.length) {
      listEl.innerHTML = '<p class="empty-state">Tidak ada catatan pada tanggal ini.</p>';
      return;
    }
    filtered.forEach(item => {
      listEl.appendChild(this.createSimpleCard(item.judul, item.catatan, 'Kalender', item.id));
    });
  },

  renderHabits() {
    const today = getTodayISO();
    const habits = (SheetsAPI.state.Habit || []).filter(h => h.tanggal === today);
    const doneCount = habits.filter(h => h.status === 'done').length;
    const pct = habits.length ? Math.round((doneCount / habits.length) * 100) : 0;
    document.getElementById('habitConsistencyBadge').textContent = `${pct}% Selesai`;

    const container = document.getElementById('habitListContainer');
    container.innerHTML = '';
    if (!habits.length) {
      container.innerHTML = '<p class="empty-state">Belum ada catatan habit hari ini.</p>';
      return;
    }
    habits.forEach(h => {
      const card = document.createElement('div');
      card.className = 'card';
      const row = document.createElement('div');
      row.className = 'card-header';

      const label = document.createElement('label');
      label.style.display = 'flex';
      label.style.gap = '8px';
      label.style.alignItems = 'center';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = h.status === 'done';
      cb.addEventListener('change', async () => {
        await SheetsAPI.mutate('Habit', 'update', { status: cb.checked ? 'done' : 'pending' }, h.id);
        await this.refresh();
      });

      const span = document.createElement('span');
      span.textContent = h.nama_habit;
      label.append(cb, span);

      row.append(label, this.createDeleteBtn('Habit', h.id));
      card.appendChild(row);
      container.appendChild(card);
    });
  },

  renderTargets() {
    const container = document.getElementById('targetListContainer');
    const targets = SheetsAPI.state.Target || [];
    container.innerHTML = '';
    if (!targets.length) {
      container.innerHTML = '<p class="empty-state">Belum ada target terdaftar.</p>';
      return;
    }
    targets.forEach(t => {
      const card = document.createElement('article');
      card.className = 'card';
      const top = document.createElement('div');
      top.className = 'card-header';
      const title = document.createElement('strong');
      title.textContent = `${t.judul} (${t.progres}%)`;
      top.append(title, this.createDeleteBtn('Target', t.id));

      const track = document.createElement('div');
      track.className = 'progress-track';
      const fill = document.createElement('div');
      fill.className = 'progress-fill';
      fill.style.width = `${Math.min(100, Math.max(0, Number(t.progres) || 0))}%`;
      track.appendChild(fill);

      const sub = document.createElement('span');
      sub.className = 'card-sub';
      sub.textContent = t.tenggat ? `Tenggat: ${t.tenggat}` : 'Tanpa tenggat';

      card.append(top, track, sub);
      container.appendChild(card);
    });
  },

  renderSports() {
    const container = document.getElementById('sportListContainer');
    const list = [...(SheetsAPI.state.Olahraga || [])].reverse();
    container.innerHTML = '';
    if (!list.length) {
      container.innerHTML = '<p class="empty-state">Belum ada riwayat olahraga.</p>';
      return;
    }
    list.forEach(s => {
      const card = this.createSimpleCard(
        `${s.jenis} · ${s.durasi_menit} menit`,
        `${s.tanggal}${s.catatan ? ' — ' + s.catatan : ''}`,
        'Olahraga',
        s.id
      );
      container.appendChild(card);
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
      container.appendChild(this.createSimpleCard(
        `${r.kategori} (${prefix} ${formatRupiah(r.nominal)})`,
        `${r.tanggal}${r.keterangan ? ' · ' + r.keterangan : ''}`,
        'Keuangan',
        r.id
      ));
    });
  },

  renderNotesAndTodos() {
    const items = SheetsAPI.state.Catatan || [];
    const todos = items.filter(i => i.tipe === 'todo');
    const notes = items.filter(i => i.tipe === 'note');
    const links = items.filter(i => i.tipe === 'link');

    const todayTodoEl = document.getElementById('todayTodoList');
    const activeTodos = todos.filter(t => t.status !== 'selesai');
    document.getElementById('todayTodoCount').textContent = `${activeTodos.length} tugas`;
    todayTodoEl.innerHTML = '';
    if (!activeTodos.length) {
      todayTodoEl.innerHTML = '<li class="empty-state">Semua prioritas hari ini selesai.</li>';
    } else {
      activeTodos.slice(0, 4).forEach(t => {
        const li = document.createElement('li');
        li.className = 'list-row';
        li.textContent = `• ${t.judul}`;
        todayTodoEl.appendChild(li);
      });
    }

    const todoBox = document.getElementById('todoListContainer');
    todoBox.innerHTML = '';
    todos.forEach(t => todoBox.appendChild(this.createSimpleCard(t.judul, t.isi, 'Catatan', t.id)));

    const noteBox = document.getElementById('notesListContainer');
    noteBox.innerHTML = '';
    notes.forEach(n => noteBox.appendChild(this.createSimpleCard(n.judul, n.isi, 'Catatan', n.id)));

    const linkBox = document.getElementById('linksListContainer');
    linkBox.innerHTML = '';
    links.forEach(l => {
      const card = document.createElement('article');
      card.className = 'card';
      const a = document.createElement('a');
      const safeHref = /^https?:\/\//i.test(l.isi) ? l.isi : '#';
      a.href = safeHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `↗ ${l.judul}`;
      a.style.fontWeight = '700';
      a.style.color = 'var(--primary)';
      a.style.textDecoration = 'none';
      card.append(a, this.createDeleteBtn('Catatan', l.id));
      linkBox.appendChild(card);
    });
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
    btn.textContent = 'Hapus';
    btn.addEventListener('click', async () => {
      const res = await SheetsAPI.mutate(sheetName, 'delete', {}, id);
      if (res.ok) await this.refresh();
    });
    return btn;
  }
};