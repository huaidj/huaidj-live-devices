/* LoopWeaver 0.4.0 — bounded audio descriptors, MIT. ES5; no file or host writes. */
var LoopWeaverAudioAnalysis = (function () {
    "use strict";
    var LIMIT = 1048576;
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function positive(value, name) { if (!finite(value) || value <= 0) { throw new Error("Invalid " + name + "."); } return value; }
    function analyze(samples, sampleRate, options) {
        options = options || {};
        positive(sampleRate, "sample rate");
        if (sampleRate < 4000 || sampleRate > 384000) { throw new Error("Unsupported sample rate."); }
        var maximum = typeof options.maxSamples === "undefined" ? 262144 : options.maxSamples;
        if (!finite(maximum) || maximum < 128 || maximum > LIMIT || Math.floor(maximum) !== maximum) { throw new Error("Invalid analysis sample limit."); }
        if (!samples || !finite(samples.length) || samples.length < 128 || samples.length > maximum || Math.floor(samples.length) !== samples.length) { throw new Error("Audio analysis requires 128 to " + maximum + " contiguous samples."); }
        var beats = typeof options.beats === "undefined" ? null : positive(options.beats, "sampled beat count");
        var sum = 0, lowSum = 0, peak = 0, clipped = 0, low = 0;
        var alpha = 1 - Math.exp(-2 * Math.PI * 150 / sampleRate);
        var frameSize = Math.max(1, Math.round(sampleRate * 0.01));
        var frameEnergy = 0, frameCount = 0, previous = 0, baseline = 0, events = 0;
        var lastEvent = -sampleRate, refractory = Math.round(sampleRate * 0.05);
        var n = samples.length, i, x, level;
        for (i = 0; i < n; i++) {
            x = samples[i];
            if (!finite(x) || x < -1 || x > 1) { throw new Error("Samples must contain finite normalized PCM values in [-1, 1]."); }
            peak = Math.max(peak, Math.abs(x)); if (Math.abs(x) >= 0.999969) { clipped++; }
            sum += x * x; low += alpha * (x - low); lowSum += low * low;
            frameEnergy += x * x; frameCount++;
            if (frameCount === frameSize || i === n - 1) {
                level = Math.sqrt(frameEnergy / frameCount);
                // A rising 10 ms energy edge, above a slow local reference, separated by 50 ms.
                if (level > 0.005 && level > previous * 1.35 + 0.002 && level > baseline * 1.5 + 0.002 && i - lastEvent >= refractory) { events++; lastEvent = i; }
                baseline = baseline * 0.9 + level * 0.1; previous = level; frameEnergy = 0; frameCount = 0;
            }
        }
        return {rms: Math.sqrt(sum / n), peak: peak,
            transientDensity: beats === null ? null : events / beats,
            eventsPerSecond: events / (n / sampleRate), transientCount: events,
            lowFrequencyRatio: sum > 0 ? Math.max(0, Math.min(1, lowSum / sum)) : 0,
            clippedSampleRatio: clipped / n, sampleCount: n, sampledSeconds: n / sampleRate,
            sampledBeats: beats, coverage: options.complete === true ? "complete" : "sampled",
            method: "RMS, rising 10ms energy frames, 150Hz single-pole low-pass energy ratio",
            limitation: "Sample descriptors only; not perceived loudness, source separation, or mastering quality."};
    }
    return {VERSION: "0.4.0", MAX_SAMPLES: LIMIT, analyze: analyze};
}());
if (typeof module !== "undefined" && module.exports) { module.exports = LoopWeaverAudioAnalysis; }
