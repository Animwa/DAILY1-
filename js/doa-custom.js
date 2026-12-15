const DoaCustomModule = {
  init() {
    const form = document.getElementById('formDoa');
    document.getElementById('btnOpenDoaForm').addEventListener('click', () => form.classList.remove('hidden'));
    document.getElementById('btnCancelDoa').addEventListener('click', () => form.classList.add('hidden'));
    document.getElementById('doaSearchInput').addEventListener('input', () => this.render());
    document.getElementById('doaCategoryFilter').addEventListener('change', () => this.render());

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        judul: document.getElementById('doaJudul').value,
        kategori: document.getElementById('doaKategori').value,
        arab: document.getElementById('doaArab').value,
        latin: document.getElementById('doaLatin').value,
        arti: document.getElementById('doaArti').value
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

  render() {
    const container = document.getElementById('doaListContainer');
    const keyword = document.getElementById('doaSearchInput').value.toLocaleLowerCase().trim();
    const categoryFilter = document.getElementById('doaCategoryFilter');
    this.renderCategoryOptions();
    const cat = categoryFilter.value;

    const list = (SheetsAPI.state.Doa || []).filter(item => {
      const matchCat = cat === 'ALL' || String(item.kategori || '').trim() === cat;
      const searchableText = [item.judul, item.arti, item.arab, item.latin, item.kategori]
        .map(value => String(value || '').toLocaleLowerCase())
        .join(' ');
      const matchKey = !keyword || searchableText.includes(keyword);
      return matchCat && matchKey;
    });

    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<p class="empty-state">Tidak ada doa yang cocok. Ubah kata pencarian atau kategori.</p>';
      return;
    }

    list.forEach(doa => {
      const card = document.createElement('article');
      card.className = 'card';

      const header = document.createElement('div');
      header.className = 'card-header';

      const titleWrap = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = doa.judul;
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.style.marginLeft = '6px';
      badge.textContent = doa.kategori || 'Harian';
      titleWrap.append(title, badge);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'danger-btn';
      delBtn.textContent = 'Hapus';
      delBtn.addEventListener('click', async () => {
        const res = await SheetsAPI.mutate('Doa', 'delete', {}, doa.id);
        if (res.ok) {
          await SheetsAPI.syncAll();
          this.render();
        }
      });

      header.append(titleWrap, delBtn);

      const arab = document.createElement('p');
      arab.className = 'arabic-text';
      arab.dir = 'rtl';
      arab.textContent = doa.arab;

      const latin = document.createElement('p');
      latin.className = 'latin-text';
      latin.textContent = doa.latin || '';

      const arti = document.createElement('p');
      arti.className = 'card-sub';
      arti.textContent = doa.arti;

      card.append(header, arab, latin, arti);
      container.appendChild(card);
    });
  },

  renderCategoryOptions() {
    const filter = document.getElementById('doaCategoryFilter');
    const selected = filter.value || 'ALL';
    filter.querySelectorAll('option[data-admin-category]').forEach(option => option.remove());
    const existing = new Set(Array.from(filter.options, option => option.value));
    (SheetsAPI.state.Doa || []).forEach(item => {
      const category = String(item.kategori || '').trim();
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