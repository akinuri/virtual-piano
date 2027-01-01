/**
 * @typedef {object} TuneNote
 * @property {number} time Seconds from the start of the tune
 * @property {number} duration Seconds
 * @property {number[]} pitches MIDI notes, several for a chord
 * @property {string[]} names Like the pitches, as written on the sheet
 * @property {number} hand 0 is right, 1 is left
 * @property {SVGGElement} el The note on the sheet
 * @property {number} x Position on the sheet
 */

const NOTEHEAD_CENTRE = 5;
const NAME_GAP = 11; // from the lowest note of a staff to the line its names stand on
const COUNT_GAP = 17; // from the lowest names to the beat count
const BEAT_PARTS = { 0.25: "e", 0.5: "&", 0.75: "a" }; // how musicians count between the beats
const SECTION_MARGIN = 12; // space before the first note of a section

/**
 * @param {number} step Lines and spaces above middle C
 * @param {number} midi
 */
function noteName(step, midi) {
    const index = ((step % 7) + 7) % 7;
    const natural = 60 + Math.floor(step / 7) * 12 + [0, 2, 4, 5, 7, 9, 11][index];
    return "CDEFGAB"[index] + (midi > natural ? "♯" : midi < natural ? "♭" : "");
}

/** @param {SVGGElement} el */
function bottomOf(el) {
    const { y, height } = el.getBBox();
    return y + height;
}

/**
 * Writes the name of each note below its staff. Chords get several, left to right like the keys.
 * @param {SVGSVGElement} svg
 * @param {TuneNote[]} notes
 */
function addNames(svg, notes) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.classList.add("names");
    const bottoms = [0, 1].map((hand) => Math.max(...notes.filter((note) => note.hand === hand).map(({ el }) => bottomOf(el))));
    for (const { names, hand, x } of notes) {
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(x));
        text.setAttribute("y", String(bottoms[hand] + NAME_GAP));
        text.textContent = names.join(" ");
        group.append(text);
    }
    svg.append(group);
}

/**
 * Writes the beat count below everything: each beat, and the notes that start between beats.
 * Beats without a new note are faint.
 * @param {SVGSVGElement} svg
 * @param {TuneNote[]} notes
 * @param {{ beats: number, perBar: number, pickup: number, xAt: (beat: number) => number, beatOf: (time: number) => number }} timing
 *     `pickup` is the length of a short first bar, or 0. All in beats
 */
function addCount(svg, notes, { beats, perBar, pickup, xAt, beatOf }) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.classList.add("count");
    const y = Math.max(...notes.map(({ el }) => bottomOf(el))) + NAME_GAP + COUNT_GAP;
    const starts = new Set(notes.map(({ time }) => Math.round(beatOf(time) * 100) / 100));
    const all = new Set([...Array(Math.round(beats)).keys(), ...starts]);
    for (const beat of all) {
        const whole = Math.floor(beat);
        const label = beat === whole ? (whole - pickup + perBar) % perBar + 1 : BEAT_PARTS[beat - whole];
        if (!label) {
            continue;
        }
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(xAt(beat)));
        text.setAttribute("y", String(y));
        text.classList.toggle("faint", !starts.has(beat));
        text.textContent = String(label);
        group.append(text);
    }
    svg.append(group);
}

/**
 * Draws a tune as sheet music (one long line) and reads the notes back from the drawing,
 * so what is shown and what is played are always the same.
 * @param {HTMLElement} container
 * @param {string} abc
 */
