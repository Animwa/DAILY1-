document.addEventListener('DOMContentLoaded', async () => {
  registerServiceWorker();
  document.getElementById('headerDate').textContent = formatDateLongID(getTodayISO());
  const topbar = document.querySelector('.topbar');
  const updateTopbarHeight = () => {
    document.documentElement.style.setProperty('--topbar-height', `${topbar.getBoundingClientRect().height}px`);
  };
  updateTopbarHeight();
  if ('ResizeObserver' in window) {
    new ResizeObserver(updateTopbarHeight).observe(topbar);
  } else {
    window.addEventListener('resize', updateTopbarHeight);
  }

  // Navigasi Bottom Tab Bar
  const navItems = document.querySelectorAll('.nav-item');
  const tabPanels = document.querySelectorAll('.tab-panel');
  navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      navItems.forEach(n => n.classList.remove('active'));
      tabPanels.forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      document.getElementById('headerTitle').textContent = btn.dataset.title;
    });
  });

  // Navigasi Sub-Tab
  document.querySelectorAll('.sub-tab').forEach(subBtn => {
    subBtn.addEventListener('click', () => {
      const parent = subBtn.closest('.tab-panel');
      parent.querySelectorAll('.sub-tab').forEach(b => b.classList.remove('active'));
      parent.querySelectorAll('.sub-panel').forEach(p => p.classList.remove('active'));
      subBtn.classList.add('active');
      parent.querySelector(`#${subBtn.dataset.sub}`).classList.add('active');
    });
  });

  // Status Gerigi Tersembunyi & Visibilitas Tombol Admin (Admin Synced)
  const btnSettings = document.getElementById('btnSettings');
  const btnAdminLogout = document.getElementById('btnAdminLogout');
  const headerTrigger = document.getElementById('appHeaderTrigger') || document.querySelector('.topbar > div');
  let adminGearUnlocked = false;
  let tapCount = 0;
  let tapTimer = null;

  function updateAdminUiState() {
    const apiUrl = typeof getApiUrl === 'function' ? getApiUrl().trim() : '';
    const sessionPin = typeof getSessionPin === 'function' ? getSessionPin().trim() : '';
    const isSynced = Boolean(apiUrl) && Boolean(SheetsAPI && SheetsAPI.isSynced);

    if (btnSettings) {
      btnSettings.classList.toggle('hidden', !adminGearUnlocked);
    }

    btnAdminLogout?.classList.toggle('hidden', !(isSynced && Boolean(sessionPin)));
    document.body.classList.toggle('is-synced-admin', isSynced && Boolean(sessionPin));
  }

  function toggleSecretGear() {
    adminGearUnlocked = !adminGearUnlocked;
    updateAdminUiState();
  }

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

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleSecretGear();
    }
  });

  window.updateAdminUiState = updateAdminUiState;

  // Modal Pengaturan URL & PIN Edit
  const modal = document.getElementById('settingsModal');
  const pinControls = document.getElementById('adminPinControls');
  let pendingSettingsResolver = null;
  let settingsAdminMode = false;

  function openSettings(adminMode, resolver) {
    settingsAdminMode = adminMode;
    pendingSettingsResolver = resolver || null;
    pinControls.classList.toggle('hidden', !adminMode);
    document.getElementById('cfgApiUrl').value = getApiUrl();
    document.getElementById('cfgPin').value = adminMode ? getSessionPin() : '';
    modal.showModal();
  }

  function cancelPendingSettings() {
    if (pendingSettingsResolver) {
      const resolve = pendingSettingsResolver;
      pendingSettingsResolver = null;
      resolve(null);
    }
  }

  btnAdminLogout?.addEventListener('click', () => {
    clearSessionPin();
    adminGearUnlocked = false;
    if (pendingSettingsResolver) {
      cancelPendingSettings();
      modal.close();
    }
    updateAdminUiState();
    showToast('Anda telah keluar dari mode admin.');
  });

  window.promptPinForEdit = function () {
    return new Promise((resolve) => {
      openSettings(true, resolve);
    });
  };

  window.promptApiUrlForSync = function () {
    return new Promise((resolve) => {
      openSettings(false, resolve);
    });
  };

  btnSettings?.addEventListener('click', () => {
    openSettings(true);
  });

  document.getElementById('btnCloseSettings').addEventListener('click', () => {
    modal.close();
    updateAdminUiState();
    cancelPendingSettings();
  });

  modal.addEventListener('cancel', cancelPendingSettings);

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pinVal = document.getElementById('cfgPin').value.trim();
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.API_URL, document.getElementById('cfgApiUrl').value.trim());
    if (settingsAdminMode) {
      if (pinVal) {
        setSessionPinForToday(pinVal);
      } else {
        clearSessionPin();
      }
    }
    modal.close();
    updateAdminUiState();

    const syncOk = await fullSync();
    if (pendingSettingsResolver) {
      const resolve = pendingSettingsResolver;
      pendingSettingsResolver = null;
      resolve(settingsAdminMode ? (pinVal || null) : (syncOk ? getApiUrl() : null));
    }
  });

  document.getElementById('btnSync').addEventListener('click', async () => {
    if (!getApiUrl()) {
      await window.promptApiUrlForSync();
      return;
    }
    await fullSync();
  });

  document.getElementById('btnSyncIbadah').addEventListener('click', async () => {
    if (!getApiUrl()) {
      await window.promptApiUrlForSync();
      return;
    }
    await fullSync();
  });

  document.getElementById('btnSyncDhikr').addEventListener('click', async () => {
    if (!getApiUrl()) {
      await window.promptApiUrlForSync();
      return;
    }
    await fullSync();
  });

  // Inisialisasi Modul
  SheetsAPI.loadCache();
  SheetsAPI.initOutbox();
  AppToolsModule.init();
  DoaCustomModule.init();
  TrackerKeuanganModule.init();
  PersonalTrackerModule.init();
  DoaCustomModule.render();
  TrackerKeuanganModule.renderAll();
  PersonalTrackerModule.renderAll();

  QuranModule.init();
  KiblatCuacaModule.init();
  initDatePreviews();

  updateAdminUiState();

  // Baca data tanpa PIN saat startup jika URL sudah tersedia
  if (getApiUrl()) {
    await fullSync();
  }
});

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;

  navigator.serviceWorker.register('./sw.js')
    .catch(error => {
      console.error('Service Worker gagal didaftarkan:', error);
      showToast('Mode offline belum tersedia. Periksa koneksi atau konfigurasi hosting.');
    });
}

