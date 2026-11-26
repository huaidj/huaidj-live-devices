/* 坏DJ / HuaiDJ whole-source binding lifecycle. Pure ES5, no host/file access.
 * Recipes are runtime data, never write permission or saved Live IDs.
 */
var HuaiDJReferenceMaterialRuntime = (function () {
    "use strict";
    var OWN = Object.prototype.hasOwnProperty;
    function fail(message) { throw new Error("Source clips: " + message); }
    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function canonicalPath(value) {
        if (typeof value !== "string" || !value || /[\u0000-\u001f\u007f]/.test(value)) { fail("An original audio path is required."); }
        var text=value.replace(/\\/g,"/"),prefix,parts=[];
        if (/^[A-Za-z]:\//.test(text)) { prefix=text.charAt(0).toUpperCase()+":/";text=text.slice(3); }
        else if(text.charAt(0)==="/"&&text.charAt(1)!=="/"){prefix="/";text=text.slice(1);}
        else { fail("An absolute local audio path is required."); }
        text.split("/").forEach(function(part){if(!part||part==="."){return;}if(part===".."){if(!parts.length){fail("Audio path leaves its root.");}parts.pop();}else{if(part.indexOf(":")>=0||/[<>\"|?*]/.test(part)){fail("Ordinary audio file paths are required.");}parts.push(part);}});
        if(!parts.length){fail("An audio file path is required.");}return prefix+parts.join("/");
    }
    function selected(rows) { return rows.filter(function(row){return row.activityId==="source-clips";}); }
    function create(core,reference,material) {
        var compiler=material.create(core,reference);
        function trackBinding(track,profile,templates,threshold){
            if(!track||track.isMidi||!track.clips.length){fail("Choose an included audio track with complete source clips.");}
            if(!profile||!profile.analysis.sourceReuse||profile.analysis.sourceReuse.accepted!==true){fail("Analyze the known original source files before selecting whole clips.");}
            var metadata=profile.analysis.templateSources||[],seen={},sources=[];
            track.clips.forEach(function(clip){
                var p=canonicalPath(clip.filePath);if(OWN.call(seen,p)){return;}seen[p]=true;
                var matches=templates.filter(function(t){return canonicalPath(t.path)===p;});
                if(matches.length!==1){fail("Every file on this track needs one exact analyzed source binding.");}
                var meta=metadata.filter(function(t){return t.id===matches[0].id;});
                if(meta.length!==1||meta[0].name!==p.slice(p.lastIndexOf("/")+1)){fail("Analyzed source identity differs from this file.");}
                sources.push({templateId:meta[0].id,filePath:p,sha256:meta[0].sha256});
            });
            if(!sources.length||sources.length>8){fail("Bind one to eight original files per audio track.");}
            return {trackId:track.id,threshold:threshold,sources:sources};
        }
        function availability(track,profile,templates){try{trackBinding(track,profile,templates||[],0.5);return {available:true,reason:""};}catch(e){return {available:false,reason:String(e.message||e)};}}
        function compile(model,profile,rows,templates,settings){
            var chosen=selected(rows);if(!chosen.length){return null;}
            if(settings.sourceTiming!=="preserve"||settings.repeatTail!=="preserve"||settings.inputMode!=="arrangement"||settings.motifContract||model.kickAware){fail("Whole-source selection requires Arrangement, Preserve timing and Preserve repeats, no explicit Kick source and no temporary motif binding.");}
            var bindings={version:1,referenceSha256:profile.source.sha256,tracks:chosen.map(function(row){return trackBinding(model.tracks.filter(function(t){return t.id===row.trackId;})[0],profile,templates,row.threshold);})};
            var scratch=copy(settings);
            ["currentPlan","sourceBlockBySection","sourceWindowByCell","lockedCells","locks","referenceCells","energyArc","alwaysBaselinePlan"].forEach(function(k){delete scratch[k];});
            // The frozen compiler's scratch plan only derives source windows.
            // Actual model, kick policy, timing and host plan are never replaced.
            scratch.kickAware=false;scratch.sourceTrackIds=model.sourceTrackIds.slice();scratch.protectedTrackIds=model.protectedTrackIds.slice();
            var result=compiler.compile(model.snapshot,profile,bindings,scratch,{});
            compiler.assertCurrent(model.snapshot,profile,result);
            return {schema:"huaidj.reference-material-runtime/1",nativeWriteAuthority:false,bindings:copy(bindings),sourceTrackIds:model.sourceTrackIds.slice(),snapshotCanonical:JSON.stringify(model.snapshot),profileCanonical:JSON.stringify(reference.validateProfile(profile)),cells:copy(result.referenceCells),windows:copy(result.sourceWindowByCell),evidence:copy(result.evidence)};
        }
        function current(recipe,model,profile){return !!recipe&&!!model&&!!profile&&recipe.nativeWriteAuthority===false&&JSON.stringify(recipe.sourceTrackIds)===JSON.stringify(model.sourceTrackIds)&&recipe.snapshotCanonical===JSON.stringify(model.snapshot)&&recipe.profileCanonical===JSON.stringify(reference.validateProfile(profile));}
        function windows(recipe,sections){var ids={},result={};sections.forEach(function(s){ids[String(s.id)]=true;});if(recipe){Object.keys(recipe.windows).forEach(function(k){if(ids[k.slice(k.lastIndexOf(":")+1)]){result[k]=copy(recipe.windows[k]);}});}return result;}
        function merge(settings,recipe,model,sections,profile){
            var out=copy(settings);if(!recipe){return out;}
            if(!current(recipe,model,profile)){fail("Source or reference changed. Read, analyze and Apply the explicit bindings again.");}
            if(settings.sourceTiming!=="preserve"||settings.repeatTail!=="preserve"||settings.inputMode!=="arrangement"||settings.motifContract){fail("Whole-source selection requires Arrangement and Preserve timing/repeats without a temporary motif.");}
            var allowed={},generated=windows(recipe,sections);sections.forEach(function(s){if(s.type!=="REFERENCE"){fail("Whole-source selection needs reference sections.");}allowed[String(s.id)]=true;});
            out.referenceCells=copy(out.referenceCells||{});out.sourceWindowByCell=copy(out.sourceWindowByCell||{});
            Object.keys(recipe.cells).forEach(function(k){if(allowed[k.slice(k.lastIndexOf(":")+1)]){out.referenceCells[k]=recipe.cells[k];}});
            Object.keys(generated).forEach(function(k){if(!OWN.call(out.sourceWindowByCell,k)&&!(out.lockedCells&&out.lockedCells[k]===false)){out.sourceWindowByCell[k]=generated[k];}});
            return out;
        }
        function userWindowsAfterRegenerate(next,prior,locks){
            var before=prior||{},result=copy(before);Object.keys(next||{}).forEach(function(k){var split=k.lastIndexOf(":"),track=k.slice(0,split),section=k.slice(split+1);if(!OWN.call(before,k)&&((locks.tracks&&locks.tracks[track])||(locks.sections&&locks.sections[section]))){result[k]=copy(next[k]);}});return result;
        }
        return {availability:availability,compile:compile,current:current,merge:merge,windows:windows,userWindowsAfterRegenerate:userWindowsAfterRegenerate};
    }
    return {VERSION:"0.1.0",create:create};
}());
if(typeof module!=="undefined"&&module.exports){module.exports=HuaiDJReferenceMaterialRuntime;}
