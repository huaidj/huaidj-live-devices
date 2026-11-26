"use strict";
var assert = require("assert");
var fs = require("fs");
var vm = require("vm");
var path = require("path");
var Core = require("../src/tidal_motion_core.js");
var test = require("node:test");
function close(actual, expected, tolerance) { assert.ok(Math.abs(actual - expected) <= (tolerance || 1e-8), actual + " != " + expected); }
/* Synthetic fixtures test the evidence gate, not actual Live calibration. */
function proofs() {
    return {
        breath: { targetId: "fixture-breath", verified: true, currentValue: 0, identity: "Utility Breath Gain", calibration: {
            source: "live-readback", evidenceId: "synthetic-test-only-breath", unit: "dB",
            points: [{ physicalValue: -2, hostValue: 0.7 }, { physicalValue: 0, hostValue: 0.8 }]
        } },
        tide: { targetId: "fixture-tide", verified: true, currentValue: Core.tideHz(0.65), identity: "Auto Filter Tide Frequency", calibration: {
            source: "live-readback", evidenceId: "synthetic-test-only-tide", unit: "Hz",
            points: [{ physicalValue: 2500, hostValue: 0.4 }, { physicalValue: 6000, hostValue: 0.6 }, { physicalValue: 12000, hostValue: 0.8 }]
        } }
    };
}
function frame(beat, extra) {
    var out = { beat: beat, playing: true, numerator: 4, denominator: 4 }, k;
    for (k in (extra || {})) { if (Object.prototype.hasOwnProperty.call(extra, k)) { out[k] = extra[k]; } }
    return out;
}
function ready(config) { var c = Core.create(config); assert.ok(c.setTargets(proofs()).ok); assert.ok(c.enable("OWN").ok); c.tick(frame(0)); return c; }
function expected(beat, cfg) {
    var p = (beat - cfg.originBeat) / (cfg.shortBars * 4);
    var q = (beat - cfg.originBeat) / (cfg.longBars * 4);
    var amplitude = cfg.tideDepth * Math.min(0.25, cfg.tideCenter, 1 - cfg.tideCenter);
    return { breathDb: -cfg.breathDepth * (1 - Math.cos(2 * Math.PI * p)), tidePosition: cfg.tideCenter + amplitude * Math.sin(2 * Math.PI * q) };
}
test("disarmed default and explicit OWN gate", function () {
    var c = Core.create(); assert.strictEqual(c.tick(frame(8)).write, false); assert.strictEqual(c.status().state, "DISARMED");
    assert.strictEqual(c.enable("OWN").ok, false);
    c.setTargets(proofs()); assert.strictEqual(c.enable("FOLLOW").ok, false);
    assert.strictEqual(c.enable("OWN").ok, false); // invalid mode revoked the proof
    c.setTargets(proofs()); assert.strictEqual(c.enable("OWN").ok, true);
});
test("calibration evidence, endpoints and duplicate target guards", function () {
    var c = Core.create(), p = proofs(); p.tide.verified = false; assert.strictEqual(c.setTargets(p).ok, false);
    p = proofs(); p.tide.targetId = p.breath.targetId; assert.strictEqual(c.setTargets(p).reason, "duplicate_target");
    p = proofs(); p.tide.calibration.points.pop(); assert.strictEqual(c.setTargets(p).ok, false);
    p = proofs(); p.tide.calibration.source = "manual-guess"; assert.strictEqual(c.setTargets(p).ok, false);
    p = proofs(); p.tide.calibration.unit = "normalized"; assert.strictEqual(c.setTargets(p).ok, false);
    p = proofs(); p.tide.calibration.points[1] = null; assert.strictEqual(c.setTargets(p).ok, false);
    p = proofs(); p.tide.calibration.points[1].hostValue = 0.9; assert.strictEqual(c.setTargets(p).reason, "nonmonotonic_calibration");
    p = proofs(); p.breath.currentValue = 1; assert.strictEqual(c.setTargets(p).reason, "current_value_out_of_contract");
});
test("physical readback tolerances permit device rounding without widening output bounds", function () {
    var c = Core.create(), p = proofs();
    p.breath.currentValue = 0.001; p.breath.calibration.points[0].physicalValue = -1.999;
    p.tide.currentValue = 2499.9; p.tide.calibration.points[0].physicalValue = 2500.1; p.tide.calibration.points[2].physicalValue = 11999.9;
    assert.ok(c.setTargets(p).ok); assert.ok(c.enable("OWN").ok);
    var r = c.tick(frame(0)); assert.ok(r.breathDb <= 0); assert.ok(r.tideHz >= 2500);
});
test("64-bar analytic cycles at quarter-beat steps", function () {
    var c = ready(), i, r, e, cfg = c.status().config;
    for (i = 1; i <= 1024; i += 1) {
        r = c.tick(frame(i / 4)); e = expected(i / 4, cfg);
        close(r.breathDb, e.breathDb); close(r.tidePosition, e.tidePosition); close(r.tideHz, Core.tideHz(e.tidePosition));
    }
    close(r.breathDb, 0); close(r.tideHz, Core.tideHz(0.65));
});
test("depth zero, half and full have true multiplicative depth", function () {
    [0, 0.5, 1].forEach(function (depth) {
        var c = ready({ breathDepth: depth, tideDepth: depth });
        close(c.tick(frame(8)).breathDb, -2 * depth);
        close(c.tick(frame(16)).tidePosition, 0.65 + 0.25 * depth);
        c.setDepths(0, 0); c.tick(frame(16.125));
        close(c.tick(frame(20)).breathDb, 0); close(c.tick(frame(40)).tidePosition, 0.65);
    });
});
test("same beat trajectory independent of tempo and wall clock", function () {
    var a = ready(), b = ready(), i, x, y;
    for (i = 1; i <= 256; i += 1) {
        x = a.tick(frame(i / 4, { tempo: 80 })); y = b.tick(frame(i / 4, { tempo: i < 100 ? 115 : 92 }));
        close(x.breathDb, y.breathDb); close(x.tideHz, y.tideHz);
    }
});
test("supported 2/8 periods and musical origin", function () {
    var c = ready({ shortBars: 2, longBars: 8, originBeat: 4 }), i, r, e;
    for (i = 1; i < 260; i += 1) { r = c.tick(frame(i / 4)); e = expected(i / 4, c.status().config); close(r.breathDb, e.breathDb); close(r.tidePosition, e.tidePosition); }
});
test("bounded outputs including extreme center and depths", function () {
    [0, 0.99, 1].forEach(function (center) {
        var c = ready({ breathDepth: 1, tideDepth: 1, tideCenter: center }), i, r;
        for (i = 1; i <= 256; i += 1) { r = c.tick(frame(i / 4)); assert.ok(r.breathDb >= -2 && r.breathDb <= 0); assert.ok(r.tideHz >= 2500 && r.tideHz <= 12000); }
    });
});
test("stop holds output and phase; resume does not catch up", function () {
    var c = ready(), before = c.tick(frame(8)), r;
    r = c.tick(frame(999, { playing: false })); close(r.breathDb, before.breathDb); close(r.tideHz, before.tideHz); assert.strictEqual(r.phaseBeat, 8);
    c.tick(frame(0, { playing: false })); r = c.tick(frame(50)); close(r.breathDb, before.breathDb); close(r.tideHz, before.tideHz);
    r = c.tick(frame(50.125)); close(r.breathDb, expected(50.125, c.status().config).breathDb);
});
test("freeze release waits next bar and ramps continuously", function () {
    var c = ready(), held = c.tick(frame(2)), r;
    c.freeze(); c.tick(frame(5)); c.unfreeze(); r = c.tick(frame(7.99));
    assert.strictEqual(r.state, "WAITING_UNFREEZE"); close(r.breathDb, held.breathDb);
    r = c.tick(frame(8)); assert.strictEqual(r.state, "RUNNING"); close(r.breathDb, held.breathDb); close(r.tideHz, held.tideHz);
    r = c.tick(frame(8.125)); close(r.breathDb, expected(8.125, c.status().config).breathDb);
});
test("Home takes one musical bar then holds", function () {
    var c = ready(), start = c.tick(frame(8)), r;
    c.home(); r = c.tick(frame(10)); close(r.breathDb, start.breathDb / 2);
    r = c.tick(frame(12)); assert.strictEqual(r.state, "HOME_HELD"); close(r.breathDb, 0); close(r.tidePosition, 0.65);
    r = c.tick(frame(120)); close(r.breathDb, 0); close(r.tidePosition, 0.65);
});
test("Home pauses while stopped and resumes remaining musical duration", function () {
    var c = ready(), held = c.tick(frame(8)), r;
    c.tick(frame(20, { playing: false })); c.home(); r = c.tick(frame(300, { playing: false })); close(r.breathDb, held.breathDb);
    r = c.tick(frame(300)); close(r.breathDb, held.breathDb);
    r = c.tick(frame(302)); close(r.breathDb, held.breathDb / 2);
    r = c.tick(frame(304)); close(r.breathDb, 0); assert.strictEqual(r.state, "HOME_HELD");
});
test("period changes apply at next bar with no instantaneous jump", function () {
    var c = ready(), r, before;
    c.tick(frame(5)); c.setPeriods(2, 8); before = expected(8,c.status().config); c.tick(frame(7.9)); assert.strictEqual(c.status().config.shortBars, 4);
    // Continuity is at the scheduled musical boundary, not the previous poll.
    r = c.tick(frame(8)); assert.strictEqual(c.status().config.shortBars, 2); close(r.breathDb, before.breathDb); close(r.tidePosition, before.tidePosition);
    r = c.tick(frame(8.125)); close(r.breathDb, expected(8.125, c.status().config).breathDb);
});
test("forward and backward seeks hold first value then use short ramp", function () {
    var c = ready(), before = c.tick(frame(7)), r;
    r = c.tick(frame(100, { discontinuity: true })); close(r.breathDb, before.breathDb); close(r.tideHz, before.tideHz);
    r = c.tick(frame(100.125)); close(r.breathDb, expected(100.125, c.status().config).breathDb);
    before = r; r = c.tick(frame(3)); close(r.breathDb, before.breathDb);
    r = c.tick(frame(3.125)); close(r.breathDb, expected(3.125, c.status().config).breathDb);
});
test("whole-bar loop release and queued period change", function () {
    var c = ready(), extra = { loop: true, loopStart: 0, loopEnd: 16 }, before, r;
    before = c.tick(frame(14, extra)); c.freeze(); c.setPeriods(2, 8); c.unfreeze(); c.tick(frame(15.875, extra));
    r = c.tick(frame(0, extra)); assert.strictEqual(r.state, "RUNNING"); assert.strictEqual(c.status().config.shortBars, 2); close(r.breathDb, before.breathDb);
    r = c.tick(frame(0.125, extra)); close(r.breathDb, expected(0.125, c.status().config).breathDb);
});
test("bad signature, loop or missing mapping fails closed", function () {
    var c = ready(); assert.strictEqual(c.tick(frame(1, { numerator: 3 })).write, false); assert.strictEqual(c.enable("OWN").ok, false);
    c = ready(); assert.strictEqual(c.tick(frame(1, { loop: true, loopStart: 1, loopEnd: 17 })).reason, "unsupported_loop_boundaries");
    c = ready(); assert.strictEqual(c.tick(frame(1, { mappingValid: false })).write, false);
    c = ready(); assert.strictEqual(c.tick({ beat: 1, playing: true }).write, false);
});
test("invalid configurations and updates never keep writing", function () {
    [{ shortBars: 3 }, { longBars: 4 }, { breathDepth: 2 }, { tideDepth: NaN }, { originBeat: Infinity }, { rampBeats: 0 }, { newField: true }].forEach(function (cfg) { assert.throws(function () { Core.create(cfg); }); });
    var c = ready(); assert.strictEqual(c.setDepths(-1, 0.3).ok, false); assert.strictEqual(c.tick(frame(2)).write, false);
    c = ready(); assert.strictEqual(c.setPeriods(3, 16).ok, false); assert.strictEqual(c.status().write, false);
    c = ready(); assert.strictEqual(c.tick(frame(Infinity)).write, false);
});
test("save restore keeps settings and last outputs but never resumes ownership", function () {
    var c = ready(), snap, restored, r;
    c.tick(frame(8)); c.freeze(); snap = c.serialize(); assert.strictEqual(JSON.stringify(snap).indexOf("fixture-breath"), -1);
    restored = Core.restore(JSON.stringify(snap)); r = restored.tick(frame(10)); assert.strictEqual(r.write, false); close(r.breathDb, snap.lastOutput.breathDb);
    assert.strictEqual(restored.status().restoreHints.control.frozen, true);
    assert.deepStrictEqual(restored.serialize().targetHints, snap.targetHints);
    assert.strictEqual(restored.enable("OWN").ok, false);
    restored.setTargets(proofs()); restored.enable("OWN"); assert.strictEqual(restored.tick(frame(10)).write, true);
});
test("pending period choice survives save without restoring an expired deadline", function () {
    var c = ready(), restored;
    c.tick(frame(5)); c.setPeriods(2, 8); restored = Core.restore(c.serialize());
    assert.strictEqual(restored.status().config.shortBars, 2); assert.strictEqual(restored.status().config.longBars, 8); assert.strictEqual(restored.status().pendingPeriods, null); assert.strictEqual(restored.status().write, false);
});
test("unknown snapshot schema or fields are explicitly rejected", function () {
    var s = ready().serialize(); s.schemaVersion = 2; assert.throws(function () { Core.restore(s); });
    s = ready().serialize(); s.futureField = 1; assert.throws(function () { Core.restore(s); });
    s = ready().serialize(); s.lastOutput.tidePosition = 2; assert.throws(function () { Core.restore(s); });
});
test("same-beat ticks do not advance ramps or emit NaN", function () {
    var c = ready(), before = c.tick(frame(4)), i, r;
    c.setDepths(1, 1);
    for (i = 0; i < 10; i += 1) { r = c.tick(frame(4)); close(r.breathDb, before.breathDb); assert.ok(isFinite(r.tideHz)); }
});
test("Home and Freeze have defined precedence", function () {
    var c = ready(), r;
    c.tick(frame(8)); c.freeze(); c.home(); assert.strictEqual(c.tick(frame(9)).state, "HOMING");
    c.freeze(); r = c.tick(frame(20)); assert.strictEqual(r.state, "FROZEN");
    c.unfreeze(); c.tick(frame(24)); assert.strictEqual(c.tick(frame(24.125)).state, "RUNNING");
});
test("UMD can load without Node or Live globals", function () {
    var context = {}, source = fs.readFileSync(path.join(__dirname, "../src/tidal_motion_core.js"), "utf8");
    vm.runInNewContext(source, context); assert.ok(context.TidalMotionCore); assert.strictEqual(context.TidalMotionCore.create().status().write, false);
});
test("same-value continuous controls do not retrigger or delay the oscillator", function () {
    [1/16,1/64,1/256].forEach(function(step){
        var c=ready(),b,r,e;
        c.tick(frame(16));
        for(b=16+step;b<=32+EPSILON;b+=step){
            c.setDepths(0.5,0.3);c.setCenter(0.65);r=c.tick(frame(b));e=expected(b,c.status().config);
            close(r.breathDb,e.breathDb,1e-10);close(r.tidePosition,e.tidePosition,1e-10);
        }
    });
});
var EPSILON=1e-9;
test("period boundary is evaluated analytically when a poll arrives after it", function () {
    var a=ready(),b=ready(),x,y;
    [a,b].forEach(function(c){c.tick(frame(5));c.setPeriods(2,8);c.tick(frame(7.75));});
    a.tick(frame(8));x=a.tick(frame(8.0625));y=b.tick(frame(8.0625));
    close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
    x=a.tick(frame(8.125));y=b.tick(frame(8.125));close(x.breathDb,y.breathDb,1e-10);
});
test("unfreeze boundary is independent of observing the exact bar", function () {
    var a=ready(),b=ready(),x,y;
    [a,b].forEach(function(c){c.tick(frame(2));c.freeze();c.tick(frame(5));c.unfreeze();c.tick(frame(7.75));});
    a.tick(frame(8));x=a.tick(frame(8.0625));y=b.tick(frame(8.0625));
    close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
});
test("dense changing controls retain response instead of asymptotically stalling", function () {
    var outputs=[];
    [1/16,1/64,1/256].forEach(function(step){
        var c=ready({breathDepth:0}),i;c.tick(frame(7));
        for(i=1;i<=Math.round(1/step);i+=1){c.tick(frame(7+i*step));c.setDepths(i*step,0.3);}
        outputs.push(c.status().breathDb);
        assert.ok(c.status().breathDb<-1.7,JSON.stringify(outputs));
        close(c.tick(frame(8.125)).breathDb,expected(8.125,c.status().config).breathDb,1e-10);
    });
    assert.ok(Math.max.apply(Math,outputs)-Math.min.apply(Math,outputs)<0.15,JSON.stringify(outputs));
});
test("headroom-aware tide remains centered and has no clipped plateau", function () {
    var c=ready({tideCenter:0.99,tideDepth:1}),i,r,total=0,atCeiling=0,count=4096;
    c.tick(frame(64));
    for(i=0;i<count;i+=1){r=c.tick(frame(64+i*64/count));total+=r.tidePosition;if(r.tidePosition>=1-1e-12)atCeiling+=1;}
    close(total/count,0.99,1e-10);assert.ok(atCeiling/count<0.001);
    close(c.status().effectiveTideAmplitude,0.01,1e-10);
    assert.strictEqual(c.status().headroomLimited,true);
    c.setDepths(0.5,0.5);c.tick(frame(128.125));close(c.status().effectiveTideAmplitude,0.005,1e-10);
});
test("same-position stop/resume preserves an in-flight control transition", function () {
    var a=ready(),b=ready(),x,y;
    [a,b].forEach(function(c){c.tick(frame(6));c.setDepths(1,0.6);c.tick(frame(6.0625));});
    b.tick(frame(6.0625,{playing:false}));b.tick(frame(6.0625));
    x=a.tick(frame(6.125));y=b.tick(frame(6.125));close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
});
test("no-op center during Home preserves the existing trajectory and deadline", function () {
    var a=ready(),b=ready(),x,y;
    [a,b].forEach(function(c){c.tick(frame(8));c.home();c.tick(frame(10));});
    b.setCenter(0.65);x=a.tick(frame(11));y=b.tick(frame(11));
    close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
    assert.strictEqual(b.tick(frame(12)).state,'HOME_HELD');
});
test("period requests are idempotent and returning to current periods cancels pending choice", function () {
    var c=ready();c.tick(frame(5));c.setPeriods(4,16);assert.strictEqual(c.status().pendingPeriods,null);
    c.setPeriods(2,8);c.tick(frame(6));c.setPeriods(2,8);assert.strictEqual(c.status().pendingPeriods.due,8);
    c.setPeriods(4,16);assert.strictEqual(c.status().pendingPeriods,null);
});
test("algorithm version is persisted; legacy restore is explicit and unknown version rejects", function () {
    var c=ready(),saved=c.serialize(),legacy,r;
    assert.strictEqual(saved.algorithmVersion,'tidal-motion/2');
    legacy=JSON.parse(JSON.stringify(saved));delete legacy.algorithmVersion;r=Core.restore(legacy);
    assert.strictEqual(r.status().write,false);assert.ok(r.status().migrationWarnings.length>0);
    assert.strictEqual(r.serialize().algorithmVersion,'tidal-motion/2');
    saved.algorithmVersion='future/99';assert.throws(function(){Core.restore(saved);});
});
test("non-finite calculated musical span fails closed even when endpoints are finite", function () {
    var c=ready();c.tick(frame(-1e308,{discontinuity:true}));
    var r=c.tick(frame(1e308));assert.strictEqual(r.write,false);assert.ok(isFinite(r.breathDb));assert.ok(isFinite(r.tideHz));
});
test("Home center retarget preserves Breath curve and original completion time", function () {
    var a=ready(),b=ready(),x,y;
    [a,b].forEach(function(c){c.tick(frame(8));c.home();c.tick(frame(10));});
    b.setCenter(0.8);x=a.tick(frame(11));y=b.tick(frame(11));close(x.breathDb,y.breathDb,1e-10);
    y=b.tick(frame(12));close(y.tidePosition,0.8,1e-10);assert.strictEqual(y.state,'HOME_HELD');
    b.setDepths(1,1);y=b.tick(frame(16));close(y.breathDb,0);close(y.tidePosition,0.8);
});
test("loop reentry and queued events agree at common post-wrap beats", function () {
    [false,true].forEach(function(queued){
        var a=ready(),b=ready(),x,y,loop={loop:true,loopStart:0,loopEnd:16};
        [a,b].forEach(function(c){c.tick(frame(14,loop));if(queued){c.freeze();c.setPeriods(2,8);c.unfreeze();}c.tick(frame(15.75,loop));});
        a.tick(frame(0,loop));x=a.tick(frame(0.0625,loop));y=b.tick(frame(0.0625,loop));
        close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
        x=a.tick(frame(0.125,loop));y=b.tick(frame(0.125,loop));close(x.breathDb,y.breathDb,1e-10);
    });
});
test("same timed control events yield identical common-beat output at different poll cadences", function () {
    var a=ready(),b=ready(),events=[6,6.0625,6.125,6.1875],i,beat,x,y;
    for(i=0;i<events.length;i+=1){
        beat=events[i];if(i){a.tick(frame(beat-0.03125));}
        x=a.tick(frame(beat));y=b.tick(frame(beat));close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
        a.setDepths(0.3+i*0.15,0.2+i*0.2);b.setDepths(0.3+i*0.15,0.2+i*0.2);
        a.setCenter(0.8-i*0.05);b.setCenter(0.8-i*0.05);
    }
    x=a.tick(frame(6.3125));y=b.tick(frame(6.3125));close(x.breathDb,y.breathDb,1e-10);close(x.tidePosition,y.tidePosition,1e-10);
});
test("rapidly reversing controls stay finite and bounded", function () {
    var c=ready(),i,r;
    for(i=1;i<=2048;i+=1){
        c.tick(frame(i/128));c.setDepths(i%2,(i%3)/2);c.setCenter((i%5)/4);r=c.status();
        assert.ok(isFinite(r.breathDb)&&r.breathDb>=-2&&r.breathDb<=0);
        assert.ok(isFinite(r.tidePosition)&&r.tidePosition>=0&&r.tidePosition<=1);
        assert.ok(r.effectiveTideAmplitude>=0&&r.effectiveTideAmplitude<=0.25);
    }
});
test("headroom boundary reports zero symmetric movement at exact endpoints", function () {
    [0,1].forEach(function(center){var c=ready({tideCenter:center,tideDepth:1});c.tick(frame(64));
        close(c.status().effectiveTideAmplitude,0);assert.strictEqual(c.status().headroomLimited,true);
        close(c.tick(frame(80)).tidePosition,center);});
});
test("overflow in musical phase offset also revokes output", function () {
    var c=ready({originBeat:1e308}),r=c.tick(frame(-1e308,{discontinuity:true}));
    assert.strictEqual(r.write,false);assert.strictEqual(r.reason,'non_finite_phase');assert.ok(isFinite(r.tideHz));
});

