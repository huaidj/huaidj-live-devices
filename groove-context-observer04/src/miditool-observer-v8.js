/* HuaiDJ MIDI Tool observation sidecar. Does not produce host note output.
 * Inlets: 0 observed notes; 1 observed context; 2 observed notifications;
 * 3 explicit local controls (snapshot, clear). No automatic file writes.
 * Snapshot includes raw dictionary JSON as observed after template forwarding;
 * dictionary shape, clip identity and cycle semantics are NOT inferred.
 */
inlets = 4;
outlets = 2;
var probeLimits = {events:64, dictionaryCharacters:65536, totalCharacters:1048576, atoms:256, errors:16};
var probeRecords = [], probeErrors = [], probeSequence = 0, probeDropped = 0, probeCharacters = 0;
var probeEpoch = 0;
var probeSnapshot = new Dict(typeof jsarguments !== 'undefined' && jsarguments.length > 1 ? jsarguments[1] : undefined);
function probeStatus(message) { outlet(1, 'status', String(message)); }
function probeError(message) {
    if (probeErrors.length < probeLimits.errors) probeErrors.push(String(message).slice(0,256));
}
function probeCapture(port, selector, args) {
    var seq = ++probeSequence;
    if (probeRecords.length >= probeLimits.events) { probeDropped++; return; }
    var rec = {sequence:seq, inlet:port, role:['notes','context','notification'][port] || 'unclassified',
        selector:String(selector), atoms:Array.prototype.slice.call(args,0,probeLimits.atoms),
        observed_at_ms:Date.now(), atoms_truncated:args.length > probeLimits.atoms};
    try {
        if (selector === 'dictionary') {
            if (args.length !== 1 || typeof args[0] !== 'string') throw Error('dictionary name must be one symbol');
            var observed = new Dict(args[0]);
            var raw = observed.stringify();
            if (typeof raw !== 'string') throw Error('dictionary stringify did not return text');
            rec.dictionary_name = args[0];
            rec.raw_characters = raw.length;
            if (raw.length > probeLimits.dictionaryCharacters) {
                rec.capture_state = 'OVERSIZE_NOT_CAPTURED';
            } else {
                JSON.parse(raw); // Validate JSON without parsing a host context schema.
                rec.raw_json = raw;
                rec.capture_state = 'RAW_JSON_CAPTURED';
            }
        } else rec.capture_state = 'MESSAGE_CAPTURED';
        var cost = JSON.stringify(rec).length;
        if (probeCharacters + cost > probeLimits.totalCharacters) { probeDropped++; return; }
        probeRecords.push(rec); probeCharacters += cost;
    } catch (e) { probeError('capture '+seq+': '+e.message); }
}
function dictionary(name) { probeCapture(inlet, 'dictionary', [name]); }
function anything() { probeCapture(inlet, messagename, Array.prototype.slice.call(arguments)); }
function list() { probeCapture(inlet, 'list', Array.prototype.slice.call(arguments)); }
function msg_int(value) { probeCapture(inlet, 'int', [value]); }
function msg_float(value) { probeCapture(inlet, 'float', [value]); }
function bang() { probeCapture(inlet, 'bang', []); }
function snapshot() {
    if (inlet !== 3) { probeCapture(inlet, 'snapshot', Array.prototype.slice.call(arguments)); return; }
    try {
        var result = {kind:'huaidj-miditool-raw-observation-v1', schema_version:1,
            scope:'passive branch after official template forwarding; no host identity inference',
            epoch:probeEpoch, received:probeSequence, retained:probeRecords.length, dropped:probeDropped,
            stored_characters:probeCharacters, limits:probeLimits, errors:probeErrors,
            records:probeRecords};
        probeSnapshot.parse(JSON.stringify(result));
        outlet(0, 'dictionary', probeSnapshot.name);
        probeStatus('SNAPSHOT / 已复制观测数据；尚未写文件 · '+probeRecords.length+' records');
    } catch (e) { probeError('snapshot: '+e.message); probeStatus('ERROR / 错误: '+e.message); }
}
function clear() {
    if (inlet !== 3) { probeCapture(inlet, 'clear', Array.prototype.slice.call(arguments)); return; }
    probeRecords = []; probeErrors = []; probeSequence = 0; probeDropped = 0; probeCharacters = 0; probeEpoch++;
    probeStatus('CLEARED / 本实例观测缓冲已清空；宿主未变');
}
