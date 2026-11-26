/* LoopWeaver reference structure edits. Pure ES5 data; no host or audio access.
 * Supply the existing reference-profile validator through create().
 */
var LoopWeaverReferenceEdit = (function () {
    "use strict";
    var VERSION = "0.1.0", MAX_SEGMENTS = 64, MAX_RESERVED_IDS = 256;
    var OWN = Object.prototype.hasOwnProperty;
    var MANUAL_NOTICE = "Manual reference structure edit: boundaries and labels may differ from the original automatic result; audio, beat grid and activity features are unchanged.";

    function fail(message) { var error = new Error("Reference edit: " + message); error.name = "ReferenceEditError"; throw error; }
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function own(value, key) { return OWN.call(value, key); }
    function idValid(value) { return typeof value === "string" && value.length <= 32 && /^r[0-9]+$/.test(value); }
    function index(value, maximum, label) {
        if (!finite(value) || value !== Math.floor(value) || value < 0 || value > maximum) { fail(label + " is unavailable."); }
        return value;
    }
    function inside(value, start, end) {
        if (!finite(value) || value <= start || value >= end) { fail("The edited time must be strictly inside the neighboring interval."); }
        return value;
    }
    function labelText(value) {
        if (typeof value !== "string" || !value.trim().length || value.length > 32 || /[\x00-\x1f\x7f]/.test(value)) { fail("Labels need 1 to 32 characters without control characters."); }
        return value;
    }
    function checkedLabels(profile) { profile.segments.forEach(function (segment) { labelText(segment.label); }); }
    function reservedIds(value) {
        if (typeof value === "undefined") { return []; }
        if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_RESERVED_IDS ||
                Object.getOwnPropertyNames(value).length !== value.length + 1 ||
                (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(value).length)) { fail("Reserved IDs must be a bounded ordinary data array."); }
        var result = [], i, descriptor;
        for (i = 0; i < value.length; i++) {
            descriptor = Object.getOwnPropertyDescriptor(value, String(i));
            if (!descriptor || !own(descriptor, "value") || !descriptor.enumerable || !idValid(descriptor.value)) { fail("Reserved IDs must contain r-number data, without gaps or accessors."); }
            result.push(descriptor.value);
        }
        return result;
    }
    function decimal(value) { var digits = value.slice(1).replace(/^0+/, ""); return digits || "0"; }
    function increment(value) {
        var digits = value.split(""), i = digits.length - 1;
        while (i >= 0 && digits[i] === "9") { digits[i] = "0"; i--; }
        if (i < 0) { digits.unshift("1"); } else { digits[i] = String(Number(digits[i]) + 1); }
        return digits.join("");
    }
    function nextId(segments, reserved) {
        var used = {}, maximum = "0", values = segments.map(function (s) { return s.id; }).concat(reserved), i, digits, candidate;
        for (i = 0; i < values.length; i++) {
            used["$" + values[i]] = true; digits = decimal(values[i]);
            if (digits.length > maximum.length || (digits.length === maximum.length && digits > maximum)) { maximum = digits; }
        }
        candidate = "r" + increment(maximum);
        if (candidate.length <= 32 && !own(used, "$" + candidate)) { return candidate; }
        // An existing 31-digit maximum need not prevent a normal split. At
        // most320 identities are reserved, so one small unused ID always fits.
        for (i = 1; i <= values.length + 1; i++) { candidate = "r" + i; if (!own(used, "$" + candidate)) { return candidate; } }
        fail("No bounded occurrence identity is available.");
    }
    function energyScale(profile) {
        var rms = profile.features.rmsDb, low = Infinity, high = -Infinity, i;
        for (i = 0; i < rms.length; i++) { low = Math.min(low, rms[i]); high = Math.max(high, rms[i]); }
        return {method: "whole-file-relative-rms-db", minimumDb: low, maximumDb: high, flat: high - low < 0.000001};
    }
    function recalculateEnergy(profile, scale) {
        var rms = profile.features.rmsDb, grid = profile.timeGridSeconds, levels = [], cursor = 0, i;
        for (i = 0; i < rms.length; i++) { levels.push(scale.flat ? 0.5 : Math.max(0, Math.min(1, (rms[i] - scale.minimumDb) / (scale.maximumDb - scale.minimumDb)))); }
        profile.segments.forEach(function (segment) {
            if (scale.flat) { segment.energy = 0.5; return; }
            var start = segment.startSeconds, end = segment.endSeconds, duration = end - start, energy = 0, covered = 0, j, overlap;
            while (cursor < rms.length && grid[cursor + 1] <= start) { cursor++; }
            j = cursor;
            while (j < rms.length && grid[j] < end) {
                overlap = Math.min(end, grid[j + 1]) - Math.max(start, grid[j]);
                if (overlap > 0) { energy += levels[j] * (overlap / duration); covered += overlap; }
                j++;
            }
            if (covered <= 0) { fail("An edited segment has no original feature coverage."); }
            segment.energy = Math.max(0, Math.min(1, energy)); cursor = Math.max(0, j - 1);
        });
    }
    function notice(profile) {
        if (profile.analysis.warnings.indexOf(MANUAL_NOTICE) >= 0) { return; }
        if (profile.analysis.warnings.length >= 64) { fail("The warning budget has no room for the manual-edit notice; existing warnings were preserved."); }
        profile.analysis.warnings.push(MANUAL_NOTICE);
    }
    function audit(profile, action, at, before, allocated, retired, changed, scale) {
        var result = {schema: "loopweaver.reference-edit/1", action: action, index: at, changed: changed, manual: changed,
            sourceSha256: profile.source.sha256, timeDomain: profile.analysis.timeDomain,
            originalAnalysis: {engine: profile.analysis.engine, engineVersion: profile.analysis.engineVersion, method: profile.analysis.method, groups: profile.analysis.groups},
            allocatedIds: allocated.slice(), retiredIds: retired.slice(), beforeSegments: copy(before), afterSegments: copy(profile.segments)};
        if (scale) { result.energyScale = copy(scale); }
        return result;
    }
    function create(configuration) {
        if (!configuration || typeof configuration !== "object" || Array.isArray(configuration) ||
                (Object.getPrototypeOf(configuration) !== Object.prototype && Object.getPrototypeOf(configuration) !== null) ||
                Object.getOwnPropertyNames(configuration).length !== 1 ||
                (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(configuration).length)) { fail("Supply only the existing validateProfile function."); }
        var descriptor = Object.getOwnPropertyDescriptor(configuration, "validateProfile");
        if (!descriptor || !own(descriptor, "value") || !descriptor.enumerable || typeof descriptor.value !== "function") { fail("A data property containing validateProfile is required."); }
        var validate = descriptor.value;
        function read(value) { return copy(validate(value)); }
        function unchanged(profile, action, at) { checkedLabels(profile); return {profile: profile, edit: audit(profile, action, at, profile.segments, [], [], false, null), warnings: []}; }
        function finish(profile, action, at, before, allocated, retired, detail) {
            var scale = energyScale(profile), warnings = [MANUAL_NOTICE];
            checkedLabels(profile); recalculateEnergy(profile, scale); notice(profile);
            if (scale.flat) { warnings.push("Measured RMS is flat; energy remains at the neutral 0.5 display level."); }
            if (detail) { warnings.push(detail); }
            var checked = validate(profile);
            return {profile: checked, edit: audit(checked, action, at, before, allocated, retired, true, scale), warnings: warnings};
        }
        function boundary(value, at, seconds) {
            var profile = read(value), segments = profile.segments;
            index(at, segments.length - 1, "Boundary index"); if (at === 0) { fail("The first and last file boundaries cannot be moved."); }
            var left = segments[at - 1], right = segments[at]; inside(seconds, left.startSeconds, right.endSeconds);
            if (seconds === right.startSeconds) { return unchanged(profile, "boundary", at); }
            var before = copy(segments); left.endSeconds = seconds; right.startSeconds = seconds;
            return finish(profile, "boundary", at, before, [], [], null);
        }
        function split(value, at, seconds, reserved) {
            var profile = read(value), segments = profile.segments;
            index(at, segments.length - 1, "Segment index"); if (segments.length >= MAX_SEGMENTS) { fail("A reference structure cannot exceed64 segments."); }
            var selected = segments[at]; inside(seconds, selected.startSeconds, selected.endSeconds);
            var used = reservedIds(reserved), allocated = nextId(segments, used), before = copy(segments), right = copy(selected);
            selected.endSeconds = seconds; right.id = allocated; right.startSeconds = seconds; segments.splice(at + 1, 0, right);
            return finish(profile, "split", at, before, [allocated], [], "Split keeps the left occurrence ID and gives the right occurrence a new ID with the same label.");
        }
        function merge(value, at) {
            var profile = read(value), segments = profile.segments;
            index(at, segments.length - 2, "Left merge segment index");
            var left = segments[at], right = segments[at + 1], before = copy(segments), retired = right.id;
            left.endSeconds = right.endSeconds; segments.splice(at + 1, 1);
            return finish(profile, "merge", at, before, [], [retired], "Merge kept the left label and occurrence ID; the right occurrence ID was retired.");
        }
        function label(value, at, nextLabel) {
            var profile = read(value), segments = profile.segments;
            index(at, segments.length - 1, "Segment index"); labelText(nextLabel);
            if (segments[at].label === nextLabel) { return unchanged(profile, "label", at); }
            var before = copy(segments); segments[at].label = nextLabel;
            return finish(profile, "label", at, before, [], [], "The label was supplied by the user; no Intro, Drop or instrument function was inferred.");
        }
        function labels(value, texts) {
            var profile = read(value), segments = profile.segments, next = [], i, item, changed = false;
            if (!Array.isArray(texts) || Object.getPrototypeOf(texts) !== Array.prototype || texts.length !== segments.length ||
                    Object.getOwnPropertyNames(texts).length !== texts.length + 1 ||
                    (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(texts).length)) { fail("Supply exactly one ordinary data label for each segment."); }
            for (i = 0; i < texts.length; i++) {
                item = Object.getOwnPropertyDescriptor(texts, String(i));
                if (!item || !own(item, "value") || !item.enumerable) { fail("Label arrays cannot contain gaps or accessors."); }
                next.push(labelText(item.value)); if (item.value !== segments[i].label) { changed = true; }
            }
            if (!changed) { return unchanged(profile, "labels", null); }
            var before = copy(segments); for (i = 0; i < next.length; i++) { segments[i].label = next[i]; }
            return finish(profile, "labels", null, before, [], [], "All labels were supplied by the user; no musical section function was inferred.");
        }
        return {boundary: boundary, split: split, merge: merge, label: label, labels: labels};
    }
    return {VERSION: VERSION, MAX_SEGMENTS: MAX_SEGMENTS, MAX_RESERVED_IDS: MAX_RESERVED_IDS, MANUAL_NOTICE: MANUAL_NOTICE, create: create};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LoopWeaverReferenceEdit; }
