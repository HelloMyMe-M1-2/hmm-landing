import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../meta-pixel.js', import.meta.url), 'utf8');
function browser(saved) {
  let now = 0;
  const intervals = [], scripts = [], elements = new Map(), documentEvents = {}, windowEvents = {};
  const data = new Map(saved ? [['hmm_meta_consent_v1', JSON.stringify(saved)]] : []);
  for (const id of ['meta-consent','meta-consent-allow','meta-consent-decline','meta-consent-settings']) elements.set(id,{hidden:true,events:{},addEventListener(name,fn){this.events[name]=fn;},focus(){}});
  const document = {hidden:false,head:{appendChild(script){scripts.push(script);}},createElement(){return {};},getElementById:id=>elements.get(id),addEventListener(name,fn){documentEvents[name]=fn;}};
  const window = {addEventListener(name,fn){windowEvents[name]=fn;}};
  const context = {window,document,performance:{now:()=>now},localStorage:{getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)},setInterval:fn=>intervals.push(fn),Date};
  vm.runInNewContext(source,context);
  return {window,document,scripts,data,elements,
    click:id=>elements.get(id).events.click(),
    advance:ms=>{now+=ms;intervals.forEach(fn=>fn());},
    hide:()=>{document.hidden=true;documentEvents.visibilitychange();},
    show:()=>{document.hidden=false;documentEvents.visibilitychange();},
    events:()=>Array.from(window.fbq?.queue || []).filter(call=>call[0].startsWith('track')),
    reloadScript:()=>vm.runInNewContext(source,context)
  };
}
test('does not load or send Meta events before permission or after rejection',()=>{
 const b=browser(); assert.equal(b.scripts.length,0); assert.equal(b.elements.get('meta-consent').hidden,false);
 b.window.HMMMeta.track('Lead'); b.advance(6000); assert.equal(b.events().length,0);
 b.click('meta-consent-decline'); b.advance(6000); assert.equal(b.scripts.length,0);
});
test('loads once, disables automatic capture and sends only allowlisted parameters',()=>{
 const b=browser(); b.click('meta-consent-allow'); b.reloadScript(); b.click('meta-consent-allow');
 assert.equal(b.scripts.length,1); assert.equal(b.events().filter(e=>e[2]==='PageView').length,1);
 assert.ok(b.window.fbq.queue.some(e=>e[0]==='set' && e[1]==='autoConfig' && e[2]===false));
 b.window.HMMMeta.track('Lead',{button:'hero',email:'private@example.com',arbitrary:'secret'});
 b.window.HMMMeta.track('UnapprovedEvent',{email:'private@example.com'});
 const lead=b.events().filter(e=>e[2]==='Lead'); assert.equal(lead.length,1);
 assert.equal(lead[0][1],'1171611725503455'); assert.equal(lead[0][3].button,'hero');
 assert.equal(JSON.stringify(b.events()).includes('private@example.com'),false);
 assert.equal(JSON.stringify(b.events()).includes('secret'),false);
});
test('counts 1/3/5 seconds once, handles delayed timers and excludes hidden time',()=>{
 const b=browser(); b.click('meta-consent-allow'); b.advance(1000); b.hide(); b.advance(20000);
 assert.deepEqual(b.events().filter(e=>e[2].startsWith('HMMEngaged')).map(e=>e[2]),['HMMEngaged1s']);
 b.show(); b.advance(5000); b.advance(5000);
 assert.deepEqual(b.events().filter(e=>e[2].startsWith('HMMEngaged')).map(e=>e[2]),['HMMEngaged1s','HMMEngaged3s','HMMEngaged5s']);
});
test('revoking permission stops events and resumes only allowed visible time',()=>{
 const b=browser(); b.click('meta-consent-allow'); b.advance(500); b.click('meta-consent-decline'); b.advance(10000);
 b.window.HMMMeta.track('Lead'); assert.equal(b.events().filter(e=>e[2]==='Lead').length,0);
 b.click('meta-consent-allow'); b.advance(500);
 assert.equal(b.events().filter(e=>e[2]==='HMMEngaged1s').length,1);
});
test('restores a current choice and prompts again when a saved choice expires',()=>{
 const accepted=browser({value:'granted',expires:Date.now()+100000}); assert.equal(accepted.scripts.length,1);
 const rejected=browser({value:'denied',expires:Date.now()+100000}); assert.equal(rejected.scripts.length,0); assert.equal(rejected.elements.get('meta-consent').hidden,true);
 const expired=browser({value:'granted',expires:Date.now()-1}); assert.equal(expired.scripts.length,0); assert.equal(expired.elements.get('meta-consent').hidden,false);
});
