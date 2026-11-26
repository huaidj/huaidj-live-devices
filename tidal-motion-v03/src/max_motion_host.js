/* Candidate Max js adapter. Native Live acceptance is NOT_RUN.
 * All parameter outputs start disconnected. No automatic remapping on restore.
 * The core uses Live's beat position; Task is only a polling delivery mechanism.
 */
autowatch = 0;
inlets = 1;
outlets = 18; // slots 0..7: value,id pairs; 16 status; 17 state JSON
include('family_motion_core.js');
include('tidal_motion_core.js');
include('binding_guard.js');
var hostKind = jsarguments.length > 1 ? String(jsarguments[1]) : 'family';
// The Max Global is version-isolated. v0.1 pinned 'MasherMotion_0_1_runtime';
// v0.2 must not inherit its stale claims/sessionId/activeOwner (which made the
// two versions block each other). Cross-version mutual exclusion is NOT_RUN:
// never run a v0.1 and a v0.2 controller on the same target simultaneously.
var runtimeGlobalName = 'MasherMotion_0_2_runtime';
var legacyRuntimeGlobalName = 'MasherMotion_0_1_runtime';
// Host state schema 3 adds the version-isolated runtime name plus explicit
// accounting for the bounded journal tail that is actually persisted.
var HOST_STATE_SCHEMA = 3;
var PERSISTED_JOURNAL_TAIL = 64;
// A Task stall longer than one beat is classified against the wall clock before
// it is allowed to look like a musical seek. Catch-up is bounded so an unknown
// discontinuity still fails closed.
var CLOCK_GAP_BEATS = 1;
var MAX_STALL_CATCHUP_BEATS = 64;
var STALL_RATE_TOLERANCE = 0.35;
// Display-curve calibration points are re-read on every bind/Enable/release but
// only every N steady-state polls; identity/range/automation stay fresh per poll.
var CALIBRATION_RECHECK_POLLS = 20;
// Calibration documents are deliberately not arbitrary JSON files.
var CALIBRATION_FIELDS = {
    targetKind: 1, expectedOriginalName: 1, expectedMin: 1, expectedMax: 1,
    safeMin: 1, safeMax: 1, safeRangeVerified: 1, evidenceId: 1,
    safeRangeEvidence: 1, calibration: 1, parents: 1, parentTrim: 1,
    group: 1, weight: 1, trim: 1, randomizable: 1, locked: 1,
    source: 1, status: 1, note: 1
};
var engine = hostKind === 'tidal' ? TidalMotionCore.create({breathDepth: 0, tideDepth: 0, tideCenter: 0.15}) : FamilyMotionCore.create({});
var song = null, ownDeviceId = 0, pollTask = null, releaseTask = null;
var bound = {}, tokens = {}, releasePending = false, lastBeat = null, lastTransport = null, releaseSerial = 0;
var parentApis = {}, lastSentValues = {};
var pendingSavedParents = {};
var pollCount = 0, lastWall = null, beatRate = null, stallCatchups = 0;
// One-bind display-read cache; cleared in bind()'s finally block.
var readCache = null, strForValueCalls = 0;
var shared = new Global(runtimeGlobalName);
if (!shared.sessionId) shared.sessionId = 'max-session-' + new Date().getTime() + '-' + Math.floor(Math.random()*1000000000);
if (!shared.claims) shared.claims = {};
var sessionId = String(shared.sessionId);
// Runtime instance identifiers do not participate in the musical RNG.
var ownerId = sessionId + '-instance-' + new Date().getTime() + '-' + Math.floor(Math.random()*1000000000);
var initializationEpoch = 0;
// LOM IDs are not assumed to share a namespace across devices. Acceptance
// evidence belongs to this instance and this initialization, not just Max uptime.
sessionId=ownerId+':uninitialized';
var registry = BindingGuard.createRegistry(shared.claims);

