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

/**
 * Writes the name of each note below its staff. Chords get several, left to right like the keys.
 * @param {SVGSVGElement} svg
 * @param {TuneNote[]} notes
 */
function addNames(svg, notes) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.classList.add("names");
    const bottoms = [0, 1].map((hand) => Math.max(...notes.filter((note) => note.hand === hand).map(({ el }) => {
        const { y, height } = el.getBBox();
        return y + height;
    })));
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
        paddingbottom: 10,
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

    container.style.overflow = "visible"; // the note names can reach a little below the drawing
    const svg = container.querySelector("svg");
    const { width, height } = svg.viewBox.baseVal;
    addNames(svg, notes);

    /** Where the playhead can jump to, left to right. */
    const stops = notes.filter((note, i) => i === 0 || note.time - notes[i - 1].time > 0.001)
        .map(({ time, x }) => ({ time, x }));
    const path = [...stops, { time: duration, x: width - 20 }];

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
        meter: drawing.getMeterFraction(),
        bpm: drawing.getBpm(),

        /**
         * @param {number} time
         * @returns {number} Where it is now, from 0 to 1 of the sheet's width
         */
        movePlayhead(time) {
            const next = Math.max(1, path.findIndex((point) => point.time > time));
            const from = path[next - 1];
            const to = path[next];
            const progress = Math.min(1, (time - from.time) / (to.time - from.time));
            const x = from.x + (to.x - from.x) * progress;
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
