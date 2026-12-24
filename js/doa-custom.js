const DoaCustomModule = {
  searchDropdownOpen: false,

  init() {
    const form = document.getElementById('formDoa');
    const searchInput = document.getElementById('doaSearchInput');
    searchInput.addEventListener('focus', () => {
      this.searchDropdownOpen = true;
      this.render();
    });
    searchInput.addEventListener('click', () => {
      if (this.searchDropdownOpen) return;
      this.searchDropdownOpen = true;
      this.render();
    });
    searchInput.addEventListener('input', () => {
      this.searchDropdownOpen = true;
      this.render();
    });
    document.getElementById('doaCategoryFilter').addEventListener('change', () => this.render());
    document.addEventListener('click', event => {
      if (!event.target.closest('.doa-search-control')) this.closeSearchDropdown();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.searchDropdownOpen) {
        event.preventDefault();
        this.closeSearchDropdown();
      }
    });
    document.getElementById('btnOpenDoaForm').addEventListener('click', () => {
      this.closeSearchDropdown();
      form.classList.remove('hidden');
    });
    document.getElementById('btnCancelDoa').addEventListener('click', () => {
      this.closeSearchDropdown();
      form.classList.add('hidden');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        judul: document.getElementById('doaJudul').value.trim(),
        kategori: document.getElementById('doaKategori').value.trim(),
        arab: document.getElementById('doaArab').value.trim(),
        latin: document.getElementById('doaLatin').value.trim(),
        arti: document.getElementById('doaArti').value.trim()
      };
      const res = await SheetsAPI.mutate('Doa', 'create', payload);
      if (res.ok) {
        form.reset();
        form.classList.add('hidden');
        await SheetsAPI.syncAll();
        this.render();
      }
    });
  },

  normalizeText(value) {
    return String(value ?? '').trim();
  },

  closeSearchDropdown() {
    this.searchDropdownOpen = false;
    document.getElementById('doaSearchDropdown').classList.add('hidden');
    document.getElementById('doaSearchInput').setAttribute('aria-expanded', 'false');
  },

  renderSearchDropdown(list) {
    const dropdown = document.getElementById('doaSearchDropdown');
    const searchInput = document.getElementById('doaSearchInput');
    dropdown.innerHTML = '';
    if (!this.searchDropdownOpen) {
      dropdown.classList.add('hidden');
      searchInput.setAttribute('aria-expanded', 'false');
      return;
    }

    dropdown.classList.remove('hidden');
    searchInput.setAttribute('aria-expanded', 'true');
    if (!list.length) {
      const empty = document.createElement('p');
      empty.className = 'doa-search-empty';
      empty.textContent = 'Tidak ada doa yang cocok.';
      dropdown.appendChild(empty);
      return;
    }

    list.forEach(doa => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'doa-search-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const title = document.createElement('span');
      title.className = 'doa-search-option-title';
      title.textContent = this.normalizeText(doa.judul) || 'Doa';
      const category = this.normalizeText(doa.kategori);
      option.appendChild(title);
      if (category) {
        const badge = document.createElement('span');
        badge.className = 'badge doa-search-option-category';
        badge.textContent = category;
        option.appendChild(badge);
      }
      option.addEventListener('click', () => this.selectDoa(doa));
      dropdown.appendChild(option);
    });
  },

  selectDoa(doa) {
    document.getElementById('doaSearchInput').value = this.normalizeText(doa.judul) || 'Doa';
    this.closeSearchDropdown();
    this.render();
    const card = Array.from(document.querySelectorAll('#doaListContainer .doa-card'))
      .find(item => item.dataset.doaId === String(doa.id));
    if (!card) return;
    card.classList.add('doa-card-highlight');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => card.classList.remove('doa-card-highlight'), 1800);
  },

  splitLines(value) {
    return String(value ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean);
  },

  parseArabicField(rawArab) {
    const lines = this.splitLines(rawArab);
    if (!lines.length) {
      return { headingNote: '', arabicLines: [] };
    }

    let headingNote = '';
    let arabicLines = [...lines];

    const first = lines[0];
    if (!/[\u0600-\u06FF]/.test(first) && lines.length > 1) {
      headingNote = first.replace(/^[:\s]+|[:\s]+$/g, '');
      arabicLines = lines.slice(1);
    }

    if (arabicLines.length > 0) {
      const firstArabicLine = arabicLines[0];
      const matchPrefix = firstArabicLine.match(/^:?((?:Do['’]?a|Doa)\s+[A-Za-z0-9\s_-]{1,40})\s*:\s*([\u0600-\u06FF].*)$/i);
      if (matchPrefix) {
        if (!headingNote) {
          headingNote = matchPrefix[1].trim();
        }
        arabicLines[0] = matchPrefix[2].trim();
      }
    }

    return { headingNote, arabicLines };
  },

  render() {
    const container = document.getElementById('doaListContainer');
    const keyword = document.getElementById('doaSearchInput').value.toLocaleLowerCase().trim();
    const categoryFilter = document.getElementById('doaCategoryFilter');
    this.renderCategoryOptions();
    const cat = categoryFilter.value;

    const list = (SheetsAPI.state.Doa || []).filter(item => {
      const itemCat = this.normalizeText(item.kategori);
      const matchCat = cat === 'ALL' || itemCat === cat;
      const searchableText = [item.judul, item.arti, item.arab, item.latin, item.kategori]
        .map(value => this.normalizeText(value).toLocaleLowerCase())
        .join(' ');
      const matchKey = !keyword || searchableText.includes(keyword);
      return matchCat && matchKey;
    });

    container.innerHTML = '';
    document.getElementById('doaSearchResults').textContent =
      `${list.length} doa ditemukan${keyword ? ` untuk “${keyword}”` : ''}.`;
    this.renderSearchDropdown(list);
    if (list.length === 0) {
      container.innerHTML = '<p class="empty-state">Tidak ada doa yang cocok. Ubah kata pencarian atau kategori.</p>';
      return;
    }

    list.forEach(doa => {
      const judul = this.normalizeText(doa.judul) || 'Doa';
      const kategori = this.normalizeText(doa.kategori);
      const { headingNote, arabicLines } = this.parseArabicField(doa.arab);
      const latinLines = this.splitLines(doa.latin);
      const artiLines = this.splitLines(doa.arti);

      const card = document.createElement('article');
      card.className = 'card doa-card';
      card.dataset.doaId = String(doa.id);

      const header = document.createElement('div');
      header.className = 'doa-card-header';

      const title = document.createElement('strong');
      title.className = 'doa-title';
      title.textContent = judul;

      const metaRow = document.createElement('div');
      metaRow.className = 'doa-meta-row';

      if (kategori) {
        const badge = document.createElement('span');
        badge.className = 'badge doa-category';
        badge.textContent = kategori;
        metaRow.appendChild(badge);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'edit-btn sm';
      editBtn.dataset.action = 'edit';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => {
        if (typeof window.openAdminEditModal !== 'function') return;
        window.openAdminEditModal({
          title: 'Edit Doa',
          fields: [
            { name: 'judul', label: 'Judul Doa', type: 'text', value: doa.judul || '', required: true, maxLength: 160 },
            { name: 'kategori', label: 'Kategori', type: 'text', value: doa.kategori || 'Harian', required: true, maxLength: 80 },
            { name: 'arab', label: 'Teks Arab', type: 'textarea', value: doa.arab || '', rows: 3, dir: 'rtl' },
            { name: 'latin', label: 'Transliterasi Latin', type: 'text', value: doa.latin || '' },
            { name: 'arti', label: 'Arti / Terjemahan', type: 'textarea', value: doa.arti || '', rows: 3, required: true }
          ],
          onSave: async values => {
            const res = await SheetsAPI.mutate('Doa', 'update', values, doa.id);
            if (!res || !res.ok) return false;
            const rows = SheetsAPI.state.Doa || [];
            const idx = rows.findIndex(item => String(item.id) === String(doa.id));
            if (idx >= 0) rows[idx] = { ...rows[idx], ...values };
            SheetsAPI.saveCache();
            this.render();
            await SheetsAPI.syncAll();
            this.render();
            showToast('Doa berhasil diperbarui.');
            return true;
          }
        });
      });
      metaRow.appendChild(editBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'danger-btn';
      delBtn.textContent = 'Hapus';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm(`Hapus doa "${judul}"?`)) return;
        const res = await SheetsAPI.mutate('Doa', 'delete', {}, doa.id);
        if (res.ok) {
          await SheetsAPI.syncAll();
          this.render();
        }
      });
      metaRow.appendChild(delBtn);

      header.append(title, metaRow);
      card.appendChild(header);

      if (headingNote) {
        const noteEl = document.createElement('p');
        noteEl.className = 'card-sub doa-subnote';
        noteEl.textContent = headingNote;
        card.appendChild(noteEl);
      }

      if (arabicLines.length) {
        const arabBox = document.createElement('div');
        arabBox.className = 'arabic-text doa-arabic';
        arabBox.dir = 'rtl';

        arabicLines.forEach(line => {
          const lineEl = document.createElement('span');
          lineEl.className = 'doa-arabic-line';
          lineEl.textContent = line;
          arabBox.appendChild(lineEl);
        });

        card.appendChild(arabBox);
      }

      if (latinLines.length) {
        const latinBox = document.createElement('div');
        latinBox.className = 'latin-text doa-latin';
        latinLines.forEach(line => {
          const lineEl = document.createElement('p');
          lineEl.className = 'doa-line-item';
          lineEl.textContent = line;
          latinBox.appendChild(lineEl);
        });
        card.appendChild(latinBox);
      }

      if (artiLines.length) {
        const artiBox = document.createElement('div');
        artiBox.className = 'card-sub doa-meaning';
        artiLines.forEach(line => {
          const lineEl = document.createElement('p');
          lineEl.className = 'doa-line-item';
          lineEl.textContent = line;
          artiBox.appendChild(lineEl);
        });
        card.appendChild(artiBox);
      }

      container.appendChild(card);
    });
  },

  renderCategoryOptions() {
    const filter = document.getElementById('doaCategoryFilter');
    const selected = filter.value || 'ALL';
    filter.querySelectorAll('option[data-admin-category]').forEach(option => option.remove());
    const existing = new Set(Array.from(filter.options, option => option.value));
    (SheetsAPI.state.Doa || []).forEach(item => {
      const category = this.normalizeText(item.kategori);
      if (!category || existing.has(category)) return;
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      option.dataset.adminCategory = 'true';
      filter.appendChild(option);
      existing.add(category);
    });
    filter.value = existing.has(selected) ? selected : 'ALL';
  }
};