/* ============================================================
   StormWatch Pro - Improved script.js
   - Smart retry with exponential backoff (Render free tier)
   - In-memory cache (5-min TTL) to reduce API calls
   - Connection status banner
   - Skeleton loaders & smooth transitions
   - Debounced search
   - Geolocation with coords-based fallback
   - Auto-refresh every 10 minutes
   - Mobile sidebar toggle
   ============================================================ */

class WeatherApp {
    constructor() {
        // ── API ──────────────────────────────────────────────
        this.API_BASE_URL = 'https://weather-gr2u.onrender.com/api';
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            this.API_BASE_URL = 'http://localhost:3000/api';
        }

        // ── State ────────────────────────────────────────────
        this.currentCity   = localStorage.getItem('lastCity') || 'London';
        this.units         = { temp: 'celsius', wind: 'kmh', pressure: 'hpa' };
        this.theme         = localStorage.getItem('theme') || 'dark';
        this.snowEnabled   = true;
        this.stormEnabled  = true;
        this.currentWeatherData = null;
        this.forecastData       = null;
        this.astronomyData      = null;
        this.charts             = {};
        this.isLoading          = false;
        this.autoRefreshTimer   = null;

        // ── Cache (key -> { data, ts }) ───────────────────────
        this._cache     = {};
        this.CACHE_TTL  = 5 * 60 * 1000; // 5 minutes

        // ── Debounce handle ──────────────────────────────────
        this._searchTimer = null;

