const {test}=require('node:test'),assert=require('node:assert/strict');
const {sample,session}=require('./plan.js');

function pair(){
 const a=sample(7,8),b=sample(7,8);
 b.start+=b.end-b.start;b.end=3*a.start;
 for(const [i,t] of a.tracks.entries()){
  t.activity.fill(t.role==='主题'?.9:.2);
  const alt=b.tracks[i];
  Object.assign(alt,{clip:'B'+t.clip,version:'v2',start:b.start,end:b.end});
  alt.activity.fill(t.role==='主题'?.2:.9);
 }
 return [a,b];
}
function open(data=pair()){
 const raw=JSON.stringify(data),s=session(),initial=s.generate(raw);
 assert.equal(initial.phase,'ready');
 const edit=x=>s.choose(raw,initial.epoch,x);
 return {s,raw,initial,edit,first:edit(1)};
}
const parts=r=>r.options[1].sections;
const cell=(track,value=1,at=0)=>({key:'cellScene',at,track,value});
const length={key:'repeat',at:2,value:2};
const role={key:'role',at:0,value:'主题'};
function unchanged(r,prev,reason){
 assert.equal(r.reason,reason);assert.equal(r.rejected,true);
 const {rejected,message,reason:why,...current}=r;
 assert.ok(message.length);assert.deepEqual(current,prev);
}
test('losing the sole anchor is atomic, even after repeat and source edits',()=>{
 const {edit,first,initial}=open(),long=edit(length),mixed=edit(cell('T2'));
 assert.equal(mixed.options[1].bars,72);
 for(let i=0;i<3;i++)unchanged(edit(role),mixed,'role');
 assert.deepEqual(edit('undo'),long);assert.deepEqual(edit('undo'),first);
 assert.deepEqual(edit('undo'),initial);
});
test('last non-anchor protected, a later valid role edit and undo still work',()=>{
 const s=sample();s.tracks=s.tracks.slice(0,2);
 const {edit,first}=open(s);
 unchanged(edit({key:'role',at:1,value:'支点'}),first,'role');
 assert.equal(edit({key:'role',at:1,value:'主题'}).roles[1],'主题');
 assert.deepEqual(edit('undo'),first);
});
test('opposed Scene weights, distinct source offsets and versions affect exactly one cell',()=>{
 const {edit,first}=open(),changed=edit(cell('T2')),section=parts(changed)[0];
 const [a,b]=pair(),old=parts(first)[0],t=b.tracks[1];
 assert.deepEqual(section.events[1],{track:'T2',kind:'reuse',clip:t.clip,version:t.version,from:b.start,to:b.end,scene:1});
 assert.equal(section.scene,null);
 assert.deepEqual(section.events.filter(e=>e.kind==='reuse').map(e=>e.track),['T2','T3']);
 assert.equal(section.energy,Math.round(100*(.9+.2)/(.2+.9+.2+.9+.9)));
 const compare=structuredClone(changed);
 Object.assign(parts(compare)[0],{energy:old.energy,scene:old.scene});
 parts(compare)[0].events[1]=old.events[1];
 assert.deepEqual(compare,first);
 assert.deepEqual(edit(cell('T2')),changed);
 assert.deepEqual(edit('undo'),first);
});
test('two overrides and repeats undo independently, including a return to Scene 1',()=>{
 const {edit,first}=open(),one=edit(cell('T2')),two=edit(cell('T3')),long=edit(length);
 assert.equal(parts(two)[0].scene,1);
 assert.equal(parts(long)[0].events[2].clip,'BC3');
 const reset=edit(cell('T2',0));
 assert.equal(parts(reset)[0].events[1].clip,'C2');assert.equal(parts(reset)[0].events[2].clip,'BC3');
 for(const prev of [long,two,one,first])assert.deepEqual(edit('undo'),prev);
});
test('missing target, inactive lane and unknown source cannot fan out or spend undo',()=>{
 const {edit,first}=open(),long=edit(length);
 for(const x of [cell('T1'),cell('T6'),cell(undefined),cell('T2',2),cell('T2',-1),cell('T2',1,20)])
  unchanged(edit(x),long,'choice');
 assert.deepEqual(edit('undo'),first);
});
test('legacy explicit section operation preserves participation even for opposite weights',()=>{
 const {edit,first}=open(),after=edit({key:'scene',at:0,value:1});
 assert.deepEqual(parts(after)[0].events.filter(e=>e.kind==='reuse').map(e=>e.clip),['BC2','BC3']);
 assert.deepEqual(parts(after).slice(1),parts(first).slice(1));
 assert.deepEqual(edit('undo'),first);
});
test('incomplete new input explicitly blocks sources, invalidates previous draft and history',()=>{
 const {s,initial,raw,edit}=open(); edit(length);edit(role);
 const missing=pair();missing[1].tracks.splice(1,1);
 const refused=s.generate(JSON.stringify(missing));
 assert.equal(refused.phase,'abstain');assert.match(refused.message,/缺|轨道不齐|不完整/);
 assert.equal(s.choose(raw,initial.epoch,'undo').reason,'stale');
});
