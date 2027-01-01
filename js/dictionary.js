// Explains the symbols on the sheet to someone who can't read music yet.

import { hideTooltips } from "./tooltips.js";

const SCALE = 1.1;
const MAX_HEIGHT = 64; // px, for a picture
const OPEN_KEY = "virtual-piano.dictionary";
const NARROW = matchMedia("(max-width: 1200px)"); // the same as in style.css

const NO_STAFF = "K:C clef=none stafflines=0\n";

const rowEl = document.getElementById("sheet-row");
const helpEl = document.getElementById("help");
const dialogEl = /** @type {HTMLDialogElement} */ (document.getElementById("dictionary"));
const resizeEl = document.getElementById("resize-dictionary");
const closeEl = document.getElementById("close-dictionary");
const listEl = dialogEl.querySelector("dl");

/** @typedef {ReturnType<typeof import("./sheet.js").createSheet>} Sheet */
/** @typedef {{ abc: string, name: string, text: string, shown?: boolean }} Entry `abc` draws its picture */

/**
 * @param {Sheet} sheet
 * @returns {Entry[]} The symbols this sheet has
 */
function findEntries({ staves, meter, bpm }) {
    const items = staves.flatMap((staff) => staff.voices.flat()).filter((item) => item.el_type === "note");
    const clefs = staves.map((staff) => staff.clef.type);

    /** @param {number} duration In whole notes */
    const hasNote = (duration) => items.some((item) => !item.rest && Math.abs(item.duration - duration) < 0.001);

    return [
        {
            abc: "K:C clef=none\nx4",
            name: "Staff",
            text: "The higher a note sits on the lines, the higher it sounds, and the further right its key is.",
        },
        {
            abc: "K:C clef=treble\nx",
            name: "Treble clef",
            text: "This staff has the higher notes, usually for the right hand.",
            shown: clefs.includes("treble"),
        },
        {
            abc: "K:C clef=bass\nx",
            name: "Bass clef",
            text: "This staff has the lower notes, usually for the left hand.",
            shown: clefs.includes("bass"),
        },
        {
            abc: "%%score {1 2}\nK:C clef=none\nV:1\nx\nV:2\nx",
            name: "Brace",
            text: "Joins two staffs that are played at the same time, one with each hand.",
            shown: staves.length > 1,
        },
        {
            abc: `M:${meter.num}/${meter.den}\n${NO_STAFF}x`,
            name: "Time signature",
            text: `The top number: ${meter.num} beats in each bar. The bottom one: a ${{ 2: "half", 4: "quarter", 8: "eighth" }[meter.den]} note is one beat.`,
        },
        {
            abc: `Q:1/4=${bpm}\n${NO_STAFF}x`,
            name: "Tempo",
            text: `How fast it goes: ${bpm} quarter notes a minute.`,
        },
        {
            abc: "K:C clef=none\nx|x|]",
            name: "Bar line",
            text: `Splits the music into bars of ${meter.num} beats. The first and last can be shorter. The thick line is the end.`,
        },
        {
            abc: `${NO_STAFF}B2`,
            name: "Quarter note",
            text: "Solid, with a stem: 1 beat. The stem can point up or down.",
            shown: hasNote(1 / 4),
        },
        {
            abc: `${NO_STAFF}B4`,
            name: "Half note",
            text: "Hollow, with a stem: 2 beats.",
            shown: hasNote(1 / 2),
        },
        {
            abc: `${NO_STAFF}B6`,
            name: "Dotted half note",
            text: "3 beats. A dot makes a note half as long again.",
            shown: hasNote(3 / 4),
        },
        {
            abc: `${NO_STAFF}BB`,
            name: "Eighth notes",
            text: "Joined by a beam: half a beat each.",
            shown: hasNote(1 / 8),
        },
        {
            abc: `${NO_STAFF}B>B`,
            name: "Dotted eighth and sixteenth",
            text: "A long and a short note that share a beat: ¾ and ¼. A dot makes a note half as long again, a second beam halves it.",
            shown: hasNote(3 / 16) && hasNote(1 / 16),
        },
        {
            abc: `${NO_STAFF}[GB]2`,
            name: "Chord",
            text: "Notes on the same stem are played together.",
            shown: items.some((item) => item.pitches?.length > 1),
        },
        {
            abc: "K:C clef=treble\nC2",
            name: "Ledger line",
            text: "A short extra line, for notes above or below the staff.",
            // Positions count up from the line below the staff.
            shown: items.some((item) => item.pitches?.some(({ verticalPos }) => verticalPos <= 0 || verticalPos >= 12)),
        },
        {
            abc: `${NO_STAFF}z2`,
            name: "Quarter rest",
            text: "Silence for 1 beat.",
            shown: items.some((item) => item.rest?.type === "rest" && Math.abs(item.duration - 1 / 4) < 0.001),
        },
    ].filter(({ shown = true }) => shown);
}