        this.init();
    }

    // ════════════════════════════════════════════════════════
    //  INIT
    // ════════════════════════════════════════════════════════
    init() {
        this.cacheDOM();
        this.bindEvents();
        this.applyTheme();
        this.initCharts();
        this.startClock();
        this.initSnowfall();
        this.initStormEffects();
        this.loadInitialData();
    }

    cacheDOM() {
        this.el = {
            loadingScreen    : document.getElementById('loadingScreen'),
            mainContainer    : document.getElementById('mainContainer'),
            snowfall         : document.getElementById('snowfall'),
            stormEffectDiv   : document.getElementById('stormEffect'),

            navItems         : document.querySelectorAll('.nav-item'),
            views            : document.querySelectorAll('.view'),
            themeToggle      : document.getElementById('themeToggle'),
            toggleSnow       : document.getElementById('toggleSnow'),
            toggleStorm      : document.getElementById('toggleStorm'),

            citySearch       : document.getElementById('citySearch'),
            searchSuggestions: document.getElementById('searchSuggestions'),
            detectLocation   : document.getElementById('detectLocation'),
            refreshWeather   : document.getElementById('refreshWeather'),
            currentTime      : document.getElementById('currentTime'),
            weatherStatus    : document.getElementById('weatherStatus'),

            currentCity      : document.getElementById('currentCity'),
            currentTemp      : document.getElementById('currentTemp'),
            feelsLikeTemp    : document.getElementById('feelsLikeTemp'),
            currentCondition : document.getElementById('currentCondition'),
            lastUpdated      : document.getElementById('lastUpdated'),
            windSpeed        : document.getElementById('windSpeed'),
            humidity         : document.getElementById('humidity'),
            pressure         : document.getElementById('pressure'),
            visibility       : document.getElementById('visibility'),
            uvIndex          : document.getElementById('uvIndex'),
            precipitation    : document.getElementById('precipitation'),
            weatherVisual    : document.getElementById('weatherVisual'),

            hourlyForecast   : document.getElementById('hourlyForecast'),
            airQualityStorm  : document.getElementById('airQualityStorm'),

            forecastCity     : document.getElementById('forecastCity'),
            forecastContainer: document.getElementById('forecastContainer'),
            forecastChart    : document.getElementById('forecastChart'),

            radarVisual      : document.getElementById('radarVisual'),

            alertCount       : document.getElementById('alertCount'),
            alertsContainer  : document.getElementById('alertsContainer'),
            noAlerts         : document.getElementById('noAlerts'),

            tempUnit         : document.getElementById('tempUnit'),
            windUnit         : document.getElementById('windUnit'),
            snowEffectChk    : document.getElementById('snowEffect'),
            stormEffectChk   : document.getElementById('stormEffect'),
            animationIntensity: document.getElementById('animationIntensity'),
            stormAlerts      : document.getElementById('stormAlerts'),
            rainNotifications: document.getElementById('rainNotifications'),
            saveSettings     : document.getElementById('saveSettings'),
            resetSettings    : document.getElementById('resetSettings'),

            locationMini     : document.getElementById('currentLocationMini').querySelector('span'),

            errorModal       : document.getElementById('errorModal'),
            errorMessage     : document.getElementById('errorMessage'),
            retryBtn         : document.getElementById('retryBtn'),
            closeError       : document.getElementById('closeError'),
            modalClose       : document.querySelector('.modal-close'),

            menuToggle       : document.getElementById('menuToggle'),
            sidebar          : document.getElementById('sidebar'),
            sidebarOverlay   : document.getElementById('sidebarOverlay'),
        };

        // Legacy alias
        this.elements = this.el;
    }

    bindEvents() {
        // Navigation
        this.el.navItems.forEach(item => {
            item.addEventListener('click', e => {
                e.preventDefault();
                this.switchView(item.dataset.view);
                this.el.navItems.forEach(i => i.classList.remove('active'));
                item.classList.add('active');
                if (window.innerWidth <= 992) this.closeMobileMenu();
            });
        });

        this.el.themeToggle.addEventListener('click', () => this.toggleTheme());
        this.el.toggleSnow.addEventListener('click',  () => this.toggleSnow());
        this.el.toggleStorm.addEventListener('click', () => this.toggleStorm());

        // Search debounced 350ms
        this.el.citySearch.addEventListener('input', () => {
            clearTimeout(this._searchTimer);
            this._searchTimer = setTimeout(() => this.handleSearch(), 350);
        });
        this.el.citySearch.addEventListener('keypress', e => {
            if (e.key === 'Enter') this.searchCity();
        });
        document.addEventListener('click', e => {
            if (!e.target.closest('.search-container')) {
                this.el.searchSuggestions.style.display = 'none';
            }
        });

        this.el.detectLocation.addEventListener('click',  () => this.detectLocation());
        this.el.refreshWeather.addEventListener('click',  () => this.refreshWeather());

        document.querySelectorAll('.time-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.updateHourlyForecast(parseInt(btn.dataset.hours));
            });
        });

        document.querySelectorAll('.radar-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.radar-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.updateRadar(btn.dataset.type);
            });
        });

        this.el.saveSettings.addEventListener('click',  () => this.saveSettings());
        this.el.resetSettings.addEventListener('click', () => this.resetSettings());

        this.el.modalClose.addEventListener('click',  () => this.hideError());
        this.el.retryBtn.addEventListener('click',    () => { this.hideError(); this.loadInitialData(); });
        this.el.closeError.addEventListener('click',  () => this.hideError());

        this.el.snowEffectChk.addEventListener('change',  e => this.toggleSnowEffect(e.target.checked));
        this.el.stormEffectChk.addEventListener('change', e => this.toggleStormEffect(e.target.checked));

        if (this.el.menuToggle) {
            this.el.menuToggle.addEventListener('click', () => this.toggleMobileMenu());
        }
        if (this.el.sidebarOverlay) {
            this.el.sidebarOverlay.addEventListener('click', () => this.closeMobileMenu());
        }
    }

    // ════════════════════════════════════════════════════════
    //  BACKEND CONNECTION
    // ════════════════════════════════════════════════════════

    async makeRequest(endpoint, params, opts) {
        params = params || '';
        opts   = opts   || {};
        var maxRetries  = opts.maxRetries  !== undefined ? opts.maxRetries  : 3;
        var baseTimeout = opts.baseTimeout !== undefined ? opts.baseTimeout : 15000;
        var skipCache   = opts.skipCache   || false;

        var url      = this.API_BASE_URL + endpoint + params;
        var cacheKey = url;

        if (!skipCache) {
            var cached = this._cache[cacheKey];
            if (cached && Date.now() - cached.ts < this.CACHE_TTL) {
                return cached.data;
            }
        }

        var lastError;
        for (var attempt = 0; attempt <= maxRetries; attempt++) {
            var timeout    = baseTimeout + attempt * 5000;
            var controller = new AbortController();
            var timerId    = setTimeout(function(){ controller.abort(); }, timeout);

            try {
                var res = await fetch(url, {
                    headers: { 'Accept': 'application/json' },
                    signal : controller.signal
                });
                clearTimeout(timerId);

                if (!res.ok) throw new Error('HTTP ' + res.status);

                var json = await res.json();
                if (json.success === false) throw new Error(json.message || 'API error');

                var data = json.data || json;
                this._cache[cacheKey] = { data: data, ts: Date.now() };
                this.setConnectionStatus('online');
                return data;

            } catch (err) {
                clearTimeout(timerId);
                lastError = err;

                var isFinal = (attempt === maxRetries);
                if (isFinal) break;

                var delay = Math.pow(2, attempt) * 1000;
                var isTimeout = err.name === 'AbortError';
                var msg = isTimeout
                    ? 'Backend waking up\u2026 retrying in ' + (delay/1000) + 's (' + (attempt+1) + '/' + maxRetries + ')'
                    : 'Connection issue, retrying\u2026 (' + (attempt+1) + '/' + maxRetries + ')';

                this.setConnectionStatus('reconnecting', msg);
                await this._sleep(delay);
            }
        }

        this.setConnectionStatus('offline');
        throw lastError;
    }

    _sleep(ms) { return new Promise(function(r){ setTimeout(r, ms); }); }

    setConnectionStatus(status, message) {
        message = message || '';
        var banner = document.getElementById('connectionBanner');

        if (status === 'online') {
            if (banner) banner.remove();
            return;
        }

        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'connectionBanner';
            banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:20000;padding:10px 20px;font-size:.9rem;font-weight:600;display:flex;align-items:center;justify-content:center;gap:10px;animation:slideDown .3s ease;';
            document.body.prepend(banner);
        }

        if (status === 'reconnecting') {
            banner.style.background = 'linear-gradient(90deg,#f39c12,#e67e22)';
            banner.style.color = 'white';
            banner.innerHTML = '<i class="fas fa-sync-alt fa-spin"></i> ' + (message || 'Reconnecting\u2026');
        } else {
            banner.style.background = 'linear-gradient(90deg,#c0392b,#e74c3c)';
            banner.style.color = 'white';
            banner.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Backend offline \u2014 showing cached data';
        }
    }

    // ════════════════════════════════════════════════════════
    //  DATA LOADING
    // ════════════════════════════════════════════════════════
    async loadInitialData() {
        if (this.isLoading) return;
        this.isLoading = true;
        this.showSkeletons();

        // Silently wake up Render backend
        this.makeRequest('/health', '', { skipCache: true }).catch(function(){});

        try {
            var self = this;
            var cityEnc = encodeURIComponent(this.currentCity);

            var results = await Promise.allSettled([
                this.makeRequest('/weather/current',  '?city=' + cityEnc),
                this.makeRequest('/weather/forecast',  '?city=' + cityEnc + '&days=7'),
                this.makeRequest('/weather/astronomy', '?city=' + cityEnc)
                    .then(function(d){ self.astronomyData = d; }).catch(function(){})
            ]);

            if (results[0].status === 'fulfilled') {
                this.currentWeatherData = results[0].value;
                this.updateCurrentWeather();
                this.updateHourlyForecast(12);
                this.updateAirQualityStorm();
                this.updateWeatherEffects();
            }
            if (results[1].status === 'fulfilled') {
                this.forecastData = results[1].value;
                this.updateForecast();
            }

            if (results[0].status === 'rejected' && results[1].status === 'rejected') {
                throw results[0].reason;
            }

            localStorage.setItem('lastCity', this.currentCity);
            this.hideSkeletons();
            this.el.mainContainer.style.display = 'flex';
            this.scheduleAutoRefresh();

        } catch (err) {
            console.error('loadInitialData failed:', err);
            this.hideSkeletons();
            this.el.mainContainer.style.display = 'flex';
            this.showError(this._friendlyError(err));
        } finally {
            this.isLoading = false;
            this.el.loadingScreen.style.display = 'none';
        }
    }

    async refreshAllData(skipCache) {
        if (skipCache === undefined) skipCache = true;
        if (this.isLoading) return;
        this.isLoading = true;
        this.setConnectionStatus('reconnecting', 'Refreshing weather data\u2026');

        try {
            var self    = this;
            var cityEnc = encodeURIComponent(this.currentCity);

            var results = await Promise.allSettled([
                this.makeRequest('/weather/current',  '?city=' + cityEnc, { skipCache: skipCache }),
                this.makeRequest('/weather/forecast',  '?city=' + cityEnc + '&days=7', { skipCache: skipCache }),
                this.makeRequest('/weather/astronomy', '?city=' + cityEnc, { skipCache: skipCache })
                    .then(function(d){ self.astronomyData = d; }).catch(function(){})
            ]);

            if (results[0].status === 'fulfilled') {
                this.currentWeatherData = results[0].value;
                this.updateCurrentWeather();
                this.updateHourlyForecast(12);
                this.updateAirQualityStorm();
                this.updateWeatherEffects();
            }
            if (results[1].status === 'fulfilled') {
                this.forecastData = results[1].value;
                this.updateForecast();
            }

            localStorage.setItem('lastCity', this.currentCity);
            this.setConnectionStatus('online');
            this.showNotification('Weather data updated!');
            this.scheduleAutoRefresh();

        } catch (err) {
            this.setConnectionStatus('offline');
            this.showNotification('Could not refresh \u2014 showing cached data', 'warning');
        } finally {
            this.isLoading = false;
        }
    }

    scheduleAutoRefresh() {
        clearTimeout(this.autoRefreshTimer);
        var self = this;
        this.autoRefreshTimer = setTimeout(function(){ self.refreshAllData(); }, 10 * 60 * 1000);
    }

    _friendlyError(err) {
        if (!err) return 'Unknown error.';
        if (err.name === 'AbortError') return 'The server is waking up (Render free tier). Please wait ~30 seconds and retry.';
        if (err.message && err.message.includes('Failed to fetch')) return 'Cannot reach the backend. Check your internet connection.';
        return (err.message || 'Failed to load weather data.');
    }

    // ════════════════════════════════════════════════════════
    //  SKELETON LOADERS
    // ════════════════════════════════════════════════════════
    showSkeletons() {
        var skelStyle = 'background:linear-gradient(90deg,rgba(255,255,255,.06) 25%,rgba(255,255,255,.12) 50%,rgba(255,255,255,.06) 75%);background-size:200% 100%;animation:shimmer 1.4s infinite;border-radius:8px;color:transparent !important;pointer-events:none;';

        if (!document.getElementById('shimmerStyle')) {
            var s = document.createElement('style');
            s.id = 'shimmerStyle';
            s.textContent = '@keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}';
            document.head.appendChild(s);
        }

        var els = [this.el.currentTemp, this.el.feelsLikeTemp, this.el.currentCondition,
                   this.el.windSpeed, this.el.humidity, this.el.pressure,
                   this.el.visibility, this.el.uvIndex, this.el.precipitation,
                   this.el.currentCity, this.el.locationMini];
        els.forEach(function(el){ if (el) el.style.cssText += skelStyle; });

        this.el.hourlyForecast.innerHTML = Array(8).fill(
            '<div class="hour-card" style="' + skelStyle + 'width:90px;height:130px;flex-shrink:0;"></div>'
        ).join('');
    }

    hideSkeletons() {
        var els = [this.el.currentTemp, this.el.feelsLikeTemp, this.el.currentCondition,
                   this.el.windSpeed, this.el.humidity, this.el.pressure,
                   this.el.visibility, this.el.uvIndex, this.el.precipitation,
                   this.el.currentCity, this.el.locationMini];
        els.forEach(function(el){ if (el) el.style.cssText = ''; });
    }

    // ════════════════════════════════════════════════════════
    //  WEATHER DISPLAY
    // ════════════════════════════════════════════════════════
    updateCurrentWeather() {
        if (!this.currentWeatherData || !this.currentWeatherData.current) return;
        var loc = this.currentWeatherData.location;
        var cur = this.currentWeatherData.current;

        this.el.currentCity.textContent     = loc.name + ', ' + loc.country;
        this.el.locationMini.textContent    = loc.name;
        this.el.forecastCity.textContent    = loc.name + ', ' + loc.country;
        this.el.currentTemp.textContent     = Math.round(cur.temp_c);
        this.el.feelsLikeTemp.textContent   = Math.round(cur.feelslike_c) + '\u00b0C';
        this.el.currentCondition.textContent = cur.condition.text;
        this.el.weatherStatus.innerHTML     = '<i class="fas fa-cloud"></i><span>' + cur.condition.text + '</span>';

        var t = new Date(cur.last_updated);
        this.el.lastUpdated.textContent = t.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        this.el.windSpeed.textContent     = cur.wind_kph + ' km/h';
        this.el.humidity.textContent      = cur.humidity + '%';
        this.el.pressure.textContent      = cur.pressure_mb + ' hPa';
        this.el.visibility.textContent    = cur.vis_km + ' km';
        this.el.uvIndex.textContent       = cur.uv;
        this.el.precipitation.textContent = cur.precip_mm + ' mm';

        this.updateWeatherVisual(cur.condition.text);

        // Animate stat cards in
        document.querySelectorAll('.stat-item').forEach(function(el, i) {
            el.style.opacity   = '0';
            el.style.transform = 'translateY(12px)';
            setTimeout(function() {
                el.style.transition = 'opacity .4s ease, transform .4s ease';
                el.style.opacity    = '1';
                el.style.transform  = 'translateY(0)';
            }, i * 60);
        });
    }

    updateWeatherVisual(condition) {
        var v = this.el.weatherVisual;
        var c = (condition || '').toLowerCase();

        if (c.includes('snow')) {
            v.innerHTML = '<div class="animated-weather"><div class="cloud" style="width:140px;height:70px;background:rgba(255,255,255,.3);border-radius:70px;position:absolute;top:40px;left:30px;"></div><div class="snowflake" style="position:absolute;top:80px;left:70px;font-size:24px;color:white;animation:snowFall 3s linear infinite;">\u2744</div><div class="snowflake" style="position:absolute;top:100px;left:100px;font-size:20px;color:white;animation:snowFall 4s linear infinite .5s;">\u2744</div><div class="snowflake" style="position:absolute;top:120px;left:50px;font-size:22px;color:white;animation:snowFall 5s linear infinite 1s;">\u2744</div></div>';
        } else if (c.includes('rain') || c.includes('drizzle')) {
            v.innerHTML = '<div class="animated-weather"><div class="cloud" style="width:140px;height:70px;background:rgba(52,152,219,.3);border-radius:70px;position:absolute;top:40px;left:30px;"></div><div style="position:absolute;width:3px;height:20px;background:#3498db;top:100px;left:70px;border-radius:1px;animation:rainFall 1s linear infinite;"></div><div style="position:absolute;width:3px;height:20px;background:#3498db;top:110px;left:90px;border-radius:1px;animation:rainFall 1s linear infinite .2s;"></div><div style="position:absolute;width:3px;height:20px;background:#3498db;top:120px;left:50px;border-radius:1px;animation:rainFall 1s linear infinite .4s;"></div></div>';
        } else if (c.includes('thunder') || c.includes('storm')) {
            v.innerHTML = '<div class="animated-weather"><div class="cloud" style="width:140px;height:70px;background:rgba(44,62,80,.5);border-radius:70px;position:absolute;top:40px;left:30px;"></div><div style="position:absolute;top:100px;left:80px;width:0;height:0;border-left:10px solid transparent;border-right:10px solid transparent;border-top:20px solid #f1c40f;animation:lightningFlash 2s infinite;"></div></div>';
        } else if (c.includes('sunny') || c.includes('clear')) {
            v.innerHTML = '<div class="animated-weather"><div class="sun" style="width:80px;height:80px;background:#f1c40f;border-radius:50%;position:absolute;top:50px;left:60px;box-shadow:0 0 40px rgba(241,196,15,.5);animation:sunPulse 3s ease-in-out infinite;"></div></div>';
        } else if (c.includes('cloud')) {
            v.innerHTML = '<div class="animated-weather"><div class="cloud" style="width:140px;height:70px;background:rgba(255,255,255,.3);border-radius:70px;position:absolute;top:50px;left:30px;animation:cloudMove 20s linear infinite;"></div><div class="cloud" style="width:100px;height:50px;background:rgba(255,255,255,.2);border-radius:50px;position:absolute;top:70px;left:80px;animation:cloudMove 25s linear infinite;"></div></div>';
        } else {
            v.innerHTML = '<div class="animated-weather"><div class="cloud" style="width:140px;height:70px;background:rgba(255,255,255,.25);border-radius:70px;position:absolute;top:50px;left:30px;animation:cloudMove 20s linear infinite;"></div></div>';
        }
    }

    updateHourlyForecast(hours) {
        hours = hours || 12;
        if (!this.forecastData || !this.forecastData.forecast) {
            this.el.hourlyForecast.innerHTML = '<div class="loading-hourly"><p>Hourly forecast unavailable</p></div>';
            return;
        }

        var days = this.forecastData.forecast.forecastday;
        var now  = new Date().getHours();
        var data = days[0].hour.slice(now);

        if (data.length < hours && days[1]) {
            data = data.concat(days[1].hour);
        }
        data = data.slice(0, hours);

        this.el.hourlyForecast.innerHTML = '';
        var self = this;
        data.forEach(function(hour, i) {
            var h    = new Date(hour.time).getHours();
            var icon = self._conditionIcon(hour.condition.text);
            var card = document.createElement('div');
            card.className = 'hour-card';
            card.style.cssText = 'opacity:0;transform:translateY(10px);transition:opacity .35s ease ' + (i*40) + 'ms,transform .35s ease ' + (i*40) + 'ms;';
            card.innerHTML = '<div class="hour-time">' + h + ':00</div><div class="hour-icon"><i class="fas ' + icon + '"></i></div><div class="hour-temp">' + Math.round(hour.temp_c) + '\u00b0</div><div class="hour-precip">' + hour.chance_of_rain + '%</div>';
            self.el.hourlyForecast.appendChild(card);
            requestAnimationFrame(function() {
                card.style.opacity   = '1';
                card.style.transform = 'translateY(0)';
            });
        });
    }

    updateAirQualityStorm() {
        if (!this.currentWeatherData || !this.currentWeatherData.current) {
            this.el.airQualityStorm.innerHTML = '<div class="loading-aqi"><p>Air quality data unavailable</p></div>';
            return;
        }
        var cur = this.currentWeatherData.current;
        var aqiHtml = '';

        if (cur.air_quality) {
            var aqi  = cur.air_quality['us-epa-index'];
            var cls  = aqi <= 2 ? 'aqi-good' : aqi >= 4 ? 'aqi-unhealthy' : 'aqi-moderate';
            var txt  = aqi <= 2 ? 'Good'     : aqi >= 4 ? 'Unhealthy'      : 'Moderate';
            var pm25 = cur.air_quality.pm2_5 ? cur.air_quality.pm2_5.toFixed(1) : '--';
            var pm10 = cur.air_quality.pm10  ? cur.air_quality.pm10.toFixed(1)  : '--';
            var no2  = cur.air_quality.no2   ? cur.air_quality.no2.toFixed(1)   : '--';
            aqiHtml = '<div class="aqi-container"><div class="aqi-title"><i class="fas fa-wind"></i> Air Quality Index</div><div class="aqi-value">' + aqi + '</div><div class="aqi-level ' + cls + '">' + txt + '</div><div class="aqi-details"><div style="margin-bottom:8px;">PM2.5: ' + pm25 + ' \u00b5g/m\u00b3</div><div style="margin-bottom:8px;">PM10: ' + pm10 + ' \u00b5g/m\u00b3</div><div>NO\u2082: ' + no2 + ' \u00b5g/m\u00b3</div></div></div>';
        } else {
            aqiHtml = '<div class="aqi-container"><div class="aqi-title"><i class="fas fa-wind"></i> Air Quality</div><div class="aqi-value">--</div><div class="aqi-level">Data Unavailable</div></div>';
        }

        var cond = (cur.condition.text || '').toLowerCase();
        var idx  = 2;
        if (cond.includes('thunder') || cond.includes('storm')) idx = Math.min(10, 8 + cur.wind_kph / 20);
        else if (cond.includes('rain') || cond.includes('drizzle')) idx = Math.min(10, 5 + cur.precip_mm / 10);
        else if (cond.includes('snow')) idx = 4;
        idx = Math.round(idx);

        var color = idx >= 7 ? '#e74c3c' : idx >= 4 ? '#f39c12' : '#27ae60';
        var level = idx >= 7 ? 'High'    : idx >= 4 ? 'Moderate': 'Low';

        var stormHtml = '<div class="storm-index-container"><div class="storm-index-title"><i class="fas fa-bolt"></i> Storm Index</div><div class="storm-index-value" style="color:' + color + '">' + idx + '/10</div><div style="color:' + color + ';font-weight:600;text-align:center;margin-bottom:20px;">' + level + ' Risk</div><div class="storm-progress"><div class="storm-progress-bar" style="width:' + (idx*10) + '%;background:' + color + ';"></div></div></div>';

        this.el.airQualityStorm.innerHTML = aqiHtml + stormHtml;
    }

    updateForecast() {
        if (!this.forecastData || !this.forecastData.forecast) {
            this.el.forecastContainer.innerHTML = '<div class="loading-forecast"><p>Forecast unavailable</p></div>';
            return;
        }
        this.el.forecastContainer.innerHTML = '';
        var self = this;

        this.forecastData.forecast.forecastday.forEach(function(day, i) {
            var date    = new Date(day.date);
            var dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
            var dayDate = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            var icon    = self._conditionIcon(day.day.condition.text);

            var card = document.createElement('div');
            card.className = 'day-card';
            card.style.cssText = 'opacity:0;transform:translateY(12px);transition:opacity .4s ease ' + (i*60) + 'ms,transform .4s ease ' + (i*60) + 'ms;';
            card.innerHTML = '<div class="day-name">' + dayName + '</div><div class="day-date">' + dayDate + '</div><div class="day-icon"><i class="fas ' + icon + '"></i></div><div class="day-temp-range"><span class="day-temp-high">' + Math.round(day.day.maxtemp_c) + '\u00b0</span><span class="day-temp-low">' + Math.round(day.day.mintemp_c) + '\u00b0</span></div><div class="day-precip">' + day.day.daily_chance_of_rain + '%</div>';
            self.el.forecastContainer.appendChild(card);
            requestAnimationFrame(function() {
                card.style.opacity   = '1';
                card.style.transform = 'translateY(0)';
            });
        });

        this.updateForecastChart();
    }

    updateForecastChart() {
        if (!this.forecastData || !this.charts.forecast) return;
        var days = this.forecastData.forecast.forecastday;
        var labels = days.map(function(d){ return new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }); });
        this.charts.forecast.data.labels = labels;
        this.charts.forecast.data.datasets[0].data = days.map(function(d){ return d.day.maxtemp_c; });
        this.charts.forecast.data.datasets[1].data = days.map(function(d){ return d.day.mintemp_c; });
        this.charts.forecast.update('active');
    }

    // ════════════════════════════════════════════════════════
    //  RADAR
    // ════════════════════════════════════════════════════════
    updateRadar(type) {
        var r    = this.el.radarVisual;
        var base = '<div class="radar-scan"><div class="radar-line"></div></div>';

        if (type === 'precipitation') {
            r.innerHTML = base + '<div class="weather-patterns"><div class="storm-cell" style="top:30%;left:40%;"></div><div class="rain-cell" style="top:50%;left:60%;"></div><div class="snow-cell" style="top:70%;left:30%;"></div><div class="rain-cell" style="top:20%;left:70%;"></div><div class="storm-cell" style="top:60%;left:20%;"></div></div>';
        } else if (type === 'clouds') {
            r.innerHTML = base + '<div class="weather-patterns"><div style="position:absolute;top:30%;left:40%;width:100px;height:60px;background:rgba(255,255,255,.3);border-radius:50px;"></div><div style="position:absolute;top:50%;left:60%;width:80px;height:50px;background:rgba(255,255,255,.4);border-radius:40px;"></div><div style="position:absolute;top:70%;left:30%;width:120px;height:70px;background:rgba(255,255,255,.5);border-radius:60px;"></div></div>';
        } else {
            r.innerHTML = base + '<div class="weather-patterns"><div style="position:absolute;top:20%;left:20%;width:80px;height:80px;background:radial-gradient(circle,rgba(231,76,60,.6),transparent 70%);"></div><div style="position:absolute;top:50%;left:60%;width:60px;height:60px;background:radial-gradient(circle,rgba(241,196,15,.6),transparent 70%);"></div><div style="position:absolute;top:70%;left:30%;width:70px;height:70px;background:radial-gradient(circle,rgba(52,152,219,.6),transparent 70%);"></div></div>';
        }
    }

    // ════════════════════════════════════════════════════════
    //  WEATHER EFFECTS
    // ════════════════════════════════════════════════════════
    updateWeatherEffects() {
        if (!this.currentWeatherData) return;
        var c     = (this.currentWeatherData.current.condition.text || '').toLowerCase();
        var snow  = c.includes('snow');
        var storm = c.includes('thunder') || c.includes('storm') || c.includes('rain');

        this.enableSnowfall(snow && this.snowEnabled);
        this.el.toggleSnow.classList.toggle('active', snow && this.snowEnabled);
        this.el.snowEffectChk.checked = snow && this.snowEnabled;

        this.enableStormEffects(storm && this.stormEnabled);
        this.el.toggleStorm.classList.toggle('active', storm && this.stormEnabled);
        this.el.stormEffectChk.checked = storm && this.stormEnabled;
    }

    initSnowfall() {
        var self = this;
        this._snowInterval = setInterval(function(){ self.createSnowflakes(); }, 300);
    }

    createSnowflakes() {
        if (!this.snowEnabled) return;
        var sf    = this.el.snowfall;
        var flake = document.createElement('div');
        flake.className = 'snowflake';
        var size = Math.random() * 10 + 5;
        var dur  = Math.random() * 5  + 5;
        flake.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + (Math.random()*window.innerWidth) + 'px;opacity:' + (Math.random()*.7+.3) + ';animation:fall ' + dur + 's linear;';
        sf.appendChild(flake);
        setTimeout(function(){ if (flake.parentNode) sf.removeChild(flake); }, dur * 1000);
    }

    initStormEffects() {
        var self = this;
        setInterval(function(){ if (self.stormEnabled && Math.random() > .7) self.createLightning(); }, 5000);
        setInterval(function(){ if (self.stormEnabled) self.createWind(); }, 10000);
    }

    createLightning() {
        var l = document.querySelector('.lightning');
        if (!l) return;
        l.style.animation = 'none';
        void l.offsetWidth;
        l.style.animation = 'lightningFlash 0.5s';
    }

    createWind() {
        var w = document.querySelector('.wind');
        if (!w) return;
        w.style.animation = 'none';
        void w.offsetWidth;
        w.style.animation = 'windBlow 15s linear';
    }

    enableSnowfall(on) {
        this.snowEnabled = on;
        this.el.snowfall.style.display = on ? 'block' : 'none';
        if (!on) this.el.snowfall.innerHTML = '';
    }

    enableStormEffects(on) {
        this.stormEnabled = on;
        this.el.stormEffectDiv.classList.toggle('active', on);
    }

    toggleSnow()  { var v = !this.snowEnabled;  this.enableSnowfall(v);      this.el.toggleSnow.classList.toggle('active', v);  this.el.snowEffectChk.checked  = v; }
    toggleStorm() { var v = !this.stormEnabled; this.enableStormEffects(v);  this.el.toggleStorm.classList.toggle('active', v); this.el.stormEffectChk.checked = v; }
    toggleSnowEffect(c)  { this.enableSnowfall(c);     this.el.toggleSnow.classList.toggle('active', c); }
    toggleStormEffect(c) { this.enableStormEffects(c); this.el.toggleStorm.classList.toggle('active', c); }

    // ════════════════════════════════════════════════════════
    //  SEARCH
    // ════════════════════════════════════════════════════════
    async handleSearch() {
        var q = this.el.citySearch.value.trim();
        if (q.length < 2) { this.el.searchSuggestions.style.display = 'none'; return; }

        try {
            var data = await this.makeRequest('/weather/search', '?query=' + encodeURIComponent(q));
            this.showSearchSuggestions(data);
        } catch (e) {
            this.el.searchSuggestions.style.display = 'none';
        }
    }

    showSearchSuggestions(list) {
        var c = this.el.searchSuggestions;
        if (!list || !list.length) { c.style.display = 'none'; return; }
        c.innerHTML = '';
        var self = this;
        list.slice(0, 8).forEach(function(s) {
            var item = document.createElement('div');
            item.className = 'suggestion-item';
            item.innerHTML = '<div class="suggestion-name">' + s.name + '</div><div class="suggestion-region">' + s.region + ', ' + s.country + '</div>';
            item.addEventListener('click', function() {
                self.currentCity = s.name;
                self.el.citySearch.value = s.name;
                c.style.display = 'none';
                self.refreshAllData();
            });
            c.appendChild(item);
        });
        c.style.display = 'block';
    }

    searchCity() {
        var city = this.el.citySearch.value.trim();
        if (city) { this.currentCity = city; this.refreshAllData(); this.el.searchSuggestions.style.display = 'none'; }
    }

    // ════════════════════════════════════════════════════════
    //  GEOLOCATION
    // ════════════════════════════════════════════════════════
    async detectLocation() {
        if (!navigator.geolocation) { this.showError('Geolocation is not supported by your browser.'); return; }
        this.setConnectionStatus('reconnecting', 'Detecting your location\u2026');

        try {
            var pos = await new Promise(function(res, rej) {
                navigator.geolocation.getCurrentPosition(res, rej, { timeout: 10000, maximumAge: 60000 });
            });
            var lat = pos.coords.latitude;
            var lon = pos.coords.longitude;

            try {
                var data = await this.makeRequest('/weather/current', '?city=' + lat + ',' + lon);
                this.currentWeatherData = data;
                this.currentCity = (data.location && data.location.name) ? data.location.name : (lat + ',' + lon);
                this.el.citySearch.value = this.currentCity;
                this.updateCurrentWeather();
                this.setConnectionStatus('online');

                var self = this;
                this.makeRequest('/weather/forecast', '?city=' + lat + ',' + lon + '&days=7')
                    .then(function(d){ self.forecastData = d; self.updateForecast(); }).catch(function(){});
                return;
            } catch(e) { /* fallback to IP */ }

            try {
                var ip = await this.makeRequest('/weather/ip');
                if (ip && ip.location && ip.location.name) {
                    this.currentCity = ip.location.name;
                    this.el.citySearch.value = this.currentCity;
                }
            } catch(e2) { this.currentCity = 'London'; this.el.citySearch.value = 'London'; }

            this.refreshAllData();

        } catch(e) {
            this.setConnectionStatus('online');
            this.showError('Unable to detect your location. Please enter a city manually.');
        }
    }

    // ════════════════════════════════════════════════════════
    //  REFRESH
    // ════════════════════════════════════════════════════════
    refreshWeather() {
        var self = this;
        this.el.refreshWeather.classList.add('rotating');
        this.refreshAllData(true).finally(function() {
            setTimeout(function(){ self.el.refreshWeather.classList.remove('rotating'); }, 1000);
        });
    }

    // ════════════════════════════════════════════════════════
    //  VIEW SWITCHING
    // ════════════════════════════════════════════════════════
    switchView(name) {
        this.el.views.forEach(function(v) {
            v.classList.remove('active');
            if (v.id === name + 'View') {
                v.classList.add('active');
                v.style.animation = 'none';
                void v.offsetWidth;
                v.style.animation = 'fadeIn .4s ease';
            }
        });
        if (name === 'radar') this.updateRadar('precipitation');
    }

    // ════════════════════════════════════════════════════════
    //  THEME
    // ════════════════════════════════════════════════════════
    toggleTheme() {
        this.theme = this.theme === 'dark' ? 'light' : 'dark';
        localStorage.setItem('theme', this.theme);
        this.applyTheme();
    }

    applyTheme() {
        document.documentElement.setAttribute('data-theme', this.theme);
        var i = this.el.themeToggle.querySelector('i');
        i.className = this.theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }

    // ════════════════════════════════════════════════════════
    //  CHARTS
    // ════════════════════════════════════════════════════════
    initCharts() {
        var ctx = document.getElementById('forecastChart').getContext('2d');
        this.charts.forecast = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    { label: 'High \u00b0C', data: [], borderColor: '#e74c3c', backgroundColor: 'rgba(231,76,60,.12)', tension: 0.4, fill: true, borderWidth: 2, pointBackgroundColor: '#e74c3c', pointRadius: 4 },
                    { label: 'Low \u00b0C',  data: [], borderColor: '#3498db', backgroundColor: 'rgba(52,152,219,.12)', tension: 0.4, fill: true, borderWidth: 2, pointBackgroundColor: '#3498db', pointRadius: 4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: 800, easing: 'easeInOutQuart' },
                plugins: {
                    legend: { position: 'top', labels: { color: '#ecf0f1', font: { size: 12 } } },
                    tooltip: { mode: 'index', intersect: false, backgroundColor: 'rgba(12,36,97,.9)', titleColor: '#f1c40f', bodyColor: '#ecf0f1', borderColor: 'rgba(255,255,255,.1)', borderWidth: 1 }
                },
                interaction: { mode: 'nearest', axis: 'x', intersect: false },
                scales: {
                    x: { grid: { color: 'rgba(255,255,255,.08)' }, ticks: { color: '#ecf0f1' } },
                    y: { grid: { color: 'rgba(255,255,255,.08)' }, ticks: { color: '#ecf0f1' }, title: { display: true, text: 'Temperature (\u00b0C)', color: '#ecf0f1' } }
                }
            }
        });
    }

    // ════════════════════════════════════════════════════════
    //  CLOCK
    // ════════════════════════════════════════════════════════
    startClock() {
        var el = this.el.currentTime;
        var tick = function() {
            el.textContent = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        };
        tick();
        setInterval(tick, 1000);
    }

    // ════════════════════════════════════════════════════════
    //  SETTINGS
    // ════════════════════════════════════════════════════════
    saveSettings() {
        var s = {
            tempUnit: this.el.tempUnit.value, windUnit: this.el.windUnit.value,
            snowEffect: this.el.snowEffectChk.checked, stormEffect: this.el.stormEffectChk.checked,
            animationIntensity: this.el.animationIntensity.value,
            stormAlerts: this.el.stormAlerts.checked, rainNotifications: this.el.rainNotifications.checked
        };
        localStorage.setItem('weatherSettings', JSON.stringify(s));
        this.enableSnowfall(s.snowEffect);
        this.enableStormEffects(s.stormEffect);
        this.showNotification('Settings saved!');
    }

    resetSettings() {
        this.el.tempUnit.value = 'celsius'; this.el.windUnit.value = 'kmh';
        this.el.snowEffectChk.checked = true; this.el.stormEffectChk.checked = true;
        this.el.animationIntensity.value = 'medium';
        this.el.stormAlerts.checked = true; this.el.rainNotifications.checked = false;
        this.enableSnowfall(true); this.enableStormEffects(true);
        this.showNotification('Settings reset to defaults!');
    }

    loadSettings() {
        var raw = localStorage.getItem('weatherSettings');
        if (!raw) return;
        try {
            var s = JSON.parse(raw);
            this.el.tempUnit.value = s.tempUnit || 'celsius';
            this.el.windUnit.value = s.windUnit || 'kmh';
            this.el.snowEffectChk.checked  = s.snowEffect  !== false;
            this.el.stormEffectChk.checked = s.stormEffect !== false;
            this.el.animationIntensity.value = s.animationIntensity || 'medium';
            this.el.stormAlerts.checked = s.stormAlerts !== false;
            this.el.rainNotifications.checked = s.rainNotifications || false;
            this.enableSnowfall(this.el.snowEffectChk.checked);
            this.enableStormEffects(this.el.stormEffectChk.checked);
        } catch(e) { console.warn('Could not parse saved settings'); }
    }

    // ════════════════════════════════════════════════════════
    //  UI HELPERS
    // ════════════════════════════════════════════════════════
    showLoading(show) { this.el.loadingScreen.style.display = show ? 'flex' : 'none'; }
    showError(msg)    { this.el.errorMessage.textContent = msg; this.el.errorModal.classList.add('show'); }
    hideError()       { this.el.errorModal.classList.remove('show'); }

    showNotification(msg, type) {
        type = type || 'success';
        var colors = { success: 'linear-gradient(135deg,#27ae60,#2ecc71)', warning: 'linear-gradient(135deg,#f39c12,#e67e22)', error: 'linear-gradient(135deg,#c0392b,#e74c3c)' };
        var icons  = { success: 'fa-check-circle', warning: 'fa-exclamation-circle', error: 'fa-times-circle' };
        var n = document.createElement('div');
        n.style.cssText = 'position:fixed;top:80px;right:20px;background:' + colors[type] + ';color:white;padding:14px 22px;border-radius:10px;display:flex;align-items:center;gap:10px;box-shadow:0 10px 25px rgba(0,0,0,.3);z-index:20001;font-weight:500;font-size:.95rem;max-width:300px;animation:slideInRight .3s ease,slideOutRight .3s ease 2.7s forwards;';
        n.innerHTML = '<i class="fas ' + icons[type] + '"></i><span>' + msg + '</span>';
        document.body.appendChild(n);
        setTimeout(function(){ n.remove(); }, 3200);
    }

    // ════════════════════════════════════════════════════════
    //  MOBILE MENU
    // ════════════════════════════════════════════════════════
    toggleMobileMenu() {
        var open = this.el.sidebar.classList.contains('active');
        open ? this.closeMobileMenu() : this.openMobileMenu();
    }

    openMobileMenu() {
        this.el.sidebar.classList.add('active');
        this.el.sidebarOverlay.classList.add('active');
        this.el.menuToggle.innerHTML = '<i class="fas fa-times"></i>';
    }

    closeMobileMenu() {
        this.el.sidebar.classList.remove('active');
        this.el.sidebarOverlay.classList.remove('active');
        this.el.menuToggle.innerHTML = '<i class="fas fa-bars"></i>';
    }

    // ════════════════════════════════════════════════════════
    //  UTILITIES
    // ════════════════════════════════════════════════════════
    _conditionIcon(text) {
        var c = (text || '').toLowerCase();
        if (c.includes('snow'))                          return 'fa-snowflake';
        if (c.includes('thunder'))                       return 'fa-bolt';
        if (c.includes('rain') || c.includes('drizzle')) return 'fa-cloud-rain';
        if (c.includes('sunny') || c.includes('clear'))  return 'fa-sun';
        if (c.includes('partly cloudy'))                 return 'fa-cloud-sun';
        if (c.includes('cloud'))                         return 'fa-cloud';
        return 'fa-cloud';
    }
}

