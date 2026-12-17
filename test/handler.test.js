import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, emailValid, metadata, VERSION } from '../lib/handler.js';
import { TTL } from '../lib/storage.js';
const valid = { email: 'Person@Example.com ', consent: true, consent_version: VERSION, button: 'hero', session_id: '12345678-1234-1234-1234-123456789abc', utm: { utm_source: 'instagram', utm_campaign: 'launch' } };
async function call(handler, body = valid, overrides = {}) {
  const req = { method: 'POST', headers: { origin: 'https://hmm-landing.vercel.app', 'content-type': 'application/json' }, body, ...overrides };
  const res = { headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; }, end() { return this; } };
  await handler(req,res); return res;
}
test('stores normalized email, consent, UTM and CTA with a 90-day TTL; rejects concurrent duplicates', async () => {
  const saved = new Map();
  const store = async (...args) => {
    if (args[0] === 'EVAL') return 1;
    assert.equal(args[0], 'SET'); assert.deepEqual(args.slice(3), ['NX', 'EX', TTL]);
    if (saved.has(args[1])) return null;
    saved.set(args[1], JSON.parse(args[2])); return 'OK';
  };
  const handler = createHandler('signup', store, () => true);
  const results = await Promise.all([call(handler), call(handler)]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [201,409]);
  const record = [...saved.values()][0];
  assert.equal(record.email,'person@example.com'); assert.equal(record.button,'hero');
  assert.equal(record.utm.utm_source,'instagram'); assert.equal(record.consent_version, VERSION);
  assert.equal(Date.parse(record.expires_at)-Date.parse(record.created_at), TTL * 1000);
});
test('validation and missing consent never touch storage', async () => {
  const handler = createHandler('signup', () => { throw new Error('unexpected storage access'); }, () => true);
  for (const body of [{ ...valid, email:'wrong' }, { ...valid, consent:false }, { ...valid, consent_version:'outdated' }, { ...valid, button:'elsewhere' }]) assert.equal((await call(handler,body)).statusCode,400);
});
test('rejects cross-site writes, oversized payloads and unsupported methods', async () => {
  const handler = createHandler('signup', () => {}, () => true);
  assert.equal((await call(handler,valid,{ headers:{origin:'https://evil.example'} })).statusCode,403);
  assert.equal((await call(handler,valid,{ method:'GET' })).statusCode,405);
  assert.equal((await call(handler,{...valid,extra:'x'.repeat(5000)})).statusCode,400);
});
test('configuration and provider failures return an error, never a false success', async () => {
  assert.equal((await call(createHandler('signup',()=>{},()=>false))).statusCode,503);
  const failed = await call(createHandler('signup',()=>{throw new Error('private provider failure');},()=>true));
  assert.equal(failed.data.error,'storage_unavailable');
});
test('rate limits fail closed before writing an email', async () => {
  let calls = 0;
  const result = await call(createHandler('signup',async()=>{calls++;return 21;},()=>true));
  assert.equal(result.statusCode,429); assert.equal(calls,1);
});
test('rejects malformed email and unknown UTM fields', () => {
  for (const email of ['a..b@example.com','.abc@example.com','a@-bad.example','a@bad_.com','a\nb@example.com']) assert.equal(emailValid(email),false);
  assert.deepEqual(metadata({utm:{utm_source:'instagram',email:'secret'},button:'bottom'}),{utm:{utm_source:'instagram'},button:'bottom'});
});
test('accepts one-second visible-time values, preserves UTM and click counts', async () => {
  const calls = [];
  const handler = createHandler('events',async(...args)=>{calls.push(args);return 1;},()=>true);
  const result = await call(handler,{...valid,seconds:3,hero_clicks:1,bottom_clicks:0});
  assert.equal(result.statusCode,200);
  const record = JSON.parse(calls[1][4]);
  assert.equal(record.seconds,3); assert.equal(record.hero_clicks,1); assert.equal(record.utm.utm_campaign,'launch');
  assert.equal(calls[1][5],TTL);
  assert.equal((await call(handler,{...valid,seconds:-1,hero_clicks:0,bottom_clicks:0})).statusCode,400);
});

test('allows only the landing origin through cross-origin preflight', async () => {
  const handler = createHandler('signup', () => {}, () => true);
  const response = await call(handler, undefined, { method: 'OPTIONS' });
  assert.equal(response.statusCode,204);
  assert.equal(response.headers['Access-Control-Allow-Origin'],'https://hmm-landing.vercel.app');
  assert.equal((await call(handler,undefined,{method:'OPTIONS',headers:{origin:'https://evil.example'}})).statusCode,403);
});
