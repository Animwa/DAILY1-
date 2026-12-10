const QuranModule = {
  showLatin: true,
  chaptersCache: [],

  async init() {
    const select = document.getElementById('quranSurahSelect');
    const toggleBtn = document.getElementById('btnToggleLatin');

    toggleBtn.addEventListener('click', () => {
      this.showLatin = !this.showLatin;
      toggleBtn.textContent = `Latin: ${this.showLatin ? 'On' : 'Off'}`;
      document.querySelectorAll('.latin-text').forEach(el => {
        el.classList.toggle('hidden', !this.showLatin);
      });
    });

    select.addEventListener('change', (e) => this.loadSurah(e.target.value));
    document.getElementById('btnRefreshAyat').addEventListener('click', () => this.loadRandomDailyAyat());

    try {
      const res = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/index.json`);
      this.chaptersCache = await res.json();
      select.innerHTML = '';
      this.chaptersCache.forEach(ch => {
        const opt = document.createElement('option');
        opt.value = ch.id;
        opt.textContent = `${ch.id}. ${ch.transliteration} (${ch.translation})`;
        select.appendChild(opt);
      });
      await this.loadSurah(1);
      await this.loadRandomDailyAyat();
    } catch (_) {
      document.getElementById('quranContainer').innerHTML = '<p class="empty-state">Gagal memuat indeks Al-Qur\'an.</p>';
    }
  },

  async loadSurah(surahId) {
    const container = document.getElementById('quranContainer');
    container.innerHTML = '<p class="empty-state">Memuat ayat...</p>';
    try {
      const res = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/${surahId}.json`);
      const data = await res.json();
      container.innerHTML = '';

      data.verses.forEach(v => {
        const card = document.createElement('article');
        card.className = 'card';

        const top = document.createElement('div');
        top.className = 'card-header';
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = `${data.transliteration} : ${v.id}`;
        top.appendChild(badge);

        const arab = document.createElement('p');
        arab.className = 'arabic-text';
        arab.dir = 'rtl';
        arab.textContent = v.text;

        const latin = document.createElement('p');
        latin.className = `latin-text ${this.showLatin ? '' : 'hidden'}`;
        latin.textContent = v.transliteration || '';

        const indo = document.createElement('p');
        indo.className = 'card-sub';
        indo.textContent = v.translation;

        card.append(top, arab, latin, indo);
        container.appendChild(card);
      });
    } catch (_) {
      container.innerHTML = '<p class="empty-state">Gagal memuat ayat surah ini.</p>';
    }
  },

  async loadRandomDailyAyat() {
    const pilihanSurah = [1, 36, 55, 67, 78, 93, 94, 103, 112];
    const randSurah = pilihanSurah[Math.floor(Math.random() * pilihanSurah.length)];
    try {
      const res = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/${randSurah}.json`);
      const data = await res.json();
      const verse = data.verses[Math.floor(Math.random() * data.verses.length)];
      document.getElementById('todayAyatArab').textContent = verse.text;
      document.getElementById('todayAyatId').textContent = verse.translation;
      document.getElementById('todayAyatRef').textContent = `QS. ${data.transliteration}: ${verse.id}`;
    } catch (_) {
      // Gunakan fallback statis di HTML
    }
  }
};