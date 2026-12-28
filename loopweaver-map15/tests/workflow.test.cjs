'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {harness}=require('./helpers/live-harness.cjs');const W=require('../src/workflow.js');
test('Use changes analysis and copies while never changing Live track mute or source clips',()=>{
 const h=harness();h.ready();const before=h.sourceSnapshot();h.command('usetrack',20,0);
 assert.equal(h.last().error,'');assert.deepEqual(Array.from(h.last().model.tracks,t=>t.id),[10]);assert.equal(h.last().catalog.find(t=>t.id===20).use,false);
 assert.ok(h.last().plan.copies.every(c=>c.trackId===10));h.command('usetrack',20,1);assert.equal(h.last().model.tracks.length,2);
 assert.equal(h.sourceSnapshot(),before);assert.equal(h.propertySets.length,0);
});
test('all sources can be disabled and then reenabled through catalog after an empty-scope error',()=>{
 const h=harness();h.ready();h.command('usetrack',10,0);h.command('usetrack',20,0);assert.equal(h.last().error,'');assert.equal(h.last().plan,null);assert.match(h.last().status,/No sources selected/);
 assert.equal(h.last().catalog.length,2);h.command('usetrack',10,1);assert.equal(h.last().error,'');assert.ok(h.last().plan);
});
test('explicit Auto On Off cells are validated and section locks reject manual cell changes',()=>{
 const h=harness();h.ready();const id=h.last().sections[0].id;
 h.command('setcell',20,id,'on');assert.equal(h.last().plan.matrix.find(r=>r.trackId===20).cells[0].on,true);
 h.command('setcell',20,id,'off');assert.equal(h.last().plan.matrix.find(r=>r.trackId===20).cells[0].on,false);
 h.command('setcell',20,id,'auto');assert.equal(h.last().plan.matrix.find(r=>r.trackId===20).cells[0].override,null);
 h.command('locksection',id,1);h.command('setcell',20,id,'off');assert.match(h.last().error,/Unlock/);assert.equal(h.calls.length,0);
});
test('variant switch and duration change retain locked section topology and complete copied material',()=>{
 const h=harness();h.ready();const s=JSON.parse(JSON.stringify(h.last().plan.sections[0]));
 h.command('locksection',s.id,1);h.command('variant','B');assert.equal(h.last().error,'');
 assert.equal(h.last().plan.sections[0].start,s.start);assert.equal(h.last().plan.sections[0].end,s.end);
 h.command('setoption','minutes',5);assert.equal(h.last().error,'');assert.equal(h.last().sections[0].bars,s.bars);
 assert.ok(h.last().plan.totalBars>0);h.command('guide','short');assert.match(h.last().error,/Unlock/);
});
test('track lock preserves its entire cell participation during regeneration',()=>{
 const h=harness();h.ready();const prior=JSON.parse(JSON.stringify(h.last().plan.matrix.find(r=>r.trackId===20).cells));
 h.command('locktrack',20,1);h.command('variant','B');assert.equal(h.last().error,'');
 const after=h.last().plan.matrix.find(r=>r.trackId===20).cells;
 assert.deepEqual(Array.from(after,c=>c.on),prior.map(c=>c.on));
 h.command('usetrack',20,0);assert.match(h.last().error,/Unlock/);
});
test('changing only source MIDI contents invalidates preview before any destination write',()=>{
 const h=harness();h.ready();h.data.get(100).notes[0].velocity=33;
 h.command('checkpreview');assert.equal(h.last().previewStale,true);h.command('build');h.flush();
 assert.match(h.last().error,/Preview outdated/);assert.equal(h.calls.length,0);assert.deepEqual(h.data.get(10).clips,[100]);
});
test('safe persistence restores settings only after unique source rebinding and never deletion ownership',()=>{
 const h=harness();h.ready();h.command('setrole',20,'lead');h.command('setpolicy',20,'never');h.command('energy',20,'high');
 const sid=h.last().sections[0].id;h.command('locksection',sid,1);const raw=h.command('getvalueof');
 const serialized=JSON.parse(raw);assert.equal(serialized.workflow.bindings.length,2);assert.equal(JSON.stringify(serialized.workflow).includes('sourceId'),false);
 const restored=harness();restored.command('setvalueof',raw);restored.boot();assert.equal(restored.last().model,null);assert.equal(restored.last().canClear,false);
 restored.command('scan');assert.equal(restored.last().error,'');assert.equal(restored.last().model.tracks.find(t=>t.id===20).role,'lead');
 assert.equal(restored.last().options.trackPolicies['20'],'never');assert.equal(restored.last().options.manualTrackEnergy['20'],'high');
 assert.equal(restored.last().locks.sections[sid],true);assert.equal(restored.calls.length,0);
});
test('ambiguous source fingerprints cannot silently restore a binding',()=>{
 const t={id:1,name:'Pad',isMidi:true,clips:[{name:'Loop',start:0,end:32}]};
 const result=W.bind([{name:'Pad',key:W.fingerprint(t),policy:'never'}],[t,{...t,id:2}]);
 assert.equal(result.matches.length,0);assert.match(result.warnings[0],/2 matches/);
});
test('history is retained across restoration with cleanup rights explicitly false',()=>{
 const h=harness();h.ready();h.command('build');h.flush();assert.equal(h.last().canClear,true);
 const saved=h.command('getvalueof');const restored=harness();restored.command('setvalueof',saved);restored.boot();
 assert.ok(restored.last().history.length);assert.ok(restored.last().history.every(r=>!r.cleanupAvailable&&r.restored));
 assert.equal(restored.last().canClear,false);assert.equal(restored.calls.length,0);
});
test('workflow storage remains bounded with Unicode keys and refuses dangerous extra state',()=>{
 const bindings=Array.from({length:32},(_,i)=>({key:'汉'.repeat(2000),name:'Track'+i,cells:{s1:true},role:'lead',policy:'always'}));
 const result=W.boundedState({version:1,bindings,lockedSections:{constructor:true,s1:true},history:[{token:'x',entries:2,id:99,guard:'unsafe'}]});
 assert.ok(Buffer.byteLength(JSON.stringify(result))<24000);assert.equal(Object.hasOwn(result.lockedSections,'constructor'),false);
 assert.equal(result.history[0].cleanupAvailable,false);assert.equal(Object.hasOwn(result.history[0],'id'),false);
});
test('opening editor sends only UI feedback and transition mode cannot create content',()=>{
 const h=harness();h.ready();h.command('openeditor');assert.deepEqual(Array.from(h.lastFeedback('editor')),[1]);
 h.command('settransition','build');assert.equal(h.last().transitionMode,'build');assert.equal(h.calls.length,0);assert.equal(h.propertySets.length,0);
});
test('changing shared duration invalidates cached alternative structures',()=>{
 const h=harness();h.ready();h.command('variant','B');h.command('setoption','minutes',5);
 const bars=h.last().plan.totalBars;h.command('variant','A');assert.equal(h.last().error,'');
 assert.equal(h.last().options.minutes,5);assert.equal(h.last().plan.totalBars,bars);assert.ok(h.last().plan.actualMinutes>4.8);
});

test('an audio loop boundary edit after preview prevents every destination write',()=>{
 const h=harness();h.ready();
 const original=h.data.get(101);
 original.loop_end-=0.25;
 h.command('checkpreview');
 assert.equal(h.last().previewStale,true);
 h.command('build');h.flush();
 assert.match(h.last().error,/Preview outdated/);
 assert.equal(h.calls.length,0);
 assert.equal(h.propertySets.length,0);
 assert.deepEqual(h.data.get(20).clips,[101]);
});

test('moving an audio warp marker after preview cannot silently authorize a build',()=>{
 const h=harness();h.ready();
 const audio=h.data.get(101);
 audio.warp_markers=[{beat_time:0,sample_time:0.125}];
 h.command('checkpreview');
 assert.equal(h.last().previewStale,true);
 h.command('build');h.flush();
 assert.match(h.last().error,/Preview outdated/);
 assert.equal(h.calls.length,0);
 assert.equal(h.propertySets.length,0);
 assert.deepEqual(h.data.get(20).clips,[101]);
});
