import { command } from '../lib/storage.js';
async function records(pattern) {
  const keys = new Set(); let cursor = '0';
  do {
    const result = await command('SCAN', cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = String(result[0]); for (const key of result[1]) keys.add(key);
  } while (cursor !== '0');
  const all = [];
  const list = [...keys];
  for (let i = 0; i < list.length; i += 100) {
    const values = await command('MGET', ...list.slice(i, i + 100));
    for (const value of values) if (value) all.push(typeof value === 'string' ? JSON.parse(value) : value);
  }
  return all;
}
const [visits, signups] = await Promise.all([records('hmm:visit:*'), records('hmm:signup:*')]);
const groups = new Map();
function group(utm) {
  const key = JSON.stringify([utm.utm_source || '(direct)', utm.utm_medium || '', utm.utm_campaign || '', utm.utm_content || '']);
  if (!groups.has(key)) groups.set(key, { source: utm.utm_source || '(direct)', medium: utm.utm_medium || '', campaign: utm.utm_campaign || '', content: utm.utm_content || '', visits: 0, seconds: 0, reached_1s: 0, reached_3s: 0, reached_5s: 0, hero_clicks: 0, bottom_clicks: 0, hero_signups: 0, bottom_signups: 0 });
  return groups.get(key);
}
for (const visit of visits) {
  const row = group(visit.utm); row.visits++; row.seconds += visit.seconds;
  for (const threshold of [1, 3, 5]) if (visit.seconds >= threshold) row[`reached_${threshold}s`]++;
  row.hero_clicks += visit.hero_clicks; row.bottom_clicks += visit.bottom_clicks;
}
for (const signup of signups) group(signup.utm)[`${signup.button}_signups`]++;
const report = [...groups.values()].map(({ seconds, ...row }) => ({ ...row, average_visible_seconds: row.visits ? +(seconds / row.visits).toFixed(1) : null }));
// This report deliberately excludes email addresses and visit identifiers.
console.log(JSON.stringify(report, null, 2));
