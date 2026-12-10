document.addEventListener('DOMContentLoaded', async () => {
  const dateFmt = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  document.getElementById('headerDate').textContent = dateFmt.format(new Date());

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
  let pendingPinResolver = null;

  btnAdminLogout?.addEventListener('click', () => {
    clearSessionPin();
    adminGearUnlocked = false;
    if (pendingPinResolver) {
      pendingPinResolver(null);
      pendingPinResolver = null;
      modal.close();
    }
    updateAdminUiState();
    showToast('Anda telah keluar dari mode admin.');
  });

  window.promptPinForEdit = function () {
    return new Promise((resolve) => {
      pendingPinResolver = resolve;
      document.getElementById('cfgApiUrl').value = getApiUrl();
      document.getElementById('cfgPin').value = getSessionPin();
      modal.showModal();
    });
  };

  btnSettings?.addEventListener('click', () => {
    document.getElementById('cfgApiUrl').value = getApiUrl();
    document.getElementById('cfgPin').value = getSessionPin();
    modal.showModal();
  });

  document.getElementById('btnCloseSettings').addEventListener('click', () => {
    modal.close();
    updateAdminUiState();
    if (pendingPinResolver) {
      pendingPinResolver(null);
      pendingPinResolver = null;
    }
  });

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pinVal = document.getElementById('cfgPin').value.trim();
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.API_URL, document.getElementById('cfgApiUrl').value.trim());
    if (pinVal) {
      setSessionPinForToday(pinVal);
    } else {
      clearSessionPin();
    }
    modal.close();
    updateAdminUiState();

    if (pendingPinResolver) {
      const resolve = pendingPinResolver;
      pendingPinResolver = null;
      resolve(pinVal || null);
    } else {
      await fullSync();
    }
  });

  document.getElementById('btnSync').addEventListener('click', () => fullSync());

  // Inisialisasi Modul
  SheetsAPI.loadCache();
  DoaCustomModule.init();
  TrackerKeuanganModule.init();
  DoaCustomModule.render();
  TrackerKeuanganModule.renderAll();

  QuranModule.init();
  KiblatCuacaModule.init();

  updateAdminUiState();

  // Baca data tanpa PIN saat startup jika URL sudah tersedia
  if (getApiUrl()) {
    await fullSync();
  }
});

async function fullSync() {
  const ok = await SheetsAPI.syncAll();
  if (ok) {
    DoaCustomModule.render();
    TrackerKeuanganModule.renderAll();
  }
  window.updateAdminUiState?.();
}
