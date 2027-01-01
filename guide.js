// The popup that explains the app.

import { hideTooltips } from "./tooltips.js";

const openEl = document.getElementById("open-guide");
const closeEl = document.getElementById("close-guide");
const dialogEl = /** @type {HTMLDialogElement} */ (document.getElementById("guide"));

openEl.addEventListener("click", () => {
    hideTooltips();
    dialogEl.showModal();
    dialogEl.focus(); // instead of its first button, which Space would press
});
closeEl.addEventListener("click", () => dialogEl.close());
dialogEl.addEventListener("click", (event) => {
    // The page behind counts as the dialog itself.
    if (event.target === dialogEl) {
        dialogEl.close();
    }
});
for (const button of [openEl, closeEl]) {
    // Clicking doesn't take focus, so Space keeps meaning play / pause.
    button.addEventListener("mousedown", (event) => event.preventDefault());
}
