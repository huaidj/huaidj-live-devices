'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(options = {}) {
  const sourceDir=path.join(__dirname,options.baseline?'baselines/src':'src');
  const embedded=typeof options.embeddedEngine==='string';
  if(options.embeddedEngine!==undefined&&(!embedded||options.embeddedEngine.length>4*1048576||options.baseline)){throw Error('A bounded complete embedded candidate engine is required');}
  const data = new Map();
  data.set(1, {type: 'Song', tracks: [10, 20, 30], scenes: [200, 201], tempo: 120, signature_numerator: 4,
    signature_denominator: 4, is_playing: 0, record_mode: 0, current_song_time: 0, last_start_time: 0,
    resume_position: 0, back_to_arranger: 1,
    groove_pool: 77, groove_amount: 0});
  data.set(2, {type: 'Device', canonical_parent: 30, is_active: 1});
  data.set(77, {type: 'GroovePool', grooves: [78], canonical_parent: 1});
  data.set(78, {type: 'Groove', canonical_parent: 77, name: 'Swing 16ths 66', base: 4,
    quantization_amount: 0, random_amount: 0, timing_amount: 1, velocity_amount: 0});
  data.set(200, {type: 'Scene', name: 'Scene 1'});
  data.set(201, {type: 'Scene', name: 'Scene 2'});
  let nextSlotId = 300;
  const track = (id, name, clips, midi = 1) => data.set(id, {type: 'Track', name, clips,
    clip_slots: [200, 201].map(() => {
      const slotId = nextSlotId++;
      data.set(slotId, {type: 'ClipSlot', has_clip: 0, clip: 0, canonical_parent: id});
      return slotId;
    }), color: 6246655, is_foldable: 0, is_frozen: 0, has_midi_input: midi});
  track(10, 'Kick', [100]); track(20, 'Pad', [101], 0); track(30, 'LoopWeaver', []);
  const clip = (id, start, end, name = 'Source') => ({type: 'Clip', name, start_time: start,
    end_time: end, length: end-start, is_arrangement_clip: 1, color: 2222222, muted: 0, has_envelopes: 0,
    has_groove: options.defaultGroove ? 1 : 0, groove: 78, is_midi_clip: 1,
    looping: 1, loop_start: 0, loop_end: end-start, start_marker: 0, end_marker: end-start,
    signature_numerator: 4, signature_denominator: 4,
    notes: [{note_id: 7, pitch: 36, start_time: 0, duration: 1, velocity: 100}],
    file_path: 'F:/reference.wav', warping: 1, gain: 1, pitch_coarse: 0, pitch_fine: 0,
    warp_mode: 0, warp_markers: [{beat_time: 0, sample_time: 0}]});
  data.set(100, clip(100, 0, 32, 'Kick loop'));
  data.set(101, clip(101, 0, 32, 'Pad loop'));
  data.get(101).is_midi_clip = 0;
  let nextId = 1000;
  let setId = 1;
  let apiCreations = 0;
  let fault = null;
  let notifications = 0;
  const calls = [];
  const propertySets = [];
  const states = [];
  const feedback = [];
  const diagnostics = [];
  const tasks = [];
  const namedMaxStrings = new Map();
  const maxStringInstances = [];
  const maxStringWriters = new Set();
  const stateTransfers = [];
  let stateReceiver = null;
  let maxStringWrites = 0;
  const lists = ids => ids.flatMap(id => ['id', id]);
  class FakeMaxString {
    constructor() {
      maxStringInstances.push(this);
      this.name = 'test-maxstring-' + maxStringInstances.length;
    }
    set name(value) {
      if (typeof value !== 'string' || !value) throw Error('MaxString needs a nonempty shared name');
      this._name = value;
      if (!namedMaxStrings.has(value)) namedMaxStrings.set(value, '');
    }
    get name() { return this._name; }
    set(value) {
      if (typeof value !== 'string') throw Error('MaxString.set requires raw text');
      namedMaxStrings.set(this.name, value);
      maxStringWriters.add(this); maxStringWrites++;
    }
    get() { return namedMaxStrings.get(this.name); }
  }
  class FakeLiveAPI {
    constructor() { this._id = 0; apiCreations++; }
    set id(id) { this._id = Number(id); }
    get id() { return data.has(this._id) ? this._id : 0; }
    set path(p) { this._id = p === 'live_set' ? setId : p === 'this_device' ? 2 : Number(String(p).replace(/^id /, '')); }
    get type() { return data.get(this._id)?.type; }
    get(key) {
      const item = data.get(this._id);
      if (!item) throw Error('Object missing');
      if (key === 'tracks') return lists(item.tracks);
      if (key === 'scenes') return lists(item.scenes);
      if (key === 'clip_slots') return lists(item.clip_slots);
      if (key === 'clip') return ['id', item.clip];
      if (key === 'groove_pool') return ['id', item.groove_pool];
      if (key === 'groove') return ['id', item.groove];
      if (key === 'grooves') return lists(item.grooves);
      if (key === 'canonical_parent') return ['id', item.canonical_parent];
      if (key === 'arrangement_clips') return lists([...item.clips].sort((a,b) => data.get(a).start_time - data.get(b).start_time));
      if (!(key in item)) throw Error('Unknown property ' + key);
      return [item[key]];
    }
    getcount(key) {
      const item = data.get(this._id);
      if (key === 'tracks') return item.tracks.length;
      if (key === 'scenes') return item.scenes.length;
      if (key === 'clip_slots') return item.clip_slots.length;
      if (key === 'grooves') return item.grooves.length;
      if (key === 'arrangement_clips') return item.clips.length;
      throw Error('Unknown child list ' + key);
    }
    set(key, value) {
      if (fault === 'tag' && key === 'name') throw Error('Tag failure');
      propertySets.push({id: this._id, key, value});
      data.get(this._id)[key] = value;
      if (key === 'current_song_time' && data.get(this._id).is_playing === 1) data.get(this._id).resume_position = value;
    }
    call(method, ...args) {
      const item = data.get(this._id);
      if (method === 'get_all_notes_extended') {
        if (fault === 'unreadable-notes') return 'not JSON';
        return JSON.stringify({notes: item.notes});
      }
      calls.push({id: this._id, method, args});
      if (method === 'clear_all_envelopes') {
        if (fault === 'clear-envelopes') throw Error('Envelope clear failed');
        if (fault !== 'clear-envelopes-silent') item.has_envelopes = 0;
        return [];
      }
      if (method === 'start_playing' || method === 'continue_playing' || method === 'stop_playing') {
        // Native Live's stopped resume point is distinct from its visible
        // current_song_time. A stopped setter alone does not move that point.
        if (method === 'start_playing') item.current_song_time = item.last_start_time;
        if (method === 'continue_playing' && !item.is_playing) item.current_song_time = item.resume_position;
        item.resume_position = item.current_song_time;
        item.is_playing = method === 'stop_playing' ? 0 : 1;
        return [];
      }
      if (method === 'delete_clip') {
        if (fault === 'delete') throw Error('Delete failed');
        const id = Number(String(args[0]).replace(/^id /, ''));
        item.clips = item.clips.filter(v => v !== id);
        data.delete(id);
        return [];
      }
      const id = nextId++;
      if (method === 'duplicate_clip_to_arrangement') {
        const source = data.get(Number(String(args[0]).replace(/^id /, '')));
        const start = args[1];
        // A fixture can model Live's actual unwarped copy duration separately
        // from Clip.length, whose Session beat-length meaning is undefined.
        const copiedLength = source.is_midi_clip === 0 && source.warping === 0 &&
          Object.prototype.hasOwnProperty.call(source, 'nativeUnwarpedLength') ? source.nativeUnwarpedLength : source.length;
        data.set(id, {...JSON.parse(JSON.stringify(source)), start_time: start,
          is_arrangement_clip: 1, length: copiedLength,
          end_time: start + copiedLength + (fault === 'range' ? 1 : 0)});
      } else if (method === 'create_midi_clip') {
        data.set(id, clip(id, args[0], args[0] + args[1], ''));
        data.get(id).notes = [];
      } else throw Error('Unexpected method ' + method);
      data.get(id).canonical_parent=this._id;
      item.clips.push(id);
      if (fault === 'after-create') throw Error('Timeout after success');
      return [];
    }
  }
  class FakeTask {
    constructor(fn, scope) {
      this.fn = fn; this.scope = scope; this.pending = false;
      this.dead = false; this.executing = false;
      this.cancelCalls = 0; this.freepeerCalls = 0; this.scheduleCalls = 0;
      tasks.push(this);
    }
    schedule(delay = 0) { if (!this.dead) { this.pending = true; this.delay = delay; this.scheduleCalls++; } }
    cancel() { this.pending = false; this.cancelCalls++; }
    freepeer() { this.pending = false; this.dead = true; this.freepeerCalls++; }
    get valid() { return !this.dead; }
    get running() { return this.pending || this.executing; }
  }
  const context = vm.createContext({LiveAPI: FakeLiveAPI, Task: FakeTask, MaxString: FakeMaxString,
    max: Object.prototype.hasOwnProperty.call(options, 'max') ? options.max : {isplugin: 1, isruntime: 1},
    notifyclients() { notifications++; },
    outlet(index, ...args) {
      if (args.length === 1 && Array.isArray(args[0])) args = args[0];
      if (index === 0 && (args[0] === 'state' || args[0] === 'string')) {
        let raw;
        if (args[0] === 'string') {
          if (!stateReceiver) stateReceiver = new FakeMaxString();
          stateReceiver.name = args[1]; raw = stateReceiver.get();
        } else {
          // Native v8 outlet symbols truncate after 32767 UTF-8 bytes. Named
          // MaxString.set/get transports the original raw text without that cap.
          raw = Buffer.from(String(args[1]), 'utf8').subarray(0, 32767).toString('utf8');
        }
        stateTransfers.push({selector: args[0], name: args[0] === 'string' ? args[1] : null,
          bytes: Buffer.byteLength(raw, 'utf8')});
        states.push(JSON.parse(raw));
      }
      else if (index === 1) diagnostics.push(args);
      else if (index === 2) feedback.push({selector: args[0], args: args.slice(1)});
    },
    include(file) { if(embedded){throw Error('The embedded candidate must contain every module; include fallback is forbidden');}if(path.basename(file)!==file){throw Error('Local source basename required');}const own=path.join(sourceDir,file);vm.runInContext(fs.readFileSync(own, 'utf8'), context, {filename: file}); }});
  if(options.production||options.adapterSourcePath){throw Error('This candidate harness only executes its own local source tree');}
  vm.runInContext(embedded?options.embeddedEngine:fs.readFileSync(path.join(sourceDir,'live.js'), 'utf8'), context, {filename: embedded?'actual-amxd-embedded-engine.js':'live.js'});
  const result = {data, calls, propertySets, states, feedback, diagnostics, tasks, context, stateTransfers,
    get apiCreations() { return apiCreations; },
    get notifications() { return notifications; },
    get maxStringCreations() { return maxStringInstances.length; },
    get maxStringWriterCount() { return maxStringWriters.size; },
    get maxStringWrites() { return maxStringWrites; },
    stateText() {
      const latest = stateTransfers.at(-1);
      return latest?.selector === 'string' ? namedMaxStrings.get(latest.name) : null;
    },
    command(name, ...args) {
      if (name === 'enabled') data.get(2).is_active = args[0] ? 1 : 0;
      if (typeof context[name] !== 'function') throw Error('Adapter has no selector ' + name);
      return context[name](...args);
    },
    step() {
      const task = tasks.find(t => t.pending && !t.dead);
      if (!task) return false;
      task.pending = false; task.executing = true;
      try { task.fn.call(task.scope); } finally { task.executing = false; }
      return true;
    },
    flush() { let steps = 0; while (this.step()) if (++steps > 10000) throw Error('Infinite task'); },
    boot() {
      this.command('init');
      this.command('enabled', 1);
      // live.thisdevice's right outlet is the active Live/editor context, not
      // an inverted Browser Preview flag. Native Live probes report 1.
      this.command('contextstate', 1);
    },
    ready() { this.boot(); this.command('scan'); assert.equal(this.last().error, ''); },
    last() { return states.at(-1); },
    lastFeedback(selector) { return feedback.findLast(event => event.selector === selector)?.args; },
    setFault(value) { fault = value; },
    changeSet() { const copy = {...data.get(1)}; setId = 3; data.set(3, copy); },
    addTrack(name, {midi = 1, id = nextId++} = {}) {
      track(id, name, [], midi);
      while (data.get(id).clip_slots.length < data.get(setId).scenes.length) {
        const slotId = nextSlotId++;
        data.set(slotId, {type: 'ClipSlot', has_clip: 0, clip: 0, canonical_parent: id});
        data.get(id).clip_slots.push(slotId);
      }
      data.get(setId).tracks.push(id); return id;
    },
    addScene(name) {
      const id = nextId++; data.set(id, {type: 'Scene', name}); data.get(setId).scenes.push(id);
      for (const trackId of data.get(setId).tracks) {
        const slotId = nextSlotId++;
        data.set(slotId, {type: 'ClipSlot', has_clip: 0, clip: 0, canonical_parent: trackId});
        data.get(trackId).clip_slots.push(slotId);
      }
      return id;
    },
    addSessionClip(trackId, sceneIndex, length = 32, name = 'Session source') {
      const slotId = data.get(trackId).clip_slots[sceneIndex];
      if (!slotId) throw Error('Unknown fixture scene index ' + sceneIndex);
      const id = nextId++;
      data.set(id, {...clip(id, 0, length, name), is_arrangement_clip: 0, canonical_parent: slotId});
      data.get(slotId).has_clip = 1; data.get(slotId).clip = id;
      return id;
    },
    removeSessionClip(trackId, sceneIndex) {
      const slot = data.get(data.get(trackId).clip_slots[sceneIndex]);
      data.delete(slot.clip); slot.has_clip = 0; slot.clip = 0;
    },
    addClip(trackId, start, end, name = 'User clip') {
      const id = nextId++; data.set(id, clip(id, start, end, name)); data.get(trackId).clips.push(id); return id;
    },
    removeClip(trackId, id) { data.get(trackId).clips = data.get(trackId).clips.filter(value => value !== id); data.delete(id); },
    sourceSnapshot() { return JSON.stringify([data.get(10), data.get(20), data.get(100), data.get(101)]); },
  };
  return result;
}

module.exports = {harness};
