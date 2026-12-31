// Loaded in <head> before anything is drawn, so the page never flashes in the wrong theme.
(() => {
    const THEME_KEY = "virtual-piano.theme";
    const root = document.documentElement;
    const systemDark = matchMedia("(prefers-color-scheme: dark)");

    function systemTheme() {
        return systemDark.matches ? "dark" : "light";
    }

    function applyTheme() {
        root.dataset.theme = localStorage.getItem(THEME_KEY) ?? systemTheme();
    }

    function toggleTheme() {
        const theme = root.dataset.theme === "dark" ? "light" : "dark";
        // Only a choice that differs from the system is saved, so toggling back follows the system again.
        if (theme === systemTheme()) {
            localStorage.removeItem(THEME_KEY);
        } else {
            localStorage.setItem(THEME_KEY, theme);
        }
        applyTheme();
    }

    applyTheme();
    systemDark.addEventListener("change", applyTheme);
    document.addEventListener("DOMContentLoaded", () => {
        const button = document.getElementById("theme");
        button.addEventListener("click", toggleTheme);
        // Clicking doesn't take focus, so Space keeps meaning play / pause.
        button.addEventListener("mousedown", (event) => event.preventDefault());
    });
})();
