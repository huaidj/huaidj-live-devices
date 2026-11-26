/* Masher BindingGuard: ES5 UMD, pure runtime-local coordination, no Live calls.
 * 1.1.0: production validation accepts only real user acceptance records
 *        (source 'user-accepted-range'). Offline 'acceptance-test' fixtures can
 *        be exercised only through an explicit allowTestEvidence opt-in, which
 *        the host never passes. Structural checks still cannot prove a user
 *        really accepted a range or that a device is audibly safe.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BindingGuard = factory();
    }
}(this, function () {
    'use strict';

    var KEY = '__masher_binding_guard_v1__';
    var VERSION = '1.1.0';
    var MAX_INTEGER = 9007199254740991;
    var own = Object.prototype.hasOwnProperty;
    var EVIDENCE_FIELDS = ['source', 'evidenceId', 'accepted', 'sessionId', 'runtimeId',
        'min', 'max', 'safeMin', 'safeMax'];
    var PRODUCTION_EVIDENCE_SOURCES = ['user-accepted-range'];
    var OFFLINE_EVIDENCE_SOURCES = ['user-accepted-range', 'acceptance-test'];

    function record(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }
    function string(value) {
        return typeof value === 'string' && value.replace(/\s/g, '').length > 0;
    }
    function finite(value) {
        return typeof value === 'number' && isFinite(value);
    }
    function integer(value) {
        return finite(value) && Math.floor(value) === value && value <= MAX_INTEGER;
    }
    function fail(code, field) {
        return {ok: false, code: code, field: field || null};
    }
    function evidenceOptions(options) {
        var result = {allowTestEvidence: false};
        if (options === undefined || options === null) { return result; }
        if (!record(options)) { throw new TypeError('BindingGuard options must be an object'); }
        if (own.call(options, 'allowTestEvidence')) {
            if (typeof options.allowTestEvidence !== 'boolean') {
                throw new TypeError('allowTestEvidence must be a boolean');
            }
            result.allowTestEvidence = options.allowTestEvidence === true;
        }
        return result;
    }
    function copyDescriptor(d) {
        var result = {}, fields = ['sessionId', 'runtimeId', 'canonicalPath', 'originalName',
            'min', 'max', 'isQuantized', 'isEnabled', 'automationState', 'targetKind',
            'isOwnDeviceParameter', 'safeMin', 'safeMax', 'safeRangeVerified', 'source', 'evidenceId'];
        var i, proof = d.safeRangeEvidence;
        for (i = 0; i < fields.length; i += 1) { result[fields[i]] = d[fields[i]]; }
        result.safeRangeEvidence = {
            source: proof.source, evidenceId: proof.evidenceId, accepted: proof.accepted,
            sessionId: proof.sessionId, runtimeId: proof.runtimeId, min: proof.min, max: proof.max,
            safeMin: proof.safeMin, safeMax: proof.safeMax
        };
        if (d.targetKind !== 'rack_macro') {
            result.calibration = {source: d.calibration.source, evidenceId: d.calibration.evidenceId,
                unit: d.calibration.unit, points: []};
            for (i = 0; i < d.calibration.points.length; i += 1) {
                result.calibration.points.push({value: d.calibration.points[i].value,
                    physical: d.calibration.points[i].physical, display: d.calibration.points[i].display});
            }
        }
        return result;
    }
    function validateCalibration(d) {
        var c = d.calibration, i, point, previous;
        var unit = d.targetKind === 'calibrated_gain' ? 'dB' : 'Hz';
        if (!record(c) || c.source !== 'live-readback' || !string(c.evidenceId)) {
            return fail('CALIBRATION_EVIDENCE_REQUIRED', 'calibration');
        }
        if (c.unit !== unit) { return fail('CALIBRATION_UNIT_MISMATCH', 'calibration.unit'); }
        if (!Array.isArray(c.points) || c.points.length < 3) {
            return fail('CALIBRATION_POINTS_REQUIRED', 'calibration.points');
        }
        for (i = 0; i < c.points.length; i += 1) {
            point = c.points[i];
            if (!record(point) || !finite(point.value) || !finite(point.physical) || !string(point.display)) {
                return fail('INVALID_CALIBRATION_POINT', 'calibration.points');
            }
            if (point.value < d.min || point.value > d.max || (unit === 'Hz' && point.physical <= 0)) {
                return fail('CALIBRATION_POINT_OUT_OF_RANGE', 'calibration.points');
            }
            if (previous && (point.value <= previous.value || point.physical <= previous.physical)) {
                return fail('CALIBRATION_NOT_MONOTONIC', 'calibration.points');
            }
            previous = point;
        }
        if (c.points[0].value > d.safeMin || c.points[c.points.length - 1].value < d.safeMax) {
            return fail('CALIBRATION_DOES_NOT_COVER_SAFE_RANGE', 'calibration.points');
        }
        return {ok: true, code: 'OK'};
    }
    function validate(d, alreadyOwned, options) {
        var p, fields, i, k, calibration, allowedSources, source;
        if (!record(d)) { return fail('DESCRIPTOR_REQUIRED'); }
        if (d.source !== 'live-readback' || !string(d.evidenceId)) {
            return fail('READBACK_EVIDENCE_REQUIRED', 'source/evidenceId');
        }
        if (!string(d.sessionId) || !integer(d.runtimeId) || d.runtimeId <= 0) {
            return fail('INVALID_RUNTIME_IDENTITY', 'sessionId/runtimeId');
        }
        if (!string(d.canonicalPath) || !string(d.originalName)) {
            return fail('TARGET_DESCRIPTION_REQUIRED', 'canonicalPath/originalName');
        }
        if (d.targetKind !== 'rack_macro' && d.targetKind !== 'calibrated_gain' &&
                d.targetKind !== 'calibrated_frequency') {
            return fail('UNSUPPORTED_TARGET_KIND', 'targetKind');
        }
        if (d.isOwnDeviceParameter !== false) {
            return fail('SELF_TARGET_OR_UNVERIFIED_ANCESTRY', 'isOwnDeviceParameter');
        }
        if (d.isQuantized !== false) { return fail('NON_CONTINUOUS_OR_UNKNOWN', 'isQuantized'); }
        if (typeof d.isEnabled !== 'boolean' || (!alreadyOwned && d.isEnabled !== true)) {
            return fail('TARGET_DISABLED_OR_UNKNOWN', 'isEnabled');
        }
        // A playing or overridden automation lane is not safe for this OWN MVP.
        if (d.automationState !== 0) { return fail('AUTOMATION_UNSAFE_OR_UNKNOWN', 'automationState'); }
        if (!finite(d.min) || !finite(d.max) || !finite(d.max - d.min) || d.min >= d.max) {
            return fail('INVALID_NATIVE_RANGE', 'min/max');
        }
        if (!finite(d.safeMin) || !finite(d.safeMax) || !finite(d.safeMax - d.safeMin) || d.safeMin >= d.safeMax ||
                d.safeMin < d.min || d.safeMax > d.max) {
            return fail('INVALID_SAFE_RANGE', 'safeMin/safeMax');
        }
        if (d.safeRangeVerified !== true) {
            return fail('SAFE_RANGE_ACCEPTANCE_REQUIRED', 'safeRangeVerified');
        }
        p = d.safeRangeEvidence;
        if (!record(p)) {
            return fail('SAFE_RANGE_ACCEPTANCE_REQUIRED', 'safeRangeEvidence');
        }
        // Evidence is an acceptance record, not an extensible bag: unknown
        // fields would otherwise be silently ignored by the copy below.
        for (k in p) {
            if (own.call(p, k) && EVIDENCE_FIELDS.indexOf(k) < 0) {
                return fail('SAFE_RANGE_EVIDENCE_UNKNOWN_FIELD', 'safeRangeEvidence.' + k);
            }
        }
        if (p.accepted !== true) {
            return fail('SAFE_RANGE_ACCEPTANCE_REQUIRED', 'safeRangeEvidence.accepted');
        }
        allowedSources = (options && options.allowTestEvidence === true) ?
            OFFLINE_EVIDENCE_SOURCES : PRODUCTION_EVIDENCE_SOURCES;
        source = p.source;
        if (allowedSources.indexOf(source) < 0) {
            if (source === 'acceptance-test') {
                return fail('SAFE_RANGE_TEST_EVIDENCE_REJECTED', 'safeRangeEvidence.source');
            }
            return fail('SAFE_RANGE_ACCEPTANCE_REQUIRED', 'safeRangeEvidence.source');
        }
        if (!string(p.evidenceId)) {
            return fail('SAFE_RANGE_ACCEPTANCE_REQUIRED', 'safeRangeEvidence.evidenceId');
        }
        fields = ['sessionId', 'runtimeId', 'min', 'max', 'safeMin', 'safeMax'];
        for (i = 0; i < fields.length; i += 1) {
            if (p[fields[i]] !== d[fields[i]]) {
                return fail('SAFE_RANGE_EVIDENCE_MISMATCH', 'safeRangeEvidence.' + fields[i]);
            }
        }
        if (d.targetKind !== 'rack_macro') {
            calibration = validateCalibration(d);
            if (!calibration.ok) { return calibration; }
        }
        return {ok: true, code: 'OK', descriptor: copyDescriptor(d)};
    }
    function validateDescriptor(desc, options) {
        return validate(desc, false, evidenceOptions(options));
    }
    function targetKey(d) { return JSON.stringify([d.sessionId, d.runtimeId]); }
    function slotKey(owner, slot) { return JSON.stringify([owner, slot]); }
    function fingerprint(d) {
        var points = [], i;
        if (d.calibration) {
            for (i = 0; i < d.calibration.points.length; i += 1) {
                points.push([d.calibration.points[i].value, d.calibration.points[i].physical]);
            }
        }
        // Names/paths can change without replacing an object; isEnabled can change
        // because our own live.remote~ has taken control. Fresh evidence IDs may vary.
        return JSON.stringify([d.targetKind, d.min, d.max, d.safeMin, d.safeMax,
            d.isQuantized, d.calibration ? d.calibration.unit : null, points]);
    }
    function newState(previousEpoch) {
        return {schema: 1, nextEpoch: integer(previousEpoch) && previousEpoch >= 0 ? previousEpoch : 0,
            claims: Object.create(null), slots: Object.create(null),
            liveMarker: function () { return 'Masher BindingGuard runtime only'; }};
    }
    function createRegistry(sharedObject, options) {
        var state, policy = evidenceOptions(options);
        if (!record(sharedObject)) { throw new TypeError('BindingGuard requires a shared runtime object'); }
        state = own.call(sharedObject, KEY) ? sharedObject[KEY] : null;
        if (state && state.schema !== 1) { throw new Error('Unsupported BindingGuard registry schema'); }
        if (!state || typeof state.liveMarker !== 'function') {
            // JSON-restored state cannot auto-resume claims: the live marker is gone.
            state = newState(state ? state.nextEpoch : 0);
            sharedObject[KEY] = state;
        }
        if (!record(state.claims) || !record(state.slots) || !integer(state.nextEpoch) || state.nextEpoch < 0) {
            throw new Error('Invalid BindingGuard shared state');
        }
        function retire(entry) {
            if (state.claims[entry.key] !== entry) { return false; }
            delete state.claims[entry.key];
            if (state.slots[entry.slotKey] === entry.key) { delete state.slots[entry.slotKey]; }
            if (state.nextEpoch < MAX_INTEGER) { state.nextEpoch += 1; }
            return true;
        }
        function held(token) {
            var key, entry;
            if (sharedObject[KEY] !== state) { return null; }
            if (!record(token) || !string(token.sessionId) || !integer(token.runtimeId)) { return null; }
            key = targetKey(token);
            entry = state.claims[key];
            // Tokens are opaque in-memory leases, not reconstructible DTOs.
            if (!entry || entry.token !== token || entry.token.epoch !== token.epoch) { return null; }
            return entry;
        }
        function invalidate(entry, result) {
            result.invalidated = retire(entry);
            result.requiresHostDisconnect = result.invalidated;
            return result;
        }
        function claim(owner, slot, desc) {
            var validation, d, key, sk, entry, token;
            if (sharedObject[KEY] !== state) { return fail('STALE_REGISTRY'); }
            if (!string(owner)) { return fail('INVALID_OWNER', 'owner'); }
            if (!string(slot)) { return fail('INVALID_SLOT', 'slot'); }
            validation = validate(desc, false, policy);
            if (!validation.ok) { return validation; }
            d = validation.descriptor; key = targetKey(d); sk = slotKey(owner, slot);
            entry = state.claims[key];
            if (entry) {
                if (entry.token.owner !== owner || entry.token.slot !== slot) {
                    return {ok: false, code: 'TARGET_IN_USE', heldBy: {owner: entry.token.owner, slot: entry.token.slot}};
                }
                if (entry.fingerprint !== fingerprint(d)) {
                    return invalidate(entry, fail('TARGET_DESCRIPTOR_CHANGED'));
                }
                return {ok: true, code: 'ALREADY_OWNED', token: entry.token, descriptor: copyDescriptor(d)};
            }
            if (own.call(state.slots, sk)) { return fail('SLOT_IN_USE', 'slot'); }
            if (state.nextEpoch >= MAX_INTEGER) { return fail('EPOCH_EXHAUSTED'); }
            state.nextEpoch += 1;
            token = {sessionId: d.sessionId, runtimeId: d.runtimeId, epoch: state.nextEpoch, owner: owner, slot: slot};
            Object.freeze(token);
            state.claims[key] = {key: key, slotKey: sk, token: token, descriptor: d, fingerprint: fingerprint(d)};
            state.slots[sk] = key;
            return {ok: true, code: 'CLAIMED', token: token, descriptor: copyDescriptor(d)};
        }
        function validateClaim(token, currentDescriptor) {
            var entry = held(token), validation, d;
            if (!entry) { return fail('STALE_TOKEN'); }
            validation = validate(currentDescriptor, true, policy);
            if (!validation.ok) { return invalidate(entry, validation); }
            d = validation.descriptor;
            if (d.sessionId !== token.sessionId || d.runtimeId !== token.runtimeId) {
                return invalidate(entry, fail('TARGET_IDENTITY_CHANGED'));
            }
            if (entry.fingerprint !== fingerprint(d)) {
                return invalidate(entry, fail('TARGET_DESCRIPTOR_CHANGED'));
            }
            return {ok: true, code: 'VALID', token: token, descriptor: copyDescriptor(d)};
        }
        function release(token) {
            var entry = held(token);
            if (!entry) { return {ok: true, code: 'ALREADY_RELEASED_OR_STALE', released: false}; }
            retire(entry);
            return {ok: true, code: 'RELEASED', released: true, token: token};
        }
        function releaseOwner(owner) {
            var keys, i, entry, tokens = [];
            if (sharedObject[KEY] !== state) { return fail('STALE_REGISTRY'); }
            if (!string(owner)) { return fail('INVALID_OWNER', 'owner'); }
            keys = Object.keys(state.claims);
            for (i = 0; i < keys.length; i += 1) {
                entry = state.claims[keys[i]];
                if (entry.token.owner === owner) {
                    tokens.push(entry.token); retire(entry);
                }
            }
            return {ok: true, code: 'OWNER_RELEASED', released: tokens.length, releasedTokens: tokens};
        }
        return {claim: claim, validateClaim: validateClaim, release: release, releaseOwner: releaseOwner};
    }
    return {version: VERSION, validateDescriptor: validateDescriptor, createRegistry: createRegistry};
}));
