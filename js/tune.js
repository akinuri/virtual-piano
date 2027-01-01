import { audioDelay, playWrong, unlockAudio } from "./audio.js";
import { fillDictionary } from "./dictionary.js";
import { createPlayer } from "./player.js";
import { dragScrolls, showKey, showPlayhead } from "./scroll.js";
import { createSheet } from "./sheet.js";
import { stepWithWheel } from "./slider.js";
import { songs } from "./songs.js";

const SONG_KEY = "virtual-piano.song";
const LOOP_KEY = "virtual-piano.loop";
const FOLLOW_KEY = "virtual-piano.follow";
const NAMES_KEY = "virtual-piano.names";
const COUNT_KEY = "virtual-piano.count";
const SPEED_KEY = "virtual-piano.speed";
const KEY_GAP = 0.06; // seconds; keys lift slightly early, so repeated notes are visible
const TIMING_ROOM = 0.25; // seconds the user can be early or late
const DRAG_DISTANCE = 6; // px before a press counts as a drag

/** @typedef {{ first: number, last: number }} Section First and last stop, both included */

const sheetEl = document.getElementById("sheet");
const drawingEl = document.getElementById("drawing");
const songEl = /** @type {HTMLSelectElement} */ (document.getElementById("song"));
const playEl = /** @type {HTMLButtonElement} */ (document.getElementById("play"));
const loopEl = document.getElementById("loop");
const followEl = document.getElementById("follow");
const namesEl = document.getElementById("names");
const countEl = document.getElementById("count");
const clearEl = /** @type {HTMLButtonElement} */ (document.getElementById("clear-section"));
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
    /** @type {Section | null} */
    let section = null;
    /** Follow along: keys that were right when struck. @type {Set<number>} */
    const rightKeys = new Set();
    /** @type {Set<Element>} */
    let lit = new Set();

    function sectionEnd() {
        return (section && sheet.stops[section.last + 1]?.time) ?? sheet.duration;
    }

    function sectionStart() {
        return section ? sheet.stops[section.first].time : 0;
    }

    /**
     * Whether the sheet has this key around now.
     * @param {number} midi
     * @param {number} position
     */
    function isExpected(midi, position) {
        const room = TIMING_ROOM * player.speed;
        const positions = [position];
        if (player.loop) {
            // Around the turn of a loop, the end and the start are next to each other.
            const start = sectionStart();
            const length = sectionEnd() - start;
            positions.push(position - length, position + length);
        }
        return sheet.notes.some((note) => note.pitches.includes(midi)
            && positions.some((at) => at > note.time - room && at < note.time + note.duration + room));
    }

    /** Where the tune is for the user, who hears it slightly late. */
    function heardPosition() {
        // Follow along is silent, so there is no sound to stay in step with.
        return player.playing && !player.follow
            ? Math.max(sectionStart(), player.position - audioDelay() * player.speed)
            : player.position;
    }

    function draw() {
        const position = heardPosition();
        const next = new Set();
        /** @type {HTMLElement | undefined} */
        let melodyKey;
        // Nothing is lit while waiting at the start.
        if (player.playing || position > 0) {
            for (const note of sheet.notes) {
                if (note.time <= position + 0.001 && position < note.time + note.duration - KEY_GAP * player.speed) {
                    next.add(note.el);
                    note.pitches.forEach((pitch) => next.add(keyEls.get(pitch)));
                    if (note.hand === 0) {
                        melodyKey = keyEls.get(note.pitches.at(-1));
                    }
                }
            }
        }
        if (melodyKey && !lit.has(melodyKey)) {
            showKey(melodyKey);
        }
        lit.forEach((el) => el.classList.toggle("sounding", next.has(el)));
        next.forEach((el) => el.classList.add("sounding"));
        lit = next;
        for (const [midi, el] of keyEls) {
            const right = player.follow ? rightKeys.has(midi) : isExpected(midi, position);
            const wrong = player.playing && el.classList.contains("pressed") && !right;
            el.classList.toggle("wrong", wrong);
        }
        showPlayhead(sheet.movePlayhead(position));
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
        fillDictionary(sheet);
        player = createPlayer(sheet.notes, sheet.duration, update, (midi) => !keyEls.get(midi).classList.contains("disabled"));
        setSection(null);
        setLoop(loopEl.getAttribute("aria-pressed") === "true");
        setFollow(followEl.getAttribute("aria-pressed") === "true");
        updateSpeed();
        update();
    }

    /** @param {boolean} on */
    function setLoop(on) {
        player.loop = on;
        loopEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(LOOP_KEY, String(on));
    }

    /** @param {boolean} on */
    function setFollow(on) {
        player.follow = on;
        followEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(FOLLOW_KEY, String(on));
    }

    /** @param {boolean} on */
    function setNames(on) {
        sheetEl.classList.toggle("show-names", on);
        namesEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(NAMES_KEY, String(on));
    }

    /** @param {boolean} on */
    function setCount(on) {
        sheetEl.classList.toggle("show-count", on);
        countEl.setAttribute("aria-pressed", String(on));
        localStorage.setItem(COUNT_KEY, String(on));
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
    stepWithWheel(speedEl, updateSpeed);
    playEl.addEventListener("click", togglePlay);
    loopEl.addEventListener("click", () => setLoop(!player.loop));
    followEl.addEventListener("click", () => setFollow(!player.follow));
    namesEl.addEventListener("click", () => setNames(!sheetEl.classList.contains("show-names")));
    countEl.addEventListener("click", () => setCount(!sheetEl.classList.contains("show-count")));
    window.addEventListener("keydown", (event) => {
        // A focused button or list handles Space itself.
        if (event.code !== "Space" || event.target.matches?.("button, select, :modal")) {
            return;
        }
        event.preventDefault();
        if (!event.repeat && !playEl.disabled) {
            togglePlay();
        }
    });
    for (const button of [playEl, loopEl, followEl, clearEl, namesEl, countEl]) {
        // Clicking doesn't take focus, so Space keeps meaning play / pause.
        button.addEventListener("mousedown", (event) => event.preventDefault());
    }

    /**
     * Jumps to a stop. With a section marked, stays inside it.
     * @param {number} stop
     */
    function seek(stop) {
        const inside = section ? Math.min(section.last, Math.max(section.first, stop)) : stop;
        const { time } = sheet.stops[inside];
        if (time !== player.position) {
            player.seek(time);
        }
    }

    /**
     * @param {Section | null} range
     * @param {boolean} [resized] Keeps playing from the same place if it's still inside
     */
    function setSection(range, resized = false) {
        section = range;
        clearEl.disabled = !range;
        sheet.showSection(range);
        if (range) {
            const start = sectionStart();
            const end = sectionEnd();
            const { position } = player;
            const stay = resized && player.playing && position >= start && position < end;
            player.setSection(start, end, stay ? position : start);
        } else {
            player.setSection(0, sheet.duration, player.position);
        }
    }

    // On the sheet: click to jump, drag to mark a section,
    // drag its edges to resize it, drag the playhead's handle to move that.
    /** @type {{ x: number, stop: number, playhead: boolean, edge?: string, range: Section | null } | null} */
    let drag = null;

    sheetEl.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) {
            return;
        }
        sheetEl.setPointerCapture(event.pointerId);
        const playhead = event.target.matches(".handle");
        drag = { x: event.clientX, stop: sheet.stopAt(event.clientX), playhead, edge: event.target.closest(".edge")?.dataset.side, range: null };
    });
    sheetEl.addEventListener("pointermove", (event) => {
        if (!drag) {
            return;
        }
        const moved = Math.abs(event.clientX - drag.x) >= DRAG_DISTANCE;
        if (drag.edge) {
            if (drag.range || moved) {
                // At least two notes stay marked.
                const edge = sheet.edgeAt(event.clientX);
                drag.range = drag.edge === "first"
                    ? { first: Math.min(edge, section.last - 1), last: section.last }
                    : { first: section.first, last: Math.max(edge - 1, section.first + 1) };
                sheet.showSection(drag.range);
            }
            return;
        }
        const stop = sheet.stopAt(event.clientX);
        if (drag.playhead) {
            if (stop !== drag.stop) {
                drag.stop = stop;
                seek(stop);
            }
            return;
        }
        if ((drag.range || moved) && !dragScrolls()) {
            // Dragging back to the first note cancels.
            drag.range = stop === drag.stop
                ? null
                : { first: Math.min(drag.stop, stop), last: Math.max(drag.stop, stop) };
            sheet.showSection(drag.range ?? section);
        }
    });
    sheetEl.addEventListener("pointerup", () => {
        if (drag?.range) {
            setSection(drag.range, Boolean(drag.edge));
        } else if (drag && !drag.playhead && !drag.edge) {
            seek(drag.stop);
        }
        drag = null;
    });
    sheetEl.addEventListener("pointercancel", () => {
        drag = null;
        sheet.showSection(section);
    });
    sheetEl.addEventListener("wheel", (event) => {
        if (event.deltaY === 0 || event.ctrlKey) {
            return;
        }
        event.preventDefault();
        const position = player.position;
        const stop = event.deltaY > 0
            ? sheet.stops.findIndex(({ time }) => time > position + 0.001)
            : sheet.stops.findLastIndex(({ time }) => time < position - 0.001);
        if (stop !== -1) {
            seek(stop);
        }
    }, { passive: false });
    clearEl.addEventListener("click", () => setSection(null));
    sheetEl.addEventListener("dblclick", (event) => {
        if (section && sheet.isOutsideSection(event.clientX)) {
            setSection(null);
        }
    });
    window.addEventListener("keydown", (event) => {
        if (event.code === "Escape" && section && !document.querySelector(":modal")) {
            drag = null;
            setSection(null);
        }
    });

    songEl.append(...songs.map(({ id, title }) => new Option(title, id)));
    const savedSong = localStorage.getItem(SONG_KEY);
    if (songs.some(({ id }) => id === savedSong)) {
        songEl.value = savedSong;
    }
    loopEl.setAttribute("aria-pressed", String(localStorage.getItem(LOOP_KEY) === "true"));
    followEl.setAttribute("aria-pressed", String(localStorage.getItem(FOLLOW_KEY) === "true"));
    setNames(localStorage.getItem(NAMES_KEY) === "true");
    setCount(localStorage.getItem(COUNT_KEY) === "true");
    speedEl.value = localStorage.getItem(SPEED_KEY) ?? "100";
    loadSong();

    return {
        /** Call once the sounds are loaded. */
        enable() {
            playEl.disabled = false;
        },

        /** Call after the keys are replaced. */
        keysChanged() {
            if (player.playing && player.follow) {
                player.seek(player.position); // what it waits for may be disabled now
            }
            draw();
        },

        /**
         * Call when the user strikes a key.
         * @param {number} midi
         */
        strike(midi) {
            const right = player.follow ? player.strike(midi) : isExpected(midi, heardPosition());
            if (right) {
                rightKeys.add(midi);
                if (player.follow && player.nextPitch !== undefined) {
                    showKey(keyEls.get(player.nextPitch));
                }
            } else {
                rightKeys.delete(midi);
            }
            if (player.playing && !right) {
                playWrong();
            }
        },
    };
}