export function createSheet(container, abc) {
    const [drawing] = window.ABCJS.renderAbc(container, abc, {
        responsive: "resize",
        staffwidth: 1400,
        paddingtop: 20,
        paddingbottom: 26, // room for the beat count
        selectTypes: false,
    });
    drawing.setUpAudio(); // works out the pitches
    drawing.setTiming(); // works out the times
    const duration = drawing.getTotalTime();

    /** @type {TuneNote[]} */
    const notes = [];
    drawing.lines[0].staff.forEach((staff, hand) => {
        for (const item of staff.voices.flat()) {
            if (!item.midiPitches?.length) {
                continue; // a rest or a bar line
            }
            const el = item.abselem.elemset[0];
            notes.push({
                time: item.currentTrackMilliseconds / 1000,
                duration: item.midiPitches[0].duration,
                pitches: item.midiPitches.map((pitch) => pitch.pitch),
                names: item.pitches.map(({ pitch }, i) => noteName(pitch, item.midiPitches[i].pitch)),
                hand,
                el,
                x: el.getBBox().x + NOTEHEAD_CENTRE,
            });
        }
    });
    notes.sort((a, b) => a.time - b.time);

    // Durations come in whole notes. The last note ends with the tune, which gives the scale.
    const last = notes.at(-1);
    const wholeNote = (duration - last.time) / last.duration;
    for (const note of notes) {
        note.duration *= wholeNote;
    }

    container.style.overflow = "visible"; // the names and the count can reach a little below the drawing
    const svg = container.querySelector("svg");
    const { width, height } = svg.viewBox.baseVal;
    addNames(svg, notes);

    /** Where the playhead can jump to, left to right. */
    const stops = notes.filter((note, i) => i === 0 || note.time - notes[i - 1].time > 0.001)
        .map(({ time, x }) => ({ time, x }));
    const path = [...stops, { time: duration, x: width - 20 }];

    /** @param {number} time */
    function xAt(time) {
        const next = Math.max(1, path.findIndex((point) => point.time > time));
        const from = path[next - 1];
        const to = path[next];
        const progress = Math.min(1, (time - from.time) / (to.time - from.time));
        return from.x + (to.x - from.x) * progress;
    }

    const meter = drawing.getMeterFraction();
    const beat = wholeNote / meter.den; // seconds
    const firstVoice = drawing.lines[0].staff[0].voices[0];
    const firstBar = firstVoice.slice(0, firstVoice.findIndex((item) => item.el_type === "bar"));
    addCount(svg, notes, {
        beats: duration / beat,
        perBar: meter.num,
        pickup: Math.round(firstBar.reduce((sum, item) => sum + (item.duration ?? 0), 0) * meter.den) % meter.num,
        xAt: (number) => xAt(number * beat),
        beatOf: (time) => time / beat,
    });

    const playhead = document.createElementNS("http://www.w3.org/2000/svg", "g");
    playhead.classList.add("playhead");
    playhead.innerHTML = `<path class="handle" d="M-15 0h30v26h-30z"/><path d="M-7 2h14v7l-7 8l-7-8z"/><path class="line" d="M0 10V${height - 4}"/>`;

    // Edges of the section. The grab areas lie mostly outside it, clear of the notes.
    const edges = [-20, -6].map((grabX, i) => {
        const edge = document.createElementNS("http://www.w3.org/2000/svg", "g");
        edge.classList.add("edge");
        edge.dataset.side = i === 0 ? "first" : "last";
        edge.innerHTML = `<rect x="${grabX}" y="20" width="26" height="${height - 24}"/><path d="M0 20V${height - 4}"/>`;
        svg.append(edge);
        return edge;
    });
    svg.append(playhead);

    const section = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    section.classList.add("section");
    section.setAttribute("y", "20");
    section.setAttribute("height", String(height - 24));
    section.setAttribute("rx", "4");
    svg.prepend(section);

    /**
     * @param {{ x: number }[]} points
     * @param {number} clientX
     * @param {number} offset
     */
    function nearest(points, clientX, offset) {
        const box = svg.getBoundingClientRect();
        const x = (clientX - box.left) / box.width * width + offset;
        const distances = points.map((point) => Math.abs(point.x - x));
        return distances.indexOf(Math.min(...distances));
    }

    return {
        notes,
        stops,
        duration,
        staves: drawing.lines[0].staff,
        meter,
        bpm: drawing.getBpm(),

        /**
         * @param {number} time
         * @returns {number} Where it is now, from 0 to 1 of the sheet's width
         */
        movePlayhead(time) {
            const x = xAt(time);
            playhead.setAttribute("transform", `translate(${x})`);
            return x / width;
        },

        /**
         * Highlights a section, given its first and last stop, or nothing.
         * @param {{ first: number, last: number } | null} range
         */
        showSection(range) {
            const left = range ? path[range.first].x - SECTION_MARGIN : 0;
            const right = range ? path[range.last + 1].x - SECTION_MARGIN : 0;
            section.setAttribute("x", String(left));
            section.setAttribute("width", String(right - left));
            edges.forEach((edge, i) => {
                edge.setAttribute("transform", `translate(${i === 0 ? left : right})`);
                edge.style.display = range ? "" : "none";
            });
        },

        /**
         * The stop closest to a point on the screen.
         * @param {number} clientX
         */
        stopAt(clientX) {
            return nearest(stops, clientX, 0);
        },

        /**
         * Whether a point on the screen is beside the section, past the grab areas of its edges.
         * @param {number} clientX
         */
        isOutsideSection(clientX) {
            const left = edges[0].getBoundingClientRect().left;
            const right = edges[1].getBoundingClientRect().right;
            return clientX < left || clientX > right;
        },

        /**
         * The closest place for a section edge: just before the stop with this number.
         * @param {number} clientX
         */
        edgeAt(clientX) {
            return nearest(path, clientX, SECTION_MARGIN);
        },
    };
}
