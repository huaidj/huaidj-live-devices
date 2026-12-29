const {test}=require('node:test'),assert=require('node:assert/strict');
const {plan,sample,session}=require('./plan.js');
for(const [n,d,ticks] of [[4,4,30720],[3,4,23040],[6,8,23040],[7,8,26880],[5,4,38400]]){
 test(n+'/'+d+' keeps eight source bars independent of track count',()=>{
  for(const count of [2,3,5,8,16]){
   const s=sample(n,d);s.tracks=s.tracks.slice(0,count);
   while(s.tracks.length<count){const i=s.tracks.length;s.tracks.push({...s.tracks[1],id:'T'+(i+1),clip:'C'+(i+1)})}
   const copy=structuredClone(s),r=plan(s);
   assert.deepEqual(s,copy);assert.deepEqual(r,plan(s));
   assert.deepEqual(r.options.map(o=>o.bars),[48,64,96]);
   for(const opt of r.options){
    let cursor=0,prev=new Set();
    for(const x of opt.sections){
     assert.equal(x.start,cursor);cursor+=ticks;assert.equal(x.end,cursor);
     assert.equal(x.events.length,count);
     const active=new Set();
     x.events.forEach((e,i)=>{
      const a=s.tracks[i];assert.equal(e.track,a.id);
      if(e.kind==='reuse'){active.add(e.track);assert.deepEqual(e,{track:a.id,kind:'reuse',clip:a.clip,version:a.version,from:ticks,to:2*ticks})}
      else assert.deepEqual(e,{track:a.id,kind:'silence'});
     });
     const expected=s.tracks.filter(t=>prev.has(t.id)!==active.has(t.id)).map(t=>(active.has(t.id)?'+':'−')+t.id);
     assert.deepEqual(x.changes,expected);prev=active;
     const sum=tracks=>tracks.flatMap(t=>t.activity).reduce((a,b)=>a+b,0);
     assert.equal(x.energy,Math.round(100*sum(s.tracks.filter(t=>active.has(t.id)))/sum(s.tracks)));
    }
    assert.equal(cursor,opt.bars*ticks/8);
   }
  }
 });
}
test('lighter supporting group enters before the denser one',()=>{
 const s=sample();const layer=()=>plan(s).options[1].sections[0].events.filter(e=>e.kind==='reuse').map(e=>e.track);
 s.tracks[1].activity.fill(1);s.tracks[2].activity.fill(1);assert.deepEqual(layer(),['T4','T5']);
 s.tracks[1].activity.fill(.01);s.tracks[2].activity.fill(.01);assert.deepEqual(layer(),['T2','T3']);
});
test('ambiguous, unavailable or protected sources abstain with zero events',()=>{
 for(const change of [s=>s.end--,s=>s.end+=3840,s=>s.barAligned=false,s=>s.constantMeter=false,
 s=>s.denominator=3,s=>s.start++,s=>s.unit='seconds',s=>s.tracks[1].unit='seconds',s=>s.tracks[0].end--,
 s=>s.tracks[1].locked=true,s=>s.tracks[0].aligned=false,s=>s.tracks[1].id='T1',s=>s.tracks[1].clip='C1',
 s=>s.tracks[0].role='?',s=>s.tracks[1].activity.fill(0),s=>s.tracks[0].activity.pop(),s=>s.tracks[2].activity[3]=NaN,
 s=>s.tracks[0].notes=[],s=>s.revision='',s=>s.tracks.forEach(t=>t.role='支点')]){
  const s=sample();change(s);const r=plan(s);assert.equal(r.phase,'abstain');assert.deepEqual(r.options,[]);
 }
});
test('no default, undo without touching the source, duplicate choice is inert',()=>{
 const a=session(),raw=JSON.stringify(sample()),r=a.generate(raw);
 assert.equal(r.selected,null);
 r.options[0].bars=1;
 for(const [choice,expected] of [[1,1],[0,0],[0,0],[2,2],['undo',0],['undo',1],['undo',null]]){
  const out=a.choose(raw,r.epoch,choice);assert.equal(out.selected,expected);assert.equal(out.options[0].bars,48);
 }
});
test('same IDs with changed revisions, edits, A-B-A and bad requests cannot revive stale drafts',()=>{
 const a=session(),s=sample(),raw=JSON.stringify(s);
 for(const edit of [x=>x.revision='r2',x=>x.tracks[0].version='v2',x=>x.tracks.reverse(),x=>x.tracks[0].locked=true]){
  const t=structuredClone(s);edit(t);const r=a.generate(raw);
  assert.equal(a.choose(JSON.stringify(t),r.epoch,'undo').reason,'stale');
  assert.equal(a.choose(raw,r.epoch,0).reason,'stale');
 }
 const old=a.generate(raw);a.invalidate();a.generate(raw);assert.equal(a.choose(raw,old.epoch,1).reason,'stale');
 assert.equal(a.choose(raw,a.generate(raw).epoch,3).reason,'choice');assert.equal(a.generate('{').reason,'input');
});
test('role correction and undo, invalid assignment blocks stale events',()=>{
 const a=session(),raw=JSON.stringify(sample()),r=a.generate(raw);
 const before=a.choose(raw,r.epoch,1),after=a.choose(raw,r.epoch,{at:1,key:'role',value:'主题'});
 assert.notDeepEqual(before.options[1],after.options[1]);
 assert.deepEqual(a.choose(raw,r.epoch,'undo'),before);
 assert.equal(a.choose(raw,r.epoch,{at:0,key:'role',value:'主题'}).reason,'role');
});
test('second Scene per section, length edits recalculate boundaries, undo locally',()=>{
 const a=session(),s=sample(7,8),t=sample(7,8);
 t.tracks.forEach(x=>x.clip='B'+x.clip);
 const raw=JSON.stringify([s,t]),r=a.generate(raw);a.choose(raw,r.epoch,1);
 const chosen=a.choose(raw,r.epoch,{key:'scene',at:2,value:1});
 assert.deepEqual(chosen.options[1].sections.map(x=>x.scene),[0,0,1,0,0,0,0,0]);
 assert.ok(chosen.options[1].sections[2].events.every(x=>x.clip.startsWith('B')));
 const longer=a.choose(raw,r.epoch,{key:'repeat',at:2,value:2}).options[1];
 assert.equal(longer.bars,72);assert.equal(longer.sections[3].start,4*26880);assert.equal(longer.sections.at(-1).end,9*26880);
 assert.deepEqual(a.choose(raw,r.epoch,'undo'),chosen);
 assert.equal(a.choose(raw,r.epoch,{key:'scene',at:1,value:2}).reason,'choice');
 for(const change of [x=>x.revision='r2',x=>x.tracks.pop(),x=>x.tracks.reverse(),x=>x.tracks[2].clip='C1',x=>x.tracks[2].role='主题']){
  const u=structuredClone(t);change(u);assert.equal(a.generate(JSON.stringify([s,u])).phase,'abstain');
 }
});
