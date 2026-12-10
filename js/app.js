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

  // Modal Pengaturan URL, PIN Edit & Anggaran
  const modal = document.getElementById('settingsModal');
  let pendingPinResolver = null;

  window.promptPinForEdit = function () {
    return new Promise((resolve) => {
      pendingPinResolver = resolve;
      document.getElementById('cfgApiUrl').value = getApiUrl();
      document.getElementById('cfgPin').value = '';
      document.getElementById('cfgBudget').value = getBudgetLimit();
      modal.showModal();
    });
  };

  document.getElementById('btnSettings').addEventListener('click', () => {
    document.getElementById('cfgApiUrl').value = getApiUrl();
    document.getElementById('cfgPin').value = getSessionPin();
    document.getElementById('cfgBudget').value = getBudgetLimit();
    modal.showModal();
  });

  document.getElementById('btnCloseSettings').addEventListener('click', () => {
    modal.close();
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
      sessionStorage.setItem(APP_CONFIG.STORAGE_KEYS.SESSION_PIN, pinVal);
    }
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.BUDGET_LIMIT, document.getElementById('cfgBudget').value);
    modal.close();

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
}