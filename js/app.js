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
  const activateSubTab = subId => {
    if (!subId) return;
    const subPanel = document.getElementById(subId);
    const parent = subPanel?.closest('.tab-panel');
    const subButton = parent?.querySelector(`.sub-tab[data-sub="${subId}"]`);
    if (!parent || !subButton) return;
    parent.querySelectorAll('.sub-tab').forEach(button => {
      button.classList.remove('active');
      button.setAttribute('aria-selected', 'false');
      button.tabIndex = -1;
    });
    parent.querySelectorAll('.sub-panel').forEach(panel => panel.classList.remove('active'));
    subButton.classList.add('active');
    subButton.setAttribute('aria-selected', 'true');
    subButton.tabIndex = 0;
    if (!subButton.id) subButton.id = `${subId}-tab`;
    subPanel.setAttribute('role', 'tabpanel');
    subPanel.setAttribute('aria-labelledby', subButton.id);
    subPanel.classList.add('active');
    subButton.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  const activateTab = (tabId, subId) => {
    const navButton = Array.from(navItems).find(button => button.dataset.tab === tabId);
    const panel = document.getElementById(`tab-${tabId}`);
    if (!navButton || !panel) return;
    navItems.forEach(button => {
      button.classList.remove('active');
      button.removeAttribute('aria-current');
    });
    tabPanels.forEach(tabPanel => tabPanel.classList.remove('active'));
    navButton.classList.add('active');
    navButton.setAttribute('aria-current', 'page');
    panel.classList.add('active');
    document.getElementById('headerTitle').textContent = navButton.dataset.title;
    if (subId) activateSubTab(subId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  navItems.forEach(button => {
    button.addEventListener('click', () => activateTab(button.dataset.tab));
    if (button.classList.contains('active')) button.setAttribute('aria-current', 'page');
  });

  document.querySelectorAll('.sub-tab').forEach(subButton => {
    const tabList = subButton.closest('.sub-nav');
    tabList?.setAttribute('role', 'tablist');
    tabList?.setAttribute('aria-orientation', 'horizontal');
    subButton.setAttribute('role', 'tab');
    subButton.setAttribute('aria-selected', String(subButton.classList.contains('active')));
    subButton.tabIndex = subButton.classList.contains('active') ? 0 : -1;
    if (!subButton.id) subButton.id = `${subButton.dataset.sub}-tab`;
    const subPanel = document.getElementById(subButton.dataset.sub);
    if (subPanel) {
      subPanel.setAttribute('role', 'tabpanel');
      subPanel.setAttribute('aria-labelledby', subButton.id);
    }
    subButton.addEventListener('click', () => activateSubTab(subButton.dataset.sub));
    subButton.addEventListener('keydown', event => {
      const buttons = Array.from(tabList.querySelectorAll('.sub-tab'));
      const index = buttons.indexOf(subButton);
      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = buttons.length - 1;
      else return;
      event.preventDefault();
      buttons[nextIndex].focus();
      activateSubTab(buttons[nextIndex].dataset.sub);
    });
  });

  document.querySelectorAll('[data-shortcut-tab]').forEach(button => {
    button.addEventListener('click', () => {
      activateTab(button.dataset.shortcutTab, button.dataset.shortcutSub);
      const focusTarget = button.dataset.shortcutTab === 'keuangan'
        ? document.getElementById('finJenis')
        : button.dataset.shortcutSub === 'tr-habit'
          ? document.getElementById('habitDatePicker')
          : button.dataset.shortcutSub === 'tr-kalender'
            ? document.getElementById('calJudul')
            : button.dataset.shortcutSub === 'tr-target'
              ? document.getElementById('targetJudul')
              : null;
      window.setTimeout(() => focusTarget?.focus(), 150);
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

  const updateSyncIndicator = () => {
    const badge = document.getElementById('syncStatusBadge');
    if (!badge) return;
    const pendingCount = SheetsAPI.getOutbox().length;
    let state;
    let label;
    if (!navigator.onLine) {
      state = 'offline';
      label = 'Offline';
    } else if (pendingCount) {
      state = 'waiting';
      label = `${pendingCount} tertunda`;
    } else if (SheetsAPI.isSyncing) {
      state = 'syncing';
      label = 'Menyinkronkan';
    } else if (!getApiUrl()) {
      state = 'disconnected';
      label = 'Belum tersambung';
    } else if (SheetsAPI.isSynced) {
      state = 'synced';
      label = 'Tersinkron';
    } else {
      state = 'disconnected';
      label = 'Belum sinkron';
    }
    badge.dataset.state = state;
    badge.textContent = label;
    badge.title = pendingCount
      ? `${pendingCount} perubahan menunggu sinkronisasi`
      : `Status sinkronisasi: ${label}`;
    badge.setAttribute('aria-label', badge.title);
  };
  window.updateSyncIndicator = updateSyncIndicator;
  window.addEventListener('mydaily-sync-change', updateSyncIndicator);
  window.addEventListener('mydaily-outbox-change', updateSyncIndicator);
  window.addEventListener('online', updateSyncIndicator);
  window.addEventListener('offline', updateSyncIndicator);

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
  updateSyncIndicator();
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
    PersonalTrackerModule.syncWellnessFromSheets();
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
