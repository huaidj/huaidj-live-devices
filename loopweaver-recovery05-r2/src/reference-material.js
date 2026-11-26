/* 坏DJ / HuaiDJ reference material compiler. Pure ES5; no files or host access.
 * This data-only plan never grants Live write or saved runtime-ID authority.
 */
var HuaiDJReferenceMaterial = (function () {
    "use strict";
    var OWN = Object.prototype.hasOwnProperty, MAX_SAFE = 9007199254740991;
    function fail(message) { var e = new Error("Reference material: " + message); e.name = "ReferenceMaterialError"; throw e; }
    function finite(v) { return typeof v === "number" && isFinite(v); }
    function plain(v) { return !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null); }
    function copy(v) { return JSON.parse(JSON.stringify(v)); }
    function utf8(text) {
        var n = 0, i, c, next;
        for (i = 0; i < text.length; i++) { c = text.charCodeAt(i);
            if (c < 128) { n++; } else if (c < 2048) { n += 2; }
            else if (c >= 55296 && c <= 56319) { next = text.charCodeAt(++i); if (!(next >= 56320 && next <= 57343)) { fail("Unpaired Unicode surrogate."); } n += 4; }
            else if (c >= 56320 && c <= 57343) { fail("Unpaired Unicode surrogate."); } else { n += 3; }
        } return n;
    }
    function dataOnly(root, large) {
        var ancestors = [], nodes = 0;
        function visit(v, depth) {
            if (++nodes > (large ? 500000 : 100000) || depth > 16) { fail("JSON structure exceeds its bound."); }
            if (v === null || typeof v === "boolean") { return; }
            if (typeof v === "string") { utf8(v); return; }
            if (typeof v === "number") { if (!finite(v)) { fail("Nonfinite JSON number."); } return; }
            if (typeof v !== "object" || (!Array.isArray(v) && !plain(v))) { fail("Ordinary data-only JSON required."); }
            if (ancestors.indexOf(v) >= 0) { fail("Cyclic input."); }
            if (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length) { fail("Symbol fields are not JSON."); }
            var keys = Object.getOwnPropertyNames(v), list = Array.isArray(v), i, key, descriptor;
            if (list && (Object.getPrototypeOf(v) !== Array.prototype || v.length > 20000 || keys.length !== v.length + 1)) { fail("Dense bounded ordinary arrays required."); }
            // 32 material tracks x64 reference regions legitimately generate
            // 2048 entries in each cell/pin map. Keep byte/node/depth bounds.
            if (!list && keys.length > 2048) { fail("Too many object fields."); }
            ancestors.push(v);
            for (i = 0; i < keys.length; i++) { key = keys[i]; if (list && key === "length") { continue; }
                if (key === "__proto__" || key === "constructor" || key === "prototype") { fail("Unsafe JSON key."); }
                if (list && (String(Number(key)) !== key || Number(key) < 0 || Math.floor(Number(key)) !== Number(key) || Number(key) >= v.length)) { fail("Invalid array field."); }
                descriptor = Object.getOwnPropertyDescriptor(v, key);
                if (!descriptor || !OWN.call(descriptor, "value") || !descriptor.enumerable) { fail("Executable or hidden properties are refused."); }
                visit(descriptor.value, depth + 1);
            } ancestors.pop();
        }
        visit(root, 0);
        if (utf8(JSON.stringify(root)) > (large ? 16777216 : 1048576)) { fail("JSON byte budget exceeded."); }
    }
    function record(v, allowed, label) {
        if (!plain(v) || Object.keys(v).some(function (k) { return allowed.indexOf(k) < 0; })) { fail(label + " contains unsupported fields."); }
    }
    function list(v, min, max, label) { if (!Array.isArray(v) || v.length < min || v.length > max) { fail(label + " needs " + min + ".." + max + " entries."); } }
    function id(v) { return finite(v) && v > 0 && v <= MAX_SAFE && Math.floor(v) === v; }
    function digest(v) { return typeof v === "string" && /^[a-fA-F0-9]{64}$/.test(v); }
    function canonicalPath(v) {
        if (typeof v !== "string" || !v.length || v.length > 4096 || /[\u0000-\u001f\u007f]/.test(v) || v.indexOf("://") >= 0 || /^(?:\\\\|\/\/)/.test(v)) { fail("Absolute local source path required."); }
        var s = v.replace(/\\/g, "/"), prefix, rest, parts = [], i, p;
        if (/^[A-Za-z]:\//.test(s)) { prefix = s.charAt(0).toUpperCase() + ":/"; rest = s.slice(3); }
        else if (s.charAt(0) === "/") { prefix = "/"; rest = s.slice(1); }
        else { fail("Absolute local source path required."); }
        var input = rest.split("/");
        for (i = 0; i < input.length; i++) { p = input[i]; if (!p || p === ".") { continue; }
            if (p === "..") { if (!parts.length) { fail("Path leaves its root."); } parts.pop(); } else { parts.push(p); }
        }
        if (!parts.length) { fail("A source file path is required."); }
        // Preserve Unicode and component case. Ambiguous aliases fail closed;
        // Unicode case-folding must not merge distinct Windows file names.
        return prefix + parts.join("/");
    }
    function basename(v) { var s = canonicalPath(v); return s.slice(s.lastIndexOf("/") + 1); }
    function referenceSpec(profile) { return {tempoBpm: profile.analysis.tempoBpm, segments: copy(profile.segments)}; }
    function create(core, reference) {
        if (!core || !reference || typeof core.scan !== "function" || typeof core.makeReferenceSections !== "function" || typeof core.assertNoCollisions !== "function" || typeof reference.validateProfile !== "function" || typeof reference.summarizeActivities !== "function") { fail("Core and reference dependencies required."); }
        function compile(snapshotValue, profileValue, bindingValue, optionsValue, overridesValue) {
            if (typeof optionsValue === "undefined") { optionsValue = {}; } if (typeof overridesValue === "undefined") { overridesValue = {}; }
            [snapshotValue, profileValue, bindingValue, optionsValue, overridesValue].forEach(function (v) { dataOnly(v, false); });
            var snapshot = copy(snapshotValue), profile = reference.validateProfile(profileValue), bindings = copy(bindingValue), options = copy(optionsValue), overrides = copy(overridesValue), originalOptions = copy(optionsValue);
            record(bindings, ["version", "referenceSha256", "tracks"], "Bindings");
            if (bindings.version !== 1 || !digest(bindings.referenceSha256) || bindings.referenceSha256.toLowerCase() !== profile.source.sha256) { fail("Reference source SHA does not match the bindings."); }
            list(bindings.tracks, 0, 32, "Bound tracks");
            if (!plain(options) || !plain(overrides)) { fail("Options and overrides must be plain records."); }
            var active = bindings.tracks.length > 0;
            if (active) {
                ["locks", "currentPlan", "sourceWindowByCell", "sourceBlockBySection", "lockedCells", "motifContract"].forEach(function (name) { if (OWN.call(options, name)) { fail("Unsupported existing lock/plan/pin input: " + name); } });
                if ((OWN.call(options, "sourceTiming") && options.sourceTiming !== "preserve") || (OWN.call(options, "repeatTail") && options.repeatTail !== "preserve") || (OWN.call(options, "kickAware") && options.kickAware !== false) || OWN.call(options, "referenceCells")) { fail("Active material bindings require Preserve timing/tails and kickAware false without old reference cells."); }
                options.sourceTiming = "preserve"; options.repeatTail = "preserve"; options.kickAware = false;
            }
            var model = core.scan(snapshot, options), profileText = JSON.stringify(profile), snapshotText = JSON.stringify(snapshot), cells = {}, pins = {}, evidence = [], seenTracks = {}, bindingPaths = [];
            var templates = profile.analysis.templateSources || [], reuse = profile.analysis.sourceReuse;
            var summary = reference.summarizeActivities(profile), bar = model.phraseBeats / 8;
            function sourceChoice(track, source) {
                record(source, ["templateId", "filePath", "sha256", "clipId"], "Source binding");
                if (typeof source.templateId !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(source.templateId) || !digest(source.sha256)) { fail("Invalid template identity or SHA."); }
                var meta = templates.filter(function (v) { return v.id === source.templateId; })[0], path = canonicalPath(source.filePath);
                if (!meta || meta.sha256 !== source.sha256.toLowerCase() || meta.name !== basename(path)) { fail("Source binding differs from template provenance."); }
                var eligible = track.clips.filter(function (c) { return typeof c.filePath === "string" && canonicalPath(c.filePath) === path; });
                if (!eligible.length) { fail("Source path does not match any included Clip on the bound track."); }
                if (OWN.call(source, "clipId")) {
                    if (!id(source.clipId) || !eligible.some(function (c) { return c.id === source.clipId; })) { fail("Explicit source Clip identity is missing or has another file."); }
                    eligible = eligible.filter(function (c) { return c.id === source.clipId; });
                }
                var curve = summary.activities.filter(function (a) { return a.id === "template-" + source.templateId && a.kind === "source-template-estimate"; })[0];
                if (reuse && reuse.accepted === true && !curve) { fail("Accepted template profile is missing a requested source curve."); }
                var candidates = eligible.map(function (c) {
                    var start = Math.floor(c.start / bar) * bar, end = Math.ceil(c.end / bar) * bar;
                    if (!finite(start) || !finite(end) || end <= start) { fail("Invalid whole source geometry."); }
                    // Strict positive overlap, with no inward epsilon rounding.
                    var occupants = track.clips.filter(function (other) { return other.start < end && other.end > start; });
                    if (occupants.length !== 1 || occupants[0].id !== c.id || c.start < start || c.end > end) { return null; }
                    return {start: start, end: end, quantumBeats: bar, clipIds: [c.id], sourceClips: [{id: c.id, start: c.start, end: c.end}]};
                }).filter(function (v) { return v !== null; });
                bindingPaths.push({trackId: track.id, templateId: source.templateId, filePath: path, sha256: source.sha256.toLowerCase()});
                return {templateId: source.templateId, path: path, curve: curve, candidates: candidates};
            }
            bindings.tracks.forEach(function (entry) {
                record(entry, ["trackId", "threshold", "sources"], "Track binding");
                if (!id(entry.trackId) || OWN.call(seenTracks, "$" + entry.trackId)) { fail("Bound track IDs must be unique positive integers."); } seenTracks["$" + entry.trackId] = true;
                var track = model.tracks.filter(function (t) { return t.id === entry.trackId; })[0];
                if (!track || track.isMidi || entry.trackId === snapshot.hostTrackId) { fail("Bindings require included, unprotected audio tracks, not host or MIDI tracks."); }
                var threshold = OWN.call(entry, "threshold") ? entry.threshold : 0.5;
                if (!finite(threshold) || threshold < 0 || threshold > 1) { fail("Threshold must be finite in [0,1]."); }
                list(entry.sources, 1, 8, "Track source bindings");
                var ids = {}, paths = {}, sources = entry.sources.map(function (s) {
                    var item = sourceChoice(track, s);
                    if (OWN.call(ids, "$" + item.templateId) || OWN.call(paths, "$" + item.path)) { fail("Duplicate source identity or path in a track binding."); }
                    ids["$" + item.templateId] = true; paths["$" + item.path] = true; return item;
                });
                track.clips.forEach(function (c) {
                    if (typeof c.filePath !== "string" || !OWN.call(paths, "$" + canonicalPath(c.filePath))) { fail("Bindings do not cover every included file on this track."); }
                });
                summary.segments.forEach(function (segment) {
                    var key = String(track.id) + ":" + String(segment.id), row = {trackId: track.id, sectionId: segment.id, decision: "auto", reason: "", threshold: threshold}, on = [], unknown = false;
                    if (!reuse || reuse.accepted !== true) { row.reason = "Requested palette was not accepted; normal Auto retained."; evidence.push(row); return; }
                    sources.forEach(function (source) {
                        var activity = source.curve.segments.filter(function (r) { return String(r.sectionId) === String(segment.id); })[0];
                        if (!activity || activity.knownCoverage < 1) { unknown = true; return; }
                        if (source.curve.peak > 0 && activity.mean > 0 && activity.mean / source.curve.peak + 1e-12 >= threshold) { on.push(source); }
                    });
                    if (unknown) { row.reason = "Unknown source activity; normal Auto retained."; }
                    else if (!on.length) { cells[key] = false; row.decision = "off"; row.reason = "All covered source activities are known inactive."; }
                    else if (on.length > 1) { row.reason = "Multiple source files are active; no guessed selection, normal Auto retained."; }
                    else if (on[0].candidates.length !== 1) { row.reason = "No unique exclusive whole-Clip bar envelope; normal Auto retained."; }
                    else { cells[key] = true; pins[key] = copy(on[0].candidates[0]); row.decision = "on"; row.templateId = on[0].templateId; row.sourceClipId = pins[key].clipIds[0]; row.window = copy(pins[key]); row.reason = "Unique known source, complete Clip and exclusive outward bar envelope."; }
                    evidence.push(row);
                });
            });
            if (active && reuse && reuse.accepted === true) { options.referenceCells = copy(cells); options.sourceWindowByCell = copy(pins); }
            else { options = originalOptions; cells = copy(options.referenceCells || {}); pins = copy(options.sourceWindowByCell || {}); }
            var built = core.makeReferenceSections(model, referenceSpec(profile), options, overrides);
            core.assertNoCollisions(snapshot, built.plan);
            evidence.forEach(function (e) { var row = built.plan.matrix.filter(function (r) { return r.trackId === e.trackId; })[0], cell = row && row.cells.filter(function (c) { return String(c.sectionId || c.id) === String(e.sectionId); })[0]; if (cell) { e.effectiveOn = cell.on; } });
            var result = {schema: "huaidj.reference-material/1", status: !active ? "baseline" : reuse && reuse.accepted === true ? "compiled" : "fallback", nativeWriteAuthority: false,
                model: model, sections: built.sections, plan: built.plan, timing: built.timing, warnings: built.warnings,
                options: copy(options), referenceCells: copy(cells), sourceWindowByCell: copy(pins), evidence: evidence,
                sourceContext: {snapshotCanonical: snapshotText, profileCanonical: profileText, referenceSha256: profile.source.sha256, files: bindingPaths},
                limits: ["Data-only offline compilation; no Live write or saved ID authority.", "Requires fresh binding and compilation after any source or guide change.", "A source file SHA is caller attestation; the CLI verifies actual bytes before and after compilation.", "Source windows use existing Set beats, never filename or reference BPM.", "Current device lifecycle does not yet consume these pins; regeneration must recompile them."]};
            // The producer must never return data that its own freshness/readback
            // contract refuses. Long names repeated by valid plans can otherwise
            // amplify a small input beyond the bounded report budget.
            dataOnly(result, true); return result;
        }
        function assertCurrent(snapshot, profile, result) {
            dataOnly(snapshot, false); dataOnly(profile, false); dataOnly(result, true);
            if (!plain(result) || result.schema !== "huaidj.reference-material/1" || result.nativeWriteAuthority !== false || !plain(result.sourceContext)) { fail("A data-only compiler result is required."); }
            if (JSON.stringify(snapshot) !== result.sourceContext.snapshotCanonical || JSON.stringify(reference.validateProfile(profile)) !== result.sourceContext.profileCanonical) { fail("Source snapshot or reference guide changed; compile again."); }
            core.assertNoCollisions(snapshot, result.plan); return true;
        }
        return {compile: compile, assertCurrent: assertCurrent};
    }
    return {VERSION: "0.1.0", create: create};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = HuaiDJReferenceMaterial; }
