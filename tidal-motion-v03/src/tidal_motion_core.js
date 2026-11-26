/* Tidal Motion: pure, ES5-compatible musical-time core. No Live API calls. */
(function (root, factory) {
    if (typeof module !== "undefined" && module.exports) {
        module.exports = factory();
    } else {
        root.TidalMotionCore = factory();
    }
}(this, function () {
    "use strict";
    var EPS = 1e-8;
    var VERSION = "0.2.0-offline-dev", ALGORITHM_VERSION = "tidal-motion/2";
    var DEFAULTS = {
        shortBars: 4, longBars: 16, breathDepth: 0.5, tideDepth: 0.3,
        tideCenter: 0.65, originBeat: 0, rampBeats: 0.125
    };
    function number(x) { return typeof x === "number" && isFinite(x); }
    function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
    function copy(x) { return JSON.parse(JSON.stringify(x)); }
    function fraction(x) { return ((x % 1) + 1) % 1; }
    function nextBar(beat) { return (Math.floor((beat + EPS) / 4) + 1) * 4; }
    function atBar(beat) { return Math.abs(beat / 4 - Math.round(beat / 4)) < EPS; }
    function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
    function curve(from, to, velocity, start, duration) {
        var slope = duration > 0 ? (to - from) / duration : 0;
        // Monotone cubic Hermite: keep useful incoming velocity, but do not
        // overshoot a bounded control when the user reverses direction.
        velocity = slope > 0 ? clamp(velocity, 0, 3 * slope) : slope < 0 ? clamp(velocity, 3 * slope, 0) : 0;
        return { from: from, to: to, velocity: velocity, start: start, duration: duration };
    }
    function curveAt(c, clock) {
        var t, t2, t3, value, velocity;
        if (c.duration <= 0 || clock >= c.start + c.duration) { return {value:c.to,velocity:0}; }
        if (clock <= c.start) { return {value:c.from,velocity:c.velocity}; }
        t = (clock-c.start)/c.duration; t2=t*t; t3=t2*t;
        value=(2*t3-3*t2+1)*c.from+(t3-2*t2+t)*c.duration*c.velocity+(-2*t3+3*t2)*c.to;
        velocity=((6*t2-6*t)*c.from+(-6*t2+6*t)*c.to)/c.duration+(3*t2-4*t+1)*c.velocity;
        return {value:clamp(value,Math.min(c.from,c.to),Math.max(c.from,c.to)),velocity:velocity};
    }
    function hz(position) { return 2500 * Math.pow(4.8, clamp(position, 0, 1)); }
    function position(value) { return Math.log(value / 2500) / Math.log(4.8); }
    function validDepth(x) { return number(x) && x >= 0 && x <= 1; }
    function config(input) {
        var out = copy(DEFAULTS), k;
        input = input || {};
        if (typeof input !== "object" || Array.isArray(input)) { throw new Error("invalid_config"); }
        for (k in input) {
            if (Object.prototype.hasOwnProperty.call(input, k)) {
                if (!Object.prototype.hasOwnProperty.call(DEFAULTS, k)) { throw new Error("unknown_config_field:" + k); }
                out[k] = input[k];
            }
        }
        if (out.shortBars !== 2 && out.shortBars !== 4) { throw new Error("invalid_short_period"); }
        if (out.longBars !== 8 && out.longBars !== 16) { throw new Error("invalid_long_period"); }
        if (!validDepth(out.breathDepth) || !validDepth(out.tideDepth) || !validDepth(out.tideCenter)) { throw new Error("invalid_depth_or_center"); }
        if (!number(out.originBeat)) { throw new Error("invalid_origin"); }
        if (!number(out.rampBeats) || out.rampBeats <= 0 || out.rampBeats > 1) { throw new Error("invalid_ramp"); }
        return out;
    }
    function proofError(proof, unit, low, high, count) {
        var c, points, i, seenLow = false, seenHigh = false, direction = 0, delta;
        var tolerance = unit === "Hz" ? 1 : 0.01;
        if (!proof || proof.verified !== true || typeof proof.targetId !== "string" || !proof.targetId) { return "unverified_target"; }
        if (!number(proof.currentValue) || proof.currentValue < low - tolerance || proof.currentValue > high + tolerance) { return "current_value_out_of_contract"; }
        c = proof.calibration;
        if (!c || c.source !== "live-readback" || typeof c.evidenceId !== "string" || !c.evidenceId || c.unit !== unit) { return "missing_calibration_evidence"; }
        points = c.points;
        if (!Array.isArray(points) || points.length < count) { return "insufficient_calibration_points"; }
        points = points.slice().sort(function (a, b) { return a.physicalValue - b.physicalValue; });
        for (i = 0; i < points.length; i += 1) {
            if (!points[i] || !number(points[i].physicalValue) || !number(points[i].hostValue)) { return "invalid_calibration_point"; }
            if (Math.abs(points[i].physicalValue - low) <= tolerance) { seenLow = true; }
            if (Math.abs(points[i].physicalValue - high) <= tolerance) { seenHigh = true; }
            if (i) {
                if (points[i].physicalValue <= points[i - 1].physicalValue) { return "duplicate_calibration_physical_value"; }
                delta = points[i].hostValue - points[i - 1].hostValue;
                if (Math.abs(delta) < EPS || (direction && delta * direction <= 0)) { return "nonmonotonic_calibration"; }
                direction = delta > 0 ? 1 : -1;
            }
        }
        if (!seenLow || !seenHigh) { return "missing_contract_endpoints"; }
        if (count > 2 && !points.some(function (p) { return p.physicalValue > low && p.physicalValue < high; })) { return "missing_interior_calibration"; }
        return null;
    }
    function Core(input) {
        this._config = config(input);
        this._enabled = false;
        this._targetsValid = false;
        this._targets = null;
        this._reason = "explicit_own_enable_required";
        this._frame = null;
        this._clock = 0;
        this._phaseBeat = null;
        this._breath = 0;
        this._tide = this._config.tideCenter;
        this._transition = null;
        this._frozen = false;
        this._pendingUnfreeze = null;
        this._pendingPeriods = null;
        this._home = null;
        this._homeHeld = false;
        this._startPending = false;
        this._restoreHints = null;
        this._migrationWarnings = [];
        this._resetControls();
    }
    Core.prototype._resetControls = function () {
        this._controlCurves = {
            breathDepth:curve(this._config.breathDepth,this._config.breathDepth,0,this._clock,0),
            tideDepth:curve(this._config.tideDepth,this._config.tideDepth,0,this._clock,0),
            tideCenter:curve(this._config.tideCenter,this._config.tideCenter,0,this._clock,0)
        };
    };
    Core.prototype._effectiveControls = function () {
        return {breathDepth:curveAt(this._controlCurves.breathDepth,this._clock).value,
            tideDepth:curveAt(this._controlCurves.tideDepth,this._clock).value,
            tideCenter:curveAt(this._controlCurves.tideCenter,this._clock).value};
    };
    Core.prototype._setControl = function (name, value, immediate) {
        var current=curveAt(this._controlCurves[name],this._clock);
        this._config[name]=value;
        this._controlCurves[name]=immediate?curve(value,value,0,this._clock,0):
            curve(current.value,value,current.velocity,this._clock,this._config.rampBeats);
    };
    Core.prototype._cancel = function () {
        this._transition = null; this._pendingUnfreeze = null; this._pendingPeriods = null;
        this._frozen = false; this._home = null; this._homeHeld = false; this._startPending = false;
    };
    Core.prototype.disable = function (reason) {
        this._enabled = false; this._targetsValid = false;
        this._reason = reason || "disabled_requires_fresh_readback";
        this._cancel();
        return { ok: true, reason: this._reason };
    };
    Core.prototype._fault = function (reason) { this.disable(reason); return { ok: false, reason: reason }; };
    Core.prototype.setTargets = function (targets) {
        var err;
        this.disable("target_validation_pending");
        if (!targets || !targets.breath || !targets.tide) { return this._fault("missing_targets"); }
        try {
            err = proofError(targets.breath, "dB", -2, 0, 2) || proofError(targets.tide, "Hz", 2500, 12000, 3);
        } catch (e) { err = "invalid_calibration_points"; }
        if (err) { return this._fault(err); }
        if (targets.breath.targetId === targets.tide.targetId) { return this._fault("duplicate_target"); }
        this._targets = copy(targets); this._targetsValid = true;
        this._breath = clamp(targets.breath.currentValue, -2, 0);
        this._tide = clamp(position(targets.tide.currentValue), 0, 1);
        this._reason = "validated_waiting_explicit_own";
        return { ok: true };
    };
    Core.prototype.enable = function (mode) {
        if (mode !== "OWN") { return this._fault("explicit_own_mode_required"); }
        if (!this._targetsValid) { return this._fault("fresh_target_validation_required"); }
        this._cancel(); this._resetControls(); this._enabled = true; this._reason = null; this._startPending = true;
        return { ok: true };
    };
    Core.prototype._ramp = function () {
        this._transition = { start: this._clock, duration: this._config.rampBeats, breath: this._breath, tide: this._tide };
    };
    Core.prototype.setDepths = function (breath, tide) {
        if (!validDepth(breath) || !validDepth(tide)) { return this._fault("invalid_depth"); }
        if (breath===this._config.breathDepth && tide===this._config.tideDepth) { return {ok:true,unchanged:true}; }
        if (breath!==this._config.breathDepth) { this._setControl('breathDepth',breath,!this._enabled||this._frozen||!!this._home); }
        if (tide!==this._config.tideDepth) { this._setControl('tideDepth',tide,!this._enabled||this._frozen||!!this._home); }
        return { ok: true };
    };
    Core.prototype.setCenter = function (value) {
        var current;
        if (!validDepth(value)) { return this._fault("invalid_center"); }
        if (value===this._config.tideCenter) { return {ok:true,unchanged:true}; }
        this._setControl('tideCenter',value,!this._enabled||this._frozen||!!this._home);
        if (this._home) {
            current=curveAt(this._home.tide,this._clock);
            this._home.tide=curve(current.value,value,current.velocity,this._clock,Math.max(EPS,this._home.end-this._clock));
        }
        return { ok: true };
    };
    Core.prototype.setPeriods = function (shortBars, longBars) {
        if ((shortBars !== 2 && shortBars !== 4) || (longBars !== 8 && longBars !== 16)) { return this._fault("invalid_period"); }
        if (shortBars===this._config.shortBars && longBars===this._config.longBars) {
            this._pendingPeriods=null;return {ok:true,unchanged:true};
        }
        if (this._pendingPeriods && shortBars===this._pendingPeriods.shortBars && longBars===this._pendingPeriods.longBars) { return {ok:true,unchanged:true}; }
        if (!this._enabled) {
            this._config.shortBars = shortBars; this._config.longBars = longBars;
        } else {
            this._pendingPeriods = { shortBars: shortBars, longBars: longBars, due: this._frame ? nextBar(this._frame.beat) : null };
        }
        return { ok: true };
    };
    Core.prototype.freeze = function () {
        if (!this._enabled) { return { ok: false, reason: "not_enabled" }; }
        this._frozen = true; this._pendingUnfreeze = null; this._transition = null;
        this._home = null; this._homeHeld = false;
        return { ok: true };
    };
    Core.prototype.unfreeze = function () {
        if (!this._enabled) { return { ok: false, reason: "not_enabled" }; }
        if (this._frozen) { this._pendingUnfreeze = { due: this._frame ? nextBar(this._frame.beat) : null }; }
        return { ok: true };
    };
    Core.prototype.home = function () {
        if (!this._enabled) { return { ok: false, reason: "not_enabled" }; }
        this._frozen = false; this._pendingUnfreeze = null; this._transition = null;
        this._homeHeld = false;
        this._home = {end:this._clock+4,
            breath:curve(this._breath,0,0,this._clock,4),
            tide:curve(this._tide,this._config.tideCenter,0,this._clock,4)};
        return { ok: true };
    };
    Core.prototype._state = function () {
        if (!this._enabled) { return "DISARMED"; }
        if (!this._frame || !this._frame.playing) { return "STOPPED"; }
        if (this._pendingUnfreeze) { return "WAITING_UNFREEZE"; }
        if (this._frozen) { return "FROZEN"; }
        if (this._home) { return "HOMING"; }
        if (this._homeHeld) { return "HOME_HELD"; }
        return "RUNNING";
    };
    Core.prototype._output = function () {
        var effective=this._effectiveControls(),headroom=Math.min(0.25,effective.tideCenter,1-effective.tideCenter);
        return {
            write: this._enabled && this._targetsValid,
            breathDb: this._breath, tideHz: hz(this._tide), tidePosition: this._tide,
            phaseBeat: this._phaseBeat, state: this._state(), reason: this._reason,
            frozen: this._frozen, homeHeld: this._homeHeld,
            pendingPeriods: this._pendingPeriods ? copy(this._pendingPeriods) : null,
            effectiveControls:effective,effectiveTideAmplitude:effective.tideDepth*headroom,
            headroomLimited:effective.tideDepth>0&&headroom<0.25-EPS,algorithmVersion:ALGORITHM_VERSION
        };
    };
    Core.prototype.status = function () {
        var out = this._output(); out.config = copy(this._config); out.targetsValid = this._targetsValid;
        out.restoreHints = this._restoreHints ? copy(this._restoreHints) : null;
        out.migrationWarnings=this._migrationWarnings.slice();out.version=VERSION;
        return out;
    };
    Core.prototype._render = function (beat) {
        var desiredBreath,desiredTide,ps,pl,t,mix,effective,headroom,offset;
        if(this._frozen){return true;}
        if(this._home){
            this._breath=curveAt(this._home.breath,this._clock).value;
            this._tide=curveAt(this._home.tide,this._clock).value;
            if(this._clock>=this._home.end-EPS){
                this._breath=0;this._tide=this._config.tideCenter;this._home=null;this._homeHeld=true;
                this._controlCurves.tideCenter=curve(this._config.tideCenter,this._config.tideCenter,0,this._clock,0);
            }
            return true;
        }
        effective=this._effectiveControls();
        if(this._homeHeld){desiredBreath=0;desiredTide=effective.tideCenter;}
        else{
            offset=beat-this._config.originBeat;
            if(!number(offset)){this._fault('non_finite_phase');return false;}
            this._phaseBeat=beat;
            ps=fraction(offset/(4*this._config.shortBars));pl=fraction(offset/(4*this._config.longBars));
            desiredBreath=-effective.breathDepth*(1-Math.cos(2*Math.PI*ps));
            headroom=Math.min(0.25,effective.tideCenter,1-effective.tideCenter);
            desiredTide=effective.tideCenter+headroom*effective.tideDepth*Math.sin(2*Math.PI*pl);
        }
        t=this._transition;
        if(t){
            mix=smooth((this._clock-t.start)/t.duration);
            desiredBreath=t.breath+(desiredBreath-t.breath)*mix;
            desiredTide=t.tide+(desiredTide-t.tide)*mix;
            if(this._clock>=t.start+t.duration-EPS){this._transition=null;}
        }
        if(!number(desiredBreath)||!number(desiredTide)){this._fault('non_finite_output');return false;}
        this._breath=clamp(desiredBreath,-2,0);this._tide=clamp(desiredTide,0,1);return true;
    };
    Core.prototype.tick = function (frame) {
        var previous=this._frame,delta=0,resumed,seek,wrapped=false,loopValid=false;
        var startClock=this._clock,endClock,resumeMoved,events=[],p,i,j,event,group,needsRamp;
        if(!frame||!number(frame.beat)||typeof frame.playing!=='boolean'){
            this._fault('invalid_transport_frame');return this._output();
        }
        if(frame.numerator!==4||frame.denominator!==4){this._fault('unsupported_time_signature');return this._output();}
        if(frame.mappingValid===false){this._fault('target_mapping_invalidated');return this._output();}
        if(frame.loop===true){
            loopValid=number(frame.loopStart)&&number(frame.loopEnd)&&number(frame.loopEnd-frame.loopStart)&&frame.loopEnd>frame.loopStart&&atBar(frame.loopStart)&&atBar(frame.loopEnd);
            if(!loopValid){this._fault('unsupported_loop_boundaries');return this._output();}
        }
        resumed=frame.playing&&(!previous||!previous.playing);seek=frame.discontinuity===true;
        if(previous&&previous.playing&&frame.playing){
            delta=frame.beat-previous.beat;
            if(!number(delta)){this._fault('non_finite_musical_span');return this._output();}
            if(delta < -EPS){
                wrapped=!seek&&loopValid&&previous.loop===true&&previous.loopStart===frame.loopStart&&previous.loopEnd===frame.loopEnd&&
                    previous.beat>=frame.loopStart&&previous.beat<=frame.loopEnd&&frame.beat>=frame.loopStart&&frame.beat<frame.loopEnd;
                if(wrapped){delta=frame.loopEnd-previous.beat+frame.beat-frame.loopStart;}else{seek=true;}
            }
            if(seek){delta=0;}
        }
        this._frame=copy(frame);
        if(!this._enabled||!frame.playing){return this._output();}
        endClock=startClock+Math.max(0,delta);
        if(!number(delta)||!number(endClock)){this._fault('non_finite_musical_clock');return this._output();}
        resumeMoved=resumed&&this._phaseBeat!==null&&Math.abs(frame.beat-this._phaseBeat)>EPS;
        if(this._startPending||seek||resumeMoved){
            if(!this._frozen&&!this._home){this._ramp();}
            this._startPending=false;
        }
        function schedule(pending,type){
            var distance;
            if(!pending){return;}
            if(pending.due===null||seek||(resumed&&frame.beat>pending.due+EPS)){pending.due=nextBar(frame.beat);}
            if(seek){return;}
            if(wrapped){
                if(pending.due<previous.beat-EPS||pending.due>frame.loopEnd+EPS){return;}
                distance=clamp(pending.due-previous.beat,0,delta);
            }else{
                if(frame.beat<pending.due-EPS){return;}
                distance=previous&&previous.playing?clamp(pending.due-previous.beat,0,delta):0;
            }
            events.push({clock:startClock+distance,beat:pending.due,type:type});
        }
        schedule(this._pendingPeriods,'periods');schedule(this._pendingUnfreeze,'unfreeze');
        if(wrapped){events.push({clock:startClock+(frame.loopEnd-previous.beat),beat:frame.loopEnd,type:'wrap'});}
        events.sort(function(a,b){return a.clock-b.clock;});
        // At most two queued control events plus a loop boundary. Evaluate their
        // actual musical times, not the timestamp of whichever poll noticed them.
        for(i=0;i<events.length;i=j){
            event=events[i];group=[];j=i;
            while(j<events.length&&Math.abs(events[j].clock-event.clock)<EPS){group.push(events[j]);j+=1;}
            this._clock=event.clock;
            if(!this._render(event.beat)){return this._output();}
            needsRamp=false;
            for(var g=0;g<group.length;g+=1){
                if(group[g].type==='periods'&&this._pendingPeriods){
                    p=this._pendingPeriods;this._config.shortBars=p.shortBars;this._config.longBars=p.longBars;
                    this._pendingPeriods=null;needsRamp=true;
                }else if(group[g].type==='unfreeze'&&this._pendingUnfreeze){
                    this._frozen=false;this._pendingUnfreeze=null;needsRamp=true;
                }else if(group[g].type==='wrap'){needsRamp=true;}
            }
            if(needsRamp&&!this._frozen&&!this._home){this._ramp();}
        }
        this._clock=endClock;this._render(frame.beat);return this._output();
    };
    Core.prototype.serialize = function () {
        var hints = this._restoreHints ? copy(this._restoreHints.targets) : {}, key, p;
        if (this._targets) {
            for (key in this._targets) {
                if (Object.prototype.hasOwnProperty.call(this._targets, key)) {
                    p = this._targets[key];
                    hints[key] = { identity: p.identity ? copy(p.identity) : null, previousEvidenceId: p.calibration.evidenceId };
                }
            }
        }
        return {
            schemaVersion: 1, algorithmVersion: ALGORITHM_VERSION, config: copy(this._config),
            lastOutput: { breathDb: this._breath, tidePosition: this._tide },
            controlHints: { frozen: this._frozen, homeHeld: this._homeHeld },
            pendingPeriods: this._pendingPeriods ? { shortBars: this._pendingPeriods.shortBars, longBars: this._pendingPeriods.longBars } : null,
            targetHints: hints
        };
    };
    function restore(snapshot) {
        var s = typeof snapshot === "string" ? JSON.parse(snapshot) : snapshot, out, key;
        if (!s || s.schemaVersion !== 1 || !s.config || !s.lastOutput) { throw new Error("invalid_snapshot_schema"); }
        for (key in s) {
            if (Object.prototype.hasOwnProperty.call(s, key) && ["schemaVersion", "algorithmVersion", "config", "lastOutput", "controlHints", "pendingPeriods", "targetHints"].indexOf(key) < 0) { throw new Error("unknown_snapshot_field:" + key); }
        }
        if(s.algorithmVersion!==undefined&&s.algorithmVersion!=='tidal-motion/1'&&s.algorithmVersion!==ALGORITHM_VERSION){throw new Error('unsupported_algorithm_version');}
        if (!number(s.lastOutput.breathDb) || s.lastOutput.breathDb < -2 || s.lastOutput.breathDb > 0 || !validDepth(s.lastOutput.tidePosition)) { throw new Error("invalid_snapshot_output"); }
        out = new Core(s.config);
        if(s.algorithmVersion!==ALGORITHM_VERSION){out._migrationWarnings.push('legacy_v1_to_v2_headroom_and_transition_timing_changed');}
        if (s.pendingPeriods) {
            if ((s.pendingPeriods.shortBars !== 2 && s.pendingPeriods.shortBars !== 4) || (s.pendingPeriods.longBars !== 8 && s.pendingPeriods.longBars !== 16)) { throw new Error("invalid_snapshot_pending_periods"); }
            out._config.shortBars = s.pendingPeriods.shortBars; out._config.longBars = s.pendingPeriods.longBars;
        }
        out._breath = s.lastOutput.breathDb; out._tide = s.lastOutput.tidePosition;
        out._restoreHints = copy({ control: s.controlHints || {}, targets: s.targetHints || {} });
        out._reason = "restored_disarmed_requires_fresh_readback";
        return out;
    }
    return { version: VERSION, algorithmVersion: ALGORITHM_VERSION, schemaVersion: 1, create: function (input) { return new Core(input); }, restore: restore, tideHz: hz };
}));
