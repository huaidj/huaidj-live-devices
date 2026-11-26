'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const source = fs.readFileSync(path.join(root,'src/miditool-observer-v8.js'),'utf8');
function make(id='instance-1') {
  const dictionaries = new Map(), outputs = []; let next=0;
  class Dict {
    constructor(name) {this.name=name||`anonymous-${++next}`;if(!dictionaries.has(this.name))dictionaries.set(this.name,'{}');}
    stringify() {return dictionaries.get(this.name);}
    parse(text) {JSON.parse(text);dictionaries.set(this.name,text);}
  }
  const c = {Dict,inlet:0,messagename:'',jsarguments:['observer.js',id],outlet:(...args)=>outputs.push(args)};
  vm.createContext(c);vm.runInContext(source,c,{filename:'miditool-observer-v8.js',timeout:1000});
  function call(fn,port,...args) {c.inlet=port;return c[fn](...args);}
  function message(port,selector,...args) {c.inlet=port;c.messagename=selector;c.anything(...args);}
  function snapshot() {call('snapshot',3);return JSON.parse(dictionaries.get(id));}
  return {c,dictionaries,outputs,call,message,snapshot};
}
test('retains exact raw dictionary shape without interpreting context coordinates or IDs',()=>{
  const a=make();const raw='{"notes":[{"pitch":60,"start_time":8,"duration":0.25,"unknown":{"original":true}}],"odd":17}';
  a.dictionaries.set('host-dict',raw);a.call('dictionary',0,'host-dict');
  assert.equal(a.outputs.length,0);const s=a.snapshot();
  assert.equal(s.records[0].raw_json,raw);assert.equal(s.records[0].role,'notes');
  assert.equal(s.records[0].capture_state,'RAW_JSON_CAPTURED');
  assert.equal(a.dictionaries.get('host-dict'),raw);assert.equal(s.records[0].clip_id,undefined);
});
test('copies observed text before host dictionary is later reused',()=>{
  const a=make();a.dictionaries.set('reused','{"a":1}');a.call('dictionary',1,'reused');
  a.dictionaries.set('reused','{"a":2}');a.call('dictionary',1,'reused');
  assert.deepEqual(a.snapshot().records.map(x=>x.raw_json),['{"a":1}','{"a":2}']);
});
test('records messages in observed order and distinguishes notification data',()=>{
  const a=make();a.message(2,'pitch_range',60,72);a.call('list',2,'abc',42);a.call('bang',2);
  const s=a.snapshot();assert.deepEqual(s.records.map(x=>x.sequence),[1,2,3]);
  assert.deepEqual(s.records.map(x=>x.selector),['pitch_range','list','bang']);
  assert.ok(s.records.every(x=>x.role==='notification'&&Number.isFinite(x.observed_at_ms)));
});
test('notification named clear or snapshot cannot invoke local control actions',()=>{
  const a=make();a.call('clear',2);a.call('snapshot',2);assert.equal(a.outputs.length,0);
  const s=a.snapshot();assert.equal(s.epoch,0);assert.deepEqual(s.records.map(x=>x.selector),['clear','snapshot']);
});
test('only explicit inlet3 snapshot emits observation dictionary; local clear never touches host',()=>{
  const a=make();a.dictionaries.set('host','{"notes":[]}');a.call('dictionary',0,'host');
  a.call('snapshot',3);assert.equal(a.outputs.filter(x=>x[0]===0).length,1);
  a.call('clear',3);const s=a.snapshot();assert.equal(s.epoch,1);assert.equal(s.retained,0);
  assert.equal(a.dictionaries.get('host'),'{"notes":[]}');
});
test('fixed record cap drops excess events and preserves first records',()=>{
  const a=make();for(let i=0;i<80;i++)a.message(2,'event',i);
  const s=a.snapshot();assert.equal(s.received,80);assert.equal(s.retained,64);assert.equal(s.dropped,16);
  assert.equal(s.records[0].atoms[0],0);assert.equal(s.records[63].atoms[0],63);
});
test('oversize dictionary is explicitly recorded without retaining its JSON or changing source',()=>{
  const a=make();const raw=JSON.stringify({large:'x'.repeat(70000)});a.dictionaries.set('large',raw);
  a.call('dictionary',1,'large');const r=a.snapshot().records[0];
  assert.equal(r.capture_state,'OVERSIZE_NOT_CAPTURED');assert.equal(r.raw_json,undefined);
  assert.equal(r.raw_characters,raw.length);assert.equal(a.dictionaries.get('large'),raw);
});
test('malformed stringify result is contained; capture can continue',()=>{
  const a=make();a.dictionaries.set('bad','{');assert.doesNotThrow(()=>a.call('dictionary',1,'bad'));
  a.message(2,'next',3);const s=a.snapshot();assert.equal(s.errors.length,1);assert.equal(s.retained,1);
  assert.equal(s.records[0].sequence,2);assert.equal(a.dictionaries.get('bad'),'{');
});
test('atom and total retained-character caps are enforced without overwriting prior records',()=>{
  const a=make();a.message(2,'many',...Array.from({length:300},(_,i)=>i));
  a.dictionaries.set('medium',JSON.stringify({data:'x'.repeat(60000)}));
  for(let i=0;i<30;i++)a.call('dictionary',1,'medium');
  const s=a.snapshot();assert.equal(s.records[0].atoms.length,256);assert.equal(s.records[0].atoms_truncated,true);
  assert.ok(s.stored_characters<=s.limits.totalCharacters);assert.ok(s.dropped>0);
});
test('two VM instances have separate logs and output dictionaries',()=>{
  const a=make('probe-A'),b=make('probe-B');a.message(2,'A',1);b.message(2,'B',2);
  assert.equal(a.snapshot().records[0].selector,'A');assert.equal(b.snapshot().records[0].selector,'B');
  assert.ok(!a.dictionaries.has('probe-B'));assert.ok(!b.dictionaries.has('probe-A'));
});
