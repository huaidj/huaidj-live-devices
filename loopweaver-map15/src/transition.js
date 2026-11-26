/* LoopWeaver 0.5.0 — v2 transition provenance and unchanged control mathematics, MIT. ES5. */
var LoopWeaverTransition = (function () {
    "use strict";
    function finite(v) { return typeof v === "number" && isFinite(v); }
    function clamp(v, low, high) { return Math.max(low, Math.min(high, v)); }
    function fields(v, allowed, required) {
        if (!v || typeof v !== "object" || Array.isArray(v)) { return false; }
        var keys = Object.keys(v), i;
        for (i = 0; i < keys.length; i++) { if (allowed.indexOf(keys[i]) < 0) { return false; } }
        for (i = 0; i < required.length; i++) { if (keys.indexOf(required[i]) < 0) { return false; } }
        return true;
    }
    function opaque(v, allowEmpty) { return typeof v === "string" && v.length <= 128 && ((allowEmpty && v === "") || /^[A-Za-z0-9_.:-]+$/.test(v)); }
    function text(v, max) { return typeof v === "string" && v.length > 0 && v.length <= max && v.replace(/\s/g, "").length > 0 && !/[\x00-\x1f\x7f]/.test(v); }
    function sourceDescriptor(raw) {
        var keys = ["path", "deviceName", "deviceClass", "hostName", "hostMidi", "hostAudio"], match;
        if (!fields(raw, keys, keys) || !text(raw.path, 64) || !text(raw.deviceName, 128) || raw.deviceClass !== "MxDeviceMidiEffect" || !text(raw.hostName, 256) || raw.hostMidi !== true || raw.hostAudio !== false) { return null; }
        match = /^live_set tracks (0|[1-9][0-9]{0,3}) devices (0|[1-9][0-9]{0,2})$/.exec(raw.path);
        if (!match || Number(match[1]) > 4095 || Number(match[2]) > 127) { return null; }
        return {path: raw.path, deviceName: raw.deviceName, deviceClass: raw.deviceClass, hostName: raw.hostName, hostMidi: true, hostAudio: false};
    }
    function sanitizePlan(raw) {
        var keys = ["schema", "kind", "version", "publisher", "request", "source", "token", "mode", "complete", "sections", "tempo", "signatureNumerator", "signatureDenominator"], source;
        if (!fields(raw, keys, ["schema", "kind", "version", "publisher", "request", "source", "token", "mode", "complete"]) || raw.schema !== 2 || raw.kind !== "loopweaver.transition.plan/v2" || raw.version !== "0.5.0" || !opaque(raw.publisher, false) || !opaque(raw.request, true) || typeof raw.token !== "string" || raw.token.length > 128) { return null; }
        source = sourceDescriptor(raw.source); if (!source) { return null; }
        if (["off", "gentle", "build"].indexOf(raw.mode) < 0 || typeof raw.complete !== "boolean") { return null; }
        var out = {schema: 2, kind: "loopweaver.transition.plan/v2", version: "0.5.0", publisher: raw.publisher, request: raw.request, source: source, token: raw.token, mode: raw.mode, complete: raw.complete, sections: []};
        if (!raw.complete || raw.mode === "off") { out.mode = "off"; out.complete = false; return out; }
        // Init / Clear can revoke this source before a new manifest token exists.
        // Only an active complete plan requires a non-empty generated-run token.
        if (!raw.token) { return null; }
        if (!finite(raw.tempo) || raw.tempo < 20 || raw.tempo > 999 || !finite(raw.signatureNumerator) || raw.signatureNumerator < 1 || raw.signatureNumerator > 32 || Math.floor(raw.signatureNumerator) !== raw.signatureNumerator || [1, 2, 4, 8, 16].indexOf(raw.signatureDenominator) < 0) { return null; }
        if (!Array.isArray(raw.sections) || raw.sections.length < 1 || raw.sections.length > 64) { return null; }
        var previous = -1, i, s, used = {};
        for (i = 0; i < raw.sections.length; i++) {
            s = raw.sections[i];
            var normalizedType = s && typeof s.type === "string" ? s.type.charAt(0).toUpperCase() + s.type.slice(1).toLowerCase() : "";
            if (!s || typeof s.id !== "string" || !s.id || s.id.length > 128 || used["$" + s.id] || typeof s.enabled !== "boolean" || ["Intro", "Build", "Drop", "Break", "Groove", "Outro"].indexOf(normalizedType) < 0 || !finite(s.start) || !finite(s.end) || s.start < 0 || s.end <= s.start || s.end > 10000000 || s.start < previous || !finite(s.bars) || s.bars <= 0 || s.bars > 2048) { return null; }
            used["$" + s.id] = true; previous = s.end;
            out.sections.push({id: s.id, type: normalizedType, start: s.start, end: s.end, bars: s.bars, enabled: s.enabled});
        }
        out.tempo = raw.tempo; out.signatureNumerator = raw.signatureNumerator; out.signatureDenominator = raw.signatureDenominator;
        return out;
    }
    function bypass(reason) { return {active: false, gain: 1, highpassHz: 0, wet: 0, feedback: 0, delayMs: 250, sectionId: "", reason: reason || "Bypassed"}; }
    function controls(plan, beat, transport, options) {
        options = options || {};
        if (!plan || !plan.complete || plan.mode === "off" || options.enabled !== true || options.linked !== true || transport !== true || !finite(beat)) { return bypass("Bypassed / unlinked / stopped"); }
        var strength = finite(options.strength) ? clamp(options.strength, 0, 1) : 0.5;
        var tempo = finite(options.tempo) && options.tempo >= 20 && options.tempo <= 999 ? options.tempo : plan.tempo;
        var bar = plan.signatureNumerator * 4 / plan.signatureDenominator, s = null, i;
        for (i = 0; i < plan.sections.length; i++) { if (beat >= plan.sections[i].start && beat < plan.sections[i].end) { s = plan.sections[i]; break; } }
        if (!s || !s.enabled) { return bypass("Outside an enabled section"); }
        var c = {active: true, gain: 1, highpassHz: 0, wet: 0, feedback: 0, delayMs: clamp(30000 / tempo, 15, 1500), sectionId: s.id, reason: s.type};
        var length = s.end - s.start, fade = Math.min(2 * bar, length / 2), position;
        // Gentle mode only fades the outer two bars. Strength 0 is exact dry.
        if (s.type === "Intro") { position = clamp((beat - s.start) / fade, 0, 1); c.gain = 1 - strength * (1 - position); }
        if (s.type === "Outro") { position = clamp((s.end - beat) / fade, 0, 1); c.gain = 1 - strength * (1 - position); }
        if (s.type === "Build" && plan.mode === "build") {
            position = clamp((beat - Math.max(s.start, s.end - 8 * bar)) / Math.min(length, 8 * bar), 0, 1);
            c.highpassHz = 700 * strength * position * position;
            c.wet = 0.18 * strength * position * position; c.feedback = 0.32 * strength * position;
        }
        c.gain = clamp(c.gain, 0, 1); c.highpassHz = clamp(c.highpassHz, 0, 700); c.wet = clamp(c.wet, 0, 0.18); c.feedback = clamp(c.feedback, 0, 0.32);
        return c;
    }
    function sameSource(a, b) {
        if (!a || !b || a.schema !== 2 || b.schema !== 2 || a.kind !== "loopweaver.transition.plan/v2" || b.kind !== "loopweaver.transition.plan/v2" || a.version !== "0.5.0" || b.version !== "0.5.0" || !opaque(a.publisher, false) || a.publisher !== b.publisher) { return false; }
        var x = sourceDescriptor(a.source), y = sourceDescriptor(b.source);
        return !!x && !!y && x.path === y.path && x.deviceName === y.deviceName && x.deviceClass === y.deviceClass && x.hostName === y.hostName && x.hostMidi === y.hostMidi && x.hostAudio === y.hostAudio;
    }
    return {VERSION: "0.5.0", sanitizePlan: sanitizePlan, controls: controls, bypass: bypass, sameSource: sameSource};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LoopWeaverTransition; }