function hasOwn(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
function recordValue(v){return v!==null&&typeof v==='object'&&!(v instanceof Array);}
function integerNumber(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v;}
function num(v) { if (v instanceof Array) v = v[v.length-1]; var n=Number(v); if(!isFinite(n))throw new Error('Non-finite API number');return n; }
function str(v) { return v instanceof Array ? v.join(' ') : String(v); }
function apiFor(id) { var a=new LiveAPI(null);a.id=id;return a; }
function readDisplay(api,raw){
    var value;
    if(!readCache){strForValueCalls+=1;return str(api.call('str_for_value',raw));}
    var key=num(api.id)+'|'+raw;
    if(hasOwn(readCache,key))return readCache[key];
    strForValueCalls+=1;
    value=str(api.call('str_for_value',raw));
    readCache[key]=value;
    return value;
}
function parentHasChains(id,frame){
    var key='$'+id,value;
    if(frame&&hasOwn(frame.parentTypes,key))return frame.parentTypes[key];
    if(!parentApis[key])parentApis[key]=apiFor(id);
    if(num(parentApis[key].id)!==id)throw new Error('Rack identity no longer valid');
    value=!!num(get(parentApis[key],'can_have_chains'));
    if(frame)frame.parentTypes[key]=value;
    return value;
}
function sendValue(index,value,force){
    if(typeof value!=='number'||!isFinite(value))throw new Error('Non-finite parameter output');
    if(force||!hasOwn(lastSentValues,index)||lastSentValues[index]!==value){
        outlet(index*2,value);lastSentValues[index]=value;
    }
}
function get(a,key){return a.get(key);}
function say(message){outlet(16,'set',String(message));}
function snapshot(){return engine.getSnapshot ? engine.getSnapshot() : engine.status();}
function notifySaved(){if(typeof notifyclients==='function')notifyclients();}
function legacyRuntimeState(){
    var legacy,claims;
    try{legacy=new Global(legacyRuntimeGlobalName);}catch(e){return '';}
    if(!legacy)return '';
    claims=legacy.claims&&typeof legacy.claims==='object'?Object.keys(legacy.claims).length:0;
    if(claims)return 'v0.1 runtime claims='+claims;
    if(legacy.activeOwner)return 'v0.1 activeOwner present';
    return '';
}
function preserveParents(){
    if(hostKind!=='family'||!engine)return;
    try{var current=checkedPendingBank(parentBank(engine.serialize()));for(var key in current)if(hasOwn(current,key)&&!hasOwn(pendingSavedParents,key))pendingSavedParents[key]=current[key];}
    catch(e){say('Parent state could not be captured for remapping: '+e.message+' — output control will still be released');}
}
function stopEngine(reason){preserveParents();if(engine.panic)engine.panic();else engine.disable(reason||'host-detach');}
function cancelRelease(){if(releaseTask)releaseTask.cancel();releaseTask=null;releaseSerial++;releasePending=false;}
function detachAll(){
    cancelRelease();
    for(var i=0;i<8;i++)outlet(i*2+1,'id',0);
    registry.releaseOwner(ownerId);tokens={};
    parentApis={};lastSentValues={};
    if(shared.activeOwner===ownerId)shared.activeOwner='';
}
function loadbang(){
    detachAll();
    // pattr may deliver the persisted Blob around load. Notifying here would
    // replace that stored value with fresh defaults before setvalueof arrives.
    // The first notification is a real state change or an explicit Store State.
    say('DISARMED — native validation pending; await persisted state or bind calibrated targets explicitly.');
}
function freebang(){
    if(pollTask)pollTask.cancel();
    if(releaseTask)releaseTask.cancel();
    detachAll();
}
function notifydeleted(){freebang();}
function init(){
    try {
        detachAll();stopEngine('host-init');bound={};lastBeat=null;lastTransport=null;lastWall=null;beatRate=null;pollCount=0;
        initializationEpoch++;sessionId=ownerId+':init-'+initializationEpoch;
        song=new LiveAPI(null,'live_set');ownDeviceId=num(new LiveAPI(null,'this_device').id);
        if(!song.id||!ownDeviceId)throw new Error('Load as a Max for Live device before mapping');
        if(pollTask)pollTask.cancel();pollTask=new Task(poll,this);pollTask.interval=50;pollTask.repeat();
        // No notifySaved() here: pattr restore may still be pending, and an early
        // notify would overwrite the stored Blob with the fresh default state.
        var legacy=legacyRuntimeState();
        say('DISARMED — Live read access ready. No targets owned.'+(legacy?' WARNING: '+legacy+'; runtimes are version-isolated, never run v0.1 and v0.2 controllers on one target pending native identity validation.':''));
    }catch(e){song=null;say('DISARMED: '+e.message);}
}
function readCalibration(path){
    var name=String(path),f,s,data,key;
    if(!/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/i.test(name)||name.indexOf('..')>=0)throw new Error('Calibration file must be a plain *.json name in the device folder (no path or traversal)');
    f=new File(name,'read');if(!f.isopen)throw new Error('Cannot open calibration JSON');
    s='';while(f.position<f.eof)s+=f.readline()+'\n';f.close();
    data=JSON.parse(s);
    if(!recordValue(data))throw new Error('Calibration JSON must be an object');
    for(key in data)if(hasOwn(data,key)&&!hasOwn(CALIBRATION_FIELDS,key))throw new Error('Unknown calibration field: '+key);
    return data;
}
function inspect_target(){
    try{
        if(!song)throw new Error('Live initialization required');
        var selected=new LiveAPI(null,'live_set view selected_parameter');
        if(!selected.id)throw new Error('Select the intended target parameter first');
        var api=apiFor(num(selected.id)),current=num(get(api,'value'));
        var packet={schema:'masher-target-readback/1',source:'live-readback',sessionId:sessionId,runtimeId:num(api.id),
            canonicalPath:String(api.unquotedpath||api.path),originalName:str(get(api,'original_name')),
            min:num(get(api,'min')),max:num(get(api,'max')),currentValue:current,currentDisplay:str(api.call('str_for_value',current)),
            isQuantized:!!num(get(api,'is_quantized')),isEnabled:!!num(get(api,'is_enabled')),automationState:num(get(api,'automation_state')),
            safeRangeVerified:false,rangeAcceptance:'NOT_ACCEPTED',note:'Readback is not sound/range acceptance. Do not relabel an old acceptance record.'};
        outlet(17,'target_readback',JSON.stringify(packet));say('Target inspected only — range acceptance and binding remain separate.');return {ok:true,packet:packet};
    }catch(e){say('Inspect rejected: '+e.message);return {ok:false,reason:e.message};}
}
function physical(display,unit){
    var s=String(display).replace(/^\s+|\s+$/g,'');
    var m=s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))\s*(kHz|Hz|dB)$/i);
    if(!m)throw new Error('Unrecognized physical display: '+s);
    if(unit==='dB'&&m[2].toLowerCase()!=='db')throw new Error('Expected dB');
    if(unit==='Hz'&&m[2].toLowerCase()==='db')throw new Error('Expected Hz');
    return Number(m[1])*(m[2].toLowerCase()==='khz'?1000:1);
}
function currentPhysical(b){return physical(readDisplay(b.api,num(get(b.api,'value'))),b.descriptor.calibration.unit);}
function curveTolerance(unit,actual){return unit==='Hz'?Math.max(5,Math.abs(actual)*.0025):.025;}
function readCurve(b){
    var d=b.descriptor,unit=d.calibration.unit,lo=d.safeMin,hi=d.safeMax,segments=8,points,i,j,ok,middle,actual,estimate;
    function sample(raw){return physical(readDisplay(b.api,raw),unit);}
    function monotonic(list){
        for(var n=1;n<list.length;n+=1)if(list[n].physical<=list[n-1].physical)throw new Error('Display curve cannot establish a strictly monotonic calibration');
    }
    // Adaptive uniform sampling: start coarse, refine only where the midpoint
    // error bound fails. This keeps the bind-time Live read volume bounded while
    // still rejecting display curves whose precision cannot support inversion.
    for(;;){
        if(!points){
            points=[];for(i=0;i<=segments;i+=1){var raw=lo+(hi-lo)*i/segments;points.push({value:raw,physical:sample(raw)});}
        }else{
            // Refine between the previous (half-density) grid points.
            var half=segments/2,refined=[];for(i=0;i<points.length;i+=1){
                refined.push(points[i]);
                if(i<points.length-1){var midRaw=lo+(hi-lo)*(i+0.5)/half;refined.push({value:midRaw,physical:sample(midRaw)});}
            }
            points=refined;
        }
        monotonic(points);
        ok=true;
        for(j=1;j<points.length;j+=1){
            middle=(points[j-1].value+points[j].value)/2;
            actual=sample(middle);estimate=(points[j-1].physical+points[j].physical)/2;
            if(Math.abs(actual-estimate)>curveTolerance(unit,actual)){ok=false;break;}
        }
        if(ok)return {unit:unit,points:points,segments:segments};
        if(segments>=32)throw new Error('Display curve interpolation requires finer native calibration');
        segments*=2;
    }
}
function descriptor(api,cal,frame,options){
    var id=num(api.id),parent=num(get(api,'canonical_parent'));
    var original=str(get(api,'original_name'));
    var d={sessionId:sessionId,runtimeId:id,canonicalPath:String(api.unquotedpath||api.path),originalName:original,
        min:num(get(api,'min')),max:num(get(api,'max')),isQuantized:!!num(get(api,'is_quantized')),
        isEnabled:!!num(get(api,'is_enabled')),automationState:num(get(api,'automation_state')),
        isOwnDeviceParameter:parent===ownDeviceId,targetKind:cal.targetKind,safeMin:cal.safeMin,safeMax:cal.safeMax,
        safeRangeVerified:cal.safeRangeVerified===true,source:'live-readback',evidenceId:cal.evidenceId,
        safeRangeEvidence:cal.safeRangeEvidence,calibration:cal.calibration};
    if(d.targetKind==='rack_macro'&&(!/^Macro\s+[0-9]+$/i.test(original)||!parentHasChains(parent,frame)))throw new Error('Family MVP requires an actual Rack Macro');
    if(hostKind==='family'&&d.targetKind!=='rack_macro')throw new Error('Family only supports Rack Macro coordinates');
    if(cal.expectedOriginalName!==original)throw new Error('Selected parameter differs from calibration name');
    if(cal.expectedMin!==d.min||cal.expectedMax!==d.max)throw new Error('Parameter range changed; recalibrate');
    if(!cal.safeRangeEvidence||cal.safeRangeEvidence.accepted!==true)throw new Error('Safety range has not been explicitly accepted');
    // Read current identity, but never relabel an acceptance record for another
    // session/target. A new selection needs its own explicit acceptance evidence.
    d.safeRangeEvidence=JSON.parse(JSON.stringify(cal.safeRangeEvidence));
    if(d.calibration&&!(options&&options.verifyCalibration===false)){
        var pts=d.calibration.points;
        for(var j=0;j<pts.length;j++){
            var display=readDisplay(api,pts[j].value),value=physical(display,d.calibration.unit);
            if(Math.abs(value-pts[j].physical)>Math.max(.02,Math.abs(pts[j].physical)*.005))throw new Error('Physical calibration changed');
        }
    }
    return d;
}
function bind(index,calibrationFile){
    var before=strForValueCalls,note='';
    if(hostKind==='tidal')readCache={};
    try{
        index=Number(index);if(index<0||index>=8||index%1!==0)throw new Error('Slot must be 0..7');
        if(releasePending||Object.keys(tokens).length)throw new Error('Safe Release before binding');
        if(!song)throw new Error('Live initialization required');
        if(hostKind==='tidal'&&index>1)throw new Error('Tidal has two fixed slots: Breath then Tide');
        var cal=readCalibration(calibrationFile),selected=new LiveAPI(null,'live_set view selected_parameter');
        if(!selected.id)throw new Error('Select the intended target parameter first');
        var api=apiFor(num(selected.id)),d=descriptor(api,cal),check=BindingGuard.validateDescriptor(d);
        if(!check.ok)throw new Error(check.code);
        var candidate={api:api,cal:cal,descriptor:d,baseValue:num(get(api,'value'))},next={},key;
        if(hostKind==='tidal'){
            candidate.curve=readCurve(candidate);
            candidate.physicalCurrent=currentPhysical(candidate);
        }
        for(key in bound)if(hasOwn(bound,key))next[key]=bound[key];
        next[index]=candidate;
        // Validate the complete candidate with a disposable real core before
        // committing either the slot or the current engine's mapping state.
        var probe=hostKind==='family'?FamilyMotionCore.create({}):TidalMotionCore.create({});
        configureEngine(next,probe,true);
        configureEngine(next,engine,true);
        bound=next;notifySaved();
        if(hostKind==='tidal')note=' Display curve sampled with '+(strForValueCalls-before)+' Live str_for_value calls.';
        say('READY candidate slot '+index+' '+d.originalName+' — Enable OWN is explicit.'+note);
    }catch(e){say('Bind rejected: '+e.message);}
    finally{readCache=null;}
}
function configureEngine(mapping,targetEngine,reusePhysical){
    mapping=mapping||bound;targetEngine=targetEngine||engine;
    var slots=[],i,b,d,cal,identity;
    if(hostKind==='family'){
        for(i=0;i<8;i++)if(mapping[i]){
            b=mapping[i];d=b.descriptor;cal=b.cal;identity=sessionId+':'+d.runtimeId;
            slots.push({slotId:String(i),targetIdentity:identity,parameterType:'continuous',domain:'rack_macro_linear',
                min:d.min,max:d.max,safeMin:d.safeMin,safeMax:d.safeMax,currentValue:b.baseValue,
                parents:cal.parents||{A:b.baseValue,B:b.baseValue,C:b.baseValue},group:cal.group||'Colour',weight:cal.weight===undefined?1:cal.weight,
                trim:cal.trim||0,randomizable:cal.randomizable===true,locked:cal.locked===true,
                validation:{status:'VERIFIED',source:'live_readback',evidenceRef:cal.evidenceId,targetIdentity:identity,
                    observedMin:d.min,observedMax:d.max,continuous:true,calibrated:true,automationState:0,isEnabled:true,conflictFree:true}});
            if(cal.parentTrim!==undefined)slots[slots.length-1].parentTrim=cal.parentTrim;
        }
        var r=targetEngine.configureMappings(slots);if(r.ok===false)throw new Error(r.code);
        var mode=targetEngine.setMode('OWN');if(mode.ok===false)throw new Error(mode.code);
    }else if(mapping[0]&&mapping[1]){
        function target(b){var points=[];
            for(var j=0;j<b.descriptor.calibration.points.length;j++){var p=b.descriptor.calibration.points[j];points.push({physicalValue:p.physical,hostValue:p.value});}
            var current=(reusePhysical===true&&typeof b.physicalCurrent==='number')?b.physicalCurrent:currentPhysical(b);
            return {targetId:sessionId+':'+b.descriptor.runtimeId,verified:true,currentValue:current,calibration:{source:'live-readback',evidenceId:b.cal.evidenceId,unit:b.descriptor.calibration.unit,points:points}};}
        if(mapping[0].descriptor.targetKind!=='calibrated_gain'||mapping[1].descriptor.targetKind!=='calibrated_frequency')throw new Error('Tidal expects calibrated gain then frequency');
        var t=targetEngine.setTargets({breath:target(mapping[0]),tide:target(mapping[1])});if(t.ok===false)throw new Error(t.code||t.reason);
    }
}
function readTransport(){
    var t={beat:num(get(song,'current_song_time')),playing:!!num(get(song,'is_playing')),
        numerator:num(get(song,'signature_numerator')),denominator:num(get(song,'signature_denominator')),
        loop:!!num(get(song,'loop')),loopStart:num(get(song,'loop_start'))};
    t.loopEnd=t.loopStart+num(get(song,'loop_length'));return t;
}
function wallNow(){try{return (typeof Date!=='undefined'&&Date.now)?Number(Date.now()):null;}catch(e){return null;}}
function validLoopPair(t,previous){
    if(!previous||!t||!t.playing||!previous.playing||!t.loop||!previous.loop)return false;
    if(t.numerator!==4||t.denominator!==4||previous.numerator!==4||previous.denominator!==4)return false;
    if(t.loopStart!==previous.loopStart||t.loopEnd!==previous.loopEnd||t.loopEnd<=t.loopStart)return false;
    if(Math.abs(t.loopStart/4-Math.round(t.loopStart/4))>1e-8||Math.abs(t.loopEnd/4-Math.round(t.loopEnd/4))>1e-8)return false;
    return true;
}
function knownLoopWrap(t,previous){
    if(!validLoopPair(t,previous)||t.beat>=previous.beat)return false;
    var traversed=(t.loopEnd-previous.beat)+(t.beat-t.loopStart);
    return previous.beat>=t.loopEnd-1&&previous.beat<=t.loopEnd+1e-8&&t.beat>=t.loopStart-1e-8&&t.beat<=t.loopStart+1&&traversed>=-1e-8&&traversed<=1;
}
function observeBeatRate(beatDelta,wallDelta){
    if(wallDelta===null||!(wallDelta>0)||!(beatDelta>0)||beatDelta>CLOCK_GAP_BEATS||wallDelta>1)return;
    var rate=beatDelta/wallDelta;
    if(!(rate>0.01&&rate<32))return;
    beatRate=beatRate===null?rate:beatRate*0.7+rate*0.3;
}
function stallMatchesWall(beatSpan,wallDelta){
    if(beatRate===null||wallDelta===null||!(wallDelta>0))return false;
    if(!(beatSpan>0)||beatSpan>MAX_STALL_CATCHUP_BEATS)return false;
    var expected=beatRate*wallDelta,tolerance=Math.max(0.5,expected*STALL_RATE_TOLERANCE);
    return Math.abs(beatSpan-expected)<=tolerance;
}
function classifyTransport(t,wall){
    var out={jump:false,loopWrap:false,stall:false,span:0},forward,wallDelta,traversed;
    if(lastBeat===null)return out;
    wallDelta=(wall!==null&&lastWall!==null)?(wall-lastWall)/1000:null;
    forward=t.beat-lastBeat;
    if(knownLoopWrap(t,lastTransport)){out.loopWrap=true;return out;}
    if(forward<-0.001){
        // A loop traversal longer than the fast path can still be a scheduler stall.
        if(validLoopPair(t,lastTransport)){
            traversed=(t.loopEnd-lastBeat)+(t.beat-t.loopStart);
            if(traversed>1&&stallMatchesWall(traversed,wallDelta)){out.loopWrap=true;out.stall=true;out.span=traversed;return out;}
        }
        out.jump=true;return out;
    }
    if(forward>CLOCK_GAP_BEATS){
        if(stallMatchesWall(forward,wallDelta)){out.stall=true;out.span=forward;}
        else out.jump=true;
    }
    return out;
}
function tickEngine(t,jump,loopWrap){
    return hostKind==='family'?engine.tick({beat:t.beat,playing:t.playing,signature:[t.numerator,t.denominator],seek:jump&&!loopWrap,loopJump:loopWrap}):
        engine.tick({beat:t.beat,playing:t.playing,numerator:t.numerator,denominator:t.denominator,discontinuity:jump&&!loopWrap,loop:t.loop,loopStart:t.loopStart,loopEnd:t.loopEnd});
}
function enable(){
    try{
        if(releasePending||!song)throw new Error('Not ready');
        if(!Object.keys(bound).length)throw new Error('No calibrated target');
        if(hostKind==='tidal'&&(!bound[0]||!bound[1]))throw new Error('Tidal requires both calibrated targets');
        if(hostKind==='family')for(var pendingSlot in bound)if(hasOwn(bound,pendingSlot)&&hasOwn(pendingSavedParents,pendingSlot))throw new Error('Saved parents pending for slot '+pendingSlot+': explicitly use_saved_parents or discard_saved_parents before Enable');
        if(shared.activeOwner&&shared.activeOwner!==ownerId)throw new Error('Another Masher controller owns targets; cross-device identity is not yet native-validated');
        detachAll();
        shared.activeOwner=ownerId;
        for(var i=0;i<8;i++)if(bound[i]){
            var b=bound[i];b.descriptor=descriptor(b.api,b.cal);b.baseValue=num(get(b.api,'value'));
        }
        configureEngine();
        // The Family core requires a real transport observation before Enable.
        // Prime it while disconnected; do not rely on a pending Task callback.
        var transport=readTransport(),primed=tickEngine(transport,false,false);
        if(primed.ok===false)throw new Error(primed.code||primed.reason);
        lastBeat=transport.beat;lastTransport=transport;lastWall=wallNow();beatRate=null;pollCount=0;
        var eligible={},readiness,j;
        if(hostKind==='family'){
            readiness=engine.validateReady();if(!readiness.ok)throw new Error(readiness.errors.join(', '));
            for(j=0;j<readiness.slots.length;j++)if(readiness.slots[j].ready)eligible[readiness.slots[j].slotId]=true;
        }else{eligible['0']=true;eligible['1']=true;}
        for(var slot in eligible){
            var result=registry.claim(ownerId,String(slot),bound[slot].descriptor);
            if(!result.ok)throw new Error(result.code);tokens[slot]=result.token;
        }
        var r=hostKind==='tidal'?engine.enable('OWN'):engine.enable();if(r.ok===false)throw new Error(r.code||r.reason);
        for(var k in tokens){sendValue(Number(k),bound[k].baseValue,true);outlet(Number(k)*2+1,'id',bound[k].descriptor.runtimeId);}
        var first=poll();if(!first||first.ok===false)return first;
        notifySaved();say('OWN enabled — target automation is handed to this controller.');return {ok:true};
    }catch(e){detachAll();stopEngine('host-enable-failure');notifySaved();say('Enable rejected: '+e.message);return {ok:false,reason:e.message};}
}
function toRaw(value,cal){
    if(typeof value!=='number'||!isFinite(value))throw new Error('Non-finite physical output');
    var points=cal.points,lo=0,hi=points.length-1,mid;
    if(value<=points[lo].physical)return points[lo].value;
    if(value>=points[hi].physical)return points[hi].value;
    while(hi-lo>1){mid=(lo+hi)>>1;if(value<=points[mid].physical)hi=mid;else lo=mid;}
    var a=points[lo],b=points[hi];return a.value+(b.value-a.value)*(value-a.physical)/(b.physical-a.physical);
}
function poll(){
    if(!song||releasePending)return {ok:false,reason:'Transport unavailable or release pending'};
    try{
        var wall=wallNow(),transport=readTransport(),beat=transport.beat;
        var gap=classifyTransport(transport,wall),jump=gap.jump,loopWrap=gap.loopWrap;
        if(gap.stall){stallCatchups+=1;say('Clock catch-up: '+gap.span.toFixed(2)+' beats of missed polling accepted as continuous playback (no SEEK_HOLD).');}
        else if(lastBeat!==null&&!jump&&beat>lastBeat&&lastTransport&&lastTransport.playing&&transport.playing){
            observeBeatRate(beat-lastBeat,(wall!==null&&lastWall!==null)?(wall-lastWall)/1000:null);
        }
        if(jump)beatRate=null;
        lastBeat=beat;lastTransport=transport;lastWall=wall;
        var frame={parentTypes:{}};
        var recheck=(pollCount%CALIBRATION_RECHECK_POLLS)===0;
        for(var k in tokens){var d=descriptor(bound[k].api,bound[k].cal,frame,{verifyCalibration:recheck}),v=registry.validateClaim(tokens[k],d);if(!v.ok)throw new Error(v.code);}
        var result=tickEngine(transport,jump,loopWrap);
        if(result.ok===false)throw new Error(result.code||result.reason);
        if(hostKind==='family'){
            var s=result.snapshot||snapshot(),present={},outputs=[];
            if(Object.keys(tokens).length&&!s.enabled)throw new Error('Family core revoked ownership');
            for(var j=0;j<s.outputs.length;j++){
                var o=s.outputs[j],idx=Number(o.slotId);
                if(tokens[idx]){
                    if(typeof o.value!=='number'||!isFinite(o.value))throw new Error('Invalid Family output');
                    present[String(idx)]=true;
                    outputs.push({index:idx,value:Math.max(bound[idx].descriptor.safeMin,Math.min(bound[idx].descriptor.safeMax,o.value))});
                }
            }
            for(var held in tokens)if(!present[held])throw new Error('Family core revoked slot '+held);
            for(var n=0;n<outputs.length;n++)sendValue(outputs[n].index,outputs[n].value);
        }else if(result.write&&tokens[0]&&tokens[1]){
            var breathRaw=toRaw(result.breathDb,bound[0].curve),tideRaw=toRaw(result.tideHz,bound[1].curve);
            sendValue(0,breathRaw);sendValue(1,tideRaw);
        }else if(hostKind==='tidal'&&result.write===false&&Object.keys(tokens).length){
            throw new Error(result.reason||'Core revoked output permission');
        }
        pollCount+=1;
        // No timer-driven pattr notifications: beat/ramp movement alone must not
        // deliberately flood the persistent Blob. Store State captures the latest
        // runtime/journal before native save; real Live Undo behavior is NOT_RUN.
        return {ok:true,result:result};
    }catch(e){detachAll();stopEngine('host-fault');notifySaved();say('FAULT: '+e.message+' — outputs disconnected');return {ok:false,reason:e.message};}
}
function syncCommandFrame(){
    if(song&&!releasePending&&Object.keys(tokens).length){var r=poll();if(!r||!r.ok)throw new Error('Current transport/target validation failed');}
}
function control(name,value){try{syncCommandFrame();var changed;if(hostKind==='family'){
    var p={};p[String(name)]=Number(value);changed=engine.setControls(p);
}else{
    var s=snapshot();if(name==='breathDepth'||name==='tideDepth'){
        var a=name==='breathDepth'?Number(value):s.config.breathDepth,b=name==='tideDepth'?Number(value):s.config.tideDepth;changed=engine.setDepths(a,b);
    }else if(name==='center')changed=engine.setCenter(Number(value));
    else if(name==='shortBars'||name==='longBars'){
        var requested=s.pendingPeriods||s.config;
        changed=engine.setPeriods(name==='shortBars'?Number(value):requested.shortBars,name==='longBars'?Number(value):requested.longBars);
    }else throw new Error('Unknown control');
}
    if(changed&&changed.ok===false)throw new Error(changed.code||changed.reason||changed.message);
    if(!changed||!changed.unchanged)notifySaved();
}catch(e){detachAll();stopEngine('invalid-control');notifySaved();say('Control rejected: '+e.message+' — outputs disconnected');}}
function seed(value){
    try{
        if(hostKind!=='family')throw new Error('Tidal does not use a random seed');
        syncCommandFrame();
        var result=engine.setSeed(Number(value));if(result.ok===false)throw new Error(result.code||result.message);
        notifySaved();return result;
    }catch(e){detachAll();stopEngine('invalid-seed');notifySaved();say('Seed rejected: '+e.message+' — outputs disconnected');return {ok:false,reason:e.message};}
}
function commandResult(label,result){
    if(result&&result.ok===false){say(label+' rejected: '+(result.code||result.reason||result.message));return result;}
    notifySaved();return result;
}
function timedCommand(label,action){try{syncCommandFrame();return commandResult(label,action());}catch(e){detachAll();stopEngine('invalid-command');notifySaved();say(label+' rejected: '+e.message+' — outputs disconnected');return {ok:false,reason:e.message};}}
function freeze(value){return timedCommand('Freeze',function(){if(Number(value)!==0&&Number(value)!==1)throw new Error('Freeze requires 0 or 1');return hostKind==='family'?engine.freeze(Number(value)!==0):Number(value)!==0?engine.freeze():engine.unfreeze();});}
function home(){return timedCommand('Home',function(){return engine.home();});}
function capture(label){if(hostKind==='family')return timedCommand('Capture',function(){return engine.capture(String(label));});}
function reset_run(){if(hostKind==='family')return timedCommand('Reset Run',function(){return engine.resetRun();});}
function release(){
    if(releasePending)return;
    var ramps=[],serial;
    try{
        // Validate every target before emitting any release value. Do not write
        // through a newly active automation lane or a replaced/deleted object.
        for(var k in tokens){
            var b=bound[k],d=descriptor(b.api,b.cal),valid=registry.validateClaim(tokens[k],d),base=num(get(b.api,'value'));
            if(!valid.ok)throw new Error(valid.code);
            if(base<d.safeMin||base>d.safeMax)throw new Error('Release baseline outside accepted range');
            ramps.push({index:Number(k),value:base});
        }
        releasePending=true;serial=++releaseSerial;
        if(engine.release)engine.release();else engine.disable('safe-release');
        for(var i=0;i<ramps.length;i++)outlet(ramps[i].index*2,[ramps[i].value,100]);
        notifySaved();
    }catch(e){detachAll();bound={};stopEngine('release-fault');notifySaved();say('Release target invalid: '+e.message+' — immediately disconnected');return;}
    releaseTask=new Task(function(){
        if(!releasePending||serial!==releaseSerial)return;
        detachAll();bound={};stopEngine('release-complete');notifySaved();say('DISARMED — remap before enabling again');
    },this);releaseTask.schedule(130);
}
function panic(){if(releaseTask)releaseTask.cancel();detachAll();bound={};stopEngine('panic');notifySaved();say('PANIC — parameter control released; audio is not muted');}
function parentBank(core){
    var result={},maps=core.mappings||[];
    for(var i=0;i<maps.length;i++){
        var m=maps[i],slot=String(m.slotId);
        if(!/^[0-7]$/.test(slot))throw new Error('Saved slot is not a host slot 0..7');
        result[slot]={min:m.min,max:m.max,safeMin:m.safeMin,safeMax:m.safeMax,parents:m.parents,parentTrim:m.parentTrim||{A:0,B:0,C:0},trim:m.trim||0,domain:m.domain};
    }
    return JSON.parse(JSON.stringify(result));
}
function checkedPendingBank(input){
    var bank={};if(!input||typeof input!=='object'||input instanceof Array)throw new Error('Invalid saved parent bank');
    for(var key in input)if(hasOwn(input,key)){
        var b=input[key];if(!/^[0-7]$/.test(key)||!b||typeof b!=='object'||b.domain!=='rack_macro_linear')throw new Error('Invalid saved parent slot');
        var allowed={min:1,max:1,safeMin:1,safeMax:1,parents:1,parentTrim:1,trim:1,domain:1};
        for(var extra in b)if(hasOwn(b,extra)&&!hasOwn(allowed,extra))throw new Error('Unknown saved parent field');
        if(!(b.min<b.max&&b.safeMin<b.safeMax&&b.safeMin>=b.min&&b.safeMax<=b.max))throw new Error('Invalid saved parent range');
        for(var j=0;j<5;j++){var field=['min','max','safeMin','safeMax','trim'][j];if(typeof b[field]!=='number'||!isFinite(b[field]))throw new Error('Invalid saved parent number');}
        if(!b.parents||!b.parentTrim||Object.keys(b.parents).length!==3||Object.keys(b.parentTrim).length!==3||Math.abs(b.trim)>b.safeMax-b.safeMin)throw new Error('Invalid saved parent state');
        for(var i=0;i<3;i++){var label=['A','B','C'][i],v=b.parents[label],t=b.parentTrim[label];if(typeof v!=='number'||!isFinite(v)||v<b.safeMin||v>b.safeMax||typeof t!=='number'||!isFinite(t)||Math.abs(t)>b.safeMax-b.safeMin)throw new Error('Invalid saved parent value');}
        bank[key]=JSON.parse(JSON.stringify(b));
    }
    return bank;
}
function use_saved_parents(index){
    try{
        var key=String(index);if(hostKind!=='family'||!/^[0-7]$/.test(key)||!bound[key]||!pendingSavedParents[key])throw new Error('Freshly bind the intended slot first');
        if(releasePending||Object.keys(tokens).length)throw new Error('Release ownership before adopting saved parents');
        var bank=checkedPendingBank(pendingSavedParents)[key],b=bound[key],d=b.descriptor;
        if(bank.min!==d.min||bank.max!==d.max||bank.safeMin!==d.safeMin||bank.safeMax!==d.safeMax)throw new Error('Saved parent coordinates changed: recapture or explicitly discard them');
        var next={},k;for(k in bound)if(hasOwn(bound,k))next[k]=bound[k];
        var cal=JSON.parse(JSON.stringify(b.cal));cal.parents=bank.parents;cal.parentTrim=bank.parentTrim;cal.trim=bank.trim;
        next[key]={api:b.api,cal:cal,descriptor:d,baseValue:b.baseValue,curve:b.curve};
        configureEngine(next,FamilyMotionCore.create({}));configureEngine(next,engine);bound=next;delete pendingSavedParents[key];
        notifySaved();say('Saved parents adopted for freshly bound slot '+key+' — review before Enable OWN');return {ok:true};
    }catch(e){say('Saved parents rejected: '+e.message);return {ok:false,reason:e.message};}
}
function discard_saved_parents(index){
    var key=String(index);if(!/^[0-7]$/.test(key)||Object.keys(tokens).length||releasePending)return {ok:false,reason:'Discard only a specific slot while disarmed'};
    delete pendingSavedParents[key];notifySaved();say('Saved parent bank discarded for slot '+key+' by explicit request');return {ok:true};
}
function compactCoreForPersist(){
    var state={schema:HOST_STATE_SCHEMA,kind:hostKind,runtime:runtimeGlobalName,core:engine.serialize(),pendingSavedParents:pendingSavedParents};
    var info={limit:PERSISTED_JOURNAL_TAIL,saved:0,dropped:0},run=state.core&&state.core.run;
    if(run&&Array.isArray(run.journal)){
        var total=run.journal.length;
        if(total>PERSISTED_JOURNAL_TAIL)run.journal=run.journal.slice(total-PERSISTED_JOURNAL_TAIL);
        info.saved=run.journal.length;info.dropped=total-info.saved;
    }
    state.journalPersisted=info;
    return state;
}
function getvalueof(){return JSON.stringify(compactCoreForPersist());}
function checkJournalMeta(data){
    var meta=data.journalPersisted,allowed={limit:1,saved:1,dropped:1},key,run,list;
    if(!recordValue(meta))throw new Error('Missing journalPersisted in host schema '+HOST_STATE_SCHEMA);
    for(key in meta)if(hasOwn(meta,key)&&!hasOwn(allowed,key))throw new Error('Unknown journalPersisted field: '+key);
    if(!integerNumber(meta.limit)||meta.limit<32||meta.limit>4096)throw new Error('Invalid journalPersisted.limit');
    if(!integerNumber(meta.saved)||meta.saved<0||meta.saved>meta.limit)throw new Error('Invalid journalPersisted.saved');
    if(!integerNumber(meta.dropped)||meta.dropped<0)throw new Error('Invalid journalPersisted.dropped');
    run=data.core&&data.core.run;list=run&&Array.isArray(run.journal)?run.journal:null;
    if(list){if(meta.saved!==list.length)throw new Error('Persisted journal count mismatch');if(list.length>meta.limit)throw new Error('Persisted journal exceeds its declared limit');}
    else if(meta.saved!==0)throw new Error('Persisted journal count mismatch');
}
function setvalueof(){
    try{
        var raw=arrayfromargs(arguments).join(' ');
        if(!raw.replace(/\s/g,'')){say('Restore skipped: no persisted host state payload');return;}
        var data=JSON.parse(raw);
        if(!recordValue(data))throw new Error('Host state must be a JSON object');
        if(data.kind!==hostKind)throw new Error('Wrong controller type');
        if(data.schema!==1&&data.schema!==2&&data.schema!==HOST_STATE_SCHEMA)throw new Error('Unsupported host state schema');
        var allowed={schema:1,kind:1,core:1};
        if(data.schema>=2)allowed.pendingSavedParents=1;
        if(data.schema>=3){allowed.runtime=1;allowed.journalPersisted=1;}
        for(var extra in data)if(hasOwn(data,extra)&&!hasOwn(allowed,extra))throw new Error('Unknown host state field: '+extra);
        if(data.schema>=2&&!hasOwn(data,'pendingSavedParents'))throw new Error('Missing pendingSavedParents in host schema '+data.schema);
        if(data.schema>=3){
            if(data.runtime!==runtimeGlobalName)throw new Error('Host state belongs to a different version-isolated runtime namespace');
            checkJournalMeta(data);
        }
        if(!recordValue(data.core))throw new Error('Missing core state');
        // Validate the complete restored state before touching live output.
        var candidate,nativeBank={},prior={},k;
        if(hostKind==='family'){
            candidate=FamilyMotionCore.create({});
            var restored=candidate.restore(data.core);if(restored.ok===false)throw new Error(restored.code||restored.message);
            nativeBank=parentBank(candidate.serialize());
            prior=checkedPendingBank(data.schema===1?{}:data.pendingSavedParents);
            for(k in prior)if(hasOwn(prior,k))nativeBank[k]=prior[k];
            nativeBank=checkedPendingBank(nativeBank);
        }else{
            candidate=TidalMotionCore.restore(data.core);
        }
        // Only a fully validated restore is allowed to disconnect current output.
        if(releaseTask)releaseTask.cancel();
        detachAll();stopEngine('restore');bound={};
        lastBeat=null;lastTransport=null;lastWall=null;beatRate=null;pollCount=0;
        engine=candidate;
        pendingSavedParents=hostKind==='family'?nativeBank:{};
        notifySaved();
        say(data.schema===HOST_STATE_SCHEMA?'Restored DISARMED — remap, then explicitly adopt or discard saved parents':'Restored DISARMED (legacy schema '+data.schema+' migrated) — remap, then explicitly adopt or discard saved parents');
    }catch(e){say('Restore rejected: '+e.message);}
}
function dump_state(){outlet(17,getvalueof());}
function store_state(){
    var state=compactCoreForPersist();
    notifySaved();outlet(17,JSON.stringify(state));
    say('Current controller state captured ('+state.journalPersisted.saved+' journal events persisted, '+state.journalPersisted.dropped+' older not stored) — save the Live Set to persist it.');
}
