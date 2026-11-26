/* 坏DJ / HuaiDJ explicit mother structure and bounded source-second preview.
 * Pure ES5 data; no files, audio, host calls or write authority.
 */
var HuaiDJReferenceDuration=(function(){
    "use strict";
    var OWN=Object.prototype.hasOwnProperty,EPS=1e-8;
    function copy(v){return JSON.parse(JSON.stringify(v));}
    function finite(v){return typeof v==="number"&&isFinite(v);}
    function fail(s){throw new Error("Mother structure: "+s);}
    function record(v,keys){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(function(k){return keys.indexOf(k)<0;})){fail("Unsupported mother metadata.");}}
    function safeMother(v){
        record(v,["schema","sourceSha256","durationSeconds","referenceTempoBpm","sections","origin"]);
        if(v.schema!=="huaidj.reference-mother/1"||v.origin!=="user-declared"||typeof v.sourceSha256!=="string"||!/^[a-f0-9]{64}$/.test(v.sourceSha256)||!finite(v.durationSeconds)||v.durationSeconds<=0||v.durationSeconds>3600||!finite(v.referenceTempoBpm)||v.referenceTempoBpm<=0||v.referenceTempoBpm>400||!Array.isArray(v.sections)||!v.sections.length||v.sections.length>64){fail("An explicit bounded mother declaration is required.");}
        var seen={},cursor=0;
        var sections=v.sections.map(function(s){record(s,["id","label","startSeconds","endSeconds","energy"]);if(typeof s.id!=="string"||!/^[A-Za-z0-9_.-]{1,80}$/.test(s.id)||["__proto__","constructor","prototype"].indexOf(s.id)>=0||OWN.call(seen,s.id)||typeof s.label!=="string"||!s.label||s.label.length>32||!finite(s.startSeconds)||!finite(s.endSeconds)||Math.abs(s.startSeconds-cursor)>EPS||s.endSeconds<=s.startSeconds||s.endSeconds>v.durationSeconds+EPS||!finite(s.energy)||s.energy<0||s.energy>1){fail("Mother sections must be unique, continuous source-second boundaries covering the reference.");}seen[s.id]=true;cursor=s.endSeconds;return copy(s);});
        if(Math.abs(cursor-v.durationSeconds)>EPS){fail("The mother must cover the complete declared source duration.");}
        return {schema:v.schema,origin:v.origin,sourceSha256:v.sourceSha256,durationSeconds:v.durationSeconds,referenceTempoBpm:v.referenceTempoBpm,sections:sections};
    }
    function configuration(value){
        if(typeof value==="undefined"||value===null){return {version:1,policy:"legacy",mother:null,cells:null};}
        record(value,["version","policy","mother","cells"]);if(value.version!==1||["legacy","strict"].indexOf(value.policy)<0){fail("Choose legacy or strict mother policy.");}
        var cells=null;if(value.cells){record(value.cells,["motherSignature","bindings"]);if(typeof value.cells.motherSignature!=="string"||value.cells.motherSignature.length>65536||!Array.isArray(value.cells.bindings)||value.cells.bindings.length>32){fail("Invalid stored mother cell intent.");}safeMother(JSON.parse(value.cells.motherSignature));var bindings=value.cells.bindings.map(function(b){record(b,["key","name","cells"]);if(typeof b.key!=="string"||!b.key||b.key.length>2048||typeof b.name!=="string"||b.name.length>200||!b.cells||typeof b.cells!=="object"||Array.isArray(b.cells)||Object.keys(b.cells).length>64){fail("Invalid stored mother voice identity.");}Object.keys(b.cells).forEach(function(id){if(!/^[A-Za-z0-9_.-]{1,80}$/.test(id)||["__proto__","constructor","prototype"].indexOf(id)>=0||typeof b.cells[id]!=="boolean"){fail("Invalid stored mother manual cell.");}});return copy(b);});cells={motherSignature:value.cells.motherSignature,bindings:bindings};}
        return {version:1,policy:value.policy,mother:value.mother?safeMother(value.mother):null,cells:cells};
    }
    function declare(profile,guide){
        return safeMother({schema:"huaidj.reference-mother/1",origin:"user-declared",sourceSha256:profile.source.sha256,durationSeconds:profile.source.durationSeconds,referenceTempoBpm:profile.analysis.tempoBpm,sections:guide.segments.map(function(s){return {id:String(s.id),label:s.label,startSeconds:s.startSeconds,endSeconds:s.endSeconds,energy:s.energy};})});
    }
    function issue(code,reason,action,more){var result={code:code,reason:reason,action:action};if(more){Object.keys(more).forEach(function(k){result[k]=more[k];});}return result;}
    function create(core,reference,materialRuntime){
        function preview(model,rawProfile,mother,rows,templates,settings,overrides,author){
            author=author||{};var report={policy:"strict",status:"blocked",targetSeconds:rawProfile?rawProfile.source.durationSeconds:mother?mother.durationSeconds:null,actualSeconds:null,deltaSeconds:null,motherCount:mother?mother.sections.length:0,activityCount:rawProfile?rawProfile.segments.length:0,legacySeconds:finite(author.legacySeconds)?author.legacySeconds:null,constraints:[],nativeWriteAuthority:false};
            function blocked(status,code,reason,action){report.status=status;report.constraints.push(issue(code,reason,action));return {report:report,plan:null,recipe:null};}
            if(!mother){return blocked("needs-mother","MOTHER_UNCONFIRMED","Activity entry/exit intervals are not confirmed song sections.","Review or merge Structure, then explicitly adopt it as the mother.");}
            try{mother=safeMother(mother);}catch(e){return blocked("blocked","INVALID_MOTHER",String(e.message||e),"Declare the reviewed source-second structure again.");}
            if(!model||!rawProfile){return blocked("needs-analysis","FRESH_ANALYSIS_REQUIRED","A saved mother is intent, not a current source or host binding.","Read, enable original-source matching if used, analyze and Apply.");}
            if(mother.sourceSha256!==rawProfile.source.sha256||Math.abs(mother.durationSeconds-rawProfile.source.durationSeconds)>EPS){return blocked("blocked","MOTHER_SOURCE_CHANGED","The declared mother belongs to another reference file.","Review and declare the new reference structure.");}
            if(author.locks&&(Object.keys(author.locks.sections||{}).length||Object.keys(author.locks.tracks||{}).length)){return blocked("blocked","LOCKS_PRESERVED","Existing locks may require a different layout or duration; they were not changed.","Keep legacy, or explicitly unlock before applying a strict mother.");}
            if(author.userWindows&&Object.keys(author.userWindows).length){return blocked("blocked","USER_WINDOWS_PRESERVED","Explicit user source windows have their own period and padding intent.","Keep legacy, or deliberately release these windows before strict Apply.");}
            if(author.cellsError){return blocked("blocked","MOTHER_CELLS_NEED_REVIEW",author.cellsError,"Restore the original uniquely matching voices/mother, or return to legacy and review manual cells.");}
            if(settings.inputMode!=="arrangement"||settings.sourceTiming!=="preserve"||settings.repeatTail!=="preserve"||model.kickAware||settings.motifContract){return blocked("blocked","UNSUPPORTED_POLICY","Strict mother needs Arrangement, Preserve timing/repeats, no explicit Kick source and no temporary motif.","Keep legacy, or select the supported policies explicitly.");}
            try{
                var profile=reference.validateProfile(rawProfile),ids={},slotMap=[],slots=[],i,j;
                mother.sections.forEach(function(s){ids[s.id]=true;});
                var available={};model.tracks.forEach(function(t){available[String(t.id)]=true;});
                Object.keys(overrides||{}).forEach(function(k){var split=k.lastIndexOf(":"),tid=k.slice(0,split),sid=k.slice(split+1);if(available[tid]&&!ids[sid]){fail("A manual cell refers to a section outside this mother. Review or release that cell before replacing its structure.");}});
                if(author.cellsScope==="legacy"){Object.keys(overrides||{}).forEach(function(k){var split=k.lastIndexOf(":"),sid=k.slice(split+1),old=(author.legacySections||[]).filter(function(s){return String(s.id)===sid;})[0],now=mother.sections.filter(function(s){return s.id===sid;})[0];if(old&&old.reference&&now&&(old.reference.startSeconds!==now.startSeconds||old.reference.endSeconds!==now.endSeconds)){fail("A legacy manual cell covers different source boundaries. Return to legacy and deliberately review or release that cell first.");}});}
                for(i=0;i<mother.sections.length;i++){var m=mother.sections[i];for(j=0;j<profile.segments.length;j++){var r=profile.segments[j],start=Math.max(m.startSeconds,r.startSeconds),end=Math.min(m.endSeconds,r.endSeconds);if(end-start<=EPS){continue;}var sid="ds"+(slots.length+1);slots.push({id:sid,motherId:m.id,startSeconds:start,endSeconds:end,energy:r.energy});slotMap.push({id:sid,motherId:m.id,regionId:String(r.id),startSeconds:start,endSeconds:end});}}
                if(slots.length>128){fail("Mother/activity intersections exceed 128 bounded slots.");}
                var recipe=materialRuntime.compile(model,profile,rows,templates,settings),normal=rows.filter(function(r){return r.activityId!=="none"&&r.activityId!=="source-clips";}),mapping=reference.mapLayers(profile,normal.map(function(r){return {trackId:r.trackId,activityId:r.activityId,threshold:r.threshold};}),slotMap.map(function(s){return {id:s.id,label:s.id,startSeconds:s.startSeconds,endSeconds:s.endSeconds};}));
                var next=copy(settings),cells=copy(mapping.cells),windows={},chosen={};rows.forEach(function(r){if(r.activityId==="source-clips"){chosen[String(r.trackId)]=true;}});
                slotMap.forEach(function(s){Object.keys(chosen).forEach(function(tid){var old=tid+":"+s.regionId,key=tid+":"+s.id;if(recipe&&OWN.call(recipe.cells,old)){cells[key]=recipe.cells[old];}if(recipe&&recipe.windows[old]){windows[key]=copy(recipe.windows[old]);}});});
                ["currentPlan","sourceBlockBySection","sourceWindowByCell","lockedCells","locks","energyArc","alwaysBaselinePlan"].forEach(function(k){delete next[k];});next.referenceCells=cells;next.sourceWindowByCell=windows;next.kickAware=false;
                var slotOverrides={};slotMap.forEach(function(s){model.tracks.forEach(function(t){var old=t.id+":"+s.motherId;if(OWN.call(overrides||{},old)){slotOverrides[t.id+":"+s.id]=overrides[old];}});});
                var spec={version:1,timeDomain:"source-seconds",activityMode:"controlled",sourceSha256:mother.sourceSha256,durationSeconds:mother.durationSeconds,referenceTempoBpm:mother.referenceTempoBpm,sections:copy(mother.sections),slots:slots};
                var plan=core.makeBoundedReferencePlan(model,spec,slotOverrides,next);core.assertNoCollisions(model.snapshot,plan);
                report.status="ready";report.targetSeconds=mother.durationSeconds;report.actualSeconds=(plan.end-plan.start)*60/model.snapshot.tempo;report.deltaSeconds=report.actualSeconds-report.targetSeconds;report.motherCount=mother.sections.length;report.activityCount=profile.segments.length;report.slotCount=slots.length;report.lastSourceEndSeconds=plan.referenceTiming.lastSourceEndSeconds;report.trailingGapSeconds=plan.referenceTiming.trailingGapSeconds;report.constraints=[];
                report.activityPolicy="controlled";report.adjustments=copy(plan.activityAdjustments||plan.durationReport.activityShifts||[]);report.adjustmentCount=typeof plan.durationReport.shiftedRunCount==="number"?plan.durationReport.shiftedRunCount:report.adjustments.filter(function(a){return Math.max(Math.abs(a.entryShiftSeconds||0),Math.abs(a.exitShiftSeconds||0),Math.abs(a.gapShiftSeconds||0))>EPS;}).length;report.maxEntryShiftSeconds=report.adjustments.reduce(function(max,a){return Math.max(max,Math.abs(a.entryShiftSeconds||0));},0);report.maximumActivityShiftSeconds=plan.durationReport.maximumActivityShiftSeconds||0;
                return {report:report,plan:plan,recipe:recipe,slotMap:slotMap};
            }catch(e){
                if(e.durationReport){var detail=copy(e.durationReport);report.status="blocked";report.targetSeconds=mother.durationSeconds;report.actualSeconds=null;report.deltaSeconds=null;report.constraints=detail.constraints||[issue("COMPLETE_CLIP_DOES_NOT_FIT",String(e.message||e),"Merge or edit the declared mother, select a legal whole source, turn off that voice, or choose legacy extension.")];}
                else{report.constraints=[issue("SOURCE_OR_LAYOUT_CONSTRAINT",String(e.message||e),"Review source bindings, manual cells and mother boundaries; keep legacy if the complete sources cannot fit.")];}
                return {report:report,plan:null,recipe:null};
            }
        }
        return {preview:preview};
    }
    return {VERSION:"0.1.0",configuration:configuration,safeMother:safeMother,declare:declare,create:create};
}());
if(typeof module!=="undefined"&&module.exports){module.exports=HuaiDJReferenceDuration;}
