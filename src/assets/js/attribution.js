// Сохраняет рекламные параметры до перехода пользователя к форме заявки.
(() => {
  const STORAGE_KEY = 'vin_scan_attribution';
  const PARAM_NAMES = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'yclid'];
  const params = new URLSearchParams(window.location.search);

  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}');
    const attribution = { ...stored };
    PARAM_NAMES.forEach((name) => {
      const value = params.get(name);
      if (value) attribution[name] = value.slice(0, 300);
    });
    if (Object.keys(attribution).length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attribution));
  } catch (error) {
    // Storage can be unavailable; the form will still use parameters from its own URL.
  }
})();
