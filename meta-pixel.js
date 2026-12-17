(() => {
  if (window.HMMMeta) return;
  const pixelId = '1171611725503455';
  const storageKey = 'hmm_meta_consent_v1';
  const banner = document.getElementById('meta-consent');
  const allowedEvents = new Set(['PageView', 'Lead', 'HMMHeroClick', 'HMMBottomClick', 'HMMFormStart', 'HMMEngaged1s', 'HMMEngaged3s', 'HMMEngaged5s']);
  const reached = new Set();
  let granted = false, initialized = false, pageViewed = false;
  let visibleMs = 0, visibleSince = null;
  function pause() {
    if (visibleSince !== null) visibleMs += performance.now() - visibleSince;
    visibleSince = null;
  }
  function clock() {
    pause();
    if (granted && !document.hidden) visibleSince = performance.now();
  }
  function loadPixel() {
    if (initialized) return;
    initialized = true;
    if (!window.fbq) {
      const fbq = window.fbq = function() {
        if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
        else fbq.queue.push(Array.from(arguments));
      };
      if (!window._fbq) window._fbq = fbq;
      fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
      const script = document.createElement('script');
      script.async = true; script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(script);
    }
    // Manual-only mode prevents automatic form-field and button metadata capture.
    window.fbq('set', 'autoConfig', false, pixelId);
    window.fbq('init', pixelId);
  }
  function track(name, details = {}) {
    if (!granted || !allowedEvents.has(name)) return;
    const parameters = { content_name: 'launch_waitlist' };
    if (details.button === 'hero' || details.button === 'bottom') parameters.button = details.button;
    if (Number.isInteger(details.seconds) && details.seconds >= 0 && details.seconds <= 86400) parameters.seconds = details.seconds;
    // Never forward form values, email addresses, or arbitrary caller properties.
    window.fbq(name === 'PageView' || name === 'Lead' ? 'trackSingle' : 'trackSingleCustom', pixelId, name, parameters);
  }
  function remember(value) {
    try { localStorage.setItem(storageKey, JSON.stringify({ value, expires: Date.now() + 90 * 86400000 })); } catch {}
  }
  function choose(value, persist = true) {
    pause();
    granted = value === 'granted';
    if (persist) remember(value);
    if (granted) {
      loadPixel();
      window.fbq('consent', 'grant');
      if (!pageViewed) { track('PageView'); pageViewed = true; }
    } else if (initialized) window.fbq('consent', 'revoke');
    clock();
    banner.hidden = true;
  }
  function tick() {
    if (!granted || document.hidden) return;
    const seconds = Math.floor((visibleMs + (visibleSince === null ? 0 : performance.now() - visibleSince)) / 1000);
    for (const threshold of [1, 3, 5]) {
      if (seconds >= threshold && !reached.has(threshold)) {
        reached.add(threshold);
        track(`HMMEngaged${threshold}s`, { seconds: threshold });
      }
    }
  }
  window.HMMMeta = Object.freeze({ track });
  document.getElementById('meta-consent-allow').addEventListener('click', () => choose('granted'));
  document.getElementById('meta-consent-decline').addEventListener('click', () => choose('denied'));
  document.getElementById('meta-consent-settings').addEventListener('click', () => {
    banner.hidden = false;
    document.getElementById('meta-consent-allow').focus();
  });
  document.addEventListener('visibilitychange', () => { clock(); tick(); });
  window.addEventListener('pagehide', () => { tick(); pause(); });
  window.addEventListener('pageshow', clock);
  setInterval(tick, 1000);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
  if (saved && ['granted', 'denied'].includes(saved.value) && saved.expires > Date.now()) choose(saved.value, false);
  else banner.hidden = false;
})();
