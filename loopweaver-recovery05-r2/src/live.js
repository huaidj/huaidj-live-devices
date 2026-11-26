/* LoopWeaver 0.5.0 — independent implementation, MIT. Max JavaScript.
 * All LiveAPI calls enter through deferlow / Task. No load-time writes.
 * Runtime IDs and manifests are intentionally never persisted across loads.
 */
autowatch = 1;
inlets = 1;
outlets = 3;
include("core.js");
include("workflow.js");
include("audio-analysis.js");
include("reference-profile.js");
include("reference-edit.js");
include("reference-client.js");
include("reference-material.js");
include("reference-material-runtime.js");
include("reference-duration.js");

var VERSION = "0.5.0";
var EPS = 0.00001;
var identity = null;
var model = null;
// Temporary motif binding: runtime contract only; persisted marker contains no IDs.
var tempMotif={required:false,status:"off",reason:"",contract:null,context:null};
var tempReadSerial=0,tempReadAvailable=false,tempMotifReading=false;
function motifInvalidate(reason){if(!tempMotif.required){return;}tempMotif.status="invalid";tempMotif.reason=reason;tempMotif.contract=null;tempMotif.context=null;}
function motifContext(){return canonical({identity:identity,read:tempReadSerial,snapshot:model?LW.signature(model.snapshot):null,tracks:model?model.tracks.map(function(t){return {id:t.id,role:t.role,clips:t.clips.map(function(c){return {id:c.id,start:c.start,end:c.end};})};}):[]});}
function motifAssert(){
    if(!tempMotif.required){return;}
    try{assertIdentity();}catch(e){motifInvalidate("Set/device identity changed; Read and bind again.");throw e;}
    if(tempMotif.status!=="bound"||!tempMotif.contract||!tempReadAvailable){fail("Temporary motif invalid: Read then explicitly bind again. "+tempMotif.reason);}
    if(tempMotif.context!==motifContext()){motifInvalidate("Read/source scope changed.");fail("Temporary motif invalid: Read and bind again.");}
}
function motifbind(raw){
    try{
        guardIdle();if(options.inputMode!=="arrangement"){fail("Import Session scene and Read Arrangement before temporary motif binding.");}checkpreview();if(previewStale){fail("Read current sources before binding a temporary motif.");}
        if(!model||!tempReadAvailable){fail("Read sources before binding a temporary motif.");}
        if(typeof raw!=="string"||raw.length>16384){fail("Temporary motif must be bounded JSON text.");}
        var contract=JSON.parse(raw),settings;
        tempMotifReading=true;try{settings=selectedOptions();}finally{tempMotifReading=false;}
        settings.motifContract=contract;
        var candidate=LW.makePlan(model,sections,selectedOverrides(),settings);
        tempMotif.required=true;changedConfig();
        if(!candidate.motifResult||candidate.motifResult.status!=="satisfied"){motifInvalidate("Motif limited-variation; explicitly bind feasible sources.");fail(tempMotif.reason);}
        tempMotif={required:true,status:"bound",reason:"Binding valid only for this Read/Preview cycle.",contract:jsonCopy(contract),context:motifContext()};
        changedConfig();refreshPlan(candidate);
    }catch(e){report(e);}
}
function motifState(){return {required:tempMotif.required,status:tempMotif.status,message:tempMotif.required?(tempMotif.status==="bound"?"Binding valid only for this Read/Preview cycle.":"Read and explicitly bind again. "+tempMotif.reason):"Temporary motif disabled.",readSerial:tempReadSerial,temporaryOnly:true};}

var sections = [];
var plan = null;
// Ephemeral preview feedback only; never part of getvalueof or write authority.
var participationChanges = null;
var overrides = {};
var options = {minutes: 4, drops: 2, breaks: 2, kickTrackId: 0, kickFromStart: true,
    shape: "classic", fullness: "auto", trackPolicies: {}, inputMode: "arrangement", sceneIndex: 0, sourceTiming: "preserve", repeatTail: "preserve", kickAware: true, viewMode: "guided", referenceTrackId: 0};
options.helpLanguage="auto";
options.uiTheme="night";
var status = "Place on an empty MIDI track, then click Read.";
var errorText = "";
var busy = false;
var progress = 0;
var manifest = null;
var queue = [];
var cursor = 0;
var job = null;
var clearQueue = [];
var clearRetained = [];
var customStructure = false;
var baseReady = false;
var deviceEnabled = true;
var contextActive = false;
var contextKnown = false;
var liveRuntime = false;
var sourceTrackNumber = 0;
var phaseCode = 0;
var pendingConfig = null;
var restoredStructure = null;
var sessionPreview = null;
var playbackPlan = null;
var jobKind = "build";
var uiString = null;
var catalog = [], excludedTrackIds = [], locks = {sections:{},tracks:{}};
var previewStale = false, staleReason = "", variantName = "A", variants = {}, history = [];
var restoreWorkflow = null, restoreWarnings = [], transitionMode = "off", transitionString = null;
// Runtime-only v2 publisher identity and immutable explicit-request replies.
// These never enter saved configuration or grant source cleanup authority.
var transitionPublisherIdentity = null, transitionPublisherToken = "", transitionSourceCache = null, transitionResponseSlots = [];
// Bounded runtime wrappers only. Every use rebinds and validates; never saved authority.
var transitionApiRoles = {}, transitionHostIndex = -1, transitionDeviceIndex = -1, identityApiRoles = {};
var sourceGuards = {}, audioFeatures = {}, audioReadQueue = [], audioPending = null, audioGeneration = 0;
var lastSnapshot = null;
var importSelection = null;
var referenceRecord = null, referenceExcludedTrackIds = [];
var referenceChoices=[],referenceClipId=0,referenceSettings={groups:5,bpm:0,stemTopDb:60};
// Explicit runtime-only matching mode. Never restores raw file bindings or
// assumes source files are a render of warped/pitched/effected Live Clips.
var referenceReuseEnabled=false;
var referenceStemLabels=["drums","bass","vocals","other"],referenceStemInputs={},referenceInputMetadata={reference:null,stems:{}},referenceInputErrors={},referenceInputsKnown=false,referenceMainCleared=false;
referenceStemLabels.forEach(function(label){referenceStemInputs[label]={trackId:0,clipId:0,record:null};});
var referenceClient=null,referenceUiState=null,referenceProfileCache=null,referencePreviewCache=null;
var referenceHttpPending=null,referencePollTask=null,referenceGeneration=0,referencePollCount=0,referenceUiUpdating=false;
// Runtime comparison cache only. Keep the entire exact context, but hand the
// client a bounded revision token rather than serializing all domains into it.
// Neither cache nor counter participates in saved state or write authority.
var referenceContextCanonical=null,referenceContextToken="",referenceContextRevision=0;
var referenceTransportObservation=null;
var referenceAppliedSourceSha256=null,referenceAppliedGuide=null;
var referenceMaterialRuntime=HuaiDJReferenceMaterialRuntime.create(LW,LoopWeaverReference,HuaiDJReferenceMaterial),referenceMaterialApplied=null,referenceMaterialTemplates=[],lockWindowKeys={};
var referenceDurationRuntime=HuaiDJReferenceDuration.create(LW,LoopWeaverReference,referenceMaterialRuntime),referenceDurationPolicy="legacy",referenceDurationMother=null,referenceDurationApplied=false,referenceDurationPreview=null,referenceDurationLegacy=null,referenceDurationCells=null,referenceDurationCellsError="",referenceDurationCellsBound=false;
var referenceActivityCache=null,referenceLayerSummaryCache=null,referenceLayerAssignments={},referenceLayerDraft={};
var referenceEditedProfile=null,referenceEditHistory=[],referenceEditReserved=[],referenceEditOrigins={},referenceEditBaseline="",referenceEditError="",referenceRestoreError="",referenceRestoreCanReset=false,referenceEditPreserveCells=false,referenceAppliedManual=false;
options.variant = "A"; options.optimizeEnergy = true; options.manualTrackEnergy = {};

