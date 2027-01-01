// On narrow screens only part of the keys and the sheet fits. This keeps the right part in view.

const NARROW = matchMedia("(max-width: 700px)"); // the same as in style.css
const NARROW_TOUCH = matchMedia("(max-width: 700px) and (pointer: coarse)"); // the same as in style.css
const DRAG_KEY = "virtual-piano.drag-scrolls";
const START_KEY = 65; // F4: shows middle C and the usual melody range
const SCROLL_TIME = 500; // ms to let a smooth scroll finish
const LOOK_TIME = 2000; // ms to look around after scrolling the sheet by hand

const keysEl = document.getElementById("keys-scroll");
const sheetEl = document.getElementById("sheet-scroll");
const dragEl = document.getElementById("drag-scroll");
const lowerEl = /** @type {HTMLButtonElement} */ (document.getElementById("lower-keys"));
const higherEl = /** @type {HTMLButtonElement} */ (document.getElementById("higher-keys"));

/**
 * @param {HTMLElement} key
 * @param {ScrollBehavior} behavior
 */
function centreKey(key, behavior) {
    keysEl.scrollTo({ left: key.offsetLeft + key.offsetWidth / 2 - keysEl.clientWidth / 2, behavior });
}

/** @param {Map<number, HTMLElement>} keyEls */
export function setupScroll(keyEls) {
    function updateButtons() {
        lowerEl.disabled = keysEl.scrollLeft <= 1;
        higherEl.disabled = keysEl.scrollLeft >= keysEl.scrollWidth - keysEl.clientWidth - 1;
    }

    /** Goes to the middle of the keyboard. */
    function reset() {
        if (NARROW.matches) {
            centreKey(keyEls.get(START_KEY), "instant");
        }
        updateButtons();
    }

    for (const [button, direction] of /** @type {const} */ ([[lowerEl, -1], [higherEl, 1]])) {
        button.addEventListener("click", () => {
            keysEl.scrollBy({ left: direction * (7 / 3) * keyEls.get(START_KEY).offsetWidth, behavior: "smooth" });
        });
        // Clicking doesn't take focus, so Space keeps meaning play / pause.
        button.addEventListener("mousedown", (event) => event.preventDefault());
    }
    keysEl.addEventListener("scroll", updateButtons);
    NARROW.addEventListener("change", reset);
    reset();
    return { reset };
}

/**
 * Scrolls to a key, unless it's already in view.
 * @param {HTMLElement} key
 */
export function showKey(key) {
    if (!NARROW.matches) {
        return;
    }
    const left = key.offsetLeft - keysEl.scrollLeft;
    if (left < 0 || left + key.offsetWidth > keysEl.clientWidth) {
        centreKey(key, "smooth");
    }
}

let sheetScrollEnd = 0;
let shown = ""; // where the playhead was the last time

/** Whether dragging the sheet scrolls it, instead of marking a section. */
export function dragScrolls() {
    return NARROW_TOUCH.matches && sheetEl.classList.contains("drag-scrolls");
}

/** @param {boolean} on */
function setDragScrolls(on) {
    sheetEl.classList.toggle("drag-scrolls", on);
    dragEl.setAttribute("aria-pressed", String(on));
    localStorage.setItem(DRAG_KEY, String(on));
}

dragEl.addEventListener("click", () => setDragScrolls(!sheetEl.classList.contains("drag-scrolls")));
dragEl.addEventListener("mousedown", (event) => event.preventDefault());
// The playhead and the edges of a section can still be dragged.
sheetEl.addEventListener("touchstart", (event) => {
    if (dragScrolls() && event.target.closest(".handle, .edge")) {
        event.preventDefault();
    }
}, { passive: false });
sheetEl.addEventListener("touchmove", () => {
    if (dragScrolls()) {
        sheetScrollEnd = performance.now() + LOOK_TIME;
    }
}, { passive: true });
setDragScrolls(localStorage.getItem(DRAG_KEY) === "true");

/**
 * Turns the sheet like a page when the playhead gets near its side.
 * @param {number} progress Where the playhead is, from 0 to 1 of the sheet's width
 */
export function showPlayhead(progress) {
    if (!NARROW.matches || performance.now() < sheetScrollEnd) {
        return;
    }
    const { clientWidth, scrollWidth, scrollLeft } = sheetEl;
    // While it waits, the sheet stays where the user scrolled it.
    const now = `${progress} ${clientWidth}`;
    if (now === shown) {
        return;
    }
    shown = now;
    const x = progress * scrollWidth;
    const max = scrollWidth - clientWidth;
    const target = Math.min(max, Math.max(0, x - clientWidth * 0.2));
    const inView = x >= scrollLeft + 10 && x <= scrollLeft + clientWidth * 0.85;
    if (!inView && Math.abs(target - scrollLeft) > 2) {
        sheetScrollEnd = performance.now() + SCROLL_TIME;
        sheetEl.scrollTo({ left: target, behavior: "smooth" });
    }
}
