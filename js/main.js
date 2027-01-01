import { isAudioRunning, loadSamples, noteOff, noteOn, onAudioStateChange, setPitchBend, setRing, setSustain, unlockAudio } from "./audio.js";
import "./guide.js";
import { connectMidi } from "./midi.js";
import { setupScroll } from "./scroll.js";
import { stepWithWheel } from "./slider.js";
import { setupSpectrum } from "./spectrum.js";
import { hideTooltips, setupTooltips } from "./tooltips.js";
import { startTune } from "./tune.js";

/**
 * The usual keyboard sizes, by number of keys.
 * @type {Record<string, { first: number, last: number }>}
 */
const KEYBOARDS = {
    37: { first: 48, last: 84 }, // C3 to C6
    49: { first: 36, last: 84 }, // C2 to C6
    61: { first: 36, last: 96 }, // C2 to C7
    76: { first: 28, last: 103 }, // E1 to G7
    88: { first: 21, last: 108 }, // A0 to C8
};
const SIZES = Object.keys(KEYBOARDS);
const DEFAULT_SIZE = "61";
const USABLE_KEY = "virtual-piano.usable-keys";
const RING_SECONDS = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 10]; // the steps of the sustain slider, finer where it's easier to hear
const RING_KEY = "virtual-piano.sustain";
const SIZE_KEY = "virtual-piano.keys";
const PHONE = matchMedia("(max-width: 700px), (max-height: 450px)"); // the same as in style.css
const BLACK_WIDTH = 0.58; // of a white key

// Black key centre, relative to the line between its two white keys (as on a real keyboard).
const BLACK_OFFSETS = { 1: -0.1, 3: 0.1, 6: -0.14, 8: 0, 10: 0.14 };

const WHITE_NAMES = { 0: "C", 2: "D", 4: "E", 5: "F", 7: "G", 9: "A", 11: "B" };

const MIDDLE_C = 60;
const FIRST_CODE_OCTAVE = 2;
// One computer key per white key from C2 up, so a key plays the same note on every size. Physical positions, so any layout works.
const CODES = [
    ..."1234567890".split("").map((char) => `Digit${char}`),
    ..."QWERTYUIOPASDFGHJKLZXCVBNM".split("").map((char) => `Key${char}`),
];

const keysEl = document.getElementById("keys");
const sizeEl = /** @type {HTMLSelectElement} */ (document.getElementById("size"));
const usableEl = /** @type {HTMLInputElement} */ (document.getElementById("usable"));
const usableValueEl = document.getElementById("usable-value");
const ringEl = /** @type {HTMLInputElement} */ (document.getElementById("ring"));
const ringValueEl = document.getElementById("ring-value");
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

