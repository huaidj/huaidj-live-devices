/* LoopWeaver 0.5.0. Embedded v8ui panel. No LiveAPI access. */
autowatch = 1;
inlets = 1;
outlets = 1;

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

var uiState = {
    version: "0.5.0", status: "Waiting for device initialization", error: "",
    ready: false, enabled: false, previewMode: null,
    busy: false, progress: null, model: null, sections: [], plan: null,
    options: { minutes: 5, drops: 2, breaks: 1, kickTrackId: 0, kickFromStart: false,
        shape: "classic", fullness: "auto", inputMode: "arrangement", sceneIndex: 0, sourceTiming: "preserve", repeatTail: "preserve" },
    canClear: false
};
var selected = 0;
var sectionOffset = 0, sectionPageSize = 8;
var rowOffset = 0;
var targets = [];
var hoverTargets = [];
var hovered = "";
var LIVE_INFO_HELP={"overview":{"title":"自动编排 / Automatic arrangement","zh":"坏DJ：读取已有音频/MIDI素材，自动分配段落与声部，预览后才生成。原素材保护始终开启；高级矩阵用于覆盖自动结果。","en":"HuaiDJ arranges existing audio/MIDI clips into sections and track entries. Preview first, then Build. Original-source protection stays enabled; the Advanced matrix overrides automatic decisions."},"read":{"title":"读取素材 / Read loop","zh":"读取当前来源的轨道与完整片段，识别角色并计算预览；此操作不创建、移动或删除音乐片段。素材变化后重新读取。Session场景须先明确导入，才能参与Arrangement编排。","en":"Read tracks and complete clips from the chosen source, infer roles and calculate a preview. This creates, moves or deletes no musical clips. Read again after source changes. Explicitly import a Session scene before arranging it in Arrangement."},"source":{"title":"素材来源 / Source","zh":"Arrangement读取编曲视图已有片段；Session读取指定场景，Import scene才会复制到第1小节。来源选择本身不改原轨静音或声音链。目标占用冲突会阻止导入。","en":"Arrangement reads existing Arrangement clips. Session reads one scene; Import scene explicitly copies it to bar 1. Selecting a source does not mute tracks or change their sound chains. Occupied destinations block import."},"shape":{"title":"曲式 / Shape","zh":"选择Short、Classic、Long、Groove First或DJ Edit，自动安排完整乐句、段落和声部。不是音符模式。更换曲式须先解锁；Preview不写片段。","en":"Choose Short, Classic, Long, Groove First or DJ Edit to arrange complete phrases, sections and track entries. This is not a note pattern. Unlock before replacing a shape; Preview writes no clips."},"minutes":{"title":"目标分钟 / Minutes","zh":"目标3–7分钟，按当前速度和拍号换算，分配为8小节整数乐句。完整素材和锁优先，实际时长可能与目标不同；以Result为准。此处不拉伸音频。 按＋延长目标，按－缩短；这不是裁切或拉伸。","en":"Target 3–7 minutes at the current tempo/meter, allocated in whole 8-bar phrases. Complete sources and locks take priority; actual duration may differ. Read Result for the outcome. This control does not time-stretch audio. Press + for a longer target or - for a shorter one; neither crops nor stretches."},"drops":{"title":"高潮数量 / Drops","zh":"设置1–4个Drop，自动重分配曲式与素材。素材不足时可能重复，并显示Limited variation；数量不同不保证音乐真正不同。锁定时先解锁。 按＋增加高潮数量，按－减少。","en":"Set 1–4 Drops and reallocate structure and material. Limited sources may repeat with a Limited variation warning; a different count does not guarantee different music. Unlock before changing locked topology. Press + for more Drops or - for fewer."},"breaks":{"title":"间奏数量 / Breaks","zh":"设置0至每个Drop前一个Break，范围随Drop数量变化；减少时先移除较早的Break。自动决定声部退场，但不会裁切完整Clip。锁定时不可改拓扑。 按＋增加高潮前间奏，按－减少，最大值随Drops联动。","en":"Set zero to one Break per Drop; the upper bound follows the Drop count. Reducing the count removes earlier Breaks first. Track exits are arranged without cropping complete clips. Locks block topology changes. Press + for more pre-Drop Breaks or - for fewer; Drops sets the upper bound."},"preview":{"title":"计算预览 / Preview","zh":"根据当前素材、曲式、WHO与锁重新计算完整副本计划。不会向工程写音乐片段。源已变化、参考草稿未Apply或临时动机失效时，先读取、Apply或重新绑定。","en":"Calculate a whole-clip plan from current material, shape, WHO and locks. This writes no musical clips. If sources changed, reference edits are unapplied or temporary motifs are invalid, Read, Apply or explicitly rebind first."},"policy":{"title":"声部参与 / WHO","zh":"AUTO自动决定各段进退；ALWAYS加入该声部，NEVER排除。角色来自名称启发式，未知项需人工纠正，并非听音识别。列表沿Live轨道顺序；箭头翻页，不是重新排序音乐。","en":"AUTO decides section entries/exits; ALWAYS adds this track and NEVER excludes it. Roles come from name heuristics, not instrument recognition; correct uncertain roles. Rows follow Live track order. Arrows page the list rather than rearrange music."},"fullness":{"title":"声部丰满度 / Fullness","zh":"AUTO、LEAN或FULL调整Intro、Build、Groove和Outro的参与层次，不是音量或响度。Never、手动覆盖、Kick意图、完整素材和锁仍有效。","en":"AUTO, LEAN or FULL changes participation in Intro, Build, Groove and Outro, not gain or loudness. Never, manual overrides, explicit Kick intent, complete sources and locks still apply."},"kick":{"title":"选择底鼓 / Kick","zh":"明确选择Kick轨；不凭轨名自动替你决定。须先读取可用Arrangement素材，且不能处于锁定状态。参考轨或stem不能作为生成底鼓来源。","en":"Explicitly select the Kick track; the device does not choose one on your behalf from names. Read eligible Arrangement material and unlock first. Protected reference/stem inputs cannot become generated Kick sources."},"kickstart":{"title":"底鼓入场 / Kick at start","zh":"选中时让显式Kick从开始进入；取消时等到第一个启用的Drop。必须先选择有效Kick，此处不改轨道静音、推子或原音符。","en":"Enable to introduce the explicitly selected Kick at the start; otherwise wait for the first enabled Drop. Select a valid Kick first. This changes no track mute, fader or original notes."},"build":{"title":"生成副本 / Build","zh":"确认预览后，将完整源Clip复制到原轨已有素材之后，并在设备空轨写段落标尺。必须停止播放、关闭编曲录音，源与预览须有效、目标无碰撞。它会写工程；不会覆盖原片段、改音源或改效果链。","en":"After review, copy complete source clips after existing material on their original tracks and add section rulers on the empty device track. Playback must be stopped, Arrangement Record off, sources/preview current and destinations collision-free. This writes to the Set; it does not overwrite originals or change instruments/effect chains."},"clear":{"title":"清除本轮 / Clear run","zh":"只清理当前运行可验证归属、且未被编辑的生成片段。原素材保留；未知或改过的输出会保守保留。重载后不恢复删除权。不是全局Undo，也不是清音频缓存。","en":"Remove only unchanged generated clips whose ownership is verifiable in this runtime. Originals remain; edited or uncertain output is retained. Reload does not restore deletion rights. This is neither global Undo nor an audio-buffer reset."},"cancel":{"title":"停止后续操作 / Cancel","zh":"取消会停止后续任务，不会保证撤回已写出的片段。检查本轮输出，必要时用可验证归属的Clear run清理；不要用全局Undo代替检查。","en":"Cancel stops subsequent work; it does not guarantee rollback of clips already written. Inspect output and use scoped Clear run when ownership is verifiable. Global Undo is not a substitute for inspection."},"map":{"title":"完整副本分布 / MAP","zh":"在大编辑器中查看真实计划的轨道、段落、片段位置和空白。高级格用于覆盖自动参与，再点可回到Auto；不是逐拍音序器。查看本身不写音乐片段。","en":"Inspect actual planned tracks, sections, clip positions and gaps in the large editor. Advanced cells override automatic participation and can return to Auto; this is not a step sequencer. Opening MAP writes no musical clips."},"editor":{"title":"展开编辑器 / Open Editor","zh":"打开可调整大小的同源编排编辑器。与紧凑设备共享计划和设置，不是另一个音序器，也不自动生成或播放。生成仍需明确Build。","en":"Open the resizable editor for the same plan and settings as the compact device. It is not another sequencer and does not automatically build or play. Build remains a separate explicit action."},"help":{"title":"说明与警告 / Help","zh":"查看Guided步骤、当前警告、来源与边界。说明不授予写入或清理权限；实际阻塞须先解决。高级功能和诊断不应成为默认手工编曲流程。","en":"Read Guided steps, current warnings, source evidence and limits. Help grants no write or cleanup authority. Resolve actual blockers first; advanced controls and diagnostics are not the default manual-composition workflow."},"advanced":{"title":"高级覆盖 / Advanced","zh":"进入完整来源、角色、段落、矩阵、锁和A/B控制。这里只按需修正自动编排；切换视图本身不改计划、不写片段，不解除保护。","en":"Open complete source, role, section, matrix, lock and A/B controls to adjust automatic results when needed. Switching views changes no plan or clips and removes no protection."},"reference":{"title":"可选参考曲 / Reference","zh":"读取参考曲的结构、能量与活动估计，为自己的素材编排提供依据。A/B标签不是Drop语义，频带不是真实分轨；Apply提交到预览，Build才写Clip。参考输入受保护。 可选同源匹配默认关闭：读取后明确开启，仅匹配1至8个完整原始音频文件在参考中的重复出现，参考上限180秒、同采样率及声道。它不是通用分轨；Warp、移调及轨道效果不渲染。弱匹配保留Auto，匹配失败回退普通结构估计和Auto声部；声部进出区间不一定是乐句。模式及文件绑定不随工程恢复，需重新开启。 同类声部按各自源文件跟随，不按类别合并；一个轨道包含多个不同源文件时保留Auto，需明确选择。","en":"Use reference structure, energy and activity estimates to guide your own material. A/B labels are not Drop semantics and frequency components are not true stems. Apply updates the preview; Build writes clips. Reference inputs stay protected. Optional Source match defaults Off. After Read, enable it explicitly to locate reuse of 1–8 whole original audio files in a reference up to 180 seconds, at the same sample rate and channel layout. This is not general stem separation; Warp, pitch and track FX are not rendered. Weak matches retain Auto; failed matching keeps general structure estimates and Auto voices. Entry/exit regions need phrase review. The mode and file bindings do not restore; enable again to recompute. Each single-file track follows its own source rather than a shared voice category. Multi-file tracks retain Auto until mapped explicitly."},"role":{"title":"声部角色 / Role","zh":"名称启发式提供初始角色，未知或冲突时保持Other。用下拉菜单按你的素材纠正；角色影响自动段落进退，不修改音符、音色或音量。","en":"Names provide an initial role; unknown/conflicting names stay Other. Correct it using the menu. Roles affect automatic section participation, not notes, timbre or gain."},"language":{"title":"说明语言 / Help language","zh":"只改变帮助语言：自动、中文、English或双语。手动选择优先，偏好随设备设置保存；无法可靠取得宿主/系统UI语言时明确回退English。不改变声音、参数单位或编排。","en":"Change help only: Auto, Chinese, English or bilingual. Manual choice takes priority and the preference is saved with device settings. Auto explicitly falls back to English when host/system UI language is unavailable. Sound, parameter units and arrangement stay unchanged."},"apply":{"title":"应用参考建议 / Reference Apply","zh":"Use structure将已审查的参考结构提交到素材预览；Apply layers只提交活动映射并保留已编辑顺序和时长。须先解决输入和草稿问题。Apply不写音乐Clip，之后检查预览，再明确Build。","en":"Use structure commits the reviewed reference structure to the material preview. Apply layers commits activity mappings while retaining edited order/lengths. Resolve input/draft issues first. Apply writes no musical clips: review the preview, then explicitly Build."}};
// UI-only context help. No LiveAPI, audio processing, network or musical commands.
var infoLastText="",infoDetailKey="overview",infoPointer=null,infoAuthoritativeState=false;
var infoViewBridge={attributeWrite:"not_attempted",hostDisplay:"NOT_VERIFIED",error:"",key:"overview"};
function infoLanguage(mode,locale){
    if(mode==="zh"||mode==="en"||mode==="bilingual"){return {language:mode,source:"manual"};}
    locale=locale||{};var candidates=[locale.host,locale.system];
    for(var i=0;i<candidates.length;i++){var c=candidates[i];if(!c||c.verified!==true||typeof c.language!=="string"||!c.language){continue;}
        var v=c.language.toLowerCase();if(/^zh(?:-|$)/.test(v)){return {language:"zh",source:i===0?"host":"system-ui"};}if(/^en(?:-|$)/.test(v)){return {language:"en",source:i===0?"host":"system-ui"};}}
    return {language:"en",source:"english-fallback"};
}
function infoContent(target){
    var requested=target&&target.infoKey||"overview",key=LIVE_INFO_HELP[requested]?requested:"overview",entry=LIVE_INFO_HELP[key],mode=uiState.options&&uiState.options.helpLanguage||"auto",language=infoLanguage(mode,uiState.helpLocale),en=entry.en||LIVE_INFO_HELP.overview.en,zh=entry.zh||"",body=language.language==="zh"?(zh||en):language.language==="bilingual"?((zh?zh+"\n\n":"")+en):en;
    function line(zh,en){return language.language==="zh"?zh:language.language==="bilingual"?zh+"\n"+en:en;}
    if(target&&target.enabled===false){body+="\n\n"+line("当前不可用。请检查设备、素材、锁、草稿及本轮输出，再继续。","Currently unavailable. Check the device, sources, locks, draft and owned output before continuing.");}
    var values=uiState.options||{};
    if(["minutes","drops","breaks"].indexOf(key)>=0){body+="\n\n"+(infoAuthoritativeState&&typeof values[key]==="number"?line("当前读回值：","Latest readback value: ")+values[key]+(key==="minutes"?" min":""):line("当前值未知：等待设备状态。","Current value unknown: waiting for device state."));}
    if(uiState.busy===true){body+="\n"+line("任务进行中，请等待或取消。","A job is running; wait or use Cancel.");}
    if(uiState.previewStale===true){body+="\n"+line("预览已过期：生成前重新读取。","Preview is outdated: Read again before Build.");}
    if(uiState.motifBinding&&uiState.motifBinding.required&&uiState.motifBinding.status!=="bound"){body+="\n"+line("临时动机绑定失效：重新读取并明确绑定后再预览或生成。","Temporary motif invalid: Read and explicitly bind again before Preview/Build.");}
    var reference=uiState.referenceAnalysis||{};
    if(key==="build"&&reference.editing&&reference.editing.dirty===true){body+="\n"+line("参考草稿未应用：先Use structure或Discard draft，再检查预览。","Reference edits are unapplied: use Use structure or Discard draft, then review the preview.");}
    if(key==="build"&&reference.layersNeedApply===true){body+="\n"+line("活动映射未应用：先Apply layers或丢弃草稿。","Activity mappings are unapplied: Apply layers or discard the draft first.");}
    if(key==="build"&&uiState.referenceInputsUnresolved&&uiState.referenceInputsUnresolved.length){body+="\n"+line("参考输入失效：在Reference Inputs重新选择或选择None。","Reference inputs are unresolved: reselect them or choose None in Reference Inputs.");}
    if(key==="clear"&&uiState.canClear===false){body+="\n"+line("当前没有可清理的本轮自有输出；不按旧历史删除。","No current-runtime owned output is available to clear; history grants no deletion rights.");}
    var timing=referenceDurationData();if(timing&&(key==="duration"||key==="build"&&durationBuildBlocked())){body+="\n\n"+referenceDurationSpan(timing,false)+"\n"+referenceDurationState(timing)+"\n"+referenceDurationConstraint(timing);if(timing.policy==="strict"&&typeof timing.legacySeconds==="number"){body+="\n"+line("整素材优先结果（不是严格结果）：","Legacy result, not the strict result: ")+referenceDurationClock(timing.legacySeconds);}}
    if(uiState.error){body+="\n\n"+(language.language==="en"?"Current message: ":"当前提示 / Current message: ")+String(uiState.error);}
    var sourceLabels={manual:["手动选择","Manual"],host:["宿主界面语言","Host UI language"],"system-ui":["系统首选UI语言","System preferred UI language"],"english-fallback":["English回退：无法可靠读取宿主/系统UI语言","English fallback: host/system UI language unavailable"]},sourceLabel=sourceLabels[language.source];
    body+="\n\n"+line("说明语言来源："+sourceLabel[0],"Help language source: "+sourceLabel[1]);
    var titles=entry.title.split(" / "),title=language.language==="zh"?titles[0]:language.language==="en"?(titles[1]||titles[0]):entry.title;
    return {key:key,title:(language.language==="en"?"HuaiDJ / ":"坏DJ / ")+title,body:body,language:language};
}
function publishInfo(target){
    var content=infoContent(target);if(!detailsOpen&&content.key!=="help"&&content.key!=="language"&&LIVE_INFO_HELP[content.key]){infoDetailKey=content.key;}
    var signature=content.title+"\n"+content.body;if(signature===infoLastText){return;}infoLastText=signature;infoViewBridge.key=content.key;
    try{
        if(typeof box==="undefined"||typeof box.setboxattr!=="function"){infoViewBridge.attributeWrite="unsupported";return;}
        box.setboxattr("annotation",content.body);box.setboxattr("hint",content.body);
        if(typeof box.getattrnames==="function"&&box.getattrnames().indexOf("annotation_name")>=0&&typeof box.setattr==="function"){box.setattr("annotation_name",content.title);}
        infoViewBridge.attributeWrite="written";infoViewBridge.error="";
    }catch(e){infoViewBridge.attributeWrite="failed";infoViewBridge.error=String(e.message||e);}
}
function refreshInfo(){
    if(infoPointer){for(var i=hoverTargets.length-1;i>=0;i--){var t=hoverTargets[i];if(infoPointer.x>=t.x&&infoPointer.x<=t.x+t.w&&infoPointer.y>=t.y&&infoPointer.y<=t.y+t.h){publishInfo(t);return;}}}
    publishInfo(focusTarget>=0&&targets[focusTarget]?targets[focusTarget]:null);
}
function infoDetail(){return infoContent({infoKey:infoDetailKey});}

LIVE_INFO_HELP.duration={"title":"母体结构与时长 / Mother structure and duration","zh":"整素材优先沿用原有整Clip与8小节规则，允许延长；较长结果不代表严格复刻参考时长。严格母体只使用明确审查并采用的歌曲段落，声部活动变化点不是自动确认的歌曲结构。先在Structure审查或合并边界，再点采用为母体，检查预览并Apply。母体源秒按当前Set BPM换算目标拍，参考BPM只作来源说明。目标、预览编排跨度、差量均用秒显示；编排可含留白，不是已渲染音频的时长。完整Clip或原设置不能满足母体边界时，实际显示--并阻止Build，按原因编辑边界、选择合适素材或明确回到允许延长。不会裁剪、拉伸、造音符、自动释放用户窗口或锁；声明及保存意图不授予原生写入权限。 母体时长与边界保持严格；声部进入、结束与间隙是软建议，可为保全完整Clip而受控调整。预览明示时序调整数量，以及进入/结束/间隙的最大综合偏移，检查后Apply；这不是逐点音频复刻。","en":"Legacy keeps the existing whole-Clip and eight-bar rules and may extend duration; a longer result is not a faithful strict match. Strict mother uses song sections that the user explicitly reviewed and adopted. Voice activity changes are not automatically confirmed song structure. Review or merge boundaries in Structure, Declare mother, inspect the preview and Apply. Mother source seconds convert to target beats using current Set BPM; reference BPM is provenance only. Target, preview timeline span and delta are in seconds. The span may contain gaps and is not rendered audio duration. If complete Clips or existing settings cannot fit the boundaries, actual shows -- and Build is blocked. Edit boundaries, choose fitting material or deliberately choose the extending policy. No clips are cropped or stretched, no notes are generated, and user windows or locks are not silently released. Declarations and saved intent grant no native write authority. Mother duration and boundaries stay strict. Voice entry, exit and gap timing are soft guidance and may be adjusted in a controlled way to preserve complete Clips. The preview reports the timing-adjustment count and the maximum combined entry/exit/gap shift; review before Apply. This is not point-for-point audio imitation."};