function jsonCopy(value) { return JSON.parse(JSON.stringify(value)); }
function copySection(value) { var result={id:value.id,type:value.type,bars:value.bars,enabled:value.enabled};if(value.type==="REFERENCE"){result.label=value.label;if(value.reference){result.reference=jsonCopy(value.reference);}}return result; }
function referenceRole(id){id=Number(id);if(id&&id===options.referenceTrackId){return "reference";}for(var i=0;i<referenceStemLabels.length;i++){var label=referenceStemLabels[i];if(id&&referenceStemInputs[label].trackId===id){return label;}}return "";}
function isReferenceTrack(id) { return !!referenceRole(id); }
function isSourceExcluded(id) { return excludedTrackIds.indexOf(id)>=0 || referenceExcludedTrackIds.indexOf(id)>=0 || isReferenceTrack(id); }
function protectedReferenceIds() { var result=options.referenceTrackId?[options.referenceTrackId]:[];referenceStemLabels.forEach(function(label){var id=referenceStemInputs[label].trackId;if(id&&result.indexOf(id)<0){result.push(id);}});return result; }
function referenceInputMeta(role){return role==="reference"?referenceInputMetadata.reference:referenceInputMetadata.stems[role];}
function referenceInputTrack(role){return role==="reference"?options.referenceTrackId:referenceStemInputs[role].trackId;}
function referenceInputRecord(role){return role==="reference"?referenceRecord:referenceStemInputs[role].record;}
function referenceInputClip(role){return role==="reference"?referenceClipId:referenceStemInputs[role].clipId;}
function referenceUnresolved(){var result=[];["reference"].concat(referenceStemLabels).forEach(function(role){var meta=referenceInputMeta(role),record=referenceInputRecord(role),reason=referenceInputErrors[role]||"";if(!reason&&meta&&!referenceInputTrack(role)){reason="Click Read to restore this reference input by a unique complete match.";}if(!reason&&role!=="reference"&&referenceInputTrack(role)&&!referenceInputClip(role)){reason="Choose one Arrangement audio clip for this stem.";}if(reason){result.push({role:role,name:record?record.name:meta?meta.trackName:role,reason:reason});}});if(!referenceMainCleared&&!referenceInputMetadata.reference&&!options.referenceTrackId&&customStructure&&(restoredStructure||sections).some(function(s){return s.type==="REFERENCE";})){result.push({role:"reference",name:"Reference",reason:"Select the reference audio track before using a saved reference arrangement."});}return result;}
function referenceNeedsSelection() { return referenceUnresolved().length>0; }
function assertMaterialTrack(id,cleanup) {
    if(!cleanup&&referenceNeedsSelection()){fail("Resolve the reference/stem inputs before using material: "+referenceUnresolved().map(function(r){return r.name+": "+r.reason;}).join("; "));}
    if (isReferenceTrack(id)) { fail("The protected reference track cannot be used as source material or a write destination."); }
}
function referenceInputId(value){if(typeof value!=="number"&&(typeof value!=="string"||!/^\d+$/.test(value))){fail("Select a valid reference input ID or None.");}value=Number(value);if(!isFinite(value)||value<0||value!==Math.floor(value)||value>9007199254740991){fail("Select a valid reference input ID or None.");}return value;}
function referenceInputChange(){guardIdle();if(hasLocked()){fail("Unlock the arrangement before changing reference/stem inputs.");}if(manifest&&manifest.entries.length){fail("Clear this runtime's output before changing reference/stem inputs.");}}
function referenceInputExcluded(id){if(!id){return;}if(excludedTrackIds.indexOf(id)<0){excludedTrackIds.push(id);}if(referenceExcludedTrackIds.indexOf(id)<0){referenceExcludedTrackIds.push(id);}if(options.kickTrackId===id){options.kickTrackId=0;}}
function retiringReferenceCandidates(role){var result=[],id=referenceInputTrack(role),meta=referenceInputMeta(role);if(id){result.push(id);}if(meta){var tracks=ids(apiFor(assertIdentity().setId).get("tracks"));if(id&&tracks.indexOf(id)>=0){return result;}for(var i=0;i<tracks.length;i++){var t=apiFor(tracks[i]);if(tracks[i]!==identity.hostTrackId&&t.type==="Track"&&!getNumber(t,"has_midi_input")&&!getNumber(t,"is_foldable")&&textValue(t.get("name"))===meta.trackName&&result.indexOf(tracks[i])<0){result.push(tracks[i]);}}}return result;}
function referenceClipDomain(id,guard){guard=guard||contentGuard(id);if(typeof guard.fingerprint!=="string"){fail("Reference clip settings are not readable.");}var data=JSON.parse(guard.fingerprint),clip=apiFor(id);if(data.is_midi_clip!==0){fail("Reference inputs require audio clips.");}if(data.groove){delete data.groove.id;delete data.groove.poolId;}if(data.warp_markers){data.warp_markers=data.warp_markers.map(function(m){return {beat_time:m.beat_time,sample_time:m.sample_time};});}data.length=getNumber(clip,"length");data.has_envelopes=getNumber(clip,"has_envelopes");return canonical(data);}
function referenceClipMeta(clip){return {name:clip.name,start:clip.start,end:clip.end,muted:clip.muted,filePath:clip.filePath,domain:clip.domain};}
function referenceTrackMeta(record,clipId){if(record.clips.length>256){fail("Reference input metadata exceeds the 256-clip bound.");}var clips=record.clips.map(referenceClipMeta);if(clips.some(function(c){return typeof c.domain!=="string";})){fail("Read every reference input clip's settings before selecting this track.");}clips.sort(function(a,b){return a.start-b.start||a.end-b.end||(canonical(a)<canonical(b)?-1:1);});var selected=record.clips.filter(function(c){return c.id===clipId;})[0];return {trackName:record.name,clips:clips,selectedClip:selected?referenceClipMeta(selected):null};}
function referenceMetaTrackKey(meta){return canonical({trackName:meta.trackName,clips:meta.clips});}
function safeReferenceInputs(value){
    function object(v,keys){if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(function(k){return keys.indexOf(k)<0;})){fail("Invalid saved reference input metadata.");}}
    function text(v,max){if(typeof v!=="string"||v.length>max){fail("Invalid saved reference input text.");}return v;}
    function clip(v){object(v,["name","start","end","muted","filePath","domain"]);if(typeof v.start!=="number"||!isFinite(v.start)||v.start<0||typeof v.end!=="number"||!isFinite(v.end)||v.end<=v.start||typeof v.muted!=="boolean"){fail("Invalid saved reference clip bounds.");}var domain=text(v.domain,32768),data=JSON.parse(domain),allowed=["groove","muted","color","looping","loop_start","loop_end","start_marker","end_marker","signature_numerator","signature_denominator","is_midi_clip","file_path","warping","gain","pitch_coarse","pitch_fine","warp_mode","warp_markers","length","has_envelopes"];object(data,allowed);if(data.is_midi_clip!==0){fail("Saved reference clip is not audio.");}Object.keys(data).forEach(function(k){if(k==="groove"){if(data[k]!==null){object(data[k],["name","globalAmount","base","quantization_amount","random_amount","timing_amount","velocity_amount"]);Object.keys(data[k]).forEach(function(p){if(p==="name"){text(data[k][p],512);}else if(typeof data[k][p]!=="number"||!isFinite(data[k][p])){fail("Invalid saved Groove metadata.");}});}}else if(k==="warp_markers"){if(!Array.isArray(data[k])||data[k].length>2048){fail("Invalid saved warp metadata.");}data[k].forEach(function(m){object(m,["beat_time","sample_time"]);if(typeof m.beat_time!=="number"||!isFinite(m.beat_time)||typeof m.sample_time!=="number"||!isFinite(m.sample_time)){fail("Invalid saved warp marker.");}});}else if(k==="file_path"){text(data[k],4096);}else if(typeof data[k]!=="number"||!isFinite(data[k])){fail("Invalid saved clip setting.");}});return {name:text(v.name,512),start:v.start,end:v.end,muted:v.muted,filePath:text(v.filePath,4096),domain:canonical(data)};}
    function meta(v){if(v===null){return null;}object(v,["trackName","clips","selectedClip"]);if(!Array.isArray(v.clips)||v.clips.length>256){fail("Invalid saved input clips.");}var result={trackName:text(v.trackName,512),clips:v.clips.map(clip),selectedClip:v.selectedClip===null?null:clip(v.selectedClip)};if(result.selectedClip&&!result.clips.some(function(c){return canonical(c)===canonical(result.selectedClip);})){fail("Saved selected clip is absent from its reference track metadata.");}result.clips.sort(function(a,b){return a.start-b.start||a.end-b.end||(canonical(a)<canonical(b)?-1:1);});return result;}
    object(value,["version","reference","stems","stemTopDb","mainCleared"]);if(value.version!==1||typeof value.stemTopDb!=="number"||!isFinite(value.stemTopDb)||value.stemTopDb<=0||value.stemTopDb>120||(typeof value.mainCleared!=="undefined"&&typeof value.mainCleared!=="boolean")){fail("Invalid saved stem threshold or role intent.");}object(value.stems,referenceStemLabels);var out={version:1,reference:meta(value.reference),stems:{},stemTopDb:value.stemTopDb,mainCleared:value.mainCleared===true};if(out.reference&&out.mainCleared){fail("Conflicting saved reference role intent.");}referenceStemLabels.forEach(function(label){if(value.stems[label]){out.stems[label]=meta(value.stems[label]);}});if(JSON.stringify(out).length>262144){fail("Reference input metadata exceeds its bounded storage budget.");}return out;
}
function referenceInputsConfig(){return {version:1,reference:jsonCopy(referenceInputMetadata.reference),stems:jsonCopy(referenceInputMetadata.stems),stemTopDb:referenceSettings.stemTopDb,mainCleared:referenceMainCleared};}
function checkReferenceRoleCollision(role,record){var conflict=referenceRole(record.trackId);if(conflict&&conflict!==role){fail("A track cannot be both the main reference and a stem, or serve two stem roles.");}["reference"].concat(referenceStemLabels).forEach(function(other){var meta=referenceInputMeta(other);if(other!==role&&meta&&!referenceInputTrack(other)&&referenceMetaTrackKey(meta)===referenceMetaTrackKey(referenceTrackMeta(record,0))){fail("Resolve the other reference role before assigning this same input track.");}});}
function setReferenceInput(role,id,record,clipId){if(role==="reference"){options.referenceTrackId=id;referenceRecord=record;referenceClipId=clipId;}else{referenceStemInputs[role]={trackId:id,record:record,clipId:clipId};}}
function finishReferenceInputChange(){variants={};clearPins();changedConfig();if(referenceNeedsSelection()){previewStale=true;staleReason="Resolve reference input selections before building.";errorText="";status=staleReason;emit();return;}if(options.inputMode==="session"){readscene();}else{scan();}}
function refreshReferenceInputs(resolve){
    var roles=["reference"].concat(referenceStemLabels),used={},changed=false,staged=[],config=resolve?referenceInputsConfig():null;
    roles.forEach(function(role){var meta=referenceInputMeta(role),id=referenceInputTrack(role),clipId=referenceInputClip(role),record=null;
        if(!meta&&!id){delete referenceInputErrors[role];return;}
        try{
            if(id){record=readReferenceTrack(id,true);}else if(resolve&&meta){var matches=[],tracks=ids(apiFor(assertIdentity().setId).get("tracks"));for(var i=0;i<tracks.length;i++){var t=apiFor(tracks[i]);if(t.type!=="Track"||tracks[i]===identity.hostTrackId||getNumber(t,"has_midi_input")||getNumber(t,"is_foldable")||textValue(t.get("name"))!==meta.trackName){continue;}var candidate;try{candidate=readReferenceTrack(tracks[i],true);if(referenceMetaTrackKey(referenceTrackMeta(candidate,0))===referenceMetaTrackKey(meta)){matches.push(candidate);}}catch(ignoreCandidate){}}if(matches.length!==1){fail("Saved input has "+matches.length+" complete matches; explicitly reselect or clear it.");}record=matches[0];id=record.trackId;var selected=meta.selectedClip?record.clips.filter(function(c){return canonical(referenceClipMeta(c))===canonical(meta.selectedClip);}):[];if(meta.selectedClip&&selected.length!==1){fail("Saved selected clip is missing or ambiguous; choose it explicitly.");}clipId=selected.length?selected[0].id:record.clips.length===1?record.clips[0].id:0;changed=true;
            }else{fail("Click Read to restore the saved reference input.");}
            if(used[id]){fail("Two reference roles resolve to the same track; explicitly reselect or clear one.");}used[id]=role;
            if(clipId&&!record.clips.some(function(c){return c.id===clipId&&!!c.filePath&&typeof c.domain==="string";})){fail("The selected input clip is missing or unreadable; explicitly choose another clip or clear this input.");}
            if(!clipId&&record.clips.length===1){clipId=record.clips[0].id;}
            var fresh=resolve?referenceTrackMeta(record,clipId):null;staged.push({role:role,id:id,record:record,clipId:clipId,meta:fresh});
            if(resolve){if(role==="reference"){config.reference=fresh;}else{config.stems[role]=fresh;}}
        }catch(e){referenceInputErrors[role]=String(e.message||e);var old=referenceInputRecord(role);if(old){old.available=false;}}
    });
    if(resolve){try{config=safeReferenceInputs(config);}catch(validationError){var changedInputs=staged.filter(function(s){return canonical(s.meta)!==canonical(referenceInputMeta(s.role));});(changedInputs.length?changedInputs:staged).forEach(function(s){referenceInputErrors[s.role]="Reference input metadata refresh refused: "+String(validationError.message||validationError);var old=referenceInputRecord(s.role);if(old){old.available=false;}});if(referenceClient&&referenceUiState&&referenceUiState.status==="completed"){referenceClient.getProfile();}return false;}}
    staged.forEach(function(s){setReferenceInput(s.role,s.id,s.record,s.clipId);referenceInputExcluded(s.id);delete referenceInputErrors[s.role];});
    if(resolve){referenceInputMetadata={reference:config.reference,stems:config.stems};}
    if(changed){resetReferenceAnalysis(false);}if(referenceClient&&referenceUiState&&referenceUiState.status==="completed"){referenceClient.getProfile();}
    return !referenceNeedsSelection();
}
function referenceStemState(){return referenceStemLabels.map(function(label){var input=referenceStemInputs[label],record=input.record,meta=referenceInputMeta(label),issue=referenceUnresolved().filter(function(r){return r.role===label;})[0];return {label:label,trackId:input.trackId,index:record?record.index:-1,name:record?record.name:meta?meta.trackName:"None",available:!issue&&(!record||record.available!==false),clips:record?jsonCopy(record.clips):[],clipId:input.clipId,configured:!!(input.trackId||meta),unresolved:!!issue,reason:issue?issue.reason:""};});}
function readReferenceTrack(id, includeClips) {
    var who=assertIdentity(),trackIds=ids(apiFor(who.setId).get("tracks")),index=trackIds.indexOf(id);
    if(index<0){fail("The reference track is no longer in this Set. Select it again.");}
    var t=apiFor(id);
    if(id===who.hostTrackId || t.type!=="Track" || getNumber(t,"is_foldable") || getNumber(t,"has_midi_input")){
        fail("Select a regular audio track as the reference; device, group and MIDI tracks are not references.");
    }
    var record={trackId:id,index:index,name:textValue(t.get("name")),available:true,isFrozen:!!getNumber(t,"is_frozen")};
    if(includeClips){record.clips=readTrackClips(id).map(function(c){var entry={id:c.id,name:c.name,start:c.start,end:c.end,muted:c.muted};
        try{entry.filePath=textValue(apiFor(c.id).get("file_path"));var guard=contentGuard(c.id);entry.domain=referenceClipDomain(c.id,guard);entry.contextGuard=guard.fingerprint;}catch(ignore){entry.filePath=entry.filePath||"";entry.domain=null;}return entry;});}
    return record;
}
function assertReferenceAvailable() {
    refreshReferenceInputs(false);
    if(referenceNeedsSelection()){fail("Resolve reference/stem inputs before reading or writing material: "+referenceUnresolved().map(function(r){return r.name+": "+r.reason;}).join("; "));}
}
function updateReferenceRecord(fresh) {
    if(!options.referenceTrackId){referenceRecord=null;return;}
    var selected=fresh.tracks.filter(function(t){return t.id===options.referenceTrackId;})[0];
    if(!selected){fail("The reference track is no longer in this Set. Select it again.");}
    referenceRecord=readReferenceTrack(selected.id,true);
}
function selectReferenceTrack(value) {
    referenceInputChange();value=referenceInputId(value);var next=value?readReferenceTrack(value,true):null,clipId=next&&next.clips.length===1?next.clips[0].id:0;
    if(next){checkReferenceRoleCollision("reference",next);}
    var config=referenceInputsConfig();config.reference=next?referenceTrackMeta(next,clipId):null;config.mainCleared=!value;config=safeReferenceInputs(config);var retired=retiringReferenceCandidates("reference");
    resetReferenceAnalysis(false);setReferenceInput("reference",value,next,clipId);referenceSettings.bpm=0;referenceInputMetadata.reference=config.reference;referenceMainCleared=config.mainCleared;referenceInputsKnown=true;delete referenceInputErrors.reference;retired.forEach(referenceInputExcluded);referenceInputExcluded(value);finishReferenceInputChange();
}
function referencestem(label,value){try{referenceInputChange();if(referenceStemLabels.indexOf(label)<0){fail("Stem label must be drums, bass, vocals or other.");}value=referenceInputId(value);var record=value?readReferenceTrack(value,true):null,clipId=record&&record.clips.length===1?record.clips[0].id:0;if(record){checkReferenceRoleCollision(label,record);}var config=referenceInputsConfig();if(record){config.stems[label]=referenceTrackMeta(record,clipId);}else{delete config.stems[label];}config=safeReferenceInputs(config);var retired=retiringReferenceCandidates(label);resetReferenceAnalysis(false);setReferenceInput(label,value,record,clipId);referenceInputMetadata.stems=config.stems;referenceInputsKnown=true;delete referenceInputErrors[label];retired.forEach(referenceInputExcluded);referenceInputExcluded(value);finishReferenceInputChange();}catch(e){report(e);}}
function referencestemclip(label,value){try{referenceInputChange();if(referenceStemLabels.indexOf(label)<0||!referenceStemInputs[label].trackId){fail("Select a valid stem track first.");}value=referenceInputId(value);var input=referenceStemInputs[label],record=readReferenceTrack(input.trackId,true);if(value&&!record.clips.some(function(c){return c.id===value&&c.filePath&&typeof c.domain==="string";})){fail("Choose an available audio clip belonging to this stem track.");}var clipId=value|| (record.clips.length===1?record.clips[0].id:0),config=referenceInputsConfig();config.stems[label]=referenceTrackMeta(record,clipId);config=safeReferenceInputs(config);resetReferenceAnalysis(false);setReferenceInput(label,input.trackId,record,clipId);referenceInputMetadata.stems=config.stems;referenceInputsKnown=true;delete referenceInputErrors[label];finishReferenceInputChange();}catch(e){report(e);}}
function referencestemthreshold(value){try{referenceInputChange();if(typeof value!=="number"||!isFinite(value)||value<=0||value>120){fail("Stem threshold must be greater than 0 and at most 120 dB below each stem's peak RMS.");}if(value!==referenceSettings.stemTopDb){resetReferenceAnalysis(false);referenceSettings.stemTopDb=value;}referenceInputsKnown=true;errorText="";changedConfig();emit();}catch(e){report(e);}}
function referenceIsBusy(){var s=referenceUiState||{};return !!s.pending||["checking","submitting","queued","running","validating","cancelling"].indexOf(s.status)>=0;}
function disposeReferencePoll(){if(referencePollTask){referencePollTask.cancel();referencePollTask.freepeer();referencePollTask=null;}}
function releaseReferenceRequest(pending,abort){
    if(!pending){return;}if(referenceHttpPending===pending){referenceHttpPending=null;}
    if(pending.watch){pending.watch.cancel();pending.watch.freepeer();pending.watch=null;}
    if(abort){outlet(2,"reference_abort",pending.responseName);}
    if(pending.dictionary){try{pending.dictionary.clear();pending.dictionary.freepeer();}catch(ignore){}pending.dictionary=null;}
    if(pending.responseDictionary){try{pending.responseDictionary.clear();pending.responseDictionary.freepeer();}catch(ignoreResponse){}pending.responseDictionary=null;}
}
function resetReferenceAnalysis(resetSettings){
    disposeReferencePoll();if(referenceClient){referenceClient.dispose();referenceClient=null;}
    referenceMaterialApplied=null;referenceMaterialTemplates=[];
    forgetReferenceContextKey();
    releaseReferenceRequest(referenceHttpPending,true);referenceUiState=null;referenceProfileCache=null;referencePreviewCache=null;referenceActivityCache=null;referenceLayerSummaryCache=null;referenceTransportObservation=null;referencePollCount=0;referenceGeneration++;resetReferenceEdits();
    if(resetSettings){referenceReuseEnabled=false;referenceSettings={groups:5,bpm:0,stemTopDb:60};referenceClipId=0;referenceChoices=[];referenceLayerDraft={};}
}
function referenceTemplateIdentity(path){
    var key=String(path).replace(/\\/g,"/").toLowerCase(),hash=2166136261;
    for(var i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash+=(hash<<1)+(hash<<4)+(hash<<7)+(hash<<8)+(hash<<24);hash=hash>>>0;}
    return "source-"+("00000000"+hash.toString(16)).slice(-8);
}
function referenceTemplateContext(){
    if(!referenceReuseEnabled){return {inputs:[],context:[]};}
    if(!model||!tempReadAvailable||previewStale||options.inputMode!=="arrangement"){fail("Read current Arrangement audio sources before matching source clips.");}
    // Include new/removed and previously muted clips, not only the old model's
    // audible templates. Keep this pure: checkpreview emits and recurses through
    // client state publication, so context validation must not call it here.
    if(LW.signature(previewComparisonSnapshot(snapshot()))!==LW.signature(model.snapshot)){fail("Arrangement source scope changed. Read before source matching.");}
    var inputs=[],context=[],seen={},seenIds={};
    model.tracks.forEach(function(t){
        var role=t.role==="kick"||t.role==="drums"?"drums":t.role==="bass"?"bass":t.role==="harmony"||t.role==="lead"?"other":"";
        if(!role||isSourceExcluded(t.id)){return;}
        t.clips.forEach(function(c){
            if(c.muted){return;}var a=apiFor(c.id);if(getNumber(a,"is_midi_clip")){return;}
            var current=clipInfo(c.id);
            if(current.start!==c.start||current.end!==c.end||!readTrackClips(t.id).some(function(p){return p.id===c.id;})){fail("Source clip placement or track changed. Read before source matching.");}
            var guard=contentGuard(c.id),path=textValue(a.get("file_path"));
            if(!path||!sourceGuards[String(c.id)]||sourceGuards[String(c.id)]!==guard.fingerprint){fail("Source clip changed or its file is unreadable. Read before source matching.");}
            var key=path.replace(/\\/g,"/").toLowerCase();
            if(seen[key]&&seen[key]!==role){fail("One source file has conflicting voice roles. Review track roles before matching.");}
            context.push({trackId:t.id,clipId:c.id,start:c.start,end:c.end,role:role,fingerprint:guard.fingerprint});
            if(!seen[key]){var id=referenceTemplateIdentity(path);if(seenIds[id]&&seenIds[id]!==key){fail("Source file identity collision. Choose a distinct source before matching.");}seenIds[id]=key;inputs.push({id:id,role:role,path:path});seen[key]=role;}
        });
    });
    if(!inputs.length||inputs.length>8){fail("Source matching needs 1 to 8 included audio files with Drums, Bass, Harmony or Lead roles. MIDI keeps normal Auto.");}
    return {inputs:inputs,context:context};
}
function referencereuse(value){try{
    referenceInputChange();if(referenceIsBusy()){fail("Wait for or cancel the current reference analysis first.");}
    if(value!==0&&value!==1){fail("Source matching must be explicitly On or Off.");}
    var enabled=value===1;
    if(enabled){var previous=referenceReuseEnabled;referenceReuseEnabled=true;try{referenceTemplateContext();}catch(e){referenceReuseEnabled=previous;throw e;}}
    resetReferenceAnalysis(false);
    referenceReuseEnabled=enabled;errorText="";status=enabled?"Known-source matching enabled for this runtime. Whole original files only; review uncertain layers before Apply.":"General reference analysis selected. Source matching is off.";emit();
}catch(e){report(e);}}
function refreshReferenceChoices(){
    var who=assertIdentity(),trackIds=ids(apiFor(who.setId).get("tracks")),next=[];
    for(var i=0;i<trackIds.length;i++){var t=apiFor(trackIds[i]);if(t.type==="Track"&&trackIds[i]!==who.hostTrackId&&!getNumber(t,"is_foldable")&&!getNumber(t,"has_midi_input")){next.push({id:trackIds[i],index:i,name:textValue(t.get("name")),isFrozen:!!getNumber(t,"is_frozen")});}}
    referenceChoices=next;
}
function selectedReferenceClip(record){
    var clips=record&&record.clips||[],selected=null;
    if(referenceClipId){for(var i=0;i<clips.length;i++){if(clips[i].id===referenceClipId){selected=clips[i];break;}}}
    else if(clips.length===1){selected=clips[0];}
    return selected&&selected.filePath?selected:null;
}
function forgetReferenceContextKey(){referenceContextCanonical=null;referenceContextToken="";return "";}
function referenceContextClips(record){
    return record.clips.map(function(c){
        // An unreadable unselected clip is still part of the covered context.
        if(typeof c.filePath!=="string"||!c.filePath||typeof c.domain!=="string"||!c.domain||typeof c.contextGuard!=="string"||!c.contextGuard){throw new Error("Reference context clip settings are unreadable.");}
        return [c.id,c.name,c.start,c.end,c.muted,c.filePath,c.domain,c.contextGuard];
    }).sort(function(a,b){return a[0]-b[0];});
}
function referenceContextKey(){
    if(!operational()||!options.referenceTrackId){return forgetReferenceContextKey();}
    try{var who=assertIdentity(),record=readReferenceTrack(options.referenceTrackId,true),clip=selectedReferenceClip(record);if(!clip||!clip.domain){return forgetReferenceContextKey();}var stems=[];
        for(var i=0;i<referenceStemLabels.length;i++){var label=referenceStemLabels[i],input=referenceStemInputs[label];if(!input.trackId){if(referenceInputMeta(label)){return forgetReferenceContextKey();}continue;}var stem=readReferenceTrack(input.trackId,true),selected=stem.clips.filter(function(c){return c.id===input.clipId;})[0];if(!selected||!selected.filePath||!selected.domain){return forgetReferenceContextKey();}stems.push({label:label,trackId:input.trackId,clipId:input.clipId,clips:referenceContextClips(stem)});}
        var templates=referenceTemplateContext();
        var full=JSON.stringify({setId:who.setId,deviceId:who.deviceId,hostTrackId:who.hostTrackId,referenceTrackId:record.trackId,clipId:clip.id,
            clips:referenceContextClips(record),stems:stems,stemTopDb:referenceSettings.stemTopDb,groups:referenceSettings.groups,bpm:referenceSettings.bpm,reuseSources:referenceReuseEnabled,templates:templates});
        if(!referenceContextToken||full!==referenceContextCanonical){
            // Never wrap/reuse a revision. Exhaustion fails closed until reload.
            if(typeof referenceContextRevision!=="number"||!isFinite(referenceContextRevision)||referenceContextRevision<0||Math.floor(referenceContextRevision)!==referenceContextRevision||referenceContextRevision>=9007199254740991){return forgetReferenceContextKey();}
            referenceContextRevision++;
            referenceContextCanonical=full;referenceContextToken="lwrefctx-"+referenceContextRevision;
        }
        return referenceContextToken;
    }catch(ignore){return forgetReferenceContextKey();}
}
function makeReferencePreview(profile){
    var n=profile.features.rmsDb.length,stride=Math.max(1,Math.ceil(n/512)),grid=[],rms=[],activities=profile.activities.map(function(a){return {id:a.id,kind:a.kind,values:[]};});
    for(var i=0;i<n;i+=stride){var end=Math.min(n,i+stride),total=0,sum=0,weights=[],j;grid.push(profile.timeGridSeconds[i]);for(j=i;j<end;j++){var weight=profile.timeGridSeconds[j+1]-profile.timeGridSeconds[j];weights.push(weight);total+=weight;sum+=profile.features.rmsDb[j]*weight;}rms.push(sum/total);
        for(var a=0;a<activities.length;a++){sum=0;for(j=i;j<end;j++){sum+=profile.activities[a].values[j]*weights[j-i];}activities[a].values.push(sum/total);}}
    grid.push(profile.timeGridSeconds[n]);return {timeGridSeconds:grid,rmsDb:rms,activities:activities,segments:jsonCopy(profile.segments)};
}
function referenceAutoPollAllowed(state){return !!(state&&state.summary&&state.summary.canPoll&&!state.pending&&(["queued","running","cancelling"].indexOf(state.status)>=0||(state.status==="invalidated"&&state.summary.cancellationOutcome==="pending")));}
function scheduleReferencePoll(){
    disposeReferencePoll();if(!referenceClient||!referenceAutoPollAllowed(referenceUiState)){return;}
    if(referencePollCount>=300){referenceUiState.error="Automatic status checks stopped. Cancel or explicitly check the analysis again.";return;}
    var generation=referenceGeneration,task=new Task(function(){if(task!==referencePollTask||generation!==referenceGeneration){return;}referencePollTask=null;task.cancel();task.freepeer();if(!referenceClient||!operational()){return;}referencePollCount++;referenceClient.poll();},this);
    referencePollTask=task;task.schedule(1000);
}
function referenceChanged(state){
    referenceUiState=jsonCopy(state);
    if(["completed","cancelled","failed","invalidated"].indexOf(state.status)>=0&&errorText.indexOf("Reference analysis is running.")===0){errorText="";}
    if(state.status!=="completed"||!state.summary.hasProfile){referenceProfileCache=null;referencePreviewCache=null;referenceActivityCache=null;referenceLayerSummaryCache=null;resetReferenceEdits();}
    else if(!referenceUiUpdating&&referenceClient){referenceUiUpdating=true;try{var profile=referenceClient.getProfile();if(profile){referenceProfileCache=profile;if(!referenceEditBaseline){initializeReferenceGuide(profile);}refreshReferenceGuide();}}finally{referenceUiUpdating=false;}}
    scheduleReferencePoll();emit();
}
function sendReferenceRequest(request){
    disposeReferencePoll();if(referenceHttpPending){throw new Error("An analyzer request is already pending.");}
    if(!/^http:\/\/127\.0\.0\.1:44676\/v1\/(?:health|jobs(?:\/[a-f0-9]{32}(?:\/cancel)?)?)$/.test(request.url)){throw new Error("Only the local reference companion is allowed.");}
    var responseName="lwref-response-"+request.requestId,dictionary=new Dict("lwref-request-"+request.requestId);
    var data={url:request.url,http_method:request.method.toLowerCase(),response_dict:responseName,parse_type:"json",timeout:5,connect_timeout:5,proxy:"",overwrite_response_dict:0,headers:request.headers};
    // Keep the client's checked JSON body byte-for-byte as post_data text.
    // The application/json header distinguishes it from form-encoded text.
    if(request.body){data.post_data=JSON.stringify(request.body);}dictionary.parse(JSON.stringify(data));
    // maxurl delivers a named dictionary. Keep its native peer alive while the
    // response name crosses deferlow; constructing it only in the callback can
    // create a new empty dictionary after the original result has been released.
    var responseDictionary=new Dict(responseName);
    var pending={requestId:request.requestId,url:request.url,responseName:responseName,dictionary:dictionary,responseDictionary:responseDictionary,watch:null,generation:referenceGeneration};referenceHttpPending=pending;
    var watch=new Task(function(){if(referenceHttpPending!==pending||pending.generation!==referenceGeneration){return;}releaseReferenceRequest(pending,true);if(referenceClient){referenceClient.fail(pending.requestId,"The local analyzer request timed out; its outcome may be unknown.");}},this);
    pending.watch=watch;watch.schedule(6500);outlet(2,"reference_http",dictionary.name);
}
function ensureReferenceClient(){
    if(referenceClient){return;}
    var who=assertIdentity();referenceGeneration++;
    referenceClient=LoopWeaverReferenceClient.create({clientId:"lwref-"+who.setId+"-"+who.deviceId+"-"+referenceGeneration+"-"+(new Date().getTime()).toString(36),
        send:sendReferenceRequest,changed:referenceChanged,contextKey:referenceContextKey,validateProfile:LoopWeaverReference.validateProfile,
        abort:function(requestId){if(referenceHttpPending&&referenceHttpPending.requestId===requestId){releaseReferenceRequest(referenceHttpPending,true);}}});
    referenceUiState=referenceClient.state();
}
function referenceView(){
    var state=referenceUiState?jsonCopy(referenceUiState):{status:"idle",stage:"",error:"",pending:null,summary:{hasProfile:false,canCancel:false,canPoll:false}};
    var names={checking:"connecting",submitting:"posting",completed:"complete",failed:"error",invalidated:"stale",disposed:"idle"};state.status=names[state.status]||state.status;
    state.duration=durationView();state.options=jsonCopy(referenceSettings);state.options.reuseSources=referenceReuseEnabled;state.clipId=referenceClipId;state.canAnalyze=operational()&&!busy&&!referenceIsBusy()&&!referenceNeedsSelection()&&!!selectedReferenceClip(referenceRecord);
    state.layerMappings=referenceLayerRows();state.layersDirty=referenceLayersDirty();state.activitySummary=referenceLayerSummary();state.layersNeedApply=referenceLayerNeedsApply();
    state.canApply=operational()&&!busy&&!referenceIsBusy()&&!referenceNeedsSelection()&&!referenceRestoreError&&!!model&&!!referenceProfileCache&&!!options.referenceTrackId&&!!referenceRecord&&referenceRecord.available!==false&&!previewStale&&!hasLocked()&&!(manifest&&manifest.entries.length)&&state.layerMappings.every(function(r){return r.available;})&&state.layerMappings.filter(function(r){return r.activityId!=="none";}).length<=32;
    state.appliedTiming=plan&&plan.referenceTiming?jsonCopy(plan.referenceTiming):null;
    state.layerIntervalError=referenceLayerSummaryCache&&referenceLayerSummaryCache.error||"";
    var editContextReady=operational()&&!busy&&!referenceIsBusy()&&!!referenceProfileCache&&!!referenceRecord&&referenceRecord.available!==false&&!hasLocked()&&!(manifest&&manifest.entries.length),editReady=editContextReady&&!referenceRestoreError;
    state.editing={dirty:referenceEditsDirty(),manual:!!referenceEditedProfile,appliedManual:referenceAppliedManual&&isReferenceStructure(sections),canEdit:editReady,canUndo:editReady&&referenceEditHistory.length>0,canReset:editContextReady&&(!!referenceEditedProfile||referenceRestoreCanReset&&!!referenceRestoreError),canDiscard:operational()&&!busy&&!referenceIsBusy()&&referenceEditsDirty(),error:referenceEditError};
    state.canApplyLayers=state.canApply&&!state.editing.dirty&&!state.layerIntervalError&&isReferenceStructure(sections)&&referenceAppliedSourceSha256===referenceProfileCache.source.sha256&&referenceRegions().length>0;
    var guide=currentReferenceGuide();state.preview=referencePreviewCache;state.templateSources=guide&&guide.analysis.templateSources?jsonCopy(guide.analysis.templateSources):[];state.warnings=guide?guide.analysis.warnings.slice():[];state.layerMappings.forEach(function(row){if(row.suggestionReason){state.warnings.push(row.name+": "+row.suggestionReason);}});if(guide){state.summary.segmentCount=guide.segments.length;}state.transport=referenceTransportObservation?jsonCopy(referenceTransportObservation):null;return state;
}
function resetReferenceEdits(){referenceEditedProfile=null;referenceEditHistory=[];referenceEditReserved=[];referenceEditOrigins={};referenceEditBaseline="";referenceEditError="";referenceRestoreError="";referenceRestoreCanReset=false;referenceEditPreserveCells=false;}
function safeAppliedReferenceGuide(value){
    if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(",")!=="segments,sourceSha256,tempoBpm"||typeof value.sourceSha256!=="string"||!/^[a-f0-9]{64}$/.test(value.sourceSha256)||typeof value.tempoBpm!=="number"||!isFinite(value.tempoBpm)||value.tempoBpm<=0||value.tempoBpm>400||!Array.isArray(value.segments)||!value.segments.length||value.segments.length>64){fail("Invalid saved applied reference guide.");}
    var seen={},segments=value.segments.map(function(s){
        if(!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).sort().join(",")!=="endSeconds,energy,id,label,startSeconds"||typeof s.id!=="string"||s.id.length>32||!/^r[0-9]+$/.test(s.id)||seen[s.id]||typeof s.label!=="string"||!s.label.trim().length||s.label.length>32||/[\x00-\x1f\x7f]/.test(s.label)||typeof s.startSeconds!=="number"||!isFinite(s.startSeconds)||s.startSeconds<0||typeof s.endSeconds!=="number"||!isFinite(s.endSeconds)||s.endSeconds<=s.startSeconds||s.endSeconds>86400||typeof s.energy!=="number"||!isFinite(s.energy)||s.energy<0||s.energy>1){fail("Invalid saved applied reference guide segment.");}
        seen[s.id]=true;return {id:s.id,label:s.label,startSeconds:s.startSeconds,endSeconds:s.endSeconds,energy:s.energy};
    });return {sourceSha256:value.sourceSha256,tempoBpm:value.tempoBpm,segments:segments};
}
function appliedReferenceGuide(profile){return safeAppliedReferenceGuide({sourceSha256:profile.source.sha256,tempoBpm:profile.analysis.tempoBpm,segments:profile.segments});}
function legacyReferenceGuideError(){return "The saved arrangement does not contain the complete applied source guide. Reset guide to the analyzed source, then Apply explicitly; the arrangement stays unchanged until Apply.";}
function initializeReferenceGuide(profile){
    var guide=profile,savedSections=restoredStructure||sections,legacy=!referenceAppliedGuide,legacyIncomplete=false;
    if(referenceAppliedManual&&referenceAppliedSourceSha256===profile.source.sha256&&(referenceAppliedGuide||isReferenceStructure(savedSections))){
        try{
            var metadata=referenceAppliedGuide;
            if(legacy){metadata={sourceSha256:referenceAppliedSourceSha256,tempoBpm:profile.analysis.tempoBpm,segments:savedSections.map(function(s){var r=s.reference;if(!r||r.tempoBpm!==profile.analysis.tempoBpm){fail("Saved manual reference timing does not match this analysis.");}
                return {id:s.id,label:s.label,startSeconds:r.startSeconds,endSeconds:r.endSeconds,energy:r.energy};})};
                // Legacy arrangement order is not source order. Only copy/sort
                // these old refs; explicit new guide metadata is never repaired.
                metadata.segments.sort(function(a,b){return a.startSeconds-b.startSeconds;});}
            metadata=safeAppliedReferenceGuide(metadata);
            if(metadata.sourceSha256!==profile.source.sha256||metadata.tempoBpm!==profile.analysis.tempoBpm||metadata.segments.some(function(s){return s.endSeconds>profile.source.durationSeconds;})){fail("Saved manual reference timing does not match this analysis.");}
            var restored=jsonCopy(profile);restored.segments=metadata.segments;
            try{restored=LoopWeaverReference.validateProfile(restored);}catch(invalidGuide){legacyIncomplete=legacy;throw invalidGuide;}
            var notice=LoopWeaverReferenceEdit.MANUAL_NOTICE;
            if(restored.analysis.warnings.indexOf(notice)<0){if(restored.analysis.warnings.length>=64){fail("Saved manual reference guide has no room for its provenance notice.");}restored.analysis.warnings.push(notice);}
            // The no-op labels operation uses the existing profile/editor checks
            // without recalculating the saved authored energies or fixing ranges.
            var editor=LoopWeaverReferenceEdit.create({validateProfile:LoopWeaverReference.validateProfile});
            restored=editor.labels(restored,restored.segments.map(function(s){return s.label;})).profile;
            referenceEditedProfile=restored;guide=restored;referenceAppliedGuide=appliedReferenceGuide(restored);referenceEditPreserveCells=true;
            restored.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});
        }catch(e){referenceRestoreCanReset=legacyIncomplete;referenceRestoreError=referenceRestoreCanReset?legacyReferenceGuideError():"Saved manual reference guide could not be restored: "+String(e.message||e);referenceEditError=referenceRestoreError;}
    }
    referenceEditBaseline=referenceGuideSignature(guide);
    referenceEditReserved=profile.segments.map(function(s){return s.id;});
    guide.segments.forEach(function(s){if(referenceEditReserved.indexOf(s.id)<0){referenceEditReserved.push(s.id);}});
}
function currentReferenceGuide(){return referenceEditedProfile||referenceProfileCache;}
function referenceGuideSignature(profile){return profile?JSON.stringify([profile.segments,profile.analysis.warnings]):"";}
function referenceEditsDirty(){return !!referenceProfileCache&&(referenceRestoreCanReset&&!referenceRestoreError||referenceGuideSignature(currentReferenceGuide())!==referenceEditBaseline);}
function refreshReferenceGuide(){var guide=currentReferenceGuide();referencePreviewCache=guide?makeReferencePreview(guide):null;referenceActivityCache=guide?LoopWeaverReference.summarizeActivities(guide):null;referenceLayerSummaryCache=null;}
function referenceGuideMatches(profile){return !!profile&&referenceAppliedSourceSha256===profile.source.sha256&&sections.length===profile.segments.length&&profile.segments.every(function(s){return sections.some(function(p){var r=p.reference;return p.type==="REFERENCE"&&String(p.id)===String(s.id)&&r&&r.tempoBpm===profile.analysis.tempoBpm&&r.startSeconds===s.startSeconds&&r.endSeconds===s.endSeconds;});});}
function assertReferenceEditable(allowRestoreReset){guardIdle();if(referenceRestoreError&&!(allowRestoreReset&&referenceRestoreCanReset)){fail(referenceRestoreError);}if(hasLocked()){fail("Unlock the arrangement before editing the reference structure.");}if(manifest&&manifest.entries.length){fail("Clear this runtime's output before editing the reference structure.");}assertReferenceAvailable();var raw=referenceClient&&referenceClient.getProfile();if(!raw||!referenceProfileCache){fail("Analyze the selected reference again before editing its structure.");}return currentReferenceGuide();}
function referenceEditSnapshot(profile){return {segments:jsonCopy(profile.segments),warnings:profile.analysis.warnings.slice(),origins:jsonCopy(referenceEditOrigins),preserve:referenceEditPreserveCells};}
function referenceEditRemember(snapshot){referenceEditHistory.push(snapshot);if(referenceEditHistory.length>16){referenceEditHistory.shift();}}
function referenceEditPublish(profile){referenceEditedProfile=referenceGuideSignature(profile)===referenceGuideSignature(referenceProfileCache)?null:profile;referenceEditError="";errorText="";refreshReferenceGuide();status=referenceEditsDirty()?"Reference structure edited. Use structure to update the material preview.":"Reference guide restored.";emit();}
function editReference(action,index,value){try{
    var base=assertReferenceEditable(),editor=LoopWeaverReferenceEdit.create({validateProfile:LoopWeaverReference.validateProfile});
    if(!referenceEditedProfile&&!referenceEditHistory.length){referenceEditPreserveCells=referenceRestoreCanReset||referenceGuideMatches(base);referenceEditOrigins={};base.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});}
    if(action==="split"&&referenceEditReserved.length>=256){fail("This analysis reached its edit-identity budget. Re-analyze before allocating more section IDs.");}
    var before=referenceEditSnapshot(base),result=action==="split"?editor.split(base,index,value,referenceEditReserved):action==="boundary"?editor.boundary(base,index,value):action==="merge"?editor.merge(base,index):editor.label(base,index,value);
    if(result.edit.changed){referenceEditRemember(before);if(action==="split"){var parent=base.segments[index].id;result.edit.allocatedIds.forEach(function(id){referenceEditOrigins[id]=referenceEditOrigins[parent]||parent;});}result.edit.retiredIds.forEach(function(id){delete referenceEditOrigins[id];});result.profile.segments.forEach(function(s){if(referenceEditReserved.indexOf(s.id)<0){referenceEditReserved.push(s.id);}});referenceEditPublish(result.profile);}
    else{referenceEditError="";errorText="";emit();}
}catch(e){referenceEditError=String(e.message||e);report(e);}}
function referenceboundary(index,seconds){editReference("boundary",index,seconds);}
function referencesplit(index,seconds){editReference("split",index,seconds);}
function referencemerge(index){editReference("merge",index);}
function referencelabel(index,label){editReference("label",index,label);}
function referenceeditundo(){try{var base=assertReferenceEditable();if(!referenceEditHistory.length){fail("No unapplied reference edit can be undone.");}var previous=referenceEditHistory[referenceEditHistory.length-1],restored=jsonCopy(base);restored.segments=previous.segments;restored.analysis.warnings=previous.warnings;restored=LoopWeaverReference.validateProfile(restored);referenceEditHistory.pop();referenceEditOrigins=previous.origins;referenceEditPreserveCells=previous.preserve;referenceEditPublish(restored);}catch(e){referenceEditError=String(e.message||e);report(e);}}
function referenceeditreset(){try{var base=assertReferenceEditable(true);if(referenceRestoreCanReset){referenceRestoreError="";referenceEditHistory=[];referenceEditPreserveCells=true;referenceEditOrigins={};referenceProfileCache.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});referenceEditPublish(jsonCopy(referenceProfileCache));return;}if(!referenceEditedProfile){return;}referenceEditRemember(referenceEditSnapshot(base));referenceEditPreserveCells=referenceEditPreserveCells||referenceGuideMatches(base);referenceEditOrigins={};referenceProfileCache.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});referenceEditPublish(jsonCopy(referenceProfileCache));}catch(e){referenceEditError=String(e.message||e);report(e);}}
function referenceeditdiscard(){try{guardIdle();if(referenceRestoreError){fail(referenceRestoreError);}if(referenceRestoreCanReset){referenceEditedProfile=null;referenceEditHistory=[];referenceRestoreError=legacyReferenceGuideError();referenceEditError=referenceRestoreError;errorText="";refreshReferenceGuide();emit();return;}if(!referenceProfileCache||!referenceEditBaseline){resetReferenceEdits();refreshReferenceGuide();emit();return;}var saved=JSON.parse(referenceEditBaseline),restored=jsonCopy(referenceProfileCache);restored.segments=saved[0];restored.analysis.warnings=saved[1];restored=LoopWeaverReference.validateProfile(restored);referenceEditHistory=[];referenceEditOrigins={};restored.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});referenceEditPreserveCells=referenceGuideMatches(restored);referenceEditPublish(restored);}catch(e){referenceEditError=String(e.message||e);report(e);}}
function referencerefresh(){try{guardIdle();refreshReferenceChoices();if(!refreshReferenceInputs(true)){fail("Resolve reference/stem inputs: "+referenceUnresolved().map(function(r){return r.name+": "+r.reason;}).join("; "));}errorText="";emit();}catch(e){report(e);}}
function referenceclip(value){try{referenceInputChange();value=referenceInputId(value);if(!options.referenceTrackId){fail("Select a reference audio track first.");}var record=readReferenceTrack(options.referenceTrackId,true);if(value&&!record.clips.some(function(c){return c.id===value&&!!c.filePath&&!!c.domain;})){fail("The reference clip is unavailable on this track.");}value=value||(record.clips.length===1?record.clips[0].id:0);var config=referenceInputsConfig();config.reference=referenceTrackMeta(record,value);config=safeReferenceInputs(config);resetReferenceAnalysis(false);referenceClipId=value;referenceRecord=record;referenceInputMetadata.reference=config.reference;referenceInputsKnown=true;delete referenceInputErrors.reference;referenceSettings.bpm=0;finishReferenceInputChange();}catch(e){report(e);}}
function referencegroups(value){try{guardIdle();if(typeof value!=="number"||!isFinite(value)||value!==Math.floor(value)||value<1||value>16){fail("Reference detail must be from 1 to 16 groups.");}if(value!==referenceSettings.groups){resetReferenceAnalysis(false);referenceSettings.groups=value;}errorText="";emit();}catch(e){report(e);}}
function referencebpm(value){try{guardIdle();if(typeof value!=="number"||!isFinite(value)||value<0||value>400){fail("Reference BPM must be Auto or a number up to 400.");}if(value!==referenceSettings.bpm){resetReferenceAnalysis(false);referenceSettings.bpm=value;}errorText="";emit();}catch(e){report(e);}}
function referencebpmfromset(){try{guardIdle();referencebpm(getNumber(apiFor(assertIdentity().setId),"tempo"));}catch(e){report(e);}}
function referenceanalyze(){try{guardIdle();assertReferenceAvailable();if(referenceMaterialHasIntent()&&!referenceReuseEnabled){fail("Enable Source match for the saved whole-source choice, or choose Normal Auto after analysis.");}if(!options.referenceTrackId){fail("Select a reference audio track first.");}referenceRecord=readReferenceTrack(options.referenceTrackId,true);var clip=selectedReferenceClip(referenceRecord);if(!clip||!clip.domain){fail("Choose one available reference audio clip first.");}referenceClipId=clip.id;var request={sourcePath:clip.filePath,groups:referenceSettings.groups,bpm:referenceSettings.bpm||null},stems={};referenceStemLabels.forEach(function(label){var input=referenceStemInputs[label];if(input.trackId){var entry=input.record.clips.filter(function(c){return c.id===input.clipId;})[0];if(!entry||!entry.filePath||!entry.domain){fail("Choose an available clip for stem "+label+".");}stems[label]=entry.filePath;}});if(Object.keys(stems).length){request.stems=stems;request.stemTopDb=referenceSettings.stemTopDb;}if(referenceReuseEnabled){checkpreview();if(previewStale){fail("Read changed sources before source matching.");}request.templates=referenceTemplateContext().inputs;referenceMaterialTemplates=jsonCopy(request.templates);}ensureReferenceClient();referencePollCount=0;errorText="";referenceClient.start(request);}catch(e){report(e);}}
function referencepoll(){try{assertOperational();if(referenceClient){referenceClient.poll();}else{emit();}}catch(e){report(e);}}
function referencecancel(){try{disposeReferencePoll();referencePollCount=0;if(referenceClient){referenceClient.cancel();}else{emit();}}catch(e){report(e);}}
function isReferenceStructure(values){return !!values&&values.length>0&&values.every(function(s){return s.type==="REFERENCE";});}
function referenceRegions(){return sections.filter(function(s){return s.type==="REFERENCE"&&s.reference;}).map(function(s){return {id:s.id,label:s.label,startSeconds:s.reference.startSeconds,endSeconds:s.reference.endSeconds};});}
function referenceLayerSummary(){
    if(!referenceProfileCache){referenceLayerSummaryCache=null;return null;}if(referenceEditsDirty()||!isReferenceStructure(sections)||referenceAppliedSourceSha256!==referenceProfileCache.source.sha256){referenceLayerSummaryCache=null;return referenceActivityCache;}
    var regions=referenceRegions(),key=JSON.stringify(regions);if(!referenceLayerSummaryCache||referenceLayerSummaryCache.key!==key){try{referenceLayerSummaryCache={key:key,value:LoopWeaverReference.summarizeActivities(referenceProfileCache,regions)};}catch(e){referenceLayerSummaryCache={key:key,value:referenceActivityCache,error:"Saved reference intervals do not fit this audio. Apply the reviewed structure to replace them. "+String(e.message||e)};}}return referenceLayerSummaryCache.value;
}
function suggestedReferenceLayer(track,summary){
    summary=summary||referenceLayerSummary()||referenceActivityCache;
    if(referenceProfileCache&&referenceProfileCache.analysis.sourceReuse&&referenceProfileCache.analysis.sourceReuse.accepted===false){
        return {activityId:"none",threshold:0.5,reason:"Known source files did not match this reference. Kept normal Auto; structure remains an editable general estimate."};
    }
    if(referenceProfileCache&&referenceProfileCache.analysis.sourceReuse&&referenceProfileCache.analysis.sourceReuse.accepted===true){
        if(track.isMidi){return {activityId:"none",threshold:0.5,reason:"MIDI was not analyzed as raw audio. Kept normal Auto; choose a layer explicitly to follow an audio voice."};}
        var own=[],sources=referenceProfileCache.analysis.templateSources||[];
        track.clips.forEach(function(c){if(c.muted||typeof c.filePath!=="string"||!c.filePath){return;}var id=referenceTemplateIdentity(c.filePath);if(own.indexOf(id)<0){own.push(id);}});
        if(own.length===1&&sources.some(function(s){return s.id===own[0];})&&referenceProfileCache.activities.some(function(a){return a.id==="template-"+own[0];})){
            return {activityId:"template-"+own[0],threshold:0.5};
        }
        return {activityId:"none",threshold:0.5,reason:"This track has no single matching original file guide. Kept normal Auto; choose the required source activity explicitly."};
    }
    var streams=summary?summary.activities:[],preferred=track.role==="kick"||track.role==="drums"?["drums","percussive"]:track.role==="bass"?["bass","low-frequency"]:track.role==="harmony"||track.role==="lead"?["other","harmonic"]:[];
    for(var i=0;i<preferred.length;i++){
        var stream=streams.filter(function(a){return a.id===preferred[i];})[0];
        if(!stream){continue;}
        if(stream.kind==="source-template-estimate"&&model&&model.snapshot.tracks.some(function(t){return t.id===track.id&&t.isMidi;})){
            return {activityId:"none",threshold:0.5,reason:"MIDI was not analyzed as a raw audio template. Kept normal Auto; choose a layer explicitly to follow an audio voice."};
        }
        // Component power fractions are not instrument-presence evidence. An
        // automatic suggestion that turns this entire track off provides no
        // usable entry/exit guide. Keep normal Auto; explicit user mappings and
        // provided-stem silence remain authoritative and never pass this gate.
        if(stream.kind==="component-estimate"&&!stream.segments.some(function(s){return stream.peak>0&&s.mean>0&&s.mean/stream.peak+1e-12>=0.5;})){
            return {activityId:"none",threshold:0.5,reason:"No estimated section reaches the activity threshold. Kept normal Auto; review a manual mapping or provide a stem."};
        }
        return {activityId:preferred[i],threshold:0.5};
    }
    return {activityId:"none",threshold:0.5};
}
function referenceLayerRows(){
    if(!model){return [];}var summary=referenceLayerSummary(),streams=summary?summary.activities:[];
    return model.tracks.map(function(t){var key=String(t.id),choice=referenceLayerDraft[key]||referenceLayerAssignments[key]||suggestedReferenceLayer(t,summary),stream=streams.filter(function(a){return a.id===choice.activityId;})[0];
        var material=referenceMaterialRuntime.availability(t,referenceProfileCache,referenceMaterialTemplates),whole=choice.activityId==="source-clips";
        var regionIds=summary?summary.segments.map(function(s){return String(s.id);}):[];
        var materialEvidence=whole&&referenceMaterialApplied?referenceMaterialApplied.evidence.filter(function(e){return e.trackId===t.id&&regionIds.indexOf(String(e.sectionId))>=0;}):[];
        var active=whole?materialEvidence.filter(function(e){return e.decision==="on";}).length:stream?stream.segments.filter(function(s){return !(stream.kind==="source-template-estimate"&&s.knownCoverage<1)&&stream.peak>0&&s.mean>0&&s.mean/stream.peak+1e-12>=choice.threshold;}).length:0;
        var uncertain=stream&&stream.kind==="source-template-estimate"?stream.segments.filter(function(s){return s.knownCoverage<1;}).length:0;
        var total=summary?summary.segments.length:0,auto=whole?materialEvidence.filter(function(e){return e.decision==="auto";}).length:uncertain;
        if(referenceDurationPolicy==="strict"&&referenceDurationMother){total=referenceDurationMother.sections.length;var proposed=referenceDurationPreview&&referenceDurationPreview.plan,strictRow=proposed&&proposed.matrix.filter(function(r){return r.trackId===t.id;})[0];if(strictRow){active=strictRow.cells.filter(function(c){return c.on;}).length;}var uncertainMothers={},recipe=referenceDurationPreview&&referenceDurationPreview.recipe,slots=referenceDurationPreview&&referenceDurationPreview.slotMap||[];if(whole&&recipe){var unknownRegions={};recipe.evidence.forEach(function(e){if(e.trackId===t.id&&e.decision==="auto"){unknownRegions["$"+String(e.sectionId)]=true;}});slots.forEach(function(s){if(unknownRegions["$"+s.regionId]){uncertainMothers[s.motherId]=true;}});auto=Object.keys(uncertainMothers).length;}}
        return {trackId:t.id,index:t.index,name:t.name,activityId:choice.activityId,threshold:choice.threshold,kind:whole?"source-template-selection":stream?stream.kind:null,peak:stream?stream.peak:null,available:whole?material.available:choice.activityId==="none"||!!stream,materialAvailable:material.available,materialReason:material.reason,activeSections:active,autoSections:auto,totalSections:total,draft:Object.prototype.hasOwnProperty.call(referenceLayerDraft,key),suggestionReason:choice.reason||""};
    });
}
function referenceLayersDirty(){return !!model&&model.tracks.some(function(t){return Object.prototype.hasOwnProperty.call(referenceLayerDraft,String(t.id));});}
function referenceLayerNeedsApply(){
    if(referenceDurationPolicy==="strict"){return referenceLayersDirty()||!referenceDurationApplied||!durationBindingCurrent();}
    if(!model){return false;}if(referenceLayersDirty()){return true;}if(!isReferenceStructure(sections)){return false;}
    if(referenceMaterialHasIntent()&&!referenceMaterialReady()){return true;}
    return model.tracks.some(function(t){var preference=referenceLayerAssignments[String(t.id)];return preference&&preference.activityId!=="none"&&preference.activityId!=="source-clips"&&sections.some(function(s){return !!s.reference&&typeof (options.referenceCells||{})[String(t.id)+":"+String(s.id)]!=="boolean"&&(!preference.autoSections||preference.autoSections.indexOf(String(s.id))<0);});});
}
function referenceMaterialHasIntent(){return !!model&&model.tracks.some(function(t){var row=referenceLayerAssignments[String(t.id)];return row&&row.activityId==="source-clips";});}
function referenceMaterialReady(){return referenceMaterialHasIntent()&&referenceMaterialRuntime.current(referenceMaterialApplied,model,referenceDurationPolicy==="strict"?referenceProfileCache:currentReferenceGuide());}
function referenceMaterialWindows(){return referenceMaterialReady()?referenceMaterialRuntime.windows(referenceMaterialApplied,sections):{};}
var referenceDurationBoundContext="";
function durationSaveCells(){if(!referenceDurationMother){return null;}if(!model||!catalog.length||!referenceDurationApplied&&!referenceDurationCellsBound){return referenceDurationCells?jsonCopy(referenceDurationCells):null;}return {motherSignature:JSON.stringify(referenceDurationMother),bindings:workflowConfig().bindings.filter(function(b){return Object.keys(b.cells||{}).length>0;}).map(function(b){return {key:b.key,name:b.name,cells:jsonCopy(b.cells)};})};}
function durationRestoreCells(){referenceDurationCellsError="";referenceDurationCellsBound=false;if(!referenceDurationCells){return;}if(!referenceDurationMother||referenceDurationCells.motherSignature!==JSON.stringify(referenceDurationMother)){if(referenceDurationCells.bindings.length){referenceDurationCellsError="Stored strict manual cells belong to different mother boundaries; they were not silently remapped.";}return;}var bound=LWWorkflow.bind(referenceDurationCells.bindings,catalog);if(bound.warnings.length){referenceDurationCellsError=bound.warnings.join(" ");return;}referenceDurationCellsBound=true;overrides={};bound.matches.forEach(function(m){Object.keys(m.settings.cells).forEach(function(id){overrides[m.trackId+":"+id]=m.settings.cells[id];});});}
function durationRecordLayerChoices(rows){if(referenceDurationPolicy!=="strict"||!referenceDurationLegacy||!referenceDurationLegacy.author){return;}var author=referenceDurationLegacy.author;rows.forEach(function(r){var id=String(r.trackId),choice={activityId:r.activityId,threshold:r.threshold};var prior=author.assignments[id]||{activityId:"none",threshold:.5};if(prior.activityId===choice.activityId&&prior.threshold===choice.threshold){return;}author.material=null;if(r.activityId==="none"){author.assignments[id]=choice;delete author.layerDraft[id];Object.keys(author.referenceCells).forEach(function(k){if(k.indexOf(id+":")===0){delete author.referenceCells[k];}});}else{author.layerDraft[id]=choice;}});}
function durationModelScope(){return model?{sourceTrackIds:model.sourceTrackIds.slice(),tracks:model.tracks.map(function(t){return {id:t.id,role:t.role,roleSource:t.roleSource,isMidi:t.isMidi};}),excluded:excludedTrackIds.slice().sort(function(a,b){return a-b;}),referenceExcluded:referenceExcludedTrackIds.slice().sort(function(a,b){return a-b;}),sourceTiming:model.sourceTiming,kickAware:model.kickAware}:null;}
function durationContext(){return model&&referenceProfileCache&&referenceDurationMother?JSON.stringify([model.snapshot,durationModelScope(),referenceProfileCache,referenceDurationMother]):"";}
function durationSettingsSignature(){var names=["minutes","drops","breaks","shape","fullness","variant","kickFromStart","kickTrackId","sourceTiming","repeatTail","referenceTrackId","inputMode","sceneIndex","trackPolicies","manualTrackEnergy"],result={};names.forEach(function(k){if(Object.prototype.hasOwnProperty.call(options,k)){result[k]=options[k];}});result.sourceScope=durationModelScope();result.referenceLayers=referenceLayerAssignments;result.referenceLayerDraft=referenceLayerDraft;return JSON.stringify(result);}
function durationBindingCurrent(){var value=durationContext();return !!value&&value===referenceDurationBoundContext;}
function durationCaptureLegacy(){
    if(referenceDurationLegacy&&referenceDurationLegacy.author){return;}
    var saved=referenceDurationLegacy&&referenceDurationLegacy.saved;
    if(!saved){saved=JSON.parse(LWWorkflow.unpackState(getvalueof()));delete saved.referenceDuration;}
    referenceDurationLegacy={saved:jsonCopy(saved),author:{sourceSignature:LW.signature(model.snapshot),guardSignature:JSON.stringify(sourceGuards),settingsSignature:durationSettingsSignature(),plan:plan?jsonCopy(plan):null,edited:referenceEditedProfile?jsonCopy(referenceEditedProfile):null,editBaseline:referenceEditBaseline,editOrigins:jsonCopy(referenceEditOrigins),editHistory:jsonCopy(referenceEditHistory),editPreserve:referenceEditPreserveCells,sections:jsonCopy(sections),restoredStructure:jsonCopy(restoredStructure),customStructure:customStructure,overrides:jsonCopy(overrides),variants:jsonCopy(variants),locks:jsonCopy(locks),material:referenceMaterialApplied?jsonCopy(referenceMaterialApplied):null,assignments:jsonCopy(referenceLayerAssignments),layerDraft:jsonCopy(referenceLayerDraft),referenceCells:jsonCopy(options.referenceCells||{}),windows:jsonCopy(options.sourceWindowByCell||{}),sourceBlocks:jsonCopy(options.sourceBlockBySection||{}),lockedCells:jsonCopy(options.lockedCells||{}),windowKeys:jsonCopy(lockWindowKeys),sourceSha:referenceAppliedSourceSha256,manual:referenceAppliedManual,guide:referenceAppliedGuide?jsonCopy(referenceAppliedGuide):null,legacySeconds:plan?plan.actualMinutes*60:null}};
}
function durationCompute(rows,values){
    var settings=selectedOptions();settings.kickAware=!!(model&&model.kickAware);
    return referenceDurationRuntime.preview(model,referenceProfileCache,referenceDurationMother,rows||referenceLayerRows(),referenceMaterialTemplates,settings,values||overrides,{locks:locks,userWindows:explicitUserWindows(),legacySeconds:referenceDurationLegacy&&referenceDurationLegacy.author?referenceDurationLegacy.author.legacySeconds:null,cellsError:referenceDurationCellsError,cellsScope:referenceDurationApplied||referenceDurationCellsBound?"mother":"legacy",legacySections:referenceDurationLegacy&&referenceDurationLegacy.author?referenceDurationLegacy.author.sections:sections});
}
function durationFailure(candidate){var report=candidate.report,reason=report.constraints&&report.constraints[0];return new Error(reason?reason.reason+" "+reason.action:"Declare a mother and Apply a legal complete-source plan first.");}
function durationView(){
    var target=referenceProfileCache?referenceProfileCache.source.durationSeconds:referenceDurationMother?referenceDurationMother.durationSeconds:null;
    if(referenceDurationPolicy==="legacy"){
        if(target===null&&!isReferenceStructure(sections)){return null;}
        var actual=plan?plan.actualMinutes*60:null;
        return {policy:"legacy",status:"legacy",targetSeconds:target,actualSeconds:actual,deltaSeconds:target!==null&&actual!==null?actual-target:null,motherCount:referenceDurationMother?referenceDurationMother.sections.length:0,activityCount:referenceProfileCache?referenceProfileCache.segments.length:0,legacySeconds:actual,strictApplied:false,canDeclareMother:operational()&&!busy&&!referenceIsBusy()&&!!model&&!!referenceProfileCache&&!(manifest&&manifest.entries.length),canSelectPolicy:operational()&&!busy&&!referenceIsBusy()&&!!model&&!(manifest&&manifest.entries.length),constraints:referenceDurationMother?[]:[{code:"MOTHER_UNCONFIRMED",reason:"Analyzed regions do not establish a confirmed song structure.",action:"Review Structure and explicitly adopt a mother for strict duration."}],timeDomain:"source-seconds-comparison"};
    }
    var view=referenceDurationPreview?jsonCopy(referenceDurationPreview.report):{policy:"strict",status:referenceDurationMother?"needs-analysis":"needs-mother",targetSeconds:target,actualSeconds:null,deltaSeconds:null,motherCount:referenceDurationMother?referenceDurationMother.sections.length:0,activityCount:referenceProfileCache?referenceProfileCache.segments.length:0,constraints:[]};
    if(!referenceProfileCache){view.status=referenceDurationMother?"needs-analysis":"needs-mother";view.actualSeconds=null;view.deltaSeconds=null;}
    if(referenceEditsDirty()&&referenceProfileCache&&referenceDurationMother){var reviewed=HuaiDJReferenceDuration.declare(referenceProfileCache,currentReferenceGuide());if(JSON.stringify(reviewed)!==JSON.stringify(referenceDurationMother)){view.status="needs-mother";view.actualSeconds=null;view.deltaSeconds=null;view.constraints=[{code:"REDECLARE_EDITED_MOTHER",reason:"The source structure draft changed after mother adoption.",action:"Review and explicitly adopt the changed mother again."}];}}
    view.strictApplied=referenceDurationApplied&&durationBindingCurrent()&&!referenceLayersDirty()&&view.status==="ready";if(view.status==="ready"&&!view.strictApplied){view.status="needs-apply";}
    view.canDeclareMother=operational()&&!busy&&!referenceIsBusy()&&!!model&&!!referenceProfileCache&&!(manifest&&manifest.entries.length);view.canSelectPolicy=operational()&&!busy&&!referenceIsBusy()&&!!model&&!(manifest&&manifest.entries.length);view.timeDomain="source-seconds";return view;
}
function referencepolicy(value){try{
    guardIdle();if(!model){fail("Read sources before choosing a reference duration policy.");}if(manifest&&manifest.entries.length){fail("Clear this runtime's output before changing duration policy.");}value=String(value);if(["legacy","strict"].indexOf(value)<0){fail("Choose legacy extension or strict mother duration.");}if(value===referenceDurationPolicy){return;}
    if(value==="strict"){durationCaptureLegacy();durationRestoreCells();referenceDurationPolicy="strict";referenceDurationApplied=false;referenceDurationBoundContext="";referenceDurationPreview=null;plan=null;refreshPlan();}
    else{checkpreview();referenceDurationCells=durationSaveCells();referenceDurationPolicy="legacy";referenceDurationApplied=false;referenceDurationBoundContext="";referenceDurationPreview=null;var prior=referenceDurationLegacy&&referenceDurationLegacy.author;if(prior){sections=jsonCopy(prior.sections);restoredStructure=jsonCopy(prior.restoredStructure);customStructure=prior.customStructure;overrides=jsonCopy(prior.overrides);variants=jsonCopy(prior.variants);locks=jsonCopy(prior.locks);referenceMaterialApplied=prior.material?jsonCopy(prior.material):null;referenceLayerAssignments=jsonCopy(prior.assignments);referenceLayerDraft=jsonCopy(prior.layerDraft);options.referenceCells=jsonCopy(prior.referenceCells);options.sourceWindowByCell=jsonCopy(prior.windows);options.sourceBlockBySection=jsonCopy(prior.sourceBlocks);options.lockedCells=jsonCopy(prior.lockedCells);lockWindowKeys=jsonCopy(prior.windowKeys);referenceAppliedSourceSha256=prior.sourceSha;referenceAppliedManual=prior.manual;referenceAppliedGuide=prior.guide?jsonCopy(prior.guide):null;referenceEditedProfile=prior.edited?jsonCopy(prior.edited):null;referenceEditBaseline=prior.editBaseline;referenceEditOrigins=jsonCopy(prior.editOrigins);referenceEditHistory=jsonCopy(prior.editHistory);referenceEditPreserveCells=prior.editPreserve;}referenceDurationLegacy=null;if(prior&&prior.sourceSignature===LW.signature(model.snapshot)&&prior.guardSignature===JSON.stringify(sourceGuards)&&prior.settingsSignature===durationSettingsSignature()&&!previewStale){refreshPlan(prior.plan?jsonCopy(prior.plan):null);}else{plan=null;referenceMaterialApplied=null;previewStale=true;staleReason="Legacy author intent restored; source or settings changed. Click Read before Preview/Build.";status=staleReason;errorText="";emit();}}changedConfig();
}catch(e){report(e);}}
function referencemother(){try{
    guardIdle();assertReferenceAvailable();if(!model||!referenceProfileCache){fail("Read and analyze before declaring a mother.");}if(manifest&&manifest.entries.length){fail("Clear this runtime's output before declaring a mother.");}
    var next=HuaiDJReferenceDuration.declare(referenceProfileCache,currentReferenceGuide());if(referenceDurationPolicy!=="strict"){durationCaptureLegacy();}
    if(referenceDurationPolicy==="strict"){referenceDurationCells=durationSaveCells();}referenceDurationMother=next;durationRestoreCells();referenceDurationPolicy="strict";referenceDurationApplied=false;referenceDurationBoundContext="";referenceDurationPreview=null;plan=null;refreshPlan();changedConfig();
}catch(e){report(e);}}
function durationApply(){
    guardIdle();if(!model){fail("Read sources first.");}if(manifest&&manifest.entries.length){fail("Clear this run before strict Apply.");}assertReferenceAvailable();checkpreview();if(previewStale){fail("Read changed sources before strict Apply.");}
    if(!referenceClient||!referenceClient.getProfile()){fail("Analyze this reference before strict Apply.");}var rows=referenceLayerRows();if(!rows.every(function(r){return r.available;})){fail("A selected source/activity is unavailable; review the binding.");}
    if(referenceEditsDirty()&&referenceDurationMother&&JSON.stringify(HuaiDJReferenceDuration.declare(referenceProfileCache,currentReferenceGuide()))!==JSON.stringify(referenceDurationMother)){fail("Review the edited source structure and explicitly adopt the changed mother again.");}
    var candidate=durationCompute(rows,overrides);referenceDurationPreview=candidate;if(!candidate.plan){throw durationFailure(candidate);}
    referenceMaterialApplied=candidate.recipe;rows.forEach(function(r){referenceLayerAssignments[String(r.trackId)]={activityId:r.activityId,threshold:r.threshold};delete referenceLayerDraft[String(r.trackId)];});durationRecordLayerChoices(rows);referenceDurationApplied=true;referenceDurationBoundContext=durationContext();
    sections=jsonCopy(candidate.plan.sections.map(copySection));restoredStructure=jsonCopy(sections);customStructure=true;referenceAppliedSourceSha256=referenceProfileCache.source.sha256;referenceAppliedManual=!!referenceEditedProfile;referenceAppliedGuide=referenceEditedProfile?appliedReferenceGuide(currentReferenceGuide()):null;referenceEditBaseline=referenceGuideSignature(currentReferenceGuide());referenceEditHistory=[];referenceEditPreserveCells=true;variants={};refreshPlan(candidate.plan);changedConfig();
}
function referenceLayerAssignment(row,mapping,material){
    var result={activityId:row.activityId,threshold:row.threshold};
    var auto=row.activityId==="source-clips"&&material?material.evidence.filter(function(e){return e.trackId===row.trackId&&e.decision==="auto";}).map(function(e){return String(e.sectionId);}):mapping.evidence.filter(function(e){return String(e.trackId)===String(row.trackId)&&e.on===null;}).map(function(e){return String(e.sectionId);});
    if(auto.length){result.autoSections=auto;}return result;
}
function assertReferenceLayerEditable(){guardIdle();if(!model||!referenceProfileCache){fail("Analyze a reference and read your material before editing activity mappings.");}if(hasLocked()){fail("Unlock the arrangement before editing activity mappings.");}if(manifest&&manifest.entries.length){fail("Clear this runtime's output before editing activity mappings.");}}
function referencelayer(trackId,activityId,threshold){try{
    trackId=Number(trackId);
    if(activityId==="none"&&!referenceProfileCache&&model&&referenceLayerAssignments[String(trackId)]&&referenceLayerAssignments[String(trackId)].activityId==="source-clips"){
        guardIdle();assertMaterialTrack(trackId);if(hasLocked()||manifest&&manifest.entries.length){fail("Unlock and clear this runtime's output before releasing its pending source binding.");}
        if(typeof threshold!=="number"||!isFinite(threshold)||threshold<0||threshold>1){fail("Activity threshold must be from 0 to 1.");}
        referenceLayerAssignments[String(trackId)]={activityId:"none",threshold:threshold};delete referenceLayerDraft[String(trackId)];referenceMaterialApplied=null;durationRecordLayerChoices([{trackId:trackId,activityId:"none",threshold:threshold}]);variants={};plan=null;
        previewStale=true;staleReason="Whole-source following released. Click Read before building.";errorText="";status=staleReason;changedConfig();emit();return;
    }
    assertReferenceLayerEditable();trackId=Number(trackId);assertMaterialTrack(trackId);
    if(!model.tracks.some(function(t){return t.id===trackId;})){fail("Choose an included material track for the activity mapping.");}
    if(activityId==="source-clips"){var ready=referenceMaterialRuntime.availability(model.tracks.filter(function(t){return t.id===trackId;})[0],referenceProfileCache,referenceMaterialTemplates);if(!ready.available){fail(ready.reason);}}
    else if(activityId!=="none"&&!referenceActivityCache.activities.some(function(a){return a.id===activityId;})){fail("The chosen reference activity is unavailable.");}
    if(typeof threshold!=="number"||!isFinite(threshold)||threshold<0||threshold>1){fail("Activity threshold must be from 0 to 1.");}
    referenceLayerDraft[String(trackId)]={activityId:String(activityId),threshold:threshold};errorText="";status="Activity mapping changed. Apply the reference to update the preview, or discard the draft.";emit();
}catch(e){report(e);}}
function referencelayerdiscard(){try{guardIdle();referenceLayerDraft={};errorText="";status="Unapplied activity mapping changes discarded.";emit();}catch(e){report(e);}}
function referencelayersuggest(){try{assertReferenceLayerEditable();var summary=referenceLayerSummary(),fallback=0;model.tracks.forEach(function(t){var suggestion=suggestedReferenceLayer(t,summary);referenceLayerDraft[String(t.id)]=suggestion;if(suggestion.reason){fallback++;}});errorText="";status=fallback?"Kept normal Auto for "+fallback+" track(s) without a usable estimated entry/exit guide. Review mappings before Apply.":"Suggested activity mappings are ready to review and Apply.";emit();}catch(e){report(e);}}
function referenceapplylayers(){try{
    if(referenceDurationPolicy==="strict"){durationApply();return;}
    if(referenceRestoreError){fail(referenceRestoreError);}
    if(referenceEditsDirty()){fail("Apply or discard the pending reference structure edits before applying layers only.");}
    assertReferenceLayerEditable();assertReferenceAvailable();checkpreview();if(previewStale){fail("Read the changed material before applying activity mappings.");}
    var profile=referenceClient&&referenceClient.getProfile();if(!profile||referenceAppliedSourceSha256!==profile.source.sha256||!isReferenceStructure(sections)){fail("Apply this reference structure before updating its activity mappings.");}
    var regions=referenceRegions();if(!regions.length){fail("This structure has no original reference intervals to follow.");}
    var rows=referenceLayerRows();if(!rows.every(function(r){return r.available;})){fail("A selected activity is unavailable. Choose another activity or normal Auto.");}
    var mapping=LoopWeaverReference.mapLayers(profile,rows.filter(function(r){return r.activityId!=="none"&&r.activityId!=="source-clips";}).map(function(r){return {trackId:r.trackId,activityId:r.activityId,threshold:r.threshold};}),regions),settings=selectedOptions(sections);
    settings.sourceWindowByCell=jsonCopy(options.sourceWindowByCell||{});settings.referenceCells=mapping.cells;
    var nextMaterial=referenceMaterialRuntime.compile(model,currentReferenceGuide(),rows,referenceMaterialTemplates,settings);settings=referenceMaterialRuntime.merge(settings,nextMaterial,model,sections,currentReferenceGuide());
    var candidate=LW.makePlan(model,sections,selectedOverrides(),settings),nextCells=jsonCopy(options.referenceCells||{});
    rows.forEach(function(r){var prefix=String(r.trackId)+":";Object.keys(nextCells).forEach(function(k){if(k.indexOf(prefix)===0){delete nextCells[k];}});});Object.keys(mapping.cells).forEach(function(k){nextCells[k]=mapping.cells[k];});
    options.referenceCells=nextCells;referenceMaterialApplied=nextMaterial;rows.forEach(function(r){var key=String(r.trackId);if(r.activityId!=="none"||Object.prototype.hasOwnProperty.call(referenceLayerDraft,key)||referenceLayerAssignments[key]){referenceLayerAssignments[key]=referenceLayerAssignment(r,mapping,nextMaterial);}delete referenceLayerDraft[key];});variants={};refreshPlan(candidate);changedConfig();
}catch(e){report(e);}}
function referenceapply(){
    try{
        if(referenceDurationPolicy==="strict"){durationApply();return;}
        if(referenceRestoreError){fail(referenceRestoreError);}
        guardIdle();if(!model){fail("Read your source material before applying a reference.");}
        if(hasLocked()){fail("Unlock the arrangement before applying a new reference structure.");}
        if(manifest&&manifest.entries.length){fail("Clear this runtime's output before applying a new reference structure.");}
        assertReferenceAvailable();checkpreview();if(previewStale){fail("Source material changed. Click Read before applying the reference.");}
        var validated=referenceClient&&referenceClient.getProfile();if(!validated){fail("Analyze the selected reference again before applying its structure.");}var profile=currentReferenceGuide();
        var settings=selectedOptions();delete settings.currentPlan;delete settings.sourceBlockBySection;delete settings.sourceWindowByCell;delete settings.lockedCells;delete settings.energyArc;
        var spec={tempoBpm:profile.analysis.tempoBpm,segments:profile.segments.map(function(s){return {id:s.id,label:s.label,startSeconds:s.startSeconds,endSeconds:s.endSeconds,energy:s.energy};})};
        // No Live writes: commit only after the full candidate has passed core
        // complete-source, protection, duration and collision validation.
        var sameGuide=referenceAppliedSourceSha256===profile.source.sha256&&sections.length===spec.segments.length&&spec.segments.every(function(s){return sections.some(function(prior){var r=prior.reference;return String(prior.id)===String(s.id)&&prior.type==="REFERENCE"&&r&&r.tempoBpm===spec.tempoBpm&&r.startSeconds===s.startSeconds&&r.endSeconds===s.endSeconds;});});
        var rows=referenceLayerRows();if(!rows.every(function(r){return r.available;})){fail("A saved activity is unavailable in this analysis. Choose another activity or normal Auto.");}
        var mapping=LoopWeaverReference.mapLayers(profile,rows.filter(function(r){return r.activityId!=="none"&&r.activityId!=="source-clips";}).map(function(r){return {trackId:r.trackId,activityId:r.activityId,threshold:r.threshold};}));settings.referenceCells=mapping.cells;
        var nextOverrides=sameGuide?jsonCopy(overrides):{};
        if(referenceEditPreserveCells&&referenceAppliedSourceSha256===profile.source.sha256){nextOverrides={};Object.keys(overrides).forEach(function(k){var split=k.lastIndexOf(":"),track=k.slice(0,split),origin=k.slice(split+1);spec.segments.forEach(function(s){if(String(s.id)===origin||referenceEditOrigins[s.id]===origin){nextOverrides[track+":"+String(s.id)]=overrides[k];}});});}
        var nextAppliedGuide=referenceEditedProfile?appliedReferenceGuide(profile):null;
        if(!sameGuide&&options.sourceWindowByCell&&Object.keys(options.sourceWindowByCell).length){fail("Explicit source windows need the same reference guide. Release them deliberately before replacing the structure.");}
        settings.sourceWindowByCell=jsonCopy(options.sourceWindowByCell||{});
        var nextMaterial=referenceMaterialRuntime.compile(model,profile,rows,referenceMaterialTemplates,settings);
        settings=referenceMaterialRuntime.merge(settings,nextMaterial,model,spec.segments.map(function(s){return {id:s.id,type:"REFERENCE"};}),profile);
        var candidate=LW.makeReferenceSections(model,spec,settings,selectedOverrides(nextOverrides));
        var nextCells=sameGuide?jsonCopy(options.referenceCells||{}):{};
        rows.forEach(function(r){var prefix=String(r.trackId)+":";Object.keys(nextCells).forEach(function(k){if(k.indexOf(prefix)===0){delete nextCells[k];}});});
        Object.keys(mapping.cells).forEach(function(k){nextCells[k]=mapping.cells[k];});
        sections=candidate.sections;restoredStructure=jsonCopy(sections);customStructure=true;overrides=nextOverrides;variants={};clearPins();delete options.energyArc;referenceAppliedSourceSha256=profile.source.sha256;
        options.referenceCells=nextCells;referenceMaterialApplied=nextMaterial;rows.forEach(function(r){var key=String(r.trackId);if(r.activityId!=="none"||Object.prototype.hasOwnProperty.call(referenceLayerDraft,key)||referenceLayerAssignments[key]){referenceLayerAssignments[key]=referenceLayerAssignment(r,mapping,nextMaterial);}delete referenceLayerDraft[key];});
        referenceAppliedManual=!!referenceEditedProfile;referenceAppliedGuide=nextAppliedGuide;referenceRestoreCanReset=false;referenceEditBaseline=referenceGuideSignature(profile);referenceEditHistory=[];referenceEditPreserveCells=true;referenceEditOrigins={};profile.segments.forEach(function(s){referenceEditOrigins[s.id]=s.id;});
        refreshPlan(candidate.plan);changedConfig();
    }catch(e){report(e);}
}
function reference_response(name){
    var pending=referenceHttpPending;if(!pending||String(name)!==pending.responseName){return;}
    var response=null;try{var raw=pending.responseDictionary.stringify();if(typeof raw!=="string"||raw.length>2*1024*1024){throw new Error("Analyzer response is too large.");}response=JSON.parse(raw);
        // Bounded support evidence only. Never copy response bodies or profiles into diagnostics.
        referenceTransportObservation={rawCharacters:raw.length,keys:response&&typeof response==="object"?Object.keys(response).slice(0,32).map(function(k){return String(k).slice(0,64);}):[],
            statusType:typeof(response&&response.status),httpStatus:response&&typeof response.status==="number"&&isFinite(response.status)?response.status:null,
            urlMatches:!!response&&response.url===pending.url,urlType:typeof(response&&response.url),bodyType:typeof(response&&response.body)};
        if(!response||typeof response!=="object"){throw new Error("The local analyzer returned an invalid response.");}
        if(response.url!==pending.url||typeof response.status!=="number"||!isFinite(response.status)||response.status<100){throw new Error("The local analyzer connection failed.");}
        var body=response.body;if(typeof body==="string"){body=JSON.parse(body);}releaseReferenceRequest(pending,false);if(referenceClient){referenceClient.respond(pending.requestId,response.status,body);}
    }catch(e){releaseReferenceRequest(pending,true);if(referenceClient){referenceClient.fail(pending.requestId,String(e.message||e));}}
}
function hasLocked() { return Object.keys(locks.sections).length > 0 || Object.keys(locks.tracks).length > 0; }
function selectedOptions(targetSections) {
    var result=jsonCopy(options), policies=options.trackPolicies;
    if(result.sourceWindowByCell){Object.keys(lockWindowKeys).forEach(function(k){var split=k.lastIndexOf(":"),tid=k.slice(0,split),sid=k.slice(split+1);if(!locks.tracks[tid]&&!locks.sections[sid]){delete result.sourceWindowByCell[k];}});}
    var target=targetSections||sections,referenceMode=(!!targetSections||customStructure)&&target.length&&target.every(function(s){return s.type==="REFERENCE";});
    if(result.sourceWindowByCell&&model){var selectedTracks={},selectedSections={};model.tracks.forEach(function(t){selectedTracks[String(t.id)]=true;});target.forEach(function(s){selectedSections[String(s.id)]=true;});Object.keys(result.sourceWindowByCell).forEach(function(k){var split=k.lastIndexOf(":");if(!selectedTracks[k.slice(0,split)]||!selectedSections[k.slice(split+1)]){delete result.sourceWindowByCell[k];}});}
    if(referenceMode&&result.referenceCells&&typeof result.referenceCells==="object"&&!Array.isArray(result.referenceCells)){
        var available={},known={},sectionIds={};catalog.forEach(function(t){known[String(t.id)]=true;});if(model){model.tracks.forEach(function(t){available[String(t.id)]=true;});}target.forEach(function(s){sectionIds[String(s.id)]=true;});
        Object.keys(result.referenceCells).forEach(function(k){var split=k.lastIndexOf(":"),id=k.slice(0,split),sid=k.slice(split+1);if((known[id]&&!available[id])||!sectionIds[sid]){delete result.referenceCells[k];}});
    }else if(!referenceMode){delete result.referenceCells;}
    result.manualTrackEnergy={};
    // Catalog settings survive Use-off and unique rebinding. Only selected
    // sources enter the planner; retain malformed maps for core validation.
    var scopePolicies=policies && typeof policies==="object" && Object.prototype.toString.call(policies)!=="[object Array]";
    if(scopePolicies){result.trackPolicies={};}
    if(model){model.tracks.forEach(function(t){var id=String(t.id);
        if(scopePolicies && Object.prototype.hasOwnProperty.call(policies,id)){result.trackPolicies[id]=policies[id];}
        if(options.manualTrackEnergy[id]){result.manualTrackEnergy[id]=options.manualTrackEnergy[id];}
    });}
    if(tempMotif.required&&!tempMotifReading){motifAssert();result.motifContract=jsonCopy(tempMotif.contract);}
    if(referenceDurationPolicy!=="strict"&&referenceMaterialReady()&&referenceMode){result=referenceMaterialRuntime.merge(result,referenceMaterialApplied,model,target,currentReferenceGuide());result.kickAware=!!model.kickAware;}
    return result;
}
function selectedOverrides(values) {
    values=values || overrides;
    if(!values || typeof values!=="object" || Object.prototype.toString.call(values)==="[object Array]"){return values;}
    var available={}, known={}, result={};
    catalog.forEach(function(t){known[String(t.id)]=true;});
    if(model){model.tracks.forEach(function(t){available[String(t.id)]=true;});}
    Object.keys(values).forEach(function(key){var split=key.indexOf(":"), id=key.slice(0,split);
        // Keep known excluded-source intent for Use-on, but do not give it to
        // the current model. Unknown/malformed keys still reach core validation.
        if(split>0 && known[id] && !available[id]){return;}
        result[key]=values[key];
    });
    return result;
}
function clearPins(){delete options.currentPlan;delete options.sourceBlockBySection;delete options.lockedCells;if(options.sourceWindowByCell){Object.keys(lockWindowKeys).forEach(function(k){delete options.sourceWindowByCell[k];});if(!Object.keys(options.sourceWindowByCell).length){delete options.sourceWindowByCell;}}lockWindowKeys={};}
function explicitUserWindows(planning){var result={},tracks={},sectionIds={};if(planning&&model){model.tracks.forEach(function(t){tracks[String(t.id)]=true;});sections.forEach(function(s){sectionIds[String(s.id)]=true;});}Object.keys(options.sourceWindowByCell||{}).forEach(function(k){var split=k.lastIndexOf(":");if(!lockWindowKeys[k]&&(!planning||tracks[k.slice(0,split)]&&sectionIds[k.slice(split+1)])){result[k]=jsonCopy(options.sourceWindowByCell[k]);}});return result;}
function installPinnedWindows(windows,user){options.sourceWindowByCell=referenceMaterialRuntime.userWindowsAfterRegenerate(windows,user,locks);lockWindowKeys={};Object.keys(options.sourceWindowByCell).forEach(function(k){var split=k.lastIndexOf(":"),tid=k.slice(0,split),sid=k.slice(split+1);if(!Object.prototype.hasOwnProperty.call(user,k)&&(locks.tracks[tid]||locks.sections[sid])){lockWindowKeys[k]=true;}});}
function releaseInvalidMaterialLock(kind,id,value){
    var durationPending=referenceDurationPolicy==="strict"&&(!referenceDurationApplied||!durationBindingCurrent());
    if(Number(value)!==0||!locks[kind][String(id)]||!durationPending&&(!referenceMaterialHasIntent()||referenceMaterialReady()&&!referenceLayersDirty())){return false;}
    // Explicit revocation needs no valid recipe. Never derive new pins from a
    // baseline preview while saved whole-source intent is still unverified.
    delete locks[kind][String(id)];delete options.currentPlan;
    if(referenceDurationPolicy==="strict"&&referenceDurationLegacy){var old=referenceDurationLegacy.author;if(old){delete old.locks[kind][String(id)];function held(k){var split=k.lastIndexOf(":");return old.locks.tracks[k.slice(0,split)]||old.locks.sections[k.slice(split+1)];}Object.keys(old.lockedCells||{}).forEach(function(k){if(!held(k)){delete old.lockedCells[k];}});Object.keys(old.sourceBlocks||{}).forEach(function(k){if(!old.locks.sections[k]){delete old.sourceBlocks[k];}});Object.keys(old.windowKeys||{}).forEach(function(k){if(!held(k)){delete old.windows[k];delete old.windowKeys[k];}});}var savedWorkflow=referenceDurationLegacy.saved&&referenceDurationLegacy.saved.workflow;if(savedWorkflow){if(kind==="sections"){delete savedWorkflow.lockedSections[String(id)];}else{var track=catalog.filter(function(t){return String(t.id)===String(id);})[0];if(track){var fp=LWWorkflow.fingerprint(track);savedWorkflow.bindings.forEach(function(b){if(b.key===fp){b.locked=false;}});}}}}
    function retained(k){var split=k.lastIndexOf(":");return !!locks.tracks[k.slice(0,split)]||!!locks.sections[k.slice(split+1)];}
    Object.keys(options.lockedCells||{}).forEach(function(k){if(!retained(k)){delete options.lockedCells[k];}});
    Object.keys(options.sourceBlockBySection||{}).forEach(function(k){if(!locks.sections[k]){delete options.sourceBlockBySection[k];}});
    Object.keys(lockWindowKeys).forEach(function(k){if(!retained(k)){if(options.sourceWindowByCell){delete options.sourceWindowByCell[k];}delete lockWindowKeys[k];}});
    if(referenceDurationPolicy==="strict"){referenceDurationPreview=durationCompute();}
    errorText="";status="Lock released. The pending reference still needs fresh reviewed Apply before Build.";changedConfig();emit();return true;
}
function pinCurrentLocks(){
    if(!hasLocked()){clearPins();return;}
    var selected=selectedOptions();selected.currentPlan=jsonCopy(plan);delete selected.minutes;
    // Reuse core validation to derive pins from the current complete preview.
    // Changing a lock does not adopt regenerated durations or unlocked choices.
    var before=explicitUserWindows(),pinned=LW.regenerateUnlocked(model,sections,selectedOverrides(),selected,locks,referenceMaterialWindows(),explicitUserWindows(true)).options;
    options.sourceBlockBySection=pinned.sourceBlockBySection;
    options.lockedCells=pinned.lockedCells;installPinnedWindows(pinned.sourceWindowByCell,before);
}
function audioSourceKey(clip, path, tempo) {
    return JSON.stringify([identity ? identity.setId : 0, path, getNumber(clip,"warping"), getNumber(clip,"start_marker"), tempo]);
}
function midiPlaybackAnalysis(clip, info) {
    var span=info.end-info.start,looping=getNumber(clip,"looping"),start=getNumber(clip,"start_marker"),end=getNumber(clip,"end_marker");
    var loopStart=getNumber(clip,"loop_start"),loopEnd=getNumber(clip,"loop_end"),ranges=[],first,remaining,period,cycles,tail;
    if(!isFinite(span)||span<=EPS||(looping!==0&&looping!==1)||end<=start){return null;}
    if(looping){
        period=loopEnd-loopStart;
        // Unreadable/unsupported playback geometry must stay heuristic. A
        // start before loopStart is a one-time pickup; an in-loop start keeps
        // its first-pass phase before subsequent full loops begin at loopStart.
        if(period<=EPS||start>=loopEnd){return null;}
        first=Math.min(span,loopEnd-start);
        ranges.push({start:start,end:start+first,count:1});
        remaining=Math.max(0,span-first);cycles=Math.floor(remaining/period);tail=remaining-cycles*period;
        if(cycles>0){ranges.push({start:loopStart,end:loopEnd,count:cycles});}
        if(tail>0){ranges.push({start:loopStart,end:Math.min(loopEnd,loopStart+tail),count:1});}
    }else{
        first=Math.min(span,end-start);
        ranges.push({start:start,end:start+first,count:1});
    }
    // There are at most three ranges regardless of Arrangement/loop length.
    // Aggregate expected note occurrences and clipped durations without
    // materializing a repeated note list or changing any original MIDI data.
    var notes=noteData(clip.call("get_all_notes_extended")).notes,count=0,total=0,velocity=0,i,j,note,chance,weight,duration,range;
    for(i=0;i<notes.length;i++){
        note=notes[i];chance=typeof note.probability==="undefined"?1:note.probability;
        if(typeof chance!=="number"||!isFinite(chance)||chance<0||chance>1||note.duration<=0||note.velocity<0||note.velocity>127){return null;}
        if(note.mute||chance===0){continue;}
        for(j=0;j<ranges.length;j++){
            range=ranges[j];
            if(note.start_time<range.start||note.start_time>=range.end){continue;}
            weight=chance*range.count;duration=Math.min(note.duration,range.end-note.start_time);
            count+=weight;total+=duration*weight;velocity+=note.velocity*weight;
        }
    }
    if(!isFinite(count)||!isFinite(total)||!isFinite(velocity)){return null;}
    return {noteDensity:count/span,sustainRatio:Math.min(1,total/span),meanVelocity:count?velocity/count:0,method:"MIDI audible marker/loop note descriptors"};
}
function readAnalysis(clip, info, tempo) {
    try {
        if (getNumber(clip, "is_midi_clip")) {
            return midiPlaybackAnalysis(clip,info);
        }
        var cached=audioFeatures[String(info.id)];
        return cached && cached.sourceKey===audioSourceKey(clip,info.filePath,tempo) ? cached.descriptors : null;
    } catch(e) { return null; }
}
function eligibleScanOptions(fresh) {
    var included = [];
    for(var i=0;i<fresh.tracks.length;i++){
        var t=fresh.tracks[i];
        if(catalog.some(function(candidate){return candidate.id===t.id;}) && (!sourceTrackNumber || t.index===sourceTrackNumber-1) && !isSourceExcluded(t.id)){included.push(t.id);}
    }
    return {sourceTrackIds:included,protectedTrackIds:protectedReferenceIds(),sourceTiming:options.sourceTiming,kickAware:true,kickTrackId:options.kickTrackId};
}
function copyCatalogSettings() {
    if(!model){return;}
    for(var i=0;i<model.tracks.length;i++){
        var t=model.tracks[i];
        for(var j=0;j<catalog.length;j++){if(catalog[j].id===t.id){
            t.role=catalog[j].role;t.roleSource=catalog[j].roleSource;t.roleReason=catalog[j].roleReason;
            t._inferredSource=catalog[j]._inferredSource;t._inferredReason=catalog[j]._inferredReason;
        }}
    }
}
function rescanSelected() {
    if(!lastSnapshot){fail("Read source tracks first.");}
    assertReferenceAvailable();
    var selected=eligibleScanOptions(lastSnapshot);
    if(!selected.sourceTrackIds.length){model=null;plan=null;status="No sources selected. Enable Use on at least one track.";errorText="";emit();return false;}
    model=LW.scan(lastSnapshot,selected);copyCatalogSettings();
    if(!sections.length){sections=LW.makeSections(model,selectedOptions());}
    return true;
}
function workflowConfig() {
    if(restoreWorkflow && !catalog.length){
        var staged=jsonCopy(restoreWorkflow);staged.variant=variantName;staged.transitionMode=transitionMode;staged.history=history;
        return LWWorkflow.safeState(staged);
    }
    var bindings=catalog.map(function(t){var cells={};Object.keys(overrides).forEach(function(k){if(k.indexOf(String(t.id)+":")===0){cells[k.slice(String(t.id).length+1)]=overrides[k];}});
        var binding={name:t.name,key:LWWorkflow.fingerprint(t),role:t.roleSource==="manual"?t.role:"auto",policy:options.trackPolicies[String(t.id)]||"auto",
            use:!isSourceExcluded(t.id),energy:options.manualTrackEnergy[String(t.id)]||"auto",locked:locks.tracks[String(t.id)]===true,
            kick:String(t.id)===String(options.kickTrackId),cells:cells};
        if(referenceLayerAssignments[String(t.id)]){binding.referenceLayer=jsonCopy(referenceLayerAssignments[String(t.id)]);}
        if(isReferenceStructure(sections)){var referenceCells={},prefix=String(t.id)+":";Object.keys(options.referenceCells||{}).forEach(function(k){if(k.indexOf(prefix)===0&&sections.some(function(s){return String(s.id)===k.slice(prefix.length);})){referenceCells[k.slice(prefix.length)]=options.referenceCells[k];}});if(Object.keys(referenceCells).length){binding.referenceCells=referenceCells;}}
        return binding;});
    return LWWorkflow.safeState({version:1,variant:variantName,transitionMode:transitionMode,bindings:bindings,lockedSections:locks.sections,history:history});
}
function restoreBindings() {
    if(!restoreWorkflow){return;}
    var bound=LWWorkflow.bind(restoreWorkflow.bindings,catalog);restoreWarnings=bound.warnings;
    var kickMatches=bound.matches.filter(function(match){return match.settings.kick===true && match.settings.use!==false;});
    options.kickTrackId=kickMatches.length===1?kickMatches[0].trackId:0;
    if(restoreWorkflow.bindings.some(function(binding){return binding.kick===true;}) && kickMatches.length!==1){
        restoreWarnings.push("Saved Kick choice needs a unique included source match. Select the Kick track again.");
    }
    bound.matches.forEach(function(match){var b=match.settings,id=String(match.trackId);
        if(!b.use){excludedTrackIds.push(match.trackId);}options.trackPolicies[id]=b.policy;
        if(b.locked){locks.tracks[id]=true;}if(b.energy!=="auto"){options.manualTrackEnergy[id]=b.energy;}
        Object.keys(b.cells).forEach(function(sid){overrides[id+":"+sid]=b.cells[sid];});
        if(b.referenceLayer){referenceLayerAssignments[id]=jsonCopy(b.referenceLayer);}
        if(b.referenceCells){Object.keys(b.referenceCells).forEach(function(sid){options.referenceCells[id+":"+sid]=b.referenceCells[sid];});}
        catalog.forEach(function(t){if(t.id===match.trackId && b.role!=="auto"){t.role=b.role;t.roleSource="manual";t.roleReason="Restored after a unique complete source match.";}});
    });
    locks.sections=jsonCopy(restoreWorkflow.lockedSections);restoreWorkflow=null;
}
function recordRun() {
    if(!manifest){return;}
    var item=null;
    for(var i=0;i<history.length;i++){if(history[i].token===manifest.token){item=history[i];}}
    if(!item){item={token:manifest.token,createdAt:new Date().toISOString(),restored:false};history.push(item);}
    item.status=busy?jobKind:(phaseCode===6?"cancelled":manifest.entries.length?"available":"cleared");
    item.entries=manifest.entries.length;item.cleanupAvailable=manifest.entries.length>0;
    item.start=manifest.entries.length?Math.min.apply(null,manifest.entries.map(function(e){return e.start;})):item.start||0;
    item.end=manifest.entries.length?Math.max.apply(null,manifest.entries.map(function(e){return e.end;})):item.end||0;
    history=history.slice(-12);
}
function transitionReadAt(role, path) {
    if(["song","self","host","device","cursor"].indexOf(role)<0||typeof path!=="string"){throw Error("Invalid transition reader role");}
    var a=transitionApiRoles[role];if(!a){a=new LiveAPI(null);transitionApiRoles[role]=a;}
    a.path=path;if(!Number(a.id)){throw Error("Transition source path unavailable");}return a;
}
function transitionSourceDescriptor() {
    if(!identity){throw Error("Transition source unavailable");}
    var song=transitionReadAt("song","live_set"),device=transitionReadAt("self","this_device"),hostIndex=-1,deviceIndex=-1,i,j,host=null;
    if(Number(song.id)!==identity.setId||Number(device.id)!==identity.deviceId){throw Error("Transition source identity changed");}
    function count(a,key,max){var v=a.getcount(key);if(Array.isArray(v)&&v.length===1){v=v[0];}if(typeof v!=="number"||!isFinite(v)||v<0||v!==Math.floor(v)||v>max){throw Error("Unreadable transition source count");}return v;}
    var n=count(song,"tracks",4096);
    if(transitionHostIndex>=0&&transitionHostIndex<n){try{var cachedHost=transitionReadAt("host","live_set tracks "+transitionHostIndex);if(Number(cachedHost.id)===identity.hostTrackId){host=cachedHost;hostIndex=transitionHostIndex;}}catch(ignoreCachedHost){}}
    if(!host){for(i=0;i<n;i++){var t=transitionReadAt("cursor","live_set tracks "+i);if(Number(t.id)===identity.hostTrackId){host=transitionReadAt("host","live_set tracks "+i);hostIndex=i;break;}}}
    if(host&&Number(host.id)!==identity.hostTrackId){throw Error("Transition source host identity changed during search");}
    if(!host||host.type!=="Track"||getNumber(host,"has_midi_input")!==1||getNumber(host,"has_audio_input")!==0||getNumber(host,"is_foldable")||getNumber(host,"is_frozen")){throw Error("Transition source requires its direct regular MIDI host");}
    var hp=ids(host.get("canonical_parent")),dp=ids(device.get("canonical_parent"));
    if(hp.length!==1||hp[0]!==identity.setId||dp.length!==1||dp[0]!==identity.hostTrackId){throw Error("Transition source direct parent changed");}
    var dcount=count(host,"devices",128);
    if(transitionDeviceIndex>=0&&transitionDeviceIndex<dcount){try{if(Number(transitionReadAt("device","live_set tracks "+hostIndex+" devices "+transitionDeviceIndex).id)===identity.deviceId){deviceIndex=transitionDeviceIndex;}}catch(ignoreCachedDevice){}}
    if(deviceIndex<0){for(j=0;j<dcount;j++){var d=transitionReadAt("cursor","live_set tracks "+hostIndex+" devices "+j);if(Number(d.id)===identity.deviceId){deviceIndex=j;break;}}}
    var name=textValue(device.get("name")),klass=textValue(device.get("class_name")),hostName=textValue(host.get("name"));
    if(deviceIndex<0||klass!=="MxDeviceMidiEffect"||!name||name.length>128||!hostName||hostName.length>256||/[\x00-\x1f\x7f]/.test(name+hostName)){throw Error("Transition source metadata unavailable");}
    var directPath="live_set tracks "+hostIndex+" devices "+deviceIndex;
    if(Number(transitionReadAt("song","live_set").id)!==identity.setId||Number(transitionReadAt("host","live_set tracks "+hostIndex).id)!==identity.hostTrackId||Number(transitionReadAt("device",directPath).id)!==identity.deviceId){throw Error("Transition source canonical identity changed during read");}
    transitionHostIndex=hostIndex;transitionDeviceIndex=deviceIndex;
    return {path:directPath,deviceName:name,deviceClass:klass,hostName:hostName,hostMidi:true,hostAudio:false};
}
function publishTransition(requestNonce) {
    if(typeof messnamed!=="function"){return;}
    requestNonce=typeof requestNonce==="undefined"?"":requestNonce;
    if(typeof requestNonce!=="string"||requestNonce.length>128||(requestNonce&&!/^[A-Za-z0-9_.:-]+$/.test(requestNonce))){return;}
    var now=Date.now(),retained=[];
    // A reply is immutable throughout every eligible80ms request/deferred read.
    // Release only expired references; never rewrite/recycle a retained carrier.
    // Nonce deduplication expires with the same reference, not with this runtime.
    for(var slot=0;slot<transitionResponseSlots.length;slot++){if(transitionResponseSlots[slot].expiresAt>now){retained.push(transitionResponseSlots[slot]);}}
    transitionResponseSlots=retained;
    if(requestNonce){for(var seen=0;seen<retained.length;seen++){if(retained[seen].nonce===requestNonce){return;}}if(retained.length>=64){return;}}
    var source=transitionSourceCache,fresh=false,eligible=!!playbackPlan&&!!manifest&&typeof manifest.token==="string"&&!!manifest.token&&!busy&&operational()&&transitionMode!=="off";
    // Incomplete/off/progress packets need only revoke our cached publisher.
    // Fresh topology is required only for a complete publication or an explicit
    // request that has no cached source yet; idle UI emits never scan the Set.
    if(eligible||(requestNonce&&!source&&operational())){try{source=transitionSourceDescriptor();transitionSourceCache=source;fresh=true;}catch(ignore){source=transitionSourceCache;}}
    if(!source){return;}
    if(!transitionPublisherIdentity){transitionPublisherIdentity=new MaxString();var nativeName=String(transitionPublisherIdentity.name);if(!/^[A-Za-z0-9_.:-]{1,112}$/.test(nativeName)){return;}transitionPublisherToken="lwpub-"+nativeName;}
    if(!transitionPublisherToken){return;}
    var complete=eligible&&fresh,packet={schema:2,kind:"loopweaver.transition.plan/v2",version:"0.5.0",publisher:transitionPublisherToken,request:requestNonce,source:source,
        token:manifest?manifest.token:"",mode:transitionMode,complete:complete,sections:complete?playbackPlan.sections.map(function(s){return {id:s.id,type:s.type,start:s.start,end:s.end,bars:s.bars,enabled:s.enabled};}):[],
        tempo:model?model.snapshot.tempo:120,signatureNumerator:model?model.snapshot.signatureNumerator:4,signatureDenominator:model?model.snapshot.signatureDenominator:4};
    var raw=JSON.stringify(packet),carrier=null;if(raw.length>65536){return;}
    if(requestNonce){
        //500ms covers the actual80ms eligible reply window plus deferred margin.
        // After expiry, receiver deadline+nonce checks still own acceptance.
        carrier=new MaxString();carrier.set(raw);transitionResponseSlots.push({nonce:requestNonce,string:carrier,expiresAt:Date.now()+500});
    }else{if(!transitionString){transitionString=new MaxString();}carrier=transitionString;carrier.set(raw);}
    messnamed("loopweaver_transition_plan_v2","string",carrier.name);
}
function transitionrequest(nonce){if(typeof nonce==="string"&&nonce){publishTransition(nonce);}}
function reviewInfo() {
    if(!plan || !model){return {staleReason:staleReason,conflicts:[],warnings:restoreWarnings};}
    var beats=model.snapshot.signatureNumerator*4/model.snapshot.signatureDenominator;
    var sourceStart=typeof model.sourceMaterialStart==="number"?model.sourceMaterialStart:Math.min.apply(null,model.blocks.map(function(b){return b.start;}));
    var sourceEnd=typeof model.sourceMaterialEnd==="number"?model.sourceMaterialEnd:model.sourceEnd;
    return {sourceStartBar:1+sourceStart/beats,
        sourceEndBar:Math.ceil(sourceEnd/beats),outputStartBar:1+plan.start/beats,outputEndBar:Math.ceil(plan.end/beats),
        sourceTracks:model.tracks.length,clips:plan.copies.length,rulers:plan.rulers.length,actualSeconds:plan.actualMinutes*60,
        targetSeconds:plan.referenceTiming?(plan.referenceTiming.complete?plan.referenceTiming.idealTargetDurationSeconds:null):options.minutes*60,conflicts:[],warnings:plan.warnings.concat(restoreWarnings),staleReason:staleReason};
}

