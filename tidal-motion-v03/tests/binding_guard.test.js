'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Guard = require('../src/binding_guard.js');

// These are explicit mock evidence records for an offline contract test.
// They do not certify any actual Live parameter, range or audible result.
function descriptor(id = 101, changes = {}) {
  const d = Object.assign({sessionId:'mock-live-session', runtimeId:id,
    canonicalPath:'live_set tracks 0 devices 0 parameters 1', originalName:'Macro 1',
    min:0, max:127, isQuantized:false, isEnabled:true, automationState:0,
    targetKind:'rack_macro', isOwnDeviceParameter:false, safeMin:10, safeMax:100,
    safeRangeVerified:true, source:'live-readback', evidenceId:'mock-readback-1'}, changes);
  if (!Object.prototype.hasOwnProperty.call(changes, 'safeRangeEvidence')) {
    // Structural fixture only. The module cannot prove a real user acceptance;
    // strict production mode requires the user-accepted-range source label and
    // the offline test path must be requested explicitly.
    d.safeRangeEvidence = {source:'user-accepted-range', evidenceId:'mock-range-acceptance-1', accepted:true,
      sessionId:d.sessionId, runtimeId:d.runtimeId, min:d.min, max:d.max,
      safeMin:d.safeMin, safeMax:d.safeMax};
  }
  return d;
}
function calibrated(kind = 'calibrated_gain') {
  const d = descriptor(202,{targetKind:kind,min:0,max:1,safeMin:0.2,safeMax:0.8});
  const hz = kind === 'calibrated_frequency';
  d.calibration = {source:'live-readback', evidenceId:'mock-str-for-value-calibration', unit:hz?'Hz':'dB',
    points:[{value:0.2,physical:hz?2500:-2,display:hz?'2.50 kHz':'-2.00 dB'},
      {value:0.5,physical:hz?6000:-1,display:hz?'6.00 kHz':'-1.00 dB'},
      {value:0.8,physical:hz?12000:0,display:hz?'12.0 kHz':'0.00 dB'}]};
  return d;
}
function acquired(reg, owner='instance-A', slot='slot-colour', d=descriptor()) {
  const result = reg.claim(owner,slot,d);
  assert.equal(result.ok,true,JSON.stringify(result));
  return result.token;
}

