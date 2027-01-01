// What a control does, where its looks don't say it. On touch screens: press and hold.

/**
 * The name of a button, unless it's already written on it.
 * @param {Element} button
 */
function hiddenName(button) {
    const textEl = button.querySelector("span");
    return textEl?.getClientRects().length ? "" : button.getAttribute("aria-label");
}

/** @type {Record<string, string | ((el: Element) => string)>} */
const TOOLTIPS = {
    "#play": "Key: Space",
    "#loop": (el) => withName(el, "Starts over at the end"),
    "#follow": (el) => withName(el, "Waits at each note until you play it"),
    "#clear-section-area": (el) => {
        const button = el.querySelector("button");
        return button.disabled
            ? "To play only a part of the song, drag across the sheet"
            : withName(button, "Key: Esc");
    },
    "#open-guide": hiddenName,
    "#close-guide": hiddenName,
    "#theme": () => document.documentElement.dataset.theme === "dark" ? "Light theme" : "Dark theme",
    "#drag-scroll": "When on, dragging scrolls the sheet instead of marking a part",
    "#names": hiddenName,
    "#count": "Beat count. Faint: no new note. &: halfway to the next beat. a: just before it",
    "#help": hiddenName,
    "#resize-dictionary": hiddenName,
    "#close-dictionary": hiddenName,
    "#sustain": "Lights up while your keyboard's own sustain is on",
    "#pitch": "Your keyboard's pitch wheel: bends the notes up or down",
    ".ring": "How long your notes ring after you let go",
    ".usable": "Greys out the keys a smaller keyboard doesn't have",
    "#sound-graph": "Sound graph: how loud each pitch is, above its key",
    "#lower-keys": hiddenName,
    "#higher-keys": hiddenName,
};

/**
 * @param {Element} button
 * @param {string} text
 */
function withName(button, text) {
    const name = hiddenName(button);
    return name ? `${name}: ${text[0].toLowerCase()}${text.slice(1)}` : text;
}

/** Call before removing or moving things that may have a tooltip open. */
export function hideTooltips() {
    window.tippy.hideAll({ duration: 0 });
}

export function setupTooltips() {
    /** The control that is held on a touch screen to read its tooltip. @type {Element | null} */
    let held = null;
    // Letting go of it doesn't press it.
    document.addEventListener("click", (event) => {
        if (held?.contains(event.target)) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);

    const options = {
        theme: "app",
        placement: "bottom",
        delay: [400, 0],
        duration: 150,
        trigger: "mouseenter focusin",
        touch: ["hold", 400],
        maxWidth: 260,
        // A popup covers everything that isn't inside it.
        appendTo: (el) => el.closest("dialog") ?? document.body,
    };
    for (const [selector, content] of Object.entries(TOOLTIPS)) {
        window.tippy(selector, {
            ...options,
            onShow(instance) {
                instance.setContent(typeof content === "string" ? content : content(instance.reference));
                held = window.tippy.currentInput.isTouch ? instance.reference : null;
            },
            onHide() {
                setTimeout(() => held = null, 100); // the click comes right after
            },
        });
    }
    // The keys are replaced when the size changes.
    window.tippy.delegate("#keys", {
        ...options,
        target: ".middle-c",
        delay: [2000, 0], // not while just playing
        touch: false, // holding a key plays a long note
        onShow: (instance) => instance.reference.isConnected, // the keys may be replaced during the delay
        content: "Middle C, near the middle of a full piano",
    });
}
