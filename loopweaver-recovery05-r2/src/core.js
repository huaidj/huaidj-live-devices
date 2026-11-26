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
    function analyzeSections(model, sections, overrides, options, selectionsOverride) {
        var settings = normalizedSettings(model, options), selections, analyses = [], warnings = [], known = {}, seenDrop = false, grooveStarted = false, i, j, t, s, selection, block, normalTracks, fallback, cells, cellKey, forced, auto, on, reason, window, normalWindow, minimum, summary, autoIds, policy, locked, pinnedWindow;
        validateReferenceCells(model,sections,settings);selections=selectionsOverride || selectBlocks(model,sections,options,overrides);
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
    function createMotifPlanner(base) {
        function clone(v) { return JSON.parse(JSON.stringify(v)); }
        function exact(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
        function windowOf(v) { return {start:v.start,end:v.end}; }
        function material(plan,id) {
            var s=plan.sections.filter(function(s){return s.id===id;})[0], seen={};
            plan.copies.filter(function(c){return c.start>=s.start-1e-8&&c.end<=s.end+1e-8;}).forEach(function(c){
                seen[JSON.stringify([c.trackId,c.sourceId,c.sourceStart,c.sourceEnd])]=true;
            });
            return {window:windowOf(s.sourceBlock),sources:Object.keys(seen).sort()};
        }
        function validate(c,sections) {
            function keys(o,allowed) { if(!o||Array.isArray(o)||typeof o!=='object'||Object.keys(o).some(function(k){return allowed.indexOf(k)<0;}))throw Error('Invalid motif contract fields'); }
            keys(c,['version','motifs','occurrences','different']);
            if(c.version!==1||!Array.isArray(c.motifs)||c.motifs.length<1||c.motifs.length>6||!Array.isArray(c.occurrences)||c.occurrences.length<1||c.occurrences.length>32||!Array.isArray(c.different)||c.different.length>15)throw Error('Invalid motif contract bounds/version');
            var known={},used={};
            c.motifs.forEach(function(m){keys(m,['id','sourceWindow']);if(typeof m.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(m.id)||['constructor','prototype','__proto__'].indexOf(m.id)>=0||known[m.id])throw Error('Invalid/duplicate motif identity');known[m.id]=true;
                if(Object.prototype.hasOwnProperty.call(m,'sourceWindow')){keys(m.sourceWindow,['start','end']);var w=m.sourceWindow;if(typeof w.start!=='number'||typeof w.end!=='number'||!isFinite(w.start)||!isFinite(w.end)||w.start<0||w.end<=w.start)throw Error('Invalid motif complete source window');}
            });
            c.occurrences.forEach(function(o){keys(o,['sectionId','motifId']);if(typeof o.sectionId!=='string'||!known[o.motifId]||used[o.sectionId]||!sections.some(function(s){return s.id===o.sectionId&&s.enabled;}))throw Error('Invalid/duplicate/unavailable motif occurrence');used[o.sectionId]=true;});
            if(c.motifs.some(function(m){return !c.occurrences.some(function(o){return o.motifId===m.id;});}))throw Error('Unreferenced motif');
            c.different.forEach(function(pair){if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||!known[pair[0]]||!known[pair[1]])throw Error('Invalid motif difference pair');});
        }
        function makePlan(model,sections,overrides,options) {
            if(!options||!Object.prototype.hasOwnProperty.call(options,'motifContract'))return base.makePlan(model,sections,overrides,options);
            var c=options.motifContract;validate(c,sections);
            var clean=clone(options);delete clean.motifContract;
            var original=base.makePlan(model,sections,overrides,clean);
            base.assertNoCollisions(model.snapshot,original);
            var attempts=0,budget=128,reasons={},answer=null,chosen={};
            var candidates=c.motifs.map(function(m){return model.blocks.filter(function(b){return !m.sourceWindow||exact(windowOf(b),m.sourceWindow);}).map(windowOf);});
            function reject(why){reasons[why]=(reasons[why]||0)+1;}
            function inspect(p) {
                var identities={},ok=true;
                c.occurrences.forEach(function(o){var v=material(p,o.sectionId);if(!v.sources.length){reject('empty occurrence: '+o.sectionId);ok=false;}
                    if(identities[o.motifId]&&!exact(identities[o.motifId],v)){reject('recurrence differs: '+o.motifId);ok=false;}else identities[o.motifId]=v;
                });
                c.different.forEach(function(pair){if(exact(identities[pair[0]].sources,identities[pair[1]].sources)){reject('no actual material/participation difference: '+pair.join('/'));ok=false;}});
                return {ok:ok,identities:identities};
            }
            function search(index) {
                if(answer||attempts>=budget)return;
                if(index<c.motifs.length){candidates[index].forEach(function(w){chosen[c.motifs[index].id]=w;search(index+1);});return;}
                attempts++;
                var settings=clone(clean);settings.sourceBlockBySection=settings.sourceBlockBySection||{};var conflict=false;
                c.occurrences.forEach(function(o){var old=settings.sourceBlockBySection[o.sectionId],wanted=chosen[o.motifId];
                    if(typeof old==='number')old=model.blocks[old];
                    if(old&&!exact(windowOf(old),wanted)){conflict=true;reject('existing source pin conflict: '+o.sectionId);}else settings.sourceBlockBySection[o.sectionId]=clone(wanted);
                });
                if(conflict)return;
                try {
                    var p=base.makePlan(model,sections,overrides,settings);base.assertNoCollisions(model.snapshot,p);
                    // Core fallback windows or locked cells may supersede a requested block.
                    // Only actual complete copies qualify; never force cells or weaken guards.
                    var checked=inspect(p);
                    c.occurrences.forEach(function(o){var s=p.sections.filter(function(s){return s.id===o.sectionId;})[0],w=chosen[o.motifId];if(!exact(material(p,o.sectionId).window,w)){checked.ok=false;reject('selected window differs: '+o.sectionId);}
                        if(p.copies.some(function(copy){return copy.start>=s.start-1e-8&&copy.end<=s.end+1e-8&&(copy.sourceStart<w.start-1e-8||copy.sourceEnd>w.end+1e-8);})){checked.ok=false;reject('source fallback outside motif window: '+o.sectionId);}
                    });
                    if(checked.ok)answer={plan:p,identities:checked.identities,pins:clone(settings.sourceBlockBySection)};
                }catch(e){if(e instanceof TypeError||e instanceof ReferenceError)throw e;reject('core refused: '+e.message);}
            }
            if(candidates.some(function(rows){return !rows.length;}))reject('requested source window unavailable');else search(0);
            var p=answer?answer.plan:original;
            p.motifResult={version:1,status:answer?'satisfied':'limited-variation',attempts:attempts,budget:budget,searchComplete:attempts<budget,reason:answer?'Actual complete sources satisfy recurrence and difference; existing guards preserved.':attempts>=budget?'Bounded search exhausted; feasibility is unknown, original safe plan retained.':'No satisfying assignment found; original safe plan retained.',rejections:reasons,identities:answer?answer.identities:null,pins:answer?answer.pins:null,contract:clone(c)};
            if(!answer){p.summary.limitedVariation=true;p.warnings.push('Motif limited-variation: '+p.motifResult.reason);p.summary.warningCount=p.warnings.length;}
            return p;
        }
        return {makePlan:makePlan,material:material};
    }
    function makePlan(model, sections, overrides, settings) {
        // Optional explicit motif contract. Clean recursive calls enter the unchanged planner.
        if (settings && own(settings, "motifContract")) {
            return createMotifPlanner({ makePlan: makePlan, assertNoCollisions: assertNoCollisions }).makePlan(model, sections, overrides, settings);
        }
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
    // Opt-in source-seconds boundary planner. Mother structure is supplied by
    // the caller; voice activity slots are not promoted into song sections.
    // No legacy section validator, phrase allocator or default is changed.
    function makeBoundedReferencePlan(model, specValue, overrideValue, settingValue) {
        var targetSeconds = null;
        function reject(code, reason, context, action) {
            var problem = { code: code, reason: reason, action: action || "Review the explicit mother structure and complete source material before Build." }, error;
            Object.keys(context || {}).forEach(function (name) { problem[name] = context[name]; });
            error = new Error("LoopWeaver strict mother: " + reason); error.name = "DurationConstraintError";
            error.durationReport = { schema: "huaidj.reference-duration-report/1", status: "blocked", timeDomain: "source-seconds", targetSeconds: targetSeconds, actualSeconds: null, deltaSeconds: null, constraints: [problem] };
            throw error;
        }
        function dataOnly(root) {
            var ancestors = [], nodes = 0;
            function visit(v, depth) {
                if (++nodes > 200000 || depth > 18) { reject("INPUT_BUDGET", "Strict boundary input exceeds its data budget."); }
                if (v === null || typeof v === "boolean") { return; }
                if (typeof v === "number") { if (!finite(v)) { reject("INVALID_NUMBER", "Strict boundary input contains a nonfinite number."); } return; }
                if (typeof v === "string") { if (v.length > 1048576) { reject("INPUT_BUDGET", "Strict boundary text exceeds its data budget."); } return; }
                if (!v || typeof v !== "object" || (!array(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) { reject("DATA_ONLY", "Strict boundary input requires ordinary data-only objects."); }
                if (ancestors.indexOf(v) >= 0 || (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length)) { reject("DATA_ONLY", "Strict boundary input cannot contain cycles or symbol fields."); }
                var names = Object.getOwnPropertyNames(v), isArray = array(v);
                if (isArray && (Object.getPrototypeOf(v) !== Array.prototype || v.length > 20000 || names.length !== v.length + 1)) { reject("DATA_ONLY", "Strict boundary arrays must be dense and bounded."); }
                if (!isArray && names.length > 4096) { reject("INPUT_BUDGET", "Strict boundary map exceeds4096 fields."); }
                ancestors.push(v);
                names.forEach(function (name) {
                    if (isArray && name === "length") { return; }
                    if (["__proto__", "constructor", "prototype"].indexOf(name) >= 0) { reject("DATA_ONLY", "Unsafe boundary data key."); }
                    var d = Object.getOwnPropertyDescriptor(v, name);
                    if (!d || !own(d, "value") || !d.enumerable || (isArray && (String(Number(name)) !== name || Number(name) < 0 || Number(name) >= v.length || !integer(Number(name))))) { reject("DATA_ONLY", "Executable, hidden or non-index data fields are unsupported."); }
                    visit(d.value, depth + 1);
                });
                ancestors.pop();
            }
            visit(root, 0);
            if (JSON.stringify(root).length > 2 * 1048576) { reject("INPUT_BUDGET", "Strict boundary input exceeds two million JSON characters."); }
        }
        function record(v, allowed, label) { if (!v || typeof v !== "object" || array(v) || Object.keys(v).some(function (name) { return allowed.indexOf(name) < 0; })) { reject("INVALID_SPEC", label + " contains unsupported fields."); } }
        function energy(v) { return typeof v === "undefined" ? 0.5 : v; }
        function validEnergy(v) { return finite(v) && v >= 0 && v <= 1; }
        var settingsInput = typeof settingValue === "undefined" ? {} : settingValue, overridesInput = typeof overrideValue === "undefined" ? {} : overrideValue;
        [specValue, overridesInput, settingsInput].forEach(dataOnly);
        validateSnapshot(model.snapshot);
        var spec = clone(specValue), settings = clone(settingsInput), overrides = clone(overridesInput), snap = model.snapshot, secondsPerBeat = 60 / snap.tempo, beatsPerSecond = snap.tempo / 60, bar = snap.signatureNumerator * 4 / snap.signatureDenominator;
        if (model.phraseBeats !== bar * 8 || model.sourceTiming !== "preserve") { reject("MODEL_TIME_DOMAIN", "Use an unchanged Preserve model scanned in the actual Set time signature; virtual phrase/bar rescaling is not supported."); }
        record(spec, ["version", "timeDomain", "durationSeconds", "sourceSha256", "referenceTempoBpm", "sections", "slots", "activityMode"], "Mother spec");
        if (spec.version !== 1 || spec.timeDomain !== "source-seconds" || !finite(spec.durationSeconds) || spec.durationSeconds <= 0 || spec.durationSeconds > 86400 || typeof spec.sourceSha256 !== "string" || !/^[a-fA-F0-9]{64}$/.test(spec.sourceSha256) || !array(spec.sections) || !spec.sections.length || spec.sections.length > 64 || !array(spec.slots) || !spec.slots.length || spec.slots.length > 128) { reject("INVALID_SPEC", "Declare one to64 mother sections, one to128 activity slots, source SHA and a positive bounded source-second duration."); }
        targetSeconds = spec.durationSeconds;
        if (own(spec, "activityMode") && ["preserve-activity", "controlled"].indexOf(spec.activityMode) < 0) { reject("INVALID_SPEC", "Activity mode must be preserve-activity or explicitly controlled."); }
        if (own(spec, "referenceTempoBpm") && (!finite(spec.referenceTempoBpm) || spec.referenceTempoBpm <= 0 || spec.referenceTempoBpm > 400)) { reject("INVALID_SPEC", "Reference BPM provenance must be greater than0 and at most400."); }
        if (targetSeconds * beatsPerSecond > model.phraseBeats * REFERENCE_MAX_PHRASES + EPS) { reject("TARGET_BUDGET", "Strict mother duration exceeds the existing512-phrase equivalent beat budget."); }
        if (!settings || typeof settings !== "object" || array(settings) || !overrides || typeof overrides !== "object" || array(overrides)) { reject("INVALID_SETTINGS", "Strict settings and overrides must be records."); }
        if (own(settings, "variant") && settings.variant !== "A" && settings.variant !== "B") { reject("INVALID_SETTINGS", "Strict arrangement variant must be A or B."); }
        ["locks", "currentPlan", "lockedCells", "motifContract", "alwaysBaselinePlan"].forEach(function (name) { if (own(settings, name)) { reject("UNSUPPORTED_CONTEXT", "Strict mother planning does not import " + name + ".", {}, "Retain the legacy plan or explicitly release its locks/motif before applying strict mother timing."); } });
        if (own(settings, "sourceBlockBySection") && (!settings.sourceBlockBySection || typeof settings.sourceBlockBySection !== "object" || array(settings.sourceBlockBySection) || Object.keys(settings.sourceBlockBySection).length)) { reject("UNSUPPORTED_CONTEXT", "Strict mother planning does not reinterpret explicit source-block pins."); }
        if ((own(settings, "sourceTiming") && settings.sourceTiming !== "preserve") || (own(settings, "repeatTail") && settings.repeatTail !== "preserve") || model.kickAware || (own(settings, "kickAware") && settings.kickAware !== false) || (own(settings, "kickTrackId") && settings.kickTrackId !== 0 && settings.kickTrackId !== null) || (own(settings, "inputMode") && settings.inputMode !== "arrangement")) { reject("UNSUPPORTED_CONTEXT", "Strict mother planning needs Arrangement, Preserve timing/tails and no explicit Kick source.", {}, "Select Preserve and Kick source=None, or keep the explicit legacy/extension policy."); }
        settings.sourceTiming = "preserve"; settings.repeatTail = "preserve"; settings.kickAware = false; settings.kickTrackId = 0;
        var protectedIds = combinedProtection(snap, [own(model, "protectedTrackIds") ? model.protectedTrackIds : [], own(snap, "protectedTrackIds") ? snap.protectedTrackIds : []]), host = findTrack(snap, snap.hostTrackId);
        if (hasId(protectedIds, snap.hostTrackId) || model.tracks.some(function (t) { return hasId(protectedIds, t.id) || same(t.id, snap.hostTrackId); })) { reject("PROTECTED_SOURCE", "Protected reference/device tracks cannot become strict musical sources or ruler destinations."); }
        if (!host || host.isGroup || host.isFrozen || !host.isMidi || host.clips.length) { reject("HOST_NOT_EMPTY", "The regular MIDI device track must be empty before planning its mother rulers."); }
        if (!array(model.blocks) || !model.blocks.length || !array(model.tracks) || !model.tracks.length || spec.slots.length * model.tracks.length > 2048 || spec.slots.length * model.blocks.length * model.tracks.length > 200000) { reject("WORK_BUDGET", "Strict boundary source selection exceeds its bounded candidate work/cell budget.", {}, "Reduce selected source banks or the number of activity intervals."); }
        var start = own(settings, "startBeat") ? settings.startBeat : model.startBeat;
        if (!finite(start) || start < 0) { reject("INVALID_START", "Strict output start must be a finite nonnegative Set beat position."); }
        var mothers = [], motherById = {}, motherCursor = 0, slotById = {}, scratch = [], cursorByMother = {}, allCells = {}, slotMeta = [];
        spec.sections.forEach(function (s) {
            record(s, ["id", "label", "startSeconds", "endSeconds", "energy", "enabled"], "Mother section");
            if (!referenceId(s.id) || own(motherById, key(s.id)) || !referenceLabel(s.label) || !finite(s.startSeconds) || !finite(s.endSeconds) || s.startSeconds !== motherCursor || s.endSeconds <= s.startSeconds || s.endSeconds > targetSeconds || !validEnergy(energy(s.energy)) || (own(s, "enabled") && typeof s.enabled !== "boolean")) { reject("INVALID_MOTHER", "Mother boundaries must have unique IDs, short labels and contiguous exact source-second intervals."); }
            var laid = { id: s.id, type: "REFERENCE", label: s.label, enabled: s.enabled !== false, startSeconds: s.startSeconds, endSeconds: s.endSeconds, start: start + s.startSeconds * beatsPerSecond, end: start + s.endSeconds * beatsPerSecond, bars: (s.endSeconds - s.startSeconds) * beatsPerSecond / bar, activeTrackIds: [], sourceWindow: null, repeat: null, sourceBlockIndex: null, targetEnergy: energy(s.energy), reason: "Explicit mother source-second boundaries retained; activity slots do not create song sections.", activitySlotIds: [] };
            laid.reference = { tempoBpm: own(spec, "referenceTempoBpm") ? spec.referenceTempoBpm : snap.tempo, startSeconds: s.startSeconds, endSeconds: s.endSeconds, energy: energy(s.energy) };
            mothers.push(laid); motherById[key(s.id)] = laid; cursorByMother[key(s.id)] = s.startSeconds; motherCursor = s.endSeconds;
        });
        if (motherCursor !== targetSeconds) { reject("INVALID_MOTHER", "The declared mother must cover the complete target source-second duration."); }
        var lastSlotEnd = 0;
        spec.slots.forEach(function (s) {
            record(s, ["id", "motherId", "startSeconds", "endSeconds", "energy"], "Activity slot");
            var mother = motherById[key(s.motherId)];
            if (!referenceId(s.id) || own(slotById, key(s.id)) || !mother || !finite(s.startSeconds) || !finite(s.endSeconds) || s.startSeconds !== lastSlotEnd || s.startSeconds !== cursorByMother[key(s.motherId)] || s.endSeconds <= s.startSeconds || s.endSeconds > mother.endSeconds || s.startSeconds < mother.startSeconds || !validEnergy(energy(s.energy))) { reject("INVALID_SLOT", "Activity slots must uniquely partition their declared mother intervals in source order, without gaps or overlap."); }
            slotById[key(s.id)] = true; cursorByMother[key(s.motherId)] = s.endSeconds; lastSlotEnd = s.endSeconds; mother.activitySlotIds.push(s.id);
            scratch.push({ id: s.id, type: "REFERENCE", label: mother.label, enabled: mother.enabled, bars: 8, reference: { tempoBpm: own(spec, "referenceTempoBpm") ? spec.referenceTempoBpm : snap.tempo, startSeconds: s.startSeconds, endSeconds: s.endSeconds, energy: energy(s.energy) } });
            slotMeta.push({ id: s.id, motherId: s.motherId, startSeconds: s.startSeconds, endSeconds: s.endSeconds, start: start + s.startSeconds * beatsPerSecond, end: start + s.endSeconds * beatsPerSecond, bars: (s.endSeconds - s.startSeconds) * beatsPerSecond / bar, cells: [] });
            model.tracks.forEach(function (t) { allCells[String(t.id) + ":" + String(s.id)] = true; });
        });
        if (lastSlotEnd !== targetSeconds || mothers.some(function (m) { return cursorByMother[key(m.id)] !== m.endSeconds || !m.activitySlotIds.length; })) { reject("INVALID_SLOT", "Every mother interval must be fully covered by explicit activity slots."); }
        Object.keys(overrides).forEach(function (k) { if (!own(allCells, k) || typeof overrides[k] !== "boolean") { reject("INVALID_CELL", "A strict manual cell refers to an unavailable slot/track or is not Boolean."); } });
        try { normalizedSettings(model, settings); validateReferenceCells(model, scratch, settings); }
        catch (settingError) { reject("INVALID_SETTINGS", String(settingError.message || settingError)); }
        var generatedPins;
        try { generatedPins = retainedMaterialWindows(model, scratch, settings, settings.sourceWindowByCell || {}); }
        catch (pinError) { reject("INVALID_GENERATED_WINDOW", String(pinError.message || pinError), {}, "Recompile the current original-file bindings; explicit user windows must retain their legacy contract."); }
        settings.sourceWindowByCell = generatedPins;
        var copies = [], warnings = model.warnings.slice(), chosen = [], usedBlocks = {}, lastChoice = -1, copyBytes = 0;
        function jsonBytes(value) {
            var text = JSON.stringify(value), bytes = 0, i, c;
            for (i = 0; i < text.length; i++) { c = text.charCodeAt(i); if (c < 128) { bytes++; } else if (c < 2048) { bytes += 2; } else if (c >= 55296 && c <= 56319) { i++; bytes += 4; } else { bytes += 3; } }
            return bytes;
        }
        function slotOptions(id) {
            var result = clone(settings), maps = ["referenceCells", "sourceWindowByCell", "energyArc"], suffix = ":" + String(id);
            maps.forEach(function (name) { if (!own(result, name)) { return; } var filtered = {}; Object.keys(result[name]).forEach(function (k) { if (name === "energyArc" ? String(k) === String(id) : k.slice(-suffix.length) === suffix) { filtered[k] = result[name][k]; } }); result[name] = filtered; });
            return result;
        }
        function slotOverrides(id) { var result = {}, suffix = ":" + String(id); Object.keys(overrides).forEach(function (k) { if (k.slice(-suffix.length) === suffix) { result[k] = overrides[k]; } }); return result; }
        function fitCell(track, cell, slot) {
            if (!cell.on) { return { fits: true, groups: 0, contentExtentBeats: 0, periodBeats: 0, sources: [] }; }
            var window = cell.sourceWindow, sources = window ? clipsInBlock(track, window) : [], period = window ? window.end - window.start : 0, extent = sources.length ? Math.max.apply(null, sources.map(function (c) { return c.end - window.start; })) : Infinity, duration = slot.end - slot.start;
            if (!window || !finite(period) || period <= 0 || !sources.length || sources.some(function (c) { return c.start < window.start - EPS || c.end > window.end + EPS; })) { return { fits: false, code: "INCOMPLETE_WINDOW", requiredBeats: finite(extent) ? extent : null, reason: "The selected source group has no complete proven Clip window." }; }
            if (cell.repeat && (cell.repeat.mode !== "preserve" || cell.repeat.finalStopBeats !== 0 || cell.repeat.periodBeats !== period)) { return { fits: false, code: "REPEAT_CONTRACT", requiredBeats: period, reason: "The source repeat contract cannot be silently changed by strict timing." }; }
            if (extent > duration + EPS) { return { fits: false, code: "WHOLE_GROUP_TOO_LONG", requiredBeats: extent, reason: "At least one required complete Clip extends beyond this activity slot inside its mother." }; }
            var groups = Math.floor((duration - extent + EPS) / period) + 1;
            if (!integer(groups) || groups < 1 || groups > 10000 || sources.length * groups > 10000) { return { fits: false, code: "COPY_BUDGET", requiredBeats: extent, reason: "The strict interval exceeds10000 whole-Clip copies." }; }
            return { fits: true, groups: groups, contentExtentBeats: extent, periodBeats: period, sources: sources, lastSourceEnd: slot.start + (groups - 1) * period + extent, finalEnvelopePaddingOutsideBeats: Math.max(0, groups * period - duration) };
        }
        var controlledRuns = [], controlledSearch = null;
        function makeControlledActivity() {
            var budget = own(settings, "controlledSearchBudget") ? settings.controlledSearchBudget : 4096;
            if (!integer(budget) || budget < 1 || budget > 20000) { reject("INVALID_SETTINGS", "Controlled search budget must be an integer from1 to20000."); }
            controlledSearch = { visitedStates: 0, budget: budget, candidateTuples: 0, candidateDeduplications: 0, stateDeduplications: 0, optimalityClaimed: false, selection: "First feasible assignment in deterministic energy order; not a global musical optimum." };
            var candidateSets = [], selected = {}, plannedByMother = [];
            function sourceFor(track, cell) {
                if (!cell.on) { return null; }
                var window = cell.sourceWindow, sources = window ? clipsInBlock(track, window) : [], period = window ? window.end - window.start : 0;
                if (!window || !finite(period) || period <= 0 || !sources.length || sources.some(function (c) { return c.start < window.start - EPS || c.end > window.end + EPS; })) { throw new Error("Controlled source window lacks a complete group."); }
                if (cell.repeat && (cell.repeat.mode !== "preserve" || cell.repeat.finalStopBeats !== 0 || cell.repeat.periodBeats !== period)) { throw new Error("Controlled mode cannot reinterpret a source repeat contract."); }
                var extent = Math.max.apply(null, sources.map(function (c) { return c.end - window.start; }));
                return { window: window, sources: sources, period: period, extent: extent, signature: JSON.stringify([window.start, window.end, period, sources.map(function (c) { return [c.id, c.start, c.end]; })]) };
            }
            mothers.forEach(function (mother) {
                var indexes = []; slotMeta.forEach(function (slot, i) { if (same(slot.motherId, mother.id)) { indexes.push(i); } });
                // A mother-level WHO choice can be retained exactly. A mixed
                // slot-level manual choice is not a soft analysis suggestion.
                model.tracks.forEach(function (track) {
                    if (!mother.enabled || settings.trackPolicies && settings.trackPolicies[String(track.id)] === "never") { return; }
                    var values = indexes.map(function (i) { var k = String(track.id) + ":" + String(slotMeta[i].id); return own(overrides, k) ? overrides[k] : null; });
                    if (values.some(function (v) { return v !== null; }) && !values.every(function (v) { return v === values[0] && v !== null; })) { reject("CONTROLLED_SLOT_OVERRIDE", "Controlled activity does not move or reinterpret nonuniform slot-level manual WHO choices.", { motherId: mother.id, trackId: track.id }, "Use a uniform mother-level WHO choice or preserve-activity mode for exact slot-level manual intent."); }
                });
                indexes.forEach(function (i) {
                    var s = scratch[i], opts = slotOptions(s.id), ov = slotOverrides(s.id), candidates = [], seen = {}, firstError = null, desired = targetEnergy(s, scratch, settings);
                    model.blocks.forEach(function (block, blockIndex) {
                        try {
                            var detail = analyzeSections(model, [s], ov, opts, [{ index: blockIndex, targetEnergy: desired, reason: "Controlled activity: existing complete source/WHO rules; mother boundaries remain hard." }]), analysis = detail.sections[0], sources = analysis.cells.map(function (cell, j) { return sourceFor(model.tracks[j], cell); }), signature = JSON.stringify(analysis.cells.map(function (cell, j) { return [cell.trackId, cell.on, sources[j] ? sources[j].signature : null]; }));
                            if (own(seen, signature)) { controlledSearch.candidateDeduplications++; return; }
                            seen[signature] = true; candidates.push({ blockIndex: blockIndex, analysis: analysis, sources: sources, warnings: detail.warnings, active: analysis.cells.filter(function (cell) { return cell.on; }).length });
                        } catch (e) { if (!firstError) { firstError = e; } }
                    });
                    var hasActive = candidates.some(function (c) { return c.active > 0; });
                    if (hasActive) { candidates = candidates.filter(function (c) { return c.active > 0; }); }
                    if (!candidates.length) { reject("NO_VALID_SOURCE", String(firstError && firstError.message || "No valid complete source assignment exists for this activity interval."), { motherId: mother.id, slotId: s.id, availableSeconds: mother.endSeconds - mother.startSeconds }); }
                    var low = 1, high = 0; candidates.forEach(function (c) { low = Math.min(low, c.analysis.energy.score); high = Math.max(high, c.analysis.energy.score); });
                    candidates.forEach(function (c) { c.energyCost = Math.abs(c.analysis.energy.score - (low + desired * (high - low))) + (settings.variant === "B" ? model.blocks.length - 1 - c.blockIndex : c.blockIndex) * 0.0000001; });
                    candidateSets[i] = candidates; controlledSearch.candidateTuples += candidates.length;
                });
                function runsFor(choices) {
                    var tracks = model.tracks.map(function (track) { return { track: track, runs: [], last: null, minimum: 0, minimumCopies: 0 }; });
                    choices.forEach(function (choice) {
                        var slot = slotMeta[choice.index];
                        tracks.forEach(function (row, j) {
                            var cell = choice.candidate.analysis.cells[j], source = choice.candidate.sources[j];
                            if (!cell.on) { row.last = null; return; }
                            if (row.last && row.last.signature === source.signature && row.last.desiredEndSeconds === slot.startSeconds) { row.last.desiredEndSeconds = slot.endSeconds; row.last.desiredEnd = slot.end; row.last.slotIds.push(slot.id); }
                            else {
                                var run = { motherId: mother.id, trackId: row.track.id, signature: source.signature, source: source, desiredStartSeconds: slot.startSeconds, desiredEndSeconds: slot.endSeconds, desiredStart: slot.start, desiredEnd: slot.end, slotIds: [slot.id], automatic: cell.automatic, override: cell.override };
                                row.runs.push(run); row.last = run; row.minimum += source.extent; row.minimumCopies += source.sources.length;
                            }
                        });
                    });
                    return tracks;
                }
                var visitsAtStart = controlledSearch.visitedStates, exhausted = false, seenStates = {}, overflow = null;
                function search(depth, choices) {
                    if (depth === indexes.length) { return { choices: choices.slice(), tracks: runsFor(choices) }; }
                    var index = indexes[depth], uses = {}, previous = choices.length ? choices[choices.length - 1].candidate.blockIndex : -1;
                    choices.forEach(function (choice) { uses[key(choice.candidate.blockIndex)] = (uses[key(choice.candidate.blockIndex)] || 0) + 1; });
                    var ordered = candidateSets[index].slice().sort(function (a, b) { function cost(c) { return c.energyCost + (uses[key(c.blockIndex)] || 0) * (settings.variant === "B" ? 0.055 : 0.035) + (previous === c.blockIndex ? 0.025 : 0); } return cost(a) - cost(b) || a.blockIndex - b.blockIndex; });
                    for (var ci = 0; ci < ordered.length; ci++) {
                        if (controlledSearch.visitedStates >= budget) { exhausted = true; return null; }
                        controlledSearch.visitedStates++;
                        choices.push({ index: index, candidate: ordered[ci] });
                        var rows = runsFor(choices), state = JSON.stringify([depth, rows.map(function (row) { return row.runs.map(function (run) { return [run.signature, run.desiredStartSeconds, run.desiredEndSeconds]; }); }), rows.map(function (row) { return !!row.last; })]), bad = null;
                        rows.some(function (row) { if (row.minimum > mother.end - mother.start + EPS) { bad = row; return true; } return false; });
                        if (bad) { if (!overflow || bad.minimum < overflow.requiredBeats) { overflow = { motherId: mother.id, trackId: bad.track.id, requiredBeats: bad.minimum, availableBeats: mother.end - mother.start, minimumRunCount: bad.runs.length }; } }
                        else if (own(seenStates, state)) { controlledSearch.stateDeduplications++; }
                        else { seenStates[state] = true; var found = search(depth + 1, choices); if (found) { return found; } }
                        choices.pop();
                        if (exhausted) { return null; }
                    }
                    return null;
                }
                var answer = search(0, []);
                if (!answer) {
                    if (exhausted) { reject("SEARCH_BUDGET", "Controlled whole-source search exhausted its bounded work budget; mathematical infeasibility has not been proved.", { motherId: mother.id, visitedStates: controlledSearch.visitedStates, searchBudget: budget, searchExhaustive: false }, "Reduce source choices/activity intervals, provide more explicit source bindings, or keep the legacy policy."); }
                    reject("RUN_MINIMUM_EXCEEDS_MOTHER", "No complete-source run assignment in the enumerated candidate set fits the hard mother boundary.", { motherId: mother.id, trackId: overflow ? overflow.trackId : null, requiredSeconds: overflow ? overflow.requiredBeats * secondsPerBeat : null, availableSeconds: mother.endSeconds - mother.startSeconds, minimumRunCount: overflow ? overflow.minimumRunCount : null, requirementKind: "minimum complete prefix; no window or Clip was cropped", searchExhaustive: true }, "Choose shorter complete sources, deliberately turn the voice Off for this mother, edit the declared mother boundary, or select the explicit legacy extension policy.");
                }
                answer.choices.forEach(function (choice) { selected[choice.index] = choice.candidate; });
                plannedByMother.push({ mother: mother, tracks: answer.tracks, visitedStates: controlledSearch.visitedStates - visitsAtStart });
            });
            var all = [];
            plannedByMother.forEach(function (entry) { entry.tracks.forEach(function (row) { row.runs.forEach(function (run) { all.push({ mother: entry.mother, row: row, run: run }); }); }); });
            var remainingMinimumCopies = all.reduce(function (sum, item) { return sum + item.run.source.sources.length; }, 0);
            if (remainingMinimumCopies > 10000) { reject("COPY_BUDGET", "Required complete controlled runs exceed10000 copies before adding any repetitions.", { requiredCopies: remainingMinimumCopies }); }
            var runByCell = {};
            plannedByMother.forEach(function (entry) {
                entry.tracks.forEach(function (row) {
                    var previousEnd = entry.mother.start;
                    row.runs.forEach(function (run, ri) {
                        var source = run.source, remaining = row.runs.slice(ri + 1).reduce(function (sum, later) { return sum + later.source.extent; }, 0), latest = entry.mother.end - source.extent - remaining, at = Math.max(previousEnd, Math.min(run.desiredStart, latest));
                        if (at > latest + EPS) { reject("INTERNAL_SCHEDULE", "A controlled run cannot retain its complete source within the proven mother capacity.", { motherId: entry.mother.id, trackId: row.track.id }); }
                        var maximumEnd = entry.mother.end - remaining, desiredFillEnd = Math.min(maximumEnd, Math.max(at + source.extent, run.desiredEnd)), groups = Math.floor((desiredFillEnd - at - source.extent + EPS) / source.period) + 1;
                        remainingMinimumCopies -= source.sources.length;
                        var budgetGroups = Math.floor((10000 - copies.length - remainingMinimumCopies) / source.sources.length), limited = groups > budgetGroups;
                        groups = Math.min(groups, budgetGroups);
                        if (groups < 1) { reject("COPY_BUDGET", "No complete group remains within the total controlled copy budget."); }
                        var actualFirst = null, actualEnd = null;
                        for (var n = 0; n < groups; n++) { source.sources.forEach(function (original) {
                            var position = at + n * source.period + original.start - source.window.start, copiedEnd = position + (original.end - original.start);
                            if (position < entry.mother.start - EPS || copiedEnd > entry.mother.end + EPS || position < previousEnd - EPS) { reject("INTERNAL_BOUNDARY", "Controlled scheduling would cross a mother or overlap its previous required source run.", { motherId: entry.mother.id, trackId: row.track.id }); }
                            appendCopy(copies, row.track, original, position); copies[copies.length - 1].end = copiedEnd; copyBytes += jsonBytes(copies[copies.length - 1]) + 1;
                            if (copyBytes > 14 * 1048576) { reject("OUTPUT_BUDGET", "Controlled whole-Clip metadata exceeds the bounded report budget."); }
                            actualFirst = actualFirst === null ? position : Math.min(actualFirst, position); actualEnd = actualEnd === null ? copiedEnd : Math.max(actualEnd, copiedEnd);
                        }); }
                        previousEnd = actualEnd;
                        var report = { id: "vr" + (controlledRuns.length + 1), motherId: entry.mother.id, trackId: row.track.id, slotIds: run.slotIds.slice(), sourceWindow: clone(source.window), sourceClipIds: source.sources.map(function (c) { return c.id; }), desiredStartSeconds: run.desiredStartSeconds, desiredEndSeconds: run.desiredEndSeconds, actualStartSeconds: (at - start) * secondsPerBeat, actualFirstClipStartSeconds: (actualFirst - start) * secondsPerBeat, actualEndSeconds: (actualEnd - start) * secondsPerBeat, entryShiftSeconds: (at - run.desiredStart) * secondsPerBeat, exitShiftSeconds: (actualEnd - run.desiredEnd) * secondsPerBeat, groupCount: groups, periodBeats: source.period, contentExtentBeats: source.extent, copyBudgetLimited: limited, unusedFinalEnvelopeTailSeconds: Math.max(0, at + groups * source.period - actualEnd) * secondsPerBeat, timingMeaning: "Controlled window entry and last complete Clip geometry, not detected/rendered audio boundaries." };
                        controlledRuns.push(report); run.report = report; run.slotIds.forEach(function (id) { runByCell[String(row.track.id) + ":" + String(id)] = report; });
                        if (limited) { warnings.push(row.track.name + " / " + entry.mother.id + ": optional repeats were limited by the copy budget; remaining time is an explicit gap."); }
                    });
                    row.runs.forEach(function (run, i) { var next = row.runs[i + 1], report = run.report; report.gapAfterSeconds = next ? next.report.actualStartSeconds - report.actualEndSeconds : (entry.mother.end - start) * secondsPerBeat - report.actualEndSeconds; report.desiredGapAfterSeconds = next ? next.desiredStartSeconds - run.desiredEndSeconds : entry.mother.endSeconds - run.desiredEndSeconds; report.gapShiftSeconds = report.gapAfterSeconds - report.desiredGapAfterSeconds; });
                });
            });
            slotMeta.forEach(function (slot, i) {
                var candidate = selected[i]; slot.sourceBlockIndex = candidate.blockIndex; slot.energy = clone(candidate.analysis.energy); slot.reason = "Desired soft activity interval; inspect linked controlled voice runs for actual entry/exit."; slot.activityMode = "controlled"; slot.timingSemantics = "desired-soft-activity"; slot.controlledRunIds = []; slot.lastSourceEndSeconds = null; slot.leftoverTailSeconds = null; warnings = warnings.concat(candidate.warnings);
                slot.cells = candidate.analysis.cells.map(function (original) { var cell = clone(original), run = runByCell[String(cell.trackId) + ":" + String(slot.id)]; cell.sectionId = slot.motherId; cell.activitySlotId = slot.id; cell.controlledRunId = run ? run.id : null; if (run) { slot.controlledRunIds.push(run.id); cell.repeat = { mode: "preserve", periodBeats: run.periodBeats, controlledRunId: run.id, runGroupCount: run.groupCount, reason: "One continuous source run can cover multiple desired activity slots; group count is reported once in voiceRuns." }; } return cell; });
            });
            var shifts = controlledRuns.filter(function (run) { return Math.abs(run.entryShiftSeconds) > EPS * secondsPerBeat || Math.abs(run.exitShiftSeconds) > EPS * secondsPerBeat; });
            if (shifts.length) { warnings.push("Controlled activity moved " + shifts.length + " voice run(s) while retaining hard mother boundaries and complete Clips. Inspect every entry/exit/gap shift; this is not exact activity replication."); }
            controlledSearch.searchExhaustive = false; controlledSearch.solutionFound = true;
        }
        if (spec.activityMode === "controlled") { makeControlledActivity(); }
        else { scratch.forEach(function (s, slotIndex) {
            var slot = slotMeta[slotIndex], candidates = [], opts = slotOptions(s.id), ov = slotOverrides(s.id), firstError = null, desired = targetEnergy(s, scratch, settings);
            model.blocks.forEach(function (block, blockIndex) {
                try {
                    var detail = analyzeSections(model, [s], ov, opts, [{ index: blockIndex, targetEnergy: desired, reason: "Strict duration: existing complete source/WHO rules, exact slot fit and target-energy selection." }]), analysis = detail.sections[0], fits = [], active = 0;
                    analysis.cells.forEach(function (cell, i) { var f = fitCell(model.tracks[i], cell, slot); fits.push(f); if (cell.on) { active++; } });
                    candidates.push({ blockIndex: blockIndex, analysis: analysis, warnings: detail.warnings, fit: fits, fits: fits.every(function (f) { return f.fits; }), active: active });
                } catch (e) { if (!firstError) { firstError = e; } }
            });
            var hasActive = candidates.some(function (c) { return c.active > 0; }), feasible = candidates.filter(function (c) { return c.fits && (!hasActive || c.active > 0); }), low = 1, high = 0, winner = null, best = Infinity;
            feasible.forEach(function (c) { low = Math.min(low, c.analysis.energy.score); high = Math.max(high, c.analysis.energy.score); });
            feasible.forEach(function (c) { var score = Math.abs(c.analysis.energy.score - (low + desired * (high - low))) + (usedBlocks[key(c.blockIndex)] || 0) * (settings.variant === "B" ? 0.055 : 0.035) + (lastChoice === c.blockIndex ? 0.025 : 0) + (settings.variant === "B" ? model.blocks.length - 1 - c.blockIndex : c.blockIndex) * 0.0000001; if (score < best) { best = score; winner = c; } });
            if (!winner) {
                var failed = null, failedTrack = null, failureCandidate = null, smallestNeed = Infinity;
                candidates.forEach(function (c) { if (hasActive && !c.active) { return; } var need = 0, bottleneck = -1; c.fit.forEach(function (f, i) { if (!f.fits && (bottleneck < 0 || !finite(f.requiredBeats) || f.requiredBeats > need)) { bottleneck = i; need = finite(f.requiredBeats) ? f.requiredBeats : Infinity; } }); if (bottleneck >= 0 && (!failureCandidate || need < smallestNeed)) { failureCandidate = c; smallestNeed = need; failed = c.fit[bottleneck]; failedTrack = model.tracks[bottleneck]; } });
                reject(failed ? failed.code : "NO_VALID_SOURCE", failed ? failed.reason : String(firstError && firstError.message || "No existing source group can satisfy this strict activity slot."), { motherId: slot.motherId, slotId: slot.id, trackId: failedTrack ? failedTrack.id : null, candidateBlockIndex: failureCandidate ? failureCandidate.blockIndex : null, requiredSeconds: failed && finite(failed.requiredBeats) ? failed.requiredBeats * secondsPerBeat : null, availableSeconds: slot.endSeconds - slot.startSeconds }, "Merge or edit the explicit activity/mother boundaries, choose a shorter complete source, deliberately turn this voice Off, or select the legacy extension policy.");
            }
            usedBlocks[key(winner.blockIndex)] = (usedBlocks[key(winner.blockIndex)] || 0) + 1; lastChoice = winner.blockIndex;
            slot.sourceBlockIndex = winner.blockIndex; slot.energy = clone(winner.analysis.energy); slot.reason = winner.analysis.reason;
            warnings = warnings.concat(winner.warnings); var slotLast = null;
            winner.analysis.cells.forEach(function (original, trackIndex) {
                var cell = clone(original), fit = winner.fit[trackIndex], track = model.tracks[trackIndex];
                cell.sectionId = slot.motherId; cell.activitySlotId = slot.id;
                if (cell.on) {
                    cell.repeat = { mode: "preserve", periodBeats: fit.periodBeats, groups: fit.groups, contentExtentBeats: fit.contentExtentBeats, leftoverTailSeconds: Math.max(0, slot.end - fit.lastSourceEnd) * secondsPerBeat, finalEnvelopePaddingOutsideBeats: fit.finalEnvelopePaddingOutsideBeats, reason: "Complete groups retain original offsets and period; only empty final generated padding may lie beyond this slot." };
                    var trackLast = null;
                    for (var n = 0; n < fit.groups; n++) { fit.sources.forEach(function (source) { var at = slot.start + n * fit.periodBeats + source.start - cell.sourceWindow.start, copiedEnd = at + (source.end - source.start); if (at < slot.start - EPS || copiedEnd > slot.end + EPS) { reject("INTERNAL_BOUNDARY", "A complete copy would cross its declared activity/mother boundary.", { motherId: slot.motherId, slotId: slot.id, trackId: track.id }); } if (copies.length >= 10000) { reject("COPY_BUDGET", "The complete strict arrangement exceeds10000 whole-Clip copies.", {}, "Reduce repetition or source scope before Build."); } appendCopy(copies, track, source, at); copies[copies.length - 1].end = copiedEnd; trackLast = trackLast === null ? copiedEnd : Math.max(trackLast, copiedEnd); copyBytes += jsonBytes(copies[copies.length - 1]) + 1; if (copyBytes > 14 * 1048576) { reject("OUTPUT_BUDGET", "Whole-Clip copy metadata exceeds the bounded strict-plan report budget.", {}, "Reduce source-name size, repetition or source scope before Build."); } }); }
                    cell.repeat.leftoverTailSeconds = Math.max(0, slot.end - trackLast) * secondsPerBeat;
                    slotLast = slotLast === null ? trackLast : Math.max(slotLast, trackLast);
                    if (cell.repeat.leftoverTailSeconds > EPS * secondsPerBeat) { warnings.push(track.name + " / " + slot.id + ": " + cell.repeat.leftoverTailSeconds + " seconds after the last complete source Clip remain unfilled; this is not measured audio silence."); }
                }
                slot.cells.push(cell);
            });
            slot.lastSourceEndSeconds = slotLast === null ? null : (slotLast - start) * secondsPerBeat;
            slot.leftoverTailSeconds = (slot.end - (slotLast === null ? slot.start : slotLast)) * secondsPerBeat;
            chosen.push(winner.analysis);
        }); }
        var matrix = model.tracks.map(function (t) { return { trackId: t.id, name: t.name, cells: [] }; }), rulers = [], lastSourceEnd = copies.length ? Math.max.apply(null, copies.map(function (c) { return c.end; })) : null;
        mothers.forEach(function (mother) {
            var slots = slotMeta.filter(function (s) { return same(s.motherId, mother.id); }), energyTracks = [], score = 0;
            slots.forEach(function (s) { score += s.energy.score * (s.endSeconds - s.startSeconds) / (mother.endSeconds - mother.startSeconds); energyTracks = energyTracks.concat(s.energy.tracks); });
            mother.energy = { score: Math.round(score * 1000) / 1000, label: energyLabel(score), explanation: "Duration-weighted source-energy estimates across voice slots, not rendered mix loudness.", tracks: energyTracks, coverage: energyCoverage(energyTracks) };
            matrix.forEach(function (row, index) {
                var cells = slots.map(function (s) { return s.cells[index]; }), on = cells.some(function (c) { return c.on; }), windows = {}, fixed = cells[0].override;
                cells.forEach(function (c) { if (c.sourceWindow) { windows[JSON.stringify(c.sourceWindow)] = c.sourceWindow; } if (c.override !== fixed) { fixed = null; } });
                var names = Object.keys(windows), one = names.length === 1 ? clone(windows[names[0]]) : null;
                row.cells.push({ sectionId: mother.id, trackId: row.trackId, on: on, automatic: cells.some(function (c) { return c.automatic; }), override: fixed, sourceWindow: one, reason: "Explicit mother contains " + slots.length + " independent voice activity slots; manual WHO/Never retain priority.", activitySlotIds: slots.map(function (s) { return s.id; }), slotSourceWindows: cells.map(function (c) { return { slotId: c.activitySlotId, on: c.on, sourceWindow: clone(c.sourceWindow) }; }) });
                if (on) { mother.activeTrackIds.push(row.trackId); }
            });
            rulers.push({ start: mother.start, end: mother.end, name: mother.label + (mother.enabled ? "" : " (disabled)"), color: COLORS.REFERENCE });
        });
        var end = start + targetSeconds * beatsPerSecond, timing = { mode: "source-seconds-strict", complete: true, timeDomain: "source-seconds", sourceSha256: spec.sourceSha256.toLowerCase(), referenceTempoBpm: own(spec, "referenceTempoBpm") ? spec.referenceTempoBpm : null, targetTempoBpm: snap.tempo, referenceDurationSeconds: targetSeconds, idealTargetDurationSeconds: targetSeconds, targetDurationSeconds: (end - start) * secondsPerBeat, targetSeconds: targetSeconds, actualSeconds: (end - start) * secondsPerBeat, deltaSeconds: (end - start) * secondsPerBeat - targetSeconds, durationDeltaSeconds: (end - start) * secondsPerBeat - targetSeconds, targetDurationBeats: end - start, durationDeltaBeats: 0, lastSourceEndSeconds: lastSourceEnd === null ? null : (lastSourceEnd - start) * secondsPerBeat, trailingGapSeconds: (end - (lastSourceEnd === null ? start : lastSourceEnd)) * secondsPerBeat, contentMeaning: "Last Clip geometry only; no audio rendering, listening or silence detection." };
        if (!copies.length) { warnings.push("No musical clips are planned under the current Auto/WHO/Never choices. Mother/ruler span is retained; this is not an audio-duration or audible-content claim."); }
        var used = {}, sourceIds = {}; copies.forEach(function (c) { used[key(c.trackId)] = true; sourceIds[key(c.sourceId)] = true; });
        var plan = { nativeWriteAuthority: false, sections: mothers, activitySlots: slotMeta, copies: copies, rulers: rulers, matrix: matrix, start: start, end: end, totalBars: (end - start) / bar, actualMinutes: (end - start) / snap.tempo, warnings: warnings, referenceTiming: timing, protectedTrackIds: protectedIds.slice(), alwaysSourceContext: alwaysSourceContext(model), algorithm: { version: PROFILE.version, mode: "reference-mother-strict", durationSource: "explicit source-second mother boundaries converted directly by Set BPM", selection: "existing whole-window/WHO rules, exact content-end fit and deterministic energy choice", gridBars: null, activitySlotsAreSongSections: false }, durationReport: { schema: "huaidj.reference-duration-report/1", status: "ready", timeDomain: "source-seconds", sourceSha256: spec.sourceSha256.toLowerCase(), targetSeconds: targetSeconds, actualSeconds: timing.actualSeconds, deltaSeconds: timing.deltaSeconds, constraints: [], lastSourceEndSeconds: timing.lastSourceEndSeconds, trailingGapSeconds: timing.trailingGapSeconds } };
        if (spec.activityMode === "controlled") {
            var moved = controlledRuns.filter(function (run) { return Math.abs(run.entryShiftSeconds) > EPS * secondsPerBeat || Math.abs(run.exitShiftSeconds) > EPS * secondsPerBeat; });
            plan.voiceRuns = controlledRuns; plan.controlledSearch = controlledSearch; plan.referenceTiming.activityMode = "controlled"; plan.algorithm.activityMode = "controlled"; plan.algorithm.selection = "Deduplicated complete source assignments in deterministic energy order, bounded run-capacity backtracking and hard mother scheduling";
            plan.durationReport.activityMode = "controlled"; plan.durationReport.voiceRunCount = controlledRuns.length; plan.durationReport.shiftedRunCount = moved.length; plan.durationReport.activityAlignedExactly = moved.length === 0; plan.durationReport.maximumActivityShiftSeconds = controlledRuns.reduce(function (largest, run) { return Math.max(largest, Math.abs(run.entryShiftSeconds), Math.abs(run.exitShiftSeconds), Math.abs(run.gapShiftSeconds)); }, 0); plan.durationReport.activityShifts = controlledRuns.map(function (run) { return { runId: run.id, motherId: run.motherId, trackId: run.trackId, entryShiftSeconds: run.entryShiftSeconds, exitShiftSeconds: run.exitShiftSeconds, gapShiftSeconds: run.gapShiftSeconds }; });
        }
        plan.summary = { sourceTrackCount: model.tracks.length, sourceClipCount: Object.keys(sourceIds).length, usedTracks: model.tracks.filter(function (t) { return own(used, key(t.id)); }).map(function (t) { return { id: t.id, name: t.name, role: t.role }; }), sectionCount: mothers.length, activitySlotCount: slotMeta.length, copyCount: copies.length, rulerCount: rulers.length, startBeat: start, endBeat: end, actualMinutes: plan.actualMinutes, variant: settings.variant || "A", limitedVariation: Object.keys(usedBlocks).length < 2, distinctSourceGroups: Object.keys(usedBlocks).length, warningCount: warnings.length, energyArc: mothers.map(function (m) { return { sectionId: m.id, label: m.energy.label, score: m.energy.score, target: m.targetEnergy }; }), analysisCoverage: { analyzedTracks: 0, heuristicTracks: 0, partiallyAnalyzedTracks: 0, sampledTracks: 0 } };
        try { assertNoCollisions(snap, plan); } catch (collisionError) { reject("DESTINATION_OR_SOURCE_GUARD", String(collisionError.message || collisionError), {}, "Read the current sources and clear or choose a verified empty destination before Build."); }
        if (jsonBytes(plan) > 16 * 1048576) { reject("OUTPUT_BUDGET", "Strict mother plan exceeds the bounded16MiB JSON report budget.", {}, "Reduce repetition, long names or source scope before Build."); }
        return plan;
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
    // Optional data-only recipes from the reference material compiler. These
    // are current whole-Clip assertions, not saved pins or host write authority.
    function retainedMaterialWindows(model, sections, options, value) {
        function record(v, allowed) {
            if (!v || typeof v !== "object" || (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length) || array(v) || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) { fail("Retained material windows require ordinary data records."); }
            var names = Object.getOwnPropertyNames(v);
            names.forEach(function (name) { var d = Object.getOwnPropertyDescriptor(v, name); if ((allowed && allowed.indexOf(name) < 0) || !d || !own(d, "value") || !d.enumerable) { fail("Retained material windows contain an unsupported or executable field."); } });
            return names;
        }
        function one(v) {
            if (!v || typeof v !== "object" || (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length) || !array(v) || Object.getPrototypeOf(v) !== Array.prototype || v.length !== 1 || Object.getOwnPropertyNames(v).length !== 2) { fail("Retained material windows require one complete source Clip."); }
            var d = Object.getOwnPropertyDescriptor(v, "0"); if (!d || !own(d, "value") || !d.enumerable) { fail("Retained material windows contain an executable array field."); } return d.value;
        }
        var names = record(value), known = {}, result = {}, bar = model.phraseBeats / 8;
        if (names.length > 2048) { fail("Retained material window count exceeds 2048 cells."); }
        if (names.length && (!referenceSections(sections) || (own(options, "sourceTiming") && options.sourceTiming !== "preserve") || (own(options, "repeatTail") && options.repeatTail !== "preserve") || options.kickAware !== false || own(options, "motifContract"))) { fail("Retained material windows require Reference sections, Preserve timing/tails, kickAware false and no motif contract."); }
        model.tracks.forEach(function (track) { sections.forEach(function (s) { known[key(String(track.id) + ":" + String(s.id))] = track; }); });
        names.forEach(function (name) {
            var track = known[key(name)], window = Object.getOwnPropertyDescriptor(value, name).value;
            if (!track || track.isMidi) { fail("A retained material window refers to an unavailable audio track or section: " + name + "."); }
            record(window, ["start", "end", "quantumBeats", "clipIds", "sourceClips"]);
            var clipId = one(window.clipIds), original = one(window.sourceClips), source;
            record(original, ["id", "start", "end"]);
            if (!validId(clipId) || !validId(original.id)) { fail("Retained material Clip identities must be current primitive IDs."); }
            source = track.clips.filter(function (c) { return same(c.id, clipId); })[0];
            if (!source || !same(original.id, source.id) || original.start !== source.start || original.end !== source.end || window.quantumBeats !== bar || !finite(window.start) || !finite(window.end) || window.start < 0 || window.end <= window.start || window.start !== Math.floor(source.start / bar) * bar || window.end !== Math.ceil(source.end / bar) * bar || source.start < window.start || source.end > window.end) { fail("Retained material Clip identity, boundaries or whole-bar envelope changed for " + name + "."); }
            var occupants = track.clips.filter(function (c) { return c.start < window.end && c.end > window.start; });
            if (occupants.length !== 1 || !same(occupants[0].id, source.id)) { fail("Retained material window is no longer an exclusive complete Clip for " + name + "."); }
            result[name] = clone(window);
        });
        return result;
    }
    // Explicit runtime user windows carry separate intent from generated
    // single-Clip recipes. Reuse the planner's complete-window assertions while
    // validating even currently OFF cells before any allocation takes place.
    function retainedUserWindows(model, sections, options, value) {
        var nodes = 0;
        function record(v, allowed) {
            if (!v || typeof v !== "object" || (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length) || array(v) || (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null)) { fail("Explicit user windows require ordinary data records."); }
            var names = Object.getOwnPropertyNames(v); nodes += names.length + 1;
            if (nodes > 200000 || names.length > (allowed ? allowed.length : 2048)) { fail("Explicit user window data exceeds its bound."); }
            names.forEach(function (name) { var d = Object.getOwnPropertyDescriptor(v, name); if (name.length > 4096 || (allowed && allowed.indexOf(name) < 0) || !d || !own(d, "value") || !d.enumerable) { fail("Explicit user windows contain an unsupported or executable field."); } }); return names;
        }
        function list(v, limit) {
            if (!v || typeof v !== "object" || (typeof Object.getOwnPropertySymbols === "function" && Object.getOwnPropertySymbols(v).length) || !array(v) || Object.getPrototypeOf(v) !== Array.prototype || v.length > limit || Object.getOwnPropertyNames(v).length !== v.length + 1) { fail("Explicit user window arrays must be ordinary, dense and bounded."); }
            nodes += v.length + 1; if (nodes > 200000) { fail("Explicit user window data exceeds its bound."); }
            for (var i = 0; i < v.length; i++) { var d = Object.getOwnPropertyDescriptor(v, String(i)); if (!d || !own(d, "value") || !d.enumerable) { fail("Explicit user windows contain an executable array field."); } } return v;
        }
        var names = record(value), known = {}, result = {}, bar = model.phraseBeats / 8;
        model.tracks.forEach(function (track) { sections.forEach(function (s) { known[key(String(track.id) + ":" + String(s.id))] = track; }); });
        names.forEach(function (name) {
            var track = known[key(name)], window = Object.getOwnPropertyDescriptor(value, name).value, quantum, current, assertions, seen, occupants;
            if (!track) { fail("An explicit user window refers to an unavailable track or section: " + name + "."); }
            record(window, ["start", "end", "quantumBeats", "clipIds", "sourceClips", "repeatMeta", "phraseCount", "expanded", "trackIds"]);
            quantum = own(window, "quantumBeats") ? window.quantumBeats : (model.sourceWindowBeats || model.phraseBeats);
            if (!finite(quantum) || quantum <= 0 || Math.abs(quantum / bar - Math.round(quantum / bar)) > EPS || !finite(window.start) || !finite(window.end) || window.start < 0 || window.end <= window.start || Math.abs(window.start / quantum - Math.round(window.start / quantum)) > EPS || Math.abs(window.end / quantum - Math.round(window.end / quantum)) > EPS) { fail("An explicit user window has invalid whole-bar geometry for " + name + "."); }
            current = closeWindow([track], window.start, window.end, model.phraseBeats, quantum);
            occupants = track.clips.filter(function (c) { return c.start < window.end && c.end > window.start; });
            if (Math.abs(current.start - window.start) > EPS || Math.abs(current.end - window.end) > EPS || !current.clipIds.length || occupants.some(function (c) { return c.start < window.start - EPS || c.end > window.end + EPS || !hasId(current.clipIds, c.id); })) { fail("An explicit user window changed or would crop complete source Clips for " + name + "."); }
            if (own(window, "clipIds")) {
                assertions = list(window.clipIds, 10000); seen = {};
                assertions.forEach(function (id) { if (!validId(id) || own(seen, key(id)) || !hasId(current.clipIds, id)) { fail("Explicit user window Clip identities changed for " + name + "."); } seen[key(id)] = true; });
                if (assertions.length !== current.clipIds.length || !current.clipIds.every(function (id) { return own(seen, key(id)); })) { fail("Explicit user window Clip identities are incomplete for " + name + "."); }
            }
            if (own(window, "sourceClips")) {
                assertions = list(window.sourceClips, 10000); seen = {};
                assertions.forEach(function (original) { record(original, ["id", "start", "end"]); if (!validId(original.id) || !finite(original.start) || !finite(original.end) || !hasId(current.clipIds, original.id) || !track.clips.some(function (c) { return same(c.id, original.id) && Math.abs(c.start - original.start) <= EPS && Math.abs(c.end - original.end) <= EPS; })) { fail("Explicit user window source Clip identity or boundaries changed for " + name + "."); } seen[key(original.id)] = true; });
                if (!current.clipIds.every(function (id) { return own(seen, key(id)); })) { fail("Explicit user window source Clip assertions are incomplete for " + name + "."); }
            }
            if (own(window, "phraseCount") && (!integer(window.phraseCount) || window.phraseCount < 1)) { fail("Explicit user window phrase count is invalid."); }
            if (own(window, "expanded") && typeof window.expanded !== "boolean") { fail("Explicit user window expansion state is invalid."); }
            if (own(window, "trackIds")) { list(window.trackIds, 2048).forEach(function (id) { if (!validId(id)) { fail("Explicit user window track metadata is invalid."); } }); }
            if (own(window, "repeatMeta")) {
                var repeat = window.repeatMeta; record(repeat, ["mode", "periodBeats", "finalStopBeats", "context", "pinned", "reason"]); record(repeat.context, ["start", "end"]);
                if (["preserve", "section-end"].indexOf(repeat.mode) < 0 || repeat.mode !== (options.repeatTail || "preserve") || !finite(repeat.periodBeats) || Math.abs(repeat.periodBeats - (window.end - window.start)) > EPS || !finite(repeat.finalStopBeats) || repeat.finalStopBeats < 0 || !finite(repeat.context.start) || !finite(repeat.context.end) || repeat.context.end <= repeat.context.start || (own(repeat, "pinned") && typeof repeat.pinned !== "boolean") || (own(repeat, "reason") && (typeof repeat.reason !== "string" || repeat.reason.length > 4096))) { fail("Explicit user window repeat metadata is invalid for " + name + "."); }
                var context = closeWindow([track], repeat.context.start, repeat.context.end, model.phraseBeats, model.sourceWindowBeats);
                if (Math.abs(context.start - repeat.context.start) > EPS || Math.abs(context.end - repeat.context.end) > EPS) { fail("Explicit user window repeat context changed for " + name + "."); }
            }
            result[name] = clone(window);
        });
        if (JSON.stringify(result).length > 16777216) { fail("Explicit user window data exceeds its serialized bound."); } return result;
    }
    function regenerateUnlocked(model, sections, overrides, options, locks, retainedSourceWindowByCell, explicitUserWindowByCell) {
        validateSnapshot(model.snapshot); validateSections(sections); options = options || {}; overrides = overrides || {}; locks = locks || { sections: {}, tracks: {} };
        var sectionLocks = locks.sections || {}, trackLocks = locks.tracks || {}, current = options.currentPlan || null, nextSections = clone(sections), nextOverrides = clone(overrides), nextOptions = clone(options), warnings = [], lockedAny = false, priorSections = {}, rows = {}, i, j, section, prior, row, cell, cellKey, block, window, detail, target, minimum = 0, fixed = [], values = [], priors = [], winner, cost, bestCost, priorsTotal = 0;
        delete nextOptions.currentPlan; nextOptions.sourceBlockBySection = {}; nextOptions.lockedCells = {}; nextOptions.sourceWindowByCell = {};
        var retained = typeof retainedSourceWindowByCell === "undefined" ? null : retainedMaterialWindows(model, sections, options, retainedSourceWindowByCell);
        if (retained) { Object.keys(retained).forEach(function (cellKey) { nextOptions.sourceWindowByCell[cellKey] = clone(options.sourceWindowByCell && own(options.sourceWindowByCell, cellKey) ? options.sourceWindowByCell[cellKey] : retained[cellKey]); }); }
        var userWindows = typeof explicitUserWindowByCell === "undefined" ? null : retainedUserWindows(model, sections, options, explicitUserWindowByCell);
        if (userWindows) { Object.keys(userWindows).forEach(function (cellKey) { nextOptions.sourceWindowByCell[cellKey] = clone(userWindows[cellKey]); }); }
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
                // A real locked OFF cell also removes the generated recipe.
                if (retained || userWindows) { delete nextOptions.sourceWindowByCell[cellKey]; }
                if (cell.override === null || typeof cell.override === "undefined") { delete nextOverrides[cellKey]; } else { nextOverrides[cellKey] = cell.override; }
                if (cell.on) {
                    if (!cell.sourceWindow) { fail("The current preview is missing a locked cell's source window."); }
                    window = clone(cell.sourceWindow); window.clipIds = model.tracks[j].clips.filter(function (c) { return hasId(window.clipIds || [], c.id); }).map(function (c) { return c.id; });
                    // A retained bar envelope in Preserve mode already carries
                    // its complete repeat context. Re-closing that context on
                    // the default eight-bar grid would expand and reject it.
                    var samePreserveContext = ((retained && own(retained, cellKey)) || (userWindows && own(userWindows, cellKey))) && cell.repeat && cell.repeat.mode === "preserve" && cell.repeat.periodBeats === window.end - window.start && cell.repeat.finalStopBeats === 0 && cell.repeat.context && cell.repeat.context.start === window.start && cell.repeat.context.end === window.end;
                    if (samePreserveContext) { delete window.repeatMeta; }
                    else if (cell.repeat) { window.repeatMeta = clone(cell.repeat); }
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
    return { VERSION: "0.5.0", algorithmProfile: algorithmProfile, guidedPreset: guidedPreset, sectionTypes: TYPES.slice(), scan: scan, makeSections: makeSections, makeReferenceSections: makeReferenceSections, makeBoundedReferencePlan: makeBoundedReferencePlan, validateSections: validateSections, moveSection: moveSection, addSection: addSection, removeSection: removeSection, resizeSection: resizeSection, makePlan: makePlan, regenerateUnlocked: regenerateUnlocked, energyEstimate: energyEstimate, assertNoCollisions: assertNoCollisions, signature: signature };
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LW; }