test('requires actual readback, explicit range acceptance and continuous eligible parameters', () => {
  assert.equal(Guard.validateDescriptor(descriptor()).ok,true);
  for (const change of [
    {source:'preset'},{evidenceId:''},{safeRangeVerified:false},{safeRangeEvidence:null},
    {isQuantized:true},{isQuantized:0},{isEnabled:false},{automationState:1},{automationState:2},
    {automationState:'0'},{isOwnDeviceParameter:true},{isOwnDeviceParameter:undefined},
    {targetKind:'raw_parameter'},{runtimeId:0},{runtimeId:NaN},{sessionId:''},
    {canonicalPath:''},{originalName:''}
  ]) assert.equal(Guard.validateDescriptor(descriptor(101,change)).ok,false,JSON.stringify(change));
});
test('valid native ranges never imply accepted safe ranges', () => {
  const d=descriptor(); delete d.safeRangeEvidence;
  assert.equal(Guard.validateDescriptor(d).ok,false);
  d.safeRangeEvidence={...descriptor().safeRangeEvidence,source:'live-readback'};
  assert.equal(Guard.validateDescriptor(d).ok,false);
  d.safeRangeEvidence={...descriptor().safeRangeEvidence,accepted:false};
  assert.equal(Guard.validateDescriptor(d).ok,false);
  d.safeRangeEvidence={...descriptor().safeRangeEvidence,runtimeId:999};
  assert.equal(Guard.validateDescriptor(d).ok,false);
});
test('rejects nonfinite, empty and out-of-bounds ranges', () => {
  for (const change of [{min:NaN},{max:Infinity},{max:0},{safeMin:-1},{safeMax:128},
    {safeMin:100,safeMax:100},{safeMin:110},{safeMax:NaN},{min:'0'}]) {
    assert.equal(Guard.validateDescriptor(descriptor(101,change)).ok,false,JSON.stringify(change));
  }
  const d=descriptor(); d.safeRangeEvidence.safeMax=101;
  assert.equal(Guard.validateDescriptor(d).ok,false);
});
test('calibrated gain/frequency require readback-derived monotonic physical mapping', () => {
  assert.equal(Guard.validateDescriptor(calibrated()).ok,true);
  assert.equal(Guard.validateDescriptor(calibrated('calibrated_frequency')).ok,true);
  for (const mutate of [d=>delete d.calibration,
    d=>d.calibration.source='guessed', d=>d.calibration.unit='normalized',
    d=>d.calibration.evidenceId='', d=>d.calibration.points.pop(),
    d=>d.calibration.points[1].value=0.2, d=>d.calibration.points[1].physical=-3,
    d=>d.calibration.points[1].physical=NaN, d=>d.calibration.points[1].display='',
    d=>d.calibration.points[0].value=0.3]) {
    const d=calibrated();mutate(d);assert.equal(Guard.validateDescriptor(d).ok,false);
  }
  const hz=calibrated('calibrated_frequency');hz.calibration.points[0].physical=0;
  assert.equal(Guard.validateDescriptor(hz).ok,false);
});
test('same target cannot be owned across slots or instances sharing registry', () => {
  const shared={},a=Guard.createRegistry(shared),b=Guard.createRegistry(shared);
  const token=acquired(a);
  assert.equal(a.claim('instance-A','different-slot',descriptor()).code,'TARGET_IN_USE');
  assert.equal(b.claim('instance-B','slot-colour',descriptor()).code,'TARGET_IN_USE');
  assert.equal(a.claim('instance-A','slot-colour',descriptor()).token,token);
  assert.equal(a.claim('instance-A','slot-colour',descriptor(102)).code,'SLOT_IN_USE');
});
test('identity is scoped by session and runtime id, not name/path', () => {
  const reg=Guard.createRegistry({}),token=acquired(reg);
  const renamed=descriptor(101,{originalName:'Renamed macro',canonicalPath:'live_set tracks 3 devices 2 parameters 1'});
  assert.equal(reg.validateClaim(token,renamed).ok,true);
  const different=descriptor(102); const result=reg.validateClaim(token,different);
  assert.equal(result.ok,false);assert.equal(result.invalidated,true);
  const fresh=acquired(reg,'instance-A','slot-colour',different);
  assert.ok(fresh.epoch>token.epoch);
  assert.equal(reg.validateClaim(token,descriptor()).ok,false);
});
test('remote-owned disabled state is allowed only with a still-held token', () => {
  const reg=Guard.createRegistry({}),token=acquired(reg);
  assert.equal(reg.validateClaim(token,descriptor(101,{isEnabled:false})).ok,true);
  assert.equal(reg.claim('instance-B','slot',descriptor(102,{isEnabled:false})).ok,false);
  assert.equal(Guard.validateDescriptor(descriptor(101,{isEnabled:false})).ok,false);
});
test('range replacement permanently invalidates old callback epoch even if ranges return', () => {
  const reg=Guard.createRegistry({}),token=acquired(reg);
  const changed=descriptor(101,{safeMax:90});
  assert.equal(reg.validateClaim(token,changed).code,'TARGET_DESCRIPTOR_CHANGED');
  assert.equal(reg.validateClaim(token,descriptor()).ok,false);
  const fresh=acquired(reg);
  assert.notEqual(fresh.epoch,token.epoch);
  assert.equal(reg.release(token).released,false);
  assert.equal(reg.validateClaim(fresh,descriptor()).ok,true);
});
test('type/automation/readback failures retire affected claim without touching other owner', () => {
  const reg=Guard.createRegistry({}),first=acquired(reg),second=acquired(reg,'B','s',descriptor(102));
  assert.equal(reg.validateClaim(first,descriptor(101,{automationState:1})).invalidated,true);
  assert.equal(reg.validateClaim(first,descriptor()).ok,false);
  assert.equal(reg.validateClaim(second,descriptor(102)).ok,true);
  assert.equal(reg.validateClaim(second,null).invalidated,true);
});
test('session changes invalidate old claim and never reconnect by canonical path', () => {
  const reg=Guard.createRegistry({}),token=acquired(reg);
  assert.equal(reg.validateClaim(token,descriptor(101,{sessionId:'new-session'})).code,'TARGET_IDENTITY_CHANGED');
  assert.equal(reg.validateClaim(token,descriptor()).ok,false);
});
test('calibration shape changes invalidate the epoch', () => {
  const reg=Guard.createRegistry({}),d=calibrated(),token=acquired(reg,'Tidal','breath',d);
  const changed=calibrated();changed.calibration.points[1].physical=-0.9;
  assert.equal(reg.validateClaim(token,changed).code,'TARGET_DESCRIPTOR_CHANGED');
});
test('safe release is idempotent and stale/forged tokens cannot release new claims', () => {
  const reg=Guard.createRegistry({}),token=acquired(reg);
  assert.equal(reg.validateClaim({...token},descriptor()).ok,false);
  assert.equal(reg.release({...token}).released,false);
  assert.equal(reg.validateClaim(token,descriptor()).ok,true);
  assert.equal(reg.release(token).released,true);
  assert.equal(reg.release(token).released,false);
  const fresh=acquired(reg);
  assert.equal(reg.release(token).released,false);
  assert.equal(reg.validateClaim(fresh,descriptor()).ok,true);
});
test('releaseOwner touches only that instance and does not invoke host writes', () => {
  const reg=Guard.createRegistry({});const a=acquired(reg),b=acquired(reg,'instance-A','second',descriptor(102)),c=acquired(reg,'instance-B','first',descriptor(103));
  const released=reg.releaseOwner('instance-A');assert.equal(released.released,2);
  assert.deepEqual(released.releasedTokens,[a,b]);
  assert.equal(reg.releaseOwner('instance-A').released,0);
  assert.equal(reg.validateClaim(c,descriptor(103)).ok,true);
});
test('caller descriptor mutation cannot silently alter the captured safety contract', () => {
  const reg=Guard.createRegistry({}),d=descriptor(),token=acquired(reg,'A','slot',d);
  d.safeMax=110;d.safeRangeEvidence.safeMax=110;
  assert.equal(reg.validateClaim(token,d).ok,false);
});
test('serialized shared state and token cannot restore parameter ownership', () => {
  const shared={},reg=Guard.createRegistry(shared),old=acquired(reg);
  const restored=Guard.createRegistry(JSON.parse(JSON.stringify(shared)));
  assert.equal(restored.validateClaim(old,descriptor()).ok,false);
  assert.equal(restored.validateClaim(JSON.parse(JSON.stringify(old)),descriptor()).ok,false);
  const fresh=acquired(restored);
  assert.equal(restored.release(old).released,false);
  assert.equal(restored.validateClaim(fresh,descriptor()).ok,true);
});
test('old registry closures cannot keep writing after shared state is replaced', () => {
  const shared={},oldRegistry=Guard.createRegistry(shared),oldToken=acquired(oldRegistry);
  const key=Object.keys(shared)[0];
  shared[key]=JSON.parse(JSON.stringify(shared[key]));
  const freshRegistry=Guard.createRegistry(shared),freshToken=acquired(freshRegistry);
  assert.equal(oldRegistry.validateClaim(oldToken,descriptor()).ok,false);
  assert.equal(oldRegistry.claim('old-owner','slot',descriptor(102)).ok,false);
  assert.equal(oldRegistry.releaseOwner('instance-A').ok,false);
  assert.equal(freshRegistry.validateClaim(freshToken,descriptor()).ok,true);
});
test('finite endpoints with an overflowing numeric span are rejected', () => {
  assert.equal(Guard.validateDescriptor(descriptor(101,{min:-1e308,max:1e308,safeMin:-1e308,safeMax:1e308})).ok,false);
});
test('production validation rejects offline acceptance-test evidence unless the caller opts in', () => {
  const offline = (() => {
    const d = descriptor();
    d.safeRangeEvidence = {...d.safeRangeEvidence, source:'acceptance-test', evidenceId:'mock-acceptance-test-1'};
    return d;
  })();
  // Strict default: test-only evidence can never authorize a live target.
  const strict = Guard.validateDescriptor(offline);
  assert.equal(strict.ok, false);
  assert.equal(strict.code, 'SAFE_RANGE_TEST_EVIDENCE_REJECTED');
  // Explicit offline-test opt-in is the only way to exercise the logic path.
  assert.equal(Guard.validateDescriptor(offline, {allowTestEvidence:true}).ok, true);
  assert.throws(() => Guard.validateDescriptor(offline, {allowTestEvidence:'yes'}), TypeError);
  // A registry keeps its own strictness; the default never accepts test evidence.
  const strictReg = Guard.createRegistry({});
  assert.equal(strictReg.claim('owner','slot',offline).code, 'SAFE_RANGE_TEST_EVIDENCE_REJECTED');
  const offlineReg = Guard.createRegistry({}, {allowTestEvidence:true});
  const token = acquired(offlineReg,'offline-owner','offline-slot',offline);
  assert.equal(offlineReg.validateClaim(token,offline).ok, true);
});
test('safe-range acceptance evidence rejects unknown fields instead of ignoring them', () => {
  const d = descriptor();
  d.safeRangeEvidence = {...d.safeRangeEvidence, extra:'smuggled'};
  const result = Guard.validateDescriptor(d);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'SAFE_RANGE_EVIDENCE_UNKNOWN_FIELD');
});
test('module version identifies the strict-evidence guard revision', () => {
  assert.equal(Guard.version, '1.1.0');
  assert.equal(typeof Guard.validateDescriptor, 'function');
  assert.equal(typeof Guard.createRegistry, 'function');
});
test('host-style global UMD entry works without Node or Live', () => {
  const code=fs.readFileSync(path.join(__dirname,'../src/binding_guard.js'),'utf8'),context={};
  vm.runInNewContext(code,context);
  assert.equal(typeof context.BindingGuard.createRegistry,'function');
  assert.equal(context.BindingGuard.validateDescriptor(descriptor()).ok,true);
});
test('invalid owner/slot and prototype-looking keys do not bypass locking', () => {
  const reg=Guard.createRegistry({});
  assert.equal(reg.claim('','slot',descriptor()).ok,false);
  assert.equal(reg.claim('A','',descriptor()).ok,false);
  const token=acquired(reg,'__proto__','constructor');
  assert.equal(reg.claim('B','s',descriptor()).code,'TARGET_IN_USE');
  assert.equal(reg.validateClaim(token,descriptor()).ok,true);
});