var localError = "";
var stateString = null;
var detailsOpen = false;
var participationOpen = false, participationOffset = 0, participationRows = 4;
var detailOffset = 0;
var detailLineCount = 0;
var visibleRows = 4;
var addTypes = ["BUILD", "GROOVE", "BREAK", "DROP"];
var addTypeIndex = 0;
var roleCycle = ["auto", "kick", "bass", "drums", "harmony", "lead", "fx", "other"];
var selectedTrackId = 0;
var page = "sources";
var mapOpen = false, mapRowOffset = 0, mapVisibleRows = 2;
var guidedOffset = 0, guidedRows = 3;
var referenceOffset = 0, referenceRows = 4;
var referenceTab="analysis",referenceLayerOffset=0,referenceLayerRows=4,referenceActivityOffset=0;
var referenceEditSelected=0,referenceEditPending=null,referenceLabelInput=null;
var referenceStemLabels=["drums","bass","vocals","other"];
var sectionDrag = null;
var sourceOffset = 0;
var guidedShapes = ["short", "classic", "long", "groove-first", "dj-edit"];
var fullnessModes = ["auto", "lean", "full"];
var trackPolicyModes = ["auto", "always", "never"];
// Owner-selected HuaiDJ family v4.0.0. Embedded semantic Max tokens and exact approved SVG polygons.
var HUAIDJ_V4={"night":{"bg":[0.0314,0.0392,0.0314,1],"surface":[0.051,0.0745,0.0549,1],"surface2":[0.0784,0.1255,0.0863,1],"text":[0.8824,0.9451,0.8706,1],"text2":[0.698,0.8039,0.6863,1],"muted":[0.5412,0.6588,0.5255,1],"rule":[0.1137,0.1647,0.1216,1],"rule2":[0.2,0.2863,0.2039,1],"borderControl":[0.3725,0.498,0.3608,1],"accent":[0.7137,1,0.2314,1],"accentText":[0.7137,1,0.2314,1],"onAccent":[0.0314,0.0392,0.0314,1],"accentWash":[0.0863,0.149,0.0588,1],"focus":[0.7137,1,0.2314,1],"glyph":[0.7725,0.8039,0.7608,1],"mark":[0.7137,1,0.2314,1],"error":[0.9569,0.4863,0.4392,1],"success":[0.4353,0.7843,0.5176,1],"signal":[1,0.4196,0.2078,1],"miniSelected":[0.6549,1,0.149,1],"miniNormal":[0.9137,0.898,0.8118,1]},"day":{"bg":[0.9529,0.9451,0.9176,1],"surface":[0.9843,0.9804,0.9647,1],"surface2":[0.9098,0.898,0.8549,1],"text":[0.0314,0.0392,0.0314,1],"text2":[0.1804,0.2078,0.1686,1],"muted":[0.3216,0.3529,0.302,1],"rule":[0.8392,0.8275,0.7804,1],"rule2":[0.6627,0.6471,0.5843,1],"borderControl":[0.4902,0.4745,0.4118,1],"accent":[0.7137,1,0.2314,1],"accentText":[0.2275,0.3882,0,1],"onAccent":[0.0314,0.0392,0.0314,1],"accentWash":[0.8941,0.9608,0.7686,1],"focus":[0.2275,0.3882,0,1],"glyph":[0.0314,0.0392,0.0314,1],"mark":[0.0314,0.0392,0.0314,1],"error":[0.7059,0.1373,0.0941,1],"success":[0.1216,0.4353,0.2078,1],"signal":[0.7216,0.2275,0.0392,1],"miniSelected":[0.0314,0.0392,0.0314,1],"miniNormal":[0.3216,0.3529,0.302,1]}};
var HUAIDJ_LOOPWEAVER_V4=[[[8.0,8.0],[32.0,8.0],[38.0,14.0],[38.0,20.0],[8.0,20.0]],[[44.0,8.0],[56.0,8.0],[56.0,20.0],[44.0,20.0]],[[8.0,26.0],[20.0,26.0],[20.0,38.0],[8.0,38.0]],[[26.0,26.0],[56.0,26.0],[56.0,38.0],[26.0,38.0]],[[8.0,44.0],[32.0,44.0],[32.0,56.0],[8.0,56.0]],[[38.0,44.0],[56.0,44.0],[56.0,56.0],[38.0,56.0]]];
var palette={},sectionColors={};
function applyFamilyTheme(mode){
    var t=HUAIDJ_V4[mode==="day"?"day":"night"];
    palette={bg:t.bg,panel:t.surface,line:t.rule,ink:t.text,dim:t.text2,faint:t.muted,
        teal:t.accentText,orange:t.signal,red:t.error,off:t.surface2,
        accentFill:t.accent,onAccent:t.onAccent,mark:t.mark,focus:t.focus,border:t.borderControl,selected:t.accentWash,disabledBorder:t.rule2};
    sectionColors={INTRO:t.text2,BUILD:t.text2,BREAK:t.text2,DROP:t.accentText,GROOVE:t.text2,OUTRO:t.text2,REFERENCE:t.text2};
}
applyFamilyTheme("night");
function drawProductMark(x,y,size){
    rgba(palette.mark);
    HUAIDJ_LOOPWEAVER_V4.forEach(function(points){
        mgraphics.move_to(x+points[0][0]*size/64,y+points[0][1]*size/64);
        for(var i=1;i<points.length;i++){mgraphics.line_to(x+points[i][0]*size/64,y+points[i][1]*size/64);}
        mgraphics.line_to(x+points[0][0]*size/64,y+points[0][1]*size/64);mgraphics.fill();
    });
}
function drawThemeChoice(w){
    menuButton("界面 / Theme",w-520,9,180,["night","day"],uiState.options.uiTheme||"night",function(v){option("uiTheme",v);},true,
        "Manual theme: no reliable Live theme provider is connected",function(v){return v==="day"?"白天 / Day":"夜间 / Night";},"theme");
}
LIVE_INFO_HELP.theme={title:"界面主题 / Interface theme",zh:"手动选择白天或夜间配色。尚未连接可靠的Live主题读取；默认夜间，不根据截图猜测。选择随设备的界面偏好保存，只改变界面，不改变声音或编排。",en:"Manually choose Day or Night colours. No reliable Live theme provider is connected: Night is the default and screenshots are not used to guess. Saved as a device UI preference; sound and arrangement stay unchanged."};
LIVE_INFO_HELP.sourceclips={title:"完整素材选段 / Whole source clips",zh:"先开启同源匹配并分析已读取的完整原始音频，再为此轨选择完整素材选段。Apply layers保留段落顺序与时长，Use structure应用参考结构；两者只更新预览。已知且唯一时选对应完整Clip；未知、同时活动或窗口有歧义时保留Auto。窗口内偏移和静音保留，源库绝对位置会重新锚定到输出段落。须使用Preserve来源时序和重复尾部，Kick source选择None；手动格、Never和锁优先。保存的是选择意图，运行期文件绑定不能当作写入授权；重载后重新读取、开启同源匹配、分析并Apply。没有可用分析时，Normal Auto可解除挂起绑定。解除后先Read，再Build。",en:"Enable Source match and analyze the Read whole original audio files, then select Whole source clips for this track. Apply layers retains section order/lengths; Use structure applies the reference structure. Both update the preview only. A known unique source selects its complete Clip; unknown activity, simultaneous sources or ambiguous windows retain Auto. Offsets and silence within the window remain; the source-bank absolute position is reanchored to the output section. Preserve source timing and repeat tails, and no explicit Kick source (choose None), are required. Manual cells, Never and locks take priority. Only selection intent is saved: runtime file bindings grant no write authority. After reload, Read, enable Source match, analyze and Apply again. Without an available analysis, Normal Auto releases a pending binding. After releasing it, Read before Build."};


function referenceStructure(sections) { var ss=sections||uiState.sections||[];return ss.length>0&&ss.every(function(s){return s&&s.type==="REFERENCE";}); }
function sectionLabel(section) { return section&&section.type==="REFERENCE"?(typeof section.label==="string"&&section.label?section.label:"Untitled"):(section&&section.type||""); }
function sectionTitle(section) { return section&&section.type==="REFERENCE"?sectionLabel(section):sectionName(section&&section.type); }
function sectionWindow() { var ss=uiState.sections||[],paged=referenceStructure(ss)&&ss.length>sectionPageSize;if(!paged){sectionOffset=0;}else{sectionOffset=Math.max(0,Math.min(Math.floor((ss.length-1)/sectionPageSize)*sectionPageSize,Math.floor(sectionOffset/sectionPageSize)*sectionPageSize));}return {start:paged?sectionOffset:0,end:paged?Math.min(ss.length,sectionOffset+sectionPageSize):ss.length,count:paged?Math.min(sectionPageSize,ss.length-sectionOffset):ss.length,paged:paged}; }
function showSelectedSection() { if(referenceStructure()){sectionOffset=Math.floor(selected/sectionPageSize)*sectionPageSize;}sectionWindow(); }
function changeSectionPage(offset) { cancelSectionDrag();sectionOffset=offset;sectionWindow();popup=null;focusTarget=-1;mgraphics.redraw(); }
function drawSectionPager(x,y) {
    var view=sectionWindow(),ss=uiState.sections;if(!view.paged){return;}var pages=[];for(var i=0;i<ss.length;i+=sectionPageSize){pages.push(i);}
    function range(offset){return (offset+1)+"-"+Math.min(ss.length,offset+sectionPageSize);}
    button("<",x,y,22,18,function(){changeSectionPage(sectionOffset-sectionPageSize);},view.start>0,false,"Previous sections");
    menuButton(range(view.start)+" / "+ss.length,x+26,y,126,pages,view.start,function(value){changeSectionPage(value);},true,"Show section range",range);
    button(">",x+156,y,22,18,function(){changeSectionPage(sectionOffset+sectionPageSize);},view.end<ss.length,false,"Next sections");
    button("Selected",x+182,y,64,18,function(){cancelSectionDrag();showSelectedSection();mgraphics.redraw();},selected<view.start||selected>=view.end,false,"Show selected section");
}

function reconcileSectionSelection(previous, next, index) {
    function find(section) {
        if (!section || section.id === undefined || section.id === null) { return -1; }
        for (var i = 0; i < next.length; i++) {
            if (next[i] && String(next[i].id) === String(section.id)) { return i; }
        }
        return -1;
    }
    var found = find(previous[index]);
    if (found >= 0) { return found; }
    // A removed section falls to its nearest surviving neighbor in the old order.
    for (var distance = 1; distance < previous.length; distance++) {
        found = find(previous[index + distance]);
        if (found < 0) { found = find(previous[index - distance]); }
        if (found >= 0) { return found; }
    }
    return Math.max(0, Math.min(index, next.length - 1));
}

function state() {
    try {
        var args = arrayfromargs(arguments);
        var next = typeof args[0] === "object" ? args[0] : JSON.parse(args.join(" "));
        if (!next || typeof next !== "object") { throw new Error("Invalid adapter state"); }
        var previousSections = uiState.sections || [],previousIndex=selected,previousSelected=previousSections[selected],previousReference=referenceEditorSegments(),previousInputs=referenceInputSignature();
        var previousChanges=JSON.stringify(uiState.participationChanges||null);
        uiState = next;infoAuthoritativeState=true;
        if(previousChanges!==JSON.stringify(uiState.participationChanges||null)){participationOffset=0;}
        if(!participationReport()){participationOpen=false;}
        uiState.options = uiState.options || {};
        uiState.sections = uiState.sections || [];
        selected = reconcileSectionSelection(previousSections, uiState.sections, selected);
        sectionWindow();if(selected!==previousIndex||!previousSelected||!uiState.sections[selected]||String(previousSelected.id)!==String(uiState.sections[selected].id)){showSelectedSection();}
        rowOffset = Math.max(0, Math.min(rowOffset, Math.max(0, matrixRows().length - visibleRows)));
        mapRowOffset = Math.max(0, Math.min(mapRowOffset, Math.max(0, matrixRows().length - mapVisibleRows)));
        if (sectionDrag && !validSectionDrag()) { cancelSectionDrag(); }
        if (uiState.busy || !canBusiness()) { popup = null; }
        if(popup&&/^(Choose (drums|bass|vocals|other) input|Choose a protected reference)/.test(popup.title)&&previousInputs!==referenceInputSignature()){popup=null;}
        localError = "";
        reconcileReferenceEditor(previousReference);
    } catch (err) { localError = "Cannot read device state: invalid data format."; }
    mgraphics.redraw();
}

function string(name) {
    try {
        // A normal Max symbol truncates beyond 32767 bytes. Rebind a single
        // named wrapper and get the raw JSON; stringify adds Max escaping.
        if (!stateString) { stateString = new MaxString(); }
        stateString.name = String(name);
        state(stateString.get());
    } catch (err) {
        localError = "Cannot read device state: shared string unavailable.";
        mgraphics.redraw();
    }
}


function rgba(c) { mgraphics.set_source_rgba(c[0],c[1],c[2],c[3]); }
function fill(x,y,w,h,c,radius) {
    if(w<=0 || h<=0) { return; }
    rgba(c);
    if(radius) { mgraphics.rectangle_rounded(x,y,w,h,radius*2,radius*2); }
    else { mgraphics.rectangle(x,y,w,h); }
    mgraphics.fill();
}
function line(x1, y1, x2, y2, c, width) {
    rgba(c); mgraphics.set_line_width(width || 1);
    mgraphics.move_to(x1, y1); mgraphics.line_to(x2, y2); mgraphics.stroke();
}

function label(value, x, y, c, size, maxWidth, bold, align) {
    var str = String(value === undefined || value === null ? "" : value), clipped = false;
    selectFont(bold);
    mgraphics.set_font_size(size || 10);
    if (maxWidth) {
        while (str.length && mgraphics.text_measure(str)[0] > maxWidth) {
            str = str.substring(0, str.length - 1);
            clipped = true;
        }
        if (clipped && str.length && maxWidth > 14) {
            while (str.length && mgraphics.text_measure(str + "\u2026")[0] > maxWidth) {
                str = str.substring(0, str.length - 1);
            }
            str += "\u2026";
        }
    }
    if(align==="right"&&maxWidth){x+=maxWidth-mgraphics.text_measure(str)[0];}
    rgba(c || palette.ink); mgraphics.move_to(x, y); mgraphics.show_text(str);
}

function selectFont(bold) {
    var family = typeof max !== "undefined" && max.os === "macintosh" ? "Arial Unicode MS" : "Microsoft YaHei UI";
    try {
        if (bold) { mgraphics.select_font_face(family, "bold"); }
        else { mgraphics.select_font_face(family); }
    } catch (err) {
        if (bold) { mgraphics.select_font_face("Arial", "bold"); }
        else { mgraphics.select_font_face("Arial"); }
    }
}

function hit(x, y, w, h, tip, fn, enabled, infoKey) {
    var target = { x: x, y: y, w: w, h: h, tip: tip, fn: fn, enabled:enabled, infoKey:infoKey };
    hoverTargets.push(target);
    if (enabled !== false) { targets.push(target); }
    return target;
}

function button(txt, x, y, w, h, fn, enabled, accent, tip, infoKey) {
    var active = enabled !== false;
    fill(x, y, w, h, accent && active ? palette.accentFill : palette.panel, 3);
    label(txt, x + 6, y + h / 2 + 3.5,
        !active ? palette.faint : accent ? palette.onAccent : palette.ink, 10, w - 10, false);
    if(!accent||!active){var border=active?palette.border:palette.disabledBorder;line(x,y,x+w,y,border);line(x,y+h,x+w,y+h,border);line(x,y,x,y+h,border);line(x+w,y,x+w,y+h,border);}
    hit(x, y, w, h, tip || txt, fn, active, infoKey);
}

function hasLifecycle() {
    return typeof uiState.ready !== "undefined" || typeof uiState.enabled !== "undefined" || typeof uiState.previewMode !== "undefined";
}

function canBusiness() {
    if (!hasLifecycle()) { return true; } // Older mock states have no host flags.
    return (uiState.ready === true || uiState.ready === 1) &&
        (uiState.enabled === true || uiState.enabled === 1) &&
        (uiState.previewMode === false || uiState.previewMode === 0);
}

function gateMessage() {
    if (!hasLifecycle()) { return "Legacy preview; host gate unknown"; }
    if (uiState.previewMode === true || uiState.previewMode === 1) { return "Inactive device context: controls locked"; }
    if (uiState.enabled === false || uiState.enabled === 0) { return "Device disabled: controls locked"; }
    if (uiState.canReadStagedConfig === true) { return "Saved settings staged: click Read"; }
    if (uiState.ready !== true && uiState.ready !== 1) { return "Initializing: controls locked"; }
    if (uiState.previewMode !== false && uiState.previewMode !== 0) { return "Waiting for Live state: controls locked"; }
    return "Device ready";
}

function controlsEnabled() { return canBusiness() && !uiState.busy && !referenceWorking(uiState.referenceAnalysis||{}); }
function readEnabled() { return controlsEnabled() || uiState.canReadStagedConfig === true && uiState.busy !== true && uiState.enabled === true && uiState.previewMode === false; }
function referenceInputsBlocked(){return (uiState.referenceInputsUnresolved||[]).length>0;}
function referenceInputEditable(){return controlsEnabled()&&!hasLocks()&&!uiState.canClear;}
function referenceInputSignature(){return JSON.stringify([uiState.options&&uiState.options.referenceTrackId,uiState.reference,uiState.referenceStems,uiState.referenceTracks,uiState.referenceInputsUnresolved]);}
function referenceStem(label){var rows=uiState.referenceStems||[];for(var i=0;i<rows.length;i++){if(rows[i].label===label){return rows[i];}}return {label:label,trackId:0,clipId:0,index:-1,name:"",available:false,configured:false,clips:[]};}
function referenceInputRole(id){
    if(!Number(id)){return "";}if(String(id)===String(uiState.options.referenceTrackId||uiState.reference&&uiState.reference.trackId)){return "reference";}
    var rows=uiState.referenceStems||[];for(var i=0;i<rows.length;i++){if(String(id)===String(rows[i].trackId)){return rows[i].label;}}return "";
}
function protectedInputRole(track){return track&&(referenceInputRole(trackId(track))||track.referenceRole||(track.isReference?"reference":""))||"";}
function protectedInputId(id){return referenceInputRole(id)||protectedInputRole(findModelTrack(id));}
function referenceInputIssue(role){var rows=uiState.referenceInputsUnresolved||[];for(var i=0;i<rows.length;i++){if(rows[i].role===role){return rows[i];}}return null;}
function referenceTrackChoices(role){var ids=[0],tracks=uiState.referenceTracks||[];tracks.forEach(function(t){var id=Number(t.id),assigned=referenceInputRole(id);if(isFinite(id)&&id>0&&(!assigned||assigned===role)){ids.push(id);}});return ids;}


function option(name, value) { command("setoption", [name, value]); }

function stepper(txt, name, value, min, max, x, y, width, enabled, tip) {
    var helpStart=hoverTargets.length;hoverTargets.push({x:x,y:y,w:width,h:35,infoKey:name,enabled:enabled});
    label(txt, x, y + 11, palette.dim, 10);
    button("-", x, y + 16, 20, 17, function () { option(name, value - 1); }, controlsEnabled() && enabled !== false && value > min, false, tip);
    label(value, x + 29, y + 29, palette.ink, 12, 24, true);
    button("+", x + width - 20, y + 16, 20, 17,
        function () { option(name, value + 1); }, controlsEnabled() && enabled !== false && value < max, false, tip);
    for(var infoIndex=helpStart;infoIndex<hoverTargets.length;infoIndex++){hoverTargets[infoIndex].infoKey=name;}
}

function modelTracks() { return uiState.model && uiState.model.tracks || []; }


function nextValue(values, current) {
    for (var i = 0; i < values.length; i++) { if (values[i] === current) { return values[(i + 1) % values.length]; } }
    return values[0];
}

function policyFor(track) {
    var policies = uiState.options.trackPolicies || {};
    var policy = policies[String(trackId(track))] || track.policy || "auto";
    return trackPolicyModes.indexOf(policy) >= 0 ? policy : "auto";
}

function shapeName(shape) {
    return ({"short":"SHORT", "classic":"CLASSIC", "long":"LONG", "groove-first":"GROOVE FIRST", "dj-edit":"DJ EDIT"})[shape] || "CLASSIC";
}

function trackId(track) { return track.id === undefined ? track.trackId : track.id; }


function roleName(role) {
    return ({ auto: "Auto", kick: "Kick", bass: "Bass", drums: "Drums", harmony: "Harmony", lead: "Lead", fx: "FX", other: "Other" })[role] || "Other";
}

function manualRole(track) {
    return !!(track && /^(manual|override|user|manual-override|手动)$/.test(track.roleSource || ""));
}

function nextRole(track) {
    var current = manualRole(track) ? track.role : "auto";
    var index = 0;
    for (var i = 0; i < roleCycle.length; i++) { if (roleCycle[i] === current) { index = i; break; } }
    selectedTrackId = trackId(track);
    command("setrole", [selectedTrackId, roleCycle[(index + 1) % roleCycle.length]]);
}

function roleTip(track) {
    return "Track '" + track.name + "': " + (manualRole(track) ? "Manual " : "Auto ") + roleName(track.role || track.inferredRole) +
        "; inferred " + roleName(track.inferredRole || track.role) + ". " + (track.roleReason || "No inference evidence provided.") +
        " Choose Auto, Kick, Bass, Drums, Harmony, Lead, FX or Other directly.";
}

function plannedSection(index) {
    var chosen = uiState.sections[index];
    var planned = uiState.plan && uiState.plan.sections || [];
    if (!chosen) { return null; }
    for (var i = 0; i < planned.length; i++) { if (String(planned[i].id) === String(chosen.id)) { return planned[i]; } }
    return chosen;
}

function sourceRange(window) {
    return window && isFinite(Number(window.start)) && isFinite(Number(window.end)) ?
        "Source beats " + window.start + " → " + window.end + (window.expanded ? " (expanded for complete clips)" : "") : "Source range unavailable";
}

function sectionEvidence(index) {
    var section = plannedSection(index);
    if (!section) { return "No section selected."; }
    var hasBlock = typeof section.sourceBlockIndex === "number";
    return sectionTitle(section) + (hasBlock ? " / Block " + (section.sourceBlockIndex + 1) : "") + " / " +
        (section.sourceWindow ? sourceRange(section.sourceWindow) : section.enabled === false ? "Section OFF: time retained, no musical copies" : "Source range unavailable") +
        ". " + (section.reason || "Selection evidence unavailable; Read and Preview again.");
}

function planProfile() { return referenceStructure()||(uiState.plan&&uiState.plan.algorithm&&uiState.plan.algorithm.mode==="reference")?null:uiState.plan&&uiState.plan.profile||null; }


function nextKick(delta) {
    var tracks = modelTracks().filter(function(t){return !protectedInputRole(t);});
    var ids = [0];
    for (var i = 0; i < tracks.length; i++) { ids.push(trackId(tracks[i])); }
    var current = 0;
    for (var n = 0; n < ids.length; n++) {
        if (String(ids[n]) === String(uiState.options.kickTrackId)) { current = n; }
    }
    option("kickTrackId", ids[(current + delta + ids.length) % ids.length]);
}

function matrixRows() { return uiState.plan && uiState.plan.matrix || []; }

function warnings() {
    var all = [];
    var sources = [uiState.model && uiState.model.warnings, uiState.plan && uiState.plan.warnings, uiState.warnings];
    for (var i = 0; i < sources.length; i++) {
        if (sources[i] && sources[i].length) { all = all.concat(sources[i]); }
    }
    var unique = [];
    var seen = {};
    for (var j = 0; j < all.length; j++) {
        var message = String(all[j]);
        if (!seen[message]) { seen[message] = true; unique.push(message); }
    }
    return unique;
}

function sectionName(type) {
    return ({ INTRO: "INTRO", BUILD: "BUILD", BREAK: "BREAK", DROP: "DROP", GROOVE: "GROOVE", OUTRO: "OUTRO" })[type] || type;
}




function sourceSummary() {
    var preview = uiState.sessionPreview;
    if (uiState.options.inputMode !== "session") {
        var timing = "", model = uiState.model;
        if (uiState.options.sourceTiming === "loop-bank") {
            timing = model && model.effectiveSourceTiming === "loop-bank" ? "Loop bank active / " :
                model && model.effectiveSourceTiming === "preserve" ? "Keep timing used (Loop bank unavailable) / " : "Loop bank requested; Read to check / ";
        }
        return "ARRANGEMENT / " + timing + "Read clips, set roles and WHO, then Arrange to Preview.";
    }
    if (!preview) { return "SESSION / Select a scene and Read it before importing. Session clips stay unchanged."; }
    var tracks = preview.tracks || [];
    var count = typeof preview.clipCount === "number" ? preview.clipCount : tracks.length;
    return "SESSION / Scene " + (Number(typeof preview.sceneIndex === "number" ? preview.sceneIndex : uiState.options.sceneIndex || 0) + 1) +
        (preview.sceneName ? " '" + preview.sceneName + "'" : "") + " / " + count + " clip(s)" +
        (typeof preview.lengthBeats === "number" ? " / " + preview.lengthBeats + " beats" : "") +
        (preview.conflicts && preview.conflicts.length ? " / " + preview.conflicts.length + " import conflict(s); open Details." : " / Import scene copies to bar 1.");
}




function wrapLines(value, width) {
    var lines = [];
    var paragraphs = String(value).split(/\r?\n/);
    selectFont(false);
    mgraphics.set_font_size(11);
    for (var p = 0; p < paragraphs.length; p++) {
        var words = paragraphs[p].split(" ");
        var current = "";
        for (var i = 0; i < words.length; i++) {
            var next = current ? current + " " + words[i] : words[i];
            if (current && mgraphics.text_measure(next)[0] > width) {
                lines.push(current); current = words[i];
            } else { current = next; }
            while (mgraphics.text_measure(current)[0] > width && current.length > 1) {
                var cut = current.length - 1;
                while (cut > 1 && mgraphics.text_measure(current.substring(0, cut))[0] > width) { cut--; }
                lines.push(current.substring(0, cut)); current = current.substring(cut);
            }
        }
        lines.push(current);
    }
    return lines;
}

