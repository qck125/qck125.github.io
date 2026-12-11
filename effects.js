/*  Ambient effects                                                    */
/*  - the light that follows the cursor (and wanders by itself when    */
/*    nobody moves it, which also makes touch screens feel alive)      */
/*  - the lit grid on the panel surface                                */
/*  - embers rising slowly                                             */
/*  - reading progress bar                                             */
/*  - a soft light that follows the cursor inside the cards            */
/*                                                                     */
/*  Loaded last. Styles are in effects.css. Everything respects the    */
/*  "reduce motion" setting of the visitor.                            */

document.addEventListener("DOMContentLoaded", () => {
    const panel = document.querySelector(".contentWrapper");
    if (!panel) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hasHover = window.matchMedia("(hover: hover)").matches;

    // Lit grid (an empty layer, styled in effects.css)

    const surface = document.createElement("div");
    surface.className = "surface-fx";
    surface.setAttribute("aria-hidden", "true");
    panel.insertBefore(surface, panel.querySelector(".contentWrapper2"));

    // The light: follows the pointer smoothly, wanders alone when idle

    // Settings
    const FOLLOW_SPEED = 14;       // higher = the light catches up with the cursor faster
    const IDLE_AFTER = 3500;       // ms without moving the mouse before the light wanders
    const IDLE_FPS = hasHover ? 30 : 20;   // wandering is updated at this rate (saves energy)

    let targetX = null;            // pointer position, relative to the panel
    let targetY = null;
    let lightX = null;             // light position currently displayed
    let lightY = null;
    let lastPointerTime = -Infinity;
    let lastFrame = 0;
    let lastIdleWrite = 0;
    let lastWrittenX = NaN;
    let lastWrittenY = NaN;

    window.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;

        const rect = panel.getBoundingClientRect();
        targetX = event.clientX - rect.left;
        targetY = event.clientY - rect.top;
        lastPointerTime = performance.now();
    }, { passive: true });

    function setLight(x, y) {
        // Skip useless writes: every write repaints the lit layers
        if (Math.abs(x - lastWrittenX) < 0.3 && Math.abs(y - lastWrittenY) < 0.3) return;

        lastWrittenX = x;
        lastWrittenY = y;
        panel.style.setProperty("--light-x", `${x.toFixed(1)}px`);
        panel.style.setProperty("--light-y", `${y.toFixed(1)}px`);
    }

    function wanderTarget(now) {
        // A slow wander across the part of the panel that is on screen
        const rect = panel.getBoundingClientRect();
        const viewTop = Math.max(0, -rect.top);
        const viewHeight = Math.min(window.innerHeight, rect.height - viewTop);

        return {
            x: rect.width * (0.5 + 0.36 * Math.sin(now * 0.00032)),
            y: viewTop + viewHeight * (0.5 + 0.34 * Math.sin(now * 0.00021 + 1.3))
        };
    }

    function lightFrame(now) {
        requestAnimationFrame(lightFrame);

        const delta = Math.min((now - lastFrame) / 1000, 0.1);
        lastFrame = now;

        // Hidden tab: nothing to show, so no energy used
        if (document.hidden) return;

        const pointerActive = hasHover && now - lastPointerTime < IDLE_AFTER && targetX !== null;
        let goalX, goalY;

        if (pointerActive) {
            goalX = targetX;
            goalY = targetY;
        } else if (!reduceMotion) {
            // idle: the light wanders by itself (throttled)
            if (now - lastIdleWrite < 1000 / IDLE_FPS) return;
            lastIdleWrite = now;

            const wander = wanderTarget(now);
            goalX = wander.x;
            goalY = wander.y;
        } else {
            return;
        }

        if (lightX === null) {
            lightX = goalX;
            lightY = goalY;
        } else {
            // ease toward the goal (frame-rate independent)
            const ease = 1 - Math.exp(-delta * FOLLOW_SPEED * (pointerActive ? 1 : 0.35));
            lightX += (goalX - lightX) * ease;
            lightY += (goalY - lightY) * ease;
        }

        setLight(lightX, lightY);
    }

    requestAnimationFrame(lightFrame);

    // Embers

    if (!reduceMotion) {
        const embers = document.createElement("div");
        embers.className = "embers";
        embers.setAttribute("aria-hidden", "true");

        const COUNT = window.innerWidth < 720 ? 8 : 14;

        for (let i = 0; i < COUNT; i++) {
            const ember = document.createElement("span");
            const duration = 16 + Math.random() * 16;                // seconds to cross the screen

            ember.className = "ember";
            ember.style.setProperty("--x", `${(Math.random() * 100).toFixed(1)}%`);
            ember.style.setProperty("--size", `${(2 + Math.random() * 3).toFixed(1)}px`);
            ember.style.setProperty("--duration", `${duration.toFixed(1)}s`);
            ember.style.setProperty("--delay", `${(-Math.random() * duration).toFixed(1)}s`); // already in flight
            ember.style.setProperty("--sway", `${((Math.random() - 0.5) * 140).toFixed(0)}px`);
            ember.style.setProperty("--strength", (0.35 + Math.random() * 0.4).toFixed(2));
            embers.appendChild(ember);
        }

        document.body.appendChild(embers);
    }

    // Reading progress bar

    const bar = document.createElement("div");
    bar.className = "xp-bar";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);

    let barQueued = false;

    function updateBar() {
        barQueued = false;

        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        const progress = scrollable > 0 ? Math.min(1, window.scrollY / scrollable) : 0;

        bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    }

    function queueBar() {
        if (barQueued) return;
        barQueued = true;
        requestAnimationFrame(updateBar);
    }

    window.addEventListener("scroll", queueBar, { passive: true });
    window.addEventListener("resize", queueBar);
    updateBar();

    // Cards: a light follows the cursor inside them

    document.addEventListener("pointermove", event => {
        const card = event.target instanceof Element ? event.target.closest(".card") : null;
        if (!card) return;

        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${(event.clientX - rect.left).toFixed(0)}px`);
        card.style.setProperty("--my", `${(event.clientY - rect.top).toFixed(0)}px`);
    }, { passive: true });
});
