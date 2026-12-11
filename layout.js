/* ------------------------------------------------------------------ */
/*  Shared header + footer                                             */
/*  Edit the nav / links HERE, once: every page gets them.             */
/*  Visible texts are NOT written here but in i18n.js (data-i18n keys) */
/*  This script must be loaded BEFORE i18n.js and highlightingText.js  */
/*  (it is, in every page's <head>).                                   */
/* ------------------------------------------------------------------ */

const SITE = {
    name: "Placeholder name",

    // Are you taking requests / looking for clients?
    //   true  -> "available" pill, invitation sections, "Contact" page + e-mail in the footer
    //   false -> all of that is hidden, and the contact page says you're not taking requests
    openToRequests: false,

    // TODO: replace with your real links
    github: "https://github.com/qck125",
    email: "nolann.atts.nhl@gmail.com",

    // ---------------------------------------------------------------
    // TODO: legal information, used by the "Mentions légales" and
    // "Politique de confidentialité" pages. Replace every
    // "[À COMPLÉTER ...]" with your real information. Anything you
    // don't need can be left empty ("").
    // ---------------------------------------------------------------
    ownerName:   "Nolann HELGEN--LIMEUL",
    legalStatus: "",
    address:     "",
    phone:       "",
    registration: "",
    vat:         "",
    publicationDirector: "",

    // Hosting provider (the company that hosts the website files)
    hostName:    "GitHub, Inc.",
    hostAddress: "88 Colin P. Kelly Jr St, San Francisco, CA 94107, USA",
    hostPhone:   "",

    // Consumer mediator (only if you work with individuals, not only companies)
    mediatorName:    "",
    mediatorAddress: "",
    mediatorWebsite: ""
};

// `id` must match the <body data-page="..."> of the page.
// `key` is the translation key of the label (see i18n.js).
const PAGES = [
    { id: "home",      href: "index.html",     key: "nav.home" },
    { id: "about",     href: "about.html",     key: "nav.about" },
    { id: "portfolio", href: "portfolio.html", key: "nav.portfolio" },
    { id: "contact",   href: "contact.html",   key: "nav.contact", onlyWhenOpen: true }
];

// Legal pages: linked in the footer only (not in the main menu)
const LEGAL_PAGES = [
    { id: "legal",   href: "legal.html",   key: "footer.legal" },
    { id: "privacy", href: "privacy.html", key: "footer.privacy" }
];

// Languages offered in the switch (the texts themselves are in i18n.js)
const LANGUAGES = [
    { code: "fr", label: "FR", name: "Français" },
    { code: "en", label: "EN", name: "English" }
];

(function buildLayout() {
    const current = document.body.dataset.page;

    // Show / hide the parts of the page that depend on SITE.openToRequests
    // (data-if-open / data-if-closed in the HTML). Done first, so the text
    // cutouts are only ever built for what is visible.
    document.querySelectorAll("[data-if-open]").forEach(el => { el.hidden = !SITE.openToRequests; });
    document.querySelectorAll("[data-if-closed]").forEach(el => { el.hidden = SITE.openToRequests; });

    const visiblePages = PAGES.filter(page => SITE.openToRequests || !page.onlyWhenOpen);

    const navLinks = visiblePages.map(page => `
        <li>
            <a class="nav-link highlightingText" href="${page.href}" data-i18n="${page.key}"
               ${page.id === current ? 'aria-current="page"' : ""}></a>
        </li>`).join("");

    const footerLinks = visiblePages.map(page => `
        <li><a class="footer-link highlightingText" href="${page.href}" data-i18n="${page.key}"></a></li>`).join("");

    const legalLinks = LEGAL_PAGES.map(page => `
        <li><a class="footer-link highlightingText" href="${page.href}" data-i18n="${page.key}"></a></li>`).join("");

    const langButtons = LANGUAGES.map(language => `
        <button class="lang-btn highlightingText" type="button" data-lang="${language.code}"
                lang="${language.code}" aria-label="${language.name}" aria-pressed="false"
                >${language.label}</button>`).join("");

    const header = document.getElementById("site-header");
    if (header) {
        header.innerHTML = `
            <a class="brand highlightingText" href="index.html" data-i18n-aria="brand.label">
                <span class="brand-dot" aria-hidden="true"></span>${SITE.name}
            </a>

            <nav class="nav" id="site-nav" data-i18n-aria="nav.label">
                <ul class="nav-list">${navLinks}</ul>
            </nav>

            <div class="header-tools">
                <div class="lang-switch" role="group" data-i18n-aria="lang.label">${langButtons}</div>

                <button class="nav-toggle" type="button" aria-expanded="false"
                        aria-controls="site-nav" data-i18n-aria="menu.open">
                    <span class="nav-toggle-bars" aria-hidden="true"></span>
                </button>
            </div>`;

        // --- Mobile menu ---
        const toggle = header.querySelector(".nav-toggle");

        function setMenu(open) {
            header.classList.toggle("nav-open", open);
            toggle.setAttribute("aria-expanded", String(open));
            // The label is translated: i18n.js re-reads this key when the language changes
            toggle.dataset.i18nAria = open ? "menu.close" : "menu.open";
            toggle.setAttribute("aria-label", window.i18n.t(toggle.dataset.i18nAria));
            // Layout changed: ask highlightingText.js to redraw its cutouts
            window.dispatchEvent(new Event("resize"));
        }

        toggle.addEventListener("click", () => {
            setMenu(!header.classList.contains("nav-open"));
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && header.classList.contains("nav-open")) {
                setMenu(false);
                toggle.focus();
            }
        });

        // Keep in sync with the breakpoint in style.css (header section)
        window.matchMedia("(min-width: 861px)").addEventListener("change", event => {
            if (event.matches) setMenu(false);
        });
    }

    // Any <a data-mailto> in a page becomes a link to SITE.email
    document.querySelectorAll("a[data-mailto]").forEach(link => {
        link.href = `mailto:${SITE.email}`;
    });

    const footer = document.getElementById("site-footer");
    if (footer) {
        footer.innerHTML = `
            <div class="footer-grid">
                <div class="footer-col">
                    <div class="footer-title highlightingText">${SITE.name}</div>
                    <div class="footer-text highlightingText" data-i18n="footer.tagline"></div>
                </div>

                <div class="footer-col">
                    <div class="footer-title highlightingText" data-i18n="footer.pages"></div>
                    <ul class="footer-list">${footerLinks}</ul>
                </div>

                <div class="footer-col">
                    <div class="footer-title highlightingText" data-i18n="footer.elsewhere"></div>
                    <ul class="footer-list">
                        <li><a class="footer-link highlightingText" href="${SITE.github}"
                               target="_blank" rel="noopener noreferrer">GitHub ↗</a></li>
                        ${SITE.openToRequests ? `<li><a class="footer-link highlightingText"
                               href="mailto:${SITE.email}">${SITE.email}</a></li>` : ""}
                    </ul>
                </div>
            </div>

            <div class="footer-bottom">
                <span class="footer-text highlightingText">© ${new Date().getFullYear()} ${SITE.name}</span>
                <ul class="footer-legal">${legalLinks}</ul>
            </div>`;
    }
})();