/** Draws the keys of the current keyboard size, in place of the old ones. Those outside the usable range are disabled. */
function buildKeys() {
    const { first, last } = KEYBOARDS[sizeEl.value];
    const usable = KEYBOARDS[SIZES[usableEl.valueAsNumber]];
    const notes = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const whiteCount = notes.filter((midi) => midi % 12 in WHITE_NAMES).length;
    keysEl.style.setProperty("--whites", String(whiteCount));
    hideTooltips();
    keysEl.replaceChildren();
    keyEls.clear();
    codeToMidi.clear();
    let whites = 0;
    for (const midi of notes) {
        const offset = BLACK_OFFSETS[midi % 12];
        const disabled = midi < usable.first || midi > usable.last;
        const el = document.createElement("div");
        el.dataset.midi = String(midi);
        if (offset === undefined) {
            el.className = "key white";
            const name = WHITE_NAMES[midi % 12];
            const octave = Math.floor(midi / 12) - 1;
            const label = document.createElement("span");
            label.textContent = `${name}${octave}`;
            label.classList.toggle("middle-c", midi === MIDDLE_C);
            el.append(label);
            whites++;
            const code = CODES[(octave - FIRST_CODE_OCTAVE) * 7 + "CDEFGAB".indexOf(name)];
            if (code && !disabled) {
                codeToMidi.set(code, midi);
            }
        } else {
            el.className = "key black";
            el.style.width = `${BLACK_WIDTH / whiteCount * 100}%`;
            el.style.left = `${(whites + offset - BLACK_WIDTH / 2) / whiteCount * 100}%`;
        }
        el.classList.toggle("disabled", disabled);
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

/** Fits the slider to the current size: its right end is all of the keys. Phones have no slider, so there it's always all. */
function updateUsable() {
    const max = SIZES.indexOf(sizeEl.value);
    const saved = PHONE.matches ? -1 : SIZES.indexOf(localStorage.getItem(USABLE_KEY));
    usableEl.max = String(max);
    usableEl.value = String(saved === -1 ? max : Math.min(saved, max));
    usableEl.list.replaceChildren(...SIZES.slice(0, max + 1).map((_, i) => new Option("", String(i))));
    usableValueEl.textContent = SIZES[usableEl.valueAsNumber];
}

// The songs don't fit on 37 keys, so those are only on the slider.
sizeEl.append(...SIZES.slice(1).map((count) => new Option(`${count} keys`, count)));
if (localStorage.getItem(SIZE_KEY) === "37") {
    // It used to be in the list.
    localStorage.setItem(SIZE_KEY, "49");
    localStorage.setItem(USABLE_KEY, "37");
}
const savedSize = localStorage.getItem(SIZE_KEY);
sizeEl.value = savedSize in KEYBOARDS ? savedSize : DEFAULT_SIZE;
updateUsable();
buildKeys();

// Mouse and touch. Dragging slides across the keys.
const activePointers = new Set();

/** @param {PointerEvent} event */
function playPointer(event) {
    const holder = `pointer${event.pointerId}`;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest(".key:not(.disabled)");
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
// A long touch holds the key, instead of selecting text, vibrating or opening a menu.
keysEl.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
// Touch only counts as an interaction once the finger lifts.
window.addEventListener("pointerup", unlockAudio);

// Keys pressed in an open list are only for the list.
document.addEventListener("keydown", (event) => {
    if (event.target.matches("option")) {
        event.stopPropagation();
    }
});
// A list that closes gives up the focus, so Space plays instead of opening it again.
document.addEventListener("focusin", (event) => {
    if (event.target.matches("select") && event.relatedTarget?.matches("option")) {
        event.target.blur();
    }
});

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
    if (event.shiftKey && !keyEls.get(midi)?.matches(".black:not(.disabled)")) {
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
    deviceEl.textContent = midiDevices.join(", ") || "No keyboard connected";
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
                if (keyEls.has(note) && !keyEls.get(note).classList.contains("disabled") && isAudioRunning()) {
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

const scroll = setupScroll(keyEls);
const spectrum = setupSpectrum(keyEls);
const tune = startTune(keyEls);
setupTooltips();

/** Loads the sounds of the current keyboard size. */
async function loadSounds() {
    const { first, last } = KEYBOARDS[sizeEl.value];
    try {
        await loadSamples(first, last);
        return true;
    } catch (error) {
        console.error(error);
        messageEl.textContent = "Couldn't load the piano sounds. Reload to try again.";
        return false;
    }
}

sizeEl.addEventListener("change", () => {
    localStorage.setItem(SIZE_KEY, sizeEl.value);
    releaseAll();
    updateUsable();
    buildKeys();
    scroll.reset();
    tune.keysChanged();
    spectrum.keysChanged();
    loadSounds();
    sizeEl.blur(); // so Space plays instead of opening the list again
});

function changeUsable() {
    if (usableEl.value === usableEl.max) {
        localStorage.removeItem(USABLE_KEY); // all keys, also on a bigger size
    } else {
        localStorage.setItem(USABLE_KEY, SIZES[usableEl.valueAsNumber]);
    }
    releaseAll();
    updateUsable();
    buildKeys();
    tune.keysChanged();
    spectrum.keysChanged();
}

usableEl.addEventListener("input", changeUsable);
stepWithWheel(usableEl, changeUsable);

function updateRing() {
    const seconds = RING_SECONDS[ringEl.valueAsNumber];
    const text = seconds === 0 ? "Off" : `${seconds} s`;
    setRing(seconds);
    ringValueEl.textContent = text;
    ringEl.setAttribute("aria-valuetext", text);
    localStorage.setItem(RING_KEY, String(seconds));
}

ringEl.addEventListener("input", updateRing);
stepWithWheel(ringEl, updateRing);
const savedRing = Number(localStorage.getItem(RING_KEY));
// The first step that is at least as long as the saved one.
ringEl.value = String(RING_SECONDS.findIndex((seconds) => seconds >= savedRing));
updateRing();

PHONE.addEventListener("change", () => {
    const before = usableEl.value;
    updateUsable();
    if (usableEl.value !== before) {
        releaseAll();
        buildKeys();
        tune.keysChanged();
        spectrum.keysChanged();
    }
});

if (await loadSounds()) {
    keysEl.classList.remove("loading");
    tune.enable();
    startMidi();
}
