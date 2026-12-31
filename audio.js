const NAMES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
const SAMPLE_STEP = 3; // one recording every 3 semitones, the rest are pitch-shifted

const RELEASE = 0.08; // how fast a released note fades, in seconds
const SUSTAIN_RELEASE = 0.8;
const BEND_RANGE = 200; // cents at full wheel, 2 semitones

const ctx = new AudioContext({ latencyHint: "interactive" });

// Keeps big chords from clipping.
const output = new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 8, attack: 0.002 });
output.connect(ctx.destination);

// Shifts the pitch of every playing note.
const bend = new ConstantSourceNode(ctx, { offset: 0 });
bend.start();

let sustain = false;

/** @type {Map<number, { buffer: AudioBuffer, start: number }>} */
const samples = new Map();
/** @type {Map<number, { source: AudioBufferSourceNode, gain: GainNode }>} */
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
 * @param {number} from
 * @param {number} to
 */
export async function loadSamples(from, to) {
    const loads = [];
    for (let midi = from; midi <= to; midi += SAMPLE_STEP) {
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

/**
 * @param {number} midi
 * @param {number} velocity How hard the key was hit, 0 to 1
 */
export function noteOn(midi, velocity = 1) {
    noteOff(midi);
    const root = [midi, midi - 1, midi + 1].find((note) => samples.has(note));
    if (root === undefined) {
        return;
    }
    const { buffer, start } = samples.get(root);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 2 ** ((midi - root) / 12) });
    const gain = new GainNode(ctx, { gain: velocity ** 1.5 });
    bend.connect(source.detune);
    source.connect(gain).connect(output);
    source.onended = () => bend.disconnect(source.detune);
    source.start(0, start);
    voices.set(midi, { source, gain });
}

/** @param {number} midi */
export function noteOff(midi) {
    const voice = voices.get(midi);
    if (!voice) {
        return;
    }
    voices.delete(midi);
    const release = sustain ? SUSTAIN_RELEASE : RELEASE;
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, release);
    voice.source.stop(ctx.currentTime + release * 8);
}

/**
 * Sustained notes ring longer after their key is released.
 * @param {boolean} on
 */
export function setSustain(on) {
    sustain = on;
}

/** @param {number} amount -1 (wheel fully down) to 1 (fully up) */
export function setPitchBend(amount) {
    bend.offset.setTargetAtTime(amount * BEND_RANGE, ctx.currentTime, 0.005);
}
