'use strict';
const EightBars = (() => {
  const barCount = 8, ppq = 960;
  const roles = ['支点','铺底','主题'];
  const recipes = [
    ['短篇','1 3 7 2 7 1','引子 渐入 全奏 留白 回归 尾声'],
    ['双峰','2 3 7 4 1 5 7 2','铺陈 聚合 第一峰 独奏 重启 对答 第二峰 消退'],
    ['长线','1 1 3 5 7 3 2 4 6 7 3 1','起步 保持 渐入 换层 全奏 回撤 留白 独奏 渐强 回归 收束 尾声']
  ];
  const reasons = {
    input:'请检查结构 JSON，字段和类型须与示例一致',
    clock:'需要恒定拍号、明确的小节起点和四分音符 960 tick 网格',
    range:'起止范围必须刚好覆盖八个完整小节',
    identity:'需要唯一的轨道和片段代号，以及明确版本',
    locked:'选区包含锁定轨或未确认的锁定状态',
    source:'每轨须有同起点、同长度的一个片段，且确认拍点对齐',
    activity:'每轨需有八个有效活动值，不能整轨静默',
    role:'请明确支点和至少一种其他声部角色',
    stale:'输入或版本已变化，请重新生成',
    choice:'方案编号无效'
  };
  const fail = reason => ({phase:'abstain',reason,message:reasons[reason],options:[]});
  const ident = x => typeof x==='string' && /^[A-Za-z0-9_-]{1,32}$/.test(x);
  const int = Number.isSafeInteger;
  function plan(s) {
    const exact=(obj,keys)=>obj && Object.keys(obj).sort().join(',')===keys.split(' ').sort().join(',');
    if (!exact(s,'set revision unit ppq constantMeter barAligned numerator denominator start end tracks') || !Array.isArray(s.tracks) || s.tracks.length<2 || s.tracks.length>16) return fail('input');
    if (!ident(s.set) || !ident(s.revision)) return fail('identity');
    if (s.unit!=='quarterTicks' || s.ppq!==ppq || s.constantMeter!==true || s.barAligned!==true ||
        !int(s.numerator) || s.numerator<1 || s.numerator>32 || ![2,4,8,16].includes(s.denominator)) return fail('clock');
    const bar=ppq*4*s.numerator/s.denominator, span=bar*barCount;
    if (!int(s.start) || s.start<0 || s.start%bar!==0 || !int(s.end) || s.end-s.start!==span) return fail('range');
    const ids=new Set(),clips=new Set();
    let available=0;
    const lanes=[];
    for (const t of s.tracks) {
      if (!exact(t,'id clip version role locked aligned unit start end activity') || !ident(t.id) || !ident(t.clip) || !ident(t.version) || ids.has(t.id) || clips.has(t.clip)) return fail('identity');
      ids.add(t.id);clips.add(t.clip);
      if (t.locked!==false) return fail('locked');
      if (t.aligned!==true || t.start!==s.start || t.end!==s.end || t.unit!==s.unit) return fail('source');
      if (!roles.includes(t.role)) return fail('role');
      if (!Array.isArray(t.activity) || t.activity.length!==8 ||
          !Array.from(t.activity).every(v=>Number.isFinite(v)&&v>=0&&v<=1) ||
          !t.activity.some(v=>v>=0.000001)) return fail('activity');
      const bit=1<<roles.indexOf(t.role);
      available|=bit;
      lanes.push({id:t.id,clip:t.clip,version:t.version,role:t.role,bit,
                  weight:t.activity.reduce((a,b)=>a+b,0)/8});
    }
    if (!(available&1) || !(available&6)) return fail('role');
    const total=lanes.reduce((v,t)=>v+t.weight,0);
    // Put the lighter of the two optional groups first in the gradual build.
    // The role labels and actual source IDs never change.
    const weight=bit=>lanes.reduce((v,t)=>v+(t.bit===bit?t.weight:0),0);
    const swap=available===7 && weight(2)>weight(4);
    const options=recipes.map(([name,masks,titles])=>{
      let prev=0;
      const sections=masks.split(' ').map((raw,i)=>{
        // With two roles, substitute the other explicitly selected role for a missing layer.
        const m=Number(raw);
        const requested=swap ? (m&1)|((m&2)<<1)|((m&4)>>1) : m;
        let mask=requested&available;
        if ((requested&6) && !(mask&6)) mask|=available&6;
        const active=lanes.filter(t=>mask&t.bit);
        const changes=lanes.filter(t=>(prev^mask)&t.bit).map(t=>((mask&t.bit)?'+':'−')+t.id);
        prev=mask;
        return {title:titles.split(' ')[i],firstBar:i*8+1,lastBar:i*8+8,
          start:i*span,end:(i+1)*span,changes,
          energy:Math.round(100*active.reduce((v,t)=>v+t.weight,0)/total),
          events:lanes.map(t=>mask&t.bit?
            {track:t.id,kind:'reuse',clip:t.clip,version:t.version,from:s.start,to:s.end}:
            {track:t.id,kind:'silence'})};
      });
      return {name,bars:sections.length*8,sections};
    });
    return {phase:'ready',set:s.set,revision:s.revision,bar,options};
  }
  // Each input edit invalidates both the preview and its local undo history.
  function session(){
    let epoch=0,encoded=null,scenes,selection,history;
    function invalidate(){epoch++;encoded=null;scenes=[];history=[];selection=null;}
    function reject(reason){invalidate();return fail(reason);}
    function snapshot(){
      const plans=scenes.map(s=>plan({...s,tracks:s.tracks.map((t,i)=>({...t,role:selection.roles[i]}))}));
      const invalid=plans.find(p=>p.phase!=='ready');
      if(invalid)return reject(invalid.reason);
      const result=plans[0], selected=selection.index;
      if(selected!==null){
        const opt=result.options[selected];
        let cursor=0,prev=new Set();
        opt.sections=opt.sections.map((_,i)=>{
          const scene=selection.sources[i]||0,repeat=selection.repeats[i]||1;
          const part=plans[scene].options[selected].sections[i];
          const start=cursor;
          cursor+=8*repeat;
          const active=new Set(part.events.filter(e=>e.kind==='reuse').map(e=>e.track));
          const changes=part.events.filter(e=>prev.has(e.track)!==active.has(e.track))
                .map(e=>(active.has(e.track)?'+':'−')+e.track);
          if(i&&scene!==(selection.sources[i-1]||0))changes.push('切换 Scene '+(scene+1));
          prev=active;
          return {...part,changes,scene,repeat,firstBar:start+1,lastBar:cursor,start:start*result.bar,end:cursor*result.bar};
        });
        opt.bars=cursor;
      }
      return {...result,epoch,selected,canUndo:history.length>0,roles:[...selection.roles],sceneCount:scenes.length};
    }
    function generate(raw){
      invalidate();
      if(typeof raw!=='string'||raw.length>32768)return fail('input');
      try {
        const input=JSON.parse(raw);
        scenes=Array.isArray(input)?input:[input];
        if(!scenes.length||scenes.length>4)return reject('input');
        const first=scenes[0],seen=new Set();
        for(const s of scenes){
          const checked=plan(s);
          if(checked.phase!=='ready')return reject(checked.reason);
          if(s.set!==first.set||s.revision!==first.revision)return reject('stale');
          if(s.numerator!==first.numerator||s.denominator!==first.denominator)return reject('clock');
          if(s.tracks.length!==first.tracks.length)return reject('identity');
          for(const [i,t] of s.tracks.entries()){
            if(t.id!==first.tracks[i].id||seen.has(t.clip))return reject('identity');
            if(t.role!==first.tracks[i].role)return reject('role');
            seen.add(t.clip);
          }
        }
        encoded=raw;
        selection={index:null,roles:first.tracks.map(t=>t.role),sources:[],repeats:[]};
        return snapshot();
      }catch{return reject('input');}
    }
    function choose(raw,token,action){
      if(encoded===null||raw!==encoded||token!==epoch)return reject('stale');
      if(action==='undo'){
        if(history.length)selection=history.pop();
        return snapshot();
      }
      const next=structuredClone(selection);
      if(int(action)&&action>=0&&action<recipes.length){
        if(next.index===action)return snapshot();
        next.index=action;next.sources=[];next.repeats=[];
      }else if(next.index!==null&&action&&int(action.at)&&action.at>=0){
        const {at,key,value}=action;
        if(key==='role'&&at<next.roles.length&&roles.includes(value))next.roles[at]=value;
        else if(at<recipes[next.index][1].split(' ').length&&int(value)){
          if(key==='scene'&&value>=0&&value<scenes.length)next.sources[at]=value;
          else if(key==='repeat'&&value>=1&&value<=4)next.repeats[at]=value;
          else return reject('choice');
        }else return reject('choice');
      }else return reject('choice');
      history.push(selection);selection=next;
      return snapshot();
    }
    return {generate,choose,invalidate};
  }
  function sample(numerator=4,denominator=4){
    const span=barCount*ppq*4*numerator/denominator;
    return {set:'demo',revision:'r1',unit:'quarterTicks',ppq,constantMeter:true,barAligned:true,
      numerator,denominator,start:span,end:2*span,
      tracks:['支点','铺底','铺底','主题','主题'].map((role,i)=>({
        id:'T'+(i+1),clip:'C'+(i+1),version:'v1',role,locked:false,aligned:true,
        unit:'quarterTicks',start:span,end:2*span,activity:Array.from({length:8},(_,j)=>((j*3+i*2)%7+2)/10)
      }))};
  }
  return {plan,session,sample};
})();
if(typeof module!=='undefined') module.exports=EightBars;
