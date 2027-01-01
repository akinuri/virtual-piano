// The sound graph above the keys: how loud each pitch is right now, straight above its key.

import { analysers } from "./audio.js";

const SHOWN_KEY = "virtual-piano.sound-graph";
const MIN_DB = -85;
const MAX_DB = -30;
const TOP = 20; // px, for the numbers on the lines
const MAX_PEAKS = 5;
const PEAK_RANGE = 30; // dB below the loudest peak
const PEAK_PROMINENCE = 12; // dB above the valleys around it
const LABEL_TIME = 200; // ms between new numbers at a peak, or they are unreadable
const NARROW_KEY = 32; // px. Below this the numbers on the keys are turned
const FADE_IN = 300; // ms until a released key shows up in its own measurement
const FONT = "11px system-ui, sans-serif";

const caseEl = document.querySelector(".case");
const keysEl = document.getElementById("keys");
const toggleEl = document.getElementById("sound-graph");
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("spectrum"));
const ctx = canvas.getContext("2d");

const style = getComputedStyle(document.documentElement);
const sounds = [
    { analyser: analysers.ringing, color: "#9a9da6" },
    { analyser: analysers.song, color: style.getPropertyValue("--sounding") },
    { analyser: analysers.user, color: style.getPropertyValue("--pressed") },
].map((sound) => ({ ...sound, bins: new Float32Array(sound.analyser.frequencyBinCount) }));
const [ringing, song, user] = sounds;
const binHz = analysers.song.context.sampleRate / analysers.song.fftSize;

/** @param {number} midi */
function toHz(midi) {
    return 440 * 2 ** ((midi - 69) / 12);
}

/** @param {number} hz */
function formatHz(hz) {
    return hz.toFixed(hz < 1000 ? 1 : 0);
}

/**
 * @param {Float32Array} bins
 * @param {number} position Can be between two bins
 */
function dbAt(bins, position) {
    const bin = Math.floor(position);
    return bins[bin] + (bins[bin + 1] - bins[bin]) * (position - bin);
}

/**
 * The peaks between two bins, loudest first.
 * @param {Float32Array} bins
 * @param {number} first
 * @param {number} last
 */
function findPeaks(bins, first, last) {
    const peaks = [];
    for (let bin = Math.ceil(first); bin <= last; bin++) {
        const db = bins[bin];
        if (db < MIN_DB || db <= bins[bin - 1] || db < bins[bin + 1]) {
            continue;
        }
        const reach = Math.max(5, Math.round(bin * 0.02));
        const left = bins.subarray(Math.max(0, bin - reach), bin);
        const right = bins.subarray(bin + 1, bin + 1 + reach);
        if (Math.max(...left, ...right) > db || db - Math.max(Math.min(...left), Math.min(...right)) < PEAK_PROMINENCE) {
            continue;
        }
        // A parabola through the three highest points finds the top between the bins.
        const [before, after] = [bins[bin - 1], bins[bin + 1]];
        peaks.push({ bin: bin + (before - after) / (2 * (before - 2 * db + after)), db });
    }
    peaks.sort((a, b) => b.db - a.db);
    return peaks.filter(({ db }) => db > peaks[0].db - PEAK_RANGE).slice(0, MAX_PEAKS);
}

/**
 * @param {Map<number, HTMLElement>} keyEls
 */
