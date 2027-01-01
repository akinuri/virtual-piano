const NAMES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
const SAMPLE_STEP = 3; // one recording every 3 semitones, the rest are pitch-shifted

const RELEASE = 0.08; // how fast a released note fades, in seconds
const SUSTAIN_RELEASE = 0.8;
const BEND_RANGE = 200; // cents at full wheel, 2 semitones

const ctx = new AudioContext({ latencyHint: "interactive" });

// Keeps big chords from clipping.
const output = new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 8, attack: 0.002 });
output.connect(ctx.destination);

const ANALYSIS = { fftSize: 16384, smoothingTimeConstant: 0.5 };
/** Measure the sound of the song, of the keys the user holds, and of those that still ring after their release. */
export const analysers = {
    song: new AnalyserNode(ctx, ANALYSIS),
    user: new AnalyserNode(ctx, ANALYSIS),
    ringing: new AnalyserNode(ctx, ANALYSIS),
};

// Shifts the pitch of every note the user holds.
const bend = new ConstantSourceNode(ctx, { offset: 0 });
bend.start();

let sustain = false;
let ring = 0; // seconds a note goes on after its key is released

/** @type {Map<number, { buffer: AudioBuffer, start: number }>} */
const samples = new Map();
/** @typedef {{ source: AudioBufferSourceNode, gain: GainNode }} Voice */

/** Notes held by the user. @type {Map<number, Voice>} */
const voices = new Map();

/** @param {number} midi */
function sampleUrl(midi) {
    return `samples/${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}.mp3`;
}

/**
 * Seconds of silence before the note, skipped so keys respond instantly.
 * @param {AudioBuffer} buffer
 */
function leadingSilence(buffer) {
    const first = buffer.getChannelData(0).findIndex((value) => Math.abs(value) > 0.005);
    return Math.max(0, first / buffer.sampleRate - 0.002);
}

/**
 * Loads the recordings needed for a range of notes, except those already loaded.
 * @param {number} from
 * @param {number} to
 */
export async function loadSamples(from, to) {
    const loads = [];
    for (let midi = from - from % SAMPLE_STEP; midi <= to; midi += SAMPLE_STEP) {
        if (samples.has(midi)) {
            continue;
        }
        loads.push((async () => {
            const response = await fetch(sampleUrl(midi));
            if (!response.ok) {
                throw new Error(`${response.url}: ${response.status}`);
            }
            const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
            samples.set(midi, { buffer, start: leadingSilence(buffer) });
        })());
    }
    await Promise.all(loads);
}

/** Browsers keep audio suspended until the user interacts with the page. */
export function unlockAudio() {
    if (ctx.state !== "running") {
        ctx.resume();
    }
}

export function isAudioRunning() {
    return ctx.state === "running";
}

/** @param {() => void} callback */
export function onAudioStateChange(callback) {
    ctx.addEventListener("statechange", callback);
}

const WRONG_VOLUME = 0.2;
let lastBuzz = -1;

/** A short warning buzz for a wrong key: a square wave that flutters at half its own pitch. */
export function playWrong() {
    const now = ctx.currentTime;
    if (now - lastBuzz < 0.08) {
        return; // several wrong keys at once make one buzz
    }
    lastBuzz = now;
    const tone = new OscillatorNode(ctx, { type: "square", frequency: 130.8 });
    const flutter = new OscillatorNode(ctx, { frequency: 65.4 });
    const depth = new GainNode(ctx, { gain: 0.5 });
    const fluttered = new GainNode(ctx, { gain: 0.5 });
    const highpass = new BiquadFilterNode(ctx, { type: "highpass", frequency: 330, Q: 0 });
    const lowpass = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 1200, Q: 0 });
    const volume = new GainNode(ctx, { gain: WRONG_VOLUME });
    volume.gain.setTargetAtTime(0, now + 0.15, 0.025);
    flutter.connect(depth).connect(fluttered.gain);
    tone.connect(fluttered).connect(highpass).connect(lowpass).connect(volume).connect(output);
    for (const oscillator of [tone, flutter]) {
        oscillator.start(now);
        oscillator.stop(now + 0.35);
    }
}

/** The clock that notes are scheduled on, in seconds. */
export function audioTime() {
    return ctx.currentTime;
}

/** How far the speakers lag behind that clock, in seconds. */
export function audioDelay() {
    return ctx.outputLatency || 0;
}

/**
 * @param {number} midi
 * @param {number} velocity How hard the key was hit, 0 to 1
 * @param {number} when 0 is now
 * @param {AnalyserNode} analyser
 * @returns {Voice | undefined}
 */
function startVoice(midi, velocity, when, analyser) {
    const root = [midi, midi - 1, midi + 1].find((note) => samples.has(note));
    if (root === undefined) {
        return;
    }
    const { buffer, start } = samples.get(root);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 2 ** ((midi - root) / 12) });
    const gain = new GainNode(ctx, { gain: velocity ** 1.5 });
    source.connect(gain).connect(output);
    gain.connect(analyser);
    source.start(when, start);
    return { source, gain };
}

/**
 * @param {Voice} voice
 * @param {number} when
 * @param {number} release
 */
function endVoice(voice, when, release) {
    voice.gain.gain.setTargetAtTime(0, when, release);
    voice.source.stop(when + release * 8);
}

/**
 * @param {number} midi
 * @param {number} velocity How hard the key was hit, 0 to 1
 */
export function noteOn(midi, velocity = 1) {
    noteOff(midi);
    const voice = startVoice(midi, velocity, 0, analysers.user);
    if (!voice) {
        return;
    }
    const { source } = voice;
    bend.connect(source.detune);
    source.onended = () => bend.disconnect(source.detune);
    voices.set(midi, voice);
}

/** @param {number} midi */
export function noteOff(midi) {
    const voice = voices.get(midi);
    if (!voice) {
        return;
    }
    voices.delete(midi);
    voice.gain.disconnect(analysers.user);
    voice.gain.connect(analysers.ringing);
    // It fades evenly, and after 4 times the release almost nothing is left.
    endVoice(voice, ctx.currentTime, sustain ? SUSTAIN_RELEASE : Math.max(RELEASE, ring / 4));
}

/**
 * Plays a note at an exact time. For tunes, so the user's wheel and sustain don't affect it.
 * @param {number} midi
 * @param {number} velocity 0 to 1
 * @param {number} when
 * @param {number} duration
 */
export function scheduleNote(midi, velocity, when, duration) {
    const voice = startVoice(midi, velocity, when, analysers.song);
    if (voice) {
        endVoice(voice, when + duration, RELEASE);
    }
    return voice;
}

/**
 * Cuts a scheduled note short.
 * @param {Voice} voice
 */
export function silence(voice) {
    voice.gain.gain.cancelScheduledValues(ctx.currentTime);
    endVoice(voice, ctx.currentTime, 0.02);
}

/** @param {number} seconds How long notes ring after their key is released, unless the keyboard's own sustain is on. 0 is off */
export function setRing(seconds) {
    ring = seconds;
}

/**
 * The keyboard's pedal or button: notes ring longer after their key is released.
 * @param {boolean} on
 */
export function setSustain(on) {
    sustain = on;
}

/** @param {number} amount -1 (wheel fully down) to 1 (fully up) */
export function setPitchBend(amount) {
    bend.offset.setTargetAtTime(amount * BEND_RANGE, ctx.currentTime, 0.005);
}
