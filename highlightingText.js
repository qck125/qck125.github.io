
document.addEventListener("DOMContentLoaded", () => {
    const panel = document.querySelector(".contentWrapper");
    const elements = [...document.querySelectorAll(".highlightingText")];

    if (!panel || elements.length === 0) {
        console.error("Highlighting elements not found.");
        return;
    }

    // CREATE THE TEXT CUTOUT MASK

    // The mask is a small SVG image: a white panel with the text of every
    // .highlightingText element "erased" from it, line by line, at the exact
    // position where the browser draws it.

    function escapeXml(value) {
        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function updateMask() {
        const panelRect = panel.getBoundingClientRect();

        const width = Math.max(1, Math.ceil(panelRect.width));
        const height = Math.max(1, Math.ceil(panelRect.height));

        const texts = [];

        elements.forEach(element => {
            const walker = document.createTreeWalker(
                element,
                NodeFilter.SHOW_TEXT
            );

            let node;

            while ((node = walker.nextNode())) {
                const parent = node.parentElement;
                if (!parent) continue;

                const style = getComputedStyle(parent);
                const fontSize = parseFloat(style.fontSize);

                const lineHeight =
                    style.lineHeight === "normal"
                        ? fontSize * 1.2
                        : parseFloat(style.lineHeight);

                const range = document.createRange();
                const lines = [];

                // Find the actual rendered position of each character.
                for (let i = 0; i < node.textContent.length; i++) {
                    range.setStart(node, i);
                    range.setEnd(node, i + 1);

                    const rect = range.getBoundingClientRect();

                    // Ignore newline characters and empty fragments.
                    if (rect.width <= 0 || rect.height <= 0) continue;

                    let line = lines.find(
                        item => Math.abs(item.top - rect.top) < 1
                    );

                    if (!line) {
                        line = {
                            top: rect.top,
                            left: rect.left,
                            right: rect.right,
                            text: ""
                        };
                        lines.push(line);
                    }

                    line.text += node.textContent[i];
                    line.right = rect.right;
                }

                range.detach();

                // Same font as the real text
                const fontStyle = [
                    `font-style:${style.fontStyle}`,
                    `font-weight:${style.fontWeight}`,
                    `font-size:${style.fontSize}`,
                    `font-family:${style.fontFamily}`,
                    `letter-spacing:${style.letterSpacing}`
                ].join(";");

                // Describe each rendered line.
                lines.forEach(line => {
                    let text = line.text;

                    if (style.textTransform === "uppercase") {
                        text = text.toUpperCase();
                    } else if (style.textTransform === "lowercase") {
                        text = text.toLowerCase();
                    }

                    const x = line.left - panelRect.left;
                    const y = line.top - panelRect.top;

                    const baseline =
                        y +
                        (lineHeight - fontSize) / 2 +
                        fontSize * 0.82;

                    const textWidth = line.right - line.left;

                    texts.push(
                        `<text x="${x.toFixed(2)}" y="${baseline.toFixed(2)}"` +
                        ` textLength="${textWidth.toFixed(2)}" lengthAdjust="spacingAndGlyphs"` +
                        ` xml:space="preserve" style="white-space:pre;${escapeXml(fontStyle)}">` +
                        `${escapeXml(text)}</text>`
                    );
                });
            }
        });

        // White everywhere, except where the text is (black in the inner mask).
        const svg =
            `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
            `viewBox="0 0 ${width} ${height}">` +
            `<defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">` +
            `<rect width="${width}" height="${height}" fill="#fff"/>` +
            `<g fill="#000">${texts.join("")}</g>` +
            `</mask></defs>` +
            `<rect width="${width}" height="${height}" fill="#fff" mask="url(#m)"/>` +
            `</svg>`;

        // Nothing moved since the last time: nothing to update.
        if (svg === lastSvg) return;
        lastSvg = svg;

        // Use the SVG alpha channel as the CSS mask.
        panel.style.setProperty(
            "--panel-mask",
            `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
        );
    }

    let lastSvg = "";

    // (The light that follows the cursor now lives in effects.js.)

    // UPDATE WHEN LAYOUT CHANGES

    // Several triggers in the same frame (resize + observers...) are merged into
    // a single redraw.
    // No scroll listener needed: the mask is positioned relative to the panel,
    // so scrolling the page does not move the text inside it.
    let maskQueued = false;

    function scheduleMask() {
        if (maskQueued) return;
        maskQueued = true;
        requestAnimationFrame(() => {
            maskQueued = false;
            updateMask();
        });
    }

    window.addEventListener("resize", scheduleMask);

    const resizeObserver = new ResizeObserver(scheduleMask);
    resizeObserver.observe(panel);

    elements.forEach(element => {
        resizeObserver.observe(element);
    });

    const mutationObserver = new MutationObserver(scheduleMask);

    elements.forEach(element => {
        mutationObserver.observe(element, {
            childList: true,
            characterData: true,
            subtree: true
        });
    });

    // Wait until fonts are ready (redraws only if the text moved meanwhile).
    document.fonts.ready.then(scheduleMask);

    // Initial setup: drawn right away, so the text shows up as early as possible.
    updateMask();
});