test("v0.3 two-cycle combinations 2/16 and 4/8 stay analytic over 64 bars", function () {
    [{ shortBars: 2, longBars: 16 }, { shortBars: 4, longBars: 8 }].forEach(function (cfg) {
        var c = ready(cfg), i, r, e;
        for (i = 1; i <= 1024; i += 1) { r = c.tick(frame(i / 4)); e = expected(i / 4, c.status().config); close(r.breathDb, e.breathDb, 1e-9); close(r.tidePosition, e.tidePosition, 1e-9); }
    });
});
test("v0.3 headroom boundary at center .75 keeps full symmetric amplitude", function () {
    var c = ready({ tideCenter: 0.75, tideDepth: 1 }); c.tick(frame(64));
    close(c.status().effectiveTideAmplitude, 0.25, 1e-12); assert.strictEqual(c.status().headroomLimited, false);
});
test("v0.3 period change requested exactly on a bar boundary waits for the following bar", function () {
    var c = ready(); c.tick(frame(8)); c.setPeriods(2, 8);
    assert.deepStrictEqual(c.status().pendingPeriods, { shortBars: 2, longBars: 8, due: 12 });
    c.tick(frame(12)); assert.strictEqual(c.status().config.shortBars, 2);
});
test("v0.3 freeze holds a pending period switch and unfreezes into the new phase", function () {
    var c = ready(), r, e;
    c.tick(frame(5)); c.freeze(); c.setPeriods(2, 8); c.unfreeze(); c.tick(frame(7.9));
    assert.strictEqual(c.status().state, "WAITING_UNFREEZE");
    c.tick(frame(8)); assert.strictEqual(c.status().state, "RUNNING"); assert.strictEqual(c.status().config.shortBars, 2);
    r = c.tick(frame(8.125)); e = expected(8.125, c.status().config);
    close(r.breathDb, e.breathDb, 1e-9); close(r.tidePosition, e.tidePosition, 1e-9);
});
test("v0.3 repeated unfreeze requests keep the same next-bar boundary", function () {
    var c = ready(); c.tick(frame(5)); c.freeze(); c.tick(frame(5.5)); c.unfreeze(); c.unfreeze();
    c.tick(frame(7.9)); assert.strictEqual(c.tick(frame(8)).state, "RUNNING");
});
test("v0.3 queued period and unfreeze both apply at the same reachable bar", function () {
    var c = ready(), r, e;
    c.tick(frame(5)); c.freeze(); c.setPeriods(2, 8); c.unfreeze(); c.tick(frame(8));
    assert.strictEqual(c.status().state, "RUNNING"); assert.strictEqual(c.status().config.shortBars, 2);
    r = c.tick(frame(8.125)); e = expected(8.125, c.status().config);
    close(r.breathDb, e.breathDb, 1e-9); close(r.tidePosition, e.tidePosition, 1e-9);
});
test("v0.3 Home across a loop wrap still takes exactly one played bar", function () {
    var c = ready(), loop = { loop: true, loopStart: 0, loopEnd: 8 }, r;
    c.tick(frame(6, loop)); c.home(); c.tick(frame(7.9, loop));
    assert.strictEqual(c.status().state, "HOMING");
    r = c.tick(frame(2, loop));
    assert.strictEqual(r.state, "HOME_HELD"); close(r.breathDb, 0); close(r.tidePosition, 0.65);
});
test("v0.3 a period request made while stopped applies after Resume at a reachable bar", function () {
    var c = ready();
    c.tick(frame(5)); c.tick(frame(5, { playing: false })); c.setPeriods(2, 8);
    c.tick(frame(5, { playing: false })); c.tick(frame(5));
    assert.strictEqual(c.status().config.shortBars, 4);
    c.tick(frame(8)); assert.strictEqual(c.status().config.shortBars, 2);
});
