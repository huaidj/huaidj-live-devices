'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {setup}=require('./reference-helper.cjs'),{harness}=require('./harness.cjs'),F=require('./material-fixtures.cjs');
const copy=x=>JSON.parse(JSON.stringify(x));
function prepared(configure,options){
 const b=setup(options),h=b.h,profile=F.fixture().profile;
 h.data.get(1).tracks=[20,10,30];h.data.get(10).name='Harmony bank';h.data.get(10).has_midi_input=0;
 Object.assign(h.data.get(100),{is_midi_clip:0,name:'A whole source',file_path:'F:/fixtures/a.wav',start_time:0,end_time:8,length:8,loop_end:8,end_marker:8});
 const id=h.addClip(10,16,24,'B whole source');Object.assign(h.data.get(id),copy(h.data.get(100)),{id,name:'B whole source',file_path:'F:/fixtures/b.wav',start_time:16,end_time:24});
 Object.assign(h.data.get(101),{file_path:'F:/fixtures/reference.wav',end_time:96,length:96,loop_end:96,end_marker:96});
 if(configure)configure(h,profile,id);h.command('scan');assert.equal(h.last().error,'');h.command('referencegroups',2);h.command('referencebpm',120);h.command('referencereuse',1);assert.equal(h.last().error,'');
 const req=b.begin();assert.equal(req.post_data.templates.length,2);
 profile.analysis.templateSources.forEach(s=>{const old=s.id,match=req.post_data.templates.find(t=>path.win32.basename(t.path)===s.name);s.id=match.id;profile.activities.find(a=>a.id==='template-'+old).id='template-'+match.id;});
 b.response(req,202,b.job(req));h.command('referencepoll');b.response(b.request(),200,b.job(req,'completed',{profile}));assert.equal(h.last().error,'');assert(h.last().referenceAnalysis.summary.hasProfile);
 return {...b,profile,sourceB:id};
}
function applied(configure,options){const b=prepared(configure,options),h=b.h;assert.equal(h.last().referenceAnalysis.layerMappings.find(r=>r.trackId===10).materialAvailable,true);h.command('referencelayer',10,'source-clips',.5);assert.equal(h.last().error,'');h.command('referenceapply');assert.equal(h.last().error,'');assert.equal(h.last().referenceAnalysis.layersNeedApply,false);return b;}
function sourceIds(h){return h.last().plan.sections.map(s=>[...new Set(h.last().plan.copies.filter(c=>c.trackId===10&&c.start>=s.start&&c.start<s.end).map(c=>c.sourceId))]);}

module.exports={prepared,applied,sourceIds};