function canReadStagedConfig() { return !!pendingConfig && baseReady && contextKnown && contextActive && liveRuntime && deviceEnabled && !busy; }
function operational() { return baseReady && contextKnown && contextActive && liveRuntime && deviceEnabled && !pendingConfig; }
function assertOperational() {
    if (!baseReady || !contextKnown) { fail("The device is still initializing. Please wait."); }
    if (!deviceEnabled) { fail("The device is disabled. Arrangement actions are unavailable."); }
    if (!liveRuntime) { fail("Arrangement actions require the device runtime inside Live, outside the Max editor."); }
    if (!contextActive) { fail("This device context is inactive. Arrangement actions are blocked."); }
    if (pendingConfig) { fail("Saved settings are staged. Click Read to apply them and rebind the current sources."); }
}
function disposeJob() {
    var previous = job; job = null;
    if (previous) { previous.cancel(); if (typeof previous.freepeer === "function") { previous.freepeer(); } }
}
function changedConfig() { if (typeof notifyclients === "function") { notifyclients(); } }

function fail(message) { throw new Error(message); }
function textValue(value) {
    if (Object.prototype.toString.call(value) === "[object Array]") { return value.join(" "); }
    return String(value);
}
function numberValue(value) {
    if (Object.prototype.toString.call(value) === "[object Array]") {
        if (value.length !== 1) { fail("Live returned an invalid numeric property."); }
        value = value[0];
    }
    if (value === null || typeof value === "undefined" || String(value).replace(/\s/g, "") === "") { fail("Cannot read a numeric property from Live."); }
    var n = Number(value);
    if (!isFinite(n)) { fail("Live returned a non-finite number."); }
    return n;
}
function apiFor(idOrPath) {
    var a = new LiveAPI(null);
    if (typeof idOrPath === "number" || /^\d+$/.test(String(idOrPath))) {
        a.id = Number(idOrPath);
    } else { a.path = String(idOrPath); }
    if (!Number(a.id)) { fail("Live object is no longer available: " + idOrPath); }
    return a;
}
function ids(value) {
    var a = Object.prototype.toString.call(value) === "[object Array]" ? value : String(value).split(/\s+/);
    var out = [];
    for (var i = 0; i < a.length; i++) {
        if (String(a[i]) === "id" && i + 1 < a.length) {
            var n = Number(a[++i]);
            if (n > 0) { out.push(n); }
        }
    }
    return out;
}
function getNumber(a, property) { return numberValue(a.get(property)); }
function identityReadAt(role, ref) {
    if(["song","device","host"].indexOf(role)<0){fail("Invalid identity reader role");}
    var a=identityApiRoles[role];if(!a){a=new LiveAPI(null);identityApiRoles[role]=a;}
    if(typeof ref==="number"){a.id=ref;}else{a.path=String(ref);}
    if(!Number(a.id)){fail("Live identity is no longer available");}return a;
}
function currentIdentity() {
    var song = identityReadAt("song","live_set");
    var device = identityReadAt("device","this_device");
    var parentIds = ids(device.get("canonical_parent"));
    if (parentIds.length !== 1) { fail("Cannot identify the device track."); }
    var host = identityReadAt("host",parentIds[0]);
    if (host.type !== "Track" || !getNumber(host, "has_midi_input") || getNumber(host, "is_foldable")) {
        fail("Place LoopWeaver directly on an empty MIDI track, outside a rack.");
    }
    return {setId: Number(song.id), hostTrackId: Number(host.id), deviceId: Number(device.id)};
}
function assertIdentity() {
    var now = currentIdentity();
    if (!identity || now.setId !== identity.setId || now.hostTrackId !== identity.hostTrackId || now.deviceId !== identity.deviceId) {
        fail("The Set or device identity changed. Reload the device before writing.");
    }
    return now;
}
function clipInfo(clipId) {
    var c = apiFor(clipId);
    return {
        id: Number(c.id), name: textValue(c.get("name")),
        start: getNumber(c, "start_time"), end: getNumber(c, "end_time"),
        color: getNumber(c, "color"), muted: !!getNumber(c, "muted"),
        hasEnvelopes: !!getNumber(c, "has_envelopes")
    };
}
function readTrackClips(trackId) {
    var track = apiFor(trackId);
    var clipIds = ids(track.get("arrangement_clips"));
    var clips = [];
    for (var i = 0; i < clipIds.length; i++) { clips.push(clipInfo(clipIds[i])); }
    return clips;
}
function snapshot() {
    var who = assertIdentity();
    var song = apiFor(who.setId);
    var trackIds = ids(song.get("tracks"));
    var out = {
        setId: who.setId, hostTrackId: who.hostTrackId,
        tempo: getNumber(song, "tempo"),
        signatureNumerator: getNumber(song, "signature_numerator"),
        signatureDenominator: getNumber(song, "signature_denominator"), tracks: []
    };
    for (var i = 0; i < trackIds.length; i++) {
        var t = apiFor(trackIds[i]);
        out.tracks.push({
            id: Number(t.id), index: i, name: textValue(t.get("name")),
            color: getNumber(t, "color"), isGroup: !!getNumber(t, "is_foldable"),
            isFrozen: !!getNumber(t, "is_frozen"), isMidi: !!getNumber(t, "has_midi_input"),
            clips: readTrackClips(Number(t.id))
        });
        var record=out.tracks[out.tracks.length-1];
        for(var c=0;c<record.clips.length;c++){
            var source=record.clips[c];
            if(/^\[(?:LoopWeaver:|LW:)/.test(source.name) || record.id===who.hostTrackId){continue;}
            var clip=apiFor(source.id);
            if(!record.isMidi){try{source.filePath=textValue(clip.get("file_path"));}catch(ignore){}}
            source.analysis=readAnalysis(clip,source,out.tempo);
        }
    }
    referenceChoices=out.tracks.filter(function(t){return t.id!==who.hostTrackId&&!t.isGroup&&!t.isMidi;}).map(function(t){return {id:t.id,index:t.index,name:t.name,isFrozen:t.isFrozen};});
    return out;
}
function uiModel() {
    if (!model) { return null; }
    if(!model._uiEnergy){model._uiEnergy=LW.energyEstimate(model,model.fullBlockIndex,selectedOptions()).tracks;}
    var tracks = [], estimates=model._uiEnergy;
    for (var i = 0; i < model.tracks.length; i++) {
        var t = model.tracks[i];
        var estimate=estimates.filter(function(e){return String(e.trackId)===String(t.id);})[0];
        var score=estimate?estimate.intensity:0;
        tracks.push({id: t.id, index:t.index, name: t.name, color: t.color, role: t.role,
            inferredRole: t.inferredRole, roleSource: t.roleSource, roleReason: t.roleReason,
            energy:{score:score,label:score<0.3?"Low":score<0.55?"Medium":score<0.8?"High":"Peak",explanation:estimate?estimate.explanation:"No source analysis in this block."},
            policy: options.trackPolicies[String(t.id)] || "auto"});
    }
    return {tracks: tracks, blocks: model.blocks, phraseBeats: model.phraseBeats,
        sourceEnd: model.sourceEnd, startBeat: model.startBeat,sourceWindowBeats:model.sourceWindowBeats,
        sourceTiming:model.sourceTiming,effectiveSourceTiming:model.effectiveSourceTiming,timingEvidence:model.timingEvidence,
        sourceMaterialStart:model.sourceMaterialStart,sourceMaterialEnd:model.sourceMaterialEnd,arrangementEnd:model.arrangementEnd,
        fullBlockIndex: model.fullBlockIndex, sparseBlockIndex: model.sparseBlockIndex,
        warnings: model.warnings};
}
function emit() {
    recordRun();
    var shownPhase = errorText ? 7 : !baseReady || !contextKnown ? 0 : !deviceEnabled ? 8 : !contextActive || !liveRuntime ? 9 : phaseCode;
    var state = {version: VERSION, status: status, error: errorText, busy: busy,
        progress: progress, model: uiModel(), options: options, sections: sections, customStructure: customStructure,
        motifBinding:motifState(), plan: plan, participationChanges: participationChanges, canClear: !!(manifest && manifest.entries.length),
        canPlay: !!playbackPlan, sessionPreview: sessionPreview,
        retained: clearRetained.length, ready: operational(), canReadStagedConfig:canReadStagedConfig(), enabled: deviceEnabled,
        previewMode: !contextActive || !liveRuntime, contextActive: contextActive,
        contextKnown: contextKnown, liveRuntime: liveRuntime,
        phase: shownPhase, sourceTrackNumber: sourceTrackNumber,
        reference:referenceRecord,referenceTracks:referenceChoices,referenceStems:referenceStemState(),referenceInputsUnresolved:referenceUnresolved(),referenceAnalysis:referenceView(),durationBlocked:referenceDurationPolicy==="strict"&&(!referenceDurationApplied||!durationBindingCurrent()||!referenceDurationPreview||referenceDurationPreview.report.status!=="ready"||referenceLayersDirty()||referenceEditsDirty()),
        catalog:catalog.map(function(t){return {id:t.id,index:t.index,name:t.name,role:t.role,inferredRole:t.inferredRole,
            roleSource:t.roleSource,roleReason:t.roleReason,isReference:isReferenceTrack(t.id),referenceRole:referenceRole(t.id),use:!isSourceExcluded(t.id),
            policy:options.trackPolicies[String(t.id)]||"auto",manualEnergy:options.manualTrackEnergy[String(t.id)]||"auto"};}),
        excludedTrackIds:excludedTrackIds,locks:locks,variant:variantName,previewStale:previewStale,
        review:reviewInfo(),history:history,transitionMode:transitionMode,restoreWarnings:restoreWarnings};
    // Max symbols truncate at 32767 bytes. Reuse a named MaxString instead of
    // interning each JSON update; v8ui reads the original text with get().
    if (!uiString) { uiString = new MaxString(); }
    uiString.set(JSON.stringify(state));
    outlet(0, "string", uiString.name);
    outlet(2, "phase", shownPhase);
    outlet(2, "written", manifest ? manifest.entries.length : 0);
    var imported = 0;
    if (manifest) { for (var e = 0; e < manifest.entries.length; e++) { if (manifest.entries[e].kind === "import") { imported++; } } }
    var plannedCount = busy && jobKind === "import" ? queue.length : plan ? plan.copies.length + plan.rulers.length + imported : manifest ? manifest.entries.length : 0;
    outlet(2, "planned", plannedCount);
    outlet(2, "sources", model ? model.tracks.length : 0);
    outlet(2, "progress", progress);
    outlet(2, "opt_minutes", options.minutes);
    outlet(2, "opt_drops", options.drops);
    outlet(2, "opt_breaks", options.breaks);
    outlet(2, "opt_kickFromStart", options.kickFromStart ? 1 : 0);
    outlet(2, "opt_sourceTrack", sourceTrackNumber);
    publishTransition();
}
function report(message) {
    errorText = String(message && message.message ? message.message : message);
    status = "Stopped. " + errorText;
    outlet(1, "error", errorText);
    emit();
}
function guardIdle(requireReady) {
    if (busy) { fail("A job is running. Cancel it or wait for completion."); }
    if(referenceIsBusy()){fail("Reference analysis is running. Cancel it or wait for completion.");}
    if (requireReady !== false) { assertOperational(); }
}
function stopRequired() {
    assertOperational();
    var song = apiFor(identity.setId);
    if (getNumber(song, "is_playing") || getNumber(song, "record_mode")) {
        fail("Stop playback and turn off Arrangement Record before writing.");
    }
}
function participationDiff(previous, next, action) {
    if (!previous || !next || !Array.isArray(previous.matrix) || !Array.isArray(next.matrix)) { return null; }
    var before = {}, after = {}, oldSections = {}, newSections = {}, changes = [], totalBefore = 0, common = 0;
    function text(value, limit) { value=String(value===undefined?"":value);return value.length>limit?value.slice(0,limit-1)+"…":value; }
    function sectionRows(value, target) { (value.sections||[]).forEach(function(s,i){target["$"+String(s.id)]={name:text(s.label||s.type||"Section",80),number:i+1,block:typeof s.sourceBlockIndex==="number"?s.sourceBlockIndex:null};}); }
    sectionRows(previous,oldSections);sectionRows(next,newSections);
    previous.matrix.forEach(function(row){(row.cells||[]).forEach(function(cell){before["$"+String(row.trackId)+":"+String(cell.sectionId)]={row:row,cell:cell};totalBefore++;});});
    var directCount=0,onCount=0,offCount=0,added=0;
    next.matrix.forEach(function(row,trackOrder){(row.cells||[]).forEach(function(cell){
        var key="$"+String(row.trackId)+":"+String(cell.sectionId),old=before[key];after[key]=true;
        if(!old){added++;return;}common++;
        if(!!old.cell.on===!!cell.on){return;}
        var direct=!!action&&String(action.trackId)===String(row.trackId)&&(action.sectionId===undefined||String(action.sectionId)===String(cell.sectionId));
        if(action&&action.trackId===undefined&&action.sectionId!==undefined){direct=String(action.sectionId)===String(cell.sectionId);}
        var section=newSections["$"+String(cell.sectionId)]||{name:"Section",number:0,block:null},oldSection=oldSections["$"+String(cell.sectionId)]||{block:null};
        var sourceTrack=model&&model.tracks.filter(function(t){return String(t.id)===String(row.trackId);})[0];
        changes.push({trackId:row.trackId,trackName:text(row.name||old.row.name||"Track",120),trackNumber:sourceTrack&&typeof sourceTrack.index==="number"?sourceTrack.index+1:trackOrder+1,
            sectionId:cell.sectionId,sectionName:section.name,sectionNumber:section.number,before:!!old.cell.on,after:!!cell.on,direct:direct,
            sourceBlockBefore:oldSection.block,sourceBlockAfter:section.block,reason:text(cell.reason||"The committed preview changed this track's participation.",512),trackOrder:trackOrder});
        if(direct){directCount++;}if(cell.on){onCount++;}else{offCount++;}
    });});
    changes.sort(function(a,b){return (a.direct===b.direct?0:a.direct?-1:1)||a.sectionNumber-b.sectionNumber||a.trackOrder-b.trackOrder;});
    var kept=changes.slice(0,128);kept.forEach(function(row){delete row.trackOrder;});
    return {action:{kind:text(action&&action.kind||"preview",32),trackId:action&&action.trackId,sectionId:action&&action.sectionId,value:action&&typeof action.value!=="object"?text(action.value,32):undefined},
        total:changes.length,directCount:directCount,secondaryCount:changes.length-directCount,onCount:onCount,offCount:offCount,
        addedCells:added,removedCells:totalBefore-common,entries:kept,omitted:changes.length-kept.length};
}
function refreshPlan(preparedPlan, action, plannerOptions) {
    if(tempMotif.required&&!tempMotifReading){motifAssert();}
    if (!model) { fail("Click Read to scan the existing Arrangement first."); }
    if(referenceDurationPolicy==="strict"){
        durationCaptureLegacy();if(!referenceDurationApplied&&!referenceDurationPreview){durationRestoreCells();}var exact=preparedPlan?referenceDurationPreview:durationCompute();if(preparedPlan){exact.plan=preparedPlan;}referenceDurationPreview=exact;
        if(!exact.plan||!referenceDurationApplied||referenceLayersDirty()){
            plan=null;status=!exact.plan?String((exact.report.constraints[0]||{}).reason||"Read, analyze and declare a mother."):"Strict mother proposal is ready. Apply the explicitly declared structure before Build.";errorText="";emit();return;
        }
        preparedPlan=exact.plan;sections=preparedPlan.sections.map(copySection);restoredStructure=jsonCopy(sections);
    }
    var candidate=preparedPlan || LW.makePlan(model, sections, selectedOverrides(), plannerOptions||selectedOptions());
    var energy=LW.energyEstimate(model,model.fullBlockIndex,selectedOptions()).tracks;
    candidate.profile=LW.algorithmProfile();
    var feedback=action?participationDiff(plan,candidate,action):null;
    plan=candidate;model._uiEnergy=energy;participationChanges=feedback;
    variants[variantName]={sections:jsonCopy(sections),overrides:jsonCopy(overrides),plan:jsonCopy(plan)};
    previewStale=false;staleReason="";
    phaseCode = 2;
    status = "Preview: " + Number(plan.totalBars.toFixed(3)) + " bars / " + plan.actualMinutes.toFixed(2) + " min / " + plan.copies.length + " clip copies.";
    errorText = "";
    emit();
}
function init() {
    var durationRemember=pendingConfig?HuaiDJReferenceDuration.configuration(pendingConfig.referenceDuration):HuaiDJReferenceDuration.configuration({version:1,policy:referenceDurationPolicy,mother:referenceDurationMother,cells:referenceDurationPolicy==="strict"?durationSaveCells():referenceDurationCells}),durationSaved=pendingConfig?jsonCopy(pendingConfig):referenceDurationLegacy&&referenceDurationLegacy.saved?jsonCopy(referenceDurationLegacy.saved):null;if(durationSaved){delete durationSaved.referenceDuration;}referenceDurationPolicy=durationRemember.policy;referenceDurationMother=durationRemember.mother;referenceDurationCells=durationRemember.cells;referenceDurationCellsError="";referenceDurationCellsBound=false;referenceDurationApplied=false;referenceDurationPreview=null;referenceDurationBoundContext="";referenceDurationLegacy=durationSaved?{saved:durationSaved,author:null}:null;
    motifInvalidate("Device initialized/reloaded.");tempReadAvailable=false;
    // The right outlet reports whether THIS context is active. In Live it is 1
    // when the editor preview is off. Retain same-instance observations received
    // before the init bang; getstate only resends enabled on the tested runtime.
    var previousIdentity = identity,rememberedReferenceInputs=pendingConfig?(pendingConfig.referenceInputs||null):(referenceInputsKnown?referenceInputsConfig():null);resetReferenceAnalysis(true);
    // A new init is a binding epoch. Dropping JS refs is not a native destructor.
    identityApiRoles={};transitionApiRoles={};transitionHostIndex=-1;transitionDeviceIndex=-1;
    baseReady = false;
    if (busy) { cancel(); } else { disposeJob(); }
    busy = false; queue = []; cursor = 0; progress = 0;
    model = null; plan = null; overrides = {}; participationChanges = null;
    recordRun();history=LWWorkflow.safeHistory(history);manifest=null;catalog=[];lastSnapshot=null;sourceGuards={};variants={};importSelection=null;
    excludedTrackIds=[];locks={sections:{},tracks:{}};options.manualTrackEnergy={};
    previewStale=false;staleReason="";audioGeneration++;audioReadQueue=[];audioFeatures={};
    sessionPreview = null; playbackPlan = null; options.trackPolicies = {};options.referenceCells={};referenceLayerAssignments={};
    sourceTrackNumber = 0; options.referenceTrackId=0;referenceRecord=null;referenceExcludedTrackIds=[];
    referenceStemInputs={};referenceStemLabels.forEach(function(label){referenceStemInputs[label]={trackId:0,clipId:0,record:null};});referenceInputMetadata={reference:null,stems:{}};referenceInputErrors={};referenceInputsKnown=false;referenceMainCleared=false;
    if(rememberedReferenceInputs){referenceInputsKnown=true;referenceInputMetadata={reference:jsonCopy(rememberedReferenceInputs.reference),stems:jsonCopy(rememberedReferenceInputs.stems)};referenceSettings.stemTopDb=rememberedReferenceInputs.stemTopDb;referenceMainCleared=rememberedReferenceInputs.mainCleared===true;}
    outlet(2, "reset_actions");
    try {
        identity = currentIdentity();
        if (previousIdentity && (previousIdentity.setId !== identity.setId ||
            previousIdentity.hostTrackId !== identity.hostTrackId || previousIdentity.deviceId !== identity.deviceId)) {
            contextKnown = false; contextActive = false;
        }
        liveRuntime = typeof max !== "undefined" && max.isplugin === 1 && max.isruntime === 1;
        deviceEnabled = !!getNumber(apiFor(identity.deviceId), "is_active");
        if (pendingConfig) {
            options.minutes = pendingConfig.options.minutes;
            options.drops = pendingConfig.options.drops;
            options.breaks = pendingConfig.options.breaks;
            options.kickFromStart = pendingConfig.options.kickFromStart;
            options.shape = pendingConfig.options.shape;
            options.fullness = pendingConfig.options.fullness;
            options.inputMode = pendingConfig.options.inputMode;
            options.sceneIndex = pendingConfig.options.sceneIndex;
            options.sourceTiming = pendingConfig.options.sourceTiming;
            options.repeatTail = pendingConfig.options.repeatTail;
            options.viewMode = pendingConfig.options.viewMode;options.helpLanguage=pendingConfig.options.helpLanguage||"auto";options.uiTheme=pendingConfig.options.uiTheme||"night";
            customStructure = pendingConfig.customStructure;
            restoredStructure = pendingConfig.sections;
            referenceAppliedSourceSha256=pendingConfig.referenceSourceSha256||null;
            referenceAppliedManual=pendingConfig.referenceManualGuide===true;
            referenceAppliedGuide=pendingConfig.referenceAppliedGuide?jsonCopy(pendingConfig.referenceAppliedGuide):null;
            if(pendingConfig.workflow){restoreWorkflow=pendingConfig.workflow;history=LWWorkflow.safeHistory(restoreWorkflow.history);
                variantName=restoreWorkflow.variant;options.variant=variantName;transitionMode=restoreWorkflow.transitionMode;}
            pendingConfig = null;
        }
        options.kickTrackId = 0;
        sections = customStructure && restoredStructure ? JSON.parse(JSON.stringify(restoredStructure)) : [];
        baseReady = true; phaseCode = 1;
        status = "Ready. Click Read to scan the Arrangement.";
        errorText = "";
        outlet(2, "query_state");
        emit();
    } catch (e) { report(e); }
}
function enabled(value) {
    deviceEnabled = Number(value) !== 0;
    if(!deviceEnabled){resetReferenceAnalysis(false);}
    if (!deviceEnabled && busy) { cancel(); }
    if (!deviceEnabled) { status = "Device disabled. Further actions have stopped."; }
    else if (operational()) { status = "Device enabled. Click Read or Preview to continue."; }
    emit();
}
function contextstate(value) {
    var number = typeof value === "number" ? value : NaN;
    contextKnown = (number === 0 || number === 1);
    contextActive = contextKnown && number === 1;
    if(!contextActive){resetReferenceAnalysis(false);}
    if (!contextActive && busy) { cancel(); }
    if (!contextActive) { status = "This device context is inactive. Arrangement writes are blocked."; }
    else if (operational()) { status = "Ready. Click Read; loading never starts generation."; }
    emit();
}
// Legacy selector compatibility; its value has current-context semantics.
function previewmode(value) { contextstate(value); }
function action(name, value) {
    if (Number(value) !== 1) { return; }
    outlet(2, "reset_actions");
    if (name === "read" && canReadStagedConfig()) { scan(); return; }
    // Restored controls and construction-time output never grant write intent.
    if (!operational()) { return; }
    if (name === "read") { scan(); }
    else if (name === "preview") { preview(); }
    else if (name === "build") { build(); }
    else if (name === "cancel") { cancel(); }
    else if (name === "clear") { clear(); }
    else if (name === "importscene") { importscene(); }
    else if (name === "playstart") { playfrom(-1); }
    else if (name === "playsection") { playfrom(0); }
    else if (name === "stop") { stopplayback(); }
    else { report("Unknown action: " + name); }
}
function sourcescope(value) {
    try {
        var number = Number(value);
        if (!isFinite(number) || number !== Math.floor(number) || number < 0 || number > 1024) { fail("Source Track must be 0 (all) or a current one-based track number."); }
        if (!baseReady) { sourceTrackNumber = 0; return; }
        guardIdle();
        if(number && (protectedReferenceIds().length||referenceNeedsSelection())){assertReferenceAvailable();assertMaterialTrack(ids(apiFor(identity.setId).get("tracks"))[number-1]);}
        if (sourceTrackNumber !== number) {
            if(hasLocked()){fail("Unlock the arrangement before changing the source scope.");}
            sourceTrackNumber = number; model = null; plan = null; overrides = {};
            status = number ? "Source track " + number + " selected. Click Read." : "All eligible source tracks selected. Click Read.";
            phaseCode = 1; errorText = "";
        }
        emit();
    } catch (e) { report(e); }
}
function sessionSourceSignature(item) {
    var slot = apiFor(item.slotId), clipIds = ids(slot.get("clip"));
    if (!getNumber(slot, "has_clip") || clipIds.length !== 1 || clipIds[0] !== item.sourceId) {
        fail("The Session source changed. Read the scene again.");
    }
    var c = apiFor(item.sourceId);
    var readable = contentGuard(item.sourceId);
    if (typeof readable.fingerprint !== "string") { fail("Cannot snapshot the readable contents of a Session source. Import is blocked."); }
    return canonical({id: item.sourceId, name: textValue(c.get("name")), length: item.nativeExtent ? null : getNumber(c, "length"),
        looping: getNumber(c, "looping"), loop_start: getNumber(c, "loop_start"), loop_end: getNumber(c, "loop_end"),
        start_marker: getNumber(c, "start_marker"), end_marker: getNumber(c, "end_marker"),
        color: getNumber(c, "color"), muted: getNumber(c, "muted"), hasEnvelopes: getNumber(c, "has_envelopes"),
        readableContent: readable});
}
function inspectScene() {
    assertReferenceAvailable();
    var who = assertIdentity(), song = apiFor(who.setId), sceneIds = ids(song.get("scenes"));
    if (options.sceneIndex < 0 || options.sceneIndex >= sceneIds.length) { fail("The selected Session scene no longer exists."); }
    var trackIds = ids(song.get("tracks")), tracks = [], conflicts = [], longest = 0;
    for (var i = 0; i < trackIds.length; i++) {
        if (sourceTrackNumber && i !== sourceTrackNumber - 1) { continue; }
        var t = apiFor(trackIds[i]);
        if (trackIds[i] === who.hostTrackId || isReferenceTrack(trackIds[i]) || getNumber(t, "is_foldable") || getNumber(t, "is_frozen")) { continue; }
        var slotIds = ids(t.get("clip_slots"));
        if (options.sceneIndex >= slotIds.length) { continue; }
        var slot = apiFor(slotIds[options.sceneIndex]);
        if (!getNumber(slot, "has_clip")) { continue; }
        var clipIds = ids(slot.get("clip"));
        if (clipIds.length !== 1) { fail("Cannot identify a Session source clip."); }
        var c = apiFor(clipIds[0]), length;
        var nativeExtent = !getNumber(c, "is_midi_clip") && !getNumber(c, "warping");
        if (nativeExtent) {
            // Unwarped Clip.length is not a beat contract. This estimate is
            // display-only; an ENTIRELY empty target is required before copy.
            length = (getNumber(c, "loop_end") - getNumber(c, "loop_start")) * getNumber(song, "tempo") / 60;
        } else { length = getNumber(c, "length"); }
        if (!isFinite(length) || length <= EPS) { fail("The Session source has an invalid length."); }
        if (getNumber(c, "muted")) { continue; }
        var item = {id: trackIds[i], trackId: trackIds[i], index: i, name: textValue(t.get("name")),
            sourceId: clipIds[0], slotId: slotIds[options.sceneIndex], clipName: textValue(c.get("name")),
            lengthBeats: length, nativeExtent:nativeExtent, estimatedLength:nativeExtent,
            color: getNumber(c, "color"), hasEnvelopes: !!getNumber(c, "has_envelopes"),
            isMidi:!!getNumber(c,"is_midi_clip"),use:!isSourceExcluded(trackIds[i])};
        if(!item.isMidi){item.filePath=textValue(c.get("file_path"));}
        item.sourceSignature = sessionSourceSignature(item);
        var existing = readTrackClips(item.trackId);
        if (item.use && nativeExtent && existing.length) { conflicts.push(item.name + ": unwarped audio requires an entirely empty Arrangement track so its native duration can be measured safely."); }
        for (var j = 0; j < existing.length; j++) {
            if (item.use && overlaps(existing[j], {start:0,end:length})) { conflicts.push(item.name + ": bar 1 is occupied by '" + existing[j].name + "'."); }
        }
        tracks.push(item);if(item.use){longest = Math.max(longest, length);}
    }
    return {sceneIndex: options.sceneIndex, sceneName: textValue(apiFor(sceneIds[options.sceneIndex]).get("name")),
        clipCount: tracks.filter(function(t){return t.use;}).length, lengthBeats: longest, tracks: tracks, conflicts: conflicts,
        canImport: tracks.some(function(t){return t.use;}) && conflicts.length === 0};
}
// Explicit convenience action only; never automatically adopts the first track.
function referencefirst(){
    try{
        referenceInputChange();
        var who=assertIdentity(),tracks=ids(apiFor(who.setId).get("tracks"));
        if(!tracks.length){fail("First reference track is unavailable.");}
        var record=readReferenceTrack(tracks[0],true);
        if(record.clips.length!==1||record.clips[0].muted||!record.clips[0].filePath||typeof record.clips[0].domain!=="string"){fail("First reference track must contain exactly one unmuted readable Arrangement audio clip; choose it explicitly in Reference Inputs otherwise.");}
        motifInvalidate("Reference selection changed; Read and bind again.");
        selectReferenceTrack(tracks[0]);
    }catch(e){report(e);}
}
function readscene() {
    motifInvalidate("Session read requires importing then Read Arrangement and binding again.");tempReadAvailable=false;
    try {
        guardIdle();
        if(!refreshReferenceInputs(true)){fail("Resolve reference/stem inputs: "+referenceUnresolved().map(function(r){return r.name+": "+r.reason;}).join("; "));}
        sessionPreview = inspectScene(); model = null; plan = null;
        catalog=sessionPreview.tracks.map(function(t){return {id:t.id,index:t.index,name:t.name,isMidi:t.isMidi,
            role:"other",inferredRole:"other",roleSource:"none",roleReason:"Import the scene before assigning roles.",
            clips:[{name:t.clipName,start:0,end:t.lengthBeats,filePath:t.filePath||""}]};});
        if(restoreWorkflow){restoreBindings();sessionPreview=inspectScene();}
        errorText = ""; phaseCode = 1;
        status = "Scene " + (sessionPreview.sceneIndex + 1) + ": " + sessionPreview.clipCount + " source clips. " +
            (sessionPreview.canImport ? "Import scene copies them to bar 1; Session stays unchanged." : sessionPreview.conflicts.length ? "Bar 1 is occupied. Import is blocked." : "No eligible source clips.");
        emit();
    } catch (e) { sessionPreview = null; report(e); }
}
function newManifest() {
    return {identity: identity, token: new Date().getTime().toString(36) + "-" + Math.floor(Math.random() * 0xFFFFFF).toString(36), entries: []};
}
function importscene() {
    try {
        guardIdle(); assertIdentity(); stopRequired();
        assertReferenceAvailable();
        if (manifest && manifest.entries.length) { fail("Clear this runtime's previous writes before importing another scene."); }
        if (!sessionPreview || options.inputMode !== "session") { fail("Select Session mode and click Read before importing a scene."); }
        var fresh = inspectScene();
        if (canonical(fresh) !== canonical(sessionPreview)) { fail("Session sources or destinations changed. Read the scene again."); }
        if (!fresh.canImport) { fail(fresh.conflicts.length ? fresh.conflicts.join(" ") : "The selected scene has no eligible source clips."); }
        queue = [];
        for (var i = 0; i < fresh.tracks.length; i++) {
            var item = fresh.tracks[i];
            if(!item.use){continue;}
            assertMaterialTrack(item.trackId);
            assertEmpty(item.trackId, 0, item.lengthBeats);
            queue.push({kind:"import", trackId:item.trackId, sourceId:item.sourceId, slotId:item.slotId,
                sourceSignature:item.sourceSignature, nativeExtent:item.nativeExtent,
                start:0, end:item.lengthBeats, name:item.clipName, color:item.color});
        }
        manifest = newManifest(); clearRetained = []; playbackPlan = null;
        jobKind = "import"; cursor = 0; progress = 0; busy = true; errorText = ""; phaseCode = 3;
        status = "Importing scene to verified empty ranges at bar 1. Session clips stay unchanged.";
        job = new Task(buildStep, this); emit(); job.schedule(1);
    } catch (e) { report(e); }
}
function scan() {
    // A warm recall stages intent without touching Live. Only a later Read in
    // an observed active context may consume it and establish a fresh binding.
    if (canReadStagedConfig()) { init(); }
    motifInvalidate("Read replaced the binding; explicitly bind again.");tempReadAvailable=false;tempMotifReading=true;
    try {
        guardIdle();
        if(referenceDurationPolicy==="strict"&&referenceDurationApplied&&model){referenceDurationCells=durationSaveCells();}referenceMaterialApplied=null;referenceDurationApplied=false;referenceDurationBoundContext="";referenceDurationPreview=null;
        if(!refreshReferenceInputs(true)){report("Resolve reference/stem inputs: "+referenceUnresolved().map(function(r){return r.name+": "+r.reason;}).join("; "));return;}
        assertReferenceAvailable();
        if (options.inputMode === "session") { readscene(); return; }
        if (!identity) { identity = currentIdentity(); }
        var remembered=restoreWorkflow || (catalog.length?workflowConfig():null);
        var fresh = snapshot(), scanOptions = {sourceTiming:options.sourceTiming,kickAware:true,kickTrackId:options.kickTrackId}, selected = null;
        updateReferenceRecord(fresh);
        if (sourceTrackNumber) {
            for (var s = 0; s < fresh.tracks.length; s++) { if (fresh.tracks[s].index === sourceTrackNumber - 1) { selected = fresh.tracks[s]; } }
            if (!selected) { fail("The source track is no longer available. Select it again."); }
            scanOptions.sourceTrackIds = [selected.id];
        }
        var allModel=LW.scan(fresh,scanOptions);catalog=allModel.tracks;
        catalog.forEach(function(t){t._inferredSource=t.roleSource;t._inferredReason=t.roleReason;});
        lastSnapshot=fresh;excludedTrackIds=[];options.trackPolicies={};options.manualTrackEnergy={};options.referenceCells={};referenceLayerAssignments={};overrides={};variants={};locks={sections:{},tracks:{}};
        restoreWarnings=[];restoreWorkflow=remembered;restoreBindings();
        if(importSelection){excludedTrackIds=catalog.filter(function(t){return importSelection.indexOf(t.id)<0;}).map(function(t){return t.id;});importSelection=null;}
        referenceExcludedTrackIds=referenceExcludedTrackIds.filter(function(id){return fresh.tracks.some(function(t){return t.id===id;});});
        referenceExcludedTrackIds.forEach(function(id){if(excludedTrackIds.indexOf(id)<0){excludedTrackIds.push(id);}});
        if(options.referenceTrackId && excludedTrackIds.indexOf(options.referenceTrackId)<0){excludedTrackIds.push(options.referenceTrackId);}
        delete options.currentPlan;delete options.sourceBlockBySection;delete options.lockedCells;delete options.sourceWindowByCell;
        if(!rescanSelected()){changedConfig();return;}
        sessionPreview = null;
        for (var i = 0; i < model.tracks.length; i++) {
            model.tracks[i]._inferredSource = model.tracks[i].roleSource;
            model.tracks[i]._inferredReason = model.tracks[i].roleReason;
        }
        if (customStructure && restoredStructure) { sections = JSON.parse(JSON.stringify(restoredStructure)); }
        else { sections = LW.makeSections(model, selectedOptions()); customStructure = false; }
        plan = null;
        if(!tempMotif.required){refreshPlan();}else{plan=null;status="Read complete; bind temporary motif before Preview or Build.";}
        sourceGuards={};
        model.tracks.forEach(function(t){t.clips.forEach(function(c){sourceGuards[String(c.id)]=contentGuard(c.id).fingerprint;});});
        tempReadSerial++;tempReadAvailable=true;previewStale=false;staleReason="";emit();
        changedConfig();
    } catch (e) { if (!busy) { plan = null; } report(e); } finally {tempMotifReading=false;}
}
function preview() {
    try { guardIdle(); checkpreview(); if(previewStale){fail("Source material changed. Click Read to refresh the preview.");} refreshPlan(); } catch (e) { if (!busy) { plan = null; } report(e); }
}
function setoption(name, value) {
    var edited=false;
    try {
        // Display preference only: permitted while busy/inactive, without
        // changing musical state, caches, queues or any host write authority.
        if(name==="helpLanguage"){value=String(value);if(["auto","zh","en","bilingual"].indexOf(value)<0){fail("Help language must be Auto, Chinese, English or bilingual.");}options.helpLanguage=value;if(pendingConfig){pendingConfig.options.helpLanguage=value;}changedConfig();emit();return;}
        if(name==="uiTheme"){value=String(value);if(["night","day"].indexOf(value)<0){fail("Interface theme must be Night or Day.");}options.uiTheme=value;if(pendingConfig){pendingConfig.options.uiTheme=value;}changedConfig();emit();return;}
        if(name==="viewMode"){
            value=String(value);if(["guided","advanced"].indexOf(value)<0){fail("View mode must be Guided or Advanced.");}
            options.viewMode=value;if(pendingConfig){pendingConfig.options.viewMode=value;}
            changedConfig();emit();return;
        }
        // Match the locked business controls while recalled intent awaits Read.
        // In particular, parameter/automation messages must not acknowledge a
        // change to old options that init would later overwrite from the recall.
        if(pendingConfig){fail("Saved settings are staged. Click Read before changing arrangement or source settings.");}
        if(name==="referenceTrackId"){selectReferenceTrack(value);return;}
        guardIdle(false);
        if(hasLocked() && ["drops","breaks","inputMode","sceneIndex"].indexOf(name)>=0){fail("Unlock the arrangement before changing its topology or source mode.");}
        if (name === "minutes") {
            value = Number(value);
            if (!isFinite(value) || value < 3 || value > 7) { fail("Target duration must be between 3 and 7 minutes."); }
        } else if (name === "drops") {
            value = Number(value);
            if (value !== Math.floor(value) || value < 1 || value > 4) { fail("Drop count must be an integer from 1 to 4."); }
        } else if (name === "breaks") {
            value = Number(value);
            if (value !== Math.floor(value) || value < 0 || value > options.drops) { fail("Break count must be an integer from 0 to the drop count."); }
        } else if (name === "kickTrackId") {
            value = Number(value);
            assertMaterialTrack(value);
            if(hasLocked() && value!==options.kickTrackId){fail("Unlock the arrangement before changing the Kick source.");}
            var found = value === 0;
            if (model) { for (var i = 0; i < model.tracks.length; i++) { if (model.tracks[i].id === value) { found = true; } } }
            if (!found) { fail("Select a kick track from the scanned source tracks."); }
        } else if (name === "kickFromStart") {
            value = value === true || value === 1 || value === "1" || value === "true";
        } else if (name === "fullness") {
            value = String(value);
            if (["auto", "lean", "full"].indexOf(value) < 0) { fail("Fullness must be Auto, Lean or Full."); }
        } else if (name === "inputMode") {
            value = String(value);
            if (["arrangement", "session"].indexOf(value) < 0) { fail("Source mode must be Arrangement or Session."); }
        } else if (name === "sceneIndex") {
            value = Number(value);
            if (!isFinite(value) || value !== Math.floor(value) || value < 0 || value > 4095) { fail("Select a valid Session scene number."); }
        } else if (name === "repeatTail") {
            value=String(value);
            if(["preserve","section-end"].indexOf(value)<0){fail("Repeat stop must be Every repeat or Section end.");}
            if(hasLocked() && value!==options.repeatTail){fail("Unlock the arrangement before changing repeat stops.");}
            if(value===options.repeatTail){errorText="";emit();return;}
        } else if (name === "sourceTiming") {
            value=String(value);
            if(["preserve","loop-bank"].indexOf(value)<0){fail("Source timing must be Preserve or Loop Bank.");}
            if(hasLocked() && value!==options.sourceTiming){fail("Unlock the arrangement before changing source timing.");}
            if(value===options.sourceTiming){errorText="";emit();return;}
        } else { fail("Unknown option: " + name); }
        if(referenceMaterialReady()&&((name==="repeatTail"&&value!=="preserve")||(name==="sourceTiming"&&value!=="preserve")||(name==="kickTrackId"&&value!==0))){fail("Release whole-source following deliberately before selecting incompatible timing/repeats or an explicit Kick source.");}
        edited=true;
        options[name] = value;
        variants={};
        if(name==="sourceTiming" && model){scan();changedConfig();return;}
        if(name==="kickTrackId" && model){rescanSelected();}
        if (name === "inputMode" || name === "sceneIndex") {
            motifInvalidate("Source mode/scene changed. Read Arrangement and bind again.");tempReadAvailable=false;
            model = null; plan = null; sessionPreview = null; overrides = {};
            status = "Source selection changed. Click Read."; errorText = ""; changedConfig(); emit(); return;
        }
        if (options.breaks > options.drops) { options.breaks = options.drops; }
        var regenerateStructure = name === "minutes" || name === "drops" || name === "breaks";
        if (regenerateStructure && !hasLocked()) { customStructure = false; restoredStructure = null; overrides = {}; if (!model) { sections = []; } }
        changedConfig();
        if (model) {
            if(hasLocked() && (regenerateStructure || name==="fullness" || name==="kickFromStart" || name==="kickTrackId")){regenerate({kind:name==="fullness"?"fullness":"option",value:name+":"+value});return;}
            if (regenerateStructure || ((name === "fullness" || name === "repeatTail") && !customStructure)) {
                sections = LW.makeSections(model, selectedOptions());
            } else if (!customStructure && (name === "kickTrackId" || name === "kickFromStart")) {
                sections = LW.makeSections(model, selectedOptions());
            }
            refreshPlan(null,{kind:name==="fullness"?"fullness":"option",value:name+":"+value});
        } else { errorText = ""; emit(); }
    } catch (e) { if (!busy && edited) { plan = null; } report(e); }
}
function guide(shape) {
    var edited=false;
    try {
        guardIdle();
        if(hasLocked()){fail("Unlock the arrangement before replacing its Guided structure.");}
        var preset = LW.guidedPreset(String(shape));
        edited=true;
        options.shape = preset.shape; options.minutes = preset.minutes;
        options.drops = preset.drops; options.breaks = preset.breaks;
        if (preset.shape === "groove-first") { options.kickFromStart = false; }
        customStructure = false; restoredStructure = null; overrides = {}; sections = [];
        changedConfig();
        if (model) { sections = LW.makeSections(model, selectedOptions()); refreshPlan(); }
        else { status = "Guided shape selected. Click Read."; errorText = ""; emit(); }
    } catch (e) { if (!busy && edited) { plan = null; } report(e); }
}
function setpolicy(trackId, policy) {
    var edited=false,previous=null;
    function rollbackAlways(){if(!previous){return;}options=previous.options;options.trackPolicies=previous.policies;sections=previous.sections;overrides=previous.overrides;plan=previous.plan;
        customStructure=previous.customStructure;restoredStructure=previous.restoredStructure;variants=previous.variants;participationChanges=previous.feedback;}
    try {
        guardIdle();
        assertMaterialTrack(trackId);
        if (!model) { fail("Read the Arrangement before setting track policies."); }
        policy = String(policy);
        if (["auto", "always", "never"].indexOf(policy) < 0) { fail("Track policy must be Auto, Always or Never."); }
        var found = false;
        for (var i = 0; i < model.tracks.length; i++) { if (String(model.tracks[i].id) === String(trackId)) { found = true; } }
        if (!found) { fail("The selected track is not in the current source material."); }
        if(policy==="always"){previous={options:options,policies:jsonCopy(options.trackPolicies),sections:sections,overrides:overrides,plan:plan,
            customStructure:customStructure,restoredStructure:restoredStructure,variants:variants,feedback:participationChanges};}
        edited=true;options.trackPolicies[String(trackId)] = policy;
        variants={};
        if(hasLocked()){var success=regenerate({kind:"policy",trackId:Number(trackId),value:policy},previous&&previous.plan);if(!success&&previous){rollbackAlways();emit();}return;}
        if (!customStructure) { sections = LW.makeSections(model, selectedOptions()); }
        var plannerOptions=selectedOptions();if(previous&&previous.plan){plannerOptions.alwaysBaselinePlan=previous.plan;}
        refreshPlan(null,{kind:"policy",trackId:Number(trackId),value:policy},plannerOptions);
    } catch (e) { if(previous&&edited){rollbackAlways();}else if (!busy && edited) { plan = null; } report(e); }
}
function setrole(trackId, requested) {
    var edited=false;
    try {
        guardIdle();
        assertMaterialTrack(trackId);
        if (!model) { fail("Read the source tracks before assigning roles."); }
        var allowed = ["auto", "kick", "bass", "drums", "harmony", "lead", "fx", "other"];
        requested = String(requested);
        if (allowed.indexOf(requested) < 0) { fail("Unknown track role: " + requested); }
        var track = null;
        for (var i = 0; i < model.tracks.length; i++) {
            if (String(model.tracks[i].id) === String(trackId)) { track = model.tracks[i]; }
        }
        if (!track) { fail("The selected track is not in the current source material."); }
        edited=true;
        if (requested === "auto") {
            track.role = track.inferredRole;
            track.roleSource = track._inferredSource;
            track.roleReason = track._inferredReason;
        } else {
            track.role = requested; track.roleSource = "manual";
            track.roleReason = "Manually assigned role; matrix overrides take priority.";
        }
        catalog.forEach(function(t){if(String(t.id)===String(trackId)){t.role=track.role;t.roleSource=track.roleSource;t.roleReason=track.roleReason;}});
        variants={};
        if(hasLocked()){regenerate();return;}
        if (!customStructure) { sections = LW.makeSections(model, selectedOptions()); }
        refreshPlan();
    } catch (e) { if (!busy && edited) { plan = null; } report(e); }
}
function togglecell(trackId, sectionId) {
    var edited=false;
    try {
        guardIdle();
        assertMaterialTrack(trackId);
        if(locks.tracks[String(trackId)] || locks.sections[String(sectionId)]){fail("Unlock this track and section before editing their cells.");}
        if (!plan) { fail("Create a valid preview first."); }
        var key = String(trackId) + ":" + String(sectionId);
        if (Object.prototype.hasOwnProperty.call(overrides, key)) { edited=true;delete overrides[key]; }
        else {
            var cell = null;
            for (var i = 0; i < plan.matrix.length; i++) {
                if (Number(plan.matrix[i].trackId) === Number(trackId)) {
                    for (var j = 0; j < plan.matrix[i].cells.length; j++) {
                        if (String(plan.matrix[i].cells[j].sectionId) === String(sectionId)) { cell = plan.matrix[i].cells[j]; }
                    }
                }
            }
            if (!cell) { fail("The selected matrix cell is no longer available."); }
            edited=true;overrides[key] = !cell.on;
        }
        if(hasLocked()){regenerate({kind:"cell",trackId:Number(trackId),sectionId:String(sectionId)});return;}
        refreshPlan(null,{kind:"cell",trackId:Number(trackId),sectionId:String(sectionId)});
        changedConfig();
    } catch (e) { if (!busy && edited) { plan = null; } report(e); }
}
function editSections(action, index, value) {
    guardIdle();
    if(referenceDurationPolicy==="strict"){fail("Strict mother boundaries are fixed source seconds. Edit Structure, declare it again and Apply, or restore legacy before editing arrangement bars/order.");}
    if (!model) { fail("Read the Arrangement source material first."); }
    index = Number(index);
    if(hasLocked()){fail("Unlock the arrangement before changing section order or length. Regenerate preserves locks.");}
    var nextSections, nextOverrides=jsonCopy(overrides);
    if (action === "resize") { nextSections = LW.resizeSection(sections, index, Number(value)); }
    else if (action === "move") { nextSections = LW.moveSection(sections, index, Number(value)); }
    else if (action === "add") { nextSections = LW.addSection(sections, index, String(value).toUpperCase()); }
    else if (action === "remove") {
        if(sections[index]){var removeId=String(sections[index].id);if(Object.keys(explicitUserWindows()).some(function(k){return k.slice(k.lastIndexOf(":")+1)===removeId;})){fail("Release this section's explicit source window before removing the section.");}}
        nextSections = LW.removeSection(sections, index);
        var removedId=String(sections[index].id);
        Object.keys(nextOverrides).forEach(function(key){var split=key.indexOf(":");if(split>0 && key.slice(split+1)===removedId){delete nextOverrides[key];}});
    } else { fail("Unknown section edit."); }
    // Validate musical feasibility before committing structure/configuration.
    var candidate=LW.makePlan(model,nextSections,selectedOverrides(nextOverrides),selectedOptions(nextSections));
    sections=nextSections;overrides=nextOverrides;variants={};customStructure=true;
    restoredStructure=jsonCopy(sections);changedConfig();refreshPlan(candidate,{kind:action});
}
function resize(index, delta) { try { editSections("resize", index, delta); } catch (e) { report(e); } }
function move(index, delta) { try { editSections("move", index, delta); } catch (e) { report(e); } }
function addsection(index, type) { try { editSections("add", index, type); } catch (e) { report(e); } }
function removesection(index) { try { editSections("remove", index); } catch (e) { report(e); } }
function togglesection(index) {
    try {
        guardIdle(); index = Number(index);
        if(sections[index] && locks.sections[String(sections[index].id)]){fail("Unlock this section before disabling it.");}
        if(Object.keys(locks.tracks).length){fail("Unlock tracks before changing a section's enabled state.");}
        if (!model || index !== Math.floor(index) || index < 0 || index >= sections.length) { fail("Select a valid section first."); }
        var edited = [];
        for (var i = 0; i < sections.length; i++) {
            var s = sections[i];
            var copy=copySection(s);copy.enabled=i===index?!s.enabled:s.enabled;edited.push(copy);
        }
        LW.validateSections(edited); sections = edited; customStructure = true;
        restoredStructure = JSON.parse(JSON.stringify(sections)); changedConfig();
        if(hasLocked()){regenerate();return;}refreshPlan();
    } catch (e) { report(e); }
}

function previewComparisonSnapshot(fresh) {
    if(!manifest || !manifest.entries.length){return fresh;}
    if(!manifest.identity || manifest.identity.setId!==identity.setId || manifest.identity.deviceId!==identity.deviceId || manifest.identity.hostTrackId!==identity.hostTrackId){fail("The output comparison record belongs to another runtime. Click Read.");}
    var baselineIds={},outputs={},seen={};
    model.snapshot.tracks.forEach(function(t){t.clips.forEach(function(c){baselineIds[String(c.id)]=true;});});
    manifest.entries.forEach(function(entry){
        // Imported clips can be the source Read just adopted. Only this run's
        // copy/ruler outputs are eligible; names and historical tags grant none.
        if(entry.kind!=="copy" && entry.kind!=="ruler"){return;}
        var key=String(entry.id);
        if(outputs[key] || !entry.previewClip || entry.previewClip.id!==entry.id){fail("Generated output comparison is unverifiable. Click Read.");}
        outputs[key]=entry;seen[key]=0;
    });
    // Verify every expected output before projecting any away. In particular,
    // an absent output must not make the remaining snapshot look unchanged.
    fresh.tracks.forEach(function(t){t.clips.forEach(function(c){
        var key=String(c.id),entry=outputs[key];if(!entry){return;}
        seen[key]++;
        var parent=ids(apiFor(entry.id).get("canonical_parent"));
        var expectedPrefix="[LoopWeaver:"+manifest.token+":";
        if(seen[key]!==1 || t.id!==entry.trackId || parent.length!==1 || parent[0]!==entry.trackId ||
            !getNumber(apiFor(entry.id),"is_arrangement_clip") || canonical(c)!==canonical(entry.previewClip) ||
            !(entry.tagged && entry.name.indexOf(expectedPrefix)===0 && c.name===entry.name && Math.abs(c.start-entry.start)<EPS && Math.abs(c.end-entry.end)<EPS)){fail("Generated output changed or could not be verified. Click Read.");}
        // Track membership/position are already proven by this fresh snapshot.
        // Reusing entryMatches here would rescan the entire track per output.
        var now=contentGuard(entry.id);
        if(!(entry.guard && entry.guard.ok && now.ok && now.fingerprint===entry.guard.fingerprint)){fail("Generated output content changed or could not be verified. Click Read.");}
    });});
    Object.keys(outputs).forEach(function(key){if(seen[key]!==1){fail("Generated output moved or disappeared. Click Read.");}});
    var result={};Object.keys(fresh).forEach(function(key){result[key]=fresh[key];});
    result.tracks=fresh.tracks.map(function(t){var copy={};Object.keys(t).forEach(function(key){copy[key]=t[key];});
        copy.clips=t.clips.filter(function(c){return !outputs[String(c.id)] || baselineIds[String(c.id)];});return copy;});
    return result;
}
function checkpreview() {
    try {
        guardIdle();if(!model){return;}
        var fresh=snapshot();
        if(LW.signature(previewComparisonSnapshot(fresh))!==LW.signature(model.snapshot)){previewStale=true;staleReason="Arrangement or tempo changed. Click Read.";}
        if(!previewStale){Object.keys(sourceGuards).forEach(function(id){if(contentGuard(Number(id)).fingerprint!==sourceGuards[id]){previewStale=true;staleReason="Source content changed. Click Read.";}});}
        if(previewStale){motifInvalidate(staleReason);tempReadAvailable=false;status="Preview outdated. "+staleReason;}emit();
    } catch(e){previewStale=true;staleReason=String(e.message||e);motifInvalidate(staleReason);tempReadAvailable=false;report(e);}
}
function openeditor(){try{guardIdle(false);outlet(2,"editor",1);}catch(e){report(e);}}
function usetrack(trackId,value){
    var edited=false;
    try{guardIdle();var id=Number(trackId);if(Number(value)!==0){assertMaterialTrack(id);}if(!catalog.some(function(t){return t.id===id;})){fail("Read source tracks before selecting Use.");}
        if(referenceExcludedTrackIds.indexOf(id)>=0 && Number(value)!==0 && Number(value)!==1){fail("Use must be explicitly on or off for a previously selected reference.");}
        if(options.inputMode==="session"){edited=true;if(Number(value)===1){referenceExcludedTrackIds=referenceExcludedTrackIds.filter(function(t){return t!==id;});}excludedTrackIds=excludedTrackIds.filter(function(t){return t!==id;});if(Number(value)===0){excludedTrackIds.push(id);}readscene();changedConfig();return;}
        if(locks.tracks[String(id)]){fail("Unlock this track before excluding it.");}
        if(Object.keys(locks.tracks).length){fail("Unlock all tracks before changing the source scope.");}
        if(Object.keys(locks.sections).length){fail("Unlock sections before changing the source scope.");}
        edited=true;if(Number(value)===1){referenceExcludedTrackIds=referenceExcludedTrackIds.filter(function(t){return t!==id;});}excludedTrackIds=excludedTrackIds.filter(function(t){return t!==id;});if(Number(value)===0){excludedTrackIds.push(id);if(options.kickTrackId===id){options.kickTrackId=0;}}
        variants={};if(!rescanSelected()){changedConfig();return;}if(!hasLocked()&&!customStructure){sections=LW.makeSections(model,selectedOptions());}refreshPlan();changedConfig();
    }catch(e){if(!busy&&edited){plan=null;}report(e);}
}
function locksection(id,value){try{guardIdle();if(releaseInvalidMaterialLock("sections",id,value)){return;}if(referenceDurationPolicy==="strict"){fail("Strict mother cannot adopt new legacy locks. Keep existing locks in legacy or use the explicit mother boundaries.");}if(!plan||!sections.some(function(s){return String(s.id)===String(id);})){fail("Preview a valid section first.");}
    if(referenceMaterialHasIntent()&&(!referenceMaterialReady()||referenceLayersDirty())){fail("Analyze and Apply the whole-source bindings before locking their preview.");}
    if(Number(value)===1){locks.sections[String(id)]=true;}else{delete locks.sections[String(id)];}
    pinCurrentLocks();customStructure=true;restoredStructure=jsonCopy(sections);errorText="";status=Number(value)===1?"Section locked. Regenerate preserves its complete material.":"Section unlocked.";changedConfig();emit();}catch(e){report(e);}}
function locktrack(id,value){try{guardIdle();if(releaseInvalidMaterialLock("tracks",id,value)){return;}if(referenceDurationPolicy==="strict"){fail("Strict mother cannot adopt new legacy locks. Restore legacy before locking.");}if(!plan||!model.tracks.some(function(t){return String(t.id)===String(id);})){fail("Preview a valid source track first.");}
    if(referenceMaterialHasIntent()&&(!referenceMaterialReady()||referenceLayersDirty())){fail("Analyze and Apply the whole-source bindings before locking their preview.");}
    if(Number(value)===1){locks.tracks[String(id)]=true;}else{delete locks.tracks[String(id)];}
    pinCurrentLocks();errorText="";status=Number(value)===1?"Track locked. Regenerate preserves all of its source windows.":"Track unlocked.";changedConfig();emit();}catch(e){report(e);}}
function regenerate(feedbackAction,alwaysBaseline){try{guardIdle();if(referenceDurationPolicy==="strict"){if(!model){fail("Read sources first.");}refreshPlan();changedConfig();return true;}if(!model||!plan){fail("Read and preview the source first.");}
    var selected=selectedOptions();selected.currentPlan=jsonCopy(plan);var allEnergy=options.manualTrackEnergy,allPolicies=options.trackPolicies,allReferenceCells=options.referenceCells,allMinutes=options.minutes;
    if(alwaysBaseline&&alwaysBaseline===plan){selected.alwaysBaselinePlan=alwaysBaseline;delete selected.minutes;}
    var active=selectedOverrides(),hidden={};
    Object.keys(overrides).forEach(function(key){if(!Object.prototype.hasOwnProperty.call(active,key)){hidden[key]=overrides[key];}});
    if(referenceMaterialHasIntent()&&!referenceMaterialReady()){fail("Analyze and Apply the whole-source bindings before regenerating their material.");}
    var beforeWindows=explicitUserWindows(),next=LW.regenerateUnlocked(model,sections,active,selected,locks,referenceMaterialWindows(),explicitUserWindows(true));
    next.options.sourceWindowByCell=referenceMaterialRuntime.userWindowsAfterRegenerate(next.options.sourceWindowByCell,beforeWindows,locks);
    options=next.options;options.manualTrackEnergy=allEnergy;options.trackPolicies=allPolicies;if(alwaysBaseline){options.minutes=allMinutes;}if(allReferenceCells){options.referenceCells=allReferenceCells;}delete options.currentPlan;sections=next.sections;
    installPinnedWindows(options.sourceWindowByCell,beforeWindows);
    Object.keys(next.overrides).forEach(function(key){hidden[key]=next.overrides[key];});overrides=hidden;
    customStructure=true;restoredStructure=jsonCopy(sections);refreshPlan(alwaysBaseline?next.plan:null,feedbackAction&&typeof feedbackAction==="object"?feedbackAction:{kind:"regenerate"});changedConfig();return true;
}catch(e){if(alwaysBaseline){throw e;}report(e);return false;}}
function variant(value){try{guardIdle();value=String(value).toUpperCase();if(value!=="A"&&value!=="B"){fail("Select A or B.");}if(referenceDurationPolicy==="strict"){if(!model){fail("Read sources first.");}variantName=value;options.variant=value;refreshPlan();changedConfig();return;}
    if(!model||!plan){fail("Read source tracks first.");}var previous=variantName;variantName=value;options.variant=value;
    if(hasLocked()){regenerate({kind:"variant",value:value});}else if(variants[value]){sections=jsonCopy(variants[value].sections);overrides=jsonCopy(variants[value].overrides);refreshPlan(null,{kind:"variant",value:value});}
    else{refreshPlan(null,{kind:"variant",value:value});}changedConfig();
}catch(e){report(e);}}
function setcell(trackId,sectionId,mode){try{guardIdle();assertMaterialTrack(trackId);if(!plan){fail("Preview the arrangement first.");}
    if(locks.tracks[String(trackId)]||locks.sections[String(sectionId)]){fail("Unlock this track and section before editing their cells.");}
    var row=plan.matrix.filter(function(r){return String(r.trackId)===String(trackId);})[0];
    if(!row||!row.cells.some(function(c){return String(c.sectionId)===String(sectionId);})){fail("The selected cell no longer exists.");}
    var key=String(trackId)+":"+String(sectionId);if(referenceDurationPolicy==="strict"){var nextCells=jsonCopy(overrides);if(mode==="auto"){delete nextCells[key];}else if(mode==="on"||mode==="off"){nextCells[key]=mode==="on";}else{fail("Select Auto, On or Off.");}var exact=durationCompute(null,nextCells);if(!exact.plan){throw durationFailure(exact);}overrides=nextCells;referenceDurationPreview=exact;refreshPlan(exact.plan);changedConfig();return;}if(mode==="auto"){delete overrides[key];}
    else if(mode==="on"||mode==="off"){overrides[key]=mode==="on";}else{fail("Select Auto, On or Off.");}
    if(hasLocked()){regenerate({kind:"cell",trackId:Number(trackId),sectionId:String(sectionId)});return;}refreshPlan(null,{kind:"cell",trackId:Number(trackId),sectionId:String(sectionId)});changedConfig();}catch(e){report(e);}}
function energy(trackId,value){try{guardIdle();assertMaterialTrack(trackId);if(["auto","low","medium","high","peak"].indexOf(String(value))<0){fail("Invalid energy level.");}
    if(!catalog.some(function(t){return String(t.id)===String(trackId);})){fail("Select a current source track.");}
    if(value==="auto"){delete options.manualTrackEnergy[String(trackId)];}else{options.manualTrackEnergy[String(trackId)]=String(value);}
    variants={};
    if(hasLocked()){regenerate();}else{refreshPlan();}changedConfig();}catch(e){report(e);}}
function settransition(value){try{guardIdle();if(["off","gentle","build"].indexOf(String(value))<0){fail("Invalid transition mode.");}
    transitionMode=String(value);changedConfig();emit();}catch(e){report(e);}}
function analyzeaudio(){try{guardIdle();if(!model){fail("Read sources first.");}if(audioPending){fail("The previous audio read is still finishing. Wait before retrying.");}
    audioReadQueue=[];model.tracks.forEach(function(t){if(!t.isMidi){t.clips.forEach(function(c){audioReadQueue.push({id:c.id,path:c.filePath,start:c.start,end:c.end});});}});
    if(!audioReadQueue.length){fail("There are no audio clips in the selected sources.");}
    audioGeneration++;busy=true;jobKind="analysis";phaseCode=3;progress=0;
    job=new Task(audioReadStep,this);job.schedule(1);status="Reading bounded audio samples for energy estimates.";emit();
}catch(e){report(e);}}
function audioReadStep(){if(!busy||jobKind!=="analysis"){return;}try{
    if(!audioReadQueue.length){stopJob("Audio descriptors ready. Refreshing preview.",null,2);scan();return;}
    if(audioPending){audioPending.cancelled=true;audioGeneration++;audioReadQueue=[];stopJob("Audio loading timed out. Reload the device if the pending file read never completes.",new Error("Descriptors were not applied."));return;}
    var item=audioReadQueue.shift(),clip=apiFor(item.id),bufferObject=this.patcher.getnamed("loopweaver_analysis_buffer");
    var offset=getNumber(clip,"start_marker");if(getNumber(clip,"warping")){offset=0;} // bounded file excerpt; not a render of warp/effects
    var bufferName="lw-analysis-"+identity.setId+"-"+identity.deviceId;
    bufferObject.message("name",bufferName);
    audioPending={item:item,generation:audioGeneration,offset:Math.max(0,offset),bufferName:bufferName,
        sourceKey:audioSourceKey(clip,item.path,getNumber(apiFor(identity.setId),"tempo"))};
    bufferObject.message("sizeinsamps",32768,1);
    bufferObject.message("read",item.path,Math.max(0,offset)*1000,500,1);job.schedule(10000);
}catch(e){audioPending=null;audioReadQueue=[];stopJob("Audio analysis stopped.",e);}}
function analysisready(){var pending=audioPending;audioPending=null;if(!pending){return;}
    if(pending.generation!==audioGeneration||!busy||jobKind!=="analysis"){return;}
    try{var buffer=new Buffer(pending.bufferName),rate=buffer.framecount()*1000/buffer.length(),offset=0,count=Math.min(32768,Math.floor(rate*0.5),buffer.framecount());
        if(!isFinite(rate)||rate<=0){fail("Cannot read the audio sample rate.");}
        var currentClip=apiFor(pending.item.id),currentTempo=getNumber(apiFor(identity.setId),"tempo");
        if(textValue(currentClip.get("file_path"))!==pending.item.path || audioSourceKey(currentClip,pending.item.path,currentTempo)!==pending.sourceKey){fail("Audio source changed during analysis.");}
        if(count<64){fail("Audio excerpt is too short to analyze.");}var values=buffer.peek(1,offset,count);
        var descriptors=LoopWeaverAudioAnalysis.analyze(values,rate,{beats:count/rate*getNumber(apiFor(identity.setId),"tempo")/60,maxSamples:32768});
        descriptors.coverage="sampled";descriptors.channel=1;descriptors.method+="; bounded channel 1 file excerpt, warp and effects are not rendered";
        audioFeatures[String(pending.item.id)]={sourceKey:pending.sourceKey,descriptors:descriptors};
        status="Analyzed audio excerpt: "+pending.item.path.split(/[\\/]/).pop();progress=1/(audioReadQueue.length+1);emit();job.schedule(1);
    }catch(e){audioReadQueue=[];stopJob("Audio analysis stopped.",e);}}

function overlaps(a, b) { return a.start < b.end - EPS && b.start < a.end - EPS; }
function assertEmpty(trackId, start, end) {
    var clips = readTrackClips(trackId);
    for (var i = 0; i < clips.length; i++) {
        if (overlaps(clips[i], {start: start, end: end})) {
            var location="beats ["+clips[i].start+", "+clips[i].end+")",trackName=String(trackId);
            try{trackName=textValue(apiFor(trackId).get("name"));var song=apiFor(assertIdentity().setId),barBeats=getNumber(song,"signature_numerator")*4/getNumber(song,"signature_denominator");if(isFinite(barBeats)&&barBeats>0){location="bars ["+(1+clips[i].start/barBeats)+", "+(1+clips[i].end/barBeats)+") / "+location;}}catch(ignoreLocation){}
            fail("The destination on track "+JSON.stringify(trackName)+" (ID "+trackId+") already contains clip "+JSON.stringify(clips[i].name)+" (ID "+clips[i].id+") at "+location+" (end exclusive). Further writes stopped.");
        }
    }
    return clips;
}
function containsId(clips, id) {
    for (var i = 0; i < clips.length; i++) { if (clips[i].id === id) { return true; } }
    return false;
}
function canonical(value) {
    if (value === null || typeof value !== "object") { return JSON.stringify(value); }
    var result = [], i;
    if (Object.prototype.toString.call(value) === "[object Array]") {
        for (i = 0; i < value.length; i++) { result.push(canonical(value[i])); }
        return "[" + result.join(",") + "]";
    }
    var keys = [];
    for (var key in value) { if (Object.prototype.hasOwnProperty.call(value, key)) { keys.push(key); } }
    keys.sort();
    for (i = 0; i < keys.length; i++) { result.push(JSON.stringify(keys[i]) + ":" + canonical(value[keys[i]])); }
    return "{" + result.join(",") + "}";
}
function dictionaryData(raw) {
    if (Object.prototype.toString.call(raw) === "[object Array]" && raw.length === 2 && raw[0] === "dictionary") {
        return JSON.parse(new Dict(String(raw[1])).stringify());
    }
    if (typeof raw === "object" && raw !== null && Object.prototype.toString.call(raw) !== "[object Array]") { return raw; }
    return JSON.parse(String(raw));
}
function noteData(raw) {
    var parsed = dictionaryData(raw);
    if (!parsed || Object.prototype.toString.call(parsed.notes) !== "[object Array]") { fail("Live did not return readable MIDI note data."); }
    for (var i = 0; i < parsed.notes.length; i++) {
        var note = parsed.notes[i], fields = ["pitch", "start_time", "duration", "velocity"];
        for (var j = 0; j < fields.length; j++) {
            if (!note || typeof note[fields[j]] !== "number" || !isFinite(note[fields[j]])) { fail("Live returned malformed MIDI note data."); }
        }
    }
    return parsed;
}
function sharedGrooveState(clip) {
    var song = apiFor(identity.setId), association = ids(clip.get("groove")), pools = ids(song.get("groove_pool"));
    if (association.length !== 1 || pools.length !== 1) { fail("Cannot verify the clip's shared Groove association."); }
    var pool = apiFor(pools[0]), members = ids(pool.get("grooves")), found = false;
    for (var i = 0; i < members.length; i++) { if (members[i] === association[0]) { found = true; } }
    if (!found) { fail("The Groove association is not a verified member of this Set's Groove Pool."); }
    var groove = apiFor(association[0]), parent = ids(groove.get("canonical_parent"));
    if (groove.type !== "Groove" || parent.length !== 1 || parent[0] !== pools[0]) { fail("The shared Groove owner could not be verified."); }
    var data = {id:association[0],poolId:pools[0],name:textValue(groove.get("name")),globalAmount:getNumber(song,"groove_amount")};
    var keys = ["base","quantization_amount","random_amount","timing_amount","velocity_amount"];
    for (var k = 0; k < keys.length; k++) { data[keys[k]] = getNumber(groove,keys[k]); }
    return data;
}
function contentGuard(clipId) {
    // Compare observable contents as well as name/position. Envelope data and
    // MPE expression curves are not readable through this API: envelope clips
    // are retained automatically, and MPE remains an explicit documented limit.
    try {
        var c = apiFor(clipId);
        var hasEnvelopes = getNumber(c, "has_envelopes"), hasGroove = getNumber(c, "has_groove");
        var properties = ["muted", "color", "looping", "loop_start", "loop_end", "start_marker", "end_marker", "signature_numerator", "signature_denominator", "is_midi_clip"];
        var data = {groove:hasGroove ? sharedGrooveState(c) : null};
        for (var i = 0; i < properties.length; i++) { data[properties[i]] = getNumber(c, properties[i]); }
        if (getNumber(c, "is_midi_clip")) { data.notes = noteData(c.call("get_all_notes_extended")); }
        else {
            var audio = ["warping", "gain", "pitch_coarse", "pitch_fine"];
            var file = c.get("file_path");
            if (Object.prototype.toString.call(file) === "[object Array]" && file.length === 1) { file = file[0]; }
            if (typeof file !== "string" || !file.replace(/\s/g, "")) { fail("Live did not return an audio file path."); }
            data.file_path = file;
            for (i = 0; i < audio.length; i++) { data[audio[i]] = getNumber(c, audio[i]); }
            if (getNumber(c, "warping")) {
                data.warp_mode = getNumber(c, "warp_mode");
                var rawMarkers = c.get("warp_markers");
                if (Object.prototype.toString.call(rawMarkers) === "[object Array]" && rawMarkers.length === 1 &&
                    Object.prototype.toString.call(rawMarkers[0]) === "[object Array]") { rawMarkers = rawMarkers[0]; }
                var markers = Object.prototype.toString.call(rawMarkers) === "[object Array]" &&
                    (!rawMarkers.length || typeof rawMarkers[0] === "object") ? rawMarkers : dictionaryData(rawMarkers);
                if (markers && markers.warp_markers) { markers = markers.warp_markers; }
                if (Object.prototype.toString.call(markers) !== "[object Array]" || !markers.length) { fail("Live did not return readable warp markers."); }
                for (i = 0; i < markers.length; i++) {
                    if (!markers[i] || typeof markers[i].beat_time !== "number" || !isFinite(markers[i].beat_time) ||
                        typeof markers[i].sample_time !== "number" || !isFinite(markers[i].sample_time)) { fail("Warp marker data is malformed."); }
                }
                data.warp_markers = markers;
            }
        }
        var fingerprint = canonical(data);
        if (hasEnvelopes) { return {ok:false, reason:"Clip envelopes cannot be fully compared; retaining this clip.", fingerprint:fingerprint}; }
        // Only the generated Clip is deleted. Its shared Groove/Pool and source
        // references are preserved; association and readable settings are compared.
        return {ok: true, fingerprint: fingerprint};
    } catch (e) { return {ok: false, reason: "Clip contents could not be verified; retaining this clip.", detail:String(e.message || e)}; }
}
function assertSource(action, clips) {
    var source = null;
    for (var i = 0; i < clips.length; i++) { if (clips[i].id === action.sourceId) { source = clips[i]; } }
    if (!source || Math.abs(source.start - action.sourceStart) > EPS || Math.abs(source.end - action.sourceEnd) > EPS) {
        fail("A source clip moved or disappeared. Clear this run, then click Read again.");
    }
    var expected=sourceGuards[String(action.sourceId)];
    if(typeof expected==="string" && contentGuard(action.sourceId).fingerprint!==expected){
        fail("Source content changed during Build. Further writes stopped; clear this run and Read again.");
    }
}
function createOne(action) {
    assertIdentity(); stopRequired();
    assertReferenceAvailable();assertMaterialTrack(action.trackId);
    var track = apiFor(action.trackId);
    if (getNumber(track, "is_frozen") || getNumber(track, "is_foldable")) { fail("The destination is frozen or is a group track."); }
    var before = action.nativeExtent ? readTrackClips(action.trackId) : assertEmpty(action.trackId, action.start, action.end);
    if (action.nativeExtent && before.length) { fail("Unwarped audio import requires the entire destination track to remain empty."); }
    if (action.kind === "copy") { assertSource(action, before); }
    if (action.kind === "import" && sessionSourceSignature(action) !== action.sourceSignature) {
        fail("The Session source changed during import. Further writes stopped.");
    }
    var callError = null;
    try {
        if (action.kind === "ruler") { track.call("create_midi_clip", action.start, action.end - action.start); }
        else { track.call("duplicate_clip_to_arrangement", "id " + action.sourceId, action.start); }
    } catch (e) { callError = e; }

    // Inspect the actual state even if the API call threw: a timeout/error is not
    // evidence that the clip was not created.
    var afterIds = ids(track.get("arrangement_clips"));
    var added = [];
    for (var i = 0; i < afterIds.length; i++) { if (!containsId(before, afterIds[i])) { added.push(afterIds[i]); } }
    if (added.length !== 1) {
        fail("Copy result is ambiguous (" + added.length + " new clips). Stopped; inspect the destination.");
    }
    var created = clipInfo(added[0]);
    var entry = {id: created.id, trackId: action.trackId, start: created.start, end: created.end,
        name: created.name, tagged: false, kind: action.kind};
    manifest.entries.push(entry);
    if (Math.abs(created.start - action.start) > EPS || (!action.nativeExtent && Math.abs(created.end - action.end) > EPS) || created.end <= created.start + EPS) {
        fail("The copied range differs from the plan. The untagged clip was retained for inspection.");
    }
    var c = apiFor(created.id);
    entry.tagPrefix = (action.kind === "import" ? "[LoopWeaverSource:" : "[LoopWeaver:") + manifest.token + ":";
    var tag = entry.tagPrefix + manifest.entries.length + "] ";
    c.set("name", tag + action.name);
    entry.name = textValue(c.get("name"));
    entry.tagged = entry.name === tag + action.name;
    if (!entry.tagged) { fail("The new clip ownership tag could not be verified. It was retained for inspection."); }
    if (typeof action.color === "number") { c.set("color", action.color); }
    if (getNumber(c, "has_envelopes")) {
        c.call("clear_all_envelopes");
        if (getNumber(c, "has_envelopes")) { fail("Copied clip envelopes could not be cleared. The clip is tracked and further writes stopped."); }
    }
    entry.guard = contentGuard(created.id);
    // Runtime-only comparison data, captured after tagging/color/envelope work.
    // It does not participate in saved workflow or cleanup authority.
    entry.previewClip = clipInfo(created.id);
    if (callError) { fail("Live reported an error after creating a clip. It is tracked; clear this run before retrying."); }
}
function stopJob(message, error, afterPhase) {
    disposeJob();
    busy = false;
    queue = [];
    status = message;
    phaseCode = error ? 7 : (typeof afterPhase === "number" ? afterPhase : (manifest && manifest.entries.length ? 4 : 1));
    if (error) { errorText = String(error.message || error); outlet(1, "error", errorText); }
    else { errorText = ""; }
    recordRun();changedConfig();emit();
}
function buildStep() {
    if (!busy) { return; }
    try {
        if (cursor >= queue.length) {
            if (jobKind === "import") {
                importSelection=queue.map(function(a){return a.trackId;});
                stopJob("Scene imported. Session clips are unchanged.", null, 1);
                options.inputMode = "arrangement"; sessionPreview = null;catalog=[]; scan(); return;
            }
            playbackPlan = {start:plan.start,end:plan.end,sections:JSON.parse(JSON.stringify(plan.sections))};
            var retained = 0;
            for (var i = 0; i < manifest.entries.length; i++) { if (!manifest.entries[i].guard || !manifest.entries[i].guard.ok) { retained++; } }
            stopJob("Created " + manifest.entries.length + " clips. Save the Set manually." + (retained ? "Clear will retain " + retained + " clips with unverifiable contents, Grooves or envelopes." : "")); return;
        }
        createOne(queue[cursor]);
        cursor++;
        progress = cursor / queue.length;
        status = "Writing " + cursor + " / " + queue.length + ". Wait before editing the Arrangement.";
        emit();
        job.schedule(25);
    } catch (e) { motifInvalidate("Build stopped: "+String(e.message||e));tempReadAvailable=false;stopJob("Generation stopped. Created clips remain tracked for verified scoped cleanup.", e); }
}
function build() {
    // Existing preflight still runs; required invalid bindings may never fall back.
    try {
        if(tempMotif.required){motifAssert();}
        guardIdle(); assertIdentity(); stopRequired();
        if(referenceDurationPolicy==="strict"&&(!referenceDurationApplied||!durationBindingCurrent())){fail("Strict mother needs a current analysis, explicit declaration and reviewed Apply before Build.");}
        if(referenceEditsDirty()){fail("Apply or discard the pending reference structure edits before Build.");}
        if(isReferenceStructure(sections)&&referenceProfileCache&&referenceAppliedSourceSha256===referenceProfileCache.source.sha256&&referenceLayerSummaryCache&&referenceLayerSummaryCache.error){fail(referenceLayerSummaryCache.error);}
        if(referenceLayerNeedsApply()){fail("Apply or discard the pending activity mappings before Build. Newly included mapped tracks need Apply layers.");}
        assertReferenceAvailable();
        if (manifest) { for (var previous = 0; previous < manifest.entries.length; previous++) {
            if (manifest.entries[previous].kind !== "import") { fail("Clear the previous run before building again. Inspect any untagged or edited leftovers manually."); }
        } }
        if(tempMotif.required){motifAssert();}
        if (!model) { fail("Read the Arrangement source material first."); }
        checkpreview();if(previewStale){fail("Preview outdated. Read sources before building.");}
        var fresh = snapshot();
        if (LW.signature(fresh) !== LW.signature(model.snapshot)) { fail("The Arrangement changed after Read. Read again before building."); }
        if(referenceDurationPolicy==="strict"){var bounded=durationCompute();referenceDurationPreview=bounded;if(!bounded.plan){throw durationFailure(bounded);}plan=bounded.plan;}
        else{plan = LW.makePlan(model, sections, selectedOverrides(), selectedOptions());}
        plan.profile = LW.algorithmProfile();
        LW.assertNoCollisions(fresh, plan);
        if (plan.copies.length + plan.rulers.length > 2048) { fail("Each run supports at most 2048 clips. Reduce duration or source material."); }
        queue = [];
        var i;
        for (i = 0; i < plan.copies.length; i++) {
            var copy = plan.copies[i];
            assertMaterialTrack(copy.trackId);
            queue.push({kind: "copy", trackId: copy.trackId, sourceId: copy.sourceId,
                start: copy.start, end: copy.end, sourceStart: copy.sourceStart, sourceEnd: copy.sourceEnd,
                name: copy.name, color: copy.color});
        }
        for (i = 0; i < plan.rulers.length; i++) {
            var ruler = plan.rulers[i];
            assertMaterialTrack(identity.hostTrackId);
            var names = {INTRO: "INTRO", BUILD: "BUILD", BREAK: "BREAK", DROP: "DROP", GROOVE: "GROOVE", OUTRO: "OUTRO"};
            var rulerName = ruler.name.replace(/^(INTRO|BUILD|BREAK|DROP|GROOVE|OUTRO)/, function (type) { return names[type]; }).replace(" (disabled)", " (disabled)");
            queue.push({kind: "ruler", trackId: identity.hostTrackId, start: ruler.start, end: ruler.end, name: rulerName, color: ruler.color});
        }
        if (!manifest) { manifest = newManifest(); }
        jobKind = "build"; playbackPlan = null;
        clearRetained = [];
        cursor = 0; progress = 0; busy = true; errorText = ""; phaseCode = 3;
        status = "Building in verified empty ranges. Click Cancel to stop further writes.";
        job = new Task(buildStep, this); emit(); job.schedule(1);
    } catch (e) { report(e); }
}
function cancel() {
    if(referenceIsBusy()){referencecancel();return;}
    if (!busy) { return; }
    audioGeneration++;audioReadQueue=[];
    if (clearQueue.length) { clearRetained = clearRetained.concat(clearQueue); clearQueue = []; }
    stopJob("Cancelled. Created clips are retained for verified scoped cleanup.", null, 6);
}
function entryPositionMatches(entry) {
    var clips = readTrackClips(entry.trackId);
    for (var i = 0; i < clips.length; i++) {
        var c = clips[i];
        if (c.id === entry.id) {
            var expectedPrefix = (entry.kind === "import" ? "[LoopWeaverSource:" : "[LoopWeaver:") + manifest.token + ":";
            if (!(entry.tagged && entry.name.indexOf(expectedPrefix) === 0 &&
                c.name === entry.name && Math.abs(c.start - entry.start) < EPS && Math.abs(c.end - entry.end) < EPS)) { return false; }
            return true;
        }
    }
    return null; // already absent, so no delete is necessary
}
function entryMatches(entry) {
    var position = entryPositionMatches(entry);
    if (position !== true) { return position; }
    var now = contentGuard(entry.id);
    return !!(entry.guard && entry.guard.ok && now.ok && now.fingerprint === entry.guard.fingerprint);
}
function clearStep() {
    if (!busy) { return; }
    try {
        assertIdentity(); stopRequired();
        if (!clearQueue.length) {
            manifest.entries = clearRetained.slice();
            if (!manifest.entries.length) {
                recordRun();
                if((referenceMaterialHasIntent()||referenceDurationPolicy==="strict")&&isReferenceStructure(sections)){
                    manifest=null;sessionPreview=null;playbackPlan=null;
                    stopJob("This run was cleared. Explicit source bindings, manual cells and locks are retained; source freshness will be checked before another Build.");
                    checkpreview();return;
                }
                manifest = null; model = null; sections = []; plan = null; overrides = {};
                sessionPreview = null; playbackPlan = null;
                stopJob("This run was cleared. Source clips are preserved. Click Read for a new preview.");
            } else { stopJob("Clear completed, retaining " + manifest.entries.length + " edited, unverifiable or untagged clips for manual inspection."); }
            return;
        }
        var entry = clearQueue[0];
        var matches = entryMatches(entry);
        if (matches === true) {
            assertMaterialTrack(entry.trackId,true);
            var t = apiFor(entry.trackId);
            var deletionError = null;
            try { t.call("delete_clip", "id " + entry.id); } catch (e) { deletionError = e; }
            var idsAfter = ids(t.get("arrangement_clips"));
            for (var i = 0; i < idsAfter.length; i++) {
                if (idsAfter[i] === entry.id) { fail("Live did not remove the generated clip. Cleanup stopped."); }
            }
            if (deletionError) { outlet(1, "warning", "The delete call reported an error, but independent readback confirms that the clip is absent."); }
        } else if (matches === false) { clearRetained.push(entry); }
        clearQueue.shift();
        // Commit progress immediately so a later cancellation or error cannot
        // resurrect stale manifest entries as pending deletion candidates.
        manifest.entries = clearRetained.concat(clearQueue);
        progress = 1 - clearQueue.length / Math.max(1, cursor);
        status = "Verifying and clearing this run. Remaining: " + clearQueue.length;
        emit(); job.schedule(25);
    } catch (e) {
        if (manifest) { manifest.entries = clearRetained.concat(clearQueue); }
        stopJob("Cleanup stopped. Remaining clips are retained.", e);
    }
}
function clear() {
    try {
        guardIdle(); assertIdentity(); stopRequired();
        if (!manifest || !manifest.entries.length) { fail("This runtime has no verified cleanup record. After reload, use Live Undo or remove tagged clips manually."); }
        if (manifest.identity.setId !== identity.setId || manifest.identity.deviceId !== identity.deviceId) { fail("The cleanup record belongs to another Set or device runtime."); }
        clearQueue = manifest.entries.slice().reverse(); clearRetained = [];
        playbackPlan = null;
        cursor = clearQueue.length; progress = 0; busy = true; errorText = ""; phaseCode = 5;
        job = new Task(clearStep, this); emit(); job.schedule(1);
    } catch (e) { report(e); }
}
function playfrom(index) {
    try {
        guardIdle(); assertIdentity();
        if (!playbackPlan || !manifest) { fail("Complete a Build before starting Arrangement playback."); }
        var song = apiFor(identity.setId);
        if (getNumber(song, "record_mode")) { fail("Turn off Arrangement Record before auditioning."); }
        index = Number(index);
        if (!isFinite(index) || index !== Math.floor(index) || index < -1 || index >= playbackPlan.sections.length) { fail("Select a valid generated section to play."); }
        var start = index < 0 ? playbackPlan.start : playbackPlan.sections[index].start;
        var rulerFound = false;
        for (var i = 0; i < manifest.entries.length; i++) {
            var entry = manifest.entries[i];
            if (entry.kind === "ruler" && Math.abs(entry.start - start) < EPS && entryPositionMatches(entry) === true) { rulerFound = true; break; }
        }
        if (!rulerFound) { fail("The generated section marker changed or disappeared. Rebuild before auditioning."); }
        song.set("back_to_arranger", 0);
        song.set("current_song_time", start);
        // Live keeps a stopped resume position separate from the visible cursor.
        // Start, then reassert the section position while transport is active.
        song.call("continue_playing");
        song.set("current_song_time", start);
        status = "Playing generated Arrangement from beat " + start + "."; errorText = ""; emit();
    } catch (e) { report(e); }
}
function stopplayback() {
    try {
        guardIdle(); assertIdentity();
        apiFor(identity.setId).call("stop_playing");
        status = "Playback stopped."; errorText = ""; emit();
    } catch (e) { report(e); }
}
function notifydeleted() { motifInvalidate("Device deleted.");tempReadAvailable=false; resetReferenceAnalysis(true);baseReady = false; audioGeneration++;audioReadQueue=[];disposeJob();publishTransition(); }
function getvalueof() {
    if(pendingConfig){return LWWorkflow.packState(pendingConfig);}
    var savedSections=customStructure?(restoredStructure||sections):null;
    var saved={schema: 1, options: {minutes: options.minutes, drops: options.drops,
        breaks: options.breaks, kickFromStart: options.kickFromStart, shape: options.shape,
        fullness: options.fullness, inputMode: options.inputMode, sceneIndex: options.sceneIndex, sourceTiming:options.sourceTiming, repeatTail:options.repeatTail, viewMode:options.viewMode, helpLanguage:options.helpLanguage,uiTheme:options.uiTheme}, customStructure: customStructure,
        sections: savedSections,workflow:workflowConfig()};
    if(referenceAppliedSourceSha256&&savedSections&&savedSections.some(function(s){return s.type==="REFERENCE";})){saved.referenceSourceSha256=referenceAppliedSourceSha256;}
    if(referenceAppliedManual&&savedSections&&isReferenceStructure(savedSections)){saved.referenceManualGuide=true;}
    if(saved.referenceManualGuide&&saved.referenceSourceSha256&&referenceAppliedGuide&&referenceAppliedGuide.sourceSha256===saved.referenceSourceSha256){saved.referenceAppliedGuide=jsonCopy(referenceAppliedGuide);}
    if(referenceInputsKnown){saved.referenceInputs=referenceInputsConfig();}
    if(tempMotif.required){saved.motifBindingRequired=true;}
    if(referenceDurationPolicy==="strict"&&referenceDurationLegacy&&referenceDurationLegacy.saved){var current=saved;saved=jsonCopy(referenceDurationLegacy.saved);saved.options=current.options;saved.workflow=current.workflow;saved.workflow.bindings.forEach(function(b){var old=(referenceDurationLegacy.saved.workflow&&referenceDurationLegacy.saved.workflow.bindings||[]).filter(function(x){return x.key===b.key;})[0];b.cells=old?jsonCopy(old.cells):{};});if(current.referenceInputs){saved.referenceInputs=current.referenceInputs;}}
    if(referenceDurationPolicy!=="legacy"||referenceDurationMother){saved.referenceDuration=HuaiDJReferenceDuration.configuration({version:1,policy:referenceDurationPolicy,mother:referenceDurationMother,cells:referenceDurationPolicy==="strict"?durationSaveCells():referenceDurationCells});}
    return LWWorkflow.packState(saved);
}
function setvalueof(value) {
    try {
        var atoms=arguments.length===1&&Array.isArray(value)?value:Array.prototype.slice.call(arguments),text=LWWorkflow.unpackState(atoms);
        var saved = JSON.parse(text), o = saved.options;
        if (saved.schema !== 1 || !o || typeof o.minutes !== "number" || o.minutes < 3 || o.minutes > 7 ||
            !isFinite(o.minutes) || typeof o.drops !== "number" || o.drops !== Math.floor(o.drops) || o.drops < 1 || o.drops > 4 ||
            typeof o.breaks !== "number" || o.breaks !== Math.floor(o.breaks) || o.breaks < 0 || o.breaks > o.drops ||
            typeof o.kickFromStart !== "boolean" || typeof saved.customStructure !== "boolean") { return; }
        var savedDuration=HuaiDJReferenceDuration.configuration(saved.referenceDuration),safeSections = null;
        if (saved.customStructure) { LW.validateSections(saved.sections); safeSections = saved.sections.map(copySection); }
        var referenceSha=saved.referenceSourceSha256;
        if(referenceSha!==null&&typeof referenceSha!=="undefined"&&(typeof referenceSha!=="string"||!/^[a-f0-9]{64}$/.test(referenceSha))){return;}
        if(typeof saved.referenceManualGuide!=="undefined"&&typeof saved.referenceManualGuide!=="boolean"){return;}
        var appliedGuide=typeof saved.referenceAppliedGuide==="undefined"?null:safeAppliedReferenceGuide(saved.referenceAppliedGuide);
        if(appliedGuide&&(!referenceSha||saved.referenceManualGuide!==true||!safeSections||!isReferenceStructure(safeSections)||appliedGuide.sourceSha256!==referenceSha)){return;}
        var referenceInputs=typeof saved.referenceInputs==="undefined"?null:safeReferenceInputs(saved.referenceInputs);
        var shape = typeof o.shape === "undefined" ? "classic" : o.shape;
        var fullness = typeof o.fullness === "undefined" ? "auto" : o.fullness;
        var inputMode = typeof o.inputMode === "undefined" ? "arrangement" : o.inputMode;
        var sceneIndex = typeof o.sceneIndex === "undefined" ? 0 : o.sceneIndex;
        var sourceTiming = typeof o.sourceTiming === "undefined" ? "preserve" : o.sourceTiming;
        var repeatTail = typeof o.repeatTail === "undefined" ? "preserve" : o.repeatTail;
        var viewMode = typeof o.viewMode === "undefined" ? "advanced" : o.viewMode;
        var helpLanguage=["auto","zh","en","bilingual"].indexOf(o.helpLanguage)>=0?o.helpLanguage:"auto";
        var uiTheme=["night","day"].indexOf(o.uiTheme)>=0?o.uiTheme:"night";
        LW.guidedPreset(shape);
        if (["auto","lean","full"].indexOf(fullness) < 0 || ["arrangement","session"].indexOf(inputMode) < 0 ||
            typeof sceneIndex !== "number" || !isFinite(sceneIndex) || sceneIndex !== Math.floor(sceneIndex) || sceneIndex < 0 || sceneIndex > 4095 || ["preserve","loop-bank"].indexOf(sourceTiming)<0 || ["preserve","section-end"].indexOf(repeatTail)<0 || ["guided","advanced"].indexOf(viewMode)<0) { return; }
        if(typeof saved.motifBindingRequired!=="undefined"&&typeof saved.motifBindingRequired!=="boolean"){return;}
        var nextConfig = {schema: 1, options: {minutes:o.minutes,drops:o.drops,breaks:o.breaks,kickFromStart:o.kickFromStart,
            shape:shape,fullness:fullness,inputMode:inputMode,sceneIndex:sceneIndex,sourceTiming:sourceTiming,repeatTail:repeatTail,viewMode:viewMode,helpLanguage:helpLanguage,uiTheme:uiTheme},
            customStructure:saved.customStructure,sections:safeSections,workflow:LWWorkflow.safeState(saved.workflow)};
        if(typeof saved.referenceDuration!=="undefined"){nextConfig.referenceDuration=savedDuration;}
        if(referenceSha&&safeSections&&safeSections.some(function(s){return s.type==="REFERENCE";})){nextConfig.referenceSourceSha256=referenceSha;}
        if(saved.referenceManualGuide===true&&safeSections&&isReferenceStructure(safeSections)){nextConfig.referenceManualGuide=true;}
        if(appliedGuide){nextConfig.referenceAppliedGuide=appliedGuide;}
        if(referenceInputs){nextConfig.referenceInputs=referenceInputs;}
        if(saved.motifBindingRequired===true||tempMotif.required){nextConfig.motifBindingRequired=true;}
        // Commit only fully validated intent. A recall is not continuation of
        // an old paced write/cleanup run, even when this JS context stays alive.
        pendingConfig = nextConfig;
        quiesceForConfigRecall();
        // Live IDs, queues, ownership manifests and action values are ignored.
    } catch (e) { /* Invalid or older state never grants an action or write. */ }
}
function quiesceForConfigRecall() {
    disposeJob();busy=false;queue=[];cursor=0;clearQueue=[];clearRetained=[];progress=0;
    audioGeneration++;audioReadQueue=[];
    // Keep an in-flight buffer read quarantined until its old callback arrives;
    // its old generation can never apply descriptors to the new source binding.
    if(audioPending){audioPending.cancelled=true;}
    resetReferenceAnalysis(true);
    if(pendingConfig.motifBindingRequired){tempMotif.required=true;}
    motifInvalidate("Saved settings recalled; Read and bind again.");tempReadAvailable=false;
    recordRun();history=LWWorkflow.safeHistory(history);
    manifest=null;model=null;plan=null;lastSnapshot=null;sourceGuards={};audioFeatures={};
    sessionPreview=null;playbackPlan=null;participationChanges=null;variants={};importSelection=null;
    referenceDurationApplied=false;referenceDurationPreview=null;referenceDurationBoundContext="";referenceDurationCellsBound=false;
    previewStale=true;staleReason="Saved settings recalled; a fresh Read is required.";
    status="Saved settings staged. Click Read to apply them. Existing output clips are retained for manual inspection.";
    errorText="";phaseCode=1;
    // Cold state delivery remains data-only. Warm delivery updates only UI and
    // cancellation outlets; no identity/snapshot/API read or native clip write.
    if(baseReady){outlet(2,"reset_actions");emit();}
}
