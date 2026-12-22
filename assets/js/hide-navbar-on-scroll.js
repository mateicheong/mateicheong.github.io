// Overrides the theme's script (themes/hugo-theme-matei/assets/js/hide-navbar-on-scroll.js).
// Hides the header when scrolling down, shows it when scrolling up.
//
// Distances are measured from where the scroll last changed direction, so the header always
// reacts after the same amount of scrolling. (The theme measured from an older position and
// skipped some scroll events, so it took anywhere from 100 to over 200 pixels, and it also
// toggled whenever the mouse came near the top of the window.)

const header = document.querySelector("header");

if (header) {
    const HIDE_AFTER = 60; // pixels scrolled down before hiding
    const SHOW_AFTER = 30; // pixels scrolled up before showing

    // Kept inside the page, so the bounce at the top and bottom on phones doesn't count.
    const position = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        return Math.max(0, Math.min(window.scrollY, max));
    };

    let lastY = position();
    let turnY = lastY; // where the current scroll direction started
    let goingDown = true;
    let isInDropdownMenu = false;

    const show = () => header.classList.remove("hide");

    window.addEventListener("scroll", () => {
        const y = position();
        if (y === lastY) return;

        const down = y > lastY;
        if (down !== goingDown) {
            goingDown = down;
            turnY = lastY;
        }
        lastY = y;

        if (y <= header.offsetHeight) {
            show(); // always visible at the top of the page
        } else if (down && y - turnY >= HIDE_AFTER && !isInDropdownMenu) {
            header.classList.add("hide");
        } else if (!down && turnY - y >= SHOW_AFTER) {
            show();
        }
    }, { passive: true });

    // Tabbing to a header link with the keyboard brings the header back.
    header.addEventListener("focusin", (e) => {
        if (e.target.matches(":focus-visible")) show();
    });

    // Keep the header while one of its dropdown menus is in use.
    for (const menu of header.querySelectorAll(".pure-menu-children")) {
        menu.addEventListener("mouseenter", () => { isInDropdownMenu = true; });
        menu.addEventListener("mouseleave", () => { isInDropdownMenu = false; });
    }
}
