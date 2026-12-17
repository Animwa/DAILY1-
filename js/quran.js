const QURAN_SURAH_FALLBACK = [
  ['Al-Fatihah',7],['Al-Baqarah',286],["Ali 'Imran",200],['An-Nisa',176],["Al-Ma'idah",120],
  ["Al-An'am",165],["Al-A'raf",206],['Al-Anfal',75],['At-Tawbah',129],['Yunus',109],
  ['Hud',123],['Yusuf',111],["Ar-Ra'd",43],['Ibrahim',52],['Al-Hijr',99],
  ['An-Nahl',128],['Al-Isra',111],['Al-Kahf',110],['Maryam',98],['Ta-Ha',135],
  ["Al-Anbiya",112],['Al-Hajj',78],["Al-Mu'minun",118],['An-Nur',64],['Al-Furqan',77],
  ["Ash-Shu'ara",227],['An-Naml',93],['Al-Qasas',88],["Al-'Ankabut",69],['Ar-Rum',60],
  ['Luqman',34],['As-Sajdah',30],['Al-Ahzab',73],['Saba',54],['Fatir',45],
  ['Ya-Sin',83],['As-Saffat',182],['Sad',88],['Az-Zumar',75],['Ghafir',85],
  ['Fussilat',54],['Ash-Shura',53],['Az-Zukhruf',89],['Ad-Dukhan',59],['Al-Jathiyah',37],
  ['Al-Ahqaf',35],['Muhammad',38],['Al-Fath',29],['Al-Hujurat',18],['Qaf',45],
  ['Adh-Dhariyat',60],['At-Tur',49],['An-Najm',62],['Al-Qamar',55],['Ar-Rahman',78],
  ["Al-Waqi'ah",96],['Al-Hadid',29],['Al-Mujadilah',22],['Al-Hashr',24],['Al-Mumtahanah',13],
  ['As-Saff',14],["Al-Jumu'ah",11],['Al-Munafiqun',11],['At-Taghabun',18],['At-Talaq',12],
  ['At-Tahrim',12],['Al-Mulk',30],['Al-Qalam',52],['Al-Haqqah',52],["Al-Ma'arij",44],
  ['Nuh',28],['Al-Jinn',28],['Al-Muzzammil',20],['Al-Muddaththir',56],['Al-Qiyamah',40],
  ['Al-Insan',31],['Al-Mursalat',50],['An-Naba',40],["An-Nazi'at",46],['Abasa',42],
  ['At-Takwir',29],['Al-Infitar',19],['Al-Mutaffifin',36],['Al-Inshiqaq',25],['Al-Buruj',22],
  ['At-Tariq',17],["Al-A'la",19],['Al-Ghashiyah',26],['Al-Fajr',30],['Al-Balad',20],
  ['Ash-Shams',15],['Al-Layl',21],['Ad-Duha',11],['Ash-Sharh',8],['At-Tin',8],
  ["Al-'Alaq",19],['Al-Qadr',5],['Al-Bayyinah',8],['Az-Zalzalah',8],['Al-Adiyat',11],
  ["Al-Qari'ah",11],['At-Takathur',8],['Al-Asr',3],['Al-Humazah',9],['Al-Fil',5],
  ['Quraysh',4],["Al-Ma'un",7],['Al-Kawthar',3],['Al-Kafirun',6],['An-Nasr',3],
  ['Al-Masad',5],['Al-Ikhlas',4],['Al-Falaq',5],['An-Nas',6]
].map((item, index) => ({
  id: index + 1,
  transliteration: item[0],
  translation: item[0],
  total_verses: item[1]
}));

const QURAN_JUZ_STARTS = [
  [1,1],[2,142],[2,253],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],
  [9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],
  [29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]
];