async function fullSync() {
  const ok = await SheetsAPI.syncAll();
  if (ok) {
    await PersonalTrackerModule.syncIbadahFromSheets();
    await PersonalTrackerModule.syncDhikrLogsFromSheets();
    DoaCustomModule.render();
    TrackerKeuanganModule.renderAll();
    PersonalTrackerModule.renderAll();
  } else {
    const hasApiUrl = Boolean(getApiUrl());
    PersonalTrackerModule.setIbadahSyncStatus(
      hasApiUrl
        ? 'Spreadsheet tidak dapat dijangkau. Progres tetap tersimpan lokal dan akan dicoba lagi.'
        : 'Progres tersimpan di perangkat. Atur URL spreadsheet untuk menyinkronkannya.',
      hasApiUrl ? 'error' : 'local'
    );
    PersonalTrackerModule.setDhikrSyncStatus(
      hasApiUrl
        ? 'Spreadsheet tidak dapat dijangkau. Progres dzikir tetap lokal dan akan dicoba lagi.'
        : 'Progres dzikir tersimpan di perangkat. Atur URL spreadsheet untuk menyinkronkannya.',
      hasApiUrl ? 'error' : 'local'
    );
  }
  await PersonalTrackerModule.syncCycleFromSheets(false);
  window.updateAdminUiState?.();
}