/**
 * Draws a symbol in the same style as the sheet.
 * @param {HTMLElement} host Has to be on the page, or nothing can be measured
 * @param {string} abc
 */
function drawSymbol(host, abc) {
    window.ABCJS.renderAbc(host, `X:1\nL:1/8\n${abc}`, { staffwidth: 60 });
    const svg = host.querySelector("svg");
    const { x, y, width, height } = svg.getBBox();
    svg.setAttribute("viewBox", `${x - 1} ${y - 1} ${width + 2} ${height + 2}`);
    const scale = Math.min(SCALE, MAX_HEIGHT / (height + 2));
    svg.setAttribute("width", String((width + 2) * scale));
    svg.setAttribute("height", String((height + 2) * scale));
    svg.removeAttribute("style");
    svg.setAttribute("aria-hidden", "true");
    return svg;
}

/**
 * Lists the symbols of a sheet.
 * @param {Sheet} sheet
 */
export function fillDictionary(sheet) {
    const host = document.createElement("div");
    host.style.cssText = "position: fixed; visibility: hidden;";
    document.body.append(host);
    listEl.replaceChildren(...findEntries(sheet).map(({ abc, name, text }) => {
        const entry = document.createElement("div");
        const nameEl = document.createElement("dt");
        const textEl = document.createElement("dd");
        nameEl.textContent = name;
        textEl.textContent = text;
        entry.append(drawSymbol(host, abc), nameEl, textEl);
        return entry;
    }));
    host.remove();
}

/** @param {"closed" | "docked" | "popup"} state Docked is next to the sheet */
function show(state) {
    hideTooltips();
    dialogEl.close();
    if (state === "docked") {
        dialogEl.show();
    } else if (state === "popup") {
        dialogEl.showModal();
    }
    dialogEl.focus(); // instead of its first button, which Space would press
    // Behind the popup, the sheet stays as it was.
    const docked = state === "docked" || (state === "popup" && !NARROW.matches);
    rowEl.classList.toggle("docked", docked);
    helpEl.setAttribute("aria-pressed", String(docked));
    resizeEl.setAttribute("aria-label", state === "popup" ? "Back to the side" : "Maximize");
}

/** @param {boolean} open */
function toggle(open) {
    localStorage.setItem(OPEN_KEY, String(open));
    if (!open) {
        show("closed");
    } else {
        show(NARROW.matches ? "popup" : "docked");
    }
}

/** From the popup to the side, or closed if there is no side. */
function leavePopup() {
    if (NARROW.matches) {
        toggle(false);
    } else {
        show("docked");
    }
}

function restore() {
    show(!NARROW.matches && localStorage.getItem(OPEN_KEY) === "true" ? "docked" : "closed");
}

helpEl.addEventListener("click", () => toggle(!dialogEl.open));
closeEl.addEventListener("click", () => toggle(false));
resizeEl.addEventListener("click", () => {
    if (dialogEl.matches(":modal")) {
        leavePopup();
    } else {
        show("popup");
    }
});
// Esc
dialogEl.addEventListener("cancel", (event) => {
    event.preventDefault();
    leavePopup();
});
dialogEl.addEventListener("click", (event) => {
    // The page behind counts as the dialog itself.
    if (event.target === dialogEl && dialogEl.matches(":modal")) {
        leavePopup();
    }
});
for (const button of [helpEl, resizeEl, closeEl]) {
    // Clicking doesn't take focus, so Space keeps meaning play / pause.
    button.addEventListener("mousedown", (event) => event.preventDefault());
}
NARROW.addEventListener("change", restore);
restore();
