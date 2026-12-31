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
    // The part that plays: the whole tune, or a marked section.
    let from = 0;
    let to = duration;
    let nextNote = 0;
    let nextRound = 0; // 1 once the notes of the following round are being scheduled
    let timer = 0;
    /** @type {{ voice: import("./audio.js").Voice, end: number }[]} */
    let voices = [];

    function currentPosition() {
        if (!playing) {
            return position;
        }
        return Math.max(position, from + (audioTime() - origin) * speed);
    }

    /**
     * @param {TuneNote} note
     * @param {number} time When to enter the note: its start, or later for one that is already held
     * @param {number} when Audio time
     */
    function schedule(note, time, when) {
        const length = (Math.min(note.time + note.duration, to) - time) / speed;
        for (const pitch of note.pitches) {
            const voice = scheduleNote(pitch, VOLUME[note.hand], when, length);
            if (voice) {
                voices.push({ voice, end: when + length });
            }
        }
    }

    /**
     * Gets ready to play from a time, including long notes that are held there.
     * @param {number} time
     * @param {number} when Audio time
     */
    function enter(time, when) {
        nextNote = 0;
        while (nextNote < notes.length && notes[nextNote].time < time - 0.001) {
            const note = notes[nextNote];
            if (note.time + note.duration > time + 0.05) {
                schedule(note, time, when);
            }
            nextNote++;
        }
    }

    function tick() {
        const now = audioTime();
        const roundLength = (to - from) / speed;
        if (now - origin >= roundLength) {
            if (nextRound === 0) {
                stop(from);
                return;
            }
            origin += roundLength;
            nextRound = 0;
            position = from;
        }
        voices = voices.filter((voice) => voice.end > now);
        while (true) {
            if (nextNote === notes.length || notes[nextNote].time > to - 0.001) {
                if (!player.loop || nextRound === 1) {
                    return;
                }
                // Wait for the end to come near, so Loop can still be switched off.
                if (origin + roundLength > now + LOOKAHEAD) {
                    return;
                }
                nextRound = 1;
                enter(from, origin + roundLength);
            }
            const note = notes[nextNote];
            const start = origin + nextRound * roundLength + (note.time - from) / speed;
            if (start > now + LOOKAHEAD) {
                return;
            }
            schedule(note, note.time, start);
            nextNote++;
        }
    }

    function start() {
        playing = true;
        origin = audioTime() + LEAD_IN - (position - from) / speed;
        nextRound = 0;
        enter(position, audioTime() + LEAD_IN);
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

        /**
         * Limits playing to a part of the tune.
         * @param {number} start
         * @param {number} end
         * @param {number} at Where to continue
         */
        setSection(start, end, at) {
            from = start;
            to = end;
            player.seek(at);
        },
    };
    return player;
}
