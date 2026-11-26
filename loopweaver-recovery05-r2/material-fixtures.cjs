'use strict';
const path=require('node:path'),fs=require('node:fs');
const local=path.join(__dirname,'src');
const ACTIVE=local;
const clone=x=>JSON.parse(JSON.stringify(x));
function clip(id,name,start,end,filePath){return{id,name,start,end,filePath,color:12345,muted:false,hasEnvelopes:false};}
function fixture(){
 const files={a:'F:/fixtures/a.wav',b:'F:/fixtures/b.wav',reference:'F:/fixtures/reference.wav'};
 const source={id:10,index:0,name:'Harmony bank',color:12345,isMidi:false,isGroup:false,isFrozen:false,clips:[clip(100,'A source',0,8,files.a),clip(101,'B source',16,24,files.b)]};
 const reference={id:20,index:1,name:'Protected Reference',color:23456,isMidi:false,isGroup:false,isFrozen:false,clips:[clip(200,'Reference',0,96,files.reference)]};
 const host={id:90,index:2,name:'坏DJ compiler host',color:34567,isMidi:true,isGroup:false,isFrozen:false,clips:[]};
 const snapshot={setId:1,hostTrackId:90,tempo:120,signatureNumerator:4,signatureDenominator:4,protectedTrackIds:[20],tracks:[source,reference,host]};
 const profile={schema:'loopweaver.reference/1',version:'0.1.0',source:{name:'reference.wav',sha256:'f'.repeat(64),bytes:1024,durationSeconds:48,sampleRate:44100,channels:2},
  analysis:{engine:'librosa',engineVersion:'1.0.0',method:'mcfee-ellis-2014',timeDomain:'source-file',sampleRate:22050,hopLength:512,tempoBpm:120,tempoOrigin:'provided',groups:2,integratedLufs:-12,warnings:[],
   sourceReuse:{method:'whole-waveform-gram-nnls/1',configSha256:'1'.repeat(64),certificationSha256:'2'.repeat(64),relativeResidualRms:.001,unknownDurationFraction:0,accepted:true},
   templateSources:[{id:'a',role:'other',name:'a.wav',sha256:'a'.repeat(64),bytes:512,durationSeconds:4,sampleRate:44100,channels:2},{id:'b',role:'other',name:'b.wav',sha256:'b'.repeat(64),bytes:512,durationSeconds:4,sampleRate:44100,channels:2}]},
  timeGridSeconds:[0,16,32,48],beatTimesSeconds:[0,8,16,24,32,40],features:{rmsDb:[-12,-12,-12],onsetStrength:[.5,.5,.5]},
  activities:[{id:'template-a',kind:'source-template-estimate',values:[1,0,1],known:[true,true,true]},{id:'template-b',kind:'source-template-estimate',values:[0,1,0],known:[true,true,true]}],
  segments:[{id:'r1',label:'A',startSeconds:0,endSeconds:16,energy:.5},{id:'r2',label:'B',startSeconds:16,endSeconds:32,energy:.5},{id:'r3',label:'A',startSeconds:32,endSeconds:48,energy:.5}]};
 const bindings={version:1,referenceSha256:profile.source.sha256,tracks:[{trackId:10,threshold:.5,sources:[{templateId:'a',filePath:files.a,sha256:'a'.repeat(64)},{templateId:'b',filePath:files.b,sha256:'b'.repeat(64)}]}]};
 return{snapshot,profile,bindings,options:{sourceTiming:'preserve',repeatTail:'preserve',kickAware:false},overrides:{},files};
}
function sourceTrack(f){return f.snapshot.tracks.find(t=>t.id===10);}
function source(f,id){return sourceTrack(f).clips.find(c=>c.id===id);}
function spec(profile){return{tempoBpm:profile.analysis.tempoBpm,segments:clone(profile.segments)};}
module.exports={ACTIVE,clone,clip,fixture,sourceTrack,source,spec};
