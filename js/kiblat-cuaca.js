const KiblatCuacaModule = {
  lat: APP_CONFIG.DEFAULT_LAT,
  lon: APP_CONFIG.DEFAULT_LON,
  qiblaBearing: 0,

  init() {
    document.getElementById('btnDetectGPS').addEventListener('click', () => this.detectLocation(true));
    document.getElementById('btnEnableCompass').addEventListener('click', () => this.enableCompass());
    this.detectLocation(false);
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
        this.updateAll(notify ? 'Lokasi GPS diperbarui.' : null);
      },
      () => {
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
    document.getElementById('qiblaStatus').textContent = `Arahkan bagian atas HP ke ${this.qiblaBearing.toFixed(1)}° dari Utara sejati.`;
    document.getElementById('compassNeedle').style.transform = `rotate(${this.qiblaBearing}deg)`;
  },

  async enableCompass() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          showToast('Izin sensor kompas ditolak browser.');
          return;
        }
      }
      window.addEventListener('deviceorientationabsolute', (e) => this.handleOrientation(e), true);
      window.addEventListener('deviceorientation', (e) => this.handleOrientation(e), true);
      showToast('Sensor kompas aktif. Putar perangkat mendatar.');
    } catch (_) {
      showToast('Sensor kompas tidak tersedia di perangkat ini.');
    }
  },

  handleOrientation(event) {
    const heading = event.webkitCompassHeading || (event.alpha !== null ? 360 - event.alpha : null);
    if (heading === null || isNaN(heading)) return;
    const relativeAngle = (this.qiblaBearing - heading + 360) % 360;
    document.getElementById('compassNeedle').style.transform = `rotate(${relativeAngle}deg)`;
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

      const now = new Date();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      let next = prayers[0];
      for (const p of prayers) {
        const [hh, mm] = p.time.split(':').map(Number);
        if (hh * 60 + mm > nowMinutes) {
          next = p;
          break;
        }
      }
      document.getElementById('todayNextPrayerName').textContent = next.name;
      document.getElementById('todayNextPrayerTime').textContent = `Pukul ${next.time} WIB`;
    } catch (_) {
      document.getElementById('todayNextPrayerName').textContent = 'Offline';
    }
  }
};