// ════════════════════════════════════════════════════════════
//  BOOT
// ════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', function() {
    var style = document.createElement('style');
    style.textContent = [
        '@keyframes fall{0%{transform:translateY(-100px) rotate(0deg);opacity:1}100%{transform:translateY(100vh) rotate(360deg);opacity:0}}',
        '@keyframes slideInRight{from{transform:translateX(110%);opacity:0}to{transform:translateX(0);opacity:1}}',
        '@keyframes slideOutRight{from{transform:translateX(0);opacity:1}to{transform:translateX(110%);opacity:0}}',
        '@keyframes rainFall{0%{transform:translateY(-20px);opacity:0}10%{opacity:1}90%{opacity:1}100%{transform:translateY(100px);opacity:0}}',
        '@keyframes sunPulse{0%,100%{transform:scale(1);opacity:.8}50%{transform:scale(1.1);opacity:1}}',
        '@keyframes lightningFlash{0%,95%{opacity:0}96%,98%{opacity:.8}97%,99%{opacity:.4}100%{opacity:0}}',
        '@keyframes snowFall{0%{transform:translateY(-50px) rotate(0deg);opacity:0}50%{opacity:1}100%{transform:translateY(150px) rotate(360deg);opacity:0}}',
        '@keyframes cloudMove{0%{transform:translateX(-20px)}50%{transform:translateX(20px)}100%{transform:translateX(-20px)}}',
        '@keyframes slideDown{from{transform:translateY(-100%)}to{transform:translateY(0)}}'
    ].join('');
    document.head.appendChild(style);

    try {
        window.weatherApp = new WeatherApp();
        window.weatherApp.loadSettings();
    } catch(err) {
        console.error('Failed to boot WeatherApp:', err);
        document.body.innerHTML = '<div style="display:flex;justify-content:center;align-items:center;height:100vh;flex-direction:column;gap:20px;background:linear-gradient(135deg,#0c2461,#1a2980);color:white;text-align:center;padding:20px;"><h1 style="color:#f1c40f;font-size:2rem;"><i class="fas fa-exclamation-triangle"></i> Initialization Error</h1><p style="font-size:1.1rem;">' + err.message + '</p><button onclick="location.reload()" style="background:#3498db;color:white;border:none;padding:12px 25px;border-radius:8px;cursor:pointer;font-size:1rem;"><i class="fas fa-sync-alt"></i> Reload Page</button></div>';
    }
});
