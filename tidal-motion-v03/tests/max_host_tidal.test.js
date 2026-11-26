"use strict";
/* Real Tidal core + real BindingGuard + candidate host; only Max/Live are mocks.
 * Passing this file is offline adapter evidence, never native Live acceptance. */
var assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
var src = path.join(__dirname, "../src");
var test = require("node:test");
function close(a, b, tolerance) { assert.ok(Math.abs(a - b) <= tolerance, a + " differs from " + b); }
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function harness(options) {
    options = options || {};
    var events = [], tasks = [], globals = options.globals || {}, files = {}, ids = {}, reads = [], context;
    if (!globals.MasherMotion_0_1_runtime) { globals.MasherMotion_0_1_runtime = { sessionId: "mock-live-session-for-offline-test-only", claims: {} }; }
    var state = { beat: 0, playing: true, numerator: 4, denominator: 4, loop: false, loopStart: 0, loopLength: 16, selected: 101 };
    function gain(raw) { return 20 * Math.log(raw / 0.85) / Math.LN10; }
    function gainRaw(db) { return 0.85 * Math.pow(10, db / 20); }
    function frequency(raw) { return 2500 * Math.pow(4.8, (raw - 0.2) / 0.6); }
    function frequencyRaw(value) { return 0.2 + 0.6 * Math.log(value / 2500) / Math.log(4.8); }
    var parameters = {
        101: { name: "Gain", parent: 10, min: 0, max: 1, value: 0.85, physical: gain, inverse: gainRaw, unit: "dB", kind: "calibrated_gain", safeLow: -2, safeHigh: 0, middle: -1 },
        202: { name: "Frequency", parent: 20, min: 0, max: 1, value: 0.2 + 0.6 * 0.65, physical: frequency, inverse: frequencyRaw, unit: "Hz", kind: "calibrated_frequency", safeLow: 2500, safeHigh: 12000, middle: Math.sqrt(2500 * 12000) }
    };
    function display(parameter, raw) {
        var value = parameter.physical(raw);
        if (options.coarseGain && parameter.unit === "dB") { value = Math.round(value); }
        return value.toFixed(6) + " " + parameter.unit;
    }
    function calibration(id) {
        var p = parameters[id], lo = p.inverse(p.safeLow), hi = p.inverse(p.safeHigh);
        return {
            targetKind: p.kind, expectedOriginalName: p.name, expectedMin: p.min, expectedMax: p.max,
            evidenceId: "mock-accepted-target-" + id, safeMin: lo, safeMax: hi, safeRangeVerified: true,
            safeRangeEvidence: { source: "user-accepted-range", evidenceId: "acceptance-record-" + id, accepted: true, sessionId: context&&context.sessionId?context.sessionId:globals.MasherMotion_0_1_runtime.sessionId, runtimeId: id, min: p.min, max: p.max, safeMin: lo, safeMax: hi },
            calibration: { source: "live-readback", evidenceId: "mock-display-readback-" + id, unit: p.unit, points: [p.safeLow, p.middle, p.safeHigh].map(function (x) { return { value: p.inverse(x), physical: x, display: x + " " + p.unit }; }) }
        };
    }
    files["breath.json"] = JSON.stringify(calibration(101)); files["tide.json"] = JSON.stringify(calibration(202));
    context = vm.createContext({ console: console, jsarguments: ["max_motion_host.js", "tidal"] });
    var VMArray = vm.runInContext("Array", context);
    function array(values) { var a = new VMArray(); Array.prototype.push.apply(a, values); return a; }
    function FakeLiveAPI(callback, route) {
        this._id = route === "live_set" ? 1 : route === "this_device" ? 900 : route === "live_set view selected_parameter" ? state.selected : 0;
    }
    Object.defineProperty(FakeLiveAPI.prototype, "id", { get: function () { return this._id; }, set: function (id) { this._id = Number(id); } });
    Object.defineProperty(FakeLiveAPI.prototype, "unquotedpath", { get: function () { return "live_set tracks 0 devices " + this._id + " parameters 0"; } });
    FakeLiveAPI.prototype.get = function (key) {
        var p = parameters[this._id]; reads.push({ id: this._id, key: key });
        if (this._id === 1) {
            var fields = { current_song_time: state.beat, is_playing: state.playing ? 1 : 0, signature_numerator: state.numerator, signature_denominator: state.denominator, loop: state.loop ? 1 : 0, loop_start: state.loopStart, loop_length: state.loopLength };
            if (!(key in fields)) { throw new Error("Unknown song key " + key); }
            return array([fields[key]]);
        }
        if (key === "can_have_chains" && (this._id === 10 || this._id === 20)) { return array([0]); }
        if (!p || p.deleted) { throw new Error("Mock Live target deleted " + this._id); }
        var connected = Object.keys(ids).some(function (slot) { return ids[slot] === this._id; }, this);
        var values = { original_name: p.name, min: p.min, max: p.max, value: p.value, is_quantized: 0, is_enabled: connected ? 0 : 1, automation_state: p.automationState || 0 };
        if (key === "canonical_parent") { return array(["id", p.parent]); }
        if (!(key in values)) { throw new Error("Unknown parameter key " + key); }
        return array([values[key]]);
    };
    FakeLiveAPI.prototype.call = function (name, value) {
        var p = parameters[this._id]; reads.push({ id: this._id, method: name, argument: value });
        if (!p || p.deleted) { throw new Error("Mock Live target deleted " + this._id); }
        if (name !== "str_for_value") { throw new Error("Unexpected Live call " + name); }
        return array([display(p, Number(value))]);
    };
    FakeLiveAPI.prototype.set = function () { throw new Error("No direct LiveAPI.set is permitted in this mock test"); };
    function FakeTask(fn, receiver) { this.fn = fn; this.receiver = receiver; this.cancelled = false; this.scheduled = false; tasks.push(this); }
    FakeTask.prototype.repeat = function () { this.repeating = true; };
    FakeTask.prototype.cancel = function () { this.cancelled = true; };
    FakeTask.prototype.schedule = function (ms) { this.scheduled = true; this.delay = ms; };
    function FakeFile(name) { this.lines = files[name] === undefined ? [] : files[name].split("\n"); this.isopen = files[name] !== undefined; this.position = 0; this.eof = this.lines.length; }
    FakeFile.prototype.readline = function () { return this.lines[this.position++]; };
    FakeFile.prototype.close = function () { this.isopen = false; };
    context.LiveAPI = FakeLiveAPI; context.Task = FakeTask; context.File = FakeFile;
    context.Global = function (name) { if (!globals[name]) { globals[name] = {}; } return globals[name]; };
    context.arrayfromargs = function (args) { return Array.prototype.slice.call(args); };
    context.outlet = function () {
        var args = Array.prototype.slice.call(arguments), index = Number(args[0]); events.push(clone(args));
        if (index < 16 && index % 2 === 1 && args[1] === "id") { ids[(index - 1) / 2] = Number(args[2]); }
        else if (index < 16 && index % 2 === 0 && typeof args[1] === "number" && ids[index / 2]) { parameters[ids[index / 2]].value = args[1]; }
    };
    context.include = function (name) { vm.runInContext(fs.readFileSync(path.join(src, name), "utf8"), context, { filename: name }); };
    vm.runInContext(fs.readFileSync(path.join(src, "max_motion_host.js"), "utf8"), context, { filename: "max_motion_host.js" });
    function call(name) { var result=context[name].apply(context, Array.prototype.slice.call(arguments, 1));
        // Explicit fixture generation for the current mock initialization; these
        // records are synthetic and never used as real Live acceptance evidence.
        if(name==='init'){files['breath.json']=JSON.stringify(calibration(101));files['tide.json']=JSON.stringify(calibration(202));}
        return result;
    }
    function tick(beat, extra) {
        state.beat = beat;
        Object.keys(extra || {}).forEach(function (k) { state[k] = extra[k]; });
        call("poll"); return clone(context.engine.status());
    }
    function advance(end, increment) {
        var step = increment || 0.125, next;
        while (state.beat < end - 1e-9) { next = Math.min(end, state.beat + step); tick(next); }
        return clone(context.engine.status());
    }
    function bindBoth() { state.selected = 101; call("bind", 0, "breath.json"); state.selected = 202; call("bind", 1, "tide.json"); }
    function start() { call("loadbang"); call("init"); call("control", "breathDepth", 0.5); call("control", "tideDepth", 0.3); call("control", "center", 0.65); bindBoth(); call("enable"); assert.strictEqual(ids[0], 101); assert.strictEqual(ids[1], 202); }
    function detached() { assert.ok(Object.keys(ids).every(function (k) { return ids[k] === 0; })); assert.strictEqual(Object.keys(context.tokens).length, 0); }
    return { context: context, state: state, parameters: parameters, files: files, events: events, reads: reads, ids: ids, globals: globals, call: call, tick: tick, advance: advance, bindBoth: bindBoth, start: start, detached: detached,
        flush: function () { tasks.slice().forEach(function (t) { if (t.scheduled && !t.cancelled) { t.cancelled = true; t.fn.call(t.receiver); } }); },
        status: function () { return clone(context.engine.status()); },
        physicalOutput: function (id) { return parameters[id].physical(parameters[id].value); }
    };
}
test("v0.3 host starts with both depths zero and center 0.15 without ownership", function () {
    var h = harness(); h.call("loadbang"); h.call("init");
    assert.strictEqual(h.status().config.breathDepth, 0); assert.strictEqual(h.status().config.tideDepth, 0);
    assert.strictEqual(h.status().config.tideCenter, 0.15); assert.strictEqual(h.status().write, false); h.detached();
});
test("default load and explicit bindings remain disconnected", function () {
    var h = harness(); h.call("loadbang"); h.call("init"); h.bindBoth(); h.detached();
    assert.strictEqual(h.status().targetsValid, true); assert.strictEqual(h.status().write, false);
    assert.ok(h.reads.some(function (r) { return r.id === 101 && r.key === "canonical_parent"; }));
    var sampled=h.reads.filter(function (r) { return r.id === 202 && r.method === "str_for_value"; }).length;
    assert.ok(sampled >= 20 && sampled <= 90, "display curve sampling should stay bounded, calls=" + sampled);
});
test("raw current values are converted to physical units before enable", function () {
    var h = harness(); h.start(); assert.strictEqual(h.status().write, true);
    close(h.status().breathDb, 0, 1e-5); close(h.status().tidePosition, 0.65, 1e-8);
    h.advance(8); close(h.physicalOutput(101), -1, 0.025);
});
test("nonlinear parameter model uses measured curve rather than three-point linear assumption", function () {
    var h = harness(), s, i; h.start();
    for (i = 1; i <= 128; i += 1) {
        s = h.tick(i / 4);
        close(h.physicalOutput(101), s.breathDb, 0.025);
        close(h.physicalOutput(202), s.tideHz, Math.max(5, s.tideHz * 0.0025));
    }
});
test("changing one depth preserves the other depth and OWN state", function () {
    var h = harness(); h.start(); h.advance(3); h.call("control", "breathDepth", 1); h.advance(3.125);
    assert.strictEqual(h.status().config.breathDepth, 1); assert.strictEqual(h.status().config.tideDepth, 0.3); assert.strictEqual(h.status().write, true);
    h.call("control", "tideDepth", 0); h.advance(3.25); assert.strictEqual(h.status().config.breathDepth, 1); close(h.status().tidePosition, 0.65, 1e-8);
});
test("successive short and long period requests retain both pending values", function () {
    var h = harness(); h.start(); h.advance(1); h.call("control", "shortBars", 2); h.call("control", "longBars", 8);
    assert.strictEqual(h.status().pendingPeriods.shortBars, 2); assert.strictEqual(h.status().pendingPeriods.longBars, 8);
    assert.strictEqual(h.status().config.shortBars, 4); assert.strictEqual(h.status().config.longBars, 16);
    h.advance(3.875); assert.strictEqual(h.status().config.shortBars, 4); h.advance(4);
    assert.strictEqual(h.status().config.shortBars, 2); assert.strictEqual(h.status().config.longBars, 8);
    assert.strictEqual(h.status().pendingPeriods, null); assert.strictEqual(h.status().write, true);
});
test("freeze, next-bar release and Home route through the real core", function () {
    var h = harness(), held; h.start(); h.advance(2); held = h.status(); h.call("freeze", 1); h.advance(5);
    close(h.status().breathDb, held.breathDb, 1e-8); h.call("freeze", 0); h.advance(7.875); assert.strictEqual(h.status().state, "WAITING_UNFREEZE");
    h.advance(8); close(h.status().breathDb, held.breathDb, 1e-8); h.advance(8.125); h.call("home"); h.advance(12.125);
    assert.strictEqual(h.status().state, "HOME_HELD"); close(h.status().breathDb, 0, 1e-8); close(h.status().tidePosition, 0.65, 1e-8);
});
test("safe release sends a ramp and disconnects after scheduled completion", function () {
    var h = harness(); h.start(); h.advance(4); h.call("release"); assert.strictEqual(h.context.releasePending, true);
    assert.ok(h.events.some(function (e) { return e[0] === 0 && Array.isArray(e[1]) && e[1][1] === 100; }));
    h.flush(); h.detached(); assert.strictEqual(Object.keys(h.context.bound).length, 0); assert.strictEqual(h.status().write, false);
});
test("automation change before release prevents a new ramp to that target", function () {
    var h = harness(), before, emitted; h.start(); h.advance(2); h.parameters[101].automationState = 1; before = h.events.length;
    h.call("release"); emitted = h.events.slice(before); h.detached();
    assert.strictEqual(emitted.some(function (e) { return e[0] === 0 && Array.isArray(e[1]); }), false);
});
test("an old release timer cannot disconnect a newly validated OWN run", function () {
    var h = harness(); h.start(); h.call("release"); h.call("enable");
    // Either preserve the pending release, or cancel it when rejecting Enable.
    if (h.context.releasePending) { h.flush(); }
    h.bindBoth(); h.call("enable"); assert.strictEqual(h.ids[0], 101); assert.strictEqual(h.ids[1], 202);
    h.flush(); assert.strictEqual(h.ids[0], 101); assert.strictEqual(h.ids[1], 202); assert.strictEqual(h.status().write, true);
});
test("panic immediately releases IDs and clears bindings", function () {
    var h = harness(); h.start(); h.advance(2); h.call("panic"); h.detached(); assert.strictEqual(Object.keys(h.context.bound).length, 0); assert.strictEqual(h.status().state, "DISARMED");
});
test("restore cannot reconnect saved targets or resume OWN", function () {
    var h = harness(), saved; h.start(); h.advance(3); h.call("control", "tideDepth", 0.5); saved = h.call("getvalueof");
    h.call("setvalueof", saved); h.detached(); assert.strictEqual(h.status().state, "DISARMED"); assert.strictEqual(h.status().config.tideDepth, 0.5);
    h.tick(4); h.detached(); h.call("enable"); h.detached();
});
test("deleted target disconnects both outputs without same-index rebinding", function () {
    var h = harness(); h.start(); h.parameters[202].deleted = true; h.tick(0.125); h.detached(); assert.strictEqual(h.status().write, false);
    h.state.selected = 303; h.tick(0.25); h.detached();
});
test("core refusal at 3/4 disconnects existing remote IDs", function () {
    var h = harness(); h.start(); h.tick(0.125, { numerator: 3 }); h.detached(); assert.strictEqual(h.status().write, false);
});
test("invalid depth cannot keep control attached after next poll", function () {
    var h = harness(); h.start(); h.call("control", "breathDepth", 2); h.tick(0.125); h.detached(); assert.strictEqual(h.status().write, false);
});
test("loop boundary allows queued unfreeze instead of rescheduling forever", function () {
    var h = harness(); h.start(); h.state.loop = true; h.state.loopStart = 0; h.state.loopLength = 4;
    h.advance(2); h.call("freeze", 1); h.advance(3); h.call("freeze", 0); h.advance(3.875);
    h.tick(0); assert.strictEqual(h.status().state, "RUNNING"); h.advance(0.125); assert.strictEqual(h.status().write, true);
});
test("rejected display curve cannot leave an enableable stale binding", function () {
    var h = harness({ coarseGain: true }); h.call("loadbang"); h.call("init"); h.state.selected = 101; h.call("bind", 0, "breath.json");
    assert.strictEqual(Object.prototype.hasOwnProperty.call(h.context.bound, "0"), false);
    h.state.selected = 202; h.call("bind", 1, "tide.json"); h.call("enable"); h.detached();
    assert.strictEqual(h.events.some(function (e) { return e[0] < 16 && e[0] % 2 === 1 && e[1] === "id" && e[2] > 0; }), false);
});
test("second controller is blocked without disturbing first controller ownership", function () {
    var globals = {}, first = harness({ globals: globals }), second = harness({ globals: globals });
    first.start(); second.call("loadbang"); second.call("init"); second.bindBoth(); second.call("enable"); second.detached();
    assert.strictEqual(first.ids[0], 101); assert.strictEqual(first.ids[1], 202); assert.strictEqual(first.status().write, true); first.call("panic");
});
test("invalid second physical output fails before either slot receives a new value",function(){
    var h=harness();h.start();h.events.length=0;
    h.context.engine.tick=function(){return {write:true,breathDb:-1,tideHz:NaN};};
    h.tick(.125);h.detached();
    assert.strictEqual(h.events.filter(function(e){return e[0]<16&&e[0]%2===0;}).length,0);
});
test("Freeze synchronizes the command's musical position before holding its output",function(){
    var h=harness(),reference=harness();h.start();reference.start();
    h.state.beat=.5;reference.tick(.5);h.call('freeze',1);reference.call('freeze',1);
    close(h.status().breathDb,reference.status().breathDb,1e-12);assert.ok(h.status().breathDb<0);
});
test("binding samples the display curve adaptively and bounds str_for_value volume", function () {
    var h = harness(); h.call("loadbang"); h.call("init"); h.reads.length = 0;
    h.bindBoth();
    var calls = h.reads.filter(function (r) { return r.method === "str_for_value"; }).length;
    assert.ok(calls >= 20, "expected display curve sampling, got " + calls);
    assert.ok(calls <= 90, "bind str_for_value calls should be bounded, got " + calls);
    h.call("enable"); assert.strictEqual(h.ids[0], 101); assert.strictEqual(h.ids[1], 202);
});
test("steady-state polling re-verifies display calibration only on a bounded interval", function () {
    var h = harness(); h.start(); h.reads.length = 0;
    for (var i = 1; i <= 9; i += 1) { h.tick(i / 8); }
    assert.strictEqual(h.reads.filter(function (r) { return r.method === "str_for_value"; }).length, 0);
    for (i = 10; i <= 30; i += 1) { h.tick(i / 8); }
    var calls = h.reads.filter(function (r) { return r.method === "str_for_value"; }).length;
    assert.ok(calls >= 6 && calls <= 24, "bounded recheck calls=" + calls);
});
test("clock stall above one beat is continuous, not a seek, when wall time agrees", function () {
    var h = harness(), fake = 100000, frames = [];
    var VMDate = vm.runInContext("Date", h.context);
    VMDate.now = function () { return fake; };
    h.start();
    var original = h.context.engine.tick;
    h.context.engine.tick = function (frame) { frames.push(frame.discontinuity); return original.call(this, frame); };
    for (var i = 1; i <= 3; i += 1) { fake += 250; h.tick(i * 0.5); }
    fake += 1600; h.tick(3.7);
    assert.strictEqual(frames.at(-1), false);
    assert.strictEqual(h.status().write, true);
    fake += 50; h.tick(9.9);
    assert.strictEqual(frames.at(-1), true);
});
test("no wall-clock evidence keeps the conservative seek path for large forward jumps", function () {
    var h = harness(), frames = [];
    h.start();
    var original = h.context.engine.tick;
    h.context.engine.tick = function (frame) { frames.push(frame.discontinuity); return original.call(this, frame); };
    h.tick(5.5);
    assert.strictEqual(frames.at(-1), true);
});