export function setupSpectrum(keyEls) {
    let width = 0;
    let height = 0;
    /** The middle of each key, and of the ones that would come next on both sides. @type {{ midi: number, x: number }[]} */
    let keys = [];
    /** The position in the bins at each pixel, left to right. @type {number[]} */
    let positions = [];
    let drawn = false;
    /** When each key was last held. Only those that may still ring. @type {Map<HTMLElement, number>} */
    const lastHeld = new Map();
    /** The numbers at the peaks, by colour and nearest key. @type {Map<string, { hz: string, cents: string, time: number }>} */
    const readings = new Map();
    let frame = 0;

    /** @param {number} midi */
    function toX(midi) {
        const next = Math.min(keys.length - 1, Math.max(1, keys.findIndex((key) => key.midi >= midi)));
        const [from, to] = [keys[next - 1], keys[next]];
        return from.x + (to.x - from.x) * (midi - from.midi) / (to.midi - from.midi);
    }

    /** Lines up with the keys. */
    function measure() {
        width = keysEl.offsetWidth;
        canvas.style.width = `${width}px`;
        height = canvas.clientHeight;
        const ratio = Math.min(2, devicePixelRatio);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

        lastHeld.clear();
        // What each key should sound like
        for (const [midi, el] of keyEls) {
            el.dataset.hz = formatHz(toHz(midi));
        }
        keysEl.classList.toggle("narrow", keysEl.querySelector(".white").offsetWidth < NARROW_KEY);

        keys = [...keyEls].map(([midi, el]) => ({ midi, x: el.offsetLeft + el.offsetWidth / 2 }));
        keys.unshift({ midi: keys[0].midi - 1, x: -keys[0].x });
        keys.push({ midi: keys.at(-1).midi + 1, x: 2 * width - keys.at(-1).x });
        positions = [];
        let next = 1;
        for (let x = 0; x <= width; x++) {
            while (keys[next].x < x) {
                next++;
            }
            const [from, to] = [keys[next - 1], keys[next]];
            positions.push(toHz(from.midi + (to.midi - from.midi) * (x - from.x) / (to.x - from.x)) / binHz);
        }
        drawn = true; // clears it
    }

    /** @param {number} db */
    function toY(db) {
        const level = Math.min(1, Math.max(0, (db - MIN_DB) / (MAX_DB - MIN_DB)));
        return height - level * (height - TOP);
    }

    /**
     * Whether a released key can still be seen in the graph.
     * @param {HTMLElement} el
     */
    function isRinging(el) {
        if (!lastHeld.has(el)) {
            return false;
        }
        const rings = performance.now() - lastHeld.get(el) < FADE_IN
            || dbAt(ringing.bins, toHz(Number(el.dataset.midi)) / binHz) > MIN_DB;
        if (!rings) {
            lastHeld.delete(el);
        }
        return rings;
    }

    /**
     * A line at what each playing key should sound like.
     * @param {HTMLElement[]} playing
     */
    function drawLines(playing) {
        let free = 0; // where the next number fits
        for (const el of playing) {
            const x = toX(Number(el.dataset.midi));
            const text = `${el.dataset.hz} Hz`;
            const half = ctx.measureText(text).width / 2;
            const textX = Math.min(width - half, Math.max(half, x));
            const { color } = el.matches(".pressed") ? user : el.matches(".sounding") ? song : ringing;
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.6;
            ctx.fillRect(x - 0.5, TOP - 4, 1, height - TOP + 4);
            ctx.globalAlpha = 1;
            if (textX - half >= free) {
                ctx.fillText(text, textX, 11);
                free = textX + half + 6;
            }
        }
    }

    /**
     * What a peak really sounds like, and how far that is from the nearest key.
     * @param {number} hz
     * @param {number} midi The same, as a position between the keys
     * @param {string} color
     */
    function read(hz, midi, color) {
        const key = `${color} ${Math.round(midi)}`;
        const now = performance.now();
        const last = readings.get(key);
        if (last && now - last.time < LABEL_TIME) {
            return last;
        }
        const cents = Math.round((midi - Math.round(midi)) * 100);
        const sign = cents > 0 ? "+" : cents < 0 ? "−" : "";
        const reading = { hz: `${formatHz(hz)} Hz`, cents: `${sign}${Math.abs(cents)} ¢`, time: now };
        readings.set(key, reading);
        return reading;
    }

    /**
     * @param {Float32Array} bins
     * @param {string} color
     */
    function drawCurve(bins, color) {
        ctx.beginPath();
        ctx.moveTo(-2, height + 2);
        positions.forEach((position, x) => {
            // High up, many bins share a pixel: the loudest counts.
            let db = dbAt(bins, position);
            for (let bin = Math.ceil(position); bin < positions[x + 1]; bin++) {
                db = Math.max(db, bins[bin]);
            }
            ctx.lineTo(x, toY(db) + 1);
        });
        ctx.lineTo(width + 2, height + 2);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.stroke();
    }

    function draw() {
        frame = requestAnimationFrame(draw);
        if (height === 0) {
            return;
        }
        const active = sounds.filter(({ analyser, bins }) => {
            analyser.getFloatFrequencyData(bins);
            return bins.subarray(Math.floor(positions[0]), Math.ceil(positions.at(-1))).some((db) => db > MIN_DB);
        });
        const playing = [...keyEls.values()].filter((el) => {
            if (el.matches(".pressed")) {
                lastHeld.set(el, performance.now());
            }
            return el.matches(".pressed, .sounding") || isRinging(el);
        });
        if (active.length === 0 && playing.length === 0 && !drawn) {
            return;
        }
        drawn = active.length > 0 || playing.length > 0;
        ctx.clearRect(0, 0, width, height);
        ctx.font = FONT;
        ctx.textAlign = "center";
        const peaks = active.flatMap(({ bins, color }) => {
            drawCurve(bins, color);
            return findPeaks(bins, positions[0], positions.at(-1)).map((peak) => ({ ...peak, color }));
        });
        drawLines(playing);
        peaks.sort((a, b) => b.db - a.db);
        /** @type {{ x: number, y: number, half: number }[]} */
        const labels = [];
        for (const { bin, db, color } of peaks) {
            const hz = bin * binHz;
            const midi = 69 + 12 * Math.log2(hz / 440);
            const x = toX(midi);
            const y = toY(db);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
            // Beside the dot. The loudest come first; a label that would cover one of theirs is left out.
            const reading = read(hz, midi, color);
            const half = ctx.measureText(reading.hz).width / 2;
            const labelX = x + 8 + half * 2 > width ? x - 8 - half : x + 8 + half;
            const labelY = Math.min(height - 17, Math.max(TOP + 8, y + 4));
            if (labels.some((label) => Math.abs(label.x - labelX) < label.half + half + 6 && Math.abs(label.y - labelY) < 26)) {
                continue;
            }
            labels.push({ x: labelX, y: labelY, half });
            ctx.fillStyle = color === ringing.color ? color : "#e4e6ea";
            ctx.fillText(reading.hz, labelX, labelY);
            ctx.globalAlpha = 0.65;
            ctx.fillText(reading.cents, labelX, labelY + 13);
            ctx.globalAlpha = 1;
        }
    }

    /** @param {boolean} on */
    function setShown(on) {
        caseEl.classList.toggle("show-spectrum", on);
        toggleEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(SHOWN_KEY, String(on));
        cancelAnimationFrame(frame);
        if (on) {
            measure();
            draw();
        }
    }

    toggleEl.addEventListener("click", () => setShown(!caseEl.classList.contains("show-spectrum")));
    // Clicking doesn't take focus, so Space keeps meaning play / pause.
    toggleEl.addEventListener("mousedown", (event) => event.preventDefault());
    const resize = new ResizeObserver(measure);
    resize.observe(keysEl);
    resize.observe(canvas);
    setShown(localStorage.getItem(SHOWN_KEY) === "true");

    return {
        /** Call after the keys are replaced. */
        keysChanged: measure,
    };
}