function drawDetails(width, height) {
    if(isGuided()&&page!=="reference"){drawGuidedHelp(width,height);return;}
    targets = [];
    hoverTargets = [];
    fill(5, 3, width - 10, height - 6, palette.panel, 5);
    label("坏DJ / LOOPWEAVER / DETAILS", 17, 22, palette.ink, 12, width - 200, true);
    button("Close", width - 67, 9, 48, 19, function () { detailsOpen = false; mgraphics.redraw(); }, true);
    drawThemeChoice(width);
    var lines = [];
    function append(text, c) {
        var wrapped = wrapLines(text, width - 75);
        for (var j = 0; j < wrapped.length; j++) { lines.push({ text: wrapped[j], color: c || palette.ink }); }
    }
    append("Status: " + (uiState.status || "Ready"));
    append("Host gate: " + gateMessage() + ". " + (typeof uiState.phase !== "undefined" ? "Phase: " + uiState.phase : ""), canBusiness() ? palette.dim : palette.orange);
    if (localError || uiState.error) { append("Error: " + (localError || uiState.error), palette.red); }
    if(uiState.reference||uiState.referenceAnalysis){var referenceInfo=uiState.referenceAnalysis||{};append("Reference: "+(uiState.reference?uiState.reference.name+" / protected":"None"),palette.teal);append("Reference analysis: "+(referenceInfo.status||"idle")+(referenceInfo.stage?" / "+referenceInfo.stage:""),palette.dim);if(referenceInfo.error){append("Analysis error: "+referenceInfo.error,palette.red);}var referenceWarnings=referenceInfo.warnings||[];for(var rw=0;rw<referenceWarnings.length;rw++){append("Reference: "+referenceWarnings[rw],palette.orange);}}
    if (uiState.plan) {
        append("Planned duration: " + Number(uiState.plan.actualMinutes).toFixed(2) + " min / " + uiState.plan.totalBars + " bars. Assumes constant tempo and time signature.", palette.teal);
        if(referenceStructure()||uiState.plan.algorithm&&uiState.plan.algorithm.mode==="reference"){var referenceAlgorithm=uiState.plan.algorithm||{},referenceTiming=uiState.plan.referenceTiming;
            append("Reference planning: "+(referenceAlgorithm.durationSource||"supplied reference timing")+"; "+(referenceAlgorithm.selection||"existing complete-source selection")+". A/B labels retain their reference identities.",palette.dim);
            if(referenceTiming&&referenceTiming.complete){var timingDelta=Number(referenceTiming.durationDeltaSeconds);append("Reference target "+mmss(referenceTiming.idealTargetDurationSeconds)+" -> preview "+mmss(referenceTiming.targetDurationSeconds)+"; "+(timingDelta>=0?"+":"")+timingDelta.toFixed(1)+" s after the 8-bar grid and complete-source constraints.",palette.orange);}
            else if(referenceTiming){append(referenceTiming.reason||"Edited reference timing is incomplete; no exact duration comparison is available.",palette.orange);}
        }
        var coverage=uiState.plan.summary&&uiState.plan.summary.analysisCoverage;
        if(coverage){append("Energy coverage across planned tracks: descriptors available on "+(typeof coverage.analyzedTracks==="number"?coverage.analyzedTracks:"unknown")+"; heuristic on "+(typeof coverage.heuristicTracks==="number"?coverage.heuristicTracks:"unknown")+
            (typeof coverage.partiallyAnalyzedTracks==="number"?"; partial "+coverage.partiallyAnalyzedTracks:"")+
            (typeof coverage.sampledTracks==="number"?"; sampled "+coverage.sampledTracks:"")+". Counts can overlap. Available descriptors may be sampled excerpts; not a whole-audio measurement.",palette.dim);}
        var chosen=plannedSection(selected),measured=chosen&&chosen.energy&&chosen.energy.coverage;
        if(measured&&typeof measured.occupiedBeats==="number"&&typeof measured.descriptorBeats==="number"&&typeof measured.heuristicBeats==="number"&&typeof measured.manualBeats==="number"){append("Selected section energy coverage: "+measured.occupiedBeats+" occupied source track-beats; "+measured.descriptorBeats+" descriptor-backed; "+measured.heuristicBeats+" heuristic; "+measured.manualBeats+" manual. Descriptor-backed source time means an available estimate, not full audio measured.",palette.dim);}
    }
    append("Selected section: " + sectionEvidence(selected), palette.teal);
    var profile = planProfile();
    if (profile) {
        append("Duration prior: " + (profile.title || "Raveform public annotations") +
            (profile.track_count ? "; " + profile.track_count + " tracks" : "") +
            (profile.duration_seconds ? "; " + profile.duration_seconds.minimum + "–" + profile.duration_seconds.maximum + " seconds inclusive" : "") +
            ". Independent deterministic reconstruction; original private parameters were not recovered.", palette.dim);
    }
    var warn = warnings();
    for (var i = 0; i < warn.length; i++) { append("Warning " + (i + 1) + ": " + warn[i], palette.orange); }
    append("Workflow: place on an empty MIDI track. Sources selects Arrangement or a Session scene. Read is read-only. For Session, Read then Import scene copies the scene to Arrangement bar 1 after collision checks; the Session remains unchanged. Arrange provides Preview and Build. Preflight checks space and copies complete clips without editing the originals.", palette.dim);
    append("Source selection: " + sourceSummary(), palette.teal);
    if (uiState.model && uiState.model.timingEvidence) {
        append("Source timing requested: " + sourceTimingName(uiState.options.sourceTiming) +
            "; actual result: " + sourceTimingName(uiState.model.effectiveSourceTiming) + ". " +
            (uiState.model.timingEvidence.reason || "Read and Preview to inspect source timing."),
            uiState.options.sourceTiming === "loop-bank" && uiState.model.effectiveSourceTiming === "preserve" ? palette.orange : palette.dim);
    }
    var conflicts = uiState.sessionPreview && uiState.sessionPreview.conflicts || [];
    for (var cf = 0; cf < conflicts.length; cf++) {
        var conflict = conflicts[cf];
        append("Import conflict " + (cf + 1) + ": " + (typeof conflict === "string" ? conflict : conflict.message || conflict.reason || JSON.stringify(conflict)), palette.red);
    }
    if(referenceStructure()){append("Reference structure: labels and original timing remain attached to each section ID. The eight-section page controls reveal up to 64 sections in the timeline, matrix and MAP. Layers can follow measured activity with an editable relative threshold. Apply layers keeps edited order and lengths; manual cells, Always/Never and locks keep their priority. Component estimates are not original instrument stems. Selecting a Guided shape explicitly replaces this reference structure.",palette.dim);}
    else{append((uiState.customStructure?"Custom structure edited by hand; Guided seed: ":"Guided shape: ") + shapeName(uiState.options.shape) + ". SHORT, CLASSIC and LONG are independent defaults. GROOVE FIRST adds kick and bass immediately after INTRO. DJ EDIT fixes INTRO and OUTRO at 32 bars. Select any Guided shape directly. Locked decisions are preserved where compatible; conflicts are reported.", palette.dim);}
    append("Fullness: " + String(uiState.options.fullness || "auto").toUpperCase() + (referenceStructure()?". AUTO / LEAN / FULL selects among complete source candidates without treating reference labels as Intro or Drop.":". AUTO / LEAN / FULL changes automatic layering in INTRO, BUILD, GROOVE and OUTRO.")+" WHO independently selects AUTO / ALWAYS / NEVER for each track. ALWAYS adds participation without removing other tracks. Explicit matrix overrides remain per-section decisions; a section switched OFF remains silent.", palette.dim);
    append("Playback: after Build, Play start begins at the generated song and Play section begins at the selected generated section. Stop stops Live transport. Preview and Build do not automatically start playback.", palette.dim);
    append("Sections: select a block, drag horizontally to move it or vertically to resize by 8 bars, then release to apply. Escape cancels the drag. The buttons provide the same edits. Invalid structures are rejected. Matrix: filled means active; dot means manual override. Click to invert participation, then click again to return to Auto. Shift-click restores Auto; Alt-click opens Auto / On / Off. MAP shows actual planned clips and their gaps. Arrows and wheel reveal more tracks.", palette.dim);
    append("Repeat stop requested: " + repeatTailName(uiState.options.repeatTail) + ". " + repeatTailEvidence() + " Every repeat keeps the source cycle's trailing stop. Section end requests repeating its complete material until the section ends; complete clips and internal rhythm are preserved.", palette.dim);
    append("Section ON/OFF: OFF keeps its time and ruler clip but copies no music. Remove section deletes that time slot.", palette.dim);
    append("Source tracks: Use selects analysis material. ROLE and WHO have direct selection menus. A: means inferred and M: means manual. Role and participation are separate controls. Energy estimates source material using available event/role features and optional local audio analysis; manual Low / Medium / High / Peak corrections are available.", palette.dim);
    append("Locks: locked sections and tracks are preserved during Regenerate unlocked and A/B preview comparison. Preview alternatives do not write to Live. Review checks source freshness; Build is disabled when the preview is outdated. Refresh preview reads material again.", palette.dim);
    append("Optional transitions are selected independently and apply only to the completed owned run. History records saved runs and ranges; restored records never grant deletion authority without a new ownership check.", palette.dim);
    var roleTracks = selectedTrackId ? [findModelTrack(selectedTrackId)] : [modelTracks()[rowOffset]];
    for (var r = 0; r < roleTracks.length; r++) { if (roleTracks[r]) { append(roleTip(roleTracks[r]), palette.dim); } }
    var section = plannedSection(selected);
    var rows = matrixRows();
    if (section) {
        for (var mr = 0; mr < rows.length; mr++) {
            var cells = rows[mr].cells || [];
            for (var mc = 0; mc < cells.length; mc++) {
                if (String(cells[mc].sectionId) === String(section.id) && cells[mc].reason) {
                    append("'" + rows[mr].name + "' / " + sectionTitle(section) + ": " + cells[mc].reason, palette.dim);
                }
            }
        }
    }
    if (profile) {
        if (profile.attribution) { append("Data attribution: " + profile.attribution, palette.dim); }
        if (profile.license) { append("Data license: " + profile.license + ". Applies to the prior data source, not the original device code.", palette.dim); }
        if (profile.source_url) { append("Prior source: " + profile.source_url, palette.dim); }
        if (profile.prior_bars) {
            var priors = [];
            for (var type in sectionColors) { if (profile.prior_bars[type] !== undefined) { priors.push(sectionName(type) + profile.prior_bars[type]); } }
            append("Quantized prior bars: " + priors.join(", ") + ".", palette.dim);
        }
        if (profile.limits && profile.limits.length) { for (var limit = 0; limit < profile.limits.length; limit++) { append(profile.limits[limit], palette.dim); } }
    }
    append("Cancel stops subsequent writes. Clear run deletes only unchanged clips created by this runtime. Reloaded, moved, renamed or edited clips are retained. The 0.4 UI and engine source are embedded; adjacent JS files are not required.", palette.dim);
    append("Safe config stores validated settings, manual structure, locks, bounded history and source preferences rebound only after a unique metadata match. Live IDs, queues and cleanup manifests are not restored. Restoring config never creates music automatically.", palette.dim);
    append("Independent prototype 0.5.0 targets Windows / Live 12.4.1 / Max 9.1.4. Host loading, audio fidelity, save/reopen and user acceptance require their own test evidence.", palette.dim);
    detailLineCount = lines.length;
    var visibleLines = Math.max(1, Math.floor((height - 45) / 15));
    detailOffset = Math.max(0, Math.min(detailOffset, Math.max(0, lines.length - visibleLines)));
    for (var n = detailOffset; n < Math.min(lines.length, detailOffset + visibleLines); n++) {
        label(lines[n].text, 17, 43 + (n - detailOffset) * 15, lines[n].color, 11, width - 75);
    }
    button("^", width - 44, 39, 22, 20, function () { detailOffset = Math.max(0, detailOffset - visibleLines); mgraphics.redraw(); }, detailOffset > 0);
    button("v", width - 44, 64, 22, 20, function () { detailOffset = Math.min(Math.max(0, lines.length - visibleLines), detailOffset + visibleLines); mgraphics.redraw(); }, detailOffset + visibleLines < lines.length);
    label((detailOffset + 1) + "/" + lines.length, width - 49, 105, palette.dim, 9, 45);
}


function findTarget(x, y) {
    for (var i = targets.length - 1; i >= 0; i--) {
        var t = targets[i];
        if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) { return t; }
    }
    return null;
}


function onidle(x, y) {
    infoPointer={x:x,y:y};
    var target = null;
    for (var i = hoverTargets.length - 1; i >= 0; i--) {
        var t = hoverTargets[i];
        if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) { target = t; break; }
    }
    publishInfo(target);
    var tip = target ? target.tip : "";
    if (tip !== hovered) { hovered = tip; mgraphics.redraw(); }
}

function onidleout() { hovered = "";infoPointer=null;refreshInfo();mgraphics.redraw(); }

// Cycling '74 jsthis documents onwheel(x, y, scrollx, scrolly, modifiers...).

