/**
 * @typedef {object} MidiHandlers
 * @property {(note: number, velocity: number) => void} onNoteOn velocity is 0 to 1
 * @property {(note: number) => void} onNoteOff
 * @property {(on: boolean) => void} onSustain
 * @property {(amount: number) => void} onPitchBend -1 to 1
 * @property {(names: string[]) => void} onDevices runs at the start and whenever a keyboard is plugged in or out
 */

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL = 0xb0;
const PITCH_BEND = 0xe0;

const HOLD = 64; // sustain pedal
const RELEASE_TIME = 72; // the sustain button on Casio keyboards; 64 is normal, higher is longer

/** @param {MidiHandlers} handlers */
export async function connectMidi({ onNoteOn, onNoteOff, onSustain, onPitchBend, onDevices }) {
    const access = await navigator.requestMIDIAccess();

    /** @param {MIDIMessageEvent} event */
    function handleMessage(event) {
        const [status, data1, data2] = event.data;
        const type = status & 0xf0; // the low half is the channel
        if (type === NOTE_ON && data2 > 0) {
            onNoteOn(data1, data2 / 127);
        } else if (type === NOTE_OFF || type === NOTE_ON) {
            onNoteOff(data1);
        } else if (type === PITCH_BEND) {
            onPitchBend(((data2 << 7 | data1) - 8192) / 8192);
        } else if (type === CONTROL && data1 === HOLD) {
            onSustain(data2 >= 64);
        } else if (type === CONTROL && data1 === RELEASE_TIME) {
            onSustain(data2 > 64);
        }
    }

    function update() {
        const inputs = [...access.inputs.values()].filter((input) => input.state === "connected");
        for (const input of inputs) {
            input.onmidimessage = handleMessage;
        }
        onDevices(inputs.map((input) => input.name));
    }

    access.onstatechange = update;
    update();
}
