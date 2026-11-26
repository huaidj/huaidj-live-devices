/* Family Motion offline control core. No LiveAPI, audio I/O, clocks or file writes. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.FamilyMotionCore = factory(); }
}(this, function () {
  'use strict';
  var VERSION = '0.2.0-offline-dev';
  var SCHEMA_VERSION = 'family-motion/2';
  var ALGORITHM_VERSION = 'family-motion-controls/2';
  var RNG_VERSION = 'fnv1a-murmur3-v1';
  var GROUPS = ['Colour', 'Texture', 'Space'];
  var DEFAULTS = {parent:0,distance:0.06,chance:0.15,phraseBars:4,cohesion:0.85,glideBeats:2,anchor:0.65,motion:0.4};
  var LIMITS = {parent:[0,2],distance:[0,0.18],chance:[0,0.4],cohesion:[0.5,1],glideBeats:[0.125,8],anchor:[0,1],motion:[0,1]};
  var EPS = 1e-9;
  function own(o,k) { return Object.prototype.hasOwnProperty.call(o,k); }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function integer(x) { return finite(x) && Math.floor(x) === x; }
  function u32(x) { return integer(x) && x >= 0 && x <= 4294967295; }
  function text(x) { return typeof x === 'string' && x.length > 0; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function clamp(x,a,b) { return Math.max(a,Math.min(b,x)); }
  function imul(a,b) { var ah=(a>>>16)&65535,al=a&65535,bh=(b>>>16)&65535,bl=b&65535; return (al*bl+(((ah*bl+al*bh)&65535)<<16))|0; }
  function utf8(s) {
    var out=[],i,c,d;
    for(i=0;i<s.length;i+=1){c=s.charCodeAt(i);if(c>=55296&&c<=56319&&i+1<s.length){d=s.charCodeAt(i+1);if(d>=56320&&d<=57343){c=65536+((c-55296)<<10)+(d-56320);i+=1;}}
      if(c<128){out.push(c);}else if(c<2048){out.push(192|(c>>6),128|(c&63));}else if(c<65536){out.push(224|(c>>12),128|((c>>6)&63),128|(c&63));}else{out.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63));}}
    return out;
  }
  function randomUint32(key) {
    if(!key||!u32(key.seed)||!u32(key.runId)||typeof key.barKey!=='string'||typeof key.streamId!=='string'||typeof key.slotId!=='string'){throw new Error('Invalid RNG key');}
    var bytes=[],h=2166136261,i;
    function number(n){bytes.push(n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255);}
    function string(s){var b=utf8(s),j;number(b.length);for(j=0;j<b.length;j+=1){bytes.push(b[j]);}}
    string('family-motion/rng/1');number(key.seed);number(key.runId);string(key.barKey);string(key.streamId);string(key.slotId);
    for(i=0;i<bytes.length;i+=1){h=(h^bytes[i])>>>0;h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}
    h=(h^(h>>>16))>>>0;h=imul(h,2246822507)>>>0;h=(h^(h>>>13))>>>0;h=imul(h,3266489909)>>>0;return (h^(h>>>16))>>>0;
  }
  function random(key) { return randomUint32(key)/4294967296; }
  function ramp(from,to,start,duration) { return {from:from,to:to,startBeat:start,durationBeats:duration}; }
  function rampValue(r,beat) { var t=r.durationBeats<=0?1:clamp((beat-r.startBeat)/r.durationBeats,0,1);return r.from+(r.to-r.from)*(t*t*(3-2*t)); }
  function constant(value,beat) { return ramp(value,value,beat,0); }
  function controlsWith(patch,base) {
    var out=clone(base||DEFAULTS),k,v;
    if(!patch||typeof patch!=='object'||Array.isArray(patch)){throw new Error('Controls must be an object');}
    for(k in patch){if(own(patch,k)){v=patch[k];if(k==='phraseBars'){if(v!==2&&v!==4&&v!==8){throw new Error('phraseBars must be 2, 4 or 8');}}
      else if(!own(LIMITS,k)||!finite(v)||v<LIMITS[k][0]||v>LIMITS[k][1]){throw new Error('Invalid control '+k);}out[k]=v;}}
    return out;
  }
  function keys(value,required,allowed,label) {
    var i,k;
    if(!value||typeof value!=='object'||Array.isArray(value)){throw new Error('Invalid '+label);}
    for(i=0;i<required.length;i+=1){if(!own(value,required[i])){throw new Error('Missing '+label+'.'+required[i]);}}
    if(allowed){for(k in value){if(own(value,k)&&allowed.indexOf(k)<0){throw new Error('Unknown '+label+'.'+k);}}}
  }
  function counter(value,label) {if(!integer(value)||value<0||value>9007199254740991){throw new Error('Invalid '+label);}}
  function numeric(value,min,max,label) {if(!finite(value)||value<min||value>max){throw new Error('Invalid '+label);}}
  function parentSet(value,min,max,label) {var names=['A','B','C'],i;keys(value,names,names,label);for(i=0;i<names.length;i+=1){numeric(value[names[i]],min,max,label+'.'+names[i]);}}
  function savedRamp(value,min,max,label) {
    var names=['from','to','startBeat','durationBeats'];keys(value,names,names,label);
    numeric(value.from,min,max,label+'.from');numeric(value.to,min,max,label+'.to');numeric(value.startBeat,0,1576808,label+'.startBeat');numeric(value.durationBeats,0,8,label+'.durationBeats');
  }
  function normalizeSlot(input) {
    var s=clone(input),i,k,required=['min','max','safeMin','safeMax','currentValue'];
    if(!text(s.slotId)||!text(s.targetIdentity)){throw new Error('slotId and targetIdentity are required');}
    if(s.parameterType!=='continuous'||s.domain!=='rack_macro_linear'){throw new Error('Only calibrated continuous Rack macro coordinates are supported');}
    for(i=0;i<required.length;i+=1){if(!finite(s[required[i]])){throw new Error('Invalid '+required[i]+' for '+s.slotId);}}
    if(!(s.min>=0&&s.max<=127&&s.min<s.max&&s.min<=s.safeMin&&s.safeMin<s.safeMax&&s.safeMax<=s.max)){throw new Error('Invalid Rack macro safe range for '+s.slotId);}
    if(s.currentValue<s.safeMin||s.currentValue>s.safeMax){throw new Error('Current value outside calibrated safe range');}
    keys(s.parents,['A','B','C'],['A','B','C'],'parents');
    for(i=0;i<3;i+=1){k=['A','B','C'][i];if(!finite(s.parents[k])||s.parents[k]<s.safeMin||s.parents[k]>s.safeMax){throw new Error('Invalid parent '+k);}}
    s.parentTrim=own(s,'parentTrim')?s.parentTrim:{A:0,B:0,C:0};
    keys(s.parentTrim,['A','B','C'],['A','B','C'],'parentTrim');
    for(i=0;i<3;i+=1){k=['A','B','C'][i];if(!finite(s.parentTrim[k])||Math.abs(s.parentTrim[k])>s.safeMax-s.safeMin){throw new Error('Invalid captured Trim for '+k);}}
    if(GROUPS.indexOf(s.group)<0){throw new Error('Unknown musical group');}
    s.weight=own(s,'weight')?s.weight:1;s.trim=own(s,'trim')?s.trim:0;
    if(!finite(s.weight)||Math.abs(s.weight)>1||!finite(s.trim)||Math.abs(s.trim)>s.safeMax-s.safeMin){throw new Error('Invalid weight or trim');}
    s.randomizable=s.randomizable!==false;s.locked=s.locked===true;s.validation=s.validation||{status:'UNVERIFIED'};return s;
  }
  function savedMappings(list,legacy,label) {
    var normalized=[],seen=Object.create(null),i,s;
    if(!Array.isArray(list)||list.length>8){throw new Error('Invalid '+label);}
    for(i=0;i<list.length;i+=1){
      s=list[i];keys(s,['slotId','targetIdentity','parameterType','domain','min','max','safeMin','safeMax','currentValue','parents','group','weight','trim','randomizable','locked','validation'].concat(legacy?[]:['parentTrim']),null,label);
      if(typeof s.randomizable!=='boolean'||typeof s.locked!=='boolean'){throw new Error('Invalid mapping flags');}
      if(!legacy){parentSet(s.parentTrim,-127,127,'parentTrim');}
      keys(s.validation,['status'],null,'validation');if(['UNVERIFIED','VERIFIED','STALE','INVALIDATED'].indexOf(s.validation.status)<0){throw new Error('Invalid validation status');}
      s=normalizeSlot(s);if(own(seen,s.slotId)){throw new Error('Duplicate persisted slotId');}seen[s.slotId]=true;normalized.push(s);
    }
    return normalized;
  }
  function validateSaved(saved,legacy) {
    var top=['schemaVersion','rngVersion','coreVersion','instanceId','mode','seed','pendingSeed','controls','mappings','mappingRevision','parentsRevision','activeParentsRevision','resumeOnLoad','run','declaredCapabilities'];
    var runKeys=['runId','originBeat','transport','controlRamps','slots','state','enabled','frozen','seekHold','epoch','nextEligibleBar','journalLimit','pendingAction','stats','journal','journalDropped'];
    var runtimeKeys=['active','activeParents','deltaRamp','frozenRamp','baseHold','baseBlend','releaseRamp','disabledReason'];
    var states=['DISARMED','READY','RUNNING','FROZEN','STOPPED_HOLD','SEEK_HOLD','RELEASING','FAULT'];
    var normalized=[],domain,byId=Object.create(null),seen=Object.create(null),i,k,s,r,rs,span,run=saved.run,controlNames=Object.keys(DEFAULTS),v;
    if(!legacy){top.push('migration');runKeys.push('algorithmVersion','sourceCoreVersion','mappingSnapshot');runtimeKeys.push('activeParentTrim');}
    keys(saved,top,top,'state');keys(run,runKeys,runKeys,'run');
    if(!text(saved.coreVersion)||!text(saved.instanceId)||['UNSELECTED','OWN','FOLLOW'].indexOf(saved.mode)<0||!u32(saved.seed)||(saved.pendingSeed!==null&&!u32(saved.pendingSeed))||saved.resumeOnLoad!==false){throw new Error('Invalid state identity, mode, seed or resume policy');}
    counter(saved.mappingRevision,'mappingRevision');counter(saved.parentsRevision,'parentsRevision');counter(saved.activeParentsRevision,'activeParentsRevision');
    if(saved.activeParentsRevision>saved.parentsRevision){throw new Error('Active parent revision exceeds library revision');}
    keys(saved.controls,controlNames,controlNames,'controls');controlsWith(saved.controls,DEFAULTS);
    normalized=savedMappings(saved.mappings,legacy,'mappings');
    domain=legacy?normalized:savedMappings(run.mappingSnapshot,false,'run.mappingSnapshot');
    for(i=0;i<domain.length;i+=1){byId[domain[i].slotId]=domain[i];}
    if(!u32(run.runId)||states.indexOf(run.state)<0||typeof run.enabled!=='boolean'||typeof run.frozen!=='boolean'||typeof run.seekHold!=='boolean'){throw new Error('Invalid run identity or state');}
    numeric(run.originBeat,0,1576808,'originBeat');counter(run.epoch,'epoch');counter(run.nextEligibleBar,'nextEligibleBar');counter(run.journalDropped,'journalDropped');
    if(!integer(run.journalLimit)||run.journalLimit<32||run.journalLimit>4096){throw new Error('Invalid journal limit');}
    keys(run.transport,['initialized','beat','playing','signature'],['initialized','beat','playing','signature'],'transport');numeric(run.transport.beat,0,1576800,'transport.beat');
    if(typeof run.transport.initialized!=='boolean'||typeof run.transport.playing!=='boolean'||!Array.isArray(run.transport.signature)||run.transport.signature.length!==2||!integer(run.transport.signature[0])||!integer(run.transport.signature[1])||run.transport.signature[0]<=0||run.transport.signature[1]<=0){throw new Error('Invalid saved transport');}
    keys(run.controlRamps,['parent','distance','motion'],['parent','distance','motion'],'controlRamps');
    for(k in run.controlRamps){if(own(run.controlRamps,k)){savedRamp(run.controlRamps[k],LIMITS[k][0],LIMITS[k][1],'controlRamps.'+k);}}
    if(!Array.isArray(run.slots)||run.slots.length>8){throw new Error('Invalid run slot list');}
    for(i=0;i<run.slots.length;i+=1){
      rs=run.slots[i];keys(rs,['slotId','runtime'],['slotId','runtime'],'runSlot');s=byId[rs.slotId];if(!s||own(seen,rs.slotId)){throw new Error('Unknown or duplicate run slot');}seen[rs.slotId]=true;r=rs.runtime;keys(r,runtimeKeys,runtimeKeys,'slotRuntime');span=s.safeMax-s.safeMin;
      if(typeof r.active!=='boolean'||(r.disabledReason!==null&&typeof r.disabledReason!=='string')){throw new Error('Invalid runtime flags');}
      parentSet(r.activeParents,s.safeMin,s.safeMax,'activeParents');if(!legacy){parentSet(r.activeParentTrim,-span,span,'activeParentTrim');}
      savedRamp(r.deltaRamp,-1,1,'deltaRamp');
      if(r.frozenRamp!==null){keys(r.frozenRamp,['to','remainingBeats'],['to','remainingBeats'],'frozenRamp');numeric(r.frozenRamp.to,-1,1,'frozenRamp.to');numeric(r.frozenRamp.remainingBeats,0,8,'frozenRamp.remainingBeats');}
      if(r.baseHold!==null){numeric(r.baseHold,-254,381,'baseHold');}
      if(r.baseBlend!==null){keys(r.baseBlend,['from','startBeat','durationBeats'],['from','startBeat','durationBeats'],'baseBlend');numeric(r.baseBlend.from,-254,381,'baseBlend.from');numeric(r.baseBlend.startBeat,0,1576808,'baseBlend.startBeat');numeric(r.baseBlend.durationBeats,0,8,'baseBlend.durationBeats');}
      if(r.releaseRamp!==null){savedRamp(r.releaseRamp,s.safeMin,s.safeMax,'releaseRamp');}
    }
    if(run.pendingAction!==null){
      v=run.pendingAction;keys(v,['type','endBeat'],['type','endBeat','resumeBeat'],'pendingAction');if(['home','reset','release'].indexOf(v.type)<0){throw new Error('Invalid pending action');}numeric(v.endBeat,0,1576808,'pendingAction.endBeat');
      if(v.type==='reset'){numeric(v.resumeBeat,v.endBeat,1576808,'pendingAction.resumeBeat');}
      else if(own(v,'resumeBeat')){throw new Error('Unexpected resumeBeat');}
    }
    keys(run.stats,['barsEvaluated','gatePasses','eventsWithChanges'],['barsEvaluated','gatePasses','eventsWithChanges'],'stats');
    for(k in run.stats){if(own(run.stats,k)){counter(run.stats[k],'stats.'+k);}}
    if(run.stats.gatePasses>run.stats.barsEvaluated||run.stats.eventsWithChanges>run.stats.gatePasses){throw new Error('Inconsistent event counters');}
    if(!Array.isArray(run.journal)||run.journal.length>run.journalLimit){throw new Error('Invalid journal');}
    for(i=0;i<run.journal.length;i+=1){v=run.journal[i];keys(v,['type','beat','runId'],null,'journalEvent');if(!text(v.type)||!u32(v.runId)){throw new Error('Invalid journal event');}numeric(v.beat,0,1576808,'journalEvent.beat');}
    keys(saved.declaredCapabilities,['follow','seekPolicy','loopPolicy','fullJournalReplay'],['follow','seekPolicy','loopPolicy','fullJournalReplay'],'capabilities');
    if(saved.declaredCapabilities.follow!==false||saved.declaredCapabilities.seekPolicy!=='hold'||saved.declaredCapabilities.loopPolicy!=='hold'||saved.declaredCapabilities.fullJournalReplay!==false){throw new Error('Unsupported capability declaration');}
    if(!legacy){
      if(['family-motion-controls/1',ALGORITHM_VERSION].indexOf(run.algorithmVersion)<0||!text(run.sourceCoreVersion)){throw new Error('Unknown trajectory algorithm version');}
      if(saved.migration!==null){v=saved.migration;keys(v,['fromSchema','sourceCoreVersion','warnings'],['fromSchema','sourceCoreVersion','warnings'],'migration');if(v.fromSchema!=='family-motion/1'||!text(v.sourceCoreVersion)||!Array.isArray(v.warnings)||v.warnings.some(function(x){return typeof x!=='string';})){throw new Error('Invalid migration metadata');}}
    }
    return normalized;
  }
  function create(config) {
    if(config===undefined){config={};}
    keys(config,[],['seed','runId','originBeat','instanceId','controls','journalLimit','mappings','mode','testMode'],'config');
    if(own(config,'runId')&&!u32(config.runId)){throw new Error('runId must be uint32');}
    if(own(config,'originBeat')){numeric(config.originBeat,0,1576800,'originBeat');}
    if(own(config,'instanceId')&&!text(config.instanceId)){throw new Error('Invalid instanceId');}
    if(own(config,'journalLimit')&&(!integer(config.journalLimit)||config.journalLimit<32||config.journalLimit>4096)){throw new Error('Invalid journalLimit');}
    if(own(config,'testMode')&&typeof config.testMode!=='boolean'){throw new Error('Invalid testMode');}
    var controls=controlsWith(config.controls||{},DEFAULTS),seed=own(config,'seed')?config.seed:20261025;
    if(!u32(seed)){throw new Error('Seed must be uint32');}
    var testMode=config.testMode===true,mode='UNSELECTED',state='DISARMED',enabled=false,frozen=false,seekHold=false;
    var slots=[],runSlots=Object.create(null),epoch=0,parentsRevision=0,activeParentsRevision=0,mappingRevision=0,needsRevalidation=false;
    var transport={initialized:false,beat:0,playing:false,signature:[4,4]},pendingSeed=null,pendingAction=null;
    var runId=u32(config.runId)?config.runId:0,originBeat=finite(config.originBeat)?config.originBeat:0,nextEligibleBar=0;
    var instanceId=text(config.instanceId)?config.instanceId:'family-motion-unassigned';
    var controlRamps={parent:constant(controls.parent,0),distance:constant(controls.distance,0),motion:constant(controls.motion,0)};
    var stats={barsEvaluated:0,gatePasses:0,eventsWithChanges:0},journal=[],journalDropped=0,journalLimit=1024,warnings=[],lastError=null,restoredRun=null,migration=null;
    if(integer(config.journalLimit)&&config.journalLimit>=32&&config.journalLimit<=4096){journalLimit=config.journalLimit;}
    function warn(code){if(warnings.indexOf(code)<0){warnings.push(code);}}
    function record(event){event.beat=transport.beat;event.runId=runId;journal.push(event);if(journal.length>journalLimit){journal.shift();journalDropped+=1;}}
    function effective(){var e=clone(controls),k;for(k in controlRamps){if(own(controlRamps,k)){e[k]=rampValue(controlRamps[k],transport.beat);}}return e;}
    function parentValue(s,r){var p=effective().parent,a=r.activeParents,t=r.activeParentTrim,A=a.A-t.A,B=a.B-t.B,C=a.C-t.C;return (p<=1?A+(B-A)*p:B+(C-B)*(p-1))+s.trim;}
    function baseValue(s,r){var target=parentValue(s,r),t;if(r.baseHold!==null){return r.baseHold;}if(!r.baseBlend){return target;}t=r.baseBlend.durationBeats<=0?1:clamp((transport.beat-r.baseBlend.startBeat)/r.baseBlend.durationBeats,0,1);t=t*t*(3-2*t);return r.baseBlend.from+(target-r.baseBlend.from)*t;}
    function outputFor(s){var r=runSlots[s.slotId],e,b,d,v;if(!enabled||!r||!r.active){return null;}e=effective();b=baseValue(s,r);d=rampValue(r.deltaRamp,transport.beat)*e.distance;v=clamp(b+e.motion*d*(s.safeMax-s.safeMin),s.safeMin,s.safeMax);if(state==='RELEASING'&&r.releaseRamp){v=clamp(rampValue(r.releaseRamp,transport.beat),s.safeMin,s.safeMax);}
      return {slotId:s.slotId,targetIdentity:s.targetIdentity,mode:'OWN',epoch:epoch,value:v,baseValue:b,generatedOffset:e.motion*d*(s.safeMax-s.safeMin),delta:d,safeMin:s.safeMin,safeMax:s.safeMax,safeSpan:s.safeMax-s.safeMin};}
    function reasonsFor(s,duplicate){var v=s.validation||{},reasons=[];if(s.locked){reasons.push('SLOT_LOCKED');}if(duplicate){reasons.push('DUPLICATE_TARGET');}if(needsRevalidation){reasons.push('REVALIDATION_REQUIRED');}
      if(v.status!=='VERIFIED'){reasons.push('UNVERIFIED_MAPPING');}if(!text(v.evidenceRef)){reasons.push('MISSING_EVIDENCE');}
      if(v.source!=='live_readback'&&!(testMode&&v.source==='unit_test_fixture')){reasons.push('UNTRUSTED_EVIDENCE');}
      if(v.targetIdentity!==s.targetIdentity||v.observedMin!==s.min||v.observedMax!==s.max){reasons.push('EVIDENCE_TARGET_MISMATCH');}
      if(v.continuous!==true||v.calibrated!==true){reasons.push('UNCALIBRATED_TARGET');}if(v.automationState!==0){reasons.push('AUTOMATION_NOT_CLEAR');}if(v.isEnabled!==true||v.conflictFree!==true){reasons.push('TARGET_OWNERSHIP_UNCONFIRMED');}return reasons;
    }
    function ready(){var out={ok:false,ready:false,mode:mode,errors:[],slots:[]},counts=Object.create(null),i,s,rs,valid=0;
      for(i=0;i<slots.length;i+=1){s=slots[i];counts[s.targetIdentity]=(counts[s.targetIdentity]||0)+1;}
      for(i=0;i<slots.length;i+=1){s=slots[i];rs=reasonsFor(s,counts[s.targetIdentity]>1);out.slots.push({slotId:s.slotId,ready:rs.length===0,reasons:rs});if(rs.length===0){valid+=1;}}
      if(mode!=='OWN'){out.errors.push(mode==='FOLLOW'?'FOLLOW_UNAVAILABLE':'MODE_NOT_SELECTED');}if(!transport.initialized){out.errors.push('TRANSPORT_UNINITIALIZED');}if(transport.signature[0]!==4||transport.signature[1]!==4){out.errors.push('UNSUPPORTED_SIGNATURE');}if(valid===0){out.errors.push('NO_VERIFIED_TARGETS');}out.ok=out.errors.length===0;out.ready=out.ok;return out;
    }
    function refreshReadyState(){if(!enabled){state=ready().ok?'READY':'DISARMED';}}
    function getSnapshot(options){var e=effective(),outs=[],details=[],i,s,r,o,tail=32;options=options||{};if(options.includeJournal===true){tail=journalLimit;}else if(integer(options.journalLimit)&&options.journalLimit>=0){tail=Math.min(options.journalLimit,journalLimit);}
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];o=outputFor(s);if(o){outs.push(o);}details.push({slotId:s.slotId,targetIdentity:s.targetIdentity,group:s.group,parents:clone(s.parents),parentTrim:clone(s.parentTrim),activeParents:r?clone(r.activeParents):clone(s.parents),activeParentTrim:r?clone(r.activeParentTrim):clone(s.parentTrim),active:!!(r&&r.active&&enabled),delta:r?rampValue(r.deltaRamp,transport.beat)*e.distance:0,deltaTarget:r?r.deltaRamp.to*e.distance:0,validationStatus:s.validation.status,disabledReason:r?r.disabledReason:null});}
      return {version:VERSION,schemaVersion:SCHEMA_VERSION,rngVersion:RNG_VERSION,state:state,enabled:enabled,mode:mode,instanceId:instanceId,seed:seed,pendingSeed:pendingSeed,runId:runId,originBeat:originBeat,epoch:epoch,mappingRevision:mappingRevision,parentsRevision:parentsRevision,activeParentsRevision:activeParentsRevision,controls:clone(controls),effectiveControls:e,transport:clone(transport),pendingAction:pendingAction?clone(pendingAction):null,outputs:outs,slots:details,stats:clone(stats),warnings:warnings.slice(),lastError:lastError?clone(lastError):null,journal:tail?clone(journal.slice(-tail)):[],journalCount:journal.length,journalDropped:journalDropped,needsRevalidation:needsRevalidation,restoredRunAvailable:restoredRun!==null,migration:migration?clone(migration):null,capabilities:{follow:false,seekPolicy:'hold',loopPolicy:'hold',timeSignature:'4/4',runtimeVerified:false,fullJournalReplay:false,rawPluginParameters:false},testEvidenceOnly:testMode};}
    function result(ok,code,message){if(!ok){lastError={code:code,message:message||code};}return {ok:ok,code:code||null,message:message||null,snapshot:getSnapshot({journalLimit:0})};}
    function detach(next,why){enabled=false;frozen=false;seekHold=false;pendingAction=null;epoch+=1;needsRevalidation=true;state=next||'DISARMED';if(why){record({type:'detach',reason:why});}}
    function fault(code,message){detach('FAULT',code);return result(false,code,message);}
    function configureMappings(input){var next=[],ids=Object.create(null),i,s;
      if(enabled||state==='RELEASING'){return result(false,'MAPPING_BUSY','Release before configuring mappings');}if(!Array.isArray(input)||input.length>8){return result(false,'INVALID_MAPPINGS','Expected up to eight slots');}
      try{for(i=0;i<input.length;i+=1){s=normalizeSlot(input[i]);if(ids[s.slotId]){throw new Error('Duplicate slotId');}ids[s.slotId]=true;next.push(s);}}catch(err){return result(false,'INVALID_MAPPINGS',String(err.message));}
      slots=next;runSlots=Object.create(null);mappingRevision+=1;epoch+=1;needsRevalidation=false;parentsRevision+=1;activeParentsRevision=parentsRevision;refreshReadyState();return result(true);
    }
    function setMode(value){if(enabled){return result(false,'MODE_CHANGE_REQUIRES_RELEASE');}if(value!=='OWN'&&value!=='FOLLOW'&&value!=='UNSELECTED'){return result(false,'INVALID_MODE');}mode=value;epoch+=1;refreshReadyState();return result(true);}
    function enable(){var check=ready(),i,s,valid=Object.create(null);if(enabled){return result(false,'ALREADY_ENABLED');}if(!check.ok){return result(false,check.errors[0],check.errors.join(', '));}
      for(i=0;i<check.slots.length;i+=1){valid[check.slots[i].slotId]=check.slots[i].ready;}
      if(restoredRun!==null){runId=(runId+1)>>>0;restoredRun=null;}
      runSlots=Object.create(null);for(i=0;i<slots.length;i+=1){s=slots[i];runSlots[s.slotId]={active:valid[s.slotId],activeParents:clone(s.parents),activeParentTrim:clone(s.parentTrim),deltaRamp:constant(0,transport.beat),frozenRamp:null,baseHold:null,baseBlend:{from:s.currentValue,startBeat:transport.beat,durationBeats:controls.glideBeats},releaseRamp:null,disabledReason:valid[s.slotId]?null:'VALIDATION_FAILED'};}
      controlRamps={parent:constant(controls.parent,transport.beat),distance:constant(controls.distance,transport.beat),motion:constant(controls.motion,transport.beat)};
      enabled=true;frozen=false;seekHold=false;pendingAction=null;state=transport.playing?'RUNNING':'STOPPED_HOLD';epoch+=1;activeParentsRevision=parentsRevision;nextEligibleBar=Math.floor(transport.beat/4)+1;record({type:'enabled',mode:'OWN',mappingRevision:mappingRevision});return result(true);
    }
    function rng(bar,stream,id){return random({seed:seed,runId:runId,barKey:'bar:'+bar,streamId:stream,slotId:id||''});}
    function newBar(bar){var major,rank,selected,scale,i,s,r,shared,independent,noise,current,proposal,changed=[];
      stats.barsEvaluated+=1;
      if(pendingSeed!==null){seed=pendingSeed;pendingSeed=null;runId=(runId+1)>>>0;record({type:'seed_committed',seed:seed});}
      major=((bar-Math.floor(originBeat/4))%controls.phraseBars)===0;
      if(rng(bar,'gate','')>=controls.chance){record({type:'bar',barKey:bar,major:major,gatePassed:false,selectedGroups:[],changedSlots:[],config:clone(controls)});return;}
      stats.gatePasses+=1;rank=GROUPS.map(function(g){return {group:g,rank:rng(bar,'choose-group',g)};});rank.sort(function(a,b){return a.rank===b.rank?(a.group<b.group?-1:1):a.rank-b.rank;});selected=rank.slice(0,major?2:1).map(function(x){return x.group;});scale=major?0.70:0.20;
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(!r||!r.active||!s.randomizable||s.locked||selected.indexOf(s.group)<0){continue;}
        shared=rng(bar,'shared-a',s.group)-rng(bar,'shared-b',s.group);independent=rng(bar,'independent-a',s.slotId)-rng(bar,'independent-b',s.slotId);noise=controls.cohesion*shared+(1-controls.cohesion)*independent;
        current=rampValue(r.deltaRamp,transport.beat);proposal=clamp((1-controls.anchor)*r.deltaRamp.to+scale*s.weight*noise,-1,1);r.deltaRamp=ramp(current,proposal,transport.beat,controls.glideBeats);changed.push(s.slotId);
      }
      if(changed.length){stats.eventsWithChanges+=1;}record({type:'bar',barKey:bar,major:major,gatePassed:true,selectedGroups:selected,changedSlots:changed,config:clone(controls),mappingRevision:mappingRevision});
    }
    function advance(beat){var i,r,due;
      if(pendingAction){
        due=pendingAction.type==='reset'?pendingAction.resumeBeat:pendingAction.endBeat;
        if(beat>=due-EPS){
          // Settle at the musical deadline, not at whichever polling tick sees it.
          transport.beat=due;
          if(state==='RELEASING'){detach('DISARMED','safe_release_complete');}
          else if(pendingAction.type==='home'){
            for(i=0;i<slots.length;i+=1){r=runSlots[slots[i].slotId];if(r){r.deltaRamp=constant(0,due);r.frozenRamp=null;}}
            frozen=true;pendingAction=null;state=transport.playing?'FROZEN':'STOPPED_HOLD';controlRamps.distance=constant(effective().distance,due);record({type:'home_complete'});
          }else if(pendingAction.type==='reset'){pendingAction=null;frozen=false;state=transport.playing?'RUNNING':'STOPPED_HOLD';record({type:'reset_running'});}
        }
      }
      transport.beat=beat;
    }
    function enterHold(newBeat,reason){var i,s,r,e=effective(),currentBases=Object.create(null),units=Object.create(null);for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(r){currentBases[s.slotId]=baseValue(s,r);units[s.slotId]=rampValue(r.deltaRamp,transport.beat);}}
      transport.beat=newBeat;controlRamps={parent:constant(e.parent,newBeat),distance:constant(e.distance,newBeat),motion:constant(e.motion,newBeat)};
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(r){r.deltaRamp=constant(units[s.slotId],newBeat);r.baseHold=currentBases[s.slotId];r.frozenRamp=null;}}
      seekHold=true;pendingAction=null;state='SEEK_HOLD';warn(reason);record({type:'seek_hold',reason:reason});
    }
    function tick(t){var previous,wasPlaying,start,end,b,delta;
      if(!t||!finite(t.beat)||t.beat<0||t.beat>1576800||typeof t.playing!=='boolean'||!Array.isArray(t.signature)||t.signature.length!==2||!integer(t.signature[0])||!integer(t.signature[1])||t.signature[0]<=0||t.signature[1]<=0){return fault('INVALID_TRANSPORT','Invalid host musical position or signature');}
      if(!transport.initialized){transport={initialized:true,beat:t.beat,playing:t.playing,signature:t.signature.slice()};controlRamps={parent:constant(controls.parent,t.beat),distance:constant(controls.distance,t.beat),motion:constant(controls.motion,t.beat)};refreshReadyState();return result(true);}
      previous=transport.beat;wasPlaying=transport.playing;delta=t.beat-previous;transport.playing=t.playing;transport.signature=t.signature.slice();
      if(!enabled){transport.beat=t.beat;refreshReadyState();return result(true);}
      if(state==='RELEASING'){
        if(!t.playing){warn('RELEASE_NO_RAMP_WHILE_STOPPED');detach('DISARMED','release_transport_stopped');transport.beat=t.beat;return result(true);}
        if(t.seek===true||t.loopJump===true||delta<-EPS||delta>128){warn('RELEASE_DETACHED_ON_POSITION_JUMP');detach('DISARMED','release_position_jump');transport.beat=t.beat;return result(true);}
        advance(t.beat);return result(true);
      }
      if(seekHold){transport.beat=t.beat;if(t.signature[0]!==4||t.signature[1]!==4){warn('UNSUPPORTED_SIGNATURE');}return result(true);}
      if(t.signature[0]!==4||t.signature[1]!==4){enterHold(t.beat,'UNSUPPORTED_SIGNATURE');return result(true);}
      if(t.seek===true||t.loopJump===true||delta<-EPS||delta>128||(!wasPlaying&&!t.playing&&Math.abs(delta)>EPS)){enterHold(t.beat,t.loopJump===true?'LOOP_NOT_IMPLEMENTED':(delta>128?'UNVERIFIED_FORWARD_GAP':'SEEK_REQUIRES_RESET'));return result(true);}
      if(!wasPlaying&&!t.playing){advance(t.beat);if(enabled){state='STOPPED_HOLD';}return result(true);}
      // A Stop observation closes the preceding playing interval. A Resume
      // observation may arrive after the first advancing sample, without a seek.
      transport.playing=true;
      if(!wasPlaying&&state==='STOPPED_HOLD'){state=frozen?'FROZEN':'RUNNING';}
      start=Math.floor((previous+EPS)/4)+1;end=Math.floor((t.beat+EPS)/4);
      for(b=start;b<=end;b+=1){advance(b*4);if(enabled&&state==='RUNNING'&&!pendingAction&&b>=nextEligibleBar){newBar(b);}else if(enabled&&state!=='RELEASING'){record({type:'skipped_bar',barKey:b,state:state});}}
      advance(t.beat);transport.playing=t.playing;if(enabled&&!t.playing){state='STOPPED_HOLD';}return result(true);
    }
    function adoptParents(duration){var i,s,r,bases=Object.create(null);for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(r){bases[s.slotId]=baseValue(s,r);}}
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(r){r.activeParents=clone(s.parents);r.activeParentTrim=clone(s.parentTrim);r.baseHold=null;r.baseBlend={from:bases[s.slotId],startBeat:transport.beat,durationBeats:duration};}}activeParentsRevision=parentsRevision;
    }
    function setControls(patch){var next,e,k,changed={},count=0,adopt;
      try{next=controlsWith(patch,controls);}catch(err){return result(false,'INVALID_CONTROLS',String(err.message));}
      for(k in patch){if(own(patch,k)&&next[k]!==controls[k]){changed[k]=next[k];count+=1;}}
      adopt=enabled&&own(patch,'parent')&&!seekHold&&parentsRevision!==activeParentsRevision;
      if(count===0&&!adopt){return result(true);}
      e=effective();if(adopt){adoptParents(next.glideBeats);}controls=next;
      if(!seekHold){for(k in controlRamps){if(own(controlRamps,k)&&own(changed,k)){if(k==='distance'&&frozen){continue;}controlRamps[k]=enabled?ramp(e[k],controls[k],transport.beat,controls.glideBeats):constant(controls[k],transport.beat);}}}
      record({type:'controls',patch:changed,adoptedParents:adopt});return result(true);
    }
    function setSeed(value){if(!u32(value)){return result(false,'INVALID_SEED');}if(value===seed){if(pendingSeed===null){return result(true);}pendingSeed=null;record({type:'seed_cancelled',seed:value});return result(true);}if(enabled){if(pendingSeed===value){return result(true);}pendingSeed=value;}else{seed=value;pendingSeed=null;}record({type:'seed_requested',seed:value});return result(true);}
    function capture(label){var i,s,o;if(label!=='A'&&label!=='B'&&label!=='C'){return result(false,'INVALID_PARENT');}if(!enabled||mode!=='OWN'||state==='RELEASING'){return result(false,'CAPTURE_UNAVAILABLE');}
      for(i=0;i<slots.length;i+=1){s=slots[i];o=outputFor(s);if(o){s.parents[label]=o.value;s.parentTrim[label]=s.trim;}}parentsRevision+=1;record({type:'capture',label:label,parentsRevision:parentsRevision,activation:'next_parent_or_home'});return result(true);
    }
    function freeze(value){var i,s,r,current,remaining,e;if(typeof value!=='boolean'){return result(false,'INVALID_FREEZE');}if(!enabled||state==='RELEASING'){return result(false,'FREEZE_UNAVAILABLE');}if(seekHold){return result(false,'SEEK_REQUIRES_RESET');}
      if(value){e=effective();for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(r){current=rampValue(r.deltaRamp,transport.beat);remaining=Math.max(0,r.deltaRamp.startBeat+r.deltaRamp.durationBeats-transport.beat);if(!frozen){r.frozenRamp={to:r.deltaRamp.to,remainingBeats:remaining};}r.deltaRamp=constant(current,transport.beat);}}controlRamps.distance=constant(e.distance,transport.beat);frozen=true;pendingAction=null;state=transport.playing?'FROZEN':'STOPPED_HOLD';}
      else{for(i=0;i<slots.length;i+=1){r=runSlots[slots[i].slotId];if(r&&r.frozenRamp){r.deltaRamp=ramp(rampValue(r.deltaRamp,transport.beat),r.frozenRamp.to,transport.beat,r.frozenRamp.remainingBeats);r.frozenRamp=null;}}e=effective();controlRamps.distance=ramp(e.distance,controls.distance,transport.beat,controls.glideBeats);frozen=false;state=transport.playing?'RUNNING':'STOPPED_HOLD';nextEligibleBar=Math.floor(transport.beat/4)+1;}
      record({type:'freeze',value:value});return result(true);
    }
    function home(){var i,r;if(!enabled||state==='RELEASING'){return result(false,'HOME_UNAVAILABLE');}if(seekHold){return result(false,'SEEK_REQUIRES_RESET');}adoptParents(4);for(i=0;i<slots.length;i+=1){r=runSlots[slots[i].slotId];if(r){r.deltaRamp=ramp(rampValue(r.deltaRamp,transport.beat),0,transport.beat,4);r.frozenRamp=null;}}frozen=false;pendingAction={type:'home',endBeat:transport.beat+4};state=transport.playing?'RUNNING':'STOPPED_HOLD';record({type:'home'});return result(true);}
    function resetRun(){var i,r,e;if(!enabled||state==='RELEASING'){return result(false,'RESET_UNAVAILABLE');}e=effective();seekHold=false;frozen=false;runId=(runId+1)>>>0;originBeat=Math.ceil((transport.beat+4-EPS)/4)*4;nextEligibleBar=Math.floor(originBeat/4);adoptParents(4);
      for(i=0;i<slots.length;i+=1){r=runSlots[slots[i].slotId];if(r){r.deltaRamp=ramp(rampValue(r.deltaRamp,transport.beat),0,transport.beat,4);r.frozenRamp=null;}}
      controlRamps={parent:ramp(e.parent,controls.parent,transport.beat,4),distance:ramp(e.distance,controls.distance,transport.beat,4),motion:ramp(e.motion,controls.motion,transport.beat,4)};pendingAction={type:'reset',endBeat:transport.beat+4,resumeBeat:originBeat};state=transport.playing?'RUNNING':'STOPPED_HOLD';record({type:'reset_run',originBeat:originBeat});return result(true);
    }
    function release(){var i,s,r,o;if(!enabled){return result(true);}if(state==='RELEASING'){return result(true);}if(!transport.playing){warn('RELEASE_NO_RAMP_WHILE_STOPPED');detach('DISARMED','release_while_stopped');return result(true);}
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];o=outputFor(s);if(r&&o){r.releaseRamp=ramp(o.value,s.currentValue,transport.beat,1);}}seekHold=false;frozen=false;state='RELEASING';pendingAction={type:'release',endBeat:transport.beat+1};record({type:'release_started'});return result(true);
    }
    function panic(){detach('DISARMED','panic');warn('PANIC_MAY_JUMP_NOT_AUDIO_MUTE');return result(true);}
    function invalidateTarget(identity,reason){var groups={},i,s,r,remaining=0;for(i=0;i<slots.length;i+=1){s=slots[i];if(s.targetIdentity===identity){groups[s.group]=true;}}
      for(i=0;i<slots.length;i+=1){s=slots[i];r=runSlots[s.slotId];if(groups[s.group]){s.validation.status='INVALIDATED';if(r){r.active=false;r.disabledReason=reason||'TARGET_INVALIDATED';}}if(r&&r.active){remaining+=1;}}
      epoch+=1;record({type:'target_invalidated',targetIdentity:identity,reason:reason||'TARGET_INVALIDATED'});if(enabled&&remaining===0){detach('FAULT','all_targets_invalid');}return result(true);
    }
    function serialize(){var runArray=[],i,s,run;for(i=0;i<slots.length;i+=1){s=slots[i];if(runSlots[s.slotId]){runArray.push({slotId:s.slotId,runtime:clone(runSlots[s.slotId])});}}
      run=restoredRun!==null&&!enabled?clone(restoredRun):{algorithmVersion:ALGORITHM_VERSION,sourceCoreVersion:VERSION,mappingSnapshot:clone(slots),runId:runId,originBeat:originBeat,transport:clone(transport),controlRamps:clone(controlRamps),slots:runArray,state:state,enabled:enabled,frozen:frozen,seekHold:seekHold,epoch:epoch,nextEligibleBar:nextEligibleBar,journalLimit:journalLimit,pendingAction:pendingAction?clone(pendingAction):null,stats:clone(stats),journal:clone(journal),journalDropped:journalDropped};
      return {schemaVersion:SCHEMA_VERSION,rngVersion:RNG_VERSION,coreVersion:VERSION,instanceId:instanceId,mode:mode,seed:seed,pendingSeed:pendingSeed,controls:clone(controls),mappings:clone(slots),mappingRevision:mappingRevision,parentsRevision:parentsRevision,activeParentsRevision:activeParentsRevision,resumeOnLoad:false,run:run,migration:migration?clone(migration):null,declaredCapabilities:{follow:false,seekPolicy:'hold',loopPolicy:'hold',fullJournalReplay:false}};
    }
    function restore(data) {
      var saved,normalized,legacy,i,warningList;
      detach('DISARMED','restore_requested');
      try { saved=typeof data==='string'?JSON.parse(data):clone(data); }
      catch(err) { return result(false,'INVALID_SAVED_STATE','Invalid JSON'); }
      legacy=!!saved&&saved.schemaVersion==='family-motion/1';
      if(!saved||(!legacy&&saved.schemaVersion!==SCHEMA_VERSION)||saved.rngVersion!==RNG_VERSION) {
        return result(false,'UNSUPPORTED_SCHEMA','Unknown schema or RNG version; original input is not rewritten');
      }
      try { normalized=validateSaved(saved,legacy); }
      catch(err2) { return result(false,'INVALID_SAVED_STATE',String(err2.message)); }
      if(legacy) {
        warningList=['MIGRATED_V1_DISARMED_NO_REPLAY'];
        if(normalized.some(function(s){return s.trim!==0;})) {
          warningList.push('V1_TRIM_CAPTURE_UNVERIFIED_RECAPTURE_REQUIRED');
        }
        migration={fromSchema:'family-motion/1',sourceCoreVersion:saved.coreVersion,warnings:warningList};
        // v1 did not record capture-time Trim. Zero preserves its old meaning;
        // it is not a claim to have reconstructed an unknown captured command.
        for(i=0;i<saved.run.slots.length;i+=1) {
          saved.run.slots[i].runtime.activeParentTrim={A:0,B:0,C:0};
        }
        saved.run.algorithmVersion='family-motion-controls/1';
        saved.run.sourceCoreVersion=saved.coreVersion;
        saved.run.mappingSnapshot=clone(normalized);
      } else { migration=saved.migration?clone(saved.migration):null; }
      for(i=0;i<normalized.length;i+=1) { normalized[i].validation.status='STALE'; }
      slots=normalized;controls=controlsWith(saved.controls,DEFAULTS);mode=saved.mode;
      seed=saved.seed;pendingSeed=saved.pendingSeed;runId=saved.run.runId;originBeat=saved.run.originBeat;
      parentsRevision=saved.parentsRevision;activeParentsRevision=saved.activeParentsRevision;
      mappingRevision=saved.mappingRevision;instanceId=saved.instanceId;runSlots=Object.create(null);
      restoredRun=clone(saved.run);journalLimit=saved.run.journalLimit;
      stats={barsEvaluated:0,gatePasses:0,eventsWithChanges:0};journal=[];journalDropped=0;
      warnings=migration?migration.warnings.slice():[];lastError=null;
      transport={initialized:false,beat:0,playing:false,signature:[4,4]};
      controlRamps={parent:constant(controls.parent,0),distance:constant(controls.distance,0),motion:constant(controls.motion,0)};
      state='DISARMED';needsRevalidation=true;
      record({type:'restored_disarmed',savedState:saved.run.state});
      return result(true);
    }
    var api={configureMappings:configureMappings,validateReady:ready,setMode:setMode,enable:enable,tick:tick,setControls:setControls,setSeed:setSeed,capture:capture,freeze:freeze,home:home,resetRun:resetRun,release:release,panic:panic,invalidateTarget:invalidateTarget,serialize:serialize,restore:restore,getSnapshot:getSnapshot};
    if(config.mappings){configureMappings(config.mappings);}if(config.mode){setMode(config.mode);}return api;
  }
  return {VERSION:VERSION,SCHEMA_VERSION:SCHEMA_VERSION,RNG_VERSION:RNG_VERSION,ALGORITHM_VERSION:ALGORITHM_VERSION,DEFAULTS:clone(DEFAULTS),create:create,randomUint32:randomUint32,random:random};
}));
