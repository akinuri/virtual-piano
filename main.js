import { isAudioRunning, loadSamples, noteOff, noteOn, onAudioStateChange, setPitchBend, setSustain, unlockAudio } from "./audio.js";
import { connectMidi } from "./midi.js";
import { setupScroll } from "./scroll.js";
import { startTune } from "./tune.js";

const FIRST = 36; // C2
const LAST = 96; // C7
const WHITE_COUNT = 36;
const BLACK_WIDTH = 0.58; // of a white key

// Black key centre, relative to the line between its two white keys (as on a real keyboard).
const BLACK_OFFSETS = { 1: -0.1, 3: 0.1, 6: -0.14, 8: 0, 10: 0.14 };

const WHITE_NAMES = { 0: "C", 2: "D", 4: "E", 5: "F", 7: "G", 9: "A", 11: "B" };

// One computer key per white key, left to right. Physical positions, so any layout works.
const CODES = [
    ..."1234567890".split("").map((char) => `Digit${char}`),
    ..."QWERTYUIOPASDFGHJKLZXCVBNM".split("").map((char) => `Key${char}`),
];

const keysEl = document.getElementById("keys");
const deviceEl = document.getElementById("device");
const messageEl = document.getElementById("message");
const sustainEl = document.getElementById("sustain");
const pitchEl = document.getElementById("pitch");

/** @type {Map<number, HTMLElement>} */
const keyEls = new Map();
/** @type {Map<string, number>} Computer key code -> white key note */
const codeToMidi = new Map();
/** What holds each note down: a computer key code, a pointer or a MIDI key. @type {Map<string, number>} */
const held = new Map();

function buildKeys() {
    let whites = 0;
    for (let midi = FIRST; midi <= LAST; midi++) {
        const offset = BLACK_OFFSETS[midi % 12];
        const el = document.createElement("div");
        el.dataset.midi = String(midi);
        if (offset === undefined) {
            const code = CODES[whites];
            el.className = "key white";
            el.textContent = `${WHITE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
            codeToMidi.set(code, midi);
            whites++;
        } else {
            el.className = "key black";
            el.style.width = `${BLACK_WIDTH / WHITE_COUNT * 100}%`;
            el.style.left = `${(whites + offset - BLACK_WIDTH / 2) / WHITE_COUNT * 100}%`;
        }
        keyEls.set(midi, el);
        keysEl.append(el);
    }
}

/**
 * @param {string} holder
 * @param {number} midi
 * @param {number} [velocity]
 */
function press(holder, midi, velocity) {
    release(holder);
    held.set(holder, midi);
    keyEls.get(midi).classList.add("pressed");
    noteOn(midi, velocity);
    tune.strike(midi);
}

/** @param {string} holder */
function release(holder) {
    const midi = held.get(holder);
    if (midi === undefined) {
        return;
    }
    held.delete(holder);
    if (![...held.values()].includes(midi)) {
        keyEls.get(midi).classList.remove("pressed");
        noteOff(midi);
    }
}

function releaseAll() {
    for (const holder of [...held.keys()]) {
        release(holder);
    }
}

buildKeys();

// Mouse and touch. Dragging slides across the keys.
const activePointers = new Set();

/** @param {PointerEvent} event */
function playPointer(event) {
    const holder = `pointer${event.pointerId}`;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest(".key");
    if (!el) {
        release(holder);
        return;
    }
    const midi = Number(el.dataset.midi);
    if (held.get(holder) !== midi) {
        press(holder, midi);
    }
}

/** @param {PointerEvent} event */
function endPointer(event) {
    activePointers.delete(event.pointerId);
    release(`pointer${event.pointerId}`);
}

keysEl.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
        return;
    }
    unlockAudio();
    keysEl.setPointerCapture(event.pointerId);
    activePointers.add(event.pointerId);
    playPointer(event);
});
keysEl.addEventListener("pointermove", (event) => {
    if (activePointers.has(event.pointerId)) {
        playPointer(event);
    }
});
keysEl.addEventListener("lostpointercapture", endPointer);
// Touch only counts as an interaction once the finger lifts.
window.addEventListener("pointerup", unlockAudio);

// Computer keyboard.
window.addEventListener("keydown", (event) => {
    const white = codeToMidi.get(event.code);
    if (white === undefined || event.ctrlKey || event.altKey || event.metaKey) {
        return;
    }
    event.preventDefault();
    if (event.repeat) {
        return;
    }
    const midi = event.shiftKey ? white + 1 : white;
    // E and B have no black key to their right.
    if (event.shiftKey && !keyEls.get(midi)?.classList.contains("black")) {
        return;
    }
    unlockAudio();
    press(event.code, midi);
});
window.addEventListener("keyup", (event) => release(event.code));
window.addEventListener("blur", releaseAll);

// MIDI keyboard.
/** @type {string[]} */
let midiDevices = [];
let midiSustain = false;

/** @param {boolean} on */
function updateSustain(on) {
    midiSustain = on;
    setSustain(on);
    showMidiStatus();
}

/** @param {number} amount -1 (wheel fully down) to 1 (fully up) */
function updatePitchBend(amount) {
    setPitchBend(amount);
    pitchEl.style.setProperty("--bend", String(amount));
    pitchEl.classList.toggle("on", Math.abs(amount) > 0.01);
}

/** Shows the connected keyboard on the piano itself. */
function showMidiStatus() {
    const connected = midiDevices.length > 0;
    keysEl.closest(".case").classList.toggle("connected", connected);
    deviceEl.textContent = midiDevices.join(", ");
    sustainEl.classList.toggle("on", midiSustain);
    // A MIDI key doesn't count as an interaction, so the browser keeps the sound off.
    messageEl.textContent = connected && !isAudioRunning() ? "Click anywhere to turn on the sound" : "";
}

async function startMidi() {
    if (!navigator.requestMIDIAccess) {
        return;
    }
    try {
        await connectMidi({
            onNoteOn(note, velocity) {
                // Notes sent while the sound is off would all play at once later.
                if (keyEls.has(note) && isAudioRunning()) {
                    press(`midi${note}`, note, velocity);
                }
            },
            onNoteOff(note) {
                release(`midi${note}`);
            },
            onSustain: updateSustain,
            onPitchBend: updatePitchBend,
            onDevices(names) {
                if (names.length < midiDevices.length) {
                    // Unplugged, maybe with keys down or the wheel turned.
                    updateSustain(false);
                    updatePitchBend(0);
                    releaseAll();
                }
                midiDevices = names;
                showMidiStatus();
            },
        });
        onAudioStateChange(showMidiStatus);
    } catch (error) {
        console.error(error);
        messageEl.textContent = "MIDI is blocked in the browser's site settings";
    }
}

setupScroll(keyEls);
const tune = startTune(keyEls);

try {
    await loadSamples(FIRST, LAST);
    keysEl.classList.remove("loading");
    tune.enable();
    startMidi();
} catch (error) {
    console.error(error);
    messageEl.textContent = "Couldn't load the piano sounds. Reload to try again.";
}
