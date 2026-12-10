(() => {
  const btnSettings = document.getElementById('btnSettings');
  const settingsModal = document.getElementById('settingsModal');
  const settingsForm = document.getElementById('settingsForm');
  const btnCloseSettings = document.getElementById('btnCloseSettings');
  const cfgApiUrl = document.getElementById('cfgApiUrl');
  const cfgPin = document.getElementById('cfgPin');
  const cfgBudget = document.getElementById('cfgBudget');
  const headerTrigger = document.getElementById('appHeaderTrigger');
  const headerTitle = document.getElementById('headerTitle');
  const headerDate = document.getElementById('headerDate');

  let adminGearUnlocked = false;
  let tapCount = 0;
  let tapTimer = null;

  function renderHeaderDate() {
    if (!headerDate) return;
    try {
      const now = new Date();
      headerDate.textContent = now.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch (_) {
      headerDate.textContent = new Date().toISOString().slice(0, 10);
    }
  }

  function updateAdminUiState() {
    const apiUrl = typeof getApiUrl === 'function' ? getApiUrl().trim() : '';
    const sessionPin = typeof getSessionPin === 'function' ? getSessionPin().trim() : '';
    const isSynced = Boolean(apiUrl) && Boolean(window.SheetsAPI && SheetsAPI.isSynced);

    // Ikon gerigi tetap tersembunyi di landing page sampai pemicu rahasia dibuka
    if (btnSettings) {
      btnSettings.classList.toggle('hidden', !adminGearUnlocked);
    }

    // Tulisan/tombol hapus hanya tampil jika sudah tersinkronisasi ke Spreadsheet & PIN sesi aktif
    document.body.classList.toggle('is-synced-admin', isSynced && Boolean(sessionPin));
  }

  function toggleSecretGear() {
    adminGearUnlocked = !adminGearUnlocked;
    updateAdminUiState();
  }

  // Pemicu rahasia 1: 5x tap pada judul/tanggal header dalam 1,5 detik
  headerTrigger?.addEventListener('click', () => {
    tapCount += 1;
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => {
      tapCount = 0;
    }, 1500);

    if (tapCount >= 5) {
      tapCount = 0;
      toggleSecretGear();
    }
  });

  // Pemicu rahasia 2: kombinasi Ctrl + Alt + M
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleSecretGear();
    }
  });

  // Navigasi tab bawah
  document.querySelectorAll('.nav-item').forEach((navBtn) => {
    navBtn.addEventListener('click', () => {
      const targetTab = navBtn.getAttribute('data-tab');
      const titleText = navBtn.getAttribute('data-title');

      document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
      navBtn.classList.add('active');

      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === `tab-${targetTab}`);
      });

      if (headerTitle && titleText) {
        headerTitle.textContent = titleText;
      }
    });
  });

  // Sub-tab navigasi
  document.querySelectorAll('.sub-nav').forEach((subNav) => {
    subNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.sub-tab');
      if (!btn) return;
      const subId = btn.getAttribute('data-sub');
      const parentSection = subNav.parentElement;

      subNav.querySelectorAll('.sub-tab').forEach((t) => t.classList.remove('active'));
      btn.classList.add('active');

      parentSection?.querySelectorAll('.sub-panel').forEach((sp) => {
        sp.classList.toggle('active', sp.id === subId);
      });
    });
  });

  // Modal pengaturan
  btnSettings?.addEventListener('click', () => {
    if (!settingsModal) return;
    if (cfgApiUrl && typeof getApiUrl === 'function') {
      cfgApiUrl.value = getApiUrl();
    }
    if (cfgPin && typeof getSessionPin === 'function') {
      cfgPin.value = getSessionPin();
    }
    if (cfgBudget && window.APP_CONFIG?.STORAGE_KEYS?.BUDGET) {
      cfgBudget.value = localStorage.getItem(APP_CONFIG.STORAGE_KEYS.BUDGET) || '2000000';
    }
    if (typeof settingsModal.showModal === 'function') {
      settingsModal.showModal();
    } else {
      settingsModal.setAttribute('open', '');
    }
  });

  btnCloseSettings?.addEventListener('click', () => {
    if (!settingsModal) return;
    if (typeof settingsModal.close === 'function') {
      settingsModal.close();
    } else {
      settingsModal.removeAttribute('open');
    }
  });

  settingsForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (cfgApiUrl && window.APP_CONFIG?.STORAGE_KEYS?.API_URL) {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.API_URL, cfgApiUrl.value.trim());
    }
    if (cfgPin && window.APP_CONFIG?.STORAGE_KEYS?.SESSION_PIN) {
      const pinVal = cfgPin.value.trim();
      if (pinVal) {
        sessionStorage.setItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN, pinVal);
      } else {
        sessionStorage.removeItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN);
      }
    }
    if (cfgBudget && window.APP_CONFIG?.STORAGE_KEYS?.BUDGET) {
      localStorage.setItem(APP_CONFIG.STORAGE_KEYS.BUDGET, cfgBudget.value.trim() || '2000000');
    }
    updateAdminUiState();
    if (settingsModal) {
      if (typeof settingsModal.close === 'function') {
        settingsModal.close();
      } else {
        settingsModal.removeAttribute('open');
      }
    }
  });

  window.updateAdminUiState = updateAdminUiState;

  document.addEventListener('DOMContentLoaded', () => {
    renderHeaderDate();
    updateAdminUiState();
  });

  renderHeaderDate();
  updateAdminUiState();
})();