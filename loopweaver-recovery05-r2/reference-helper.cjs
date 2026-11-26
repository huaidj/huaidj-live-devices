'use strict';
const assert=require('node:assert/strict');const {harness}=require('./harness.cjs');const copy=x=>JSON.parse(JSON.stringify(x));
function profile(){return {schema:'loopweaver.reference/1',version:'0.1.0',source:{name:'reference.wav',sha256:'a'.repeat(64),bytes:1024,durationSeconds:8,sampleRate:44100,channels:2},analysis:{engine:'librosa',engineVersion:'1.0.0',method:'mcfee-ellis-2014',timeDomain:'source-file',sampleRate:22050,hopLength:512,tempoBpm:120,tempoOrigin:'provided',groups:2,integratedLufs:-14,warnings:[]},beatTimesSeconds:[0,1,2,3,4,5,6,7],timeGridSeconds:[0,4,8],features:{rmsDb:[-30,-10],onsetStrength:[.1,.8]},activities:[{id:'harmonic',kind:'component-estimate',values:[.7,.5]}],segments:[{id:'r1',label:'A',startSeconds:0,endSeconds:4,energy:.2},{id:'r2',label:'B',startSeconds:4,endSeconds:8,energy:.9}]};}
function setup(options){const h=harness(options),pool=new Map(),freed=[];let next=0;
  class Dict {constructor(name){this.name=name||'test-dict-'+(++next);if(!pool.has(this.name))pool.set(this.name,{});}parse(text){pool.set(this.name,JSON.parse(text));}stringify(){return JSON.stringify(pool.get(this.name));}clear(){pool.set(this.name,{});}freepeer(){freed.push(this.name);}}
  h.context.Dict=Dict;h.data.get(1).tracks=[20,10,30];h.data.get(20).name='Reference';h.addTrack('Bass',{id:40});h.addClip(40,0,32,'Bass source');h.boot();h.command('referencefirst');
  function request(){const entry=h.lastFeedback('reference_http');assert.ok(entry,'HTTP feedback required');const result=copy(pool.get(entry[0]));if(typeof result.post_data==='string')result.post_data=JSON.parse(result.post_data);return result;}
  function response(req,code,body){new Dict(req.response_dict).parse(JSON.stringify({status:code,url:req.url,body}));h.command('reference_response',req.response_dict);}
  function begin(){h.command('referenceanalyze');let r=request();assert.equal(r.http_method,'get');response(r,200,{schema:'loopweaver.reference-health/1',version:'0.1.0',instanceId:'a'.repeat(32),busy:0,closing:0});return request();}
  function job(r,status='queued',extra={}){return {schema:'loopweaver.reference-job/1',instanceId:'a'.repeat(32),jobId:'b'.repeat(32),clientTag:r.post_data.clientTag,status,stage:status,...extra};}
  return {h,pool,freed,request,response,begin,job};
}
module.exports={profile,setup};
