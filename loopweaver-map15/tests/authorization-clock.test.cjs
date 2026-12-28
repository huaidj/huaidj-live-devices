'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');

// Read-only contract fixture, not wired to Max or to an audio callback.
// The host must supply the independently observed revision and clock facts.
const key = s => [s.setId,s.clipId,s.contentRevision,s.warpRevision,s.loopStart,s.loopEnd];
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const valid = s => s && ['setId','clipId','contentRevision','warpRevision','clockId']
  .every(k=>typeof s[k]==='string'&&s[k].length>0) &&
  ['loopStart','loopEnd'].every(k=>Number.isFinite(s[k])) && s.loopEnd>s.loopStart &&
  ['sampleRate','firstFrame','latencyFrames'].every(k=>Number.isSafeInteger(s[k])) &&
  s.sampleRate>0 && s.firstFrame>=0 && s.latencyFrames>=0 && s.latencyFrames<=s.firstFrame;
function allowReadOnlyPair(approved,before,after) {
  if(![approved,before,after].every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(valid)))return false;
  for(let i=0;i<2;i++){
    if(!eq(key(approved[i]),key(before[i]))||!eq(key(before[i]),key(after[i])))return false;
    if(before[i].clockId!==after[i].clockId||before[i].sampleRate!==after[i].sampleRate
      ||before[i].firstFrame!==after[i].firstFrame||before[i].latencyFrames!==after[i].latencyFrames)return false;
  }
  const [a,b]=before;
  return a.setId===b.setId&&a.clipId!==b.clipId&&a.clockId===b.clockId&&a.sampleRate===b.sampleRate
    &&a.firstFrame-a.latencyFrames===b.firstFrame-b.latencyFrames;
}
const base=(clipId,firstFrame,latencyFrames)=>({
  setId:'set-one',clipId,contentRevision:'notes-r1',warpRevision:'warp-r1',
  loopStart:0,loopEnd:16,clockId:'shared-capture',sampleRate:48000,firstFrame,latencyFrames,
});
const pair=()=>[base('a',100048,48),base('b',100096,96)];
test('matching approved revisions and compensated shared first frame allow read-only suggestion',()=>{
  const p=pair(); assert.equal(allowReadOnlyPair(p,pair(),pair()),true);
});
test('identical probe results cannot authorize content edited after approval but before first reading',()=>{
  const now=pair();now[1].contentRevision='notes-r2';
  assert.equal(allowReadOnlyPair(pair(),now,structuredClone(now)),false);
});
test('same clip IDs do not authorize changed warp map or fractional loop boundary',()=>{
  for(const change of [{warpRevision:'warp-r2'},{loopEnd:15.999999}]){
    const changed=pair();Object.assign(changed[0],change);
    assert.equal(allowReadOnlyPair(pair(),pair(),changed),false);
  }
});
test('independent clocks or one compensated frame of drift stay unpaired',()=>{
  for(const change of [{clockId:'alien'},{firstFrame:100097},{sampleRate:44100}]){
    const now=pair();Object.assign(now[1],change);
    assert.equal(allowReadOnlyPair(pair(),now,structuredClone(now)),false);
  }
});
test('erased revisions and unknown latency are not inferred',()=>{
  for(const change of [{contentRevision:''},{latencyFrames:NaN},{firstFrame:100096.1}]){
    const now=pair();Object.assign(now[1],change);
    assert.equal(allowReadOnlyPair(now,now,now),false);
  }
});
