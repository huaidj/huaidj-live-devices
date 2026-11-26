"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname,".."), dir = path.join(root,"devices");
const patch = JSON.parse(fs.readFileSync(path.join(dir,"TidalMotion_v03_source_candidate.maxpat"),"utf8")).patcher;
const boxes = Object.fromEntries(patch.boxes.map(({box}) => [box.id,box]));
const lines = patch.lines.map(({patchline}) => patchline);
function wire(a,ao,b,bi){return lines.some(x => x.source[0]===a && x.source[1]===ao && x.destination[0]===b && x.destination[1]===bi);}
test("two separate depth controls and musical period controls are automatable and connected",()=>{
  for (const [id,command] of [["breathDepth","breathDepth"],["tideDepth","tideDepth"],["shortBars","shortBars"],["longBars","longBars"]]) {
    const b=boxes[`ui_${id}`]; assert.equal(b.maxclass,"live.dial"); assert.equal(b.parameter_enable,1);
    assert.ok(patch.parameters[`ui_${id}`]); assert.ok(wire(`ui_${id}`,0,`convert_${id}`,0)); assert.ok(wire(`convert_${id}`,0,`command_${id}`,0));
    assert.equal(boxes[`command_${id}`].text,`prepend control ${command}`); assert.ok(wire(`command_${id}`,0,"motion_host",0));
  }
  assert.deepEqual(boxes.ui_shortBars.saved_attribute_attributes.valueof.parameter_enum,["2","4"]);
  assert.deepEqual(boxes.ui_longBars.saved_attribute_attributes.valueof.parameter_enum,["8","16"]);
});
test("v0.3 UI defaults are neutral and agree with the host",()=>{
  for (const [id,val] of [["breathDepth",0],["tideDepth",0],["center",15]]) assert.deepEqual(boxes[`ui_${id}`].saved_attribute_attributes.valueof.parameter_initial,[val]);
  const host=fs.readFileSync(path.join(dir,"max_motion_host.js"),"utf8"); assert.match(host,/TidalMotionCore\.create\(\{breathDepth: 0, tideDepth: 0, tideCenter: 0\.15\}\)/);
  assert.match(boxes.initial_disconnect.text,/loadmess id 0/); for(let i=0;i<8;i++) assert.ok(wire("initial_disconnect",0,`remote_${i}`,1));
});
test("audio is explicitly routed stereo and every external source dependency is packaged",()=>{
  assert.equal(boxes.audio_in.text,"plugin~"); assert.equal(boxes.audio_out.text,"plugout~"); assert.ok(wire("audio_in",0,"audio_out",0)); assert.ok(wire("audio_in",1,"audio_out",1));
  for(const d of patch.dependency_cache) assert.ok(fs.existsSync(path.join(dir,d.name)),`missing ${d.name}`);
  for(const name of ["max_motion_host.js","tidal_motion_core.js","family_motion_core.js","binding_guard.js"]) assert.deepEqual(fs.readFileSync(path.join(dir,name)),fs.readFileSync(path.join(root,"src",name)));
});
