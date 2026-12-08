/**
 * Device location/timezone detection, real-time FX conversion from IDR, and time-aware greetings.
 */

(function (global) {
  const CURRENCY_STORAGE_KEY = 'agency_hub_currency_v1';
  const FX_CACHE_KEY = 'agency_hub_fx_cache_v1';
  const FX_TTL_MS = 60 * 60 * 1000;

  const SUPPORTED_CURRENCIES = {
    IDR: { code: 'IDR', symbol: 'Rp ', decimals: 0, locale: 'id-ID', label: 'IDR (Rp)' },
    USD: { code: 'USD', symbol: '$', decimals: 2, locale: 'en-US', label: 'USD ($)' },
    SGD: { code: 'SGD', symbol: 'S$', decimals: 2, locale: 'en-SG', label: 'SGD (S$)' },
    MYR: { code: 'MYR', symbol: 'RM ', decimals: 2, locale: 'ms-MY', label: 'MYR (RM)' },
    EUR: { code: 'EUR', symbol: '€', decimals: 2, locale: 'de-DE', label: 'EUR (€)' },
    GBP: { code: 'GBP', symbol: '£', decimals: 2, locale: 'en-GB', label: 'GBP (£)' },
    AUD: { code: 'AUD', symbol: 'A$', decimals: 2, locale: 'en-AU', label: 'AUD (A$)' },
    JPY: { code: 'JPY', symbol: '¥', decimals: 0, locale: 'ja-JP', label: 'JPY (¥)' }
  };

  // Baseline rates per 1 IDR used before/when live rates are fetched
  const BASELINE_RATES_FROM_IDR = {
    IDR: 1,
    USD: 0.000062,
    SGD: 0.000083,
    MYR: 0.000278,
    EUR: 0.000058,
    GBP: 0.000049,
    AUD: 0.000096,
    JPY: 0.0094
  };

  const TZ_META = {
    'Asia/Jakarta': { city: 'Jakarta', abbr: 'WIB', country: 'ID', currency: 'IDR', lang: 'id' },
    'Asia/Pontianak': { city: 'Pontianak', abbr: 'WIB', country: 'ID', currency: 'IDR', lang: 'id' },
    'Asia/Makassar': { city: 'Makassar', abbr: 'WITA', country: 'ID', currency: 'IDR', lang: 'id' },
    'Asia/Jayapura': { city: 'Jayapura', abbr: 'WIT', country: 'ID', currency: 'IDR', lang: 'id' },
    'Asia/Singapore': { city: 'Singapore', abbr: 'SGT', country: 'SG', currency: 'SGD', lang: 'en' },
    'Asia/Kuala_Lumpur': { city: 'Kuala Lumpur', abbr: 'MYT', country: 'MY', currency: 'MYR', lang: 'en' },
    'Asia/Kuching': { city: 'Kuching', abbr: 'MYT', country: 'MY', currency: 'MYR', lang: 'en' },
    'Asia/Tokyo': { city: 'Tokyo', abbr: 'JST', country: 'JP', currency: 'JPY', lang: 'en' },
    'Europe/London': { city: 'London', abbr: 'GMT', country: 'GB', currency: 'GBP', lang: 'en' }
  };

  let fxRates = Object.assign({}, BASELINE_RATES_FROM_IDR);
  let fxUpdatedAt = 0;
  let fxSource = 'baseline';
  let fxFetchPromise = null;

  function detectDeviceRegion() {
    let tz = '';
    try {
      tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').trim();
    } catch (e) { }

    const langs = [];
    try {
      if (typeof navigator !== 'undefined') {
        if (Array.isArray(navigator.languages)) langs.push(...navigator.languages);
        if (navigator.language) langs.push(navigator.language);
      }
    } catch (e) { }
    const primaryLocale = String(langs[0] || '').trim();
    const lowerLocale = primaryLocale.toLowerCase();

    if (tz && TZ_META[tz]) {
      const m = TZ_META[tz];
      return {
        timezone: tz,
        city: m.city,
        abbr: m.abbr,
        locationLabel: m.abbr ? (m.city + ' (' + m.abbr + ')') : m.city,
        country: m.country,
        suggestedCurrency: m.currency,
        suggestedLang: m.lang
      };
    }

    let city = 'Lokal';
    if (tz && tz.includes('/')) {
      city = tz.split('/').pop().replace(/_/g, ' ');
    }

    let suggestedCurrency = 'IDR';
    let suggestedLang = 'id';
    if (tz.startsWith('Australia/') || lowerLocale.endsWith('-au')) {
      suggestedCurrency = 'AUD';
      suggestedLang = 'en';
    } else if (tz.startsWith('Europe/London') || lowerLocale.endsWith('-gb')) {
      suggestedCurrency = 'GBP';
      suggestedLang = 'en';
    } else if (tz.startsWith('Europe/')) {
      suggestedCurrency = 'EUR';
      suggestedLang = 'en';
    } else if (tz.startsWith('America/') || lowerLocale.endsWith('-us')) {
      suggestedCurrency = 'USD';
      suggestedLang = 'en';
    } else if (tz === 'Asia/Tokyo' || lowerLocale.startsWith('ja')) {
      suggestedCurrency = 'JPY';
      suggestedLang = 'en';
    } else if (lowerLocale.endsWith('-sg')) {
      suggestedCurrency = 'SGD';
      suggestedLang = 'en';
    } else if (lowerLocale.endsWith('-my')) {
      suggestedCurrency = 'MYR';
      suggestedLang = lowerLocale.startsWith('ms') ? 'id' : 'en';
    } else if (lowerLocale && !lowerLocale.startsWith('id') && !lowerLocale.startsWith('jv') && !lowerLocale.startsWith('su')) {
      suggestedLang = 'en';
      suggestedCurrency = 'USD';
    }

    return {
      timezone: tz || 'Local',
      city,
      abbr: '',
      locationLabel: city,
      country: '',
      suggestedCurrency,
      suggestedLang
    };
  }

  function normalizeCurrencyCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, clean) ? clean : 'IDR';
  }

  function loadFxCache() {
    try {
      if (!global.localStorage) return;
      const raw = global.localStorage.getItem(FX_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.rates && typeof parsed.rates === 'object') {
        fxRates = Object.assign({}, BASELINE_RATES_FROM_IDR, parsed.rates, { IDR: 1 });
        fxUpdatedAt = Number(parsed.updatedAt) || 0;
        fxSource = parsed.source || 'cache';
      }
    } catch (e) { }
  }

  function detectInitialCurrency() {
    try {
      const qs = new URLSearchParams(global.location ? global.location.search : '').get('currency');
      if (qs && Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, qs.trim().toUpperCase())) {
        return qs.trim().toUpperCase();
      }
      const saved = global.localStorage ? global.localStorage.getItem(CURRENCY_STORAGE_KEY) : '';
      if (saved && Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, saved.trim().toUpperCase())) {
        return saved.trim().toUpperCase();
      }
    } catch (e) { }
    return detectDeviceRegion().suggestedCurrency || 'IDR';
  }

  loadFxCache();
  let currentCurrency = detectInitialCurrency();

  function dispatchCurrencyChanged() {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('agencyhub:currency-changed', {
          detail: { currency: currentCurrency, rates: fxRates, source: fxSource, updatedAt: fxUpdatedAt }
        }));
      }
    } catch (e) { }
  }

  async function fetchWithTimeout(url, ms) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms || 6000) : null;
    try {
      const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined });
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function refreshLiveRates(force) {
    if (!force && fxUpdatedAt && (Date.now() - fxUpdatedAt) < FX_TTL_MS) return fxRates;
    if (fxFetchPromise) return fxFetchPromise;
    if (typeof fetch !== 'function') return fxRates;

    fxFetchPromise = (async () => {
      const next = {};
      try {
        const data = await fetchWithTimeout('https://open.er-api.com/v6/latest/IDR', 6000);
        if (data && data.result === 'success' && data.rates) {
          Object.keys(SUPPORTED_CURRENCIES).forEach(code => {
            const v = Number(data.rates[code]);
            if (Number.isFinite(v) && v > 0) next[code] = v;
          });
        }
      } catch (e) {
        try {
          const data2 = await fetchWithTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/idr.json', 6000);
          const idrMap = data2 && data2.idr;
          if (idrMap && typeof idrMap === 'object') {
            Object.keys(SUPPORTED_CURRENCIES).forEach(code => {
              const v = Number(idrMap[code.toLowerCase()]);
              if (Number.isFinite(v) && v > 0) next[code] = v;
            });
          }
        } catch (e2) { }
      }

      if (Object.keys(next).length > 1) {
        fxRates = Object.assign({}, BASELINE_RATES_FROM_IDR, next, { IDR: 1 });
        fxUpdatedAt = Date.now();
        fxSource = 'live';
        try {
          if (global.localStorage) {
            global.localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ rates: fxRates, updatedAt: fxUpdatedAt, source: 'live' }));
          }
        } catch (e) { }
        dispatchCurrencyChanged();
      }
      fxFetchPromise = null;
      return fxRates;
    })();

    return fxFetchPromise;
  }

  function getCurrency() {
    return currentCurrency;
  }

  function getSupportedCurrencies() {
    return Object.keys(SUPPORTED_CURRENCIES).map(k => SUPPORTED_CURRENCIES[k]);
  }

  function getRate(targetCode) {
    const code = normalizeCurrencyCode(targetCode || currentCurrency);
    if (code === 'IDR') return 1;
    const r = Number(fxRates[code]);
    return (Number.isFinite(r) && r > 0) ? r : (BASELINE_RATES_FROM_IDR[code] || 1);
  }

  function convertFromIdr(idrAmount, targetCode) {
    const n = Number(idrAmount) || 0;
    const code = normalizeCurrencyCode(targetCode || currentCurrency);
    if (code === 'IDR') return Math.round(n);
    return n * getRate(code);
  }

  function formatIdrExact(idrAmount) {
    const n = Math.round(Number(idrAmount) || 0);
    const absStr = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-Rp ' : 'Rp ') + absStr;
  }

  function formatAmount(idrAmount, opts) {
    const o = opts || {};
    const code = o.forceIdr ? 'IDR' : normalizeCurrencyCode(o.currency || currentCurrency);
    if (code === 'IDR') return formatIdrExact(idrAmount);

    const meta = SUPPORTED_CURRENCIES[code];
    const converted = convertFromIdr(idrAmount, code);
    const neg = converted < 0;
    const absVal = Math.abs(converted);
    const dec = meta.decimals;

    if (dec === 0) {
      const intStr = String(Math.round(absVal)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return (neg ? '-' : '') + meta.symbol + intStr;
    }

    try {
      const formatted = new Intl.NumberFormat(meta.locale || 'en-US', {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec
      }).format(absVal);
      return (neg ? '-' : '') + meta.symbol + formatted;
    } catch (e) {
      return (neg ? '-' : '') + meta.symbol + absVal.toFixed(dec);
    }
  }

  function setCurrency(nextCode) {
    const clean = normalizeCurrencyCode(nextCode);
    currentCurrency = clean;
    try {
      if (global.localStorage) global.localStorage.setItem(CURRENCY_STORAGE_KEY, clean);
    } catch (e) { }
    syncCurrencySelects();
    dispatchCurrencyChanged();
    if (clean !== 'IDR') refreshLiveRates(false);
  }

  function syncCurrencySelects() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-currency-select]').forEach(sel => {
      if (sel.value !== currentCurrency) sel.value = currentCurrency;
    });
  }

  function bindCurrencySwitcher() {
    if (typeof document === 'undefined') return;
    const optsHtml = getSupportedCurrencies()
      .map(c => '<option value="' + c.code + '">' + c.label + '</option>')
      .join('');
    document.querySelectorAll('[data-currency-select]').forEach(sel => {
      if (!sel.options || sel.options.length === 0) {
        sel.innerHTML = optsHtml;
      }
      sel.value = currentCurrency;
    });
    document.addEventListener('change', (e) => {
      const sel = e.target && e.target.closest && e.target.closest('[data-currency-select]');
      if (!sel) return;
      setCurrency(sel.value);
    });
    if (currentCurrency !== 'IDR') {
      refreshLiveRates(false);
    }
  }

  function getGreetingInfo(lang, nowDate) {
    const d = (nowDate && typeof nowDate.getHours === 'function') ? nowDate : new Date();
    const h = d.getHours();
    const min = String(d.getMinutes()).padStart(2, '0');
    const hrStr = String(h).padStart(2, '0');
    const clockStr = hrStr + ':' + min;
    const isEnLang = String(lang || '').toLowerCase() === 'en';
    const region = detectDeviceRegion();

    let periodKey = 'night';
    let salutation = '';
    if (isEnLang) {
      if (h >= 4 && h < 12) { periodKey = 'morning'; salutation = 'Good Morning'; }
      else if (h >= 12 && h < 17) { periodKey = 'afternoon'; salutation = 'Good Afternoon'; }
      else { periodKey = 'evening'; salutation = 'Good Evening'; }
    } else {
      if (h >= 4 && h < 11) { periodKey = 'morning'; salutation = 'Selamat Pagi'; }
      else if (h >= 11 && h < 15) { periodKey = 'day'; salutation = 'Selamat Siang'; }
      else if (h >= 15 && h < 18) { periodKey = 'afternoon'; salutation = 'Selamat Sore'; }
      else { periodKey = 'night'; salutation = 'Selamat Malam'; }
    }

    return {
      periodKey,
      salutation,
      clockStr,
      locationLabel: region.locationLabel || region.timezone,
      timezone: region.timezone
    };
  }

  global.AgencyHubCurrency = {
    SUPPORTED_CURRENCIES,
    detectDeviceRegion,
    getCurrency,
    setCurrency,
    getRate,
    convertFromIdr,
    formatAmount,
    formatIdrExact,
    refreshLiveRates,
    bindCurrencySwitcher,
    syncCurrencySelects,
    getGreetingInfo,
    getFxMeta: () => ({ source: fxSource, updatedAt: fxUpdatedAt })
  };
})(window);
