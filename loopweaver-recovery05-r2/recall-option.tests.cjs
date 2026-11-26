'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {harness}=require('./harness.cjs'),{strict}=require('./duration-lifecycle-helper.cjs');
const embedded=process.env.HUAIDJ_RECOVERY_ENGINE?fs.readFileSync(path.join(__dirname,process.env.HUAIDJ_RECOVERY_ENGINE),'utf8'):null;
const options=embedded?{embeddedEngine:embedded}:{},make=()=>harness(options),copy=x=>JSON.parse(JSON.stringify(x));
const saved=h=>JSON.parse(h.context.LWWorkflow.unpackState(h.command('getvalueof')));
const trace=[];
function recall(h){const state=saved(h);state.options.minutes=5;h.command('setvalueof',JSON.stringify(state));assert.equal(h.last().error,'');return state;}
test('root exact sequence rejects the later minutes change before mutation, then accepts it after explicit Read',()=>{
 const h=make();h.ready();recall(h);const api=h.apiCreations;trace.push({phase:'recall',current:h.context.options.minutes,pending:h.context.pendingConfig.options.minutes,error:h.last().error});
 h.command('setoption','minutes',6);assert.match(h.last().error,/Saved settings.*Read before changing arrangement or source settings/);assert.equal(h.context.options.minutes,4);assert.equal(h.context.pendingConfig.options.minutes,5);assert.equal(saved(h).options.minutes,5);assert.equal(h.apiCreations,api);trace.push({phase:'new_setoption_explicitly_rejected',current:h.context.options.minutes,pending:h.context.pendingConfig.options.minutes,error:h.last().error});
 h.command('action','read',1);assert.equal(h.last().error,'');assert.equal(h.context.options.minutes,5);assert.equal(h.context.pendingConfig,null);assert.equal(h.calls.length,0);trace.push({phase:'read_recalled_settings',current:h.context.options.minutes,pending:null,error:h.last().error});
 h.command('setoption','minutes',6);assert.equal(h.last().error,'');assert.equal(saved(h).options.minutes,6);h.command('action','read',1);assert.equal(h.context.options.minutes,6);assert.equal(h.calls.length,0);trace.push({phase:'new_change_after_read_retained',current:h.context.options.minutes,pending:null,error:h.last().error});
});
const musical=[['minutes',6],['drops',3],['breaks',1],['kickFromStart',false],['fullness','lean'],['inputMode','session'],['sceneIndex',2],['sourceTiming','loop-bank'],['repeatTail','section-end'],['kickTrackId',0],['referenceTrackId',0]];
for(const [name,value]of musical)test('pending recall rejects '+name+' consistently with the disabled business UI, without changing saved or current intent',()=>{
 const h=make();h.ready();const state=recall(h),before=JSON.stringify(h.context.options),api=h.apiCreations;
 h.command('setoption',name,value);assert.match(h.last().error,/Read before changing arrangement or source settings/);assert.equal(JSON.stringify(h.context.options),before);assert.deepEqual(saved(h),state);assert.equal(h.apiCreations,api);assert.equal(h.calls.length,0);assert.equal(h.context.plan,null);assert.equal(h.context.manifest,null);assert.equal(h.last().ready,false);
 h.command('action','read',1);assert.equal(h.last().error,'');h.command('setoption',name,value);assert.equal(h.last().error,'');assert.equal(h.context.options[name],value);assert.equal(h.calls.length,0);
});
test('display preferences remain allowed and update both staged saved intent and current display before Read',()=>{
 const h=make();h.ready();recall(h);const api=h.apiCreations;
 for(const [name,value]of [['helpLanguage','bilingual'],['uiTheme','day'],['viewMode','advanced']]){h.command('setoption',name,value);assert.equal(h.last().error,'');assert.equal(h.context.options[name],value);assert.equal(h.context.pendingConfig.options[name],value);assert.equal(saved(h).options[name],value);}
 assert.equal(h.apiCreations,api);assert.equal(h.last().ready,false);h.command('action','build',1);h.command('action','clear',1);assert.equal(h.calls.length,0);
 h.command('action','read',1);assert.equal(h.last().error,'');assert.equal(h.last().options.helpLanguage,'bilingual');assert.equal(h.last().options.uiTheme,'day');assert.equal(h.last().options.viewMode,'advanced');assert.equal(h.last().options.minutes,5);
});
test('cold parameter delivery cannot override staged intent, initialize the device or grant write authority',()=>{
 const original=make();original.ready();const h=make();h.command('setvalueof',original.command('getvalueof'));const before=saved(h);
 for(const [name,value]of musical){h.command('setoption',name,value);assert.match(h.last().error,/Read before changing/);assert.deepEqual(saved(h),before);}
 for(const command of ['read','build','clear','preview'])h.command('action',command,1);h.flush();assert.equal(h.apiCreations,0);assert.equal(h.calls.length,0);assert.equal(h.propertySets.length,0);assert.equal(h.context.manifest,null);
});
test('strict mother and manual voice intent survive a rejected option; Read still requires new analysis and Apply',()=>{
 const b=strict(options),h=b.h;h.command('setcell',10,'r1','off');const before=saved(h);h.command('setvalueof',h.command('getvalueof'));const api=h.apiCreations;
 h.command('setoption','fullness','full');assert.match(h.last().error,/Read before changing/);assert.deepEqual(saved(h).referenceDuration,before.referenceDuration);assert.deepEqual(saved(h).workflow,before.workflow);assert.equal(h.apiCreations,api);
 h.command('action','read',1);assert.equal(h.last().error,'');assert.equal(h.last().referenceAnalysis.duration.status,'needs-analysis');assert.equal(h.last().durationBlocked,true);assert.equal(h.context.overrides['10:r1'],false);h.command('build');assert(h.last().error);assert.equal(h.calls.length,0);assert.equal(h.context.manifest,null);
});
test('adjacent manual source/voice/structure operations remain refused while the recalled binding is pending',()=>{
 for(const command of [['guide','minimal'],['sourcescope',1],['setrole',10,'bass'],['setpolicy',10,'always'],['usetrack',10,0],['energy',10,'high'],['referencepolicy','strict']]){const h=make();h.ready();const before=recall(h),api=h.apiCreations;h.command(...command);assert.match(h.last().error,/Saved settings.*Read/);assert.deepEqual(saved(h),before);assert.equal(h.apiCreations,api);assert.equal(h.calls.length,0);assert.equal(h.context.plan,null);}
});
test('ordinary parameter changes without a recall retain existing behavior and validation',()=>{
 const h=make();h.ready();h.command('setoption','minutes',6);assert.equal(h.last().error,'');assert.equal(h.last().options.minutes,6);const before=copy(saved(h));h.command('setoption','minutes',99);assert.match(h.last().error,/between 3 and 7/);assert.deepEqual(saved(h),before);assert.equal(h.calls.length,0);
});
test.after(()=>{if(process.env.HUAIDJ_RECALL_OPTION_PROOF)fs.writeFileSync(path.join(__dirname,process.env.HUAIDJ_RECALL_OPTION_PROOF),JSON.stringify({scope:'Local source or actual decoded AMXD engine in FakeLiveAPI/FakeTask only; no host/parameter automation acceptance',engine:embedded?'actual-decoded-amxd':'local-source',semantic:'Reject musical/source option changes before mutation while recalled settings await Read; allow synchronized display preferences',trace},null,2)+'\n',{flag:'wx'});});
