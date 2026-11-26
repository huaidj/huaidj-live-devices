/* LoopWeaver reference-profile contract 0.1.0. ES5; pure data, no file or host access. */
var LoopWeaverReference = (function () {
    "use strict";
    var VERSION = "0.1.0", SCHEMA = "loopweaver.reference/1", MAX_JSON_BYTES = 1048576;
    var MAX_SAFE_INTEGER = 9007199254740991, MAX_GRID_POINTS = 6002;
    var OWN = Object.prototype.hasOwnProperty;

    function fail(path, reason) {
        var error = new Error("Reference profile " + path + ": " + reason + ".");
        error.name = "ReferenceProfileError";
        throw error;
    }
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function plain(value) {
        if (value === null || typeof value !== "object" || Array.isArray(value)) { return false; }
        var prototype = Object.getPrototypeOf(value);
        return prototype === Object.prototype || prototype === null;
    }
    function object(value, path) {
        if (!plain(value)) { fail(path, "expected a plain JSON object"); }
        return value;
    }
    function required(value, key, path) {
        if (!OWN.call(value, key)) { fail(path + "." + key, "required field is missing"); }
        return value[key];
    }
    function number(value, path, minimum, maximum, integer) {
        if (!finite(value) || value < minimum || value > maximum || (integer && Math.floor(value) !== value)) {
            fail(path, "expected " + (integer ? "an integer" : "a finite number") + " in [" + minimum + ", " + maximum + "]");
        }
        return value;
    }
    function positive(value, path, maximum, integer) {
        number(value, path, 0, maximum, integer);
        if (value <= 0) { fail(path, "must be greater than zero"); }
        return value;
    }
    function text(value, path, maximum, multiline) {
        if (typeof value !== "string" || !value.trim().length || value.length > maximum ||
                (multiline ? /\u0000/.test(value) : /[\u0000-\u001f\u007f]/.test(value))) {
            fail(path, "expected nonempty text of at most " + maximum + " characters without invalid controls");
        }
        return value;
    }
    function choice(value, path, values) {
        if (values.indexOf(value) < 0) { fail(path, "unsupported value"); }
        return value;
    }
    function exact(value, path, expected) {
        if (value !== expected) { fail(path, "expected " + String(expected)); }
        return value;
    }
    function array(value, path, minimum, maximum) {
        if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
            fail(path, "expected an array with " + minimum + " to " + maximum + " entries");
        }
        return value;
    }
    function utf8Length(value) {
        var length = 0, i, unit;
        for (i = 0; i < value.length; i++) {
            unit = value.charCodeAt(i);
            if (unit < 128) { length++; }
            else if (unit < 2048) { length += 2; }
            else if (unit >= 55296 && unit <= 56319 && i + 1 < value.length &&
                    value.charCodeAt(i + 1) >= 56320 && value.charCodeAt(i + 1) <= 57343) { length += 4; i++; }
            else { length += 3; }
        }
        return length;
    }

    // Validate the entire input, including ignored fields, before reading values
    // or allocating normalized arrays. JSON byte count excludes raw-file whitespace;
    // the caller must also enforce MAX_JSON_BYTES before parsing an imported file.
    function preflight(root) {
        var ancestors = [], count = 0, bytes = 0;
        function add(size, path) {
            bytes += size;
            if (bytes > MAX_JSON_BYTES) { fail(path, "JSON data exceeds the one-MiB UTF-8 budget"); }
        }
        function visit(value, path, depth) {
            count++;
            if (count > 100000) { fail(path, "too many JSON values"); }
            if (depth > 12) { fail(path, "JSON nesting is too deep"); }
            if (value === null) { add(4, path); return; }
            var kind = typeof value, names, descriptor, i, key, nextPath, list, index;
            if (kind === "string") {
                if (value.length > MAX_JSON_BYTES) { fail(path, "text exceeds the one-MiB transport budget"); }
                add(utf8Length(JSON.stringify(value)), path); return;
            }
            if (kind === "number") {
                if (!finite(value)) { fail(path, "non-finite numbers are not JSON data"); }
                add(JSON.stringify(value).length, path); return;
            }
            if (kind === "boolean") { add(value ? 4 : 5, path); return; }
            if (kind !== "object") { fail(path, "expected JSON data, not executable or unsupported values"); }
            list = Array.isArray(value);
            if (list) {
                if (Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_GRID_POINTS) {
                    fail(path, "expected a bounded ordinary JSON array");
                }
            } else { object(value, path); }
            if (ancestors.indexOf(value) >= 0) { fail(path, "cyclic JSON data is not supported"); }
            if (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(value).length) {
                fail(path, "symbol properties are not JSON data");
            }
            names = Object.getOwnPropertyNames(value);
            if ((!list && names.length > 64) || (list && names.length !== value.length + 1)) {
                fail(path, "too many object keys or non-JSON array properties");
            }
            for (i = 0; i < names.length; i++) {
                key = names[i]; nextPath = path + "." + key.slice(0, 64);
                if (key === "__proto__" || key === "constructor" || key === "prototype") { fail(nextPath, "unsafe key"); }
                descriptor = Object.getOwnPropertyDescriptor(value, key);
                if (!descriptor || !OWN.call(descriptor, "value")) { fail(nextPath, "accessor properties are not JSON data"); }
                if (list && key === "length") { continue; }
                if (!descriptor.enumerable) { fail(nextPath, "hidden properties are not JSON data"); }
                if (list) {
                    index = Number(key);
                    if (String(index) !== key || index < 0 || Math.floor(index) !== index || index >= value.length) {
                        fail(nextPath, "non-index array property");
                    }
                }
            }
            ancestors.push(value);
            add(2, path);
            if (list) {
                add(Math.max(0, value.length - 1), path);
                for (i = 0; i < value.length; i++) {
                    if (!OWN.call(value, i)) { fail(path, "sparse arrays are not supported"); }
                    visit(value[i], path + "[" + i + "]", depth + 1);
                }
            } else {
                add(Math.max(0, names.length - 1), path);
                for (i = 0; i < names.length; i++) {
                    key = names[i]; nextPath = path + "." + key.slice(0, 64);
                    if (key.length > MAX_JSON_BYTES) { fail(nextPath, "key exceeds the one-MiB transport budget"); }
                    add(utf8Length(JSON.stringify(key)) + 1, nextPath);
                    visit(value[key], nextPath, depth + 1);
                }
            }
            ancestors.pop();
        }
        visit(root, "$", 0);
    }

    function values(value, path, length, minimum, maximum) {
        array(value, path, length, length);
        var output = [], i;
        for (i = 0; i < value.length; i++) { output.push(number(value[i], path + "[" + i + "]", minimum, maximum, false)); }
        return output;
    }
    function booleans(value, path, length) {
        array(value, path, length, length);
        return value.map(function (item, index) {
            if (typeof item !== "boolean") { fail(path + "[" + index + "]", "expected a Boolean known-evidence flag"); }
            return item;
        });
    }
    function timestamps(value, path, duration, grid) {
        array(value, path, grid ? 2 : 0, grid ? MAX_GRID_POINTS : 6000);
        var output = [], previous = -1, i, current;
        for (i = 0; i < value.length; i++) {
            current = number(value[i], path + "[" + i + "]", 0, duration, false);
            if (current <= previous || (!grid && current === duration)) { fail(path, "timestamps must strictly increase inside the source"); }
            output.push(current); previous = current;
        }
        if (grid && (output[0] !== 0 || output[output.length - 1] !== duration)) {
            fail(path, "grid must start at zero and end at the exact source duration");
        }
        return output;
    }
    function validateProfile(value) {
        preflight(value); object(value, "$");
        var source = object(required(value, "source", "$"), "source");
        var analysis = object(required(value, "analysis", "$"), "analysis");
        var features = object(required(value, "features", "$"), "features");
        var duration = positive(required(source, "durationSeconds", "source"), "source.durationSeconds", 900, false);
        var sha = required(source, "sha256", "source");
        if (typeof sha !== "string" || !/^[a-fA-F0-9]{64}$/.test(sha)) { fail("source.sha256", "expected 64 hexadecimal SHA-256 characters"); }
        var warnings = array(required(analysis, "warnings", "analysis"), "analysis.warnings", 0, 64);
        var warningCopy = [], i;
        for (i = 0; i < warnings.length; i++) { warningCopy.push(text(warnings[i], "analysis.warnings[" + i + "]", 1024, true)); }
        var lufs = required(analysis, "integratedLufs", "analysis");
        if (lufs === null) {
            if (!warningCopy.length) { fail("analysis.integratedLufs", "unavailable loudness requires a warning"); }
        } else { number(lufs, "analysis.integratedLufs", -160, 60, false); }
        var grid = timestamps(required(value, "timeGridSeconds", "$"), "timeGridSeconds", duration, true);
        var count = grid.length - 1;
        var output = {
            schema: exact(required(value, "schema", "$"), "schema", SCHEMA),
            version: exact(required(value, "version", "$"), "version", VERSION),
            source: {
                name: text(required(source, "name", "source"), "source.name", 512, false), sha256: sha.toLowerCase(),
                bytes: positive(required(source, "bytes", "source"), "source.bytes", MAX_SAFE_INTEGER, true),
                durationSeconds: duration,
                sampleRate: number(required(source, "sampleRate", "source"), "source.sampleRate", 8000, 192000, true),
                channels: number(required(source, "channels", "source"), "source.channels", 1, 8, true)
            },
            analysis: {
                engine: exact(required(analysis, "engine", "analysis"), "analysis.engine", "librosa"),
                engineVersion: text(required(analysis, "engineVersion", "analysis"), "analysis.engineVersion", 64, false),
                method: exact(required(analysis, "method", "analysis"), "analysis.method", "mcfee-ellis-2014"),
                timeDomain: exact(required(analysis, "timeDomain", "analysis"), "analysis.timeDomain", "source-file"),
                sampleRate: exact(required(analysis, "sampleRate", "analysis"), "analysis.sampleRate", 22050),
                hopLength: exact(required(analysis, "hopLength", "analysis"), "analysis.hopLength", 512),
                tempoBpm: positive(required(analysis, "tempoBpm", "analysis"), "analysis.tempoBpm", 400, false),
                tempoOrigin: choice(required(analysis, "tempoOrigin", "analysis"), "analysis.tempoOrigin", ["estimated", "provided"]),
                groups: number(required(analysis, "groups", "analysis"), "analysis.groups", 1, 16, true),
                integratedLufs: lufs, warnings: warningCopy
            },
            beatTimesSeconds: timestamps(required(value, "beatTimesSeconds", "$"), "beatTimesSeconds", duration, false),
            timeGridSeconds: grid,
            features: {
                rmsDb: values(required(features, "rmsDb", "features"), "features.rmsDb", count, -160, 60),
                onsetStrength: values(required(features, "onsetStrength", "features"), "features.onsetStrength", count, 0, 1000000)
            },
            activities: [], segments: []
        };
        var activities = array(required(value, "activities", "$"), "activities", 0, 16);
        var seenActivities = {}, activity, activityPath, id;
        for (i = 0; i < activities.length; i++) {
            activityPath = "activities[" + i + "]"; activity = object(activities[i], activityPath);
            id = required(activity, "id", activityPath);
            var activityKind = choice(required(activity, "kind", activityPath), activityPath + ".kind",
                ["component-estimate", "provided-stem", "separated-stem-estimate", "source-template-estimate"]);
            if (activityKind === "source-template-estimate") {
                if (typeof id !== "string" || !/^template-[a-z][a-z0-9_-]{0,31}$/.test(id)) { fail(activityPath + ".id", "expected a bounded per-template activity identity"); }
            } else { choice(id, activityPath + ".id", ["harmonic", "percussive", "low-frequency", "drums", "bass", "vocals", "other"]); }
            if (OWN.call(seenActivities, id)) { fail(activityPath + ".id", "duplicate activity identity"); }
            seenActivities[id] = true;
            var normalizedActivity = {id: id,
                kind: activityKind,
                values: values(required(activity, "values", activityPath), activityPath + ".values", count, 0, 1)};
            if (normalizedActivity.kind === "source-template-estimate") {
                normalizedActivity.known = booleans(required(activity, "known", activityPath), activityPath + ".known", count);
            }
            output.activities.push(normalizedActivity);
        }
        if(OWN.call(analysis,"stemSources")){
            var stems=array(analysis.stemSources,"analysis.stemSources",0,4),seenStems={};output.analysis.stemSources=[];
            for(i=0;i<stems.length;i++){
                var stemPath="analysis.stemSources["+i+"]",stem=object(stems[i],stemPath);
                var stemId=choice(required(stem,"id",stemPath),stemPath+".id",["drums","bass","vocals","other"]);
                if(OWN.call(seenStems,stemId)){fail(stemPath,"duplicate stem provenance");}seenStems[stemId]=true;
                if(!output.activities.some(function(a){return a.id===stemId&&a.kind==="provided-stem";})){fail(stemPath,"source must match a provided-stem activity");}
                var stemSha=required(stem,"sha256",stemPath),stemRate=number(required(stem,"sampleRate",stemPath),stemPath+".sampleRate",8000,192000,true);
                if(typeof stemSha!=="string"||!/^[a-fA-F0-9]{64}$/.test(stemSha)){fail(stemPath+".sha256","expected SHA-256 hex");}
                var stemDuration=positive(required(stem,"durationSeconds",stemPath),stemPath+".durationSeconds",900,false);
                if(Math.abs(stemDuration-duration)>1/stemRate+1e-9){fail(stemPath+".durationSeconds","stem must be aligned to the complete reference duration");}
                output.analysis.stemSources.push({id:stemId,name:text(required(stem,"name",stemPath),stemPath+".name",512,false),sha256:stemSha.toLowerCase(),
                    bytes:positive(required(stem,"bytes",stemPath),stemPath+".bytes",1073741824,true),durationSeconds:stemDuration,sampleRate:stemRate,
                    channels:number(required(stem,"channels",stemPath),stemPath+".channels",1,8,true),method:exact(required(stem,"method",stemPath),stemPath+".method","librosa.effects.split"),
                    topDb:positive(required(stem,"topDb",stemPath),stemPath+".topDb",120,false),frameLength:exact(required(stem,"frameLength",stemPath),stemPath+".frameLength",2048),
                    hopLength:exact(required(stem,"hopLength",stemPath),stemPath+".hopLength",512),analysisSampleRate:exact(required(stem,"analysisSampleRate",stemPath),stemPath+".analysisSampleRate",22050)});
            }
        }
        var templateActivities = output.activities.filter(function (a) { return a.kind === "source-template-estimate"; });
        if (OWN.call(analysis, "sourceReuse") || OWN.call(analysis, "templateSources") || templateActivities.length) {
            var reuse = object(required(analysis, "sourceReuse", "analysis"), "analysis.sourceReuse");
            var accepted = required(reuse, "accepted", "analysis.sourceReuse"), configSha = required(reuse, "configSha256", "analysis.sourceReuse"), certificationSha = required(reuse, "certificationSha256", "analysis.sourceReuse");
            if (typeof accepted !== "boolean") { fail("analysis.sourceReuse.accepted", "expected Boolean"); }
            if (typeof configSha !== "string" || !/^[a-fA-F0-9]{64}$/.test(configSha)) { fail("analysis.sourceReuse.configSha256", "expected SHA-256 hex"); }
            if (typeof certificationSha !== "string" || !/^[a-fA-F0-9]{64}$/.test(certificationSha)) { fail("analysis.sourceReuse.certificationSha256", "expected SHA-256 hex"); }
            output.analysis.sourceReuse = {
                method: exact(required(reuse, "method", "analysis.sourceReuse"), "analysis.sourceReuse.method", "whole-waveform-gram-nnls/1"),
                configSha256: configSha.toLowerCase(),
                certificationSha256: certificationSha.toLowerCase(),
                relativeResidualRms: number(required(reuse, "relativeResidualRms", "analysis.sourceReuse"), "analysis.sourceReuse.relativeResidualRms", 0, 2, false),
                unknownDurationFraction: number(required(reuse, "unknownDurationFraction", "analysis.sourceReuse"), "analysis.sourceReuse.unknownDurationFraction", 0, 1, false),
                accepted: accepted
            };
            if (accepted && (output.analysis.sourceReuse.relativeResidualRms > 0.35 || output.analysis.sourceReuse.unknownDurationFraction > 0.02)) {
                fail("analysis.sourceReuse", "accepted source reuse exceeds its frozen residual or unknown-duration gate");
            }
            if (!accepted && templateActivities.length) { fail("activities", "refused source reuse cannot publish template activity curves"); }
            var templates = array(required(analysis, "templateSources", "analysis"), "analysis.templateSources", 1, 8), templateIds = {};
            output.analysis.templateSources = templates.map(function (item, index) {
                var path = "analysis.templateSources[" + index + "]", template = object(item, path), templateId = required(template, "id", path);
                if (typeof templateId !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(templateId) || OWN.call(templateIds, "$" + templateId)) { fail(path + ".id", "expected a unique bounded template identity"); }
                templateIds["$" + templateId] = true;
                var role = choice(required(template, "role", path), path + ".role", ["drums", "bass", "vocals", "other"]), templateSha = required(template, "sha256", path);
                if (output.activities.some(function (a) { return a.id === role && a.kind === "provided-stem"; })) { fail(path + ".role", "template and provided-stem roles must not overlap"); }
                if (typeof templateSha !== "string" || !/^[a-fA-F0-9]{64}$/.test(templateSha)) { fail(path + ".sha256", "expected SHA-256 hex"); }
                return {id: templateId, role: role, name: text(required(template, "name", path), path + ".name", 512, false), sha256: templateSha.toLowerCase(),
                    bytes: positive(required(template, "bytes", path), path + ".bytes", 1073741824, true),
                    durationSeconds: positive(required(template, "durationSeconds", path), path + ".durationSeconds", 900, false),
                    sampleRate: number(required(template, "sampleRate", path), path + ".sampleRate", 8000, 192000, true),
                    channels: number(required(template, "channels", path), path + ".channels", 1, 8, true)};
            });
            templateActivities.forEach(function (a) { if (!OWN.call(templateIds, "$" + a.id.slice(9))) { fail("activities", "template curve has no matching source identity provenance"); } });
            if (accepted) { output.analysis.templateSources.forEach(function (template) {
                if (!templateActivities.some(function (a) { return a.id === "template-" + template.id; })) { fail("activities", "accepted source reuse is missing a requested per-template activity curve"); }
            }); }
        }
        var segments = array(required(value, "segments", "$"), "segments", 1, 64);
        var seenSegments = {}, segment, segmentPath, start, end, previous = 0;
        for (i = 0; i < segments.length; i++) {
            segmentPath = "segments[" + i + "]"; segment = object(segments[i], segmentPath);
            id = required(segment, "id", segmentPath);
            if (typeof id !== "string" || id.length > 32 || !/^r[0-9]+$/.test(id) || OWN.call(seenSegments, id)) {
                fail(segmentPath + ".id", "expected a unique r-number identity");
            }
            seenSegments[id] = true;
            start = number(required(segment, "startSeconds", segmentPath), segmentPath + ".startSeconds", 0, duration, false);
            end = number(required(segment, "endSeconds", segmentPath), segmentPath + ".endSeconds", 0, duration, false);
            if (start !== previous || end <= start) { fail(segmentPath, "segments must be positive, contiguous and non-overlapping"); }
            previous = end;
            output.segments.push({id: id, label: text(required(segment, "label", segmentPath), segmentPath + ".label", 64, false),
                startSeconds: start, endSeconds: end,
                energy: number(required(segment, "energy", segmentPath), segmentPath + ".energy", 0, 1, false)});
        }
        if (previous !== duration) { fail("segments", "segments must cover the exact source duration"); }
        return output;
    }
    function activityRegions(profile,regions){
        if(typeof regions==="undefined"){return profile.segments;}
        preflight(regions);array(regions,"regions",0,64);var seen={};
        return regions.map(function(r,i){var path="regions["+i+"]";object(r,path);
            if(Object.keys(r).some(function(k){return ["id","label","startSeconds","endSeconds"].indexOf(k)<0;})){fail(path,"unsupported interval field");}
            var id=required(r,"id",path),idText=String(id);
            if(!((finite(id)&&id>0&&Math.floor(id)===id&&id<=MAX_SAFE_INTEGER)||(typeof id==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)&&["constructor","prototype","__proto__"].indexOf(id)<0))||OWN.call(seen,"$"+idText)){fail(path+".id","expected a unique section identity");}seen["$"+idText]=true;
            var start=number(required(r,"startSeconds",path),path+".startSeconds",0,profile.source.durationSeconds,false),end=number(required(r,"endSeconds",path),path+".endSeconds",0,profile.source.durationSeconds,false);
            if(end<=start){fail(path,"reference intervals must have positive duration");}
            return {id:id,label:OWN.call(r,"label")?text(r.label,path+".label",64,false):idText,startSeconds:start,endSeconds:end};
        });
    }
    function summarizeActivities(value,regions) {
        var profile=validateProfile(value), grid=profile.timeGridSeconds, count=grid.length-1, selected=activityRegions(profile,regions);
        var result={sourceSha256:profile.source.sha256,timeDomain:profile.analysis.timeDomain,
            method:"duration-weighted-input-fractions",durationSeconds:profile.source.durationSeconds,
            segments:selected.map(function(s){return {id:s.id,label:s.label,startSeconds:s.startSeconds,endSeconds:s.endSeconds,durationSeconds:s.endSeconds-s.startSeconds};}),activities:[]};
        // Integrate piecewise-constant input fractions over exact overlap time.
        // This is aggregation of the analyzer's evidence, not a stem detector,
        // probability calibration, threshold decision, or Live write permission.
        profile.activities.forEach(function(activity){
            var total=0,peak=0,rows=[],cached={};
            for(var n=0;n<count;n++){total+=activity.values[n]*(grid[n+1]-grid[n]);peak=Math.max(peak,activity.values[n]);}
            selected.forEach(function(segment){
                var start=segment.startSeconds,end=segment.endSeconds,weighted=0,covered=0,minimum=1,maximum=0;
                var cacheKey="$"+start+"|"+end,prior=cached[cacheKey];
                if(prior){rows.push({sectionId:segment.id,coveredSeconds:prior.coveredSeconds,knownCoverage:prior.knownCoverage,mean:prior.mean,minimum:prior.minimum,maximum:prior.maximum});return;}
                var low=0,high=count;while(low<high){var middle=Math.floor((low+high)/2);if(grid[middle+1]<=start){low=middle+1;}else{high=middle;}}
                var j=low,unknown=0;
                while(j<count&&grid[j]<end){
                    var overlap=Math.min(end,grid[j+1])-Math.max(start,grid[j]);
                    if(overlap>0){var fraction=activity.values[j];weighted+=fraction*overlap;covered+=overlap;minimum=Math.min(minimum,fraction);maximum=Math.max(maximum,fraction);if(activity.known&&activity.known[j]===false){unknown+=overlap;}}
                    j++;
                }
                if(covered<=0){fail("activities", "a section has no covered analysis interval");}
                // Keep even a tiny nonzero unknown overlap below one after
                // floating-point rounding; it must never authorize an OFF cell.
                var row={sectionId:segment.id,coveredSeconds:covered,knownCoverage:unknown>0?Math.max(0,Math.min(0.9999999999999999,1-unknown/(end-start))):1,mean:Math.max(0,Math.min(1,weighted/(end-start))),minimum:minimum,maximum:maximum};rows.push(row);cached[cacheKey]=row;
            });
            result.activities.push({id:activity.id,kind:activity.kind,mean:Math.max(0,Math.min(1,total/profile.source.durationSeconds)),peak:peak,segments:rows});
        });
        return result;
    }
    function mapLayers(value,mappings,regions) {
        if(typeof mappings==="undefined"){mappings=[];}preflight(mappings);array(mappings,"mappings",0,32);
        var summary=summarizeActivities(value,regions),result={sourceSha256:summary.sourceSha256,method:"duration-weighted-relative-activity",cells:{},evidence:[]},seen={};
        mappings.forEach(function(mapping,index){
            var path="mappings["+index+"]";object(mapping,path);
            if(Object.keys(mapping).some(function(k){return ["trackId","activityId","threshold"].indexOf(k)<0;})){fail(path,"unsupported mapping field");}
            var id=required(mapping,"trackId",path),idText=String(id);
            if(!((finite(id)&&id>0&&Math.floor(id)===id&&id<=MAX_SAFE_INTEGER)||(typeof id==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)&&["constructor","prototype","__proto__"].indexOf(id)<0))){fail(path+".trackId","expected a valid material identity");}
            if(OWN.call(seen,"$"+idText)){fail(path,"duplicate material mapping");}seen["$"+idText]=true;
            var activityId=required(mapping,"activityId",path),threshold=number(required(mapping,"threshold",path),path+".threshold",0,1,false);
            if(activityId==="none"){return;}
            var stream=summary.activities.filter(function(a){return a.id===activityId;})[0];
            if(!stream){fail(path+".activityId","selected reference activity is unavailable");}
            stream.segments.forEach(function(row){
                var relative=stream.peak>0?Math.max(0,Math.min(1,row.mean/stream.peak)):0;
                if(stream.kind==="source-template-estimate"&&row.knownCoverage<1){
                    result.evidence.push({trackId:id,sectionId:row.sectionId,activityId:stream.id,kind:stream.kind,mean:row.mean,peak:stream.peak,relative:relative,threshold:threshold,knownCoverage:row.knownCoverage,on:null,reason:"source-template-unknown-coverage"});
                    return;
                }
                // A user-adjustable arrangement threshold, not a learned
                // instrument detector. Numerical tolerance keeps flat streams
                // flat; an exactly zero stream never creates an active layer.
                var on=stream.peak>0&&row.mean>0&&relative+1e-12>=threshold;
                result.cells[idText+":"+row.sectionId]=on;
                result.evidence.push({trackId:id,sectionId:row.sectionId,activityId:stream.id,kind:stream.kind,mean:row.mean,peak:stream.peak,relative:relative,threshold:threshold,on:on});
            });
        });
        return result;
    }
    return {VERSION: VERSION, SCHEMA: SCHEMA, MAX_JSON_BYTES: MAX_JSON_BYTES, validateProfile: validateProfile, summarizeActivities:summarizeActivities, mapLayers:mapLayers};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LoopWeaverReference; }
