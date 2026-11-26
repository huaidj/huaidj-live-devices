/* LoopWeaver 0.4 workflow data. Pure ES5; restoration never grants deletion rights. */
var LWWorkflow = (function () {
    'use strict';
    function copy(x) { return JSON.parse(JSON.stringify(x)); }
    function fingerprint(track) {
        var clips = (track.clips || []).filter(function(c){return !/^\[(?:LoopWeaver:|LW:)/.test(c.name);});
        return JSON.stringify([track.name,!!track.isMidi,clips.map(function(c){
            return [c.name,c.start,c.end,c.filePath || ''];
        }).sort(function(a,b){return a[1]-b[1] || a[2]-b[2] || String(a[0]).localeCompare(String(b[0]));})]);
    }
    function bind(saved, tracks) {
        var result = [], warnings = [];
        (saved || []).forEach(function(item){
            var matches = tracks.filter(function(t){return fingerprint(t) === item.key;});
            if(matches.length === 1) { result.push({trackId:matches[0].id,settings:copy(item)}); }
            else { warnings.push('Saved track settings for ' + item.name + ' need review (' + matches.length + ' matches).'); }
        });
        return {matches:result,warnings:warnings};
    }
    function safeHistory(history) {
        return (history || []).slice(-12).filter(function(h){return h && typeof h.token === 'string' && h.token.length < 100;}).map(function(h){
            return {token:h.token,status:String(h.status || 'unknown').slice(0,80),entries:Math.max(0,Math.min(2048,Number(h.entries)||0)),
                start:isFinite(h.start)?Number(h.start):0,end:isFinite(h.end)?Number(h.end):0,createdAt:String(h.createdAt||'').slice(0,40),restored:true,cleanupAvailable:false};
        });
    }
    function safeAutoSections(value) {
        if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > 64 || Object.getOwnPropertyNames(value).length !== value.length + 1 ||
                (typeof Object.getOwnPropertySymbols === 'function' && Object.getOwnPropertySymbols(value).length)) { return null; }
        var result = [], seen = {}, i;
        for (i = 0; i < value.length; i++) {
            var descriptor = Object.getOwnPropertyDescriptor(value, String(i));
            if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value') || !descriptor.enumerable) { return null; }
            var id = descriptor.value;
            if (typeof id !== 'string' || !/^[A-Za-z0-9_.-]{1,80}$/.test(id) || ['__proto__','constructor','prototype'].indexOf(id) >= 0 || Object.prototype.hasOwnProperty.call(seen, '$' + id)) { return null; }
            seen['$' + id] = true; result.push(id);
        }
        return result;
    }
    function safeState(value) {
        if(!value || value.version !== 1) { return null; }
        var bindings = [], validEnergy = ['auto','low','medium','high','peak'];
        (Array.isArray(value.bindings)?value.bindings:[]).slice(0,32).forEach(function(b){
            if(!b || typeof b.key !== 'string' || b.key.length > 2048 || typeof b.name !== 'string') { return; }
            var role = ['auto','kick','bass','drums','harmony','lead','fx','other'].indexOf(b.role) >= 0 ? b.role : 'auto';
            var policy = ['auto','always','never'].indexOf(b.policy) >= 0 ? b.policy : 'auto';
            var cells = {};
            if(b.cells && typeof b.cells === 'object') { Object.keys(b.cells).slice(0,64).forEach(function(id){if(/^[A-Za-z0-9_.-]{1,80}$/.test(id) && ['__proto__','constructor','prototype'].indexOf(id)<0 && typeof b.cells[id] === 'boolean'){cells[id]=b.cells[id];}}); }
            bindings.push({key:b.key,name:b.name.slice(0,200),role:role,policy:policy,use:b.use !== false,locked:b.locked === true,kick:b.kick === true,
                energy:validEnergy.indexOf(b.energy)>=0?b.energy:'auto',cells:cells});
            var normalized=bindings[bindings.length-1],layer=b.referenceLayer;
            if(layer&&typeof layer==='object'&&!Array.isArray(layer)&&(typeof layer.activityId==='string'&&(/^template-[a-z][a-z0-9_-]{0,31}$/.test(layer.activityId)||['none','source-clips','harmonic','percussive','low-frequency','drums','bass','vocals','other'].indexOf(layer.activityId)>=0))&&typeof layer.threshold==='number'&&isFinite(layer.threshold)&&layer.threshold>=0&&layer.threshold<=1){
                normalized.referenceLayer={activityId:layer.activityId,threshold:layer.threshold};
                if(Object.prototype.hasOwnProperty.call(layer,'autoSections')){
                    var autoSections=safeAutoSections(layer.autoSections);
                    // Invalid exemptions are discarded so a missing saved cell
                    // still needs a fresh reviewed Apply after restoration.
                    if(autoSections!==null){normalized.referenceLayer.autoSections=autoSections;}
                }
            }
            if(b.referenceCells&&typeof b.referenceCells==='object'&&!Array.isArray(b.referenceCells)){var activity={};Object.keys(b.referenceCells).slice(0,64).forEach(function(id){if(/^[A-Za-z0-9_.-]{1,80}$/.test(id)&&['__proto__','constructor','prototype'].indexOf(id)<0&&typeof b.referenceCells[id]==='boolean'){activity[id]=b.referenceCells[id];}});if(Object.keys(activity).length){normalized.referenceCells=activity;}}
        });
        var locks = {};
        if(value.lockedSections && typeof value.lockedSections === 'object') { Object.keys(value.lockedSections).slice(0,64).forEach(function(id){if(/^[A-Za-z0-9_.-]{1,80}$/.test(id) && ['__proto__','constructor','prototype'].indexOf(id)<0 && value.lockedSections[id] === true){locks[id]=true;}}); }
        return {version:1,variant:value.variant === 'B'?'B':'A',transitionMode:['off','gentle','build'].indexOf(value.transitionMode)>=0?value.transitionMode:'off',
            bindings:bindings,lockedSections:locks,history:safeHistory(value.history)};
    }
    function boundedState(value) {
        var safe = safeState(value), text = JSON.stringify(safe);
        // pattr's text atom has a finite byte budget. Keep it safely below that
        // budget even with Unicode and escaping; never store a partial JSON.
        while(text.length * 3 > 24000 && safe.bindings.length){safe.bindings.pop();safe.truncated=true;text=JSON.stringify(safe);}
        return safe;
    }
    function packState(value) {
        var text=JSON.stringify(value),maximum=1048576;
        if(typeof text!=='string'||text.length>maximum){throw new Error('Saved configuration exceeds the bounded one-MiB character budget.');}
        if(text.length*3<=24000){return text;}
        // Max js/v8 officially supports Number/String arrays for getvalueof.
        // Bound each string atom instead of discarding source preferences.
        var parts=[],start=0;
        while(start<text.length){var end=Math.min(text.length,start+4096),last=text.charCodeAt(end-1);if(end<text.length&&last>=55296&&last<=56319){end--;}parts.push(text.slice(start,end));start=end;}
        return ['LWCFG2',parts.length,text.length].concat(parts);
    }
    function unpackState(value) {
        var parts=Array.isArray(value)?value:[value],maximum=1048576,text,i;
        if(!parts.length||parts.length>515){throw new Error('Invalid saved configuration envelope.');}
        if(parts[0]==='LWCFG2'){
            var count=parts[1],length=parts[2],total=0;
            if(typeof count!=='number'||count!==Math.floor(count)||count<1||count>512||parts.length!==count+3||typeof length!=='number'||length!==Math.floor(length)||length<1||length>maximum){throw new Error('Invalid saved configuration chunk header.');}
            for(i=3;i<parts.length;i++){if(typeof parts[i]!=='string'||!parts[i].length||parts[i].length>4096){throw new Error('Invalid saved configuration chunk.');}total+=parts[i].length;if(total>maximum){throw new Error('Saved configuration is too large.');}}
            if(total!==length){throw new Error('Saved configuration is incomplete.');}text=parts.slice(3).join('');
        }else{
            for(i=0;i<parts.length;i++){if(typeof parts[i]!=='string'&&typeof parts[i]!=='number'){throw new Error('Saved configuration must contain data atoms.');}}
            text=parts.length===1?String(parts[0]):parts.join(' ');if(text.length>maximum){throw new Error('Saved configuration is too large.');}
        }
        return text;
    }
    return {fingerprint:fingerprint,bind:bind,safeState:safeState,boundedState:boundedState,safeHistory:safeHistory,packState:packState,unpackState:unpackState};
}());
if(typeof module !== 'undefined' && module.exports){module.exports=LWWorkflow;}
