/* LoopWeaver reference client 0.1.0. Pure ES5 state machine; effects are injected. */
var LoopWeaverReferenceClient = (function () {
    "use strict";
    var VERSION = "0.1.0", instanceSequence = 0;
    var OWN = Object.prototype.hasOwnProperty, ID = /^[a-f0-9]{32}$/;
    // Canonical JSON budget. The injected transport/service must still enforce
    // their actual wire encoding; native Dict whitespace/escaping is separate.
    var STEM_IDS = ["drums", "bass", "vocals", "other"], MAX_POST_BYTES = 8192;
    var JOB_STATES = ["queued", "running", "completed", "failed", "cancelling", "cancelled"];
    function failArgument(message) { var error = new Error("Reference client: " + message); error.name = "ReferenceClientError"; throw error; }
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function plain(value) { if (!value || typeof value !== "object" || Array.isArray(value)) { return false; } var prototype = Object.getPrototypeOf(value); return prototype === Object.prototype || prototype === null; }
    function record(value, allowed, label) {
        if (!plain(value)) { failArgument(label + " must be a plain object."); }
        var keys = Object.getOwnPropertyNames(value);
        if (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(value).length) { failArgument(label + " must not contain symbol fields."); }
        if (keys.length > 32) { failArgument(label + " has too many fields."); }
        keys.forEach(function (key) {
            if (["__proto__", "constructor", "prototype"].indexOf(key) >= 0 || (allowed && allowed.indexOf(key) < 0)) { failArgument(label + " has an unsupported field."); }
            var descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (!descriptor || !OWN.call(descriptor, "value") || !descriptor.enumerable) { failArgument(label + " must contain enumerable data fields, not accessors."); }
        });
        return value;
    }
    function string(value, maximum, label) {
        if (typeof value !== "string" || !value.trim().length || value.length > maximum || /[\u0000-\u001f\u007f]/.test(value)) { failArgument(label + " must be bounded nonempty text."); }
        return value;
    }
    function boolean(value, label) { if (value === false || value === 0) { return false; } if (value === true || value === 1) { return true; } failArgument(label + " must be Boolean or its known Max 0/1 representation."); }
    function clone(value) { return JSON.parse(JSON.stringify(value, function (key, item) { if (typeof item === "number" && !isFinite(item)) { failArgument("data contains a non-finite value."); } return item; })); }
    function localAudioPath(value, label, legacyName) {
        var source = string(value, 4096, label), windows = /^[A-Za-z]:[\\/]/.test(source);
        var normalized = windows || legacyName ? source.replace(/\\/g, "/") : source;
        var name = normalized.slice(normalized.lastIndexOf("/") + 1);
        if (source.indexOf("://") >= 0 || /^[/\\]{2}/.test(source) || !(windows || /^\/(?!\/)/.test(source)) || !name || name === "." || name === ".." || name.length > 512) { failArgument(label + " must identify an absolute local audio file."); }
        return {path: source, normalized: normalized, name: name, windows: windows};
    }
    function stemIdentity(info) {
        // Pure lexical identity only. The companion must resolve filesystem
        // aliases; this module deliberately cannot query symlinks or hardlinks.
        var root = info.windows ? info.normalized.slice(0, 2).toLowerCase() + "/" : "/", parts = [];
        info.normalized.slice(info.windows ? 3 : 1).split("/").forEach(function (part) {
            if (info.windows) { part = part.replace(/ +$/g, ""); }
            if (!part || part === ".") { return; }
            if (part === "..") { if (parts.length) { parts.pop(); } return; }
            if (info.windows) { part = part.replace(/[ .]+$/g, "").toLowerCase(); if (!part) { failArgument("Stem path has an ambiguous Windows component."); } }
            parts.push(part);
        });
        if (!parts.length) { failArgument("Stem path must identify a file."); }
        return root + parts.join("/");
    }
    function utf8Length(text) {
        var bytes = 0, i, unit;
        for (i = 0; i < text.length; i++) {
            unit = text.charCodeAt(i);
            if (unit < 128) { bytes++; }
            else if (unit < 2048) { bytes += 2; }
            else if (unit >= 55296 && unit <= 56319 && i + 1 < text.length && text.charCodeAt(i + 1) >= 56320 && text.charCodeAt(i + 1) <= 57343) { bytes += 4; i++; }
            else { bytes += 3; }
        }
        return bytes;
    }
    function submissionBody(input, tag) {
        var body = {sourcePath: input.sourcePath, groups: input.groups, clientTag: tag};
        if (input.bpm !== undefined) { body.bpm = input.bpm; }
        if (input.stems) { body.stems = clone(input.stems); body.stemTopDb = input.stemTopDb; }
        if (input.templates) { body.templates = clone(input.templates); }
        return body;
    }
    function checkedProvidedStems(profile, input) {
        var expected = input.stemNames || {}, expectedIds = Object.keys(expected), activities = profile.activities, sources = profile.analysis.stemSources;
        var provided = {}, seen = {};
        if (!Array.isArray(activities) || activities.length > 16) { failArgument("validated profile is missing bounded activity evidence."); }
        activities.forEach(function (activity) {
            record(activity, null, "validated activity");
            if (activity.kind === "provided-stem") {
                if (!OWN.call(expected, activity.id) || OWN.call(provided, activity.id)) { failArgument("profile contains an unrequested or duplicate provided-stem activity."); }
                provided[activity.id] = true;
            }
        });
        if (sources !== undefined && !Array.isArray(sources)) { failArgument("provided-stem provenance must be an array."); }
        sources = sources || [];
        if (sources.length !== expectedIds.length) { failArgument("provided-stem provenance does not match the requested stems."); }
        sources.forEach(function (source) {
            record(source, null, "provided-stem provenance");
            if (!OWN.call(expected, source.id) || OWN.call(seen, source.id) || !provided[source.id]) { failArgument("provided-stem source identity or activity does not match the request."); }
            seen[source.id] = true;
            var wanted = expected[source.id], name = string(source.name, 512, "provided-stem filename");
            if ((wanted.windows ? name.toLowerCase() : name) !== wanted.name) { failArgument("provided-stem filename does not match the requested source."); }
            if (source.method !== "librosa.effects.split" || source.topDb !== input.stemTopDb || source.frameLength !== 2048 || source.hopLength !== 512 || source.analysisSampleRate !== 22050) { failArgument("provided-stem detector parameters do not match the request."); }
            if (typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(source.sha256) || !finite(source.bytes) || source.bytes <= 0 || source.bytes > 1073741824 || Math.floor(source.bytes) !== source.bytes || !finite(source.sampleRate) || source.sampleRate < 8000 || source.sampleRate > 192000 || Math.floor(source.sampleRate) !== source.sampleRate || !finite(source.channels) || source.channels < 1 || source.channels > 8 || Math.floor(source.channels) !== source.channels || !finite(source.durationSeconds) || source.durationSeconds <= 0 || source.durationSeconds > 900 || Math.abs(source.durationSeconds - profile.source.durationSeconds) > 1 / source.sampleRate + 1e-9) { failArgument("provided-stem provenance is incomplete or is not aligned to the reference."); }
        });
        expectedIds.forEach(function (id) { if (!provided[id] || !seen[id]) { failArgument("requested provided-stem activity and source provenance are missing."); } });
    }
    function checkedSourceTemplates(profile, input) {
        var expected = input.templateNames || {}, expectedIds = Object.keys(expected), sources = profile.analysis.templateSources, reuse = profile.analysis.sourceReuse;
        var activities = profile.activities.filter(function (a) { return a.kind === "source-template-estimate"; }), seen = {}, curveIds = {};
        if (!expectedIds.length) {
            if (sources !== undefined || reuse !== undefined || activities.length) { failArgument("profile contains unrequested source-template analysis."); }
            return;
        }
        record(reuse, null, "source reuse provenance");
        if (reuse.method !== "whole-waveform-gram-nnls/1" || typeof reuse.configSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(reuse.configSha256) || typeof reuse.certificationSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(reuse.certificationSha256) || typeof reuse.accepted !== "boolean" ||
                !finite(reuse.relativeResidualRms) || reuse.relativeResidualRms < 0 || reuse.relativeResidualRms > 2 || !finite(reuse.unknownDurationFraction) || reuse.unknownDurationFraction < 0 || reuse.unknownDurationFraction > 1 ||
                (reuse.accepted && (reuse.relativeResidualRms > 0.35 || reuse.unknownDurationFraction > 0.02))) { failArgument("source reuse method or acceptance evidence is invalid."); }
        if (!Array.isArray(sources) || sources.length !== expectedIds.length) { failArgument("source-template provenance does not match the requested templates."); }
        sources.forEach(function (source) {
            record(source, null, "source-template provenance");
            if (typeof source.id !== "string" || !OWN.call(expected, "$" + source.id) || OWN.call(seen, "$" + source.id)) { failArgument("source-template identity does not match the request."); }
            seen["$" + source.id] = true;
            var wanted = expected["$" + source.id], name = string(source.name, 512, "source-template filename");
            if (source.role !== wanted.role || (wanted.windows ? name.toLowerCase() : name) !== wanted.name) { failArgument("source-template role or filename does not match the requested source."); }
            if (input.stems && OWN.call(input.stems, source.role)) { failArgument("source-template and provided-stem roles overlap."); }
            if (typeof source.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(source.sha256) || !finite(source.bytes) || source.bytes <= 0 || source.bytes > 1073741824 || Math.floor(source.bytes) !== source.bytes ||
                    !finite(source.durationSeconds) || source.durationSeconds <= 0 || source.durationSeconds > 900 || !finite(source.sampleRate) || source.sampleRate < 8000 || source.sampleRate > 192000 || Math.floor(source.sampleRate) !== source.sampleRate ||
                    !finite(source.channels) || source.channels < 1 || source.channels > 8 || Math.floor(source.channels) !== source.channels) { failArgument("source-template audio provenance is invalid."); }
            curveIds["$template-" + source.id] = true;
        });
        if (!reuse.accepted && activities.length) { failArgument("refused source reuse cannot publish source-template activity."); }
        activities.forEach(function (activity) {
            if (!OWN.call(curveIds, "$" + activity.id)) { failArgument("source-template curve has an unrequested source identity."); }
            if (!Array.isArray(activity.known) || !Array.isArray(activity.values) || activity.known.length !== activity.values.length || activity.known.some(function (v) { return typeof v !== "boolean"; })) { failArgument("source-template curve has incomplete known-evidence flags."); }
        });
        if (reuse.accepted) { expectedIds.forEach(function (key) {
            if (!activities.some(function (a) { return a.id === "template-" + key.slice(1); })) { failArgument("accepted source reuse is missing a requested per-template activity."); }
        }); }
    }
    function checkedSummary(profile, input) {
        record(profile, null, "validated profile"); record(profile.source, null, "validated profile source"); record(profile.analysis, null, "validated profile analysis");
        if (profile.schema !== "loopweaver.reference/1" || profile.source.name !== input.sourceName) { failArgument("completed profile source name or schema does not match the request."); }
        if (typeof profile.source.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(profile.source.sha256) || !finite(profile.source.durationSeconds) || profile.source.durationSeconds <= 0 || profile.source.durationSeconds > 900 || !finite(profile.analysis.tempoBpm) || profile.analysis.tempoBpm <= 0 || profile.analysis.tempoBpm > 400 || !finite(profile.analysis.groups) || profile.analysis.groups !== Math.floor(profile.analysis.groups) || profile.analysis.groups < 1 || profile.analysis.groups > 16 || (profile.analysis.integratedLufs !== null && (!finite(profile.analysis.integratedLufs) || profile.analysis.integratedLufs < -160 || profile.analysis.integratedLufs > 60)) || !Array.isArray(profile.segments) || profile.segments.length < 1 || profile.segments.length > 64) { failArgument("profile validator returned incomplete summary data."); }
        checkedProvidedStems(profile, input);
        checkedSourceTemplates(profile, input);
        return {name: profile.source.name, sha256: profile.source.sha256, durationSeconds: profile.source.durationSeconds, tempoBpm: profile.analysis.tempoBpm, integratedLufs: profile.analysis.integratedLufs, segmentCount: profile.segments.length, groups: profile.analysis.groups};
    }
    function message(value, fallback) { var text = value && typeof value.message === "string" ? value.message : typeof value === "string" ? value : fallback; return String(text || fallback).replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 1024); }
    function requestInput(value) {
        record(value, ["sourcePath", "groups", "bpm", "stems", "stemTopDb", "templates"], "analysis input");
        var source = localAudioPath(value.sourcePath, "sourcePath", true);
        if (!finite(value.groups) || value.groups !== Math.floor(value.groups) || value.groups < 1 || value.groups > 16) { failArgument("groups must be an integer from 1 to 16."); }
        var result = {sourcePath: source.path, groups: value.groups, sourceName: source.name};
        if (value.bpm !== undefined && value.bpm !== null) { if (!finite(value.bpm) || value.bpm <= 0 || value.bpm > 400) { failArgument("bpm must be finite and between 0 and 400."); } result.bpm = value.bpm; }
        var threshold = value.stemTopDb === undefined ? 60 : value.stemTopDb;
        if (!finite(threshold) || threshold <= 0 || threshold > 120) { failArgument("stemTopDb must be finite and between 0 and 120."); }
        if (value.stems !== undefined) {
            record(value.stems, STEM_IDS, "stems");
            var stems = {}, names = {}, identities = {};
            STEM_IDS.forEach(function (id) {
                if (!OWN.call(value.stems, id)) { return; }
                var file = localAudioPath(value.stems[id], "stems." + id, false), identity = stemIdentity(file);
                if (OWN.call(identities, "$" + identity)) { failArgument("Duplicate stem file identity in the requested labels."); }
                identities["$" + identity] = true; stems[id] = file.path;
                names[id] = {name: file.windows ? identity.slice(identity.lastIndexOf("/") + 1) : file.name, windows: file.windows};
            });
            if (Object.keys(stems).length) { result.stems = stems; result.stemNames = names; result.stemTopDb = threshold; }
        }
        if (value.templates !== undefined) {
            if (!Array.isArray(value.templates) || Object.getPrototypeOf(value.templates) !== Array.prototype || value.templates.length < 1 || value.templates.length > 8 || Object.getOwnPropertyNames(value.templates).length !== value.templates.length + 1 ||
                    (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(value.templates).length)) { failArgument("templates must be a bounded ordinary array of 1 to 8 sources."); }
            var templates = [], templateNames = {}, templatePaths = {};
            Object.keys(result.stems || {}).forEach(function (role) { templatePaths["$" + stemIdentity(localAudioPath(result.stems[role], "stems." + role, false))] = true; });
            for (var index = 0; index < value.templates.length; index++) {
                var descriptor = Object.getOwnPropertyDescriptor(value.templates, String(index));
                if (!descriptor || !OWN.call(descriptor, "value") || !descriptor.enumerable) { failArgument("templates must contain dense data entries, not accessors."); }
                var template = record(descriptor.value, ["id", "role", "path"], "templates[" + index + "]");
                if (typeof template.id !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(template.id) || OWN.call(templateNames, "$" + template.id)) { failArgument("Template IDs must be unique bounded lowercase identities."); }
                if (STEM_IDS.indexOf(template.role) < 0 || (result.stems && OWN.call(result.stems, template.role))) { failArgument("Template role is invalid or overlaps a provided stem."); }
                var templateFile = localAudioPath(template.path, "templates[" + index + "].path", false), templateIdentity = stemIdentity(templateFile);
                if (OWN.call(templatePaths, "$" + templateIdentity)) { failArgument("Duplicate template or stem file identity."); }
                templatePaths["$" + templateIdentity] = true;
                templates.push({id: template.id, role: template.role, path: templateFile.path});
                templateNames["$" + template.id] = {role: template.role, name: templateFile.windows ? templateIdentity.slice(templateIdentity.lastIndexOf("/") + 1) : templateFile.name, windows: templateFile.windows};
            }
            result.templates = templates; result.templateNames = templateNames;
        }
        return result;
    }
    function create(configuration) {
        record(configuration, ["clientId", "port", "send", "changed", "contextKey", "validateProfile", "now", "abort"], "configuration");
        var clientId = string(configuration.clientId, 64, "clientId");
        if (!/^[A-Za-z0-9_.:-]+$/.test(clientId)) { failArgument("clientId must use letters, digits, underscore, dot, colon or hyphen."); }
        var port = configuration.port === undefined ? 44676 : configuration.port;
        if (!finite(port) || port !== Math.floor(port) || port < 1 || port > 65535) { failArgument("port must be an integer from 1 to 65535."); }
        ["send", "changed", "contextKey", "validateProfile"].forEach(function (name) { if (typeof configuration[name] !== "function") { failArgument(name + " callback is required."); } });
        if (configuration.now !== undefined && typeof configuration.now !== "function") { failArgument("now must be a function."); }
        if (configuration.abort !== undefined && typeof configuration.abort !== "function") { failArgument("abort must be a function."); }
        var send = configuration.send, changed = configuration.changed, contextKey = configuration.contextKey, validateProfile = configuration.validateProfile;
        var now = configuration.now || function () { return new Date().getTime(); }, abort = configuration.abort;
        var instance = ++instanceSequence, runSequence = 0, requestSequence = 0, base = "http://127.0.0.1:" + port;
        var run = null, pending = null, storedProfile = null, profileSummary = null, phase = "idle", stage = "idle", errorText = "", callbackError = "", disposed = false;
        function context() { return string(contextKey(), 16384, "contextKey"); }
        function contextMatches() { try { return !!run && context() === run.context; } catch (ignore) { return false; } }
        function status() { return disposed ? "disposed" : run && run.invalidated ? "invalidated" : phase; }
        function snapshot() {
            var current = status(), hasProfile = !!storedProfile && phase === "completed" && !disposed && run && !run.invalidated && !run.cancelRequested;
            var canPoll = !!(run && run.jobId && !pending && !disposed && (!run.serverTerminal || phase === "unknown"));
            var canCancel = !!(run && !disposed && !run.ownershipUncertain && !run.serverTerminal && (pending ? !run.cancelRequested && pending.kind !== "cancel" : !!run.jobId));
            return {status: current, stage: stage, error: errorText || callbackError || "", pending: pending ? {requestId: pending.requestId, kind: pending.kind, method: pending.method, url: pending.url} : null,
                summary: {sourceName: run ? run.input.sourceName : null, jobId: run ? run.jobId : null, instanceId: run ? run.instanceId : null, clientTag: run ? run.tag : null,
                    hasProfile: !!hasProfile, cancelRequested: !!(run && run.cancelRequested), contextValid: current !== "invalidated" && current !== "disposed",
                    unknownSubmission: !!(run && run.unknownSubmission), canPoll: canPoll, canCancel: canCancel,
                    serviceStatus: run ? run.serviceStatus : null, cancellationOutcome: run ? run.cancellationOutcome : null,
                    tempoBpm: hasProfile ? profileSummary.tempoBpm : null, durationSeconds: hasProfile ? profileSummary.durationSeconds : null,
                    integratedLufs: hasProfile ? profileSummary.integratedLufs : null, segmentCount: hasProfile ? profileSummary.segmentCount : null,
                    groups: hasProfile ? profileSummary.groups : null, sourceSha256: hasProfile ? profileSummary.sha256 : null}};
        }
        function notify() { callbackError = ""; try { changed(snapshot()); } catch (error) { callbackError = "State callback failed: " + message(error, "unknown callback error"); } }
        function abortRequest(request) { if (abort && request && request.sent) { try { abort(request.requestId); } catch (error) { callbackError = "Request abort failed: " + message(error, "unknown abort error"); } } }
        function clearResult() { storedProfile = null; profileSummary = null; }
        function markInvalid(reason) { if (run) { run.invalidated = true; run.cancelRequested = true; run.invalidReason = reason; } clearResult(); phase = "invalidated"; errorText = reason; }
        function localCancelled(serviceStatus) {
            clearResult(); phase = "cancelled"; stage = "cancelled";
            if (run) {
                run.serverTerminal = true;
                run.cancellationOutcome = serviceStatus === "completed" ? "completed_discarded" : serviceStatus === "failed" ? "failed_discarded" : serviceStatus === "cancelled" ? "cancelled" : "not_submitted";
                if (serviceStatus === "completed") { stage = "result_discarded"; }
            }
            if (!(run && run.invalidated)) { errorText = ""; }
            notify();
        }
        function dispatch(kind) {
            var active = run;
            if (!active || disposed || pending) { return false; }
            if (kind !== "cancel" && !active.invalidated && !contextMatches()) { invalidate("Reference context changed."); return false; }
            if (kind === "cancel" && (!active.jobId || active.ownershipUncertain)) { return false; }
            var method = kind === "submit" || kind === "cancel" ? "POST" : "GET";
            var url = base + (kind === "health" ? "/v1/health" : kind === "submit" ? "/v1/jobs" : "/v1/jobs/" + active.jobId + (kind === "cancel" ? "/cancel" : ""));
            var request = {requestId: active.tag + "-q" + (++requestSequence).toString(36), kind: kind, method: method, url: url, sent: false};
            var outward = {requestId: request.requestId, kind: kind, method: method, url: url, headers: method === "POST" ? ["Content-Type: application/json", "Accept: application/json"] : ["Accept: application/json"], timeoutSeconds: 5, connectTimeoutSeconds: 5};
            if (kind === "submit") { outward.body = submissionBody(active.input, active.tag); }
            if (kind === "cancel") { outward.body = {}; active.cancelIssued = true; active.cancellationOutcome = "pending"; }
            pending = request;
            if (kind === "health") { phase = "checking"; stage = "health"; }
            else if (kind === "submit") { phase = "submitting"; stage = "submitting"; }
            else if (kind === "cancel") { phase = "cancelling"; stage = "cancelling"; }
            else { phase = active.cancelRequested ? "cancelling" : active.serviceStatus === "queued" ? "queued" : "running"; stage = active.serviceStage || "polling"; }
            if (!active.invalidated) { errorText = ""; }
            notify();
            if (pending !== request || run !== active || disposed) { return false; }
            if (kind !== "cancel" && !active.invalidated && !contextMatches()) { invalidate("Reference context changed."); return false; }
            request.sent = true; if (kind === "submit") { active.submitted = true; }
            try { send(clone(outward)); } catch (error) { fail(request.requestId, error); }
            return true;
        }
        function requestCancellation(explicit) {
            if (!run || disposed) { return false; }
            if (pending) {
                if (pending.kind === "health" || (pending.kind === "submit" && !pending.sent)) {
                    var abandoned = pending; pending = null; abortRequest(abandoned); localCancelled(null); return true;
                }
                phase = "cancelling"; stage = pending.kind === "submit" ? "waiting_for_submission" : pending.kind === "poll" ? "waiting_for_poll" : "cancelling"; notify(); return true;
            }
            if (run.jobId && !run.ownershipUncertain && (!run.cancelIssued || explicit) && !run.serverTerminal) { return dispatch("cancel"); }
            if (run.serverTerminal) { localCancelled(run.serviceStatus); return true; }
            if (run.unknownSubmission && !run.jobId) { phase = "unknown"; stage = "submission_unknown"; errorText = (run.invalidated ? run.invalidReason + " " : "") + "Submission outcome is unknown; it may have created a job, but no owned job ID is available to cancel."; run.cancellationOutcome = "unknown"; notify(); return true; }
            if (!run.submitted) { localCancelled(null); return true; }
            notify(); return false;
        }
        function invalidate(reason) {
            if (disposed) { return false; }
            reason = reason === undefined ? "Reference context changed." : string(reason, 512, "invalidation reason");
            if ((run && run.invalidated && run.invalidReason === reason) || (!run && phase === "invalidated" && errorText === reason)) { return false; }
            markInvalid(reason);
            if (!run) { stage = "invalidated"; notify(); return true; }
            if (run.serverTerminal && !pending) { stage = "invalidated"; notify(); return true; }
            requestCancellation(false); return true;
        }
        function start(input) {
            if (disposed) { failArgument("client is disposed."); }
            var normalized = requestInput(input), key = context(), timestamp = now();
            if (!finite(timestamp) || timestamp < 0 || timestamp > 9007199254740991) { failArgument("now must return a finite nonnegative millisecond value."); }
            if (pending || (run && run.jobId && !run.serverTerminal)) { failArgument("an earlier request or job is still active; cancel or inspect it first."); }
            var nextRunSequence = runSequence + 1, tag = clientId + "-c" + instance.toString(36) + "-r" + nextRunSequence.toString(36) + "-" + Math.floor(timestamp).toString(36);
            if (tag.length > 128) { failArgument("generated client tag exceeds the service limit."); }
            if (utf8Length(JSON.stringify(submissionBody(normalized, tag))) > MAX_POST_BYTES) { failArgument("analysis POST exceeds the 8192-byte JSON budget."); }
            runSequence = nextRunSequence;
            run = {input: normalized, context: key, tag: tag, instanceId: null, jobId: null, submitted: false, unknownSubmission: false,
                cancelRequested: false, cancelIssued: false, cancellationOutcome: null, invalidated: false, invalidReason: "", ownershipUncertain: false,
                serverTerminal: false, serviceStatus: null, serviceStage: null};
            clearResult(); errorText = ""; callbackError = "";
            dispatch("health"); return snapshot();
        }
        function poll() {
            if (disposed || !run || !run.jobId || pending || (run.serverTerminal && phase !== "unknown")) { return false; }
            if (!run.invalidated && !contextMatches()) { invalidate("Reference context changed."); return false; }
            return dispatch("poll");
        }
        function cancel() {
            if (disposed || !run || (run.serverTerminal && phase !== "validating" && phase !== "unknown")) { return false; }
            if (run.cancelRequested && pending) { return false; }
            if (run.ownershipUncertain && run.jobId) { failArgument("job ownership is uncertain; poll and verify its identity before cancelling."); }
            run.cancelRequested = true; clearResult();
            return requestCancellation(true);
        }
        function health(body) {
            record(body, null, "health response");
            if (body.schema !== "loopweaver.reference-health/1" || typeof body.instanceId !== "string" || !ID.test(body.instanceId)) { failArgument("health schema or instance identity is invalid."); }
            string(body.version, 64, "companion version");
            var busy = boolean(body.busy, "health.busy"), closing = boolean(body.closing, "health.closing");
            if (busy || closing) { failArgument(closing ? "companion is closing." : "companion is busy."); }
            return body.instanceId;
        }
        function job(body, request) {
            record(body, null, "job response");
            if (body.schema !== "loopweaver.reference-job/1" || body.instanceId !== run.instanceId || body.clientTag !== run.tag || typeof body.jobId !== "string" || !ID.test(body.jobId) || (request.kind !== "submit" && body.jobId !== run.jobId)) { failArgument("job response identity or ownership does not match this client."); }
            if (JOB_STATES.indexOf(body.status) < 0) { failArgument("job response has an invalid status."); }
            string(body.stage, 64, "job stage");
            if (body.error !== undefined) { string(body.error, 1024, "job error"); }
            return {jobId: body.jobId, status: body.status, stage: body.stage, error: body.error};
        }
        function unresolved(request, reason, ownershipUncertain) {
            clearResult();
            if (request.kind === "submit") {
                run.unknownSubmission = true; phase = "unknown"; stage = "submission_unknown";
                errorText = "Submission outcome is unknown; it may have created a job. " + reason;
            } else if (request.kind === "health") { phase = "failed"; stage = "health"; errorText = reason; }
            else {
                phase = "unknown"; stage = request.kind === "cancel" ? "cancellation_unknown" : "job_state_unknown";
                if (ownershipUncertain) { run.ownershipUncertain = true; }
                if (request.kind === "cancel") { run.cancellationOutcome = "unknown"; }
                errorText = (request.kind === "cancel" ? "Cancellation outcome is unknown; poll explicitly. " : "Job state is unknown; poll explicitly. ") + reason;
            }
            if (run.invalidated) { errorText = run.invalidReason + " " + errorText; }
            notify();
        }
        function applyCancelledJob(request, info) {
            clearResult();
            if (request.kind !== "cancel" && !run.cancelIssued && !run.ownershipUncertain) {
                // A cancellation requested while submit/poll was in flight gets
                // one explicit owned cancel even if that reply raced to complete.
                dispatch("cancel"); return;
            }
            if (["completed", "failed", "cancelled"].indexOf(info.status) >= 0) { localCancelled(info.status); return; }
            phase = "cancelling"; stage = info.stage; run.cancellationOutcome = "pending";
            if (!run.invalidated) { errorText = ""; }
            notify();
        }
        function respond(requestId, httpStatus, body) {
            if (disposed || !pending || typeof requestId !== "string" || requestId !== pending.requestId) { return false; }
            var request = pending, active = run; pending = null;
            if (run && !run.invalidated && !contextMatches()) { markInvalid("Reference context changed."); }
            if (!finite(httpStatus) || httpStatus !== Math.floor(httpStatus) || httpStatus < 100 || httpStatus > 599) { unresolved(request, "Invalid HTTP status.", request.kind !== "health" && request.kind !== "submit"); return true; }
            var expected = request.kind === "submit" || request.kind === "cancel" ? 202 : 200;
            if (httpStatus !== expected) {
                var detail = "HTTP " + httpStatus + ".";
                if (plain(body)) { var descriptor = Object.getOwnPropertyDescriptor(body, "error"); if (descriptor && OWN.call(descriptor, "value") && typeof descriptor.value === "string") { detail += " " + message(descriptor.value, "Service error"); } }
                if (request.kind === "submit" && httpStatus >= 400 && httpStatus < 500) { phase = "failed"; stage = "submission_rejected"; errorText = detail; run.serverTerminal = true; notify(); }
                else { unresolved(request, detail, request.kind === "poll" || request.kind === "cancel"); }
                return true;
            }
            if (request.kind === "health") {
                if (!contextMatches()) { markInvalid("Reference context changed."); active.serverTerminal = true; stage = "invalidated"; notify(); return true; }
                try { active.instanceId = health(body); } catch (error) { phase = "failed"; stage = "health"; errorText = message(error, "Invalid health response"); notify(); return true; }
                if (run !== active || disposed || active.cancelRequested || active.invalidated) { return true; }
                dispatch("submit"); return true;
            }
            var info;
            try { info = job(body, request); } catch (error) { unresolved(request, message(error, "Invalid job response"), request.kind !== "submit"); return true; }
            if (request.kind === "submit") { active.jobId = info.jobId; active.unknownSubmission = false; }
            active.ownershipUncertain = false; active.serviceStatus = info.status; active.serviceStage = info.stage;
            active.serverTerminal = ["completed", "failed", "cancelled"].indexOf(info.status) >= 0;
            if (!active.invalidated && !contextMatches()) { markInvalid("Reference context changed."); }
            if (active.cancelRequested || active.invalidated || request.kind === "cancel") { applyCancelledJob(request, info); return true; }
            if (info.status === "completed") {
                phase = "validating"; stage = "validating"; errorText = ""; notify();
                if (run !== active || disposed || active.cancelRequested || active.invalidated) { return true; }
                var checked, summary;
                try {
                    checked = validateProfile(body.profile);
                    summary = checkedSummary(checked, active.input);
                    checked = clone(checked);
                } catch (error) { if (run === active && !disposed && !active.cancelRequested && !active.invalidated) { clearResult(); phase = "failed"; stage = "profile_invalid"; errorText = message(error, "Invalid reference profile"); notify(); } return true; }
                if (run !== active || disposed || active.cancelRequested || active.invalidated) { return true; }
                if (!contextMatches()) { markInvalid("Reference context changed during profile validation."); stage = "invalidated"; notify(); return true; }
                storedProfile = checked;
                profileSummary = summary;
                phase = "completed"; stage = "complete"; errorText = ""; notify();
            } else if (info.status === "failed") { clearResult(); phase = "failed"; stage = info.stage; errorText = info.error || "Reference analysis failed."; notify(); }
            else if (info.status === "cancelled") { localCancelled("cancelled"); }
            else { phase = info.status; stage = info.stage; errorText = ""; notify(); }
            return true;
        }
        function fail(requestId, error) {
            if (disposed || !pending || typeof requestId !== "string" || pending.requestId !== requestId) { return false; }
            var request = pending; pending = null;
            if (run && !run.invalidated && !contextMatches()) { markInvalid("Reference context changed."); }
            unresolved(request, message(error, "Request failed."), false);
            if (request.kind === "poll" && run && run.cancelRequested && !run.cancelIssued && !run.ownershipUncertain && run.jobId && !pending && !disposed) { dispatch("cancel"); }
            return true;
        }
        function getProfile() {
            if (!storedProfile || phase !== "completed" || disposed || !run || run.invalidated || run.cancelRequested) { return null; }
            if (!contextMatches()) { invalidate("Reference context changed after analysis."); return null; }
            return clone(storedProfile);
        }
        function dispose() {
            if (disposed) { return false; }
            var abandoned = pending; pending = null;
            if (run && abandoned && abandoned.kind === "submit" && abandoned.sent) { run.unknownSubmission = true; }
            disposed = true; clearResult(); phase = "disposed"; stage = "disposed"; errorText = ""; abortRequest(abandoned); notify(); return true;
        }
        return {start: start, respond: respond, poll: poll, cancel: cancel, invalidate: invalidate, dispose: dispose, fail: fail, state: function () { return snapshot(); }, getProfile: getProfile};
    }
    return {VERSION: VERSION, create: create};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LoopWeaverReferenceClient; }
