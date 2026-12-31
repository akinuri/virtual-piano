/**
 * @typedef {object} TuneNote
 * @property {number} time Seconds from the start of the tune
 * @property {number} duration Seconds
 * @property {number[]} pitches MIDI notes, several for a chord
 * @property {number} hand 0 is right, 1 is left
 * @property {SVGGElement} el The note on the sheet
 * @property {number} x Position on the sheet
 */

const NOTEHEAD_CENTRE = 5;

/**
 * Draws a tune as sheet music (one long line) and reads the notes back from the drawing,
 * so what is shown and what is played are always the same.
 * @param {HTMLElement} container
 * @param {{ title: string, abc: string }} tune
 */
export function createSheet(container, tune) {
    const [drawing] = window.ABCJS.renderAbc(container, tune.abc, {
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

    const svg = container.querySelector("svg");
    const { width, height } = svg.viewBox.baseVal;

    /** Where the playhead can jump to, left to right. */
    const stops = notes.filter((note, i) => i === 0 || note.time - notes[i - 1].time > 0.001)
        .map(({ time, x }) => ({ time, x }));
    const path = [...stops, { time: duration, x: width - 20 }];

    const playhead = document.createElementNS("http://www.w3.org/2000/svg", "g");
    playhead.classList.add("playhead");
    playhead.innerHTML = `<path d="M-7 2h14v7l-7 8l-7-8z"/><path class="line" d="M0 10V${height - 4}"/>`;
    svg.append(playhead);

    return {
        notes,
        stops,
        duration,

        /** @param {number} time */
        movePlayhead(time) {
            const next = Math.max(1, path.findIndex((point) => point.time > time));
            const from = path[next - 1];
            const to = path[next];
            const progress = Math.min(1, (time - from.time) / (to.time - from.time));
            playhead.setAttribute("transform", `translate(${from.x + (to.x - from.x) * progress})`);
        },

        /**
         * Time of the note closest to a point on the screen.
         * @param {number} clientX
         */
        timeAt(clientX) {
            const box = svg.getBoundingClientRect();
            const x = (clientX - box.left) / box.width * width;
            return stops.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a).time;
        },
    };
}
