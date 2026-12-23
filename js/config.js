const APP_CONFIG = {
  DEFAULT_LAT: -7.5961,
  DEFAULT_LON: 110.9508,
  KAABA_LAT: 21.422487,
  KAABA_LON: 39.826206,

  QURAN_CDN_BASE: 'https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist',
  QURAN_META_API_BASE: 'https://api.alquran.cloud/v1/surah',
  WEATHER_API_BASE: 'https://api.open-meteo.com/v1/forecast',
  PRAYER_API_BASE: 'https://api.aladhan.com/v1/timings',

  STORAGE_KEYS: {
    API_URL: 'mydaily_gas_url',
    BUDGET_LIMIT: 'mydaily_budget_limit',
    CACHE_DATA: 'mydaily_sheets_cache',
    SESSION_PIN: 'mydaily_session_pin',
    OUTBOX: 'mydaily_pending_mutations_v1',
    PERSONAL_TRACKER: 'mydaily_personal_tracker_v1',
    QURAN_INDEX: 'mydaily_quran_index_v1',
    QURAN_VERSE_META: 'mydaily_quran_verse_meta_v1'
  }
};

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().split('T')[0];
}

function getCurrentMonthISO() {
  return getTodayISO().slice(0, 7);
}

function normalizeDateISO(val) {
  if (!val) return '';
  const str = String(val).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const offset = parsed.getTimezoneOffset() * 60000;
    return new Date(parsed.getTime() - offset).toISOString().split('T')[0];
  }
  return str;
}

function formatDateLongID(val) {
  const iso = normalizeDateISO(val);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return String(val || '');

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getFullYear() !== Number(year) ||
      date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day)) {
    return iso;
  }

  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(date);
}

function updateDatePreview(input) {
  if (!input || input.type !== 'date' || !input.id) return;
  const preview = document.getElementById(`date-preview-${input.id}`);
  if (!preview) return;
  preview.textContent = input.value
    ? formatDateLongID(input.value)
    : 'Pilih tanggal untuk menampilkan nama hari.';
}

function initDatePreviews(root = document) {
  root.querySelectorAll('input[type="date"]').forEach(input => {
    if (!input.id) return;
    let preview = document.getElementById(`date-preview-${input.id}`);
    if (!preview) {
      preview = document.createElement('small');
      preview.id = `date-preview-${input.id}`;
      preview.className = 'date-preview';
      preview.setAttribute('aria-live', 'polite');
      const anchor = input.closest('.form-row') || input;
      anchor.insertAdjacentElement('afterend', preview);
    }
    updateDatePreview(input);
  });

  if (window.__datePreviewEventsBound) return;
  window.__datePreviewEventsBound = true;
  ['input', 'change'].forEach(eventName => {
    document.addEventListener(eventName, event => {
      if (event.target && event.target.matches('input[type="date"]')) {
        updateDatePreview(event.target);
      }
    });
  });
  document.addEventListener('reset', event => {
    window.setTimeout(() => {
      if (event.target && typeof event.target.querySelectorAll === 'function') {
        event.target.querySelectorAll('input[type="date"]').forEach(updateDatePreview);
      }
    }, 0);
  });
}

function getApiUrl() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.API_URL);
  if (saved) return saved;
  if (window.LOCAL_CONFIG && window.LOCAL_CONFIG.GAS_URL) {
    return window.LOCAL_CONFIG.GAS_URL;
  }
  return '';
}

const ADMIN_SESSION_TTL_MS = 15 * 60 * 1000;

function setSessionPinForToday(pin) {
  const clean = String(pin || '').trim();
  if (!clean) {
    clearSessionPin();
    return;
  }
  const session = {
    pin: clean,
    expiresAt: Date.now() + ADMIN_SESSION_TTL_MS
  };
  try {
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN, JSON.stringify(session));
    sessionStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
  } catch (_) {}
}

function clearSessionPin() {
  try {
    localStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
    sessionStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
  } catch (_) {}
}

function getSessionPin() {
  try {
    let raw = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
    if (!raw) {
      raw = sessionStorage.getItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
      if (raw) {
        sessionStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
      }
    }
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.pin) {
      const expiresAt = Number(parsed.expiresAt);
      if (Number.isFinite(expiresAt) && Date.now() < expiresAt) {
        return String(parsed.pin).trim();
      }
      // Migrasi kompatibilitas: jika masih format lama { pin, date } untuk hari ini
      if (!Number.isFinite(expiresAt) && parsed.date === getTodayISO()) {
        const clean = String(parsed.pin).trim();
        setSessionPinForToday(clean);
        return clean;
      }
    }
    clearSessionPin();
    return '';
  } catch (_) {
    clearSessionPin();
    return '';
  }
}

function getBudgetLimit() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.BUDGET_LIMIT);
  if (saved) return Number(saved) || 2000000;
  if (window.LOCAL_CONFIG && window.LOCAL_CONFIG.BUDGET_LIMIT) {
    return Number(window.LOCAL_CONFIG.BUDGET_LIMIT) || 2000000;
  }
  return 2000000;
}

function formatRupiah(num) {
  return 'Rp ' + (Number(num) || 0).toLocaleString('id-ID');
}

function showToast(msg) {
  const el = document.getElementById('statusToast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}
