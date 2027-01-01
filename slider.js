/**
 * Lets the mouse wheel change a slider, also over its label and value.
 * @param {HTMLInputElement} input Inside its label
 * @param {() => void} onChange
 */
export function stepWithWheel(input, onChange) {
    input.parentElement.addEventListener("wheel", (event) => {
        if (event.deltaY === 0 || event.ctrlKey) {
            return;
        }
        event.preventDefault();
        const before = input.value;
        if (event.deltaY < 0) {
            input.stepUp();
        } else {
            input.stepDown();
        }
        if (input.value !== before) {
            onChange();
        }
    }, { passive: false });
}
