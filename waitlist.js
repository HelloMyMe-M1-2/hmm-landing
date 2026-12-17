(() => {
  const api = 'https://hmm-waitlist-ieonxeun.vercel.app/api';
  const dialog = document.getElementById('signup-dialog');
  const form = document.getElementById('signup-form');
  const status = document.getElementById('signup-status');
  const success = document.getElementById('signup-success');
  const submit = document.getElementById('signup-submit');
  const intro = document.getElementById('signup-intro');
  const session = crypto.randomUUID();
  const params = new URLSearchParams(location.search);
  const utm = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'].filter(key => params.has(key)).map(key => [key, params.get(key).slice(0, 200)]));
  let button = 'hero', pending = false, visibleMs = 0;
  let visibleSince = document.hidden ? null : performance.now();
  let formStarted = false;
  let clicks = { hero: 0, bottom: 0 };
  const seconds = () => Math.floor((visibleMs + (visibleSince === null ? 0 : performance.now() - visibleSince)) / 1000);
  const context = () => ({ session_id: session, utm, button });
  const payload = () => ({ ...context(), seconds: seconds(), hero_clicks: clicks.hero, bottom_clicks: clicks.bottom });
  function track(beacon = false) {
    const body = JSON.stringify(payload());
    if (beacon && navigator.sendBeacon?.(`${api}/events`, new Blob([body], { type: 'application/json' }))) return;
    fetch(`${api}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  function visibility() {
    if (visibleSince !== null) visibleMs += performance.now() - visibleSince;
    visibleSince = document.hidden ? null : performance.now();
    track(true);
  }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', () => {
    if (visibleSince !== null) visibleMs += performance.now() - visibleSince;
    visibleSince = null;
    track(true);
  });
  window.addEventListener('pageshow', () => { if (!document.hidden && visibleSince === null) visibleSince = performance.now(); });
  let lastSent = -1;
  const milestones = new Set([1, 3, 5]);
  setInterval(() => {
    const elapsed = seconds();
    // Calculate in one-second steps; send early milestones and five-second heartbeats.
    if (!document.hidden && elapsed !== lastSent && (milestones.has(elapsed) || elapsed % 5 === 0)) {
      lastSent = elapsed;
      track();
    }
  }, 1000);
  track();
  document.querySelectorAll('[data-open-signup]').forEach(trigger => trigger.addEventListener('click', () => {
    button = trigger.dataset.openSignup;
    clicks[button] += 1;
    window.HMMMeta?.track(button === 'hero' ? 'HMMHeroClick' : 'HMMBottomClick', { button });
    track();
    // Keep the current form while a request is in flight, including after Escape.
    if (!pending) {
      formStarted = false;
      form.reset(); form.hidden = false; intro.hidden = false; success.hidden = true;
      status.hidden = true; status.textContent = '';
    }
    dialog.showModal();
    if (!pending) document.getElementById('signup-email').focus();
  }));
  form.elements.email.addEventListener('input', () => {
    if (!formStarted) { formStarted = true; window.HMMMeta?.track('HMMFormStart', { button }); }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    const email = form.elements.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      status.textContent = '이메일 주소를 다시 확인해 주세요.'; status.hidden = false; return;
    }
    const request = { ...context(), email, consent: form.elements.privacy.checked, consent_version: '2026-12-17-v1' };
    pending = true; submit.disabled = true; submit.textContent = '신청 중…'; status.hidden = true;
    try {
      const response = await fetch(`${api}/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
      const result = await response.json();
      if (!response.ok) {
        const messages = { already_subscribed: '이미 신청된 이메일이에요', invalid_email: '이메일 주소를 다시 확인해 주세요.', consent_required: '개인정보 수집·이용 동의가 필요해요.', rate_limited: '잠시 후 다시 시도해 주세요.' };
        throw new Error(messages[result.error] || '지금 신청을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      form.hidden = true; intro.hidden = true; success.hidden = false;
      document.getElementById('signup-success-title').focus();
      // A Lead represents a newly saved signup; errors and duplicates never reach this line.
      window.HMMMeta?.track('Lead', { button: request.button });
    } catch (error) {
      status.textContent = error.message === 'Failed to fetch' ? '연결을 확인하고 다시 시도해 주세요.' : error.message;
      status.hidden = false;
    } finally { pending = false; submit.disabled = false; submit.textContent = '알림 신청하기'; }
  });
})();
