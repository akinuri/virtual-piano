import { audioDelay, unlockAudio } from "./audio.js";
import { createPlayer } from "./player.js";
import { createSheet } from "./sheet.js";
import { songs } from "./songs.js";

const SONG_KEY = "virtual-piano.song";
const LOOP_KEY = "virtual-piano.loop";
const SPEED_KEY = "virtual-piano.speed";
const KEY_GAP = 0.06; // seconds; keys lift slightly early, so repeated notes are visible

const sheetEl = document.getElementById("sheet");
const drawingEl = document.getElementById("drawing");
const songEl = /** @type {HTMLSelectElement} */ (document.getElementById("song"));
const playEl = /** @type {HTMLButtonElement} */ (document.getElementById("play"));
const loopEl = document.getElementById("loop");
const speedEl = /** @type {HTMLInputElement} */ (document.getElementById("speed"));
const speedValueEl = document.getElementById("speed-value");

/**
 * Sheet music, playback and the lit keys.
 * @param {Map<number, HTMLElement>} keyEls
 */
export function startTune(keyEls) {
    /** @type {ReturnType<typeof createSheet>} */
    let sheet;
    /** @type {ReturnType<typeof createPlayer>} */
    let player;
    /** @type {Set<Element>} */
    let lit = new Set();

    function draw() {
        const position = player.playing ? Math.max(0, player.position - audioDelay() * player.speed) : player.position;
        const next = new Set();
        // Nothing is lit while waiting at the start.
        if (player.playing || position > 0) {
            for (const note of sheet.notes) {
                if (note.time <= position + 0.001 && position < note.time + note.duration - KEY_GAP * player.speed) {
                    next.add(note.el);
                    note.pitches.forEach((pitch) => next.add(keyEls.get(pitch)));
                }
            }
        }
        lit.forEach((el) => el.classList.toggle("sounding", next.has(el)));
        next.forEach((el) => el.classList.add("sounding"));
        lit = next;
        sheet.movePlayhead(position);
    }

    let frame = 0;

    function animate() {
        draw();
        if (player.playing) {
            frame = requestAnimationFrame(animate);
        }
    }

    function update() {
        playEl.classList.toggle("playing", player.playing);
        playEl.querySelector("span").textContent = player.playing ? "Pause" : "Play";
        draw();
    }

    function togglePlay() {
        unlockAudio();
        player.toggle();
        cancelAnimationFrame(frame);
        animate();
    }

    /** Shows the song picked in the list, stopped at its start. */
    function loadSong() {
        const song = songs.find(({ id }) => id === songEl.value);
        if (player?.playing) {
            player.toggle();
        }
        sheet = createSheet(drawingEl, song.abc);
        player = createPlayer(sheet.notes, sheet.duration, update);
        setLoop(loopEl.getAttribute("aria-pressed") === "true");
        updateSpeed();
        update();
    }

    /** @param {boolean} on */
    function setLoop(on) {
        player.loop = on;
        loopEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(LOOP_KEY, String(on));
    }

    /** Applies the slider, which also keeps the value in range. */
    function updateSpeed() {
        player.speed = speedEl.valueAsNumber / 100;
        speedValueEl.textContent = `${speedEl.value}%`;
        localStorage.setItem(SPEED_KEY, speedEl.value);
    }

    songEl.addEventListener("change", () => {
        localStorage.setItem(SONG_KEY, songEl.value);
        loadSong();
        songEl.blur(); // so Space plays instead of opening the list again
    });
    speedEl.addEventListener("input", updateSpeed);
    speedEl.parentElement.addEventListener("wheel", (event) => {
        if (event.deltaY === 0 || event.ctrlKey) {
            return;
        }
        event.preventDefault();
        if (event.deltaY < 0) {
            speedEl.stepUp();
        } else {
            speedEl.stepDown();
        }
        updateSpeed();
    }, { passive: false });
    playEl.addEventListener("click", togglePlay);
    loopEl.addEventListener("click", () => setLoop(!player.loop));
    window.addEventListener("keydown", (event) => {
        // A focused button or list handles Space itself.
        if (event.code !== "Space" || event.target.matches?.("button, select")) {
            return;
        }
        event.preventDefault();
        if (!event.repeat && !playEl.disabled) {
            togglePlay();
        }
    });
    for (const button of [playEl, loopEl]) {
        // Clicking doesn't take focus, so Space keeps meaning play / pause.
        button.addEventListener("mousedown", (event) => event.preventDefault());
    }

    /** @param {number} time */
    function seek(time) {
        if (time !== player.position) {
            player.seek(time);
        }
    }

    let dragTime = -1;
    /** @param {PointerEvent} event */
    function drag(event) {
        const time = sheet.timeAt(event.clientX);
        if (time !== dragTime) {
            dragTime = time;
            seek(time);
        }
    }
    sheetEl.addEventListener("pointerdown", (event) => {
        if (event.button === 0) {
            sheetEl.setPointerCapture(event.pointerId);
            dragTime = -1;
            drag(event);
        }
    });
    sheetEl.addEventListener("pointermove", (event) => {
        if (sheetEl.hasPointerCapture(event.pointerId)) {
            drag(event);
        }
    });
    sheetEl.addEventListener("wheel", (event) => {
        if (event.deltaY === 0 || event.ctrlKey) {
            return;
        }
        event.preventDefault();
        const position = player.position;
        const stop = event.deltaY > 0
            ? sheet.stops.find(({ time }) => time > position + 0.001)
            : sheet.stops.findLast(({ time }) => time < position - 0.001);
        if (stop) {
            seek(stop.time);
        }
    }, { passive: false });

    songEl.append(...songs.map(({ id, title }) => new Option(title, id)));
    const savedSong = localStorage.getItem(SONG_KEY);
    if (songs.some(({ id }) => id === savedSong)) {
        songEl.value = savedSong;
    }
    loopEl.setAttribute("aria-pressed", String(localStorage.getItem(LOOP_KEY) === "true"));
    speedEl.value = localStorage.getItem(SPEED_KEY) ?? "100";
    loadSong();

    return {
        /** Call once the sounds are loaded. */
        enable() {
            playEl.disabled = false;
        },
    };
}