const QuranModule = {
  showLatin: true,
  showTranslation: true,
  chaptersCache: QURAN_SURAH_FALLBACK,
  verseMetadataCache: {},
  verseMetadataRequests: {},
  verseDatabase: null,
  activeAudio: null,
  activeAudioButton: null,

  async init() {
    const select = document.getElementById('quranSurahSelect');
    const toggleBtn = document.getElementById('btnToggleLatin');
    const translationToggleBtn = document.getElementById('btnToggleTranslation');
    this.chaptersCache = this.readCachedIndex() || QURAN_SURAH_FALLBACK;
    this.renderChapterOptions(select);
    document.getElementById('quranIndexStatus').textContent =
      this.chaptersCache === QURAN_SURAH_FALLBACK ? 'Daftar 114 surat siap (data bawaan/offline).' : 'Daftar surat dimuat dari cache perangkat.';

    toggleBtn.addEventListener('click', () => {
      this.showLatin = !this.showLatin;
      toggleBtn.textContent = `Latin: ${this.showLatin ? 'On' : 'Off'}`;
      toggleBtn.setAttribute('aria-pressed', String(this.showLatin));
      document.querySelectorAll('#quranContainer .latin-text').forEach(el => {
        el.classList.toggle('hidden', !this.showLatin);
      });
    });

    translationToggleBtn.addEventListener('click', () => {
      this.showTranslation = !this.showTranslation;
      translationToggleBtn.textContent = `Terjemahan: ${this.showTranslation ? 'On' : 'Off'}`;
      translationToggleBtn.setAttribute('aria-pressed', String(this.showTranslation));
      document.querySelectorAll('.quran-translation').forEach(el => {
        el.classList.toggle('hidden', !this.showTranslation);
      });
    });

    select.addEventListener('change', event => this.loadSurah(event.target.value));
    document.getElementById('btnRefreshAyat').addEventListener('click', () => this.loadRandomDailyAyat());

    await this.loadSurah(1);
    this.loadRandomDailyAyat();

    try {
      const response = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/index.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = this.normalizeIndex(await response.json());
      if (data.length !== 114) throw new Error('indeks tidak memuat 114 surat');
      this.chaptersCache = data;
      this.renderChapterOptions(select);
      document.getElementById('quranIndexStatus').textContent = 'Daftar 114 surat diperbarui dari repository.';
      try {
        localStorage.setItem(APP_CONFIG.STORAGE_KEYS.QURAN_INDEX, JSON.stringify(data));
      } catch (error) {
        document.getElementById('quranIndexStatus').textContent = `Daftar surat siap, tetapi cache gagal disimpan: ${error.message}`;
      }
    } catch (error) {
      document.getElementById('quranIndexStatus').textContent =
        `Offline: menggunakan ${this.chaptersCache.length === 114 ? 'cache' : 'data bawaan 114 surat'}.`;
    }
  },

  normalizeIndex(data) {
    if (!Array.isArray(data)) return [];
    return data.filter(ch => ch && Number.isInteger(Number(ch.id)) &&
      Number(ch.id) >= 1 && Number(ch.id) <= 114 &&
      String(ch.transliteration || '').trim() &&
      Number.isInteger(Number(ch.total_verses)) && Number(ch.total_verses) > 0)
      .map(ch => ({
        id: Number(ch.id),
        transliteration: String(ch.transliteration),
        translation: String(ch.translation || ''),
        total_verses: Number(ch.total_verses)
      }))
      .sort((a, b) => a.id - b.id);
  },

  readCachedIndex() {
    try {
      const cached = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.QURAN_INDEX) || 'null');
      const normalized = this.normalizeIndex(cached);
      return normalized.length === 114 ? normalized : null;
    } catch (_) {
      return null;
    }
  },

  renderChapterOptions(select) {
    const selected = select.value || '1';
    select.replaceChildren();
    const datalist = document.getElementById('quranSurahOptions');
    datalist.replaceChildren();
    this.chaptersCache.forEach(chapter => {
      const option = document.createElement('option');
      option.value = String(chapter.id);
      option.textContent = `${chapter.id}. ${chapter.transliteration}${chapter.translation && chapter.translation !== chapter.transliteration ? ` (${chapter.translation})` : ''}`;
      select.appendChild(option);
      const suggestion = document.createElement('option');
      suggestion.value = `${chapter.id}. ${chapter.transliteration}`;
      suggestion.label = `Surat ${chapter.id} · ${chapter.total_verses} ayat`;
      datalist.appendChild(suggestion);
    });
    select.value = this.findSurah(selected)?.id ? String(this.findSurah(selected).id) : '1';
  },

  findSurah(value) {
    const query = String(value || '').trim().toLocaleLowerCase();
    if (!query) return null;
    const numeric = query.match(/^(\d{1,3})(?:\D|$)/);
    if (numeric) {
      const byId = this.chaptersCache.find(ch => ch.id === Number(numeric[1]));
      if (byId && (query === numeric[1] || query.startsWith(`${numeric[1]}.`) || query.startsWith(`${numeric[1]} `))) return byId;
    }
    return this.chaptersCache.find(ch =>
      ch.transliteration.toLocaleLowerCase() === query ||
      `${ch.id}. ${ch.transliteration}`.toLocaleLowerCase() === query ||
      ch.translation.toLocaleLowerCase() === query
    ) || null;
  },

  async loadSurah(surahId) {
    const container = document.getElementById('quranContainer');
    container.innerHTML = '<p class="empty-state">Memuat ayat...</p>';
    try {
      let data = await this.readCachedSurah(surahId);
      if (!data || !Array.isArray(data.verses)) {
        const response = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/${encodeURIComponent(surahId)}.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        data = await response.json();
        await this.saveCachedSurah(surahId, data);
      }
      if (!Array.isArray(data.verses)) throw new Error('format data ayat tidak valid');
      container.innerHTML = '';
      const surah = this.chaptersCache.find(chapter => chapter.id === Number(surahId));
      const precedingVerseCount = this.chaptersCache
        .filter(chapter => chapter.id < Number(surahId))
        .reduce((total, chapter) => total + chapter.total_verses, 0);
      data.verses.forEach(verse => {
        const card = document.createElement('article');
        card.className = 'card';
        const top = document.createElement('div');
        top.className = 'card-header';
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = `${data.transliteration} : ${verse.id}`;
        top.appendChild(badge);
        const arab = document.createElement('p');
        arab.className = 'arabic-text';
        arab.dir = 'rtl';
        arab.textContent = verse.text;
        const latin = document.createElement('p');
        latin.className = `latin-text ${this.showLatin ? '' : 'hidden'}`;
        latin.textContent = verse.transliteration || '';
        const indo = document.createElement('p');
        indo.className = `card-sub quran-translation ${this.showTranslation ? '' : 'hidden'}`;
        indo.textContent = verse.translation;
        const actions = document.createElement('div');
        actions.className = 'form-row';
        const audioButton = document.createElement('button');
        audioButton.type = 'button';
        audioButton.className = 'btn-secondary sm';
        audioButton.textContent = 'Putar murottal';
        audioButton.setAttribute('aria-label', `Putar audio ${data.transliteration} ayat ${verse.id}`);
        audioButton.addEventListener('click', () => this.toggleVerseAudio(
          precedingVerseCount + Number(verse.id),
          audioButton
        ));
        const bookmarkButton = document.createElement('button');
        bookmarkButton.type = 'button';
        bookmarkButton.className = 'text-btn';
        bookmarkButton.textContent = 'Tandai terakhir dibaca';
        bookmarkButton.addEventListener('click', () => {
          if (surah) PersonalTrackerModule.bookmarkReading(surah, Number(verse.id));
        });
        actions.append(audioButton, bookmarkButton);
        card.append(top, arab, latin, indo, actions);
        container.appendChild(card);
      });
    } catch (_) {
      container.innerHTML = '<p class="empty-state">Ayat tidak dapat dimuat. Buka surat ini saat online agar dapat disimpan ke cache offline; daftar surat dan pencatatan progres tetap tersedia.</p>';
    }
  },

  async openVerseDatabase() {
    if (!('indexedDB' in window)) return null;
    if (this.verseDatabase) return this.verseDatabase;
    if (!this.verseDatabasePromise) {
      this.verseDatabasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open('mydaily-quran-cache', 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('surahs')) {
            request.result.createObjectStore('surahs', { keyPath: 'id' });
          }
        };
        request.onsuccess = () => {
          this.verseDatabase = request.result;
          resolve(this.verseDatabase);
        };
        request.onerror = () => reject(request.error || new Error('IndexedDB tidak dapat dibuka.'));
      }).catch(error => {
        this.verseDatabasePromise = null;
        throw error;
      });
    }
    return this.verseDatabasePromise;
  },

  async readCachedSurah(surahId) {
    try {
      const db = await this.openVerseDatabase();
      if (!db) return null;
      return await new Promise((resolve, reject) => {
        const request = db.transaction('surahs', 'readonly').objectStore('surahs').get(Number(surahId));
        request.onsuccess = () => resolve(request.result ? request.result.data : null);
        request.onerror = () => reject(request.error || new Error('Cache IndexedDB tidak dapat dibaca.'));
      });
    } catch (error) {
      console.warn('Cache Al-Qur’an IndexedDB tidak tersedia:', error);
      return null;
    }
  },

  async saveCachedSurah(surahId, data) {
    try {
      const db = await this.openVerseDatabase();
      if (!db) return;
      await new Promise((resolve, reject) => {
        const transaction = db.transaction('surahs', 'readwrite');
        transaction.objectStore('surahs').put({ id: Number(surahId), data, savedAt: Date.now() });
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('Cache IndexedDB tidak dapat disimpan.'));
      });
    } catch (error) {
      console.warn('Ayat tetap dapat dibaca, tetapi cache IndexedDB gagal:', error);
    }
  },

  async toggleVerseAudio(globalVerseNumber, button) {
    if (!this.activeAudio) this.activeAudio = new Audio();
    if (this.activeAudioButton === button && !this.activeAudio.paused) {
      this.activeAudio.pause();
      button.textContent = 'Lanjutkan murottal';
      return;
    }
    if (this.activeAudioButton === button && this.activeAudio.paused && this.activeAudio.src) {
      try {
        await this.activeAudio.play();
        button.textContent = 'Jeda murottal';
      } catch (error) {
        button.textContent = 'Lanjutkan murottal';
        showToast(`Audio tidak dapat dilanjutkan: ${error.message}`);
      }
      return;
    }
    if (this.activeAudioButton) this.activeAudioButton.textContent = 'Putar murottal';
    this.activeAudio.pause();
    this.activeAudioButton = button;
    this.activeAudio.src = `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${globalVerseNumber}.mp3`;
    button.textContent = 'Memuat audio…';
    this.activeAudio.onended = () => {
      button.textContent = 'Putar murottal';
      this.activeAudioButton = null;
    };
    this.activeAudio.onerror = () => {
      button.textContent = 'Putar murottal';
      this.activeAudioButton = null;
      showToast('Audio murottal tidak dapat dimuat.');
    };
    try {
      await this.activeAudio.play();
      button.textContent = 'Jeda murottal';
    } catch (error) {
      button.textContent = 'Putar murottal';
      this.activeAudioButton = null;
      showToast(`Audio tidak dapat diputar: ${error.message}`);
    }
  },

  estimateJuz(surahId, ayah) {
    const current = [Number(surahId), Number(ayah)];
    let juz = 1;
    QURAN_JUZ_STARTS.forEach((start, index) => {
      if (current[0] > start[0] || (current[0] === start[0] && current[1] >= start[1])) juz = index + 1;
    });
    return juz;
  },

  estimatePage(surahId, ayah) {
    let totalBefore = 0;
    for (const chapter of this.chaptersCache) {
      if (chapter.id >= Number(surahId)) break;
      totalBefore += chapter.total_verses;
    }
    const selected = this.chaptersCache.find(ch => ch.id === Number(surahId));
    if (!selected) return 1;
    const verseIndex = totalBefore + Math.max(0, Number(ayah) - 1);
    return Math.max(1, Math.min(604, Math.floor(verseIndex / 6236 * 604) + 1));
  },

  async getVerseMetadata(surahId) {
    const key = String(Number(surahId));
    if (this.verseMetadataCache[key]) return this.verseMetadataCache[key];
    if (this.verseMetadataRequests[key]) return this.verseMetadataRequests[key];
    this.verseMetadataRequests[key] = this.fetchVerseMetadata(key);
    const metadata = await this.verseMetadataRequests[key];
    delete this.verseMetadataRequests[key];
    return metadata;
  },

  async fetchVerseMetadata(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.QURAN_VERSE_META) || '{}');
      if (saved && saved[key] && Array.isArray(saved[key])) {
        this.verseMetadataCache[key] = saved[key];
        return saved[key];
      }
    } catch (_) {}
    try {
      const response = await fetch(`${APP_CONFIG.QURAN_META_API_BASE}/${encodeURIComponent(key)}/quran-uthmani`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      const ayahs = json && json.data && Array.isArray(json.data.ayahs) ? json.data.ayahs : [];
      if (!ayahs.length) throw new Error('metadata ayat kosong');
      const metadata = ayahs.map(ayah => ({
        juz: Number(ayah.juz),
        page: Number(ayah.page)
      }));
      this.verseMetadataCache[key] = metadata;
      const saved = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.QURAN_VERSE_META) || '{}');
      saved[key] = metadata;
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.QURAN_VERSE_META, JSON.stringify(saved));
      return metadata;
    } catch (_) {
      return null;
    }
  },

  async loadRandomDailyAyat() {
    const options = [1, 36, 55, 67, 78, 93, 94, 103, 112];
    const randomSurah = options[Math.floor(Math.random() * options.length)];
    try {
      const response = await fetch(`${APP_CONFIG.QURAN_CDN_BASE}/chapters/id/${randomSurah}.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.verses) || !data.verses.length) return;
      const verse = data.verses[Math.floor(Math.random() * data.verses.length)];
      document.getElementById('todayAyatArab').textContent = verse.text;
      document.getElementById('todayAyatId').textContent = verse.translation;
      document.getElementById('todayAyatRef').textContent = `QS. ${data.transliteration}: ${verse.id}`;
    } catch (_) {
      // HTML menyimpan ayat pilihan statis sebagai fallback offline.
    }
  }
};
