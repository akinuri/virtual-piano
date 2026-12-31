import { audioTime, scheduleNote, silence } from "./audio.js";

/** @typedef {import("./sheet.js").TuneNote} TuneNote */

const LOOKAHEAD = 0.15; // seconds of notes handed to the audio clock in advance
const TICK = 25; // ms
const LEAD_IN = 0.05;
const VOLUME = [0.9, 0.5]; // right hand (melody), left hand

/**
 * Plays a tune on the audio clock, so the timing stays exact even if the page stutters.
 * @param {TuneNote[]} notes Sorted by time
 * @param {number} duration
 * @param {() => void} onChange Runs when it starts, stops or jumps
 */
export function createPlayer(notes, duration, onChange) {
    let playing = false;
    let speed = 1;
    let position = 0; // where it is paused, in tune time (like the notes, at normal speed)
    let origin = 0; // audio time at which the current round started
    let nextNote = 0;
    let nextRound = 0; // 1 once the notes of the following round are being scheduled
    let timer = 0;
    /** @type {{ voice: import("./audio.js").Voice, end: number }[]} */
    let voices = [];

    function currentPosition() {
        if (!playing) {
            return position;
        }
        return Math.max(position, (audioTime() - origin) * speed);
    }

    function tick() {
        const now = audioTime();
        const roundLength = duration / speed;
        if (now - origin >= roundLength) {
            if (nextRound === 0) {
                stop(0);
                return;
            }
            origin += roundLength;
            nextRound = 0;
            position = 0;
        }
        voices = voices.filter((voice) => voice.end > now);
        while (true) {
            if (nextNote === notes.length) {
                if (!player.loop || nextRound === 1) {
                    return;
                }
                // Wait for the end to come near, so Loop can still be switched off.
                if (origin + roundLength > now + LOOKAHEAD) {
                    return;
                }
                nextNote = 0;
                nextRound = 1;
            }
            const note = notes[nextNote];
            const start = origin + nextRound * roundLength + note.time / speed;
            const length = note.duration / speed;
            if (start > now + LOOKAHEAD) {
                return;
            }
            for (const pitch of note.pitches) {
                const voice = scheduleNote(pitch, VOLUME[note.hand], start, length);
                if (voice) {
                    voices.push({ voice, end: start + length });
                }
            }
            nextNote++;
        }
    }

    function start() {
        playing = true;
        origin = audioTime() + LEAD_IN - position / speed;
        nextRound = 0;
        nextNote = notes.findIndex((note) => note.time >= position - 0.001);
        timer = setInterval(tick, TICK);
        tick();
        onChange();
    }

    /** @param {number} at Where to stay */
    function stop(at) {
        playing = false;
        position = at;
        clearInterval(timer);
        voices.forEach(({ voice }) => silence(voice));
        voices = [];
        onChange();
    }

    const player = {
        loop: false,

        get playing() {
            return playing;
        },

        get position() {
            return currentPosition();
        },

        get speed() {
            return speed;
        },

        /** 1 is normal. Can change while playing, without a break. */
        set speed(value) {
            const now = audioTime();
            origin = now - (now - origin) * speed / value;
            speed = value;
        },

        toggle() {
            if (playing) {
                stop(currentPosition());
            } else {
                start();
            }
        },

        /** @param {number} time */
        seek(time) {
            const wasPlaying = playing;
            stop(time);
            if (wasPlaying) {
                start();
            }
        },
    };
    return player;
}
