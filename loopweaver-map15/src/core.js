/* LoopWeaver: independent, deterministic whole-clip arrangement planner.
 * ES5 only: shared by classic Max js and Node. No LiveAPI or host mutation.
 */
var LW = (function () {
    "use strict";
    var EPS = 0.000001;
    var TYPES = ["INTRO", "BUILD", "BREAK", "DROP", "GROOVE", "OUTRO"];
    var COLORS = { INTRO: 7187652, BUILD: 15907915, BREAK: 8212167, DROP: 15557813, GROOVE: 5211550, OUTRO: 7187652, REFERENCE: 5345954 };
    var REFERENCE_MAX_PHRASES = 512;
    var PROFILE = {
        version: "0.5.0", annotation_sha256: "ab7d0b2d0dd74c645794ca9c085f30b5de42202bdc544069b035e05d97237708",
        revision: "f0fbae800603608c7d7a4f860524888313f92395",
        source_url: "https://huggingface.co/datasets/taejunkim/raveform/resolve/f0fbae800603608c7d7a4f860524888313f92395/raveform.zip",
        license: "CC BY 4.0", attribution: "Taejun Kim, Jongsoo Kim, Hyungyu Kim, Juhan Nam (2026), Raveform, DOI:10.5334/tismir.288",
        cohort: "all_duration_3_to_7_minutes", track_count: 831, duration_seconds: { minimum: 180, maximum: 420, inclusive: true },
        prior_bars: { INTRO: 16, BUILD: 16, BREAK: 16, DROP: 32, GROOVE: 16, OUTRO: 16 },
        normalization: { intro: "INTRO", altintro: "INTRO", buildup: "BUILD", breakdown: "BREAK", drop: "DROP", cooldown: "GROOVE", outro: "OUTRO", altoutro: "OUTRO", bridge: "BRIDGE", end: "END" },
        merging: "Merge consecutive equal normalized functions only when end/start differ by no more than 1e-6 seconds; non-adjacent returns remain distinct episodes.",
        limits: ["Priors use median section lengths from 831 tracks lasting 180 to 420 seconds, quantized to equivalent 4/4 bars. They do not analyze the current material's beats.", "This is an independent deterministic reconstruction. The author's private 710-track subset, 157 projects, hidden code and coefficients were unavailable.", "Other time signatures preserve bar proportions. Duration uses the current fixed tempo and time signature."]
    };

    function fail(message) { throw new Error("LoopWeaver: " + message); }
    function sectionName(type) { return { INTRO: "Intro", BUILD: "Build", BREAK: "Break", DROP: "Drop", GROOVE: "Groove", OUTRO: "Outro" }[type] || type; }
    function roleName(value) { return { kick: "Kick", bass: "Bass", drums: "Drums", harmony: "Harmony", lead: "Lead", fx: "FX", other: "Other" }[value] || value; }
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function integer(value) { return finite(value) && Math.floor(value) === value; }
    function array(value) { return Object.prototype.toString.call(value) === "[object Array]"; }
    function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
    function key(id) { return "$" + String(id); }
    function same(a, b) { return String(a) === String(b); }
    function clone(value) { return JSON.parse(JSON.stringify(value)); }
    function freeze(value) { Object.keys(value).forEach(function (k) { if (value[k] && typeof value[k] === "object") { freeze(value[k]); } }); if (typeof Object.freeze === "function") { Object.freeze(value); } return value; }
    function algorithmProfile() { return freeze(clone(PROFILE)); }
    function guidedPreset(shape) {
        var presets = { "short": [3, 1, 1], "classic": [4, 2, 2], "long": [7, 3, 3], "groove-first": [4, 2, 2], "dj-edit": [4, 2, 2] }, values;
        if (typeof shape !== "string" || !own(presets, shape)) { fail("Guided shape must be short, classic, long, groove-first or dj-edit."); }
        values = presets[shape];
        return { shape: shape, minutes: values[0], drops: values[1], breaks: values[2] };
    }
    function validId(id) { return (finite(id) && id > 0 && integer(id)) || (typeof id === "string" && id.length > 0); }
    function overlap(a, b, c, d) { return a < d - EPS && c < b - EPS; }
    function generated(name) { return /^\[LoopWeaver:/.test(name) || /^\[LW:/.test(name); }
    function cloneSections(sections) {
        return sections.map(function (s) { var result = { id: s.id, type: s.type, bars: s.bars, enabled: s.enabled }; if (s.type === "REFERENCE") { result.label = s.label; if (s.reference) { result.reference = clone(s.reference); } } return result; });
    }
    function referenceSections(sections) { return array(sections) && sections.length > 0 && sections.every(function (s) { return s && s.type === "REFERENCE"; }); }
    function sectionDisplay(section) { return section.type === "REFERENCE" ? section.label : sectionName(section.type); }
    function referenceId(id) { return (integer(id) && id > 0) || (typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) && ["__proto__", "constructor", "prototype"].indexOf(id) < 0); }
    function referenceLabel(label) { return typeof label === "string" && label.length > 0 && label.length <= 32 && label.trim().length > 0 && !/[\x00-\x1f\x7f]/.test(label); }
    function referenceMetadata(value) {
        if (!value || typeof value !== "object" || array(value) || Object.keys(value).some(function (name) { return ["tempoBpm", "startSeconds", "endSeconds", "energy"].indexOf(name) < 0; }) || !finite(value.tempoBpm) || value.tempoBpm <= 0 || value.tempoBpm > 400 || !finite(value.startSeconds) || value.startSeconds < 0 || !finite(value.endSeconds) || value.endSeconds <= value.startSeconds + EPS || value.endSeconds > 86400 || !finite(value.energy) || value.energy < 0 || value.energy > 1) { fail("Reference metadata needs a valid BPM, bounded original seconds and energy from 0 to 1."); }
    }
    function sameReferenceMetadata(a, b) { return (!a && !b) || (!!a && !!b && a.tempoBpm === b.tempoBpm && a.startSeconds === b.startSeconds && a.endSeconds === b.endSeconds && a.energy === b.energy); }
    function referenceTimingWarning(timing) { return "Reference duration differs by " + timing.durationDeltaBeats + " beats (" + timing.durationDeltaSeconds + " seconds at the target tempo) after 8-bar quantization and complete-source constraints; source clips were not cropped."; }
    function orderClips(a, b) { return a.start - b.start || a.end - b.end || (String(a.id) < String(b.id) ? -1 : 1); }
    function findTrack(snapshot, id) {
        var i;
        for (i = 0; i < snapshot.tracks.length; i += 1) { if (same(snapshot.tracks[i].id, id)) { return snapshot.tracks[i]; } }
        return null;
    }
    function protectedTracks(snapshot, values) {
        if (!array(values)) { fail("Protected track IDs must be an array."); }
        var seen = {}, result = [], i, track;
        for (i = 0; i < values.length; i += 1) {
            if (!validId(values[i])) { fail("Invalid protected track ID."); }
            track = findTrack(snapshot, values[i]);
            if (!track) { fail("A protected track is no longer present: " + values[i] + "."); }
            if (own(seen, key(track.id))) { fail("Protected track IDs must be unique."); }
            seen[key(track.id)] = true; result.push(track.id);
        }
        return result;
    }
    function combinedProtection(snapshot, lists) {
        var result = [], seen = {};
        lists.forEach(function (list) { protectedTracks(snapshot, list).forEach(function (id) {
            if (!own(seen, key(id))) { seen[key(id)] = true; result.push(id); }
        }); });
        return result;
    }
    function validateSnapshot(s) {
        var ids = {}, indexes = {}, clips = {}, host = null, i, j, t, c, denominator;
        if (!s || typeof s !== "object" || !validId(s.setId) || !validId(s.hostTrackId)) { fail("The scan is missing a valid Set or device track ID."); }
        if (!finite(s.tempo) || s.tempo <= 0 || s.tempo > 1000) { fail("The scanned tempo must be greater than 0 and no greater than 1000."); }
        denominator = s.signatureDenominator;
        if (!integer(s.signatureNumerator) || s.signatureNumerator < 1 || s.signatureNumerator > 64 || !integer(denominator) || denominator < 1 || denominator > 64 || (denominator & (denominator - 1)) !== 0) { fail("Invalid scanned time signature: the numerator must be a positive integer and the denominator a power of 2."); }
        if (!array(s.tracks) || !s.tracks.length) { fail("The scan is missing the track list."); }
        for (i = 0; i < s.tracks.length; i += 1) {
            t = s.tracks[i];
            if (!t || !validId(t.id) || own(ids, key(t.id))) { fail("The scan contains an invalid or duplicate track ID."); }
            if (!integer(t.index) || t.index < 0 || own(indexes, key(t.index))) { fail("The scan contains an invalid or duplicate track index."); }
            if (typeof t.name !== "string" || typeof t.isGroup !== "boolean" || typeof t.isFrozen !== "boolean" || typeof t.isMidi !== "boolean" || !array(t.clips)) { fail("Track " + t.id + " has incomplete properties or clip data."); }
            ids[key(t.id)] = true; indexes[key(t.index)] = true;
            if (same(t.id, s.hostTrackId)) { host = t; }
            for (j = 0; j < t.clips.length; j += 1) {
                c = t.clips[j];
                if (!c || !validId(c.id) || own(clips, key(c.id))) { fail("The scan contains an invalid or duplicate clip ID."); }
                if (typeof c.name !== "string" || !finite(c.start) || !finite(c.end) || c.start < 0 || c.end <= c.start + EPS || typeof c.muted !== "boolean" || typeof c.hasEnvelopes !== "boolean") { fail("Clip " + c.id + " has an invalid name, boundary or state."); }
                clips[key(c.id)] = true;
            }
        }
        if (!host) { fail("The device track is missing from the scan."); }
        if (!host.isMidi || host.isGroup || host.isFrozen) { fail("Place the device on an unfrozen regular MIDI track."); }
        return s;
    }
    function recognizedRoles(name) {
        var n = name.toLowerCase(), result = [], kick = /(^|[^a-z])(kick|bd|kickdrum)([^a-z]|$)|bass[ _-]*drum|底鼓|踢鼓|大鼓|低音鼓/.test(n);
        n = n.replace(/bass[ _-]*drum|kick[ _-]*drum|低音鼓/g, " ");
        if (kick) { result.push("kick"); }
        if (/(^|[^a-z])(bass|subbass)([^a-z]|$)|贝斯|贝司|低音/.test(n)) { result.push("bass"); }
        if (/(^|[^a-z])(drums?|perc|percussion|clap|snare|hats?|hihat|shaker)([^a-z]|$)|军鼓|踩镲|打击|鼓组|拍手|摇铃/.test(n)) { result.push("drums"); }
        if (/(^|[^a-z])(pads?|chords?|piano|keys|harmony)([^a-z]|$)|和弦|铺底|钢琴|键盘|电钢/.test(n)) { result.push("harmony"); }
        if (/(^|[^a-z])(lead|vocals?|melody)([^a-z]|$)|主旋律|旋律|主音|人声|领奏/.test(n)) { result.push("lead"); }
        if (/(^|[^a-z])(fx|riser|sweep|impact|noise)([^a-z]|$)|音效|效果|上升|冲击|过渡|噪声/.test(n)) { result.push("fx"); }
        return result;
    }
    function inferRole(track, clips) {
        var names = recognizedRoles(track.name), votes = {}, count = 0, chosen = "other", conflict = names.length > 1, i, roles;
        if (names.length === 1) { return { role: names[0], source: "trackName", reason: "The track name contains an unambiguous role keyword." }; }
        if (!names.length) {
            for (i = 0; i < clips.length; i += 1) {
                roles = recognizedRoles(clips[i].name);
                if (roles.length > 1) { conflict = true; }
                else if (roles.length === 1 && !own(votes, roles[0])) { votes[roles[0]] = true; count += 1; chosen = roles[0]; }
            }
            if (!conflict && count === 1) { return { role: chosen, source: "clipNames", reason: "The track name is inconclusive; recognized clip names agree on this role." }; }
            conflict = conflict || count > 1;
        }
        return { role: "other", source: conflict ? "conflict" : "none", reason: conflict ? "Names suggest conflicting roles. Kept as Other; assign a role manually if needed." : "No clear role keyword was found. Kept as Other; assign a role manually if needed." };
    }
    function occupied(clips, start, end) {
        var ranges = [], i, a, b, total = 0, current = null;
        for (i = 0; i < clips.length; i += 1) {
            a = Math.max(start, clips[i].start); b = Math.min(end, clips[i].end);
            if (b > a + EPS) { ranges.push([a, b]); }
        }
        ranges.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
        for (i = 0; i < ranges.length; i += 1) {
            if (!current) { current = ranges[i].slice(); }
            else if (ranges[i][0] <= current[1] + EPS) { current[1] = Math.max(current[1], ranges[i][1]); }
            else { total += current[1] - current[0]; current = ranges[i].slice(); }
        }
        if (current) { total += current[1] - current[0]; }
        return total;
    }
    function completeSourceQuantum(tracks, start, end, phrase) {
        var span = end - start, bar = phrase / 8, divisions, all = [], i;
        // A short, gap-free loop bank has no user-authored trailing phrase gap.
        // Only compact the entire selected source extent, never an individual
        // track or an interior phrase of a longer source arrangement.
        if (span >= phrase - EPS || Math.abs(start / phrase - Math.round(start / phrase)) > EPS || Math.abs(span / bar - Math.round(span / bar)) > EPS) { return phrase; }
        divisions = Math.round(phrase / span);
        if (divisions < 2 || Math.abs(span * divisions - phrase) > EPS) { return phrase; }
        for (i = 0; i < tracks.length; i += 1) { all = all.concat(tracks[i].clips); }
        return occupied(all, start, end) >= span - EPS ? phrase / divisions : phrase;
    }
    function loopBankQuantum(tracks, phrase) {
        var bar = phrase / 8, bars, quantum, groups, clips, valid, i, j, clip, start, end, group, names;
        for (bars = 1; bars <= 8; bars += 1) {
            if (8 % bars !== 0) { continue; }
            quantum = bar * bars; groups = {}; valid = true;
            for (i = 0; i < tracks.length && valid; i += 1) {
                clips = tracks[i].clips;
                for (j = 0; j < clips.length; j += 1) {
                    clip = clips[j]; start = Math.floor((clip.start + EPS) / quantum) * quantum; end = start + quantum;
                    if (clip.end > end + EPS) { valid = false; break; }
                    group = key(start); if (!own(groups, group)) { groups[group] = { start: start, end: end, clips: [] }; }
                    groups[group].clips.push(clip);
                }
            }
            if (!valid) { continue; }
            names = Object.keys(groups);
            if (names.length && names.every(function (name) { var bank = groups[name]; return occupied(bank.clips, bank.start, bank.end) >= quantum - EPS; })) {
                return { quantumBeats: quantum, groupCount: names.length, reason: "Loop bank: " + names.length + " complete aligned group" + (names.length === 1 ? "" : "s") + " proven; every source clip stays whole and relative layer silence is preserved." };
            }
        }
        return null;
    }
    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }
    function energyLabel(score) { return score < 0.25 ? "Low" : (score < 0.5 ? "Medium" : (score < 0.75 ? "High" : "Peak")); }
    function manualEnergy(value) {
        var names = { low: 0.2, medium: 0.45, high: 0.7, peak: 0.95 };
        if (typeof value === "string" && own(names, value.toLowerCase())) { return names[value.toLowerCase()]; }
        if (finite(value) && value >= 0 && value <= 1) { return value; }
        fail("Manual energy must be Low, Medium, High, Peak or a number from 0 to 1.");
    }
    function energyCoverage(tracks) {
        var result = { active: tracks.length, analyzed: 0, manual: 0, heuristic: 0, partial: 0, sampled: 0, occupiedBeats: 0, descriptorBeats: 0, heuristicBeats: 0, manualBeats: 0, descriptorFraction: 0 };
        tracks.forEach(function (track) {
            var coverage = track.coverage;
            if (track.analyzed) { result.analyzed += 1; } if (track.manual) { result.manual += 1; }
            if (coverage.heuristicBeats > EPS) { result.heuristic += 1; }
            if (coverage.descriptorBeats > EPS && coverage.heuristicBeats > EPS) { result.partial += 1; }
            if (coverage.sampledClips > 0) { result.sampled += 1; }
            result.occupiedBeats += coverage.occupiedBeats; result.descriptorBeats += coverage.descriptorBeats;
            result.heuristicBeats += coverage.heuristicBeats; result.manualBeats += coverage.manualBeats;
        });
        result.descriptorFraction = result.occupiedBeats ? result.descriptorBeats / result.occupiedBeats : 0;
        result.note = "Beats are occupied source track-beats, not rendered seconds. Analyzed and heuristic track counts overlap for partial coverage. A sampled descriptor estimates its clip; it is not a whole-audio measurement.";
        return result;
    }
    function energyEstimate(model, blockOrIndex, options) {
        options = options || {};
        var block = integer(blockOrIndex) ? model.blocks[blockOrIndex] : blockOrIndex, manual = options.manualTrackEnergy || {}, weights = { kick: 1.7, bass: 1.6, drums: 1.0, harmony: 0.8, lead: 1.2, fx: 0.6, other: 0.9 }, tracks = [], total = 0, maximum = 0, analyzed = 0, active = 0, manualCount = 0, i, j, t, c, a, amount, measure, score, featureTotal, featureWeight, measureTotal, measureWeight, evidence, occupiedRatio, measured, occupiedBeats, descriptorRanges, descriptorBeats, heuristicBeats, descriptorClips, sampledClips, isManual, coverage;
        if (!block || !finite(block.start) || !finite(block.end) || block.end <= block.start) { fail("Energy estimation needs a valid source block."); }
        if (!manual || typeof manual !== "object" || array(manual)) { fail("Manual track energy must be an object keyed by source track ID."); }
        Object.keys(manual).forEach(function (id) { if (!model.tracks.some(function (track) { return same(track.id, id); })) { fail("Manual energy refers to an unavailable source track: " + id + "."); } manualEnergy(manual[id]); });
        for (i = 0; i < model.tracks.length; i += 1) {
            t = model.tracks[i]; maximum += weights[t.role] || weights.other;
            occupiedBeats = occupied(t.clips, block.start, block.end); occupiedRatio = occupiedBeats / (block.end - block.start);
            if (options.activeTrackIds && !hasId(options.activeTrackIds, t.id)) { occupiedRatio = 0; }
            if (occupiedRatio <= EPS) { continue; }
            active += 1; measureTotal = 0; measureWeight = 0; evidence = []; measured = false; descriptorRanges = []; descriptorClips = 0; sampledClips = 0;
            isManual = own(manual, String(t.id));
            if (isManual) { measure = manualEnergy(manual[String(t.id)]); evidence.push("manual " + energyLabel(measure)); manualCount += 1; }
            else {
                for (j = 0; j < t.clips.length; j += 1) {
                    c = t.clips[j]; amount = Math.min(block.end, c.end) - Math.max(block.start, c.start); if (amount <= EPS) { continue; }
                    a = c.analysis || {}; featureTotal = 0; featureWeight = 0;
                    if (t.isMidi) {
                        if (finite(a.noteDensity) && a.noteDensity >= 0) { featureTotal += 0.4 * clamp(a.noteDensity / 2, 0, 1); featureWeight += 0.4; }
                        if (finite(a.meanVelocity) && a.meanVelocity >= 0) { featureTotal += 0.35 * clamp(a.meanVelocity / 127, 0, 1); featureWeight += 0.35; }
                        if (finite(a.sustainRatio) && a.sustainRatio >= 0) { featureTotal += 0.25 * clamp(a.sustainRatio, 0, 1); featureWeight += 0.25; }
                    } else {
                        if (finite(a.rms) && a.rms >= 0) { featureTotal += 0.35 * (a.rms > 0 ? clamp((20 * Math.log(a.rms) / Math.LN10 + 48) / 39, 0, 1) : 0); featureWeight += 0.35; }
                        if (finite(a.transientDensity) && a.transientDensity >= 0) { featureTotal += 0.4 * clamp(a.transientDensity / 2, 0, 1); featureWeight += 0.4; }
                        if (finite(a.lowFrequencyRatio) && a.lowFrequencyRatio >= 0) { featureTotal += 0.25 * clamp(a.lowFrequencyRatio, 0, 1); featureWeight += 0.25; }
                    }
                    measureWeight += amount;
                    if (featureWeight > 0) {
                        measureTotal += amount * featureTotal / featureWeight; measured = true; descriptorClips += 1;
                        descriptorRanges.push({ start: Math.max(block.start, c.start), end: Math.min(block.end, c.end) });
                        if (a.coverage === "sampled") { sampledClips += 1; }
                    } else { measureTotal += amount * 0.55; }
                }
                measure = measureWeight > 0 ? measureTotal / measureWeight : 0.55;
                if (measured) { analyzed += 1; evidence.push(t.isMidi ? "MIDI note density, velocity and sustain where available" : "audio RMS, transients and low-frequency share where available"); }
                else { evidence.push("role and occupied duration only; analysis unavailable"); }
            }
            descriptorBeats = isManual ? 0 : occupied(descriptorRanges, block.start, block.end);
            heuristicBeats = isManual ? 0 : Math.max(0, occupiedBeats - descriptorBeats);
            coverage = { status: isManual ? "manual" : (!measured ? "heuristic" : (heuristicBeats > EPS ? "mixed" : (sampledClips ? "sampled" : "described"))), occupiedBeats: occupiedBeats,
                descriptorBeats: descriptorBeats, heuristicBeats: heuristicBeats, manualBeats: isManual ? occupiedBeats : 0,
                descriptorFraction: descriptorBeats / occupiedBeats, descriptorClips: descriptorClips, sampledClips: sampledClips };
            if (measured && heuristicBeats > EPS) { evidence.push("partial descriptor coverage: " + Math.round(100 * descriptorBeats / occupiedBeats) + "% of occupied source time; remaining material uses the role heuristic"); }
            if (sampledClips) { evidence.push("sampled file excerpts estimate clip intensity; not a whole-audio measurement"); }
            score = occupiedRatio * (weights[t.role] || weights.other) * (0.2 + 0.8 * measure); total += score;
            tracks.push({ trackId: t.id, role: t.role, occupancy: Math.round(occupiedRatio * 1000) / 1000, intensity: Math.round(measure * 1000) / 1000, contribution: Math.round(score * 1000) / 1000, manual: isManual, analyzed: measured, coverage: coverage, explanation: evidence.join("; ") });
        }
        score = maximum ? clamp(total / maximum, 0, 1) : 0;
        return { score: Math.round(score * 1000) / 1000, label: energyLabel(score), explanation: "Role-weighted occupied duration" + (analyzed ? " plus available MIDI/audio features; unknown occupied time retains its heuristic" : " with missing analysis shown as a heuristic") + (manualCount ? "; manual track energy overrides applied" : "") + ". Kick and bass carry more weight than light percussion. This is an arrangement estimate, not a loudness measurement.", tracks: tracks, coverage: energyCoverage(tracks) };
    }
    function kickSourceBlocks(tracks, blocks, kick, phrase) {
        var out = [], half = phrase / 2;
        blocks.forEach(function (base) {
            var cuts = [base.start, base.end];
            kick.clips.forEach(function (clip) {
                var a = Math.floor((clip.start + EPS) / half) * half, b = Math.ceil((clip.end - EPS) / half) * half;
                if (a > base.start + EPS && a < base.end - EPS) { cuts.push(a); }
                if (b > base.start + EPS && b < base.end - EPS) { cuts.push(b); }
            });
            cuts.sort(function (a, b) { return a - b; });
            cuts = cuts.filter(function (value, index) { return !index || Math.abs(value - cuts[index - 1]) > EPS; });
            for (var i = 0; i < cuts.length - 1; i += 1) {
                var start = cuts[i], end = cuts[i + 1], total = 0, active = [], occupancy = [];
                tracks.forEach(function (track) { var beats = occupied(track.clips, start, end); total += beats; if (beats > EPS) { active.push(track.id); } occupancy.push({ trackId: track.id, beats: beats, ratio: Math.round(beats / (end - start) * 1000000) / 1000000 }); });
                if (!active.length) { continue; }
                var fingerprint = JSON.stringify(occupancy.map(function (entry) { return [entry.trackId, entry.beats > EPS, entry.ratio]; }));
                var atom = { start: start, end: end, activeTrackIds: active, density: total / ((end - start) * tracks.length), occupancy: occupancy, fingerprint: fingerprint };
                out.push({ start: start, end: end, activeTrackIds: active, density: atom.density, occupancy: occupancy, fingerprint: fingerprint,
                    members: [atom], kickTrackId: kick.id, kickActive: hasId(active, kick.id), phraseContext: { start: Math.floor(start / phrase) * phrase, end: Math.ceil((end - EPS) / phrase) * phrase } });
            }
        });
        return out;
    }
    function scan(snapshot, options) {
        validateSnapshot(snapshot);
        if (typeof options === "undefined") { options = {}; }
        if (!options || typeof options !== "object" || array(options)) { fail("Source scope options must be an object."); }
        if (own(options, "kickAware") && typeof options.kickAware !== "boolean") { fail("Kick-aware source selection must be Boolean."); }
        var protectedIds = combinedProtection(snapshot, [own(options, "protectedTrackIds") ? options.protectedTrackIds : [], own(snapshot, "protectedTrackIds") ? snapshot.protectedTrackIds : []]);
        var sourceTiming = own(options, "sourceTiming") ? options.sourceTiming : "preserve", bankTiming = null, timingEvidence;
        if (sourceTiming !== "preserve" && sourceTiming !== "loop-bank") { fail("Source timing must be preserve or loop-bank."); }
        var requested = null, requestedIds = {}, request, requestedTrack, requestIndex;
        if (own(options, "sourceTrackIds")) {
            requested = options.sourceTrackIds;
            if (!array(requested) || !requested.length) { fail("Source scope must be a nonempty ID array. Use the default scope to read all eligible tracks."); }
            for (requestIndex = 0; requestIndex < requested.length; requestIndex += 1) {
                request = requested[requestIndex];
                if (!validId(request)) { fail("Invalid source track ID: " + request + "."); }
                if (own(requestedIds, key(request))) { fail("Source scope contains a duplicate ID: " + request + "."); }
                requestedTrack = findTrack(snapshot, request);
                if (!requestedTrack) { fail("The selected source track does not exist: " + request + "."); }
                if (hasId(protectedIds, requestedTrack.id)) { fail("A protected reference track cannot be selected as source material."); }
                if (same(requestedTrack.id, snapshot.hostTrackId)) { fail("The device track cannot be a source track."); }
                if (requestedTrack.isGroup) { fail("A group track cannot be a source track: " + requestedTrack.name + "."); }
                if (requestedTrack.isFrozen) { fail("A frozen track cannot be a source track: " + requestedTrack.name + "."); }
                if (!requestedTrack.clips.some(function (clip) { return !clip.muted && !generated(clip.name); })) { fail("The selected source track has no eligible unmuted source clips: " + requestedTrack.name + "."); }
                requestedIds[key(request)] = true;
            }
        }
        var phrase = snapshot.signatureNumerator * 4 / snapshot.signatureDenominator * 8;
        var sourceEnd = 0, eligibleEnd = 0, earliest = Infinity, tracks = [], blocks = [], warnings = [], i, j, t, clips, inference, start, total, active, occupancy, fingerprint, atom, previous, full = 0, sparse = 0, sourceQuantum;
        for (i = 0; i < snapshot.tracks.length; i += 1) {
            t = snapshot.tracks[i];
            for (j = 0; j < t.clips.length; j += 1) { sourceEnd = Math.max(sourceEnd, t.clips[j].end); }
            if (same(t.id, snapshot.hostTrackId) || t.isGroup || t.isFrozen || hasId(protectedIds, t.id)) { continue; }
            if (requested && !own(requestedIds, key(t.id))) { continue; }
            clips = t.clips.filter(function (c) { return !c.muted && !generated(c.name); }).slice().sort(orderClips);
            if (!clips.length) { continue; }
            inference = inferRole(t, clips);
            tracks.push({ id: t.id, index: t.index, name: t.name, color: t.color, isMidi: t.isMidi, role: inference.role, inferredRole: inference.role, roleSource: inference.source, roleReason: inference.reason, clips: clips });
            for (j = 0; j < clips.length; j += 1) { earliest = Math.min(earliest, clips[j].start); eligibleEnd = Math.max(eligibleEnd, clips[j].end); }
        }
        tracks.sort(function (a, b) { return a.index - b.index; });
        if (!tracks.length) { fail("No eligible unmuted source clips. Device, group and frozen tracks, and generated clips, are excluded."); }
        if ((eligibleEnd - Math.floor(earliest / phrase) * phrase) / phrase > 20000) { fail("Source material spans more than 20000 phrases. Reduce the Arrangement range."); }
        sourceQuantum = completeSourceQuantum(tracks, earliest, eligibleEnd, phrase);
        if (sourceTiming === "loop-bank") {
            bankTiming = loopBankQuantum(tracks, phrase);
            if (bankTiming) { sourceQuantum = bankTiming.quantumBeats; }
            else { warnings.push("Loop bank: complete aligned groups could not be proven; Preserve timing retained to protect shared gaps, clip boundaries and offsets."); }
        }
        for (start = Math.floor(earliest / phrase) * phrase; start < eligibleEnd - EPS; start += sourceQuantum) {
            total = 0; active = []; occupancy = [];
            for (i = 0; i < tracks.length; i += 1) {
                var beats = occupied(tracks[i].clips, start, start + sourceQuantum);
                if (beats > EPS) { active.push(tracks[i].id); total += beats; }
                occupancy.push({ trackId: tracks[i].id, beats: beats, ratio: Math.round(beats / sourceQuantum * 1000000) / 1000000 });
            }
            if (!active.length) { continue; }
            fingerprint = JSON.stringify(occupancy.slice().sort(function (a, b) { return String(a.trackId) < String(b.trackId) ? -1 : 1; }).map(function (entry) { return [entry.trackId, entry.beats > EPS, entry.ratio]; }));
            atom = { start: start, end: start + sourceQuantum, activeTrackIds: active, density: total / (sourceQuantum * tracks.length), occupancy: occupancy, fingerprint: fingerprint };
            atom.energy = energyEstimate({ tracks: tracks }, atom, {});
            if (atom.energy.coverage.analyzed) { fingerprint += ":energy:" + JSON.stringify(atom.energy.tracks.map(function (entry) { return [entry.trackId, Math.round(entry.intensity * 20)]; })); atom.fingerprint = fingerprint; }
            previous = blocks.length ? blocks[blocks.length - 1] : null;
            if (!bankTiming && previous && Math.abs(previous.end - start) < EPS && previous.fingerprint === fingerprint) {
                previous.end = atom.end; previous.members.push(atom);
                for (i = 0; i < previous.occupancy.length; i += 1) { previous.occupancy[i].beats += occupancy[i].beats; }
                previous.density = previous.occupancy.reduce(function (sum, entry) { return sum + entry.beats; }, 0) / ((previous.end - previous.start) * tracks.length);
            } else {
                blocks.push({ start: atom.start, end: atom.end, activeTrackIds: active.slice(), density: atom.density, occupancy: clone(occupancy), fingerprint: fingerprint, members: [atom] });
            }
        }
        var selectedKick = null;
        if (options.kickAware === true) {
            selectedKick = tracks.filter(function (track) { return same(track.id, options.kickTrackId); })[0] || null;
            if (selectedKick) { blocks = kickSourceBlocks(tracks, blocks, selectedKick, phrase); }
            else { warnings.push("Kick-aware blocks need an explicitly selected included Kick track; no Kick identity was guessed."); }
        }
        for (i = 1; i < blocks.length; i += 1) {
            if (compareBlocks(blocks[i], blocks[full], false) < 0) { full = i; }
            if (compareBlocks(blocks[i], blocks[sparse], true) < 0) { sparse = i; }
        }
        for (i = 0; i < blocks.length; i += 1) { blocks[i].energy = energyEstimate({ tracks: tracks }, blocks[i], {}); }
        if (snapshot.tracks.some(function (track) { return track.isFrozen && track.clips.length; })) { warnings.push("Frozen tracks are excluded from source material."); }
        tracks.forEach(function (track) { track.clips.forEach(function (clip) {
            if (clip.hasEnvelopes) { warnings.push("Source clip " + JSON.stringify(clip.name) + " on track " + JSON.stringify(track.name) + ": automation/envelopes are not copied. Newly owned copies have envelopes cleared and verified; source clips stay unchanged."); }
        }); });
        warnings.push("Duration uses the current fixed tempo and time signature. Tempo and meter changes have not been analyzed.");
        timingEvidence = bankTiming || { quantumBeats: sourceQuantum, groupCount: blocks.length, reason: sourceTiming === "loop-bank" ? "Loop bank groups were ambiguous; Preserve timing retained without trimming shared silence." : "Preserve: original phrase groups, complete clip boundaries, offsets and silence retained." };
        var planningSnapshot = snapshot;
        if (protectedIds.length) { planningSnapshot = clone(snapshot); planningSnapshot.protectedTrackIds = protectedIds.slice(); }
        return { snapshot: planningSnapshot, protectedTrackIds: protectedIds.slice(), sourceTrackIds: tracks.map(function (track) { return track.id; }), kickAware: !!selectedKick, kickTrackId: selectedKick ? selectedKick.id : 0, sourceTiming: sourceTiming, effectiveSourceTiming: bankTiming ? "loop-bank" : "preserve", timingEvidence: timingEvidence, phraseBeats: phrase, sourceWindowBeats: sourceQuantum, sourceMaterialStart: earliest, sourceMaterialEnd: eligibleEnd, arrangementEnd: sourceEnd, sourceEnd: sourceEnd, startBeat: Math.ceil((sourceEnd - EPS) / phrase) * phrase, tracks: tracks, blocks: blocks, fullBlockIndex: full, sparseBlockIndex: sparse, warnings: warnings, selectionEvidence: { full: "Density descending, active track count descending, duration descending, start ascending", sparse: "Density ascending, active track count ascending, duration descending, start ascending" } };
    }
    function compareBlocks(a, b, sparse) {
        if (Math.abs(a.density - b.density) > EPS) { return (a.density - b.density) * (sparse ? 1 : -1); }
        if (a.activeTrackIds.length !== b.activeTrackIds.length) { return (a.activeTrackIds.length - b.activeTrackIds.length) * (sparse ? 1 : -1); }
        return (b.end - b.start) - (a.end - a.start) || a.start - b.start;
    }
    function validateSections(sections) {
        var ids = {}, drops = 0, i, s, referenceMode = referenceSections(sections), phrases = 0;
        if (array(sections) && sections.some(function (section) { return section && section.type === "REFERENCE"; }) && !referenceMode) { fail("Reference and classic section types cannot be mixed."); }
        if (referenceMode ? sections.length > 64 : (!array(sections) || sections.length < 3 || sections.length > 15)) { fail(referenceMode ? "A Reference structure must contain 1–64 sections." : "The structure must contain 3–15 sections."); }
        for (i = 0; i < sections.length; i += 1) {
            s = sections[i];
            if (!s || !validId(s.id) || own(ids, key(s.id))) { fail("Section IDs must not be empty or duplicated."); }
            ids[key(s.id)] = true;
            if ((!referenceMode && TYPES.indexOf(s.type) < 0) || !integer(s.bars) || s.bars <= 0 || s.bars % 8 !== 0 || typeof s.enabled !== "boolean") { fail("Sections need a valid type and enabled state, with length a positive multiple of 8 bars."); }
            if (referenceMode) {
                if (!referenceId(s.id) || !referenceLabel(s.label)) { fail("Reference sections need a stable bounded ID and a nonempty label of at most 32 characters."); }
                if (own(s, "reference")) { referenceMetadata(s.reference); }
                phrases += s.bars / 8; if (phrases > REFERENCE_MAX_PHRASES) { fail("Reference structure exceeds the bounded 512-phrase planning budget."); }
                continue;
            }
            if ((s.type === "INTRO" && i !== 0) || (s.type === "OUTRO" && i !== sections.length - 1)) { fail("Intro must come first and Outro last, with neither repeated."); }
            if (s.type === "BREAK" && (i + 1 >= sections.length || sections[i + 1].type !== "DROP")) { fail("Each Break must be followed immediately by a Drop."); }
            if (s.type === "DROP") { drops += 1; }
        }
        if (!referenceMode && (sections[0].type !== "INTRO" || sections[sections.length - 1].type !== "OUTRO" || drops < 1 || drops > 4)) { fail("The structure must start with Intro, end with Outro and contain 1–4 Drops."); }
        return true;
    }
    function allocateRepeatValues(analyses, minima, priors, priorTotal, target, fixed, phrase) {
        var costs = [0], decisions = [], work = 0, i, sum, value, next, nextCosts, row, maximum, cost, desired;
        for (i = 0; i < analyses.length; i += 1) {
            nextCosts = []; row = []; desired = target * priors[i] / priorTotal;
            for (sum = 0; sum <= target; sum += 1) {
                if (!finite(costs[sum])) { continue; }
                maximum = fixed[i] ? minima[i] : target - sum;
                for (value = minima[i]; value <= maximum; value += 1) {
                    work += 1; if (work > 2000000) { fail("Whole-period repeat allocation exceeds the bounded planning budget. Reduce the target/section complexity or select Preserve."); }
                    next = sum + value;
                    if (next > target || !repeatPeriodsFit(analyses[i].repeat, value * phrase)) { continue; }
                    cost = costs[sum] + (value - desired) * (value - desired) / priors[i];
                    if (!finite(nextCosts[next]) || cost < nextCosts[next] - 0.000000000001) { nextCosts[next] = cost; row[next] = value; }
                }
            }
            decisions.push(row); costs = nextCosts;
        }
        if (!finite(costs[target])) { fail("No whole-period repeat allocation fits the " + target + "-phrase budget without cropping, stretching or overlapping clips. Choose a legal duration or Preserve."); }
        var values = []; sum = target;
        for (i = analyses.length - 1; i >= 0; i -= 1) { value = decisions[i][sum]; values[i] = value; sum -= value; }
        return values;
    }
    function allocateSectionLengths(model, sections, overrides, options, target, fixed, fixedFailure, budgetFailure, warnings) {
        var analyses = analyzeSections(model, sections, overrides, options).sections, minima = [], values = [], priors = [], priorTotal = 0, minimum, i, j, winner, numerator, bestNumerator, changed, constrained = normalizedSettings(model, options).repeatTail === "section-end", visited = {}, state, referenceMode = referenceSections(sections), previousMinimum;
        for (i = 0; i < sections.length; i += 1) { minima[i] = referenceMode ? sections[i].bars / 8 : 1; priors[i] = referenceMode ? sections[i].bars / 8 : PROFILE.prior_bars[sections[i].type] / 8; priorTotal += priors[i]; }
        do {
            if (constrained) {
                state = JSON.stringify([sections.map(function (section) { return section.bars; }), analyses.map(function (analysis) { return analysis.repeat; }), minima]);
                if (own(visited, state)) { fail("Whole-period repeat constraints changed cyclically with source selection. Pin a complete source group or select Preserve."); } visited[state] = true;
            }
            minimum = 0;
            for (i = 0; i < sections.length; i += 1) {
                previousMinimum = minima[i]; minima[i] = Math.max(minima[i], analyses[i].minimumPhrases);
                if (referenceMode && constrained && !fixed[i]) {
                    while (minima[i] <= REFERENCE_MAX_PHRASES && !repeatPeriodsFit(analyses[i].repeat, minima[i] * model.phraseBeats)) { minima[i] += 1; }
                }
                if (referenceMode && minima[i] > previousMinimum && warnings) { warnings.push(sectionDisplay(sections[i]) + ": expanded to " + (minima[i] * 8) + " bars to preserve complete source material and legal whole repeat periods."); }
                if (fixed[i] && sections[i].bars / 8 < minima[i]) { fixedFailure(i, minima[i]); }
                values[i] = fixed[i] ? sections[i].bars / 8 : minima[i]; minimum += values[i];
            }
            if (referenceMode && (minimum > REFERENCE_MAX_PHRASES || target > REFERENCE_MAX_PHRASES)) { fail("Whole source material exceeds the bounded 512-phrase Reference planning budget; no source clips will be cropped."); }
            if (minimum > target) { if (referenceMode) { target = minimum; } else { budgetFailure(minimum); } }
            if (constrained && !fixed.every(function (value) { return value; }) && (!referenceMode || minimum !== target)) { values = allocateRepeatValues(analyses, values, priors, priorTotal, target, fixed, model.phraseBeats); }
            else for (i = minimum; i < target; i += 1) {
                winner = -1; bestNumerator = 0;
                for (j = 0; j < values.length; j += 1) {
                    if (fixed[j]) { continue; }
                    numerator = (2 * values[j] + 1) * priorTotal - 2 * target * priors[j];
                    if (winner < 0 || numerator * priors[winner] < bestNumerator * priors[j]) { winner = j; bestNumerator = numerator; }
                }
                if (winner < 0) { if (warnings) { warnings.push("All sections are locked; the existing total duration was retained."); } break; }
                values[winner] += 1;
            }
            for (i = 0; i < sections.length; i += 1) { if (!fixed[i]) { sections[i].bars = values[i] * 8; } }
            analyses = analyzeSections(model, sections, overrides, options).sections; changed = false;
            for (i = 0; i < sections.length; i += 1) {
                if (analyses[i].minimumPhrases > values[i] || !repeatPeriodsFit(analyses[i].repeat, values[i] * model.phraseBeats)) { if (fixed[i]) { fixedFailure(i, analyses[i].minimumPhrases); } changed = true; }
            }
        } while (changed);
    }
    function makeSections(model, options) {
        options = options || {};
        var preset = guidedPreset(own(options, "shape") ? options.shape : "classic"), minutes = own(options, "minutes") ? options.minutes : preset.minutes, drops = own(options, "drops") ? options.drops : preset.drops, breaks = own(options, "breaks") ? options.breaks : Math.min(preset.breaks, drops), sections = [], i, target, lower, upper, fixed = [];
        validateSnapshot(model.snapshot);
        if (!finite(minutes) || minutes < 3 || minutes > 7) { fail("Target duration must be 3 to 7 minutes."); }
        if (!integer(drops) || drops < 1 || drops > 4) { fail("Drop count must be 1–4."); }
        if (typeof breaks === "boolean") { breaks = breaks ? drops : 0; }
        if (!integer(breaks) || breaks < 0 || breaks > drops) { fail("Break count must be between 0 and the Drop count."); }
        function add(type) { sections.push({ id: "s" + (sections.length + 1), type: type, bars: 8, enabled: true }); }
        add("INTRO"); if (preset.shape === "groove-first") { add("GROOVE"); } add("BUILD");
        for (i = 0; i < drops; i += 1) { if (i) { add("GROOVE"); } if (i >= drops - breaks) { add("BREAK"); } add("DROP"); }
        add("OUTRO");
        lower = Math.ceil(3 * model.snapshot.tempo / model.phraseBeats - EPS);
        upper = Math.floor(7 * model.snapshot.tempo / model.phraseBeats + EPS);
        target = Math.min(upper, Math.max(lower, Math.round(minutes * model.snapshot.tempo / model.phraseBeats)));
        if (upper < lower) { fail("The current tempo and time signature cannot fit a 3 to 7 minute structure into whole 8-bar phrases."); }
        for (i = 0; i < sections.length; i += 1) {
            fixed.push(preset.shape === "dj-edit" && (sections[i].type === "INTRO" || sections[i].type === "OUTRO"));
            if (fixed[i]) { sections[i].bars = 32; }
        }
        allocateSectionLengths(model, sections, {}, options, target, fixed, function (index, minimum) { fail("DJ Edit requires 32-bar Intro and Outro sections, but " + sectionName(sections[index].type) + " needs " + (minimum * 8) + " bars to preserve complete source material. Narrow source scope or turn off the relevant track; source clips will not be cropped."); }, function (minimum) { fail("The target has only " + target + " 8-bar phrases, but complete source material requires at least " + minimum + ". Increase duration, reduce sections or narrow the source scope. Material that cannot fit the budget will not be cropped."); });
        validateSections(sections);
        return sections;
    }
    function referenceTiming(model, sections) {
        var tempo = null, origin = Infinity, complete = true, missing = [], referenceSeconds = 0, referenceBeats = 0, cursor = 0, bar = model.phraseBeats / 8;
        sections.forEach(function (s) { if (!s.reference) { complete = false; missing.push(s.id); return; } referenceMetadata(s.reference); if (tempo === null) { tempo = s.reference.tempoBpm; } else if (tempo !== s.reference.tempoBpm) { complete = false; } origin = Math.min(origin, s.reference.startSeconds); });
        var rows = sections.map(function (s) {
            var duration = s.bars * bar, row = { id: s.id, label: s.label, targetStartBeat: cursor, targetEndBeat: cursor + duration, targetDurationBeats: duration, targetStartSeconds: cursor * 60 / model.snapshot.tempo, targetEndSeconds: (cursor + duration) * 60 / model.snapshot.tempo, targetDurationSeconds: duration * 60 / model.snapshot.tempo }, r = s.reference;
            if (r) {
                var seconds = r.endSeconds - r.startSeconds, beats = seconds * r.tempoBpm / 60;
                row.referenceTempoBpm = r.tempoBpm; row.referenceStartSeconds = r.startSeconds; row.referenceEndSeconds = r.endSeconds; row.referenceDurationSeconds = seconds;
                row.referenceStartBeat = (r.startSeconds - origin) * r.tempoBpm / 60; row.referenceEndBeat = (r.endSeconds - origin) * r.tempoBpm / 60; row.referenceDurationBeats = beats;
                row.idealTargetDurationSeconds = beats * 60 / model.snapshot.tempo; row.durationDeltaBeats = duration - beats; row.durationDeltaSeconds = row.targetDurationSeconds - row.idealTargetDurationSeconds;
                row.startDeltaBeats = cursor - row.referenceStartBeat; row.endDeltaBeats = cursor + duration - row.referenceEndBeat; referenceSeconds += seconds; referenceBeats += beats;
            } else { row.referenceAvailable = false; }
            cursor += duration; return row;
        });
        var result = { complete: complete, gridBars: 8, maximumPhrases: REFERENCE_MAX_PHRASES, referenceTempoBpm: tempo, targetTempoBpm: model.snapshot.tempo, referenceOriginSeconds: origin === Infinity ? null : origin, targetDurationBeats: cursor, targetDurationSeconds: cursor * 60 / model.snapshot.tempo, segments: rows, unmappedSectionIds: missing };
        if (complete) { result.referenceDurationSeconds = referenceSeconds; result.referenceDurationBeats = referenceBeats; result.idealTargetDurationSeconds = referenceBeats * 60 / model.snapshot.tempo; result.durationDeltaBeats = cursor - referenceBeats; result.durationDeltaSeconds = result.targetDurationSeconds - result.idealTargetDurationSeconds; }
        else { result.reason = "Some edited sections have no original reference interval, or their reference BPM differs; no complete duration-match claim is available."; }
        return result;
    }
    function makeReferenceSections(model, spec, options, overrides) {
        options = options || {}; overrides = overrides || {}; validateSnapshot(model.snapshot);
        if (!spec || typeof spec !== "object" || array(spec) || Object.keys(spec).some(function (name) { return ["tempoBpm", "segments"].indexOf(name) < 0; }) || !finite(spec.tempoBpm) || spec.tempoBpm <= 0 || spec.tempoBpm > 400 || !array(spec.segments) || spec.segments.length < 1 || spec.segments.length > 64) { fail("Reference spec requires BPM greater than 0 and at most 400, and 1–64 segments only."); }
        var protectedIds = combinedProtection(model.snapshot, [own(model, "protectedTrackIds") ? model.protectedTrackIds : [], own(model.snapshot, "protectedTrackIds") ? model.snapshot.protectedTrackIds : []]);
        if (hasId(protectedIds, model.snapshot.hostTrackId)) { fail("A protected track cannot receive section rulers."); }
        model.tracks.forEach(function (track) { if (hasId(protectedIds, track.id)) { fail("Protected reference material was reintroduced into the source model."); } });
        var seen = {}, sections = [], energyArc = {}, nextOptions = clone(options), warnings = [], target = 0, idealTotal = 0, previousEnd = null, lockMaps = options.locks, lockedAny = false;
        spec.segments.forEach(function (segment) {
            if (!segment || typeof segment !== "object" || array(segment) || Object.keys(segment).some(function (name) { return ["id", "label", "startSeconds", "endSeconds", "energy"].indexOf(name) < 0; }) || !referenceId(segment.id) || own(seen, key(segment.id)) || !referenceLabel(segment.label)) { fail("Reference segments need unique stable IDs, short labels and only original timing/energy fields."); }
            var metadata = { tempoBpm: spec.tempoBpm, startSeconds: segment.startSeconds, endSeconds: segment.endSeconds, energy: segment.energy }; referenceMetadata(metadata);
            if (previousEnd !== null && Math.abs(segment.startSeconds - previousEnd) > EPS) { fail("Reference segments must be contiguous and ordered; gaps or overlaps require explicit segments."); }
            seen[key(segment.id)] = true; previousEnd = segment.endSeconds;
            var idealPhrases = (segment.endSeconds - segment.startSeconds) * spec.tempoBpm / 60 / model.phraseBeats;
            // Project the soft reference duration onto the nearest 8-bar grid
            // (half ties upward). A slight boundary/tempo error must not double
            // a complete 8-bar phrase. The allocator below still expands for
            // whole sources/repeat periods, and original timing stays intact.
            var phrases = Math.max(1, Math.round(idealPhrases)); target += phrases; idealTotal += idealPhrases;
            if (target > REFERENCE_MAX_PHRASES || idealTotal > REFERENCE_MAX_PHRASES + EPS) { fail("Reference duration exceeds the bounded 512-phrase planning budget."); }
            sections.push({ id: segment.id, type: "REFERENCE", label: segment.label, bars: phrases * 8, enabled: true, reference: metadata });
            var energy = options.energyArc && own(options.energyArc, String(segment.id)) ? options.energyArc[String(segment.id)] : segment.energy;
            if (!finite(energy) || energy < 0 || energy > 1) { fail("Section energy targets must be numbers from 0 to 1."); } energyArc[String(segment.id)] = energy;
        });
        nextOptions.energyArc = clone(energyArc); delete nextOptions.locks;
        validateSections(sections);
        if (typeof lockMaps !== "undefined") {
            if (!lockMaps || typeof lockMaps !== "object" || array(lockMaps)) { fail("Locks must contain section and track maps."); }
            ["sections", "tracks"].forEach(function (kind) { var map = lockMaps[kind] || {}; if (!map || typeof map !== "object" || array(map)) { fail("Locks must contain section and track maps."); } Object.keys(map).forEach(function (id) { var found = kind === "sections" ? sections.some(function (s) { return same(s.id, id); }) : model.tracks.some(function (t) { return same(t.id, id); }); if (typeof map[id] !== "boolean" || !found) { fail("A lock refers to an unavailable " + kind + " ID: " + id + "."); } lockedAny = lockedAny || map[id]; }); });
        }
        var plan;
        if (lockedAny) {
            sections.forEach(function (s) { var prior = nextOptions.currentPlan && array(nextOptions.currentPlan.sections) && nextOptions.currentPlan.sections.filter(function (p) { return same(p.id, s.id); })[0]; if ((lockMaps.sections || {})[String(s.id)] === true && prior && prior.type === s.type && prior.label === s.label && prior.enabled === s.enabled && sameReferenceMetadata(prior.reference, s.reference)) { s.bars = Math.max(s.bars, prior.bars); } });
            var retained = regenerateUnlocked(model, sections, overrides, nextOptions, lockMaps); sections = retained.sections; plan = retained.plan; warnings = warnings.concat(retained.warnings);
        } else {
            allocateSectionLengths(model, sections, overrides, nextOptions, target, sections.map(function () { return false; }), function () { fail("A reference section cannot preserve its complete source material."); }, function () { fail("Reference material exceeds the bounded planning budget."); }, warnings);
            plan = makePlan(model, sections, overrides, nextOptions);
        }
        var timing = referenceTiming(model, sections);
        if (Math.abs(timing.durationDeltaBeats) > EPS) { warnings.push(referenceTimingWarning(timing)); }
        warnings.forEach(function (warning) { if (plan.warnings.indexOf(warning) < 0) { plan.warnings.push(warning); } }); plan.summary.warningCount = plan.warnings.length;
        return { sections: sections, energyArc: energyArc, timing: timing, warnings: warnings, plan: plan };
    }
    function checkedIndex(sections, index) { validateSections(sections); if (!integer(index) || index < 0 || index >= sections.length) { fail("The selected section does not exist."); } }
    function moveSection(sections, index, delta) {
        checkedIndex(sections, index);
        if (!integer(delta) || index + delta < 0 || index + delta >= sections.length) { fail("The section cannot be moved to that position."); }
        var out = cloneSections(sections), item = out.splice(index, 1)[0]; out.splice(index + delta, 0, item); validateSections(out); return out;
    }
    function addSection(sections, index, type) {
        checkedIndex(sections, index);
        var out = cloneSections(sections), ids = {}, number = 1, i;
        for (i = 0; i < out.length; i += 1) { ids[key(out[i].id)] = true; }
        while (own(ids, key("s" + number))) { number += 1; }
        var inserted = { id: "s" + number, type: type, bars: 8, enabled: true }; if (type === "REFERENCE") { inserted.label = "Reference"; }
        out.splice(index + 1, 0, inserted); validateSections(out); return out;
    }
    function removeSection(sections, index) { checkedIndex(sections, index); var out = cloneSections(sections); out.splice(index, 1); validateSections(out); return out; }
    function resizeSection(sections, index, deltaBars) {
        checkedIndex(sections, index);
        if (!integer(deltaBars) || deltaBars % 8 !== 0) { fail("Section length can only change in 8-bar increments."); }
        var out = cloneSections(sections); out[index].bars += deltaBars; validateSections(out); return out;
    }
    function hasId(ids, id) { var i; for (i = 0; i < ids.length; i += 1) { if (same(ids[i], id)) { return true; } } return false; }
    function clipsInBlock(track, block) {
        var matches = [], i, c;
        for (i = 0; i < track.clips.length; i += 1) {
            c = track.clips[i];
            if (overlap(c.start, c.end, block.start, block.end)) { matches.push(c); }
        }
        return matches;
    }
    function appendCopy(copies, track, source, start) {
        copies.push({ trackId: track.id, sourceId: source.id, start: start, end: start + source.end - source.start, sourceStart: source.start, sourceEnd: source.end, name: source.name, color: source.color });
        if (copies.length > 10000) { fail("The plan exceeds 10000 whole-clip copies. Use longer source clips or fewer sections."); }
    }
    function normalizedSettings(model, settings) {
        var result = { kickTrackId: own(settings, "kickTrackId") ? settings.kickTrackId : (model.kickTrackId || 0), kickAware: own(settings, "kickAware") ? settings.kickAware === true : model.kickAware === true,
            repeatTail: own(settings, "repeatTail") ? settings.repeatTail : "preserve", kickFromStart: own(settings, "kickFromStart") ? settings.kickFromStart === true : true, shape: own(settings, "shape") ? settings.shape : "classic", fullness: own(settings, "fullness") ? settings.fullness : "auto", trackPolicies: {}, referenceCells:own(settings,"referenceCells")?settings.referenceCells:{} }, policies = own(settings, "trackPolicies") ? settings.trackPolicies : {};
        if(!result.referenceCells||typeof result.referenceCells!=="object"||array(result.referenceCells)||Object.keys(result.referenceCells).length>2048){fail("Reference activity cells must be a bounded object.");}
        Object.keys(result.referenceCells).forEach(function(k){if(typeof result.referenceCells[k]!=="boolean"){fail("Reference activity cells must contain Boolean values.");}});
        if (own(settings, "kickAware") && typeof settings.kickAware !== "boolean") { fail("Kick-aware selection must be Boolean."); }
        if (result.repeatTail !== "preserve" && result.repeatTail !== "section-end") { fail("Repeat tail must be preserve or section-end."); }
        guidedPreset(result.shape);
        if (["auto", "lean", "full"].indexOf(result.fullness) < 0) { fail("Fullness must be auto, lean or full."); }
        if (!policies || typeof policies !== "object" || array(policies)) { fail("Track policies must be an object keyed by source track ID."); }
        Object.keys(policies).forEach(function (id) {
            if (!model.tracks.some(function (track) { return same(track.id, id); })) { fail("Track policy refers to an unavailable source track: " + id + "."); }
            if (["auto", "always", "never"].indexOf(policies[id]) < 0) { fail("Track policy must be auto, always or never: " + id + "."); }
            result.trackPolicies[key(id)] = policies[id];
        });
        if (result.kickTrackId !== 0 && result.kickTrackId !== null && typeof result.kickTrackId !== "undefined" && !model.tracks.some(function (track) { return same(track.id, result.kickTrackId); })) { fail("The selected kick track is unavailable as source material. Select an eligible track again."); }
        return result;
    }
    function guidedEntry(track, section, settings, beforeFirstDrop, grooveStarted) {
        return settings.shape === "groove-first" && grooveStarted && beforeFirstDrop && section.type !== "BREAK" && section.type !== "INTRO" && (track.role === "kick" || track.role === "bass" || same(track.id, settings.kickTrackId));
    }
    function validateReferenceCells(model,sections,settings) {
        var values=settings.referenceCells||{},keys=Object.keys(values);
        if(keys.length&&!referenceSections(sections)){fail("Reference activity cells are only valid for a Reference structure.");}
        keys.forEach(function(cell){var split=cell.lastIndexOf(":"),trackId=cell.slice(0,split),sectionId=cell.slice(split+1);
            if(split<1||!model.tracks.some(function(t){return same(t.id,trackId);})||!sections.some(function(s){return same(s.id,sectionId);})){fail("Reference activity refers to an unavailable material track or section: "+cell+".");}
        });
    }
    function automatic(track, section, block, settings, beforeFirstDrop, grooveStarted, model) {
        var kind = track.role === "kick" ? "drums" : track.role, sectionBeats = section.bars * (model.phraseBeats / 8), fitWindow;
        if (["bass", "drums", "harmony", "lead", "fx", "other"].indexOf(kind) < 0) { fail("Track '" + track.name + "' has an invalid role. Select it again."); }
        if (!section.enabled) { return false; }
        if (section.type === "REFERENCE") { var referenceKey=String(track.id)+":"+String(section.id);return own(settings.referenceCells,referenceKey)?settings.referenceCells[referenceKey]:hasId(block.activeTrackIds, track.id); }
        if (guidedEntry(track, section, settings, beforeFirstDrop, grooveStarted)) { return true; }
        if (same(track.id, settings.kickTrackId)) {
            if (section.type === "INTRO") { return settings.kickFromStart; }
            if (section.type === "BREAK" || section.type === "OUTRO" || (beforeFirstDrop && !settings.kickFromStart)) { return false; }
        }
        if (!hasId(block.activeTrackIds, track.id)) { return false; }
        if (section.type === "DROP") { return true; }
        if (section.type === "BREAK") {
            if (kind === "harmony" || kind === "fx" || kind === "other") { return true; }
            if (kind === "drums" && !same(track.id, settings.kickTrackId)) {
                fitWindow = closeWindow([track], block.start, block.end, model.phraseBeats, model.sourceWindowBeats);
                return fitWindow.end - fitWindow.start <= sectionBeats + EPS;
            }
            return false;
        }
        if (section.type === "BUILD" && kind === "bass") {
            fitWindow = closeWindow([track], block.start, block.end, model.phraseBeats, model.sourceWindowBeats);
            return fitWindow.end - fitWindow.start <= sectionBeats + EPS;
        }
        if (section.type === "BUILD") { return kind !== "lead"; }
        if (settings.fullness === "full") { return true; }
        if (section.type === "GROOVE") { return kind !== "lead" && kind !== "fx"; }
        return kind !== "bass" && kind !== "lead";
    }
    function automaticTracks(model, section, block, settings, beforeFirstDrop, grooveStarted) {
        var candidates = model.tracks.filter(function (track) { return automatic(track, section, block, settings, beforeFirstDrop, grooveStarted, model); }), priorities;
        if (settings.fullness !== "lean" || section.type === "DROP" || section.type === "BREAK") { return candidates.map(function (track) { return track.id; }); }
        priorities = section.type === "GROOVE" ? ["kick", "bass", "drums", "harmony", "other", "lead", "fx"] : (section.type === "BUILD" ? ["drums", "kick", "fx", "harmony", "other", "bass", "lead"] : ["drums", "kick", "harmony", "other", "fx", "bass", "lead"]);
        candidates.sort(function (a, b) { return priorities.indexOf(a.role) - priorities.indexOf(b.role) || a.index - b.index || (String(a.id) < String(b.id) ? -1 : (same(a.id, b.id) ? 0 : 1)); });
        var selected = candidates.slice(0, Math.ceil(candidates.length / 2)).map(function (track) { return track.id; });
        candidates.forEach(function (track) {
            if(section.type==="REFERENCE"&&settings.referenceCells[String(track.id)+":"+String(section.id)]===true&&!hasId(selected,track.id)){selected.push(track.id);}
            if ((same(track.id, settings.kickTrackId) && section.type === "INTRO" && settings.kickFromStart) || guidedEntry(track, section, settings, beforeFirstDrop, grooveStarted)) { if (!hasId(selected, track.id)) { selected.push(track.id); } }
        });
        return selected;
    }
    function targetEnergy(section, sections, settings) {
        var target = section.type === "REFERENCE" ? (section.reference ? section.reference.energy : 0.5) : { INTRO: 0.18, BUILD: 0.55, BREAK: 0.12, DROP: 0.9, GROOVE: 0.65, OUTRO: 0.2 }[section.type], drops = 0, number = 0, i;
        for (i = 0; i < sections.length; i += 1) { if (sections[i].type === "DROP" && sections[i].enabled) { drops += 1; if (i <= sections.indexOf(section)) { number += 1; } } }
        if (section.type === "DROP" && drops > 1) { target = 0.85 + 0.15 * (number - 1) / (drops - 1); }
        if (settings.shape === "groove-first" && section.type === "GROOVE") { target = 0.72; }
        if (settings.shape === "dj-edit" && (section.type === "INTRO" || section.type === "OUTRO")) { target = 0.32; }
        if (settings.energyArc && own(settings.energyArc, String(section.id))) { target = settings.energyArc[String(section.id)]; if (!finite(target) || target < 0 || target > 1) { fail("Section energy targets must be numbers from 0 to 1."); } }
        return section.enabled ? target : 0;
    }
    function pinnedBlock(model, section, settings) {
        var map = settings.sourceBlockBySection || {}, pin, i;
        if (!own(map, String(section.id))) { return null; }
        pin = map[String(section.id)];
        if (integer(pin) && pin >= 0 && pin < model.blocks.length) { return pin; }
        if (pin && finite(pin.start) && finite(pin.end)) { for (i = 0; i < model.blocks.length; i += 1) { if (Math.abs(model.blocks[i].start - pin.start) <= EPS && Math.abs(model.blocks[i].end - pin.end) <= EPS) { return i; } } }
        fail("Locked source block for section " + section.id + " is unavailable. Read the original material or unlock this section.");
    }
    // Compare resolved whole windows and clip identities, never source-block labels.
    function sourceMaterialSignature(model, sources) {
        return JSON.stringify(sources.map(function (source) {
            var track = model.tracks.filter(function (entry) { return same(entry.id, source.trackId); })[0], window = source.window;
            return [source.trackId, window.start, window.end, clipsInBlock(track, window).map(function (clip) { return [clip.id, clip.start, clip.end]; })];
        }));
    }
    function repeatPeriodsFit(repeat, duration) {
        if (!repeat || repeat.mode !== "section-end") { return true; }
        var music = duration - repeat.finalStopBeats;
        return repeat.periods.every(function (entry) { var count = music / entry.periodBeats; return count >= 1 - EPS && Math.abs(count - Math.round(count)) <= EPS; });
    }
    function completeKickWindow(model, track, block) {
        var matches = clipsInBlock(track, block); if (!matches.length) { matches = [track.clips[0]]; }
        var a = Math.min.apply(null, matches.map(function (clip) { return clip.start; })), b = Math.max.apply(null, matches.map(function (clip) { return clip.end; }));
        var phrase = model.phraseBeats, bar = phrase / 8, anchor = Math.floor(a / (phrase / 2)) * (phrase / 2), quantum = bar, start, end, window;
        for (var bars = 1; bars <= 8; bars += 1) {
            if (8 % bars !== 0) { continue; } quantum = bar * bars; start = Math.floor((a + EPS) / quantum) * quantum; end = start + quantum;
            if (Math.abs(start - anchor) <= EPS && b <= end + EPS) { window = closeWindow([track], start, end, phrase, quantum); window.quantumBeats = quantum; return window; }
        }
        window = closeWindow([track], Math.min(anchor, a), b, phrase, bar); window.quantumBeats = bar; return window;
    }
    function repeatSources(model, section, block, sources, settings) {
        var phrase = model.phraseBeats, bar = phrase / 8, stop = Infinity, minimum = 1, periods = [], active = [], special = settings.kickAware || settings.repeatTail === "section-end";
        sources.forEach(function (source) {
            var track = model.tracks.filter(function (entry) { return same(entry.id, source.trackId); })[0], window = clone(source.window), pinnedRepeat = source.pinned && window.repeatMeta, context, matches, a, b;
            if (pinnedRepeat && (!finite(pinnedRepeat.periodBeats) || Math.abs(pinnedRepeat.periodBeats - (window.end - window.start)) > EPS || !finite(pinnedRepeat.finalStopBeats) || pinnedRepeat.finalStopBeats < 0 || !pinnedRepeat.context || !finite(pinnedRepeat.context.start) || !finite(pinnedRepeat.context.end) || pinnedRepeat.context.end <= pinnedRepeat.context.start)) { fail("Locked repeat metadata is invalid. Restore the preview or unlock the source."); }
            if (source.pinned && (pinnedRepeat ? pinnedRepeat.mode : "preserve") !== settings.repeatTail) { fail("Locked repeat schedule uses a different tail mode. Unlock the material before changing repeat tails."); }
            if (settings.kickAware && same(track.id, settings.kickTrackId) && !source.pinned) {
                window = completeKickWindow(model, track, block);
            }
            if (special || pinnedRepeat) {
                a = pinnedRepeat ? pinnedRepeat.context.start : Math.floor(window.start / phrase) * phrase;
                b = pinnedRepeat ? pinnedRepeat.context.end : Math.ceil((window.end - EPS) / phrase) * phrase;
                context = closeWindow([track], a, b, phrase, model.sourceWindowBeats);
                if (pinnedRepeat && (Math.abs(context.start - a) > EPS || Math.abs(context.end - b) > EPS)) { fail("Locked repeat context changed. Unlock the material before changing the group boundaries."); }
            } else { context = clone(window); }
            matches = clipsInBlock(track, context);
            var last = Math.max.apply(null, matches.map(function (clip) { return clip.end; }));
            if (!matches.length || !finite(last)) { fail("Repeat source context has no complete material."); }
            stop = Math.min(stop, Math.max(0, context.end - last));
            active.push({ trackId: source.trackId, track: track, window: window, context: context, pinned: source.pinned, pinnedRepeat: pinnedRepeat });
        });
        stop = settings.repeatTail === "section-end" && active.length ? stop : 0;
        if (Math.abs(stop / bar - Math.round(stop / bar)) > EPS) { fail("The final stop boundary is not aligned to a whole bar. Complete clips cannot be cropped to force a repeat period."); }
        active.forEach(function (source) {
            var window = source.window, matches = clipsInBlock(source.track, window), last = Math.max.apply(null, matches.map(function (clip) { return clip.end; }));
            if (source.pinnedRepeat && Math.abs(source.pinnedRepeat.finalStopBeats - stop) > EPS) { fail("Locked repeat tail conflicts with the current complete source context. Unlock the material before changing its final stop."); }
            if (!source.pinned && stop > EPS && window.end - last >= stop - EPS && window.end - stop > window.start + EPS) {
                window.end -= stop; window.quantumBeats = bar; window.phraseCount = Math.max(1, Math.ceil((window.end - window.start - EPS) / phrase));
                window.clipIds = clipsInBlock(source.track, window).map(function (clip) { return clip.id; });
            }
            var period = window.end - window.start, detail = { mode: settings.repeatTail, periodBeats: period, finalStopBeats: stop,
                context: { start: source.context.start, end: source.context.end }, pinned: !!source.pinned,
                reason: source.pinned ? "Pinned complete source window and repeat interpretation retained" : (settings.repeatTail === "section-end" ? "Only the proven common empty phrase tail is reserved once at section end; leading and internal source silence stays in every complete period" : (settings.kickAware && same(source.trackId, settings.kickTrackId) ? "Independent complete Kick period; other tracks keep their complete source windows" : "Complete source window repeated with original silence")) };
            if (special || source.pinnedRepeat) { window.repeatMeta = clone(detail); }
            periods.push({ trackId: source.trackId, periodBeats: period, finalStopBeats: stop, pinned: !!source.pinned, sourceWindow: { start: window.start, end: window.end } });
            source.repeat = detail; source.window = window;
            minimum = Math.max(minimum, Math.ceil((period + stop - EPS) / phrase));
        });
        var repeat = { mode: settings.repeatTail, finalStopBeats: stop, musicBeats: section.bars * bar - stop, periods: periods,
            reason: active.length ? (settings.repeatTail === "section-end" ? "Common whole-source trailing stop retained only at section end; no clip splitting or stretching" : "Original repeat-tail behavior preserved") : "No active musical sources; ruler time retained" };
        return { sources: active, repeat: repeat, minimumPhrases: minimum, fits: minimum <= section.bars / 8 && repeatPeriodsFit(repeat, section.bars * bar) };
    }
    function candidateMaterial(model, section, block, options, overrides, beforeDrop, grooveStarted) {
        var settings = normalizedSettings(model, options), autoIds = automaticTracks(model, section, block, settings, beforeDrop, grooveStarted), normal = [], sources = [], minimum = 1, i, t, cellKey, policy, on, window;
        try {
            for (i = 0; i < model.tracks.length; i += 1) {
                t = model.tracks[i]; cellKey = String(t.id) + ":" + String(section.id); policy = settings.trackPolicies[key(t.id)] || "auto";
                on = policy === "never" ? false : (own(overrides, cellKey) ? overrides[cellKey] : policy === "always" || hasId(autoIds, t.id));
                if (options.lockedCells && own(options.lockedCells, cellKey)) { on = options.lockedCells[cellKey]; }
                if (!on || !section.enabled) { continue; }
                if (options.sourceWindowByCell && options.sourceWindowByCell[cellKey]) { window = options.sourceWindowByCell[cellKey]; sources.push({ trackId: t.id, window: window, pinned: true }); minimum = Math.max(minimum, (window.end - window.start) / model.phraseBeats); }
                else if (settings.kickAware && same(t.id, settings.kickTrackId)) { sources.push({ trackId: t.id, window: completeKickWindow(model, t, block) }); }
                else if (clipsInBlock(t, block).length) { normal.push(t); }
                else { window = closeWindow([t], t.clips[0].start, t.clips[0].end, model.phraseBeats, model.sourceWindowBeats); sources.push({ trackId: t.id, window: window }); minimum = Math.max(minimum, window.phraseCount); }
            }
            if (normal.length) {
                window = closeWindow(normal, block.start, block.end, model.phraseBeats, model.sourceWindowBeats); minimum = Math.max(minimum, window.phraseCount);
                normal.forEach(function (track) { sources.push({ trackId: track.id, window: window }); });
            }
            sources.sort(function (a, b) { return Number(a.trackId) - Number(b.trackId); });
            var resolved = repeatSources(model, section, block, sources, settings), kickKey = String(settings.kickTrackId) + ":" + String(section.id);
            sources = resolved.sources;
            var kickRequired = settings.kickAware && !!settings.kickTrackId && section.type === "DROP" && section.enabled && (settings.trackPolicies[key(settings.kickTrackId)] || "auto") !== "never" && overrides[kickKey] !== false && !(options.lockedCells && options.lockedCells[kickKey] === false);
            return { fits: resolved.fits, minimumPhrases: resolved.minimumPhrases, repeat: resolved.repeat, signature: sourceMaterialSignature(model, sources), activeCount: sources.length, activeTrackIds: sources.map(function (source) { return source.trackId; }),
                kickRequired: kickRequired, kickPresent: sources.some(function (source) { return same(source.trackId, settings.kickTrackId); }),
                energy: sectionEnergy(model, sources.map(function (source) { return { on: true, trackId: source.trackId, sourceWindow: source.window }; }), options) };
        } catch (e) { return null; }
    }
    function candidateFitsSection(model, section, block, options, overrides, beforeDrop, grooveStarted) {
        var material = candidateMaterial(model, section, block, options, overrides, beforeDrop, grooveStarted);
        return material !== null && material.fits;
    }
    function varySuccessiveDrops(model, sections, settings, overrides, selections, retainedTracks) {
        var previous = null, uses = {}, materials, low, high, optimized = settings.optimizeEnergy === true || own(settings, "variant"), i, j, material, candidate, best, bestScore, score, target, repeated, needsKick;
        overrides = overrides || {};
        for (i = 0; i < sections.length; i += 1) {
            if (sections[i].type !== "DROP" || !sections[i].enabled) { continue; }
            materials = model.blocks.map(function (block) { return candidateMaterial(model, sections[i], block, settings, overrides, false, false); });
            material = materials[selections[i].index];
            if (!material) { continue; }
            repeated = material.activeCount > 0 && previous !== null && material.signature === previous;
            needsKick = material.kickRequired && !material.kickPresent && materials.some(function (entry) { return entry && entry.kickPresent; });
            if ((!material.activeCount || repeated || needsKick) && pinnedBlock(model, sections[i], settings) === null) {
                low = 1; high = 0;
                materials.forEach(function (entry) { if (entry && entry.fits && entry.activeCount) { low = Math.min(low, entry.energy.score); high = Math.max(high, entry.energy.score); } });
                best = -1; bestScore = Infinity; target = low + selections[i].targetEnergy * (high - low);
                for (j = 0; j < model.blocks.length; j += 1) {
                    candidate = materials[j];
                    if (!candidate || !candidate.fits || !candidate.activeCount || (repeated && candidate.signature === previous) || (material.kickRequired && !candidate.kickPresent)) { continue; }
                    if (retainedTracks && !(retainedTracks[key(sections[i].id)] || []).every(function (id) { return hasId(candidate.activeTrackIds, id); })) { continue; }
                    if (optimized) {
                        score = Math.abs(candidate.energy.score - target) + (uses[key(j)] || 0) * 0.035 + (settings.variant === "B" ? model.blocks.length - 1 - j : j) * 0.0000001;
                        if (score < bestScore - EPS / 100) { best = j; bestScore = score; }
                    } else if (best < 0 || compareBlocks(model.blocks[j], model.blocks[best], false) < 0) { best = j; }
                }
                if (best >= 0) {
                    selections[i].index = best;
                    selections[i].reason = (repeated ? "Drop variation: different complete source copies or active layers from the previous Drop; " : "Drop uses available active material after participation; ") + (optimized ? "best available target-energy fit" : "highest available density") + ", preserving participation, source windows and locks";
                    material = materials[best];
                } else if (model.blocks.length > 1) { selections[i].reason += "; no different complete source group fits the current participation and lock constraints; reused unchanged"; }
            }
            previous = material.signature; uses[key(selections[i].index)] = (uses[key(selections[i].index)] || 0) + 1;
        }
        return selections;
    }
    function optimizedBlocks(model, sections, settings, overrides) {
        var variant = own(settings, "variant") ? settings.variant : "A", estimates, materials, low, high, uses = {}, results = [], previous = -1, previousEnergy = 0, previousTarget = 0, i, j, target, targetScore, score, best, bestScore, repeat, direction, pin, chronological, reference = null, tolerance, alternatives, beforeDrop = true, grooveStarted = false, changedSource, hasActive, hasFit, hasKick, referenceAllowed;
        if (variant !== "A" && variant !== "B") { fail("Arrangement variant must be A or B."); }
        overrides = overrides || {};
        if (variant === "B") { var referenceSettings = clone(settings); referenceSettings.variant = "A"; reference = optimizedBlocks(model, sections, referenceSettings, overrides); }
        for (i = 0; i < sections.length; i += 1) {
            if (sections[i].type === "GROOVE") { grooveStarted = true; }
            materials = model.blocks.map(function (block) { return candidateMaterial(model, sections[i], block, settings, overrides, beforeDrop && sections[i].type !== "DROP", grooveStarted); });
            estimates = materials.map(function (material, index) { return material ? material.energy : energyEstimate(model, model.blocks[index], settings); });
            hasKick = materials.some(function (material) { return material && material.kickRequired && material.kickPresent; });
            hasActive = materials.some(function (material) { return material && material.activeCount > 0 && (!hasKick || material.kickPresent); });
            hasFit = materials.some(function (material) { return material && material.activeCount > 0 && material.fits && (!hasKick || material.kickPresent); });
            low = 1; high = 0;
            estimates.forEach(function (estimate, index) { if (!hasActive || (materials[index] && materials[index].activeCount && (!hasFit || materials[index].fits) && (!hasKick || materials[index].kickPresent))) { low = Math.min(low, estimate.score); high = Math.max(high, estimate.score); } });
            target = targetEnergy(sections[i], sections, settings); targetScore = low + target * (high - low); best = -1; bestScore = Infinity; pin = pinnedBlock(model, sections[i], settings);
            tolerance = Math.max(0.08, Math.min(0.28, (high - low) * 0.5)); alternatives = {}; changedSource = false;
            referenceAllowed = reference && materials[reference[i].index] && (!hasActive || materials[reference[i].index].activeCount) && (!hasFit || materials[reference[i].index].fits) && (!hasKick || materials[reference[i].index].kickPresent);
            if (reference && pin === null && sections[i].enabled) {
                for (j = 0; j < model.blocks.length; j += 1) {
                    if (j !== reference[i].index && materials[j] && materials[j].fits && (!hasActive || materials[j].activeCount) && (!hasKick || materials[j].kickPresent) && (!referenceAllowed || ((sections[i].type !== "DROP" || estimates[j].score >= estimates[reference[i].index].score - 0.08) && Math.abs(estimates[j].score - estimates[reference[i].index].score) <= tolerance + EPS))) { alternatives[key(j)] = true; }
                }
                changedSource = Object.keys(alternatives).length > 0;
            }
            for (j = 0; j < model.blocks.length; j += 1) {
                if (pin !== null && pin !== j) { continue; }
                if (pin === null && hasKick && (!materials[j] || !materials[j].kickPresent)) { continue; }
                if (pin === null && hasActive && (!materials[j] || !materials[j].activeCount || (hasFit && !materials[j].fits))) { continue; }
                if (reference && pin === null && j !== reference[i].index && !own(alternatives, key(j))) { continue; }
                repeat = own(uses, key(j)) ? uses[key(j)] : 0;
                direction = previous < 0 ? 0 : Math.max(0, -(target - previousTarget) * (estimates[j].score - previousEnergy));
                score = Math.abs(estimates[j].score - targetScore) + repeat * (variant === "B" ? 0.055 : 0.035) + (previous === j ? 0.025 : 0) + direction * 0.3;
                if (reference && changedSource && j === reference[i].index) { score += tolerance + 0.04; }
                chronological = variant === "B" ? model.blocks.length - 1 - j : j;
                score += chronological * 0.0000001;
                if (score < bestScore - EPS / 100) { best = j; bestScore = score; }
            }
            if (best < 0) { best = pin !== null ? pin : model.fullBlockIndex; }
            if (sections[i].enabled) { uses[key(best)] = (uses[key(best)] || 0) + 1; previous = best; previousEnergy = estimates[best].score; previousTarget = target; }
            results.push({ index: best, targetEnergy: target, reason: pin !== null ? "Locked source block retained; complete source windows are revalidated" : "Variant " + variant + ": target energy " + Math.round(target * 100) + "%, role/audio/MIDI energy " + estimates[best].label + ", with repeat and direction penalties; deterministic chronological " + (variant === "B" ? "reverse" : "forward") + " tie break" + (reference && best !== reference[i].index ? "; an alternative to A within " + Math.round(tolerance * 100) + " energy points, checked for complete-source fit" : "") });
            if (sections[i].type === "DROP" && sections[i].enabled) { beforeDrop = false; }
        }
        return varySuccessiveDrops(model, sections, settings, overrides, results);
    }
    // An exact in-memory source context, not persisted identity or write authority.
    // The transient Always baseline must not be reused after a Read/source change.
    function alwaysSourceContext(model) {
        return JSON.stringify([signature(model.snapshot), model.phraseBeats, model.sourceTiming, model.sourceWindowBeats, model.startBeat, model.protectedTrackIds || [],
            model.tracks.map(function (track) { return [track.id, track.role, track.clips.map(function (clip) { return [clip.id, clip.filePath || clip.file_path || "", clip.analysis || null]; })]; }),
            model.blocks.map(function (block) { return [block.start, block.end, block.activeTrackIds]; })]);
    }
    function alwaysBaselineSelections(model, sections, settings) {
        var baseline = settings.alwaysBaselinePlan, selections = [], cursor = own(settings, "startBeat") ? settings.startBeat : model.startBeat, knownRows = {}, knownSections = {}, bar = model.phraseBeats / 8;
        if (!baseline || baseline.alwaysSourceContext !== alwaysSourceContext(model) || !array(baseline.sections) || baseline.sections.length !== sections.length || !array(baseline.matrix) || baseline.matrix.length !== model.tracks.length || !array(baseline.copies) || baseline.copies.length > 10000 || !array(baseline.rulers) || baseline.rulers.length !== sections.length || baseline.start !== cursor) { fail("Always baseline is missing, foreign or stale. Read the material and create a fresh preview before changing WHO."); }
        sections.forEach(function (section, index) {
            var old = baseline.sections[index], block;
            if (!old || !same(old.id, section.id) || old.type !== section.type || old.bars !== section.bars || old.enabled !== section.enabled || old.start !== cursor || old.end !== cursor + section.bars * bar || (section.type === "REFERENCE" && (old.label !== section.label || !sameReferenceMetadata(old.reference, section.reference))) || !integer(old.sourceBlockIndex) || !(block = model.blocks[old.sourceBlockIndex]) || !old.sourceBlock || old.sourceBlock.start !== block.start || old.sourceBlock.end !== block.end) { fail("Always baseline section/source differs from the current preview. Restore its structure or Read again."); }
            knownSections[key(section.id)] = old; cursor = old.end;
            var pin = pinnedBlock(model, section, settings);
            if (pin !== null && pin !== old.sourceBlockIndex) { fail("Always baseline conflicts with a locked source block."); }
            selections.push({ index: old.sourceBlockIndex, targetEnergy: targetEnergy(section, sections, settings), reason: "Always retains the reviewed source block and adds complete source material without removing existing participating tracks" });
        });
        if (baseline.end !== cursor) { fail("Always baseline duration differs from the current structure."); }
        baseline.matrix.forEach(function (row) {
            if (!row || own(knownRows, key(row.trackId)) || !model.tracks.some(function (track) { return same(track.id, row.trackId); }) || !array(row.cells) || row.cells.length !== sections.length) { fail("Always baseline has unavailable or duplicated source rows."); }
            knownRows[key(row.trackId)] = row; var cells = {};
            row.cells.forEach(function (cell) {
                if (!cell || !same(cell.trackId, row.trackId) || !own(knownSections, key(cell.sectionId)) || own(cells, key(cell.sectionId)) || typeof cell.on !== "boolean") { fail("Always baseline has invalid or duplicated participation cells."); }
                cells[key(cell.sectionId)] = cell;
                var section = knownSections[key(cell.sectionId)], copies = baseline.copies.filter(function (copy) { return same(copy.trackId, row.trackId) && copy.start >= section.start && copy.start < section.end; });
                if (cell.on !== (copies.length > 0)) { fail("Always baseline participation disagrees with its complete source copies."); }
            });
        });
        baseline.copies.forEach(function (copy) {
            var track = model.tracks.filter(function (t) { return same(t.id, copy.trackId); })[0], source = track && track.clips.filter(function (c) { return same(c.id, copy.sourceId); })[0];
            if (!source || source.start !== copy.sourceStart || source.end !== copy.sourceEnd || Math.abs(copy.end - copy.start - (source.end - source.start)) > EPS || !baseline.sections.some(function (s) { return s.enabled && copy.start >= s.start && copy.end <= s.end + EPS; })) { fail("Always baseline contains missing or changed source copies."); }
        });
        assertNoCollisions(model.snapshot, baseline);
        return selections;
    }
    function selectBlocks(model, sections, settings, overrides) {
        settings = settings || {};
        if (own(settings, "variant") && settings.variant !== "A" && settings.variant !== "B") { fail("Arrangement variant must be A or B."); }
        var hasAlways = Object.keys(settings.trackPolicies || {}).some(function (id) { return settings.trackPolicies[id] === "always"; });
        if (own(settings, "alwaysBaselinePlan")) {
            if (!hasAlways) { fail("An Always baseline is only valid for an explicit Always change."); }
            var reviewed = alwaysBaselineSelections(model, sections, settings), baselineTracks = {};
            sections.forEach(function (section) { baselineTracks[key(section.id)] = []; });
            settings.alwaysBaselinePlan.matrix.forEach(function (row) {
                row.cells.forEach(function (cell) { if (cell.on) { baselineTracks[key(cell.sectionId)].push(row.trackId); } });
            });
            // The reviewed groups are initial choices, not permanent user pins.
            // Adding a fallback can collapse formerly distinct Drop signatures;
            // repair that only with complete candidates retaining every old-on
            // track. varySuccessiveDrops still honours actual source/lock pins.
            return varySuccessiveDrops(model, sections, settings, overrides, reviewed, baselineTracks);
        }
        if (hasAlways) {
            // WHO Always is an addition to Auto, not an input that can rerank
            // source groups and switch other Auto layers off. Never/manual/lock
            // rules retain their existing meaning in this neutral selection.
            var neutral = clone(settings), retained = {}, beforeDrop = true, grooveStarted = false;
            Object.keys(neutral.trackPolicies).forEach(function (id) { if (neutral.trackPolicies[id] === "always") { neutral.trackPolicies[id] = "auto"; } });
            var selected = selectBlocks(model, sections, neutral, overrides);
            selected.forEach(function (selection, index) {
                var section = sections[index]; if (section.type === "GROOVE") { grooveStarted = true; }
                var material = candidateMaterial(model, section, model.blocks[selection.index], settings, overrides || {}, beforeDrop && section.type !== "DROP", grooveStarted);
                retained[key(section.id)] = material ? material.activeTrackIds : [];
                selection.reason += "; Always material is added after policy-neutral source selection";
                if (section.type === "DROP" && section.enabled) { beforeDrop = false; }
            });
            // Recheck real musical signatures after adding fallback material.
            // A repair may add layers, but may not displace a retained layer.
            return varySuccessiveDrops(model, sections, settings, overrides, selected, retained);
        }
        if (settings.optimizeEnergy === true || own(settings, "variant") || referenceSections(sections)) { return optimizedBlocks(model, sections, settings, overrides); }
        var layers = [], peaks = [], i, j, block, winnerPosition = 0, dropNumber = 0, results = [], target, candidates, chosen, reason;
        model.blocks.forEach(function (b) { if (!layers.some(function (d) { return Math.abs(d - b.density) <= EPS; })) { layers.push(b.density); } });
        layers.sort(function (a, b) { return a - b; });
        for (i = 0; i < model.blocks.length; i += 1) { if (Math.abs(model.blocks[i].density - layers[layers.length - 1]) <= EPS) { peaks.push(i); } }
        peaks.sort(function (a, b) { return model.blocks[a].start - model.blocks[b].start; });
        for (i = 0; i < peaks.length; i += 1) { if (peaks[i] === model.fullBlockIndex) { winnerPosition = i; } }
        for (i = 0; i < sections.length; i += 1) {
            if (sections[i].type === "DROP") {
                chosen = peaks[(winnerPosition + dropNumber) % peaks.length]; dropNumber += 1;
                reason = "Peak-density material; Drop " + dropNumber + " rotates through peak blocks in chronological order" + (model.blocks.length === 1 && dropNumber > 1 ? "; only one group is available, reused unchanged" : "");
            } else {
                if (sections[i].type === "BUILD") { target = layers[Math.floor((layers.length - 1) / 2)]; reason = "Build uses the lower median of distinct density layers"; }
                else if (sections[i].type === "GROOVE") { target = layers[Math.max(0, layers.length - 2)]; reason = "Groove uses the highest density layer below the peak; a single layer is reused"; }
                else { target = layers[0]; reason = "Use the lowest density layer, resolving ties by active track count, duration and start"; }
                candidates = [];
                for (j = 0; j < model.blocks.length; j += 1) { if (Math.abs(model.blocks[j].density - target) <= EPS) { candidates.push(j); } }
                chosen = candidates[0];
                for (j = 1; j < candidates.length; j += 1) { if (compareBlocks(model.blocks[candidates[j]], model.blocks[chosen], sections[i].type !== "BUILD" && sections[i].type !== "GROOVE") < 0) { chosen = candidates[j]; } }
            }
            var pinned = pinnedBlock(model, sections[i], settings);
            if (pinned !== null) { chosen = pinned; reason = "Locked source block retained"; }
            block = model.blocks[chosen]; results.push({ index: chosen, targetEnergy: targetEnergy(sections[i], sections, settings), reason: reason + " (density " + Math.round(block.density * 1000) / 1000 + ")" });
        }
        return varySuccessiveDrops(model, sections, settings, overrides, results);
    }
    function closeWindow(tracks, initialStart, initialEnd, phrase, sourceQuantum) {
        var quantum = sourceQuantum || phrase;
        var start = Math.floor((initialStart + EPS) / quantum) * quantum, end = Math.ceil((initialEnd - EPS) / quantum) * quantum, changed = true, i, j, c, nextStart, nextEnd, clips = [], previous;
        while (changed) {
            changed = false;
            for (i = 0; i < tracks.length; i += 1) {
                for (j = 0; j < tracks[i].clips.length; j += 1) {
                    c = tracks[i].clips[j];
                    if (!overlap(c.start, c.end, start, end)) { continue; }
                    nextStart = Math.min(start, Math.floor((c.start + EPS) / quantum) * quantum);
                    nextEnd = Math.max(end, Math.ceil((c.end - EPS) / quantum) * quantum);
                    if (nextStart < start - EPS || nextEnd > end + EPS) { start = nextStart; end = nextEnd; changed = true; }
                }
            }
        }
        for (i = 0; i < tracks.length; i += 1) {
            previous = null;
            for (j = 0; j < tracks[i].clips.length; j += 1) {
                c = tracks[i].clips[j]; if (!overlap(c.start, c.end, start, end)) { continue; }
                if (previous && overlap(previous.start, previous.end, c.start, c.end)) { fail("Track '" + tracks[i].name + "' has overlapping source clips; whole-clip duplication is unsafe."); }
                previous = c; clips.push(c.id);
            }
        }
        return { start: start, end: end, phraseCount: Math.max(1, Math.ceil((end - start - EPS) / phrase)), expanded: start < initialStart - EPS || end > initialEnd + EPS, trackIds: tracks.map(function (t) { return t.id; }), clipIds: clips };
    }
    function analyzeSections(model, sections, overrides, options) {
        var settings = normalizedSettings(model, options), selections, analyses = [], warnings = [], known = {}, seenDrop = false, grooveStarted = false, i, j, t, s, selection, block, normalTracks, fallback, cells, cellKey, forced, auto, on, reason, window, normalWindow, minimum, summary, autoIds, policy, locked, pinnedWindow;
        validateReferenceCells(model,sections,settings);selections=selectBlocks(model,sections,options,overrides);
        if (settings.kickFromStart && !settings.kickTrackId && !referenceSections(sections)) { warnings.push("No kick track is selected. Select one before Kick From Start can take effect."); }
        for (i = 0; i < sections.length; i += 1) {
            s = sections[i]; selection = selections[i]; block = model.blocks[selection.index]; normalTracks = []; fallback = []; cells = []; minimum = 1;
            if (s.type === "GROOVE") { grooveStarted = true; }
            autoIds = automaticTracks(model, s, block, settings, !seenDrop && s.type !== "DROP", grooveStarted);
            for (j = 0; j < model.tracks.length; j += 1) {
                t = model.tracks[j]; cellKey = String(t.id) + ":" + String(s.id); known[key(cellKey)] = true;
                forced = own(overrides, cellKey) ? overrides[cellKey] : null;
                if (own(overrides, cellKey) && typeof forced !== "boolean") { fail("Matrix cell " + cellKey + " must be on or off. Remove the override to restore Auto."); }
                auto = hasId(autoIds, t.id); policy = own(settings.trackPolicies, key(t.id)) ? settings.trackPolicies[key(t.id)] : "auto";
                on = policy === "never" ? false : (forced === null ? (policy === "always" || auto) : forced);
                locked = options.lockedCells && own(options.lockedCells, cellKey);
                if (locked) { if (typeof options.lockedCells[cellKey] !== "boolean") { fail("A locked matrix cell must contain a Boolean state."); } on = options.lockedCells[cellKey]; }
                reason = policy === "never" ? "Never: track excluded, including manual on cells" : (forced !== null ? "Manual: cell forced " + (forced ? "on" : "off") : (policy === "always" ? "Always: track added without displacing automatic tracks" : "Auto " + (auto ? "on" : "off") + (s.type === "REFERENCE" ? ": based on complete material in the selected source block" : ": based on the selected block and track role '" + roleName(t.role) + "'")));
                if(s.type==="REFERENCE"&&own(settings.referenceCells,cellKey)&&policy==="auto"&&forced===null){reason="Reference activity: Auto "+(auto?"on":"off")+" from the reviewed source-layer mapping; complete clips and manual/WHO/lock rules remain enforced";}
                if (settings.fullness !== "auto" && s.type !== "DROP" && s.type !== "BREAK" && policy === "auto" && forced === null) { reason += "; " + (s.type === "REFERENCE" ? (settings.fullness === "lean" ? "Lean keeps the first half of Auto candidates by existing role priority and track order" : "Full includes every track with selected-block material") : (settings.fullness === "lean" ? "Lean keeps the first half of Auto candidates by section role priority, then track order; explicit kick entry is preserved" : "Full includes every track with selected-block material, subject to kick entry timing")); }
                if(s.type==="REFERENCE"&&settings.fullness==="lean"&&settings.referenceCells[cellKey]===true&&policy==="auto"&&forced===null){reason+="; explicit reference activity is retained in Lean";}
                if (guidedEntry(t, s, settings, !seenDrop && s.type !== "DROP", grooveStarted)) { reason += "; Groove First brings kick and bass in after Intro"; }
                if (forced === null && !auto && s.enabled) {
                    if (same(t.id, settings.kickTrackId) && !seenDrop && s.type !== "DROP" && s.type !== "REFERENCE" && !settings.kickFromStart) { reason += "; kick waits for the first Drop"; }
                    else if (!hasId(block.activeTrackIds, t.id)) { reason += "; the selected block has no clips from this track"; }
                    else { reason += "; this section's role policy omits the track"; }
                }
                if (same(t.id, settings.kickTrackId)) { reason += "; kick track explicitly selected by the user"; }
                if (locked) { reason = "Locked cell retained " + (on ? "on" : "off") + "; change the lock before changing this cell"; }
                if (!s.enabled) { if (on) { warnings.push("Section " + s.id + " is disabled; forced-on cells have no effect."); } on = false; reason += "; section disabled"; }
                cells.push({ sectionId: s.id, trackId: t.id, on: on, automatic: auto, override: forced, reason: reason, sourceWindow: null });
                if (!on) { continue; }
                pinnedWindow = options.sourceWindowByCell && options.sourceWindowByCell[cellKey];
                if (pinnedWindow) {
                    var sourceQuantum = own(pinnedWindow, "quantumBeats") ? pinnedWindow.quantumBeats : (model.sourceWindowBeats || model.phraseBeats);
                    if (!finite(sourceQuantum) || sourceQuantum <= 0 || Math.abs(sourceQuantum / (model.phraseBeats / 8) - Math.round(sourceQuantum / (model.phraseBeats / 8))) > EPS) { fail("Locked source window has an invalid whole-bar quantum for " + cellKey + "."); }
                    if (!finite(pinnedWindow.start) || !finite(pinnedWindow.end) || pinnedWindow.end <= pinnedWindow.start || Math.abs(pinnedWindow.start / sourceQuantum - Math.round(pinnedWindow.start / sourceQuantum)) > EPS || Math.abs(pinnedWindow.end / sourceQuantum - Math.round(pinnedWindow.end / sourceQuantum)) > EPS) { fail("Locked source window is invalid for " + cellKey + "."); }
                    window = closeWindow([t], pinnedWindow.start, pinnedWindow.end, model.phraseBeats, sourceQuantum);
                    if (Math.abs(window.start - pinnedWindow.start) > EPS || Math.abs(window.end - pinnedWindow.end) > EPS || !window.clipIds.length) { fail("Locked source window changed or disappeared for " + cellKey + ". Restore the material or unlock this cell."); }
                    if (pinnedWindow.clipIds && !window.clipIds.every(function (id) { return hasId(pinnedWindow.clipIds, id); })) { fail("Locked source clips changed for " + cellKey + ". Read again or unlock this cell."); }
                    if (pinnedWindow.clipIds && !pinnedWindow.clipIds.filter(function (id) { return t.clips.some(function (clip) { return same(clip.id, id); }); }).every(function (id) { return hasId(window.clipIds, id); })) { fail("Locked source clips no longer occupy their original window for " + cellKey + "."); }
                    if (pinnedWindow.sourceClips && !pinnedWindow.sourceClips.every(function (original) { return t.clips.some(function (clip) { return same(clip.id, original.id) && Math.abs(clip.start - original.start) <= EPS && Math.abs(clip.end - original.end) <= EPS && hasId(window.clipIds, clip.id); }); })) { fail("Locked source clip identity or boundaries changed for " + cellKey + ". Restore the material or unlock this cell."); }
                    if (pinnedWindow.quantumBeats) { window.quantumBeats = pinnedWindow.quantumBeats; }
                    if (pinnedWindow.repeatMeta) { window.repeatMeta = clone(pinnedWindow.repeatMeta); }
                    cells[cells.length - 1].sourceWindow = window; fallback.push({ trackId: t.id, window: window }); minimum = Math.max(minimum, window.phraseCount); continue;
                }
                if (settings.kickAware && same(t.id, settings.kickTrackId)) {
                    window = completeKickWindow(model, t, block); cells[cells.length - 1].sourceWindow = window;
                    cells[cells.length - 1].reason += "; independent complete Kick period, without cropping other tracks";
                    fallback.push({ trackId: t.id, window: window, kind: "independent-kick" }); continue;
                }
                if (clipsInBlock(t, block).length) { normalTracks.push(t); }
                else {
                    window = closeWindow([t], t.clips[0].start, t.clips[0].end, model.phraseBeats, model.sourceWindowBeats);
                    cells[cells.length - 1].sourceWindow = window;
                    cells[cells.length - 1].reason += "; selected block has no material, using a traceable complete fallback group";
                    fallback.push({ trackId: t.id, window: window }); minimum = Math.max(minimum, window.phraseCount);
                    warnings.push(t.name + " / " + sectionDisplay(s) + ": selected phrase has no clips; using a complete fallback group from beat " + window.start + " to " + window.end + " (source clips " + window.clipIds.join(", ") + ").");
                }
            }
            normalWindow = normalTracks.length ? closeWindow(normalTracks, block.start, block.end, model.phraseBeats, model.sourceWindowBeats) : null;
            if (normalWindow) {
                minimum = Math.max(minimum, normalWindow.phraseCount);
                if (normalWindow.expanded) { warnings.push(sectionDisplay(s) + ": source window expanded from beats " + block.start + "–" + block.end + " to " + normalWindow.start + "–" + normalWindow.end + " to preserve every whole source clip; playback restarts at the complete group's beginning."); }
                for (j = 0; j < cells.length; j += 1) { if (cells[j].on && !cells[j].sourceWindow) { cells[j].sourceWindow = normalWindow; cells[j].reason += "; preserving all variations, relative positions and silence in the complete group"; } }
            }
            var resolved = repeatSources(model, s, block, cells.filter(function (cell) { return cell.on && cell.sourceWindow; }).map(function (cell) { var id = String(cell.trackId) + ":" + String(s.id); return { trackId: cell.trackId, window: cell.sourceWindow, pinned: !!(options.sourceWindowByCell && options.sourceWindowByCell[id]) }; }), settings);
            minimum = resolved.minimumPhrases;
            resolved.sources.forEach(function (source) { cells.forEach(function (cell) { if (same(cell.trackId, source.trackId)) { cell.sourceWindow = source.window; cell.repeat = source.repeat; cell.reason += "; " + source.repeat.reason; } }); });
            summary = normalWindow ? clone(normalWindow) : (fallback.length ? clone(fallback[0].window) : null);
            if (summary) { summary.fallbackWindows = clone(fallback); }
            analyses.push({ sourceBlockIndex: selection.index, sourceWindow: summary, reason: selection.reason, minimumPhrases: minimum, repeat: resolved.repeat, cells: cells, targetEnergy: selection.targetEnergy, energy: energyEstimate(model, block, { manualTrackEnergy: options.manualTrackEnergy || {}, activeTrackIds: cells.filter(function (entry) { return entry.on; }).map(function (entry) { return entry.trackId; }) }) });
            if (s.type === "DROP" && s.enabled) { seenDrop = true; }
        }
        Object.keys(overrides).forEach(function (overrideKey) { if (!own(known, key(overrideKey))) { fail("Matrix cell " + overrideKey + " does not exist. Refresh settings after editing sections or tracks."); } });
        return { sections: analyses, warnings: warnings };
    }
    function makePlan(model, sections, overrides, settings) {
        validateSnapshot(model.snapshot); validateSections(sections); overrides = overrides || {}; settings = settings || {};
        var protectedIds = combinedProtection(model.snapshot, [own(model, "protectedTrackIds") ? model.protectedTrackIds : [], own(model.snapshot, "protectedTrackIds") ? model.snapshot.protectedTrackIds : []]);
        if (hasId(protectedIds, model.snapshot.hostTrackId)) { fail("A protected track cannot receive section rulers."); }
        model.tracks.forEach(function (track) { if (hasId(protectedIds, track.id)) { fail("Protected reference material was reintroduced into the source model."); } });
        var snap = model.snapshot, host = findTrack(snap, snap.hostTrackId), start = own(settings, "startBeat") ? settings.startBeat : model.startBeat, cursor = start, barBeats = snap.signatureNumerator * 4 / snap.signatureDenominator, copies = [], rulers = [], laid = [], matrix = [], totalBars = 0, i, j, k, s, analysis, cell, t, window, duration, count, n, sources, tail, detail;
        if (!finite(start) || start < 0) { fail("Build start must be a beat position greater than or equal to 0."); }
        if (host.clips.length) { fail("The device's MIDI track Arrangement must be empty before building."); }
        detail = analyzeSections(model, sections, overrides, settings);
        var warnings = model.warnings.concat(detail.warnings);
        for (i = 0; i < model.tracks.length; i += 1) { matrix.push({ trackId: model.tracks[i].id, name: model.tracks[i].name, cells: [] }); }
        for (i = 0; i < sections.length; i += 1) {
            s = sections[i]; analysis = detail.sections[i]; duration = s.bars * barBeats;
            if (s.bars / 8 < analysis.minimumPhrases) { fail(sectionDisplay(s) + " (" + s.id + "): complete source material requires at least " + (analysis.minimumPhrases * 8) + " bars, but this section has only " + s.bars + " bars and cannot fit it. Lengthen the section or turn off the relevant tracks; source clips will not be cropped or silently omitted."); }
            if (!repeatPeriodsFit(analysis.repeat, duration)) { fail(sectionDisplay(s) + " (" + s.id + "): whole source repeat periods do not align with the section duration minus its final stop. Use a legal duration or Preserve; no complete clip will be cropped, stretched or overlapped."); }
            laid.push({ id: s.id, type: s.type, bars: s.bars, enabled: s.enabled, start: cursor, end: cursor + duration, sourceBlockIndex: analysis.sourceBlockIndex, sourceBlock: { start: model.blocks[analysis.sourceBlockIndex].start, end: model.blocks[analysis.sourceBlockIndex].end }, sourceWindow: clone(analysis.sourceWindow), repeat: clone(analysis.repeat), activeTrackIds: analysis.cells.filter(function (cell) { return cell.on && cell.sourceWindow; }).map(function (cell) { return cell.trackId; }).sort(function (a, b) { return Number(a) - Number(b); }), reason: analysis.reason, minimumPhrases: analysis.minimumPhrases, targetEnergy: analysis.targetEnergy, energy: sectionEnergy(model, analysis.cells, settings) });
            if (s.type === "REFERENCE") { laid[laid.length - 1].label = s.label; if (s.reference) { laid[laid.length - 1].reference = clone(s.reference); } }
            rulers.push({ start: cursor, end: cursor + duration, name: (s.type === "REFERENCE" ? s.label : s.type) + (s.enabled ? "" : " (disabled)"), color: COLORS[s.type] });
            for (j = 0; j < analysis.cells.length; j += 1) {
                cell = analysis.cells[j]; t = model.tracks[j]; matrix[j].cells.push(clone(cell)); if (!cell.on) { continue; }
                var musicDuration = duration - (cell.repeat ? cell.repeat.finalStopBeats : 0);
                window = cell.sourceWindow; count = Math.floor((musicDuration + EPS) / (window.end - window.start)); sources = clipsInBlock(t, window);
                for (n = 0; n < count; n += 1) { for (k = 0; k < sources.length; k += 1) { appendCopy(copies, t, sources[k], cursor + n * (window.end - window.start) + sources[k].start - window.start); } }
                tail = musicDuration - count * (window.end - window.start);
                if (occupied(sources, window.start, window.end) < window.end - window.start - EPS) { warnings.push(t.name + " / " + sectionDisplay(s) + ": preserving leading, inter-clip and trailing silence in the complete group."); }
                if (tail > EPS) { warnings.push(t.name + " / " + sectionDisplay(s) + ": the remaining " + tail + " beats cannot fit another complete group; they will stay empty. Source clips will not be cropped."); }
            }
            cursor += duration; totalBars += s.bars;
        }
        var previousDropMaterial = null;
        for (i = 0; i < laid.length; i += 1) {
            var activeIds = laid[i].activeTrackIds || [];
            if (laid[i].type === "BUILD" && i > 0 && laid[i - 1].type === "INTRO" && JSON.stringify(activeIds) === JSON.stringify(laid[i - 1].activeTrackIds)) {
                warnings.push("Build uses the same active tracks as Intro; it may not build. Add a layer, select Fullness Full, or check the source block.");
            }
            if (laid[i].type === "BREAK" && activeIds.length < 2) {
                warnings.push("Break has only " + activeIds.length + " active track" + (activeIds.length === 1 ? "" : "s") + "; it may sound empty. Add a non-kick drum/harmony layer or check the break rules.");
            }
            if (laid[i].type === "DROP" && laid[i].enabled) {
                var dropSources = detail.sections[i].cells.filter(function (entry) { return entry.on && entry.sourceWindow; }).map(function (entry) { return { trackId: entry.trackId, window: entry.sourceWindow }; });
                dropSources.sort(function (a, b) { return Number(a.trackId) - Number(b.trackId); });
                var dropMaterial = sourceMaterialSignature(model, dropSources);
                if (previousDropMaterial !== null && dropMaterial === previousDropMaterial) {
                    warnings.push("Successive Drops use the same active tracks; this is a labelled repeat, not new material.");
                }
                previousDropMaterial = dropMaterial;
            }
            if (laid[i].enabled && laid[i].targetEnergy > 0.05 && laid[i].energy.score + 0.15 < laid[i].targetEnergy) {
                warnings.push(sectionDisplay(laid[i]) + " target " + Math.round(laid[i].targetEnergy * 100) + "% is not reached (best available " + Math.round(laid[i].energy.score * 100) + "%); add a source layer or lower the target.");
            }
        }
        var plan = { sections: laid, copies: copies, rulers: rulers, start: start, end: cursor, totalBars: totalBars, actualMinutes: (cursor - start) / snap.tempo, warnings: warnings, matrix: matrix, alwaysSourceContext: alwaysSourceContext(model), algorithm: { version: PROFILE.version, cohort: PROFILE.cohort, track_count: PROFILE.track_count } };
        if (referenceSections(sections)) {
            plan.referenceTiming = referenceTiming(model, sections); plan.algorithm = { version: PROFILE.version, mode: "reference", durationSource: "supplied reference seconds and BPM", selection: "existing complete-source energy matcher", gridBars: 8 };
            if (!plan.referenceTiming.complete) { warnings.push(plan.referenceTiming.reason); }
            else if (Math.abs(plan.referenceTiming.durationDeltaBeats) > EPS) { warnings.push(referenceTimingWarning(plan.referenceTiming)); }
        }
        if (protectedIds.length) { plan.protectedTrackIds = protectedIds.slice(); }
        var fingerprints = {}, analyzedTracks = {}, heuristicTracks = {}, partiallyAnalyzedTracks = {}, sampledTracks = {}, sourceClips = {}, usedTracks = {};
        model.blocks.forEach(function (b) { fingerprints[key(b.start + ":" + b.end)] = true; });
        copies.forEach(function (copy) { usedTracks[key(copy.trackId)] = true; sourceClips[key(copy.sourceId)] = true; });
        laid.forEach(function (section) { section.energy.tracks.forEach(function (entry) {
            if (entry.analyzed) { analyzedTracks[key(entry.trackId)] = true; }
            if (entry.coverage.heuristicBeats > EPS) { heuristicTracks[key(entry.trackId)] = true; }
            if (entry.coverage.descriptorBeats > EPS && entry.coverage.heuristicBeats > EPS) { partiallyAnalyzedTracks[key(entry.trackId)] = true; }
            if (entry.coverage.sampledClips > 0) { sampledTracks[key(entry.trackId)] = true; }
        }); });
        Object.keys(analyzedTracks).forEach(function (id) { if (own(heuristicTracks, id)) { partiallyAnalyzedTracks[id] = true; } });
        if (Object.keys(fingerprints).length < 2) { warnings.push("Limited variation: only one distinct source group is available. Repetition is preserved rather than inventing material."); }
        plan.summary = { sourceTrackCount: model.tracks.length, sourceClipCount: Object.keys(sourceClips).length, usedTracks: model.tracks.filter(function (track) { return own(usedTracks, key(track.id)); }).map(function (track) { return { id: track.id, name: track.name, role: track.role }; }), sectionCount: laid.length, copyCount: copies.length, rulerCount: rulers.length, startBeat: start, endBeat: cursor, actualMinutes: plan.actualMinutes, variant: settings.variant || "A", limitedVariation: Object.keys(fingerprints).length < 2, distinctSourceGroups: Object.keys(fingerprints).length, analysisCoverage: { analyzedTracks: Object.keys(analyzedTracks).length, heuristicTracks: Object.keys(heuristicTracks).length, partiallyAnalyzedTracks: Object.keys(partiallyAnalyzedTracks).length, sampledTracks: Object.keys(sampledTracks).length }, energyArc: laid.map(function (section) { return { sectionId: section.id, label: section.energy.label, score: section.energy.score, target: section.targetEnergy }; }), warningCount: warnings.length };
        if (plan.summary.limitedVariation) { plan.summary.limitedVariationReason = "Only one complete source group is available."; }
        if (settings.variant === "B") {
            var comparisonOptions = clone(settings); comparisonOptions.variant = "A";
            try {
                var referencePlan = makePlan(model, sections, overrides, comparisonOptions);
                plan.summary.variantComparedTo = "A";
                plan.summary.variantDifferent = musicalPlanSignature(plan) !== musicalPlanSignature(referencePlan);
                if (!plan.summary.variantDifferent) {
                    plan.summary.limitedVariation = true;
                    plan.summary.limitedVariationReason = "A and B produce the same clips and section timings under the current source, energy-fit, participation and lock constraints.";
                    warnings.push("Limited variation: " + plan.summary.limitedVariationReason + " Add source variations, adjust energy or unlock content to compare a different arrangement.");
                }
            } catch (comparisonError) { plan.summary.variantComparedTo = "A unavailable under current section lengths"; }
        }
        plan.summary.warningCount = warnings.length;
        if (settings.alwaysBaselinePlan) {
            settings.alwaysBaselinePlan.matrix.forEach(function (row) {
                var after = matrix.filter(function (candidate) { return same(candidate.trackId, row.trackId); })[0];
                row.cells.forEach(function (before) { if (before.on && !after.cells.some(function (cell) { return same(cell.sectionId, before.sectionId) && cell.on; })) { fail("Always would remove a participating track from the reviewed baseline. Restore its source/locks before changing WHO."); } });
            });
        }
        assertNoCollisions(snap, plan); return plan;
    }
    function musicalPlanSignature(plan) {
        return JSON.stringify([plan.sections.map(function (section) { return [section.id, section.type, section.enabled, section.start, section.end]; }), plan.copies.map(function (copy) { return [copy.trackId, copy.sourceId, copy.start, copy.end, copy.sourceStart, copy.sourceEnd]; })]);
    }
    function sectionEnergy(model, cells, settings) {
        var total = 0, tracks = [], analyzed = 0, manual = 0;
        cells.forEach(function (cell) {
            if (!cell.on || !cell.sourceWindow) { return; }
            var estimate = energyEstimate(model, cell.sourceWindow, { manualTrackEnergy: settings.manualTrackEnergy || {}, activeTrackIds: [cell.trackId] });
            total += estimate.score; tracks = tracks.concat(estimate.tracks); analyzed += estimate.coverage.analyzed; manual += estimate.coverage.manual;
        });
        total = clamp(total, 0, 1);
        return { score: Math.round(total * 1000) / 1000, label: energyLabel(total), explanation: "Estimated from the complete source windows of enabled cells. Occupancy, role weight, available analysis, explicit heuristic remainder and manual overrides contribute; this is not measured mix loudness.", tracks: tracks, coverage: energyCoverage(tracks) };
    }
    function regenerateUnlocked(model, sections, overrides, options, locks) {
        validateSnapshot(model.snapshot); validateSections(sections); options = options || {}; overrides = overrides || {}; locks = locks || { sections: {}, tracks: {} };
        var sectionLocks = locks.sections || {}, trackLocks = locks.tracks || {}, current = options.currentPlan || null, nextSections = clone(sections), nextOverrides = clone(overrides), nextOptions = clone(options), warnings = [], lockedAny = false, priorSections = {}, rows = {}, i, j, section, prior, row, cell, cellKey, block, window, detail, target, minimum = 0, fixed = [], values = [], priors = [], winner, cost, bestCost, priorsTotal = 0;
        delete nextOptions.currentPlan; nextOptions.sourceBlockBySection = {}; nextOptions.lockedCells = {}; nextOptions.sourceWindowByCell = {};
        if (!sectionLocks || typeof sectionLocks !== "object" || array(sectionLocks) || !trackLocks || typeof trackLocks !== "object" || array(trackLocks)) { fail("Locks must contain section and track maps."); }
        Object.keys(sectionLocks).forEach(function (id) { if (typeof sectionLocks[id] !== "boolean" || !sections.some(function (s) { return same(s.id, id); })) { fail("A section lock refers to an unavailable section: " + id + "."); } lockedAny = lockedAny || sectionLocks[id]; });
        Object.keys(trackLocks).forEach(function (id) { if (typeof trackLocks[id] !== "boolean" || !model.tracks.some(function (t) { return same(t.id, id); })) { fail("A track lock refers to an unavailable source track: " + id + "."); } lockedAny = lockedAny || trackLocks[id]; });
        if (lockedAny && (!current || !array(current.sections) || !array(current.matrix))) { fail("Regenerating locked material requires the current preview plan."); }
        if (current) {
            current.sections.forEach(function (s, index) { priorSections[key(s.id)] = { section: s, index: index }; });
            current.matrix.forEach(function (r) { rows[key(r.trackId)] = r; });
            if (Object.keys(trackLocks).some(function (id) { return trackLocks[id]; }) && (current.sections.length !== sections.length || current.sections.some(function (s, index) { return !same(s.id, sections[index].id); }))) { fail("A locked track retains every section cell. Restore the section order/count or unlock the track before changing the structure."); }
            if (Object.keys(sectionLocks).some(function (id) { return sectionLocks[id]; }) && current.matrix.some(function (r) { return !model.tracks.some(function (t) { return same(t.id, r.trackId); }); })) { fail("A locked section's source track is no longer available. Restore the source scope or unlock the section."); }
        }
        for (i = 0; i < sections.length; i += 1) {
            section = sections[i]; prior = priorSections[key(section.id)];
            if (sectionLocks[String(section.id)]) {
                if (!prior || prior.index !== i || prior.section.type !== section.type || prior.section.bars !== section.bars || prior.section.enabled !== section.enabled || (section.type === "REFERENCE" && (prior.section.label !== section.label || !sameReferenceMetadata(prior.section.reference, section.reference)))) { fail("Locked section " + section.id + " changed order, type, length, label, reference metadata or enabled state. Restore it or unlock it before regenerating."); }
                block = prior.section.sourceBlock || model.blocks[prior.section.sourceBlockIndex];
                if (!block) { fail("The current preview is missing a locked section's source block."); }
                nextOptions.sourceBlockBySection[String(section.id)] = { start: block.start, end: block.end };
            }
            for (j = 0; j < model.tracks.length; j += 1) {
                if (!sectionLocks[String(section.id)] && !trackLocks[String(model.tracks[j].id)]) { continue; }
                row = rows[key(model.tracks[j].id)]; cell = row && row.cells.filter(function (entry) { return same(entry.sectionId, section.id); })[0];
                if (!cell) { fail("The current preview has no locked cell for track " + model.tracks[j].id + " / section " + section.id + "."); }
                if (!prior || (trackLocks[String(model.tracks[j].id)] && prior.section.enabled !== section.enabled)) { fail("A locked track's section is missing or changed its enabled state. Restore the section or unlock the track."); }
                cellKey = String(model.tracks[j].id) + ":" + String(section.id); nextOptions.lockedCells[cellKey] = cell.on;
                if (cell.override === null || typeof cell.override === "undefined") { delete nextOverrides[cellKey]; } else { nextOverrides[cellKey] = cell.override; }
                if (cell.on) {
                    if (!cell.sourceWindow) { fail("The current preview is missing a locked cell's source window."); }
                    window = clone(cell.sourceWindow); window.clipIds = model.tracks[j].clips.filter(function (c) { return hasId(window.clipIds || [], c.id); }).map(function (c) { return c.id; });
                    if (cell.repeat) { window.repeatMeta = clone(cell.repeat); }
                    if (!window.clipIds.length) { fail("The locked source clips are no longer available for " + cellKey + "."); }
                    if (!array(current.copies)) { fail("The current preview is missing the locked source copy list."); }
                    window.sourceClips = current.copies.filter(function (c) { return same(c.trackId, model.tracks[j].id) && c.start >= prior.section.start - EPS && c.start < prior.section.end - EPS; }).map(function (c) { return { id: c.sourceId, start: c.sourceStart, end: c.sourceEnd }; });
                    if (!window.sourceClips.length) { fail("The current preview has no complete copies for locked cell " + cellKey + "."); }
                    nextOptions.sourceWindowByCell[cellKey] = window;
                }
            }
        }
        for (i = 0; i < nextSections.length; i += 1) {
            fixed[i] = sectionLocks[String(nextSections[i].id)] === true || (options.shape === "dj-edit" && (nextSections[i].type === "INTRO" || nextSections[i].type === "OUTRO") && nextSections[i].bars === 32);
        }
        if (own(options, "minutes") && !referenceSections(sections)) {
            if (!finite(options.minutes) || options.minutes < 3 || options.minutes > 7) { fail("Target duration must be 3 to 7 minutes."); }
            target = Math.min(Math.floor(7 * model.snapshot.tempo / model.phraseBeats + EPS), Math.max(Math.ceil(3 * model.snapshot.tempo / model.phraseBeats - EPS), Math.round(options.minutes * model.snapshot.tempo / model.phraseBeats)));
        } else { target = sections.reduce(function (sum, s) { return sum + s.bars / 8; }, 0); }
        allocateSectionLengths(model, nextSections, nextOverrides, nextOptions, target, fixed, function () { fail("A locked section cannot fit its complete source material. Restore the material or unlock it."); }, function (minimum) { fail("Locked content and whole source clips require " + minimum + " phrases, exceeding the " + target + "-phrase target. Increase duration or unlock content."); }, warnings);
        var plan = makePlan(model, nextSections, nextOverrides, nextOptions);
        delete nextOptions.alwaysBaselinePlan;
        plan.warnings = plan.warnings.concat(warnings); plan.summary.warningCount = plan.warnings.length;
        return { sections: nextSections, overrides: nextOverrides, options: nextOptions, locks: clone(locks), plan: plan, warnings: warnings };
    }
    function assertNoCollisions(snapshot, plan) {
        validateSnapshot(snapshot);
        if (!plan || !array(plan.copies) || !array(plan.rulers) || !finite(plan.start) || !finite(plan.end) || plan.end <= plan.start) { fail("The build plan has invalid boundaries or copy lists."); }
        var protectedIds = combinedProtection(snapshot, [own(snapshot, "protectedTrackIds") ? snapshot.protectedTrackIds : [], own(plan, "protectedTrackIds") ? plan.protectedTrackIds : []]);
        var intervals = [], i, j, item, track, source, list;
        for (i = 0; i < plan.copies.length + plan.rulers.length; i += 1) {
            item = i < plan.copies.length ? plan.copies[i] : plan.rulers[i - plan.copies.length];
            track = findTrack(snapshot, i < plan.copies.length ? item.trackId : snapshot.hostTrackId);
            if (track && hasId(protectedIds, track.id)) { fail("The plan would write to a protected reference track."); }
            if (!track || track.isGroup || track.isFrozen || !finite(item.start) || !finite(item.end) || item.end <= item.start + EPS || item.start < plan.start - EPS || item.end > plan.end + EPS) { fail("The plan contains an invalid destination position or track."); }
            if (i < plan.copies.length) {
                if (same(track.id, snapshot.hostTrackId)) { fail("Source clips cannot be copied to the device's section ruler track."); }
                source = null;
                for (j = 0; j < track.clips.length; j += 1) { if (same(track.clips[j].id, item.sourceId)) { source = track.clips[j]; break; } }
                if (!source || !finite(item.sourceStart) || !finite(item.sourceEnd) || source.muted || generated(source.name) || Math.abs(source.start - item.sourceStart) > EPS || Math.abs(source.end - item.sourceEnd) > EPS || Math.abs((item.end - item.start) - (source.end - source.start)) > EPS) { fail("Source clip identity or boundaries changed, or the plan would crop or stretch source clips."); }
            }
            for (j = 0; j < track.clips.length; j += 1) {
                if (overlap(item.start, item.end, track.clips[j].start, track.clips[j].end)) {
                    var occupiedClip = track.clips[j], beatsPerBar = snapshot.signatureNumerator * 4 / snapshot.signatureDenominator;
                    fail("Position conflict: track " + JSON.stringify(track.name) + " (ID " + track.id + "), existing clip " + JSON.stringify(occupiedClip.name) + " (ID " + occupiedClip.id + ") at bars [" + (1 + occupiedClip.start / beatsPerBar) + ", " + (1 + occupiedClip.end / beatsPerBar) + ") / beats [" + occupiedClip.start + ", " + occupiedClip.end + "); planned range bars [" + (1 + item.start / beatsPerBar) + ", " + (1 + item.end / beatsPerBar) + ") / beats [" + item.start + ", " + item.end + "). All ranges are end exclusive.");
                }
            }
            intervals.push({ trackId: track.id, start: item.start, end: item.end });
        }
        intervals.sort(function (a, b) { return String(a.trackId) < String(b.trackId) ? -1 : (String(a.trackId) > String(b.trackId) ? 1 : a.start - b.start); });
        for (i = 1; i < intervals.length; i += 1) {
            list = intervals[i - 1]; item = intervals[i];
            if (same(list.trackId, item.trackId) && overlap(list.start, list.end, item.start, item.end)) { fail("Planned destination clips overlap on track " + item.trackId + "."); }
        }
        return true;
    }
    function signature(snapshot) {
        validateSnapshot(snapshot);
        var canonical = [snapshot.setId, snapshot.hostTrackId, snapshot.tempo, snapshot.signatureNumerator, snapshot.signatureDenominator, snapshot.tracks.slice().sort(function (a, b) { return a.index - b.index; }).map(function (t) {
            return [t.id, t.index, t.name, t.color, t.isGroup, t.isFrozen, t.isMidi, t.clips.slice().sort(orderClips).map(function (c) { return [c.id, c.name, c.start, c.end, c.color, c.muted, c.hasEnvelopes]; })];
        })];
        /* Full canonical text avoids hash-collision assumptions in safety checks. */
        return "LW1:" + JSON.stringify(canonical);
    }
    return { VERSION: "0.5.0", algorithmProfile: algorithmProfile, guidedPreset: guidedPreset, sectionTypes: TYPES.slice(), scan: scan, makeSections: makeSections, makeReferenceSections: makeReferenceSections, validateSections: validateSections, moveSection: moveSection, addSection: addSection, removeSection: removeSection, resizeSection: resizeSection, makePlan: makePlan, regenerateUnlocked: regenerateUnlocked, energyEstimate: energyEstimate, assertNoCollisions: assertNoCollisions, signature: signature };
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LW; }
