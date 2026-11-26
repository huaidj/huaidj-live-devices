'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const LW=require('../src/core.js');
function model(length=32){return LW.scan({setId:900,hostTrackId:1,tempo:120,signatureNumerator:4,signatureDenominator:4,tracks:[
 {id:1,index:0,name:'Host',clips:[],isMidi:true,isGroup:false,isFrozen:false},
 {id:2,index:1,name:'Own pads',isMidi:false,isGroup:false,isFrozen:false,clips:[{id:20,name:'Complete loop',start:0,end:length,color:1234,muted:false,hasEnvelopes:false}]}
]});}
function spec(beats){let cursor=0;return {tempoBpm:120,segments:beats.map((beat,i)=>{const start=cursor;cursor+=beat/2;return {id:'r'+i,label:i?'B':'A',startSeconds:start,endSeconds:cursor,energy:.5};})};}
function fullCopies(m,p){assert.equal(LW.assertNoCollisions(m.snapshot,p),true);for(const c of p.copies){const src=m.snapshot.tracks.find(t=>t.id===c.trackId).clips.find(x=>x.id===c.sourceId);assert.equal(c.end-c.start,src.end-src.start);assert.equal(c.sourceStart,src.start);assert.equal(c.sourceEnd,src.end);}}

test('slightly long eight-bar references choose the closer whole phrase instead of doubling',()=>{
 const m=model(),s=spec([32.9,99.440625]),before=JSON.stringify(s),r=LW.makeReferenceSections(m,s,{},{});
 assert.deepEqual(r.sections.map(x=>x.bars),[8,24]);assert.equal(r.plan.totalBars,32);
 assert.ok(Math.abs(r.timing.durationDeltaBeats-(-4.340625))<1e-9);
 assert.equal(r.timing.targetDurationSeconds,64);assert.ok(r.warnings.some(w=>/duration differs by -/.test(w)));
 assert.equal(JSON.stringify(s),before);assert.deepEqual(r.sections.map(x=>x.reference.startSeconds),s.segments.map(x=>x.startSeconds));
 fullCopies(m,r.plan);
});
test('reference nearest-phrase projection has a minimum of one and deterministic upward half ties',()=>{
 const m=model();for(const [ideal,expected] of [[.01,1],[1.49,1],[1.5,2],[1.51,2],[2.49,2],[2.5,3]]){
  const r=LW.makeReferenceSections(m,spec([ideal*32]),{},{});assert.equal(r.sections[0].bars,expected*8,ideal);fullCopies(m,r.plan);
 }
});
test('nearest quantization cannot shorten a complete source or bypass the original unrounded budget',()=>{
 const m=model(96),r=LW.makeReferenceSections(m,spec([32.9]),{},{});assert.equal(r.sections[0].bars,24);fullCopies(m,r.plan);
 assert.throws(()=>LW.makeReferenceSections(model(),spec([512.25*32]),{},{}),/512|budget|bounded/i);
 assert.throws(()=>LW.makeReferenceSections(model(),spec([256.1*32,256.1*32]),{},{}),/512|budget|bounded/i);
});
