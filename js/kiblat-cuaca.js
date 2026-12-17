const KiblatCuacaModule = {
  lat: APP_CONFIG.DEFAULT_LAT,
  lon: APP_CONFIG.DEFAULT_LON,
  qiblaBearing: 0,
  heading: null,
  sensorStarted: false,
  hasAbsoluteSensor: false,
  orientationSource: '',
  orientationHandler: null,
  prayerReminderTimer: null,
  prayerCountdownTimer: null,
  prayerTimes: [],
  prayerDataDate: '',
  prayerLastFetchAttemptAt: 0,
  prayerReminderKey: 'mydaily_prayer_reminders',
  prayerLeadKey: 'mydaily_prayer_reminder_lead',

  init() {
    document.getElementById('btnDetectGPS').addEventListener('click', () => this.detectLocation(true));
    document.getElementById('btnEnableCompass').addEventListener('click', () => this.enableCompass());
    const reminderToggle = document.getElementById('prayerReminderToggle');
    const savedReminder = localStorage.getItem(this.prayerReminderKey) === 'true';
    const notificationsReady = 'Notification' in window && Notification.permission === 'granted';
    reminderToggle.checked = savedReminder && notificationsReady;
    if (savedReminder && !notificationsReady) {
      localStorage.setItem(this.prayerReminderKey, 'false');
    }
    const reminderLead = document.getElementById('prayerReminderLead');
    const savedLead = localStorage.getItem(this.prayerLeadKey) || '0';
    reminderLead.value = ['0', '5', '10'].includes(savedLead) ? savedLead : '0';
    reminderToggle.addEventListener('change', () => this.setPrayerReminders(reminderToggle.checked));
    reminderLead.addEventListener('change', () => {
      localStorage.setItem(this.prayerLeadKey, reminderLead.value);
      if (reminderToggle.checked) this.schedulePrayerReminder();
    });
    this.orientationHandler = event => this.handleOrientation(event);
    this.createCompassDial();
    this.updateLocationLabel(false);
    this.calculateQibla();
    this.detectLocation(false);
    this.prayerCountdownTimer = window.setInterval(() => {
      if (this.prayerDataDate !== getTodayISO()) {
        if (Date.now() - this.prayerLastFetchAttemptAt >= 300000) this.fetchPrayerTimes();
        return;
      }
      if (!this.prayerTimes.length) return;
      this.updateNextPrayerCountdown();
    }, 30000);
  },

  createCompassDial() {
    const dial = document.getElementById('compassDial');
    const directions = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    for (let degree = 0; degree < 360; degree += 5) {
      const tick = document.createElement('span');
      tick.className = `compass-tick${degree % 45 === 0 ? ' major' : ''}`;
      tick.style.transform = `rotate(${degree}deg)`;
      dial.appendChild(tick);
    }
    directions.forEach((direction, index) => {
      const label = document.createElement('span');
      const degree = index * 45;
      label.className = 'compass-direction-label';
      label.textContent = direction;
      label.style.transform = `translate(-50%, -50%) rotate(${degree}deg) translateY(-103px) rotate(${-degree}deg)`;
      dial.appendChild(label);
    });
  },

  detectLocation(notify) {
    if (!navigator.geolocation) {
      this.updateAll(notify ? 'GPS tidak didukung browser, memakai lokasi default.' : null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.lat = pos.coords.latitude;
        this.lon = pos.coords.longitude;
        this.updateLocationLabel(true);
        this.updateAll(notify ? 'Lokasi GPS diperbarui.' : null);
      },
      () => {
        this.updateLocationLabel(false);
        this.updateAll(notify ? 'Izin GPS ditolak, memakai lokasi default.' : null);
      },
      { timeout: 6000 }
    );
  },

  updateAll(toastMsg) {
    if (toastMsg) showToast(toastMsg);
    this.calculateQibla();
    this.fetchWeather();
    this.fetchPrayerTimes();
  },

  calculateQibla() {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const toDeg = (rad) => (rad * 180) / Math.PI;

    const phi1 = toRad(this.lat);
    const phi2 = toRad(APP_CONFIG.KAABA_LAT);
    const dLambda = toRad(APP_CONFIG.KAABA_LON - this.lon);

    const y = Math.sin(dLambda) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
    this.qiblaBearing = (toDeg(Math.atan2(y, x)) + 360) % 360;

    document.getElementById('qiblaDegree').textContent = `${this.qiblaBearing.toFixed(1)}°`;
    this.updateCompassDisplay();
  },

  updateLocationLabel(isGps) {
    const source = isGps ? 'GPS' : 'lokasi default';
    document.getElementById('compassLocation').textContent =
      `Lokasi (${source}): ${this.lat.toFixed(3)}, ${this.lon.toFixed(3)}`;
  },

  updateCompassDisplay() {
    const ring = document.getElementById('compassRing');
    const needle = document.getElementById('compassNeedle');
    const headingDegree = document.getElementById('compassHeadingDegree');
    const direction = document.getElementById('compassDirection');
    const alignment = document.getElementById('qiblaAlignment');
    const status = document.getElementById('qiblaStatus');
    const relative = this.heading === null
      ? this.qiblaBearing
      : (this.qiblaBearing - this.heading + 360) % 360;

    needle.style.transform = `rotate(${relative}deg)`;
    document.getElementById('compassDial').style.transform =
      `rotate(${this.heading === null ? 0 : -this.heading}deg)`;

    if (this.heading === null) {
      headingDegree.textContent = '--.-°';
      direction.textContent = 'Belum aktif';
      alignment.textContent = 'Selisih kiblat: aktifkan sensor';
      status.textContent = 'Sensor belum aktif. Aktifkan sensor, lalu kalibrasi dengan menggerakkan HP membentuk angka 8.';
      ring.classList.remove('compass-active');
      return;
    }

    const names = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
    const directionNames = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    const directionIndex = Math.round(this.heading / 45) % 8;
    let delta = (this.qiblaBearing - this.heading + 540) % 360 - 180;
    if (Math.abs(delta) <= 5) {
      alignment.textContent = 'Sudah sejajar kiblat (±5°)';
      alignment.classList.add('aligned');
    } else {
      alignment.textContent = `Selisih ke kiblat: ${Math.abs(delta).toFixed(1)}° ${delta > 0 ? 'ke kanan' : 'ke kiri'}`;
      alignment.classList.remove('aligned');
    }
    headingDegree.textContent = `${this.heading.toFixed(1)}°`;
    direction.textContent = `${directionNames[directionIndex]} · ${names[directionIndex]}`;
    ring.classList.add('compass-active');
    status.textContent = this.orientationSource === 'relative'
      ? 'Sensor orientasi aktif (perkiraan). Jauhkan dari benda logam dan gerakkan HP membentuk angka 8 untuk kalibrasi.'
      : 'Sensor kompas aktif. Jika arah berfluktuasi, gerakkan HP membentuk angka 8 untuk kalibrasi.';
  },

  async enableCompass() {
    try {
      if (typeof DeviceOrientationEvent === 'undefined') {
        document.getElementById('qiblaStatus').textContent =
          'Sensor kompas tidak tersedia. Bearing kiblat dan arah mata angin tetap ditampilkan tanpa arah hadap langsung.';
        showToast('Sensor kompas tidak tersedia di perangkat ini.');
        return;
      }
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          document.getElementById('qiblaStatus').textContent =
            'Izin sensor ditolak. Aktifkan izin perangkat/browser untuk melihat arah hadap, atau gunakan bearing kiblat.';
          showToast('Izin sensor kompas ditolak browser.');
          return;
        }
      }
      if (!this.sensorStarted) {
        window.addEventListener('deviceorientationabsolute', this.orientationHandler, true);
        window.addEventListener('deviceorientation', this.orientationHandler, true);
        this.sensorStarted = true;
      }
      document.getElementById('qiblaStatus').textContent =
        'Menunggu sensor... Pegang HP mendatar dan gerakkan membentuk angka 8 untuk kalibrasi.';
      showToast('Menunggu pembacaan sensor kompas.');
      window.setTimeout(() => {
        if (this.heading === null) {
          document.getElementById('qiblaStatus').textContent =
            'Belum ada data sensor. Periksa izin, HTTPS, dan dukungan perangkat; bearing kiblat tetap tersedia.';
        }
      }, 2500);
    } catch (error) {
      document.getElementById('qiblaStatus').textContent =
        `Sensor tidak dapat diaktifkan: ${error.message || 'izin tidak tersedia'}. Bearing kiblat tetap ditampilkan.`;
      showToast('Sensor kompas gagal diaktifkan.');
    }
  },

  handleOrientation(event) {
    let heading = null;
    if (Number.isFinite(event.webkitCompassHeading)) {
      heading = event.webkitCompassHeading;
      this.orientationSource = 'absolute';
    } else if (event.type === 'deviceorientationabsolute' || event.absolute === true) {
      this.hasAbsoluteSensor = true;
      if (Number.isFinite(event.alpha)) {
        heading = 360 - event.alpha;
        this.orientationSource = 'absolute';
      }
    } else if (event.type === 'deviceorientation' && !this.hasAbsoluteSensor && Number.isFinite(event.alpha)) {
      heading = 360 - event.alpha;
      this.orientationSource = 'relative';
    }
    if (heading === null || !Number.isFinite(heading)) return;

    const target = (heading + 360) % 360;
    if (this.heading === null) {
      this.heading = target;
    } else {
      const shortestDelta = (target - this.heading + 540) % 360 - 180;
      this.heading = (this.heading + shortestDelta * 0.22 + 360) % 360;
    }
    this.updateCompassDisplay();
  },

  async fetchWeather() {
    try {
      const url = `${APP_CONFIG.WEATHER_API_BASE}?latitude=${this.lat}&longitude=${this.lon}&current_weather=true`;
      const res = await fetch(url);
      const data = await res.json();
      const cw = data.current_weather;
      document.getElementById('todayWeatherTemp').textContent = `${Math.round(cw.temperature)}°C`;
      document.getElementById('todayWeatherDesc').textContent = `Angin ${cw.windspeed} km/j · Kode ${cw.weathercode}`;
    } catch (_) {
      document.getElementById('todayWeatherDesc').textContent = 'Cuaca tidak dapat dimuat';
    }
  },

  async fetchPrayerTimes() {
    this.prayerLastFetchAttemptAt = Date.now();
    try {
      const url = `${APP_CONFIG.PRAYER_API_BASE}?latitude=${this.lat}&longitude=${this.lon}&method=20`;
      const res = await fetch(url);
      const json = await res.json();
      const t = json.data.timings;

      const prayers = [
        { name: 'Subuh', time: t.Fajr },
        { name: 'Dzuhur', time: t.Dhuhr },
        { name: 'Ashar', time: t.Asr },
        { name: 'Maghrib', time: t.Maghrib },
        { name: 'Isya', time: t.Isha }
      ];
      this.prayerTimes = prayers;
      this.prayerDataDate = getTodayISO();

      const listEl = document.getElementById('prayerScheduleList');
      listEl.innerHTML = '';
      prayers.forEach(p => {
        const li = document.createElement('li');
        li.className = 'list-row';
        const s1 = document.createElement('span');
        s1.textContent = p.name;
        const s2 = document.createElement('strong');
        s2.textContent = p.time;
        li.append(s1, s2);
        listEl.appendChild(li);
      });

      this.updateNextPrayerCountdown();
      if (document.getElementById('prayerReminderToggle').checked) this.schedulePrayerReminder();
    } catch (_) {
      document.getElementById('todayNextPrayerName').textContent = 'Offline';
      document.getElementById('todayNextPrayerClock').textContent = '--:--';
      document.getElementById('todayNextPrayerTime').textContent = 'Jadwal sholat tidak dapat dimuat.';
    }
  },

  updateNextPrayerCountdown() {
    const now = new Date();
    let nextPrayer = null;
    this.prayerTimes.forEach(prayer => {
      const [hour, minute] = String(prayer.time).split(':').map(Number);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23 ||
          !Number.isInteger(minute) || minute < 0 || minute > 59) return;
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
      if (at <= now) at.setDate(at.getDate() + 1);
      if (!nextPrayer || at < nextPrayer.at) nextPrayer = { ...prayer, at };
    });

    if (!nextPrayer) {
      document.getElementById('todayNextPrayerName').textContent = 'Jadwal belum tersedia';
      document.getElementById('todayNextPrayerClock').textContent = '--:--';
      document.getElementById('todayNextPrayerTime').textContent = 'Periksa kembali koneksi atau lokasi Anda.';
      return;
    }

    const minutesLeft = Math.max(0, Math.ceil((nextPrayer.at.getTime() - now.getTime()) / 60000));
    const hoursLeft = Math.floor(minutesLeft / 60);
    const remainingMinutes = minutesLeft % 60;
    const countdown = hoursLeft
      ? `Dalam ${hoursLeft} jam${remainingMinutes ? ` ${remainingMinutes} menit` : ''}`
      : minutesLeft
        ? `Dalam ${minutesLeft} menit`
        : 'Kurang dari 1 menit';
    document.getElementById('todayNextPrayerName').textContent = nextPrayer.name;
    document.getElementById('todayNextPrayerClock').textContent = nextPrayer.time;
    document.getElementById('todayNextPrayerTime').textContent = `${countdown} · waktu setempat`;
  },

  async setPrayerReminders(enabled) {
    const toggle = document.getElementById('prayerReminderToggle');
    if (!enabled) {
      localStorage.setItem(this.prayerReminderKey, 'false');
      clearTimeout(this.prayerReminderTimer);
      this.prayerReminderTimer = null;
      return;
    }
    if (!('Notification' in window)) {
      toggle.checked = false;
      showToast('Browser ini tidak mendukung notifikasi.');
      return;
    }
    if (!window.isSecureContext) {
      toggle.checked = false;
      showToast('Notifikasi hanya tersedia melalui HTTPS atau localhost.');
      return;
    }
    let permission = Notification.permission;
    try {
      if (permission === 'default') permission = await Notification.requestPermission();
    } catch (error) {
      toggle.checked = false;
      showToast(`Izin notifikasi gagal diminta: ${error.message}`);
      return;
    }
    if (permission !== 'granted') {
      toggle.checked = false;
      localStorage.setItem(this.prayerReminderKey, 'false');
      showToast('Izin notifikasi belum diberikan.');
      return;
    }
    localStorage.setItem(this.prayerReminderKey, 'true');
    showToast('Pengingat aktif saat aplikasi terbuka.');
    if (this.prayerTimes.length) this.schedulePrayerReminder();
  },

  schedulePrayerReminder() {
    clearTimeout(this.prayerReminderTimer);
    if (!document.getElementById('prayerReminderToggle').checked ||
        !('Notification' in window) || Notification.permission !== 'granted' ||
        !this.prayerTimes.length) return;
    const lead = Number(document.getElementById('prayerReminderLead').value) || 0;
    const now = new Date();
    const candidates = [];
    for (let offset = 0; offset <= 1; offset += 1) {
      this.prayerTimes.forEach(prayer => {
        const [hour, minute] = String(prayer.time).split(':').map(Number);
        if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute);
        const notifyAt = new Date(at.getTime() - lead * 60000);
        if (notifyAt.getTime() > now.getTime()) candidates.push({ prayer, notifyAt });
      });
    }
    candidates.sort((a, b) => a.notifyAt - b.notifyAt);
    const next = candidates[0];
    if (!next) return;
    const delay = Math.min(next.notifyAt.getTime() - now.getTime(), 2147480000);
    this.prayerReminderTimer = window.setTimeout(() => {
      this.sendPrayerNotification(next.prayer, lead);
    }, delay);
  },

  async sendPrayerNotification(prayer, lead) {
    if (!document.getElementById('prayerReminderToggle').checked) return;
    const title = `Waktu ${prayer.name}`;
    const body = lead ? `${prayer.name} pukul ${prayer.time} — pengingat ${lead} menit sebelumnya.` : `Waktu sholat ${prayer.name} telah tiba.`;
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration && registration.showNotification) {
          await registration.showNotification(title, { body, tag: `mydaily-prayer-${prayer.name}` });
          return;
        }
      }
      new Notification(title, { body });
    } catch (error) {
      console.error('Notifikasi waktu sholat gagal ditampilkan:', error);
      showToast(`Pengingat gagal ditampilkan: ${error.message}`);
    } finally {
      this.schedulePrayerReminder();
    }
  }
};