import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { command, TTL } from '../lib/storage.js';
const base = 'https://hmm-waitlist-ieonxeun.vercel.app';
const session = randomUUID();
const email = `qa-${Date.now()}@example.com`;
const signupKey = `hmm:signup:${createHash('sha256').update(email).digest('hex')}`;
const visitKey = `hmm:visit:${session}`;
const context = {session_id: session, utm: {utm_source:'codex_qa',utm_medium:'test',utm_campaign:'verification'},button:'bottom'};
async function post(path,body) {
 const response = await fetch(`${base}/api/${path}`,{method:'POST',headers:{Origin:'https://hmm-landing.vercel.app','Content-Type':'application/json'},body:JSON.stringify(body)});
 return {status:response.status,data:await response.json(),origin:response.headers.get('access-control-allow-origin')};
}
try {
 const request = {...context,email,consent:true,consent_version:'2026-12-17-v1'};
 const created = await post('signup',request);
 assert.equal(created.status,201,JSON.stringify(created));
 assert.equal(created.origin,'https://hmm-landing.vercel.app');
 assert.equal((await post('signup',request)).status,409);
 const saved = JSON.parse(await command('GET',signupKey));
 assert.equal(saved.utm.utm_source,'codex_qa'); assert.equal(saved.button,'bottom');
 assert.ok(saved.created_at); assert.equal(saved.email,email);
 const ttl = await command('TTL',signupKey); assert.ok(ttl > TTL-60 && ttl <= TTL);
 assert.equal((await post('events',{...context,seconds:3,hero_clicks:0,bottom_clicks:1})).status,200);
 assert.equal((await post('events',{...context,seconds:1,hero_clicks:0,bottom_clicks:0})).status,200);
 const visit = JSON.parse(await command('GET',visitKey));
 assert.equal(visit.seconds,3); assert.equal(visit.bottom_clicks,1);
 console.log('PASS: live signup, duplicate rejection, stored UTM/button/time, 90-day TTL, CORS and monotonic one-second engagement');
} finally { await command('DEL',signupKey,visitKey); console.log('Removed synthetic QA records'); }
