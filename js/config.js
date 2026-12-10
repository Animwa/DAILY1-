const APP_CONFIG = {
  DEFAULT_LAT: -7.5961,
  DEFAULT_LON: 110.9508,
  KAABA_LAT: 21.422487,
  KAABA_LON: 39.826206,

  QURAN_CDN_BASE: 'https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist',
  WEATHER_API_BASE: 'https://api.open-meteo.com/v1/forecast',
  PRAYER_API_BASE: 'https://api.aladhan.com/v1/timings',

  STORAGE_KEYS: {
    API_URL: 'mydaily_gas_url',
    BUDGET_LIMIT: 'mydaily_budget_limit',
    CACHE_DATA: 'mydaily_sheets_cache',
    SESSION_PIN: 'mydaily_session_pin'
  }
};

function getApiUrl() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.API_URL);
  if (saved) return saved;
  if (window.LOCAL_CONFIG && window.LOCAL_CONFIG.GAS_URL) {
    return window.LOCAL_CONFIG.GAS_URL;
  }
  return '';
}

function getSessionPin() {
  return sessionStorage.getItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN) || '';
}

function getBudgetLimit() {
  const saved = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.BUDGET_LIMIT);
  if (saved) return Number(saved) || 2000000;
  if (window.LOCAL_CONFIG && window.LOCAL_CONFIG.BUDGET_LIMIT) {
    return Number(window.LOCAL_CONFIG.BUDGET_LIMIT) || 2000000;
  }
  return 2000000;
}

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().split('T')[0];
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