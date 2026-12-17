import { createHash, createHmac } from 'node:crypto';
import { command, configured, TTL } from './storage.js';
export const VERSION = '2026-12-17-v1';
export const emailValid = value => typeof value === 'string' && value.length <= 254 && /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(value) && value.split('@')[0].length <= 64 && !value.split('@')[0].startsWith('.') && !value.split('@')[0].endsWith('.') && !value.split('@')[0].includes('..');
export function metadata(body) {
  const utm = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id']) {
    if (typeof body.utm?.[key] === 'string') utm[key] = body.utm[key].slice(0, 200);
  }
  return { utm, button: ['hero', 'bottom'].includes(body.button) ? body.button : null };
}
const visitScript = `
local previous = redis.call('GET', KEYS[1])
local incoming = cjson.decode(ARGV[1])
if previous then
  local old = cjson.decode(previous)
  old.seconds = math.max(old.seconds, incoming.seconds)
  old.updated_at = incoming.updated_at
  old.hero_clicks = math.max(old.hero_clicks or 0, incoming.hero_clicks)
  old.bottom_clicks = math.max(old.bottom_clicks or 0, incoming.bottom_clicks)
  redis.call('SET', KEYS[1], cjson.encode(old), 'KEEPTTL')
else
  redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
end
return 1`;
export function createHandler(kind, store = command, ready = configured) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const send = (status, data) => res.status(status).json(data);
    const expected = new Set(['https://hmm-landing.vercel.app', 'http://localhost:4173']);
    if (process.env.VERCEL_URL) expected.add(`https://${process.env.VERCEL_URL}`);
    if (process.env.VERCEL_BRANCH_URL) expected.add(`https://${process.env.VERCEL_BRANCH_URL}`);
    if (!expected.has(req.headers.origin)) return send(403, { error: 'invalid_origin' });
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST, OPTIONS'); return send(405, { error: 'method_not_allowed' }); }
    if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'invalid_content_type' });
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return send(400, { error: 'invalid_body' }); }
    if (!body || JSON.stringify(body).length > 4096) return send(400, { error: 'invalid_body' });
    const session = typeof body.session_id === 'string' && /^[a-f0-9-]{36}$/.test(body.session_id) ? body.session_id : null;
    if (!session) return send(400, { error: 'invalid_session' });
    const meta = metadata(body);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (kind === 'signup') {
      if (!emailValid(email)) return send(400, { error: 'invalid_email' });
      if (body.consent !== true || body.consent_version !== VERSION) return send(400, { error: 'consent_required' });
      if (!meta.button) return send(400, { error: 'invalid_button' });
    } else if (!Number.isInteger(body.seconds) || body.seconds < 0 || body.seconds > 86400 || ![body.hero_clicks, body.bottom_clicks].every(n => Number.isInteger(n) && n >= 0 && n <= 1000)) {
      return send(400, { error: 'invalid_event' });
    }
    if (!ready()) return send(503, { error: 'storage_unavailable' });
    try {
      // The raw IP is never stored; the short-lived digest only limits abuse.
      const ip = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
      const secret = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || 'test';
      const digest = createHmac('sha256', secret).update(String(ip)).digest('hex');
      const count = await store('EVAL', "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end; return n", 1, `hmm:rate:${kind}:${digest}`);
      if (count > (kind === 'signup' ? 20 : 300)) { res.setHeader('Retry-After', '60'); return send(429, { error: 'rate_limited' }); }
      const now = new Date().toISOString();
      if (kind === 'signup') {
        const key = createHash('sha256').update(email).digest('hex');
        const record = { email, created_at: now, expires_at: new Date(Date.parse(now) + TTL * 1000).toISOString(), ...meta, session_id: session, consent_version: VERSION, consent_at: now };
        // SET NX makes duplicate protection atomic across simultaneous requests.
        const saved = await store('SET', `hmm:signup:${key}`, JSON.stringify(record), 'NX', 'EX', TTL);
        return saved ? send(201, { ok: true }) : send(409, { error: 'already_subscribed' });
      }
      const record = { session_id: session, created_at: now, updated_at: now, ...meta, seconds: body.seconds, hero_clicks: body.hero_clicks, bottom_clicks: body.bottom_clicks };
      await store('EVAL', visitScript, 1, `hmm:visit:${session}`, JSON.stringify(record), TTL);
      return send(200, { ok: true });
    } catch {
      // Do not log payloads, email addresses, or provider error responses.
      return send(503, { error: 'storage_unavailable' });
    }
  };
}