// 0.4 workbench: shared compact and resizable editor rendering. No host access.
var popup = null, editorTask = null, editorHost = this, focusTarget = -1;
var sourceRows = 4;
var energyModes = ["auto", "low", "medium", "high", "peak"];
function dimensions() { return {w: Math.max(960, box.rect[2]-box.rect[0]), h: Math.max(169, box.rect[3]-box.rect[1])}; }
function isExpanded() { return dimensions().h >= 300; }
function editoropen() {
    stopEditorTask();
    if (typeof Task !== "function" || !editorHost.patcher) { return; }
    // Documented Wind.size/visible and Maxobj.presentation_rect. UI-only low-priority Task.
    editorTask = new Task(function () {
        var wind = editorHost.patcher.wind;
        if (!wind || !wind.visible) { stopEditorTask(); return; }
        var size=wind.size, w=Math.max(960,Number(size[0])||1120), h=Math.max(480,Number(size[1])||640);
        if(size[0]<960 || size[1]<480) { wind.size=[w,h]; }
        if(box.rect[2]-box.rect[0]!==w || box.rect[3]-box.rect[1]!==h) {
            box.rect=[0,0,w,h]; box.message("presentation_rect",0,0,w,h); onresize();
        }
    }, editorHost);
    editorTask.interval=250; editorTask.repeat();
}
function stopEditorTask() { if(editorTask) { editorTask.cancel(); editorTask.freepeer(); editorTask=null; } }
function notifydeleted() { cancelSectionDrag(); stopEditorTask(); }
function onresize() { cancelSectionDrag(); popup=null; mgraphics.redraw(); }
function command(selector,args) {
    // Display preference and the runtime's explicit warm-recall Read path are
    // the only gate exceptions; neither can resume an old write/cleanup run.
    if(selector==="setoption"&&args&&args[0]==="viewMode"){
        if(args.length!==2||["guided","advanced"].indexOf(args[1])<0){return;}
        outlet(0,[selector,"viewMode",args[1]]);return;
    }
    if(!canBusiness() && !(selector==="scan" && readEnabled())) { localError=gateMessage(); mgraphics.redraw(); return; }
    if(referenceInputsBlocked()&&["build","referenceanalyze","referenceapply","referenceapplylayers"].indexOf(selector)>=0){localError="Resolve saved reference inputs: select each input again or choose None.";mgraphics.redraw();return;}
    if((["referencestem","referencestemclip","referencestemthreshold","referenceclip"].indexOf(selector)>=0||selector==="setoption"&&args&&args[0]==="referenceTrackId")&&!referenceInputEditable()){localError="Reference inputs are read-only while busy, locked or an owned run exists.";mgraphics.redraw();return;}
    if(selector==="referenceclip"&&(referenceInputIssue("reference")||uiState.reference&&uiState.reference.available===false)){localError="Reselect the reference track or choose None before selecting its clip.";mgraphics.redraw();return;}
    if(args&&(["usetrack","setpolicy","setrole","energy","locktrack","setcell","referencelayer"].indexOf(selector)>=0&&protectedInputId(args[0])||selector==="setoption"&&args[0]==="kickTrackId"&&protectedInputId(args[1]))){localError="Reference input is protected and excluded from source material.";mgraphics.redraw();return;}
    if(selector==="build" && uiState.previewStale) { localError="Preview outdated. Read or Preview again before Build."; mgraphics.redraw(); return; }
    if(selector==="build" && durationBuildBlocked()) { localError=referenceMaterialText("严格母体尚未就绪：先确认母体、解决限制并Apply。","Strict mother is not ready: declare the mother, resolve constraints and Apply.","严格母体未就绪 / Strict mother not ready");mgraphics.redraw();return; }
    outlet(0,[selector].concat(args||[]));
}
function sourceTracks() {
    if(uiState.options.inputMode==="session") { return uiState.sessionPreview && uiState.sessionPreview.tracks || []; }
    return uiState.catalog || modelTracks();
}
function findModelTrack(id) { var ts=sourceTracks();for(var i=0;i<ts.length;i++){if(String(trackId(ts[i]))===String(id)){return ts[i];}}return null; }
function used(t) { var xs=uiState.excludedTrackIds||uiState.options.excludedTrackIds||[];return t.use!==false && xs.map(String).indexOf(String(trackId(t)))<0; }
function locked(kind,id) { var ls=uiState.locks&&uiState.locks[kind]||{};return Array.isArray(ls)?ls.map(String).indexOf(String(id))>=0:!!ls[String(id)]; }
function hasLocks() {
    var locks = uiState.locks || {}, kinds = ["sections", "tracks"];
    for (var i = 0; i < kinds.length; i++) {
        var values = locks[kinds[i]] || {};
        if (Array.isArray(values) ? values.length > 0 : Object.keys(values).some(function (id) { return !!values[id]; })) { return true; }
    }
    return false;
}
function energyFor(t) { return (uiState.options.energyOverrides||{})[String(trackId(t))] || t.manualEnergy || t.energyOverride || "auto"; }
function energyLabel(score) { return Number(score)<0.3?"LOW":Number(score)<0.55?"MEDIUM":Number(score)<0.8?"HIGH":"PEAK"; }
function trackEnergy(t) { if(t.energy){return t.energy;}var ts=modelTracks();for(var i=0;i<ts.length;i++){if(String(trackId(ts[i]))===String(trackId(t))){return ts[i].energy||null;}}return null; }
function estimatedEnergy(t) { var e=trackEnergy(t);return t.energyLabel || e && (e.label || energyLabel(e.score)) || ""; }
function mmss(seconds) { if(seconds===null||typeof seconds==="undefined"||!isFinite(Number(seconds))){return "--:--";}var n=Math.max(0,Math.round(Number(seconds)||0));return Math.floor(n/60)+":"+(n%60<10?"0":"")+(n%60); }
function barRange(start,end) { return isFinite(Number(start))&&isFinite(Number(end))?"bars "+start+" - "+end:"Read to inspect"; }
function reviewData() {
    var r=uiState.review||{},p=uiState.plan||{};
    return {sourceStartBar:r.sourceStartBar,sourceEndBar:r.sourceEndBar,outputStartBar:r.outputStartBar,outputEndBar:r.outputEndBar,
        sourceTracks:r.sourceTracks===undefined?modelTracks().length:r.sourceTracks,clips:r.clips===undefined?(p.copies||[]).length:r.clips,
        rulers:r.rulers===undefined?(p.sections||[]).length:r.rulers,actualSeconds:r.actualSeconds===undefined?Number(p.actualMinutes||0)*60:r.actualSeconds,
        targetSeconds:r.targetSeconds===undefined?Number(uiState.options.minutes||4)*60:r.targetSeconds,conflicts:r.conflicts||[],staleReason:r.staleReason||"Preview outdated. Read or Preview again."};
}
function openMenu(title,values,current,x,y,width,callback,display,infoKey) { cancelSectionDrag(); popup={title:title,values:values,current:current,x:x,y:y,width:width||145,callback:callback,display:display,infoKey:infoKey};mgraphics.redraw(); }
function menuButton(txt,x,y,w,values,current,callback,enabled,tip,display,infoKey,height) {
    height=height||19;
    button("",x,y,w,height,function(){openMenu(tip,values,current,x,y+height+2,w,callback,display,infoKey);},enabled,false,tip,infoKey);
    label(txt,x+6,y+height/2+3.5,enabled===false?palette.faint:palette.ink,10,w-28);
    var glyph=enabled===false?palette.faint:palette.ink,gy=y+height/2;
    line(x+w-19.2,gy-1.8,x+w-15,gy+2.4,glyph,1.5);line(x+w-15,gy+2.4,x+w-10.8,gy-1.8,glyph,1.5);
}
function drawPopup(w,h) {
    if(!popup){return;}var p=popup,rows=Math.max(1,Math.floor((h-12)/21)),cols=Math.ceil(p.values.length/rows),cw=Math.max(115,p.width),totalW=Math.min(w-12,cw*cols),nr=Math.min(rows,p.values.length);
    cw=totalW/cols;var x=Math.max(6,Math.min(p.x,w-totalW-6)),y=Math.max(6,Math.min(p.y,h-nr*21-6));
    fill(x-2,y-2,totalW+4,nr*21+4,palette.line,3);targets=[];hoverTargets=[];
    for(var i=0;i<p.values.length;i++){(function(v,index){var col=Math.floor(index/rows),row=index%rows,txt=p.display?p.display(v):String(v).toUpperCase();
        button((String(v)===String(p.current)?"* ":"  ")+txt,x+col*cw,y+row*21,cw-1,20,function(){popup=null;p.callback(v);mgraphics.redraw();},true,false,p.title+": "+txt,p.infoKey);
    }(p.values[i],i));}
}
function drawActions(w) {
    fill(0,0,w,32,palette.panel);drawProductMark(8,2,28);
    var narrow=w<1080,gap=narrow?6:8;
    label("坏DJ LoopWeaver",44,20,palette.ink,11,narrow?110:128,true);
    var guided=isGuided(),x=narrow?160:184;
    if(guided){
        var guidedW=narrow?68:76,advancedW=narrow?82:90,playW=narrow?78:84;
        fill(x,4,guidedW,24,palette.bg,2);label("Guided",x+8,20,palette.ink,10,guidedW-16);fill(x,28,guidedW,2,palette.teal);x+=guidedW+gap;
        button("Advanced",x,4,advancedW,24,function(){changeViewMode("advanced");},true,false,"Open Advanced workbench with full section and matrix controls","advanced");x+=advancedW+gap;
        button("Play start",x,4,playW,24,function(){command("playfrom",[-1]);},controlsEnabled()&&!!uiState.canPlay,false,"Start playback at the beginning of the generated song");x+=playW+gap;
        button("Stop",x,4,narrow?44:48,24,function(){command("stopplayback");},canBusiness(),false,"Stop Live transport");
    }else{
        var nav=[["Sources","sources",narrow?60:68],["Arrange","arrange",narrow?60:68],["Review","review",narrow?52:60],["Guided","guided",narrow?52:60]];
        for(var i=0;i<nav.length;i++){(function(n){
            button(n[0],x,4,n[2],24,function(){if(n[1]==="guided"){changeViewMode("guided");return;}cancelSectionDrag();mapOpen=false;page=n[1];popup=null;if(page==="review"&&controlsEnabled()&&uiState.plan){command("checkpreview");}mgraphics.redraw();},true,false,n[1]==="guided"?"Open Guided three-step workflow":"Open "+(n[1]==="review"?"Review & Build":n[0])+" page");
            if(page===n[1]&&!mapOpen){fill(x,28,n[2],2,palette.teal);}
        }(nav[i]));x+=nav[i][2]+gap;}
        var readW=narrow?44:52,previewW=narrow?58:68,variantW=narrow?24:28,variantGap=narrow?4:6;
        button("Read",x,4,readW,24,function(){command("scan");},readEnabled(),false,"Read selected source mode without writing clips","read");x+=readW+gap;
        button("Preview",x,4,previewW,24,function(){command("preview");},controlsEnabled()&&!!uiState.model,false,"Calculate a fresh plan without writing clips","preview");x+=previewW+gap;
        button("A",x,4,variantW,24,function(){command("variant",["A"]);},controlsEnabled()&&!!uiState.model,false,"Compare preview A; preserve locks");
        button("B",x+variantW+variantGap,4,variantW,24,function(){command("variant",["B"]);},controlsEnabled()&&!!uiState.model,false,"Compare preview B; preserve locks");
        fill(x+((uiState.variant||"A")==="A"?0:variantW+variantGap),28,variantW,2,palette.teal);
    }
    var editorW=narrow?90:104,helpW=narrow?54:64,clearW=narrow?74:84,mapW=narrow?44:52,buildW=narrow?60:64;
    var right=w-12-(editorW+helpW+clearW+mapW+buildW+4*gap),rx=right;
    if(isExpanded()){
        var arrowW=narrow?24:20,refW=editorW-arrowW-gap;
        button("Reference",rx,4,refW,24,openReference,true,page==="reference"&&!mapOpen,"Open Reference track and analysis workflow","reference");
        button("↗",rx+refW+gap,4,arrowW,24,function(){command("openeditor");},canBusiness(),false,"Open the resizable arrangement editor");
    }else{button("Open Editor",rx,4,editorW,24,function(){command("openeditor");},canBusiness(),false,"Open the resizable arrangement editor","editor");}rx+=editorW+gap;
    button(guided?"Help":"Details",rx,4,helpW,24,function(){cancelSectionDrag();detailsOpen=true;detailOffset=0;mgraphics.redraw();},true,false,guided?"Help for the Guided workflow and current warnings":"Read full status, evidence, warnings and history","help");rx+=helpW+gap;
    var refBusy=referenceWorking(uiState.referenceAnalysis||{});
    button(uiState.busy||refBusy?"Cancel":"Clear run",rx,4,clearW,24,function(){if(refBusy){command("referencecancel");}else{command(uiState.busy?"cancel":"clear");}},refBusy?canBusiness():uiState.busy?canBusiness():controlsEnabled()&&!!uiState.canClear,false,refBusy?"Cancel this reference analysis without changing clips":uiState.busy?"Stop subsequent writes":"Clear unchanged clips from this owned run",uiState.busy||refBusy?"cancel":"clear");rx+=clearW+gap;
    button("MAP",rx,4,mapW,24,openMapEditor,!!uiState.plan,false,"Open MAP of actual planned clip positions in the large editor","map");rx+=mapW+gap;
    var a=uiState.referenceAnalysis||{},unresolved=referenceInputsBlocked();
    button("Build",rx,4,buildW,24,function(){command("build");},controlsEnabled()&&!!uiState.plan&&!uiState.previewStale&&!a.layersNeedApply&&!a.layerIntervalError&&!(a.editing&&a.editing.dirty)&&!referenceEditPending&&!unresolved&&!durationBuildBlocked(),true,durationBuildBlocked()?"Strict mother is not ready: resolve timing constraints and Apply before Build":unresolved?"Resolve saved reference inputs before Build; open Reference Inputs and reselect or choose None":a.layerIntervalError?"Review reference intervals before Build":referenceEditPending?"Wait for reference edit result before Build":a.editing&&a.editing.dirty?"Apply edited reference structure before Build":a.layersNeedApply?"Apply activity mapping changes before Build":uiState.previewStale?"Build unavailable: preview outdated":"Build the reviewed plan after collision checks","build");
    line(0,32,w,32,palette.line);
}
function drawStatus(w,h) {
    fill(0,h-19,w,19,palette.panel);var warn=warnings(),r=reviewData(),hint=!!hovered&&canBusiness()&&!localError&&!uiState.error&&!uiState.previewStale&&!uiState.busy;
    var text=hint?hovered:(localError||uiState.error||(!canBusiness()?gateMessage():uiState.previewStale?r.staleReason:uiState.status||"Ready"));
    var changes=participationReport();
    if(changes&&!hint&&!localError&&!uiState.error&&!uiState.previewStale&&!uiState.busy&&canBusiness()&&String(uiState.status||"").indexOf("Preview:")===0){
        var first=changes.entries[0];text=first.trackName+" "+(first.after?"on":"off")+" in "+first.sectionName;
        var other=changes.entries.filter(function(e){return !e.direct;})[0];
        if(other){text+="; "+other.trackName+" "+(other.after?"on":"off")+" in "+other.sectionName;}
        if(changes.secondaryCount){text+=" / "+changes.secondaryCount+" other change(s)";}
    }
    if(sectionDrag&&sectionDrag.axis){text=sectionDrag.hint;hint=true;}
    if(uiState.busy&&typeof uiState.progress==="number"&&isFinite(uiState.progress)){text+=" / "+Math.round(Math.max(0,Math.min(1,uiState.progress))*100)+"%";}
    else if(uiState.busy&&uiState.progress&&uiState.progress.total){text+=" / "+uiState.progress.done+" of "+uiState.progress.total;}
    if(uiState.plan&&uiState.plan.summary&&uiState.plan.summary.limitedVariation){text+=" / Limited variation";}
    label(text,12,h-6,hint?palette.dim:localError||uiState.error?palette.red:uiState.previewStale?palette.orange:palette.ink,10,w-(changes?450:340));
    var d=referenceDurationData(),durationText=d?referenceDurationSpan(d,true):page==="reference"?"Material preview "+(uiState.plan?mmss(r.actualSeconds):"--:--")+" / "+warn.length+" warning(s)":"Target "+mmss(r.targetSeconds)+" / Result "+(uiState.plan?mmss(r.actualSeconds):"--:--")+"   "+warn.length+" warning(s)";
    label(durationText,w-360,h-6,durationBuildBlocked()||warn.length?palette.orange:palette.dim,10,348,false,"right");
    hit(0,h-19,w,19,"Open status and complete warning details",function(){cancelSectionDrag();detailsOpen=true;detailOffset=0;mgraphics.redraw();});
    if(changes){button("Changes "+changes.total,w-430,h-18,100,17,openParticipationChanges,true,false,"Review participation changes");}
}
function participationReport(){var p=uiState.participationChanges;return uiState.plan&&p&&Number(p.total)>0&&Array.isArray(p.entries)&&p.entries.length?p:null;}
function openParticipationChanges(){if(!participationReport()){return;}cancelSectionDrag();participationOpen=true;participationOffset=0;detailsOpen=false;popup=null;referenceLabelInput=null;focusTarget=-1;mgraphics.redraw();}
function drawParticipationChanges(w,h){
    var report=participationReport();if(!report){participationOpen=false;return;}
    targets=[];hoverTargets=[];fill(5,3,w-10,h-6,palette.panel,5);
    label("LAST PREVIEW / PARTICIPATION CHANGES",17,24,palette.ink,12,w-120,true);
    button("Close",w-75,9,55,21,function(){participationOpen=false;focusTarget=-1;mgraphics.redraw();},true,false,"Close participation changes");
    label(report.total+" changes: "+report.directCount+" direct / "+report.secondaryCount+" other; "+report.onCount+" on / "+report.offCount+" off",17,47,palette.dim,11,w-35);
    var entries=report.entries.slice(0,128);participationRows=Math.max(1,Math.floor((h-128)/62));
    participationOffset=Math.max(0,Math.min(participationOffset,Math.max(0,entries.length-participationRows)));
    var end=Math.min(entries.length,participationOffset+participationRows);
    for(var i=participationOffset;i<end;i++){
        var e=entries[i],y=62+(i-participationOffset)*62;
        fill(14,y,w-28,58,palette.bg,3);
        label(e.direct?"Direct edit":"Other change",24,y+17,e.direct?palette.teal:palette.orange,10,95,true);
        label(e.trackNumber+". "+e.trackName+" / "+e.sectionNumber+". "+e.sectionName,126,y+17,palette.ink,11,w-260,true);
        label((e.before?"ON":"OFF")+" -> "+(e.after?"ON":"OFF"),w-117,y+17,e.after?palette.teal:palette.orange,10,90,true);
        var reason=(e.sourceBlockBefore!==e.sourceBlockAfter?"Source group changed. ":"")+(e.reason||"Participation changed in this preview.");
        var lines=wrapLines(reason,w-160);for(var j=0;j<Math.min(2,lines.length);j++){label(lines[j],126,y+33+j*13,palette.dim,10,w-150);}
        hit(14,y,w-28,58,e.trackName+" / "+e.sectionName+": "+reason,function(){},false);
    }
    var omitted=Math.max(0,Number(report.omitted)||0),note=omitted?omitted+" additional changes not listed; review the full matrix before Build.":"Only actual on/off changes are listed; source clips are unchanged.";
    if(report.addedCells||report.removedCells){note+=" New/removed cells are not counted as on/off changes.";}
    label(note,17,h-42,omitted?palette.orange:palette.dim,10,w-35);
    label((participationOffset+1)+"–"+end+" of "+entries.length+" listed",17,h-18,palette.dim,10,220);
    button("Previous",w-184,h-33,78,22,function(){participationOffset=Math.max(0,participationOffset-participationRows);mgraphics.redraw();},participationOffset>0,false,"Previous participation changes");
    button("Next",w-98,h-33,78,22,function(){participationOffset=Math.min(Math.max(0,entries.length-participationRows),participationOffset+participationRows);mgraphics.redraw();},end<entries.length,false,"Next participation changes");
}
function drawOptions(x,y,w,large) {
    var o=uiState.options,drops=Number(o.drops)||2,topologyLocked=hasLocks(),topologyTip=topologyLocked?"Structure locked. Unlock all tracks and sections before changing Drops or Breaks.":undefined;
    if(referenceStructure()){label(uiState.sections.length+" reference sections",x,y+13,palette.ink,11,w,true);label("8-bar grid / complete source clips",x,y+31,palette.teal,10,w);}
    else{stepper("MINUTES","minutes",Number(o.minutes)||4,3,7,x,y,66);stepper("DROPS","drops",drops,1,4,x+79,y,60,!topologyLocked,topologyTip);stepper("BREAKS","breaks",Number(o.breaks)||0,0,drops,x+152,y,60,!topologyLocked,topologyTip);}
    label("GUIDED",x,y+55,palette.dim,9);drawShapeChoice(x+61,y+42,w-61);
    label("FULLNESS",x,y+80,palette.dim,9);menuButton(String(o.fullness||"auto").toUpperCase(),x+61,y+67,w-61,fullnessModes,o.fullness||"auto",function(v){option("fullness",v);},controlsEnabled(),"Select Fullness",null,"fullness");
    button("Regenerate unlocked",x,y+94,w,19,function(){command("regenerate");},controlsEnabled()&&!!uiState.model,false,"Regenerate unlocked sections and tracks; preserve locks");
    if(large){label("TRANSITIONS",x,y+142,palette.dim,9);drawTransition(x,y+150,w);label("Applied to the completed owned run",x,y+190,palette.faint,9,w);drawPlayback(x,y+211,w);}
}
function drawTransition(x,y,w) { menuButton(String(uiState.transitionMode||"off").toUpperCase(),x,y,w,["off","gentle","build"],uiState.transitionMode||"off",function(v){command("settransition",[v]);},controlsEnabled(),"Select optional transition treatment"); }
function sourceTimingName(value) { return value === "loop-bank" ? "Loop bank" : "Keep timing"; }
function isGuided(){return uiState.options&&uiState.options.viewMode==="guided";}
function changeViewMode(value){if(["guided","advanced"].indexOf(value)<0){return;}cancelSectionDrag();popup=null;detailsOpen=false;mapOpen=false;focusTarget=-1;command("setoption",["viewMode",value]);mgraphics.redraw();}
function drawShapeChoice(x,y,w,height){menuButton(uiState.customStructure?"CUSTOM":shapeName(uiState.options.shape),x,y,w,guidedShapes,uiState.customStructure?"":uiState.options.shape||"classic",function(v){command("guide",[v]);},controlsEnabled()&&!!uiState.model&&!hasLocks(),hasLocks()?"Guided structure locked. Unlock all tracks and sections before replacing the structure.":"Select Guided shape",shapeName,"shape",height);}
function drawKickChoice(x,y,w,height,prefix){var ts=sourceTracks().filter(function(t){return !protectedInputRole(t);}),ids=[0];for(var i=0;i<ts.length;i++){ids.push(trackId(ts[i]));}menuButton((prefix||"")+kickName(),x,y,w,ids,uiState.options.kickTrackId||0,function(v){if(controlsEnabled()&&!hasLocks()&&uiState.model){option("kickTrackId",v);}},controlsEnabled()&&!!uiState.model&&ts.length>0&&!hasLocks(),hasLocks()?"Kick source locked. Unlock all tracks and sections before changing the kick source.":!uiState.model?"Kick source unavailable. Import the Session scene if needed, then Read Arrangement material before selecting the Kick.":"Select explicit kick track",function(id){var t=findModelTrack(id);return t?t.name:"No explicit kick";},"kick",height);}
function drawKickEntry(x,y,w,height){
    height=height||19;var checked=!!uiState.options.kickFromStart,enabled=controlsEnabled();
    button("",x,y,w,height,function(){option("kickFromStart",checked?0:1);},enabled,false,"Include the selected kick from the first section; leave unchecked to wait for the first Drop","kickstart");
    var bx=x+7,by=y+(height-12)/2,border=enabled?palette.border:palette.disabledBorder;
    fill(bx,by,12,12,checked&&enabled?palette.accentFill:palette.bg,1);
    line(bx,by,bx+12,by,border);line(bx,by+12,bx+12,by+12,border);line(bx,by,bx,by+12,border);line(bx+12,by,bx+12,by+12,border);
    if(checked){line(bx+3,by+6,bx+5,by+9,enabled?palette.onAccent:palette.faint,1.5);line(bx+5,by+9,bx+10,by+3,enabled?palette.onAccent:palette.faint,1.5);}
    label("Kick at start",x+26,y+height/2+3.5,enabled?palette.ink:palette.faint,10,w-32);
}
function drawSourceTiming(x,y,w) {
    var value=uiState.options.sourceTiming||"preserve",isLocked=hasLocks(),model=uiState.model;
    var actual=model&&model.effectiveSourceTiming?"Actual result: "+sourceTimingName(model.effectiveSourceTiming)+". "+(model.timingEvidence&&model.timingEvidence.reason||"")+" ":"Read and Preview to check the active timing. ";
    var tip=isLocked?"Source timing locked. Unlock all tracks and sections before changing timing.":"Select source timing. "+actual+"Keep timing preserves original gaps. Loop bank shortens only proven gaps between source groups; internal rhythm and complete clips stay intact.";
    menuButton(sourceTimingName(value),x,y,w,["preserve","loop-bank"],value,function(v){option("sourceTiming",v);},controlsEnabled()&&!isLocked,tip,sourceTimingName);
}
function repeatTailName(value) { return value === "section-end" ? "Section end" : "Every repeat"; }
function repeatTailEvidence() {
    var summary=uiState.plan&&uiState.plan.summary;
    if(summary&&(summary.repeatTail==="preserve"||summary.repeatTail==="section-end")) {
        return "Planned: "+repeatTailName(summary.repeatTail)+". "+(typeof summary.repeatTailReason==="string"?summary.repeatTailReason+" ":"");
    }
    return "Preview to inspect the planned repeat timing. ";
}
function drawRepeatStop(x,y,w) {
    var value=uiState.options.repeatTail==="section-end"?"section-end":"preserve",blocked=hasLocks()||!controlsEnabled();
    var reason=hasLocks()?"Unlock all tracks and sections before changing repeat timing.":!canBusiness()?gateMessage()+".":"Device busy; wait or Cancel before changing repeat timing.";
    var tip=blocked?"Repeat stop unavailable. "+reason:"Select Repeat stop. Requested: "+repeatTailName(value)+". "+repeatTailEvidence()+"Every repeat keeps the source cycle's trailing stop; Section end requests that stop only at the section end. Both preserve complete clips and internal rhythm.";
    menuButton("Repeat stop: "+repeatTailName(value),x,y,w,["preserve","section-end"],value,function(v){if(controlsEnabled()&&!hasLocks()){option("repeatTail",v);}},!blocked,tip,repeatTailName);
}
// MAP is local UI state. Compact instances address only their own embedded editor.
function showmap() { cancelSectionDrag();mapOpen=true;popup=null;detailsOpen=false;focusTarget=-1;mgraphics.redraw(); }
function openMapEditor() {
    if(!uiState.plan){return;}
    if(isExpanded()){showmap();return;}
    if(!canBusiness()){localError=gateMessage();mgraphics.redraw();return;}
    try {
        var editor=editorHost.patcher.getnamed("loopweaver_editor").subpatcher().getnamed("loopweaver_editor_panel");
        if(!editor||typeof editor.message!=="function"){throw new Error("Editor unavailable");}
        editor.message("showmap");command("openeditor");
    } catch(err) { localError="Cannot open MAP: the device editor is unavailable.";mgraphics.redraw(); }
}
function currentCell(id,sectionId) {
    var rows=matrixRows();
    for(var i=0;i<rows.length;i++){if(String(rows[i].trackId)===String(id)){var cells=rows[i].cells||[];for(var j=0;j<cells.length;j++){if(String(cells[j].sectionId)===String(sectionId)){return cells[j];}}}}
    return null;
}
function cellEditReason(id,sectionId) {
    if(protectedInputId(id)){return "Reference input is protected and excluded from source material.";}
    if(!canBusiness()){return gateMessage()+".";}
    if(uiState.busy){return "Device busy; wait or Cancel before editing participation.";}
    if(locked("tracks",id)||locked("sections",sectionId)){return "Locked. Unlock this track and section before editing the cell.";}
    if(!uiState.plan||!currentCell(id,sectionId)){return "Preview again before editing this cell.";}
    return "";
}
function cellInteraction(id,sectionId,name,type,x,y,h,event) {
    if(cellEditReason(id,sectionId)){return;}
    if(event&&event.shift){command("setcell",[id,sectionId,"auto"]);return;}
    if(event&&event.alt){var cell=currentCell(id,sectionId);openMenu("Cell "+name+" / "+type,["auto","on","off"],cell.override===true?"on":cell.override===false?"off":"auto",x,y+h,120,function(v){if(!cellEditReason(id,sectionId)){command("setcell",[id,sectionId,v]);}});return;}
    command("togglecell",[id,sectionId]);
}
function cellTarget(x,y,w,h,row,section,cell) {
    var reason=cellEditReason(row.trackId,section.id),tip=row.name+" / "+sectionLabel(section)+": "+(cell.override===true||cell.override===false?"MANUAL ":"AUTO ")+(cell.on?"ON":"OFF")+". ";
    tip+=(section.enabled===false?"Section OFF retains its time and copies no music. ":"")+(reason||((cell.reason||"")+" Click to invert participation; click again for Auto. Shift-click: Auto. Alt-click: Auto / On / Off."));
    return hit(x,y,w,h,tip,function(event){cellInteraction(row.trackId,section.id,row.name,sectionLabel(section),x,y,h,event);},!reason);
}
function actualSection(index) {
    var section=plannedSection(index);
    return section&&typeof section.start==="number"&&typeof section.end==="number"&&isFinite(section.start)&&isFinite(section.end)&&section.end>section.start?section:null;
}
function drawMap(w,h,large) {
    var x=12,y=34,width=w-24,labelW=large?178:140,gridX=x+labelW,gridW=width-labelW-52,ss=uiState.sections,rs=matrixRows(),view=sectionWindow(),cw=view.count?gridW/view.count:gridW;
    var headerY=y+(large?52:32),rowY=headerY+22,rh=large?28:20;
    if(view.paged){drawSectionPager(gridX,headerY);headerY+=23;rowY+=23;}
    mapVisibleRows=Math.max(1,Math.min(12,Math.floor((h-28-rowY)/rh)));mapRowOffset=Math.max(0,Math.min(mapRowOffset,Math.max(0,rs.length-mapVisibleRows)));
    label("MAP / actual planned clips",x,y+13,palette.ink,large?13:11,w-240,true);
    if(large){label("Each column is a section. Gaps inside each row are real planned silence. Click a cell to toggle; click again for Auto.",x,y+33,palette.dim,10,w-190);}
    button("Close MAP",w-107,y,95,20,function(){mapOpen=false;cancelSectionDrag();popup=null;mgraphics.redraw();},true,false,"Close MAP and return to the previous page");
    label("TRACK / LOCK",x,headerY+14,palette.dim,9,labelW-8);
    var timingMissing=false;
    for(var col=view.start;col<view.end;col++){(function(ci){var sx=gridX+(ci-view.start)*cw,s=ss[ci],name=sectionLabel(s);if(!actualSection(ci)){timingMissing=true;}label((ci+1)+" "+(cw<75&&s.type!=="REFERENCE"?name.substring(0,3):name),sx+3,headerY+14,s.enabled===false?palette.faint:palette.dim,9,cw-6);hit(sx,headerY,cw,20,sectionEvidence(ci),function(){selected=ci;mgraphics.redraw();});}(col));}
    button("^",w-58,headerY,20,18,function(){mapRowOffset=Math.max(0,mapRowOffset-mapVisibleRows);mgraphics.redraw();},mapRowOffset>0,false,"Previous MAP tracks");
    button("v",w-35,headerY,20,18,function(){mapRowOffset=Math.min(Math.max(0,rs.length-mapVisibleRows),mapRowOffset+mapVisibleRows);mgraphics.redraw();},mapRowOffset+mapVisibleRows<rs.length,false,"Next MAP tracks");
    var byTrack={},copies=uiState.plan&&uiState.plan.copies||[];
    for(var cp=0;cp<copies.length;cp++){var copy=copies[cp],key=String(copy.trackId);if(!byTrack[key]){byTrack[key]=[];}if(typeof copy.start==="number"&&typeof copy.end==="number"&&isFinite(copy.start)&&isFinite(copy.end)&&copy.end>copy.start){byTrack[key].push(copy);}}
    for(var r=mapRowOffset;r<Math.min(rs.length,mapRowOffset+mapVisibleRows);r++){(function(row,ri){var yy=rowY+ri*rh,id=row.trackId,isLock=locked("tracks",id);label(row.name,x,yy+rh/2+4,palette.ink,10,labelW-42);button(isLock?"L":"-",gridX-32,yy+1,24,rh-2,function(){if(controlsEnabled()){command("locktrack",[id,locked("tracks",id)?0:1]);}},controlsEnabled()&&!protectedInputId(id),isLock,"Preserve track '"+row.name+"' during regeneration");
        for(var c=view.start;c<view.end;c++){var sec=ss[c],planned=actualSection(c),cell=currentCell(id,sec.id);if(!cell){continue;}var rx=gridX+(c-view.start)*cw;fill(rx+1,yy+1,cw-2,rh-2,palette.off);var t=cellTarget(rx,yy,cw,rh,row,sec,cell);
            if(sec.enabled!==false&&planned&&planned.enabled!==false){var material=byTrack[String(id)]||[];for(var p=0;p<material.length;p++){var clip=material[p],start=Math.max(planned.start,clip.start),end=Math.min(planned.end,clip.end);if(end<=start){continue;}var clipX=rx+2+(start-planned.start)/(planned.end-planned.start)*(cw-4),clipW=(end-start)/(planned.end-planned.start)*(cw-4);fill(clipX,yy+5,clipW,rh-10,palette.teal);hoverTargets.push({x:clipX,y:yy+5,w:clipW,h:rh-10,tip:t.tip+" Planned clip '"+(clip.name||"Untitled")+"': beats "+clip.start+" - "+clip.end+"."});}}
            if(cell.override===true||cell.override===false){fill(rx+cw-5,yy+2,3,3,palette.orange);}
        }
    }(rs[r],r-mapRowOffset));}
    label(rs.length?(mapRowOffset+1)+"-"+Math.min(rs.length,mapRowOffset+mapVisibleRows)+" / "+rs.length:"",w-59,headerY+39,palette.dim,9,48);
    if(!rs.length){label("Preview reveals the track map.",x,rowY+16,palette.dim,11,w-50);}
    if(timingMissing){label("Preview to inspect actual clip timing",gridX,large?y+48:y+29,palette.orange,9,gridW);}
}
function sectionTopology() {
    var sections=uiState.sections||[],planned=uiState.plan&&uiState.plan.sections||[],signature=[];
    for(var i=0;i<sections.length;i++){var s=sections[i];signature.push([s.id,s.type,s.label,s.reference,s.bars,s.enabled!==false]);}
    for(var p=0;p<planned.length;p++){signature.push([planned[p].id,planned[p].label,planned[p].reference,planned[p].start,planned[p].end,planned[p].sourceBlockIndex,planned[p].sourceWindow]);}
    var tracks=modelTracks().map(function(track){return trackId(track);});
    return JSON.stringify([signature,tracks,uiState.options.sourceTiming,uiState.options.repeatTail,uiState.variant,uiState.previewStale,sectionOffset]);
}
function cancelSectionDrag() { sectionDrag=null; }
function dragAllowed() { return controlsEnabled()&&!!uiState.model&&!hasLocks()&&page==="arrange"&&!isGuided()&&!mapOpen&&!detailsOpen&&!popup; }
function dragTip() { return hasLocks()?"Structure locked. Unlock all tracks and sections before dragging.":!canBusiness()?gateMessage()+".":uiState.busy?"Device busy; wait or Cancel before dragging.":"Drag horizontally to move, vertically to resize by 8 bars; release to apply."; }
function validSectionDrag() {
    if(!sectionDrag||!dragAllowed()){return false;}var d=dimensions(),s=uiState.sections[sectionDrag.index];
    return d.w===sectionDrag.width&&d.h===sectionDrag.height&&s&&String(s.id)===String(sectionDrag.id)&&sectionTopology()===sectionDrag.topology;
}
function beginSectionDrag(target,x,y) {
    if(!dragAllowed()){return;}var s=uiState.sections[target.sectionIndex],d=dimensions();if(!s){return;}
    sectionDrag={index:target.sectionIndex,id:s.id,bars:Number(s.bars),x:x,y:y,cw:target.w,width:d.w,height:d.h,topology:sectionTopology(),axis:"",delta:0,valid:true,hint:""};
}
function validOrder(sections) {
    if(referenceStructure(sections)){return sections.length<=64;}
    if(sections.some(function(s){return s.type==="REFERENCE";})){return false;}
    if(!sections.length||sections[0].type!=="INTRO"||sections[sections.length-1].type!=="OUTRO"){return false;}
    for(var i=0;i<sections.length;i++){if((i>0&&sections[i].type==="INTRO")||(i<sections.length-1&&sections[i].type==="OUTRO")||(sections[i].type==="BREAK"&&(!sections[i+1]||sections[i+1].type!=="DROP"))){return false;}}
    return true;
}
function updateSectionDrag(x,y) {
    var d=sectionDrag,dx=x-d.x,dy=y-d.y;if(!d.axis&&Math.max(Math.abs(dx),Math.abs(dy))>=5){d.axis=Math.abs(dx)>=Math.abs(dy)?"move":"resize";}
    d.valid=true;d.delta=0;
    if(d.axis==="move"){
        var ss=uiState.sections,isReference=referenceStructure(ss),to=Math.max(isReference?0:1,Math.min(ss.length-(isReference?1:2),d.index+Math.round(dx/d.cw))),copy=ss.slice(0);
        if(!isReference&&(d.index===0||d.index===ss.length-1)){d.valid=false;d.hint="Intro and Outro stay at the ends. Escape cancels.";return;}
        d.delta=to-d.index;var moved=copy.splice(d.index,1)[0];copy.splice(to,0,moved);d.valid=validOrder(copy);
        d.hint=d.valid?"Release to move section "+(d.index+1)+" to "+(to+1)+". Escape cancels.":"Keep each Break immediately before a Drop. Escape cancels.";
    } else if(d.axis==="resize"){
        d.delta=Math.max(8-d.bars,Math.round(-dy/12)*8);d.hint="Release to resize section "+(d.index+1)+" to "+(d.bars+d.delta)+" bars. Escape cancels.";
        if(referenceStructure()&&uiState.sections.reduce(function(sum,s){return sum+Number(s.bars);},0)+d.delta>4096){d.valid=false;d.hint="Reference structure is limited to 512 eight-bar phrases. Escape cancels.";}
    }
}
function ondrag(x,y,button,mod1,shift,caps,opt,mod2) {
    if(!sectionDrag){return;}
    if(!validSectionDrag()){cancelSectionDrag();mgraphics.redraw();return;}
    updateSectionDrag(x,y);
    if(button===0){var d=sectionDrag;cancelSectionDrag();if(d.valid&&d.delta){command(d.axis,[d.index,d.delta]);}}
    mgraphics.redraw();
}
function drawSectionDrag(x,y,cw,height) {
    if(!sectionDrag||!sectionDrag.axis){return;}var d=sectionDrag,index=d.axis==="move"?d.index+d.delta:d.index,view=sectionWindow(),column=Math.max(0,Math.min(view.count-1,index-view.start)),rx=x+column*cw,c=d.valid?palette.orange:palette.red;
    line(rx+1,y+1,rx+cw-2,y+1,c,2);line(rx+1,y+height-2,rx+cw-2,y+height-2,c,2);line(rx+1,y+1,rx+1,y+height-2,c,2);line(rx+cw-2,y+1,rx+cw-2,y+height-2,c,2);
}
function kickName() { var ts=sourceTracks();for(var i=0;i<ts.length;i++){if(String(trackId(ts[i]))===String(uiState.options.kickTrackId)){return ts[i].name;}}return "No explicit kick"; }
function drawSourceOptions(x,y,w,large) {
    var o=uiState.options,session=o.inputMode==="session",scene=Math.max(0,Math.floor(Number(o.sceneIndex)||0)),sourceLocked=hasLocks(),sourceTip="Source mode locked. Unlock all tracks and sections before changing the source mode or scene.";
    label("SOURCE",x,y+10,palette.dim,9);menuButton(session?"SESSION":"ARRANGEMENT",x+57,y-2,w-57,["arrangement","session"],session?"session":"arrangement",function(v){option("inputMode",v);},controlsEnabled()&&!sourceLocked,sourceLocked?sourceTip:"Select where Read looks for source clips",null,"source");
    label("SCENE",x,y+38,palette.dim,9);button("-",x+57,y+25,20,19,function(){option("sceneIndex",scene-1);},controlsEnabled()&&session&&scene>0&&!sourceLocked,false,sourceLocked?sourceTip:"Previous Session scene");
    label(String(scene+1),x+90,y+39,session?palette.ink:palette.faint,12,70,true);button("+",x+w-21,y+25,21,19,function(){option("sceneIndex",scene+1);},controlsEnabled()&&session&&!sourceLocked,false,sourceLocked?sourceTip:"Next Session scene (shown 1-based)");
    var ts=sourceTracks();label("KICK",x,y+66,palette.dim,9);drawKickChoice(x+57,y+53,w-57);
    drawKickEntry(x,y+80,large?w:120);
    if(large){label("TIMING",x,y+120,palette.dim,9);drawSourceTiming(x+57,y+107,w-57);button("Import scene",x,y+143,w,22,function(){command("importscene");},controlsEnabled()&&session&&!!uiState.sessionPreview&&uiState.sessionPreview.canImport===true,false,"Copy the read Session scene to Arrangement bar 1");button("Analyze audio",x,y+173,w,22,function(){command("analyzeaudio");},controlsEnabled()&&ts.length>0,false,"Analyze local source audio for energy estimates");label("Use selects analysis material",x,y+220,palette.dim,10,w);label("WHO controls participation",x,y+239,palette.dim,10,w);label("Energy estimates source material",x,y+258,palette.dim,10,w);}
    else {drawSourceTiming(x+126,y+80,w-126);}
}
function drawGuidedLoop(x,w,h,large){
    var o=uiState.options,session=o.inputMode==="session",isLocked=hasLocks(),scene=Math.max(0,Math.floor(Number(o.sceneIndex)||0)),ts=modelTracks(),preview=uiState.sessionPreview;
    label("1  YOUR LOOP",x,45,palette.ink,11,w,true);
    menuButton(session?"SESSION":"ARRANGEMENT",x,54,w-88,["arrangement","session"],session?"session":"arrangement",function(v){option("inputMode",v);},controlsEnabled()&&!isLocked,isLocked?"Source mode locked. Unlock all tracks and sections before changing the source mode or scene.":"Select where Read looks for source clips",null,"source",22);
    button("Read loop",x+w-80,54,80,22,function(){command("scan");},readEnabled(),false,"Read the loop for Guided without writing clips","read");
    if(session){
        var row=large?88:84;
        button("-",x,row,22,20,function(){option("sceneIndex",scene-1);},controlsEnabled()&&!isLocked&&scene>0,false,"Previous Session scene");
        label("Scene "+(scene+1),x+30,row+14,palette.dim,10,58);
        button("+",x+88,row,22,20,function(){option("sceneIndex",scene+1);},controlsEnabled()&&!isLocked,false,"Next Session scene (shown 1-based)");
        button("Import scene",x+118,row,w-118,20,function(){command("importscene");},controlsEnabled()&&!!preview&&preview.canImport===true,false,preview&&preview.canImport===true?"Copy the read Session scene to Arrangement bar 1":"Session Import unavailable. Read and review scene conflicts first.");
        label(preview?(preview.clipCount||0)+" scene clip(s); Session stays unchanged":"Read the selected scene first",x,large?128:122,palette.teal,10,w);
        if(!large){label("Import to bar 1 before arranging",x,140,palette.dim,10,w);}
    }else{
        label(ts.length?ts.length+" source track(s) ready":"Read your loop to find source tracks",x,large?98:94,palette.teal,10,w);
        var r=reviewData();label(uiState.model?barRange(r.sourceStartBar,r.sourceEndBar):"Your original clips stay unchanged",x,large?122:116,palette.dim,10,w);
        if(!large){label(o.sourceTiming==="loop-bank"&&uiState.model&&uiState.model.effectiveSourceTiming==="preserve"?"Keep timing used; check Advanced":"Read checks sources; Build writes copies",x,140,palette.dim,10,w);}
    }
    if(large){
        label("Selected material",x,166,palette.dim,10,w);
        var list=session&&preview?preview.tracks||[]:ts,rows=Math.max(1,Math.min(8,Math.floor((h-234)/24)));
        for(var i=0;i<Math.min(list.length,rows);i++){label(list[i].name||"Track "+trackId(list[i]),x,190+i*24,palette.ink,10,w);}
        if(!list.length){label("Read your loop to inspect it here.",x,190,palette.faint,10,w);}
        if(list.length>rows){label("+ "+(list.length-rows)+" more source tracks",x,190+rows*24,palette.dim,10,w);}
        label("Advanced has source timing and analysis.",x,h-43,palette.dim,10,w);
    }
}
function guidedStepper(txt,name,value,min,max,x,y,w,enabled,tip){
    var ok=controlsEnabled()&&enabled!==false,yy=y+17;
    hoverTargets.push({x:x,y:y,w:w,h:39,infoKey:name,enabled:ok});label(txt,x,y+11,palette.dim,9,w);
    fill(x,yy,w,22,palette.panel,2);line(x,yy,x+w,yy,palette.border);line(x,yy+22,x+w,yy+22,palette.border);line(x,yy,x,yy+22,palette.border);line(x+w,yy,x+w,yy+22,palette.border);
    line(x+22,yy,x+22,yy+22,palette.line);line(x+w-22,yy,x+w-22,yy+22,palette.line);
    label("-",x+8,yy+15,ok&&value>min?palette.ink:palette.faint,11);label(value,x+27,yy+15,palette.ink,12,w-54,true);label("+",x+w-15,yy+15,ok&&value<max?palette.ink:palette.faint,11);
    hit(x,yy,22,22,tip||"Decrease "+txt,function(){option(name,value-1);},ok&&value>min,name);
    hit(x+w-22,yy,22,22,tip||"Increase "+txt,function(){option(name,value+1);},ok&&value<max,name);
}
function drawGuidedShape(x,w,h,large){
    var o=uiState.options,locked=hasLocks(),stepY=large?88:79;
    label("2  THE SHAPE",x,45,palette.ink,11,w,true);drawShapeChoice(x,54,w,22);
    var tip=locked?"Structure locked. Unlock all tracks and sections before changing Drops or Breaks.":undefined;
    if(referenceStructure()){label(uiState.sections.length+" reference sections",x,stepY+13,palette.ink,11,w,true);label("8-bar grid / complete source clips",x,stepY+31,palette.teal,10,w);}
    else{var cell=Math.floor((w-20)/3),gap=(w-cell*3)/2;guidedStepper("MINUTES","minutes",Number(o.minutes)||4,3,7,x,stepY,cell);guidedStepper("DROPS","drops",Number(o.drops)||2,1,4,x+cell+gap,stepY,cell,!locked,tip);guidedStepper("BREAKS","breaks",Number(o.breaks)||0,0,Number(o.drops)||2,x+(cell+gap)*2,stepY,cell,!locked,tip);}
    button("Preview",x,large?138:126,w,large?24:22,function(){command("preview");},controlsEnabled()&&!!uiState.model,false,"Calculate a fresh plan without writing clips","preview");
    if(large){
        label(referenceStructure()?"Reference timing and energy applied":uiState.customStructure?"Custom structure edited by hand":"A shape is a starting arrangement",x,196,palette.dim,10,w);
        var r=reviewData();label("Target "+mmss(r.targetSeconds),x,222,palette.ink,12,w);label(uiState.plan?"Preview "+mmss(r.actualSeconds)+" / "+uiState.plan.totalBars+" bars":"Read and Preview to see the result",x,246,palette.teal,10,w);
        var help=wrapLines("Advanced lets you move, resize, add or remove sections, compare A/B and keep decisions locked.",w);
        for(var i=0;i<Math.min(5,help.length);i++){label(help[i],x,286+i*17,palette.dim,10,w);}
    }
}
function drawGuidedWho(x,w,h,large){
    var ts=modelTracks(),rh=large?30:18,rowY=54,kickY=large?h-52:128,editable=controlsEnabled()&&!!uiState.model&&uiState.options.inputMode!=="session";
    guidedRows=large?Math.max(1,Math.min(12,Math.floor((kickY-rowY-26)/rh))):4;
    guidedOffset=Math.max(0,Math.min(guidedOffset,Math.max(0,ts.length-guidedRows)));
    label("3  WHO PLAYS",x,45,palette.ink,11,w-320,true);
    menuButton("Fullness: "+String(uiState.options.fullness||"auto").toUpperCase(),x+w-160,34,160,fullnessModes,uiState.options.fullness||"auto",function(v){option("fullness",v);},controlsEnabled(),"Select Fullness",null,"fullness",18);
    if(ts.length>guidedRows){
        label((guidedOffset+1)+"-"+Math.min(ts.length,guidedOffset+guidedRows)+" / "+ts.length,x+w-300,46,palette.dim,9,76,false,"right");
        button("‹",x+w-220,34,22,18,function(){guidedOffset=Math.max(0,guidedOffset-guidedRows);mgraphics.redraw();},guidedOffset>0,false,"Previous Guided WHO tracks","policy");
        button("›",x+w-194,34,22,18,function(){guidedOffset=Math.min(Math.max(0,ts.length-guidedRows),guidedOffset+guidedRows);mgraphics.redraw();},guidedOffset+guidedRows<ts.length,false,"Next Guided WHO tracks","policy");
    }
    for(var i=guidedOffset;i<Math.min(ts.length,guidedOffset+guidedRows);i++){(function(t,index){
        var yy=rowY+index*rh,id=trackId(t),refOnly=!!protectedInputRole(t),height=large?24:18;
        if(index%2===0){fill(x,yy,w,rh,palette.off);}
        label(t.name||"Track "+id,x+8,yy+(large?17:13),palette.ink,10,w-128);
        menuButton(refOnly?"Excluded":String(policyFor(t)).toUpperCase(),x+w-104,yy+(large?3:0),104,trackPolicyModes,policyFor(t),function(v){command("setpolicy",[id,v]);},editable&&!refOnly,"Participation for '"+t.name+"'",null,"policy",height);
    }(ts[i],i-guidedOffset));}
    if(!ts.length){label(uiState.options.inputMode==="session"?"Import the scene, then Read to choose WHO":"Read your loop to choose who plays",x,rowY+17,palette.dim,10,w);}
    drawKickChoice(x,kickY,w-148,large?22:20,"Kick: ");drawKickEntry(x+w-140,kickY,140,large?22:20);
    if(large){label("Unchecked: Kick waits for the first Drop.",x,kickY-11,palette.dim,10,w);}
}
function drawGuided(w,h,large){
    var width1=Math.max(216,Math.min(280,Math.floor(w*0.224/4)*4)),width2=width1,x1=12,x2=x1+width1+20,x3=x2+width2+20;
    line(x2-10,38,x2-10,h-22,palette.line);line(x3-10,38,x3-10,h-22,palette.line);
    drawGuidedLoop(x1,width1,h,large);drawGuidedShape(x2,width2,h,large);drawGuidedWho(x3,w-x3-12,h,large);
}
function drawGuidedHelp(w,h){
    targets=[];hoverTargets=[];fill(5,3,w-10,h-6,palette.panel,5);label("坏DJ / LOOPWEAVER / GUIDED HELP",17,22,palette.ink,12,w-150,true);button("Close",w-67,9,48,19,function(){detailsOpen=false;mgraphics.redraw();},true,false,"Close Guided Help");
    drawThemeChoice(w);
    menuButton("说明语言 / Language",w-330,9,240,["auto","zh","en","bilingual"],uiState.options.helpLanguage||"auto",function(v){option("helpLanguage",v);},true,"Help language",function(v){return {auto:"Auto",zh:"中文",en:"English",bilingual:"中英双语"}[v];},"language");
    var paragraphs=["1 Your loop: choose Arrangement or a Session scene, then Read. Read inspects your material without creating clips. Import scene copies a read scene to bar 1 only after checking space; your Session stays unchanged.",
        "2 The shape: choose Short, Classic, Long, Groove First or DJ Edit, and a target from 3 to 7 minutes in whole eight-bar phrases. Preview checks the arrangement before you Build. Custom means you edited the structure by hand in Advanced.",
        "3 Who plays: Auto follows the arrangement, Always adds a track, Never leaves it out. Fullness changes the early and connecting sections. Select the Kick yourself; Kick at start includes it from the beginning, and unchecked waits for the first Drop. Locks preserve existing decisions until unlocked in Advanced.",
        "Build copies complete clips after your material. Stop playback and turn off Arrangement Record first. Play start begins only after a completed Build. MAP shows actual planned clip positions and empty intervals; clicking a cell changes participation, then another click returns Auto.",
        "Advanced contains the full source controls, repeat-stop timing, section editing, matrix, locks, A/B comparison and selected-section playback. Both views use the same arrangement and settings. Clear run removes only unchanged clips created by this run; your originals stay untouched."];
    var warn=warnings();for(var i=0;i<warn.length;i++){paragraphs.push("Warning: "+warn[i]);}if(uiState.error||localError){paragraphs.unshift("Current issue: "+(uiState.error||localError));}
    var contextual=infoDetail();paragraphs=[contextual.title,contextual.body].concat(paragraphs);
    var rows=[];for(var p=0;p<paragraphs.length;p++){rows=rows.concat(wrapLines(paragraphs[p],w-75));rows.push("");}detailLineCount=rows.length;var visible=Math.max(1,Math.floor((h-45)/15));detailOffset=Math.max(0,Math.min(detailOffset,Math.max(0,rows.length-visible)));
    for(var n=detailOffset;n<Math.min(rows.length,detailOffset+visible);n++){label(rows[n],17,43+(n-detailOffset)*15,palette.dim,11,w-75);}
    button("^",w-44,39,22,20,function(){detailOffset=Math.max(0,detailOffset-visible);mgraphics.redraw();},detailOffset>0,false,"Previous help lines");button("v",w-44,64,22,20,function(){detailOffset=Math.min(Math.max(0,rows.length-visible),detailOffset+visible);mgraphics.redraw();},detailOffset+visible<rows.length,false,"Next help lines");
}
function drawSources(x,y,w,h,large) {
    var ts=sourceTracks(),session=uiState.options.inputMode==="session",editable=controlsEnabled()&&!!uiState.model&&!session,scopeLocked=!session&&hasLocks();
    sourceRows=large?Math.max(8,Math.min(12,Math.floor((h-64)/29))):4;sourceOffset=Math.max(0,Math.min(sourceOffset,Math.max(0,ts.length-sourceRows)));
    label(sourceSummary(),x,y+11,palette.teal,10,w-(large?224:328));drawRepeatStop(x+w-(large?208:312),y+1,156);var head=y+31,rowY=y+(large?40:36),rh=large?29:20,roleX=x+210,policyX=x+318,energyX=x+418,lockX=x+514;
    label("USE / TRACK",x,head,palette.dim,9,202);label("ROLE",roleX,head,palette.dim,9,96);label("WHO",policyX,head,palette.dim,9,90);label("ENERGY",energyX,head,palette.dim,9,86);label("LOCK",lockX,head,palette.dim,9,45);if(w>=766){label("EVIDENCE",x+570,head,palette.dim,9,w-626);}
    for(var i=sourceOffset;i<Math.min(ts.length,sourceOffset+sourceRows);i++){(function(t,row){var yy=rowY+row*rh,id=trackId(t),refOnly=!!protectedInputRole(t),on=!refOnly&&used(t),isLock=locked("tracks",id),rowEditable=editable&&!refOnly;if(row%2===0){fill(x-2,yy,w-54,rh-1,palette.off);}
        button(on?"x":"",x,yy+1,18,18,function(){command("usetrack",[id,on?0:1]);},controlsEnabled()&&!scopeLocked&&!refOnly,on,refOnly?"Reference track is protected and excluded from source material":scopeLocked?"Source selection locked. Unlock all tracks and sections before changing Use.":"Use '"+t.name+"' as analysis material");label((refOnly?(protectedInputRole(t)==="reference"?"REF":"STEM")+" / ":"")+(t.name||"Track "+id),x+25,yy+14,refOnly?palette.teal:on?palette.ink:palette.faint,10,176);
        menuButton(refOnly?(protectedInputRole(t)==="reference"?"Reference":"Stem"):(manualRole(t)?"M: ":"A: ")+roleName(t.role||t.inferredRole),roleX,yy+1,100,roleCycle,manualRole(t)?t.role:"auto",function(v){selectedTrackId=id;command("setrole",[id,v]);},rowEditable,roleTip(t),roleName,"role");
        menuButton(refOnly?"Excluded":String(policyFor(t)).toUpperCase(),policyX,yy+1,92,trackPolicyModes,policyFor(t),function(v){command("setpolicy",[id,v]);},rowEditable,"Participation for '"+t.name+"'",null,"policy");
        var energy=trackEnergy(t);menuButton(refOnly?"--":energyFor(t)==="auto"?"AUTO"+(estimatedEnergy(t)?": "+String(estimatedEnergy(t)).toUpperCase():""):String(energyFor(t)).toUpperCase(),energyX,yy+1,88,energyModes,energyFor(t),function(v){command("energy",[id,v]);},rowEditable,"Energy for '"+t.name+"'"+(energy&&energy.explanation?". "+energy.explanation:""));
        button(isLock?"LOCK":"Free",lockX,yy+1,46,18,function(){command("locktrack",[id,isLock?0:1]);},rowEditable,isLock,"Preserve track '"+t.name+"' during regeneration");
        if(w>=766){var e=trackEnergy(t);label(t.energyReason||e&&e.explanation||t.roleReason||"Read to inspect material",x+570,yy+14,palette.dim,9,w-626);}
    }(ts[i],i-sourceOffset));}
    if(!ts.length){label("Read the selected source to list tracks here.",x,rowY+18,palette.dim,11,w-60);}
    button("^",x+w-46,y+22,20,18,function(){sourceOffset=Math.max(0,sourceOffset-sourceRows);mgraphics.redraw();},sourceOffset>0,false,"Previous source tracks");button("v",x+w-23,y+22,20,18,function(){sourceOffset=Math.min(Math.max(0,ts.length-sourceRows),sourceOffset+sourceRows);mgraphics.redraw();},sourceOffset+sourceRows<ts.length,false,"Next source tracks");label(ts.length?(sourceOffset+1)+"-"+Math.min(ts.length,sourceOffset+sourceRows)+" / "+ts.length:"",x+w-48,rowY+24,palette.dim,9,48);
    if(!large){button(session?"Import scene":"Analyze audio",x+w-148,y+1,97,19,function(){command(session?"importscene":"analyzeaudio");},controlsEnabled()&&(session?!!uiState.sessionPreview&&uiState.sessionPreview.canImport===true:ts.length>0),false,session?"Copy the read Session scene to Arrangement bar 1":"Analyze local source audio for energy estimates");}
}
function drawSections(x,y,w,large) {
    var ss=uiState.sections,view=sectionWindow(),cw=view.count?w/view.count:w,height=large?58:30;
    if(view.paged&&large){drawSectionPager(x,y);y+=23;}
    if(!ss.length){fill(x,y,w,height,palette.panel,3);label("Read source clips, then Preview a song structure.",x+12,y+21,palette.dim,11,w-24);}
    for(var i=view.start;i<view.end;i++){(function(index){var s=ss[index],p=plannedSection(index)||s,sx=x+cw*(index-view.start),c=s.enabled===false?palette.faint:sectionColors[s.type]||palette.dim,isLock=locked("sections",s.id),name=sectionLabel(s);fill(sx+1,y,cw-3,height,palette.panel,3);fill(sx+1,y,cw-3,index===selected?4:2,c);if(index===selected){line(sx+1,y+height-1,sx+cw-2,y+height-1,palette.teal,1);line(sx+1,y,sx+1,y+height-1,palette.teal,1);line(sx+cw-2,y,sx+cw-2,y+height-1,palette.teal,1);}label(String(index+1),sx+cw-15,y+10,index===selected?palette.teal:palette.faint,9,12);label(cw<58&&s.type!=="REFERENCE"?name.substring(0,3):name,sx+5,y+17,index===selected?palette.ink:palette.dim,large?11:10,cw-9,index===selected);label(s.bars+"b"+(isLock?" L":s.enabled===false?" OFF":""),sx+5,y+29,c,9,cw-9);if(large){var energy=p.energy,score=energy&&isFinite(Number(energy.score))?Number(energy.score):null;label(energy&&energy.label?String(energy.label).toUpperCase():score!==null?energyLabel(score):"",sx+5,y+45,palette.dim,9,cw-9);fill(sx+5,y+50,cw-11,3,palette.off);if(score!==null){fill(sx+5,y+50,(cw-11)*Math.max(0,Math.min(1,score)),3,c);}}var target=hit(sx,y,cw,height,sectionEvidence(index)+" "+dragTip(),function(){selected=index;mgraphics.redraw();});target.sectionIndex=index;}(i));}drawSectionDrag(x,y,cw,height);
    var yy=y+height+5,s=ss[selected],bx=x,topologyLocked=hasLocks(),editEnabled=controlsEnabled()&&!!s&&!topologyLocked,editTip="Structure locked. Unlock all tracks and sections before changing section order or length.";
    button("-8b",bx,yy,35,18,function(){command("resize",[selected,-8]);},editEnabled,false,topologyLocked?editTip:"Shorten selected section by 8 bars");bx+=39;button("+8b",bx,yy,35,18,function(){command("resize",[selected,8]);},editEnabled,false,topologyLocked?editTip:"Lengthen selected section by 8 bars");bx+=39;
    button("<",bx,yy,22,18,function(){command("move",[selected,-1]);},editEnabled&&selected>0,false,topologyLocked?editTip:"Move selected section left");bx+=26;button(">",bx,yy,22,18,function(){command("move",[selected,1]);},editEnabled&&selected<ss.length-1,false,topologyLocked?editTip:"Move selected section right");bx+=26;
    var refMode=referenceStructure(ss);button("Remove",bx,yy,55,18,function(){command("removesection",[selected]);},editEnabled&&(!refMode||ss.length>1),false,topologyLocked?editTip:"Remove selected section");bx+=59;menuButton("+ Section",bx,yy,80,refMode?["REFERENCE"]:addTypes,"",function(v){if(referenceStructure()?(v!=="REFERENCE"||uiState.sections.length>=64):(addTypes.indexOf(v)<0||uiState.sections.length>=15)){return;}command("addsection",[selected,v]);},editEnabled&&ss.length<(refMode?64:15),topologyLocked?editTip:"Insert section after selected",refMode?function(){return "Reference";}:null);bx+=84;
    var selectedLocked=s&&locked("sections",s.id);button(s&&s.enabled===false?"OFF":"ON",bx,yy,36,18,function(){command("togglesection",[selected]);},controlsEnabled()&&!!s&&!selectedLocked,false,selectedLocked?"Section locked. Unlock this section before switching it ON or OFF.":"Toggle section; OFF retains its duration");bx+=40;
    button(s&&locked("sections",s.id)?"Unlock":"Lock",bx,yy,51,18,function(){command("locksection",[s.id,locked("sections",s.id)?0:1]);},controlsEnabled()&&!!s,!!s&&locked("sections",s.id),"Lock selected section during regeneration");if(view.paged&&!large){drawSectionPager(x+w-246,yy);}return yy+25;
}
function drawMatrix(x,y,w,h,large) {
    var ss=uiState.sections,rs=matrixRows(),labelW=large?160:140,gridX=x+labelW,gridW=w-labelW-51,view=sectionWindow(),cw=view.count?gridW/view.count:gridW,rh=large?29:13;
    visibleRows=large?Math.max(8,Math.min(12,Math.floor((h-25)/rh))):3;rowOffset=Math.max(0,Math.min(rowOffset,Math.max(0,rs.length-visibleRows)));
    label("TRACK / LOCK",x,y+10,palette.dim,9,labelW-5);for(var i=view.start;i<view.end;i++){label(String(i+1)+(ss[i].type==="REFERENCE"?" "+sectionLabel(ss[i]):""),gridX+cw*(i-view.start)+3,y+10,palette.dim,9,cw-4);}
    button("^",x+w-46,y,20,18,function(){rowOffset=Math.max(0,rowOffset-visibleRows);mgraphics.redraw();},rowOffset>0,false,"Previous matrix tracks");button("v",x+w-23,y,20,18,function(){rowOffset=Math.min(Math.max(0,rs.length-visibleRows),rowOffset+visibleRows);mgraphics.redraw();},rowOffset+visibleRows<rs.length,false,"Next matrix tracks");
    if(!rs.length){label("Preview reveals the track matrix.",x,y+34,palette.dim,11,w-55);}
    for(var row=rowOffset;row<Math.min(rs.length,rowOffset+visibleRows);row++){(function(r,ri){var yy=y+18+ri*rh,id=r.trackId,isLock=locked("tracks",id);if(ri%2===0){fill(x-2,yy,w-52,rh-1,palette.off);}label(r.name,x,yy+(large?18:11),palette.ink,10,labelW-45);button(isLock?"L":"-",x+labelW-32,yy+1,24,large?22:12,function(){command("locktrack",[id,isLock?0:1]);},controlsEnabled()&&!protectedInputId(id),isLock,"Preserve track '"+r.name+"' during regeneration");
        for(var col=view.start;col<view.end;col++){(function(ci){var cell=null,cells=r.cells||[];for(var k=0;k<cells.length;k++){if(String(cells[k].sectionId)===String(ss[ci].id)){cell=cells[k];break;}}if(!cell){return;}var rx=gridX+(ci-view.start)*cw,cellLocked=isLock||locked("sections",ss[ci].id);fill(rx+1,yy+2,cw-3,rh-5,cell.on?(cellLocked?palette.selected:palette.teal):palette.off,1);if(ci===selected){line(rx,yy+1,rx,yy+rh-2,palette.teal,1);line(rx+cw-1,yy+1,rx+cw-1,yy+rh-2,palette.teal,1);}if(cell.override===true||cell.override===false){fill(rx+cw/2-2.5,yy+rh/2-2.5,5,5,cell.on?palette.bg:palette.orange);}cellTarget(rx,yy,cw,rh,r,ss[ci],cell);}(col));}
    }(rs[row],row-rowOffset));}
    label(rs.length?(rowOffset+1)+"-"+Math.min(rs.length,rowOffset+visibleRows)+" / "+rs.length:"",x+w-49,y+42,palette.dim,9,49);
}
function drawPlayback(x,y,w) { var ok=controlsEnabled()&&!!uiState.canPlay;button("Play start",x,y,71,20,function(){command("playfrom",[-1]);},ok,false,"Start playback at the beginning of the generated song");button("Section",x+76,y,64,20,function(){command("playfrom",[selected]);},ok&&uiState.sections.length>0,false,"Start playback at selected generated section");button("Stop",x+145,y,Math.min(52,w-145),20,function(){command("stopplayback");},canBusiness(),false,"Stop Live transport"); }
function drawReview(x,y,w,h,large) {
    var r=reviewData(),rows=[["SOURCE",barRange(r.sourceStartBar,r.sourceEndBar),r.sourceTracks+" track(s)"],["OUTPUT",barRange(r.outputStartBar,r.outputEndBar),r.clips+" clips + "+r.rulers+" rulers"],["DURATION","Target "+mmss(r.targetSeconds),"Result "+(uiState.plan?mmss(r.actualSeconds):"--:--")]],cw=w/3;
    for(var i=0;i<rows.length;i++){var xx=x+i*cw;label(rows[i][0],xx,y+11,palette.dim,9,cw-15);if(i===2){label(rows[i][1],xx,y+31,palette.dim,10,cw-15);var delta="";if(uiState.plan&&typeof r.actualSeconds==="number"&&typeof r.targetSeconds==="number"&&isFinite(r.actualSeconds)&&isFinite(r.targetSeconds)){var d=Math.round(Number(r.actualSeconds)-Number(r.targetSeconds));delta="  "+(d>=0?"+":"-")+mmss(Math.abs(d));}label(rows[i][2]+delta,xx,y+52,uiState.plan?palette.ink:palette.faint,large?15:13,cw-15,true);}else{label(rows[i][1],xx,y+32,palette.ink,large?14:12,cw-15,true);label(rows[i][2],xx,y+51,palette.teal,10,cw-15);}}
    var yy=y+73;label(uiState.previewStale?r.staleReason:uiState.plan?"Preview ready for collision preflight":"Read and Preview to review an arrangement",x,yy,uiState.previewStale?palette.orange:palette.ink,11,w-20);
    var warn=warnings(),cs=r.conflicts,summary=uiState.plan&&uiState.plan.summary,limited=summary&&summary.limitedVariation;label(cs.length?cs.length+" conflict(s): "+String(cs[0].message||cs[0]):limited?"Limited variation: "+(summary.limitedVariationReason||"source material offers few distinct alternatives"):warn.length?warn.length+" warning(s): "+warn[0]:"No reported conflicts",x,yy+20,cs.length?palette.red:warn.length||limited?palette.orange:palette.dim,10,w-135);
    button("Refresh preview",x+w-116,yy+6,111,20,function(){command("scan");},controlsEnabled(),false,"Refresh preview by reading source material again");
    if(large){drawPlayback(x,yy+37,w);label("RUN HISTORY",x,yy+99,palette.dim,10);var hs=uiState.history||[];for(var j=0;j<Math.min(7,hs.length);j++){var hr=hs[hs.length-1-j],desc=(hr.status||"Recorded")+" / "+(Array.isArray(hr.entries)?hr.entries.length:hr.entries||0)+" clips / "+(hr.cleanupAvailable?"cleanup available":hr.restored?"restored record; revalidate ownership":"no active cleanup");label(desc,x,yy+123+j*23,palette.dim,10,w-20);}if(!hs.length){label("No generated runs recorded.",x,yy+123,palette.faint,10,w-20);}}
}
function drawInspector(x,y,w,h) {
    var s=plannedSection(selected);label("SELECTED SECTION",x,y+11,palette.dim,10,w);if(s){label((selected+1)+" / "+sectionLabel(s),x,y+35,palette.ink,15,w,true);label(s.bars+" bars / "+(s.enabled===false?"OFF":"ON"),x,y+57,palette.teal,11,w);label(locked("sections",s.id)?"Locked: preserves section":"Unlocked",x,y+80,palette.dim,10,w);var ls=wrapLines(sectionEvidence(selected),w);for(var i=0;i<Math.min(8,ls.length);i++){label(ls[i],x,y+108+i*15,palette.dim,10,w);}}else{label("Select a timeline section",x,y+35,palette.faint,11,w);}label("MATRIX",x,y+263,palette.dim,10,w);label("Filled = active",x,y+286,palette.dim,10,w);label("Dot = manual override",x,y+305,palette.dim,10,w);label("Click twice = Auto",x,y+324,palette.dim,10,w);button("Play section",x,y+349,w,22,function(){command("playfrom",[selected]);},controlsEnabled()&&!!uiState.canPlay&&!!s,false,"Start playback at selected generated section");
}
function openReference(){cancelSectionDrag();mapOpen=false;page="reference";referenceTab="analysis";referenceLabelInput=null;popup=null;detailsOpen=false;focusTarget=-1;mgraphics.redraw();}
function referenceEditorSegments(){var a=uiState.referenceAnalysis||{},p=a.preview||{};return Array.isArray(p.segments)?p.segments:[];}
function referenceEditorSignature(){var a=uiState.referenceAnalysis||{},s=a.summary||{},r=uiState.reference||{};return JSON.stringify([r.trackId,a.clipId,s.sourceSha256,s.sourceName,s.jobId,s.instanceId,s.clientTag,s.durationSeconds,s.tempoBpm,referenceEditorSegments().map(function(v){return v?[v.id,v.label,v.startSeconds,v.endSeconds,v.energy]:null;})]);}
function referenceEditorFlags(){var e=(uiState.referenceAnalysis||{}).editing||{};return JSON.stringify([e.dirty,e.manual,e.canEdit,e.canUndo,e.canReset,e.canDiscard,e.appliedManual]);}
function referenceEditorSafe(){return controlsEnabled()&&!hasLocks()&&!uiState.canClear;}
function referenceEditorAllowed(){return referenceEditorSafe()&&!!(((uiState.referenceAnalysis||{}).editing||{}).canEdit)&&!referenceEditPending;}
function reconcileReferenceEditor(previous){
    var ss=referenceEditorSegments(),a=uiState.referenceAnalysis||{},e=a.editing||{},signature=referenceEditorSignature();
    referenceEditSelected=reconcileSectionSelection(previous||[],ss,referenceEditSelected);
    if(referenceLabelInput&&(referenceLabelInput.signature!==signature||!referenceEditorSafe()||!e.canEdit)){referenceLabelInput=null;focusTarget=-1;localError="Reference changed; label entry was cancelled.";}
    if(referenceEditPending&&(referenceEditPending.signature!==signature||referenceEditPending.flags!==referenceEditorFlags()||e.error||uiState.error||!referenceEditorSafe())){referenceEditPending=null;}
}
function referenceEditSend(selector,args,signature,selectionId){
    var e=(uiState.referenceAnalysis||{}).editing||{},allowed=referenceEditorSafe()&&!referenceEditPending;
    if(selector==="referenceeditdiscard"){allowed=controlsEnabled()&&!referenceEditPending&&!!e.canDiscard;}else if(selector==="referenceeditundo"){allowed=allowed&&!!e.canUndo;}else if(selector==="referenceeditreset"){allowed=allowed&&!!e.canReset;}else{allowed=allowed&&!!e.canEdit;}
    var current=referenceEditorSegments()[referenceEditSelected];
    if(!allowed||signature!==referenceEditorSignature()||(typeof selectionId!=="undefined"&&(!current||String(current.id)!==String(selectionId)))){localError="Reference or selection changed, or editing is unavailable. Review the current guide.";mgraphics.redraw();return;}
    referenceEditPending={signature:signature,flags:referenceEditorFlags()};command(selector,args||[]);mgraphics.redraw();
}
function referenceExactTime(value){var n=Number(value);if(!isFinite(n)||n<0){return "--:--.---";}var minutes=Math.floor(n/60),seconds=(n-minutes*60).toFixed(3);if(Number(seconds)>=60){minutes++;seconds="0.000";}return minutes+":"+(Number(seconds)<10?"0":"")+seconds;}
function referenceBoundaryTarget(index,delta){var ss=referenceEditorSegments();if(index<1||index>=ss.length){return null;}var next=Number(ss[index].startSeconds)+delta;if(!isFinite(next)||next<=Number(ss[index-1].startSeconds)||next>=Number(ss[index].endSeconds)){return null;}return next;}
function openReferenceLabel(signature){
    if(!referenceEditorAllowed()||signature!==referenceEditorSignature()){return;}var s=referenceEditorSegments()[referenceEditSelected];if(!s){return;}
    popup=null;cancelSectionDrag();referenceLabelInput={id:String(s.id),index:referenceEditSelected,text:String(s.label),cursor:String(s.label).length,anchor:0,signature:signature,focus:0,error:"",pendingHigh:0};focusTarget=0;mgraphics.redraw();
}
function closeReferenceLabel(){referenceLabelInput=null;focusTarget=-1;mgraphics.redraw();}
function submitReferenceLabel(){
    var input=referenceLabelInput;if(!input){return;}if(!referenceEditorAllowed()||input.signature!==referenceEditorSignature()){closeReferenceLabel();localError="Reference changed; label entry was cancelled.";return;}
    if(!input.text.trim().length||input.text.length>32||/[\x00-\x1f\x7f]/.test(input.text)){input.error="Use 1 to 32 characters without control characters.";mgraphics.redraw();return;}
    var ss=referenceEditorSegments(),index=-1;for(var i=0;i<ss.length;i++){if(String(ss[i].id)===input.id){index=i;break;}}
    if(index<0){closeReferenceLabel();return;}var text=input.text,signature=input.signature;closeReferenceLabel();
    if(text!==String(ss[index].label)){referenceEditSend("referencelabel",[index,text],signature,ss[index].id);}
}
function referenceTextPrevious(text,cursor){var n=Math.max(0,cursor-1);if(n>0&&text.charCodeAt(n)>=56320&&text.charCodeAt(n)<=57343&&text.charCodeAt(n-1)>=55296&&text.charCodeAt(n-1)<=56319){n--;}return n;}
function referenceTextNext(text,cursor){var n=Math.min(text.length,cursor+1);if(cursor<text.length-1&&text.charCodeAt(cursor)>=55296&&text.charCodeAt(cursor)<=56319&&text.charCodeAt(cursor+1)>=56320&&text.charCodeAt(cursor+1)<=57343){n++;}return n;}
function referenceTextInsert(value){var input=referenceLabelInput;if(!input){return;}var start=Math.min(input.cursor,input.anchor),end=Math.max(input.cursor,input.anchor),next=input.text.slice(0,start)+value+input.text.slice(end);if(next.length>32){input.error="Maximum 32 characters; shorten or replace the selection.";return;}input.text=next;input.cursor=start+value.length;input.anchor=input.cursor;input.error="";}
function referenceTextKey(keycode,textcharacter,updown,mod1,shift,caps,opt,mod2){
    var input=referenceLabelInput;if(!input){return 0;}if(updown===0){return 1;}
    if(!referenceEditorAllowed()||input.signature!==referenceEditorSignature()){closeReferenceLabel();localError="Reference changed; label entry was cancelled.";return 1;}
    var code=Number(textcharacter)||0,k=Number(keycode)||0,ctrl=!!mod1||!!mod2;
    if(code===27||(!code&&k===27)){closeReferenceLabel();return 1;}
    if(code===9||(!code&&k===9)){input.focus=(input.focus+(shift?-1:1)+3)%3;focusTarget=input.focus;mgraphics.redraw();return 1;}
    if(code===13||(!code&&k===13)){if(input.focus===2){closeReferenceLabel();}else{submitReferenceLabel();}return 1;}
    if(input.focus!==0){if(code===32||(!code&&k===32)){if(input.focus===2){closeReferenceLabel();}else{submitReferenceLabel();}}return 1;}
    if(ctrl&&(code===1||code===65||code===97||k===65)){input.anchor=0;input.cursor=input.text.length;input.pendingHigh=0;mgraphics.redraw();return 1;}
    if(ctrl){return 1;}
    var left=(!code&&(k===37||k===4097))||code===63234,right=(!code&&(k===39||k===4098))||code===63235;
    var home=(!code&&(k===36||k===4101))||code===63273,endKey=(!code&&(k===35||k===4102))||code===63275;
    if(left||right||home||endKey){var next=home?0:endKey?input.text.length:left?referenceTextPrevious(input.text,input.cursor):referenceTextNext(input.text,input.cursor);if(!shift&&input.cursor!==input.anchor&&(left||right)){next=left?Math.min(input.cursor,input.anchor):Math.max(input.cursor,input.anchor);}input.cursor=next;if(!shift){input.anchor=next;}input.pendingHigh=0;mgraphics.redraw();return 1;}
    if(code===8||code===127||(!code&&(k===8||k===46||k===127))){input.pendingHigh=0;if(input.cursor===input.anchor){if(code===8||k===8){input.anchor=referenceTextPrevious(input.text,input.cursor);}else{input.anchor=referenceTextNext(input.text,input.cursor);}}referenceTextInsert("");mgraphics.redraw();return 1;}
    if(code>=55296&&code<=56319){input.pendingHigh=code;return 1;}
    if(code>=56320&&code<=57343){if(input.pendingHigh){referenceTextInsert(String.fromCharCode(input.pendingHigh,code));input.pendingHigh=0;mgraphics.redraw();}return 1;}
    input.pendingHigh=0;
    if(code>=32&&code<=1114111&&code!==127){var text=code<=65535?String.fromCharCode(code):String.fromCharCode(55296+Math.floor((code-65536)/1024),56320+(code-65536)%1024);referenceTextInsert(text);mgraphics.redraw();}
    return 1;
}
function drawReferenceLabel(w,h){
    var input=referenceLabelInput;if(!input){return;}var width=Math.min(480,w-32),height=182,x=(w-width)/2,y=(h-height)/2;
    fill(x-3,y-3,width+6,height+6,palette.line,4);fill(x,y,width,height,palette.bg,3);targets=[];hoverTargets=[];
    label("EDIT REFERENCE LABEL",x+16,y+25,palette.ink,13,width-32,true);label("Names do not change the music rules.",x+16,y+46,palette.dim,10,width-32);
    var fx=x+16,fy=y+61,fw=width-32;fill(fx,fy,fw,30,palette.panel,2);selectFont(false);mgraphics.set_font_size(12);
    var selectionStart=Math.min(input.cursor,input.anchor),selectionEnd=Math.max(input.cursor,input.anchor),selectionX=mgraphics.text_measure(input.text.slice(0,selectionStart))[0],selectionWidth=mgraphics.text_measure(input.text.slice(selectionStart,selectionEnd))[0];
    if(selectionStart!==selectionEnd){fill(fx+7+selectionX,fy+4,Math.min(fw-14-selectionX,selectionWidth),22,palette.selected,1);}label(input.text,fx+7,fy+20,palette.ink,12,fw-14);
    if(input.focus===0&&input.cursor===input.anchor){var caret=Math.min(fw-14,mgraphics.text_measure(input.text.slice(0,input.cursor))[0]);line(fx+7+caret,fy+5,fx+7+caret,fy+25,palette.teal,1);}
    hit(fx,fy,fw,30,"Type reference label; Ctrl+A selects all",function(){input.focus=0;input.anchor=0;input.cursor=input.text.length;focusTarget=0;mgraphics.redraw();},true);
    label(input.error||input.text.length+" / 32  |  Enter to save, Esc to cancel",x+16,y+111,input.error?palette.orange:palette.dim,10,width-32);
    button("Save label",x+16,y+137,110,25,function(){submitReferenceLabel();},true,true,"Save the typed reference label");
    button("Cancel",x+136,y+137,90,25,function(){closeReferenceLabel();},true,false,"Cancel reference label entry without changes");
}
function drawReferenceStructure(x,cw,h,a){
    var ss=referenceEditorSegments(),e=a.editing||{},summary=a.summary||{},d=referenceDurationData(),signature=referenceEditorSignature(),safe=referenceEditorSafe()&&!referenceEditPending,canEdit=safe&&!!e.canEdit;
    referenceEditSelected=Math.max(0,Math.min(referenceEditSelected,Math.max(0,ss.length-1)));var selectedSegment=ss[referenceEditSelected],ids=ss.map(function(s,i){return i;});
    label("EDIT REFERENCE STRUCTURE",x,85,palette.ink,12,d?cw-200:cw,true);if(d){referenceDurationPolicy(x+cw-190,68,190,d,controlsEnabled()&&!referenceWorking(a));}
    menuButton(selectedSegment?(referenceEditSelected+1)+" / "+selectedSegment.label:"No analyzed segments",x,97,cw-150,ids,referenceEditSelected,function(i){referenceEditSelected=Number(i);popup=null;focusTarget=-1;mgraphics.redraw();},ss.length>0,"Choose a reference segment",function(i){return (Number(i)+1)+" / "+String(ss[i].label);});
    label(ss.length?(referenceEditSelected+1)+" / "+ss.length:"--",x+cw-137,111,palette.dim,10,62);
    button("<",x+cw-64,96,28,21,function(){referenceEditSelected=Math.max(0,referenceEditSelected-1);popup=null;mgraphics.redraw();},referenceEditSelected>0,false,"Select previous reference segment");
    button(">",x+cw-31,96,28,21,function(){referenceEditSelected=Math.min(ss.length-1,referenceEditSelected+1);popup=null;mgraphics.redraw();},referenceEditSelected+1<ss.length,false,"Select next reference segment");
    if(!selectedSegment){label("Analyze a reference before editing its structure.",x,158,palette.dim,11,cw);return;}
    var duration=Number(summary.durationSeconds),barY=132;if(isFinite(duration)&&duration>0){ss.forEach(function(s,i){var sx=x+cw*Number(s.startSeconds)/duration,sw=cw*(Number(s.endSeconds)-Number(s.startSeconds))/duration;if(!isFinite(sx)||!isFinite(sw)||sw<=0){return;}fill(sx,barY,Math.max(1,sw-1),28,i===referenceEditSelected?palette.selected:palette.panel,2);if(sw>28){label(String(s.label),sx+4,barY+18,i===referenceEditSelected?palette.ink:palette.dim,10,sw-8);}var target=hit(sx,barY,sw,28,"Select reference segment "+(i+1)+" / "+s.label,function(){referenceEditSelected=i;popup=null;mgraphics.redraw();},true);target.referenceSegmentId=s.id;});}
    label("Source "+referenceExactTime(selectedSegment.startSeconds)+" - "+referenceExactTime(selectedSegment.endSeconds)+" / "+(Number(selectedSegment.endSeconds)-Number(selectedSegment.startSeconds)).toFixed(3)+" s",x,183,palette.dim,11,cw);
    label("LABEL: "+String(selectedSegment.label),x,214,palette.ink,12,cw-145,true);button("Edit label",x+cw-124,195,124,24,function(){openReferenceLabel(signature);},canEdit,false,"Edit selected reference label; type explicit text");
    var bpm=Number(summary.tempoBpm),beat=isFinite(bpm)&&bpm>0?60/bpm:0;
    function boundaryRow(title,seam,y){var current=seam>0&&seam<ss.length?Number(ss[seam].startSeconds):seam===0?0:duration;label(title+"  "+referenceExactTime(current),x,y+16,palette.dim,11,184);var steps=[[-beat,"-1 beat","earlier by one beat"],[beat,"+1 beat","later by one beat"],[-.1,"-0.1 s","earlier by 0.1 seconds"],[.1,"+0.1 s","later by 0.1 seconds"]],xx=x+190;
        steps.forEach(function(step,i){var value=referenceBoundaryTarget(seam,step[0]),enabled=canEdit&&value!==null&&(i>=2||beat>0),width=i<2?82:72;button(step[1],xx,y,width,23,function(){var target=referenceBoundaryTarget(seam,step[0]);if(target!==null){referenceEditSend("referenceboundary",[seam,target],signature,selectedSegment.id);}},enabled,false,"Move "+title.toLowerCase()+" "+step[2]+(seam===0||seam>=ss.length?"; file endpoint is fixed":""));xx+=width+4;});
    }
    boundaryRow("Start",referenceEditSelected,239);boundaryRow("End",referenceEditSelected+1,279);
    var midpoint=(Number(selectedSegment.startSeconds)+Number(selectedSegment.endSeconds))/2;
    button("Split at midpoint",x,323,146,24,function(){referenceEditSend("referencesplit",[referenceEditSelected,midpoint],signature,selectedSegment.id);},canEdit&&ss.length<64&&midpoint>Number(selectedSegment.startSeconds)&&midpoint<Number(selectedSegment.endSeconds),false,"Split selected reference segment at midpoint; maximum 64 segments; both parts keep its material choices");
    button("Merge next",x+154,323,116,24,function(){referenceEditSend("referencemerge",[referenceEditSelected],signature,selectedSegment.id);},canEdit&&referenceEditSelected+1<ss.length,false,"Merge selected reference segment with next; keep left label and choices, retire right ID");
    label(d?referenceDurationState(d):"Move boundaries in source seconds. File endpoints stay fixed.",x,370,palette.dim,10,cw);
    var status=referenceEditPending?"Waiting for reference edit readback":e.error?String(e.error):e.dirty?"Unapplied guide edits: Apply or discard; material preview unchanged.":e.manual?"Manual reference guide"+(e.appliedManual?" / applied":""):"Automatic analysis guide; edits remain separate from Build.";
    label(d?referenceDurationConstraint(d):status,x,391,e.error||e.dirty||d&&d.policy==="strict"&&d.status!=="ready"?palette.orange:palette.dim,10,cw);if(d){hoverTargets.push({x:x,y:356,w:cw,h:42,tip:status+"\n"+referenceDurationState(d)+"\n"+referenceDurationConstraint(d),infoKey:"duration"});}
    if(h>=560){var data=a.preview||{},rms=data.rmsDb||[],lo=0,hi=-160;for(var r=0;r<rms.length;r++){if(isFinite(Number(rms[r]))){lo=Math.min(lo,Number(rms[r]));hi=Math.max(hi,Number(rms[r]));}}if(hi<=lo){hi=lo+1;}var graphY=430,graphH=h-518;label("REFERENCE LEVEL / selected interval",x,420,palette.dim,9,cw);fill(x,graphY,cw,graphH,palette.panel,2);referenceCurve(rms,data.timeGridSeconds,x+3,graphY+4,cw-6,graphH-8,palette.dim,lo,hi);if(isFinite(duration)&&duration>0){[Number(selectedSegment.startSeconds),Number(selectedSegment.endSeconds)].forEach(function(t){if(isFinite(t)&&t>=0&&t<=duration){line(x+cw*t/duration,graphY,x+cw*t/duration,graphY+graphH,palette.teal,1.3);}});}}
    var by=h-70;button("Undo edit",x,by,98,24,function(){referenceEditSend("referenceeditundo",[],signature);},safe&&!!e.canUndo,false,"Undo the last reference edit");button("Discard draft",x+106,by,110,24,function(){referenceEditSend("referenceeditdiscard",[],signature);},controlsEnabled()&&!referenceEditPending&&!!e.canDiscard,false,"Discard unapplied reference edits and restore the last applied guide");button("Reset analysis",x+224,by,122,24,function(){referenceEditSend("referenceeditreset",[],signature);},safe&&!!e.canReset,false,"Reset reference guide to analysis; may create an unapplied draft");button("Use structure",x+354,by,138,24,function(){command("referenceapply");},safe&&!!a.canApply&&!referenceInputsBlocked(),true,"Apply the reviewed reference structure to the material preview","apply");
    if(d){button(referenceMaterialText("采用为母体","Declare mother","母体 / Adopt"),x+500,by,Math.min(180,cw-500),24,function(){command("referencemother");},controlsEnabled()&&!referenceEditPending&&!!d.canDeclareMother&&!referenceInputsBlocked(),false,"Explicitly adopt the reviewed and edited boundaries as song mother sections; activity points are not automatically song sections","duration");}
}
function referenceMaterialText(zh,en,shortBoth){var language=infoLanguage(uiState.options&&uiState.options.helpLanguage||"auto",uiState.helpLocale).language;return language==="zh"?zh:language==="bilingual"?(shortBoth||zh+" / "+en):en;}
function referenceDurationData(){var d=(uiState.referenceAnalysis||{}).duration;return d&&typeof d==="object"&&!Array.isArray(d)?d:null;}
function durationBuildBlocked(){var d=referenceDurationData();return uiState.durationBlocked===true||!!d&&d.policy==="strict"&&(d.status!=="ready"||d.strictApplied!==true);}
function referenceDurationClock(value){if(typeof value!=="number"||!isFinite(value)||value<0){return "--";}var tenths=Math.round(value*10),minutes=Math.floor(tenths/600),seconds=(tenths%600)/10;return minutes+":"+(seconds<10?"0":"")+seconds.toFixed(1);}
function referenceDurationSpan(d,compact){
    var strict=d.policy==="strict",unverified=strict&&["blocked","needs-mother","needs-analysis"].indexOf(d.status)>=0,actual=unverified?null:d.actualSeconds,delta=unverified?null:d.deltaSeconds;
    if(!strict&&typeof actual!=="number"&&typeof d.legacySeconds==="number"){actual=d.legacySeconds;}
    var target=referenceDurationClock(d.targetSeconds),span=referenceDurationClock(actual),difference=typeof delta==="number"&&isFinite(delta)?(delta>=0?"+":"")+(Math.abs(delta)<.0001?0:delta).toFixed(1)+" s":"--";
    if(compact){return referenceMaterialText("目标 "+target+" / 编排 "+span+" / 差量 "+difference,"Target "+target+" / Span "+span+" / Delta "+difference,"目标/Target "+target+" / Span "+span+" / Δ "+difference);}
    return referenceMaterialText("母体目标 "+target+" · 预览跨度 "+span+" · 差量 "+difference,"Mother target "+target+" · Preview span "+span+" · Delta "+difference,"目标/Target "+target+" · 编排/Span "+span+" · Δ "+difference);
}
function referenceDurationState(d){
    var status={legacy:["整素材优先，可延长","Legacy, may extend"],"needs-mother":["待确认母体","Declare reviewed mother"],"needs-analysis":["先读取并分析","Read and analyze first"],"needs-apply":["待Apply","Apply required"],ready:["严格预览就绪","Strict preview ready"],blocked:["约束阻塞","Blocked by constraints"]}[d.status]||["待检查","Review required"];
    var mother=Number(d.motherCount)||0,activity=Number(d.activityCount)||0;
    var text=referenceMaterialText((mother?"母体 "+mother+" 段":"母体待确认")+" · 活动点 "+activity+" · "+status[0],(mother?mother+" declared mother sections":"Mother not declared")+" · "+activity+" activity regions · "+status[1],(mother?"母体/Mother "+mother:"母体待确认 / Declare mother")+" · 活动/Activity "+activity+" · "+status[0]);
    if(d.policy==="strict"&&d.status==="ready"&&Number(d.adjustmentCount)>0&&typeof d.trailingGapSeconds==="number"&&d.trailingGapSeconds>.0001){text+=referenceMaterialText(" · 尾部留白 "+d.trailingGapSeconds.toFixed(2)+" s"," · Tail gap "+d.trailingGapSeconds.toFixed(2)+" s"," · 留白/Gap "+d.trailingGapSeconds.toFixed(2)+" s");}return text;
}
function referenceDurationAdjustment(d){var report=d.report&&typeof d.report==="object"&&!Array.isArray(d.report)?d.report:d,count=typeof report.adjustmentCount!=="undefined"?report.adjustmentCount:d.adjustmentCount,policy=report.activityPolicy||d.activityPolicy,maximum=typeof report.maximumActivityShiftSeconds!=="undefined"?report.maximumActivityShiftSeconds:typeof d.maximumActivityShiftSeconds!=="undefined"?d.maximumActivityShiftSeconds:typeof report.maxEntryShiftSeconds!=="undefined"?report.maxEntryShiftSeconds:d.maxEntryShiftSeconds;if(d.policy!=="strict"||d.status!=="ready"||policy!=="controlled"||typeof count!=="number"||!isFinite(count)||count<=0){return "";}var moved=Math.floor(count),absolute=typeof maximum==="number"&&isFinite(maximum)?Math.abs(maximum):null,shift=absolute===null?"--":absolute>0&&absolute<.01?String(Number(absolute.toPrecision(2))):absolute.toFixed(2);return referenceMaterialText(moved+" 处声部时序调整，最大 ±"+shift+" s；Apply前检查。",moved+" voice timing adjustments; max ±"+shift+" s; review before Apply.",moved+" 处声部时序调整 / Voice timing adjustments · max ±"+shift+" s · Apply前检查");}
function referenceDurationConstraint(d){var c=d.constraints&&d.constraints[0];if(c){return String(c.reason||c.code||"")+(c.action?" → "+String(c.action):"");}var moved=referenceDurationAdjustment(d);if(moved){return moved;}if(d.policy==="strict"&&typeof d.trailingGapSeconds==="number"&&d.trailingGapSeconds>.0001){return referenceMaterialText("末尾留白 "+d.trailingGapSeconds.toFixed(1)+" s；编排跨度不是渲染音频时长。","Trailing gap "+d.trailingGapSeconds.toFixed(1)+" s; timeline span is not rendered audio duration.","末尾留白/Trailing gap "+d.trailingGapSeconds.toFixed(1)+" s");}if(!(Number(d.motherCount)>0)||d.status==="needs-mother"){return referenceMaterialText("活动变化点不是已确认的歌曲段落；先审查并明确采用母体。","Activity changes are not confirmed song sections; review and explicitly adopt the mother.","活动点 ≠ 歌曲段落 / Activity ≠ song sections");}if(d.status==="needs-analysis"){return referenceMaterialText("母体意图已保留；先Read并分析，再Apply。","Mother intent is retained; Read and analyze, then Apply.","母体已保留 / Read + Analyze + Apply");}if(d.status==="needs-apply"){return referenceMaterialText("母体与完整素材须Apply到预览后再Build。","Apply the mother and whole material to the preview before Build.","先Apply再Build / Apply before Build");}if(d.policy==="strict"){return referenceMaterialText("完整Clip符合已确认的母体边界；生成前仍核对来源与目标。","Complete Clips fit the declared mother; source and destination checks still apply before Build.","完整Clip符合母体 / Whole Clips fit mother");}return referenceMaterialText("整素材优先可延长；差量仍须检查，不等于严格复刻。","Legacy may extend; review the difference rather than treating it as a strict match.","允许延长 / Extension must be reviewed");}
function referenceDurationPolicy(x,y,w,d,enabled){menuButton(referenceMaterialText(d.policy==="strict"?"严格母体":"整素材优先",d.policy==="strict"?"Strict mother":"Legacy, may extend",d.policy==="strict"?"严格母体 / Strict":"整素材优先 / Legacy"),x,y,w,["legacy","strict"],d.policy==="strict"?"strict":"legacy",function(value){command("referencepolicy",[value]);},enabled&&!!d.canSelectPolicy,"Choose reference timing policy",function(value){return referenceMaterialText(value==="strict"?"严格母体时长":"整素材优先，允许延长",value==="strict"?"Strict mother duration":"Legacy whole clips, may extend",value==="strict"?"严格母体 / Strict mother":"整素材优先 / May extend");},"duration");}
function drawReferenceDuration(x,cw,y,d){
    var blocked=d.policy==="strict"&&d.status!=="ready",reason=referenceDurationConstraint(d);label(referenceDurationSpan(d,false),x,y,blocked?palette.orange:palette.ink,10,cw);
    label(referenceDurationState(d),x,y+17,blocked?palette.orange:palette.dim,10,cw);
    label(reason,x,y+34,blocked?palette.orange:palette.dim,9,cw);hoverTargets.push({x:x,y:y-12,w:cw,h:49,tip:referenceDurationSpan(d,false)+"\n"+referenceDurationState(d)+"\n"+reason,infoKey:"duration"});
}
function referenceActivityLabel(id,kind){if(id==="source-clips"){return referenceMaterialText("完整素材选段","Whole source clips","完整素材 / Whole clips");}if(/^template-[a-z][a-z0-9_-]{0,31}$/.test(id)){var sources=(uiState.referenceAnalysis||{}).templateSources||[],source=sources.filter(function(s){return "template-"+s.id===id;})[0];return source?source.name:"Source clip / saved";}var name={none:"Normal Auto",harmonic:"Harmonic",percussive:"Percussive","low-frequency":"Low frequency",drums:"Drums",bass:"Bass",vocals:"Vocals",other:"Other"}[id]||String(id);if(id==="none"){return name;}return name+(kind==="provided-stem"?" / provided stem":kind==="source-template-estimate"?" / source match":kind==="separated-stem-estimate"?" / separated estimate":kind==="component-estimate"?" / estimate":" / saved");}
function drawReferenceLayers(x,cw,h,a,edit){
    var rows=a.layerMappings||[],summary=a.activitySummary||{},streams=summary.activities||[],ids=["none"],kinds={};streams.forEach(function(s){ids.push(s.id);kinds[s.id]=s.kind;});
    var d=referenceDurationData(),buttonY=h-71,rowY=188,rowH=46,footerY=d?buttonY-66:buttonY-12;referenceLayerRows=Math.max(1,Math.floor(((d?footerY:buttonY)-16-rowY)/rowH));referenceLayerOffset=Math.max(0,Math.min(referenceLayerOffset,Math.max(0,rows.length-referenceLayerRows)));
    label("FOLLOW REFERENCE ACTIVITY",x,85,palette.ink,12,cw-220,true);label(rows.length?(referenceLayerOffset+1)+"-"+Math.min(rows.length,referenceLayerOffset+referenceLayerRows)+" / "+rows.length:"No material",x+cw-205,84,palette.dim,10,125);
    button("^",x+cw-58,68,26,20,function(){referenceLayerOffset=Math.max(0,referenceLayerOffset-referenceLayerRows);popup=null;mgraphics.redraw();},referenceLayerOffset>0,false,"Show earlier material mappings");
    button("v",x+cw-28,68,26,20,function(){referenceLayerOffset=Math.min(Math.max(0,rows.length-referenceLayerRows),referenceLayerOffset+referenceLayerRows);popup=null;mgraphics.redraw();},referenceLayerOffset+referenceLayerRows<rows.length,false,"Show later material mappings");
    var hasProfile=!!(a.summary&&a.summary.hasProfile),message=a.layerIntervalError?"Saved intervals do not fit this file. Use the reviewed structure to replace them.":!hasProfile?"Analyze to edit. Saved decisions remain in the current preview.":"Threshold = fraction of this activity's peak, not detection confidence.";
    label(message,x,113,a.layerIntervalError?palette.orange:palette.dim,10,cw);
    label("Manual cells, Always/Never and locks take priority.",x,135,palette.dim,10,cw);
    var nameW=Math.floor(cw*.28),streamW=Math.floor(cw*.38),thresholdW=90,sx=x+nameW+8,tx=sx+streamW+8,ax=tx+thresholdW+8;
    label("MATERIAL",x,172,palette.dim,9,nameW);label("FOLLOW",sx,172,palette.dim,9,streamW);label("THRESHOLD",tx,172,palette.dim,9,thresholdW);label("REFERENCE AUTO",ax,172,palette.dim,9,x+cw-ax);
    rows.slice(referenceLayerOffset,referenceLayerOffset+referenceLayerRows).forEach(function(row,index){var y=rowY+index*rowH,streamId=String(row.activityId||"none"),threshold=typeof row.threshold==="number"?row.threshold:.5,enabled=edit&&(hasProfile||streamId==="source-clips")&&!protectedInputId(row.trackId);
        fill(x-3,y-2,cw+3,rowH-3,row.draft?palette.off:palette.panel,3);label(String(row.name),x+3,y+17,row.draft?palette.orange:palette.ink,10,nameW-7);
        hoverTargets.push({x:x,y:y,w:nameW,h:rowH-3,tip:"Material: "+String(row.name),layerTrackId:row.trackId});
        var sourceClips=streamId==="source-clips",values=!hasProfile&&sourceClips?["none","source-clips"]:ids.slice();if(hasProfile&&(row.materialAvailable||sourceClips)){values.push("source-clips");}
        var face=referenceActivityLabel(streamId,kinds[streamId]||row.kind);if(sourceClips&&!row.available){face+=referenceMaterialText("（待应用）"," (pending)"," (pending)");}else if(hasProfile&&!row.available&&streamId!=="none"){face+=" (missing)";}
        menuButton(face,sx,y+3,streamW,values,streamId,function(id){command("referencelayer",[row.trackId,id,threshold]);},enabled,"Follow reference activity for "+row.name,function(id){return referenceActivityLabel(id,kinds[id]);},row.materialAvailable||sourceClips?"sourceclips":undefined);
        menuButton(streamId==="none"?"--":Math.round(threshold*100)+"% peak",tx,y+3,thresholdW,[0,.1,.25,.5,.75,.9,1],threshold,function(value){command("referencelayer",[row.trackId,streamId,value]);},enabled&&hasProfile&&streamId!=="none"&&row.available&&!protectedInputId(row.trackId),"Activity threshold for "+row.name,function(value){return Math.round(value*100)+"% peak";});
        label(streamId==="none"?"Normal Auto":hasProfile?(row.activeSections||0)+" / "+(row.totalSections||0)+" on":"Saved decisions",ax,y+16,row.draft?palette.orange:palette.teal,9,x+cw-ax);
        label(sourceClips?(!hasProfile||!row.available?referenceMaterialText("重新分析后应用","Analyze, then Apply","分析后应用 / Analyze + Apply"):row.draft?referenceMaterialText("待应用选择","Apply selection","待应用 / Apply"):row.autoSections?referenceMaterialText(String(row.autoSections)+" 段不确定 → Auto",String(row.autoSections)+" uncertain -> Auto",String(row.autoSections)+" → Auto"):referenceMaterialText("完整Clip；覆盖优先","Whole clips; overrides win","完整Clip / Overrides win")):streamId==="none"?"No following":!hasProfile?"Analyze to edit":row.autoSections?String(row.autoSections)+" uncertain -> Auto":row.available?"Before overrides":"Choose activity",ax,y+32,row.autoSections?palette.orange:row.available?palette.dim:palette.orange,8,x+cw-ax);
    });
    if(!rows.length){label("Read your source materials to map their activity.",x,rowY+22,palette.dim,11,cw);}
    var timing=a.appliedTiming;if(d){drawReferenceDuration(x,cw,footerY,d);}else if(timing&&timing.complete&&typeof timing.idealTargetDurationSeconds==="number"&&typeof timing.targetDurationSeconds==="number"&&typeof timing.durationDeltaSeconds==="number"){label("Target "+mmss(timing.idealTargetDurationSeconds)+" -> current preview "+mmss(timing.targetDurationSeconds)+" ("+(timing.durationDeltaSeconds>=0?"+":"")+timing.durationDeltaSeconds.toFixed(1)+" s)",x,buttonY-12,palette.orange,9,cw);}
    button("Apply layers",x,buttonY,112,23,function(){command("referenceapplylayers");},edit&&!!a.canApplyLayers&&!referenceInputsBlocked(),true,"Apply only activity mappings; keep edited section order and lengths","apply");
    button("Use structure",x+120,buttonY,122,23,function(){command("referenceapply");},edit&&!!a.canApply&&!referenceInputsBlocked(),false,"Apply the reviewed reference structure to the material preview","apply");
    button("Suggest",x+250,buttonY,84,23,function(){command("referencelayersuggest");},edit&&hasProfile,false,"Suggest activity mappings from source roles for review");
    button("Discard draft",x+342,buttonY,116,23,function(){command("referencelayerdiscard");},controlsEnabled()&&!!a.layersDirty,false,"Discard unapplied activity mappings without changing the preview");
    if(d){referenceDurationPolicy(x+cw-190,buttonY,190,d,controlsEnabled()&&!referenceWorking(a));}
    var mapped=rows.filter(function(r){return r.activityId!=="none";}).length;
    label(a.layersDirty?"Unapplied changes. Apply layers or discard the draft.":mapped>32?"At most32 materials can follow activity. Set extra rows to Normal Auto.":mapped?mapped+" material(s) follow reference activity; complete clips remain required.":"No activity mappings selected. Normal source Auto rules remain.",x,h-37,a.layersDirty||mapped>32?palette.orange:palette.dim,10,cw);
}
function referenceWorking(a){return ["connecting","posting","queued","running","cancelling"].indexOf(a.status)>=0||!!a.pending;}
function referenceCurve(values,grid,x,y,w,h,color,low,high){
    if(!values||!grid||grid.length!==values.length+1||!values.length){return;}var duration=Number(grid[grid.length-1]);if(!isFinite(duration)||duration<=0){return;}
    var stride=Math.max(1,Math.ceil(values.length/512)),previous=null;
    for(var i=0;i<values.length;i+=stride){var end=Math.min(values.length,i+stride),sum=0,count=0;for(var j=i;j<end;j++){var value=Number(values[j]);if(isFinite(value)){sum+=value;count++;}}if(!count){previous=null;continue;}
        var t=(Number(grid[i])+Number(grid[end]))/2,v=sum/count,px=x+w*t/duration,py=y+h*(1-Math.max(0,Math.min(1,(v-low)/Math.max(0.000001,high-low))));if(previous){line(previous[0],previous[1],px,py,color,1.3);}previous=[px,py];}
}
function drawReferenceInputs(x,cw,h,a){
    var editable=referenceInputEditable(),tracks=uiState.referenceTracks||[],names={},unresolved=uiState.referenceInputsUnresolved||[];
    tracks.forEach(function(t){names[String(t.id)]=(Number(t.index)+1)+" / "+String(t.name);});
    label("PROVIDED STEM INPUTS",x,85,palette.ink,12,cw-200,true);
    label(unresolved.length?unresolved.length+" input(s) need attention":"Optional / read-only audio",x+cw-196,85,unresolved.length?palette.orange:palette.teal,10,196);
    label("Use existing stems; this is not automatic separation.",x,111,palette.dim,10,cw);
    label("Use full-length files aligned to the reference; clip offsets / Warp are ignored.",x,130,palette.orange,10,cw);
    var trackX=x+68,trackW=Math.floor((cw-80)/2),clipX=trackX+trackW+12,clipW=x+cw-clipX;
    label("STEM",x,154,palette.dim,9,64);label("AUDIO TRACK",trackX,154,palette.dim,9,trackW);label("ORIGINAL FILE / CLIP",clipX,154,palette.dim,9,clipW);
    referenceStemLabels.forEach(function(role,index){
        var row=referenceStem(role),issue=referenceInputIssue(role),y=167+index*52,ids=referenceTrackChoices(role),clips=row.clips||[],clipIds=clips.map(function(c){return Number(c.id);}),clipNames={},selected=Number(row.clipId)||0,configured=!!row.configured||Number(row.trackId)>0||!!issue;
        clips.forEach(function(c){clipNames[String(c.id)]=String(c.name)+" / #"+c.id;});
        fill(x-3,y-4,cw+3,49,palette.panel,3);label(role.charAt(0).toUpperCase()+role.slice(1),x+3,y+14,issue?palette.orange:palette.ink,10,61,true);
        var face=Number(row.trackId)>0?(names[String(row.trackId)]||String(row.name||"Unavailable")):configured?String(row.name||issue&&issue.name||"Unresolved input"):"None";
        menuButton(face,trackX,y,trackW,ids,Number(row.trackId)||0,function(id){command("referencestem",[role,id]);},editable,"Choose "+role+" input track",function(id){return Number(id)===0?"None":names[String(id)]||String(id);});
        menuButton(clipNames[String(selected)]||(configured?(clips.length?"Choose a clip":"No available clip"):"No stem selected"),clipX,y,clipW,clipIds,selected,function(id){command("referencestemclip",[role,id]);},editable&&row.available!==false&&Number(row.trackId)>0&&clips.length>0&&!issue,"Choose "+role+" input clip",function(id){return clipNames[String(id)]||String(id);});
        var message=issue?String(issue.reason||row.reason||"Saved input needs reselection")+"; reselect track or None.":row.unresolved?String(row.reason||"Saved input needs reselection")+"; reselect track or None.":!configured?"Optional: no provided stem.":row.available===false?"Input unavailable: select again or None.":selected?"Protected input / original file / #"+selected:"Select one clip explicitly before Analyze.";
        label(message,trackX,y+37,issue||row.unresolved||configured&&!selected?palette.orange:palette.dim,9,cw-68);
        hoverTargets.push({x:trackX,y:y+23,w:cw-68,h:20,tip:role+" input: "+message+(issue&&issue.name?" Saved name: "+issue.name:"")});
    });
    var raw=Number((a.options||{}).stemTopDb),threshold=isFinite(raw)&&raw>0&&raw<=120?raw:60,ty=384;
    label("STEM SILENCE FLOOR",x,ty+14,palette.dim,9,152);
    button("-",x+158,ty,25,21,function(){command("referencestemthreshold",[Math.max(1,threshold-5)]);},editable&&threshold>1,false,"Decrease stem silence threshold by 5 dB; detect fewer quiet parts");
    menuButton(threshold+" dB",x+188,ty,92,[20,40,60,80,120],threshold,function(db){command("referencestemthreshold",[db]);},editable,"Choose stem silence threshold",function(db){return db+" dB";});
    button("+",x+285,ty,25,21,function(){command("referencestemthreshold",[Math.min(120,threshold+5)]);},editable&&threshold<120,false,"Increase stem silence threshold by 5 dB; include quieter audio");
    label("Below each stem's peak RMS; higher includes quieter audio.",x,424,palette.dim,9,cw);
    var mainIssue=referenceInputIssue("reference"),message=unresolved.length?"Reselect unresolved inputs or choose None before Analyze, Apply or Build.":!editable?"Input changes require an idle device, no locks and no owned run.":"Analyze reads whole files. Layers maps their activity to your own materials.";
    label(message,x,h-37,unresolved.length?palette.orange:palette.dim,10,cw);
    if(mainIssue){hoverTargets.push({x:x,y:67,w:cw,h:26,tip:"Reference input: "+String(mainIssue.name)+" / "+String(mainIssue.reason)+". Reselect the reference track on the left or choose None."});}
}
function drawReference(w,h){
    var a=uiState.referenceAnalysis||{},summary=a.summary||{},prefs=a.options||{},ref=uiState.reference,tracks=uiState.referenceTracks||[],data=a.preview||{},busyRef=referenceWorking(a),ok=controlsEnabled(),edit=ok&&!busyRef&&!hasLocks()&&!uiState.canClear;
    var left=240,x=left+38,cw=w-x-16,ids=referenceTrackChoices("reference"),names={"0":"None"};tracks.forEach(function(t){if(isFinite(Number(t.id))&&Number(t.id)>0){names[String(t.id)]=String(t.name);}});
    label("REFERENCE / arrangement guide",12,51,palette.ink,13,w-530,true);button("Back",w-108,35,92,21,function(){page="sources";popup=null;mgraphics.redraw();},true,false,"Return to the workbench without changing the plan");
    button("Inputs",w-510,35,78,21,function(){referenceTab="inputs";popup=null;mgraphics.redraw();},true,referenceTab==="inputs","Choose supplied reference stem inputs");
    button("Analysis",w-426,35,90,21,function(){referenceTab="analysis";popup=null;mgraphics.redraw();},true,referenceTab==="analysis","Review reference analysis");
    button("Layers",w-330,35,86,21,function(){referenceTab="layers";popup=null;mgraphics.redraw();},!!summary.hasProfile||(a.layerMappings||[]).length>0,referenceTab==="layers","Review reference activity mappings");
    button("Structure",w-238,35,108,21,function(){referenceTab="structure";popup=null;mgraphics.redraw();},!!summary.hasProfile||referenceEditorSegments().length>0,referenceTab==="structure","Edit reference structure");
    line(left+24,65,left+24,h-29,palette.line);label("REFERENCE TRACK",12,85,palette.dim,10,left);
    menuButton(ref?ref.name:"None",12,95,left,ids,Number(uiState.options.referenceTrackId)||0,function(id){command("setoption",["referenceTrackId",id]);},edit,"Choose a protected reference track",function(id){return names[String(id)]||String(id);});
    button("Read tracks",12,123,112,21,function(){command("referencerefresh");},ok&&!busyRef,false,"Refresh reference choices without writing clips");button("Use first track",132,123,left-120,21,function(){command("referencefirst");},edit,false,"Explicitly use the first track only when it has one unmuted audio clip; protect it from generation","reference");
    var mainIssue=referenceInputIssue("reference"),refStatus=mainIssue?String(mainIssue.reason)+"; reselect or None":ref?(ref.available===false?"Reference unavailable: select again":"Protected: excluded from materials"):(tracks.length?"Choose an audio track as reference":"Read tracks to choose a reference");
    label(refStatus,12,164,mainIssue||ref&&ref.available===false?palette.red:palette.teal,10,left);if(mainIssue){hoverTargets.push({x:12,y:149,w:left,h:22,tip:"Reference input: "+String(mainIssue.name)+" / "+refStatus});}
    var clips=ref&&ref.clips||[],clipIds=clips.map(function(c){return Number(c.id);}),clipNames={};clips.forEach(function(c){clipNames[String(c.id)]=String(c.name);});var chosen=Number(a.clipId)||(clipIds.length===1?clipIds[0]:0);
    var refAvailable=!mainIssue&&(!ref||ref.available!==false);label("AUDIO CLIP",12,190,palette.dim,10,left);menuButton(!refAvailable?"Reselect reference track":clipNames[String(chosen)]||(clips.length?"Choose a clip":"No audio clip"),12,200,left,clipIds,chosen,function(id){command("referenceclip",[id]);},edit&&clips.length>0&&refAvailable,"Choose the reference audio clip",function(id){return clipNames[String(id)]||String(id);});
    var groups=Math.max(1,Math.min(16,Number(prefs.groups)||5));label("DETAIL / REPEATED GROUPS",12,245,palette.dim,10,left);button("-",12,254,30,21,function(){command("referencegroups",[groups-1]);},ok&&!busyRef&&groups>1,false,"Use fewer repeated sound groups");label(String(groups),53,270,palette.ink,12,36,true);button("+",89,254,30,21,function(){command("referencegroups",[groups+1]);},ok&&!busyRef&&groups<16,false,"Use more repeated sound groups");
    var tempo=Number(prefs.bpm)||Number(summary.tempoBpm)||0;label("BPM: "+(Number(prefs.bpm)>0?String(Math.round(prefs.bpm*10)/10):"Auto"+(tempo?" ("+Math.round(tempo*10)/10+")":"")),12,304,palette.ink,11,left);
    button("-",176,289,25,20,function(e){var step=e&&e.alt ? 0.1 : e&&e.shift ? 10 : 1;command("referencebpm",[Math.max(.1,Math.round((tempo-step)*10)/10)]);},ok&&!busyRef&&tempo>0,false,"Decrease reference BPM; Shift10 or Alt0.1");
    button("+",205,289,25,20,function(e){var step=e&&e.alt ? 0.1 : e&&e.shift ? 10 : 1;command("referencebpm",[Math.min(400,Math.round((tempo+step)*10)/10)]);},ok&&!busyRef&&tempo>0&&tempo<400,false,"Increase reference BPM; Shift10 or Alt0.1");
    button("Auto",12,315,49,20,function(){command("referencebpm",[0]);},ok&&!busyRef,false,"Estimate reference BPM automatically");button("Set BPM",66,315,70,20,function(){command("referencebpmfromset");},ok&&!busyRef,false,"Use the current Set BPM as a reference estimate");button("/2",141,315,42,20,function(){command("referencebpm",[tempo/2]);},ok&&!busyRef&&tempo>0,false,"Use half the reference tempo");button("x2",188,315,42,20,function(){command("referencebpm",[tempo*2]);},ok&&!busyRef&&tempo>0&&tempo<=200,false,"Use double the reference tempo");
    button(prefs.reuseSources?"Source match: On":"Source match: Off",12,343,left,22,function(){command("referencereuse",[prefs.reuseSources?0:1]);},edit,false,"同源匹配：仅匹配已读入声部的完整原始音频文件；弱匹配保留 Auto。\nKnown-source reuse only. Raw whole files; uncertain voices retain Auto. Warp, pitch and track FX are not rendered.","reference");
    button("Analyze reference",12,374,left,24,function(){command("referenceanalyze");},ok&&!busyRef&&!!a.canAnalyze&&!referenceInputsBlocked(),true,"Analyze the original reference audio file locally");
    button("Cancel analysis",12,404,114,22,function(){command("referencecancel");},!!summary.canCancel,false,"Cancel this reference analysis without changing clips");
    button("Check status",132,404,left-120,22,function(){command("referencepoll");},!!summary.canPoll&&!a.pending,false,"Read the current analysis status once without starting another job");
    var note=prefs.reuseSources?"Known whole files only. Weak matches keep Auto; review entry/exit sections.":"Original audio file only. Clip Warp and track effects are not rendered.";var wrapped=wrapLines(note,left);for(var ni=0;ni<Math.min(3,wrapped.length);ni++){label(wrapped[ni],12,447+ni*14,palette.dim,9,left);}
    if(referenceTab==="inputs"){drawReferenceInputs(x,cw,h,a);return;}
    if(referenceTab==="layers"){drawReferenceLayers(x,cw,h,a,edit);return;}
    if(referenceTab==="structure"){drawReferenceStructure(x,cw,h,a);return;}
    var stateLabel={idle:"Ready to analyze",connecting:"Connecting to Reference Companion",posting:"Starting analysis",queued:"Analysis queued",running:"Analyzing reference",cancelling:"Cancelling analysis",cancelled:"Analysis cancelled",complete:"Reference analysis ready",unknown:"Analysis status unknown",error:"Analysis failed",stale:"Reference changed: analyze again"}[a.status]||"Start Reference Companion, then Analyze";
    label(stateLabel,x,85,a.status==="error"?palette.red:palette.teal,12,cw,true);if(busyRef&&a.stage){label(String(a.stage),x,105,palette.dim,10,cw);}
    if(!summary.hasProfile){label("Select a reference, analyze, then review its repeated sections.",x,147,palette.dim,11,cw);label("Analysis only reads audio. Build remains a separate action.",x,172,palette.dim,10,cw);return;}
    label(String(summary.sourceName||ref&&ref.name||"Reference")+" / "+mmss(summary.durationSeconds)+" / "+Math.round(Number(summary.tempoBpm)||0)+" BPM",x,111,palette.ink,11,cw);
    label("A/B labels and component activity are estimates. Review Layers before Apply.",x,132,palette.orange,9,cw);
    var segments=data.segments||[],duration=Number(summary.durationSeconds)||0,sy=149;
    if(duration>0){segments.forEach(function(s,i){var start=Number(s.startSeconds),end=Number(s.endSeconds);if(!isFinite(start)||!isFinite(end)||end<=start){return;}var sx=x+cw*start/duration,sw=cw*(end-start)/duration;fill(sx,sy,Math.max(1,sw-1),29,i%2?palette.panel:palette.off,2);label(String(s.label),sx+4,sy+19,palette.ink,10,sw-8,true);});}
    label("MEASURED LEVEL / RMS",x,201,palette.dim,9,cw);var rms=data.rmsDb||[],lo=0,hi=-160;for(var r=0;r<rms.length;r++){if(isFinite(Number(rms[r]))){lo=Math.min(lo,Number(rms[r]));hi=Math.max(hi,Number(rms[r]));}}if(hi<=lo){hi=lo+1;}
    fill(x,209,cw,58,palette.panel,2);referenceCurve(rms,data.timeGridSeconds,x,213,cw,50,palette.teal,lo,hi);
    label("ACTIVITY / source evidence",x,287,palette.dim,9,cw-130);fill(x,295,cw,58,palette.panel,2);var colors=[palette.teal,palette.orange,palette.faint],activities=data.activities||[];
    referenceActivityOffset=Math.max(0,Math.min(referenceActivityOffset,Math.max(0,Math.floor((activities.length-1)/3)*3)));
    if(activities.length>3){button("<",x+cw-46,272,20,18,function(){referenceActivityOffset=Math.max(0,referenceActivityOffset-3);mgraphics.redraw();},referenceActivityOffset>0,false,"Show earlier activity curves");button(">",x+cw-23,272,20,18,function(){referenceActivityOffset=Math.min(Math.floor((activities.length-1)/3)*3,referenceActivityOffset+3);mgraphics.redraw();},referenceActivityOffset+3<activities.length,false,"Show later activity curves");}
    for(var ac=0;ac<3&&referenceActivityOffset+ac<activities.length;ac++){var activity=activities[referenceActivityOffset+ac];referenceCurve(activity.values,data.timeGridSeconds,x,299,cw,50,colors[ac],0,1);label(String(activity.id).replace(/-/g," "),x+ac*cw/3,368,colors[ac],9,cw/3-4);}
    button("Use this structure",x,386,146,22,function(){command("referenceapply");},ok&&!busyRef&&!hasLocks()&&!uiState.canClear&&!!a.canApply&&!referenceInputsBlocked(),true,"Apply the reviewed reference structure to the material preview","apply");
    var applied=a.appliedTiming;
    if(applied&&isFinite(Number(applied.targetDurationSeconds))){var timingText="Preview "+mmss(applied.targetDurationSeconds)+(uiState.plan?" / "+uiState.plan.totalBars+" bars":""),timingTip="Applied preview timing uses an 8-bar grid and preserves complete clips.";
        if(applied.complete&&isFinite(Number(applied.idealTargetDurationSeconds))&&isFinite(Number(applied.durationDeltaSeconds))){var delta=Number(applied.durationDeltaSeconds),targetTempo=Number(applied.targetTempoBpm);timingText=(targetTempo>0&&isFinite(targetTempo)?Math.round(targetTempo*10)/10+" BPM: ":"")+"Target "+mmss(applied.idealTargetDurationSeconds)+" -> "+timingText+" ("+(delta>=0?"+":"")+delta.toFixed(1)+" s)";timingTip+=" Difference at the target tempo: "+(delta>=0?"+":"")+delta.toFixed(3)+" seconds; this is the achievable preview, not an exact timing copy.";}
        else{timingText+=" / original timing incomplete";timingTip+=" Edited sections lack a complete original timing comparison.";}
        label(timingText,x+160,402,palette.orange,10,cw-160,true);hoverTargets.push({x:x+160,y:385,w:cw-160,h:23,tip:timingTip});
    }else if(isFinite(Number(summary.integratedLufs))&&summary.integratedLufs!==null){label("Integrated: "+Number(summary.integratedLufs).toFixed(1)+" LUFS",x+160,402,palette.dim,10,cw-160);}
    referenceRows=Math.max(1,Math.floor((h-465)/20));referenceOffset=Math.max(0,Math.min(referenceOffset,Math.max(0,segments.length-referenceRows)));
    label("SECTIONS",x,431,palette.dim,9,cw-90);button("^",x+cw-46,414,20,18,function(){referenceOffset=Math.max(0,referenceOffset-referenceRows);mgraphics.redraw();},referenceOffset>0,false,"Show earlier reference sections");button("v",x+cw-23,414,20,18,function(){referenceOffset=Math.min(Math.max(0,segments.length-referenceRows),referenceOffset+referenceRows);mgraphics.redraw();},referenceOffset+referenceRows<segments.length,false,"Show later reference sections");
    for(var row=0;row<referenceRows&&referenceOffset+row<segments.length;row++){var s=segments[referenceOffset+row];label((referenceOffset+row+1)+"  "+s.label+"   "+mmss(s.startSeconds)+" - "+mmss(s.endSeconds)+"   relative energy "+Math.round(s.energy*100)+"%",x,449+row*20,palette.dim,10,cw);}
}
function paint() {
    if(sectionDrag&&!validSectionDrag()){cancelSectionDrag();}
    applyFamilyTheme((uiState.options||{}).uiTheme);
    var d=dimensions(),w=d.w,h=d.h,large=isExpanded();targets=[];hoverTargets=[];fill(0,0,w,h,palette.bg);drawActions(w);
    if(mapOpen){drawMap(w,h,large);}
    else if(page==="reference"&&large){drawReference(w,h);}
    else if(isGuided()){drawGuided(w,h,large);}
    else if(large){var left=230,inspector=page==="arrange"?218:0,cx=left+26,cw=w-cx-16-inspector;line(left+12,34,left+12,h-28,palette.line);if(page==="sources"){drawSourceOptions(12,42,left-12,true);drawSources(cx,38,cw,h-75,true);}else if(page==="review"){drawOptions(12,39,left-12,true);drawReview(cx,42,cw,h-80,true);}else{drawOptions(12,39,left-12,true);var my=drawSections(cx,39,cw,true);drawMatrix(cx,my+7,cw,h-my-48,true);line(w-inspector-4,39,w-inspector-4,h-28,palette.line);drawInspector(w-inspector+10,39,inspector-26,h-80);}}
    else{line(239,32,239,h-27,palette.line);if(page==="sources"){drawSourceOptions(12,37,215,false);drawSources(254,32,w-267,h-51,false);}else if(page==="review"){drawPlayback(12,38,215);label("TRANSITIONS",12,88,palette.dim,9);drawTransition(12,96,215);drawReview(254,34,w-267,h-55,false);}else{drawOptions(12,31,215,false);var yy=drawSections(254,32,w-267,false);drawMatrix(254,yy+1,w-267,h-yy-21,false);}}
    drawStatus(w,h);if(detailsOpen){drawDetails(w,h);}if(participationOpen){drawParticipationChanges(w,h);}drawPopup(w,h);drawReferenceLabel(w,h);drawKeyboardFocus();refreshInfo();
}
function onclick(x,y,but,mod1,shift,caps,opt,mod2) { cancelSectionDrag();focusTarget=-1;var t=findTarget(x,y);if(t){t.fn({shift:!!shift,control:!!mod1,alt:!!opt});if(typeof t.sectionIndex==="number"&&but===1){beginSectionDrag(t,x,y);}}else if(popup&&!referenceLabelInput){popup=null;}mgraphics.redraw(); }
function drawKeyboardFocus() { if(focusTarget<0||!targets.length){return;}focusTarget=Math.min(focusTarget,targets.length-1);var t=targets[focusTarget],x=t.x-2,y=t.y-2,w=t.w+4,h=t.h+4;line(x,y,x+w,y,palette.focus,2);line(x,y,x,y+h,palette.focus,2);line(x+w,y,x+w,y+h,palette.focus,2);line(x,y+h,x+w,y+h,palette.focus,2); }
function onfocus() { focusTarget=0;mgraphics.redraw(); }
function onblur() { infoPointer=null;publishInfo(null);cancelSectionDrag();referenceLabelInput=null;focusTarget=-1;mgraphics.redraw(); }
function onkeydown(keycode,textcharacter,updown,mod1,shift,caps,opt,mod2) {
    if(referenceLabelInput){return referenceTextKey(keycode,textcharacter,updown,mod1,shift,caps,opt,mod2);}
    var code=Number(textcharacter)||Number(keycode);if(code===27){cancelSectionDrag();popup=null;detailsOpen=false;participationOpen=false;focusTarget=-1;mgraphics.redraw();return 1;}
    if(code===9&&targets.length){focusTarget=(focusTarget+(shift?-1:1)+targets.length)%targets.length;mgraphics.redraw();return 1;}
    if((code===13||code===32)&&focusTarget>=0&&targets[focusTarget]){targets[focusTarget].fn({shift:!!shift,control:!!mod1,alt:!!opt});focusTarget=0;mgraphics.redraw();return 1;}
    return 0;
}
function onwheel(x,y,dx,dy) { if(!dy||referenceLabelInput){return;}cancelSectionDrag();if(participationOpen){participationOffset=Math.max(0,Math.min(Math.max(0,((participationReport()||{}).entries||[]).length-participationRows),participationOffset+(dy>0?-1:1)));}else if(detailsOpen){detailOffset=Math.max(0,Math.min(Math.max(0,detailLineCount-1),detailOffset+(dy>0?-1:1)));}else if(mapOpen){mapRowOffset=Math.max(0,Math.min(Math.max(0,matrixRows().length-mapVisibleRows),mapRowOffset+(dy>0?-1:1)));}else if(page==="reference"){if(referenceTab==="layers"){var mappingCount=((uiState.referenceAnalysis||{}).layerMappings||[]).length;referenceLayerOffset=Math.max(0,Math.min(Math.max(0,mappingCount-referenceLayerRows),referenceLayerOffset+(dy>0?-1:1)));}else if(referenceTab==="structure"){referenceEditSelected=Math.max(0,Math.min(Math.max(0,referenceEditorSegments().length-1),referenceEditSelected+(dy>0?-1:1)));}else{var count=((((uiState.referenceAnalysis||{}).preview||{}).segments)||[]).length;referenceOffset=Math.max(0,Math.min(Math.max(0,count-referenceRows),referenceOffset+(dy>0?-1:1)));}}else if(isGuided()){guidedOffset=Math.max(0,Math.min(Math.max(0,modelTracks().length-guidedRows),guidedOffset+(dy>0?-1:1)));}else if(page==="sources"){sourceOffset=Math.max(0,Math.min(Math.max(0,sourceTracks().length-sourceRows),sourceOffset+(dy>0?-1:1)));}else if(page==="arrange"){rowOffset=Math.max(0,Math.min(Math.max(0,matrixRows().length-visibleRows),rowOffset+(dy>0?-1:1)));}popup=null;mgraphics.redraw(); }

