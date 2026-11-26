'use strict';
const assert=require('node:assert/strict'),{prepared}=require('./material-lifecycle-helper.cjs');
const copy=x=>JSON.parse(JSON.stringify(x));
function legal(options){
 const b=prepared((h,p)=>{p.source.durationSeconds=12;p.timeGridSeconds=p.timeGridSeconds.map(t=>t/4);p.beatTimesSeconds=p.beatTimesSeconds.map(t=>t/4);p.segments.forEach(s=>{s.startSeconds/=4;s.endSeconds/=4;});Object.assign(h.data.get(101),{end_time:24,length:24,loop_end:24,end_marker:24});},options),h=b.h;
 h.command('referencelayer',10,'source-clips',.5);assert.equal(h.last().error,'');h.command('referenceapply');assert.equal(h.last().error,'');assert.equal(h.last().plan.actualMinutes*60,48);
 return b;
}
function mother(b){const h=b.h;h.command('referencemerge',0);assert.equal(h.last().error,'');h.command('referencemerge',0);assert.equal(h.last().error,'');assert.equal(h.context.referenceProfileCache.segments.length,3);assert.equal(h.context.currentReferenceGuide().segments.length,1);h.command('referencemother');assert.equal(h.last().error,'');return b;}
function strict(options){const b=mother(legal(options)),h=b.h;h.command('referenceapply');assert.equal(h.last().error,'');assert(h.last().plan);assert.equal(h.last().plan.actualMinutes*60,12);return b;}
module.exports={legal,mother,strict,copy};
