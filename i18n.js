
/*Translations (French = default, English = alternative)*/

const TRANSLATIONS = {
    fr: {
        "meta.description": "{name}, applications et sites web sur demande.",
        "meta.description.closed": "{name}, portfolio de sites web et d'applications.",

        "title.home": "page d'accueil",
        "title.about": "à propos",
        "title.portfolio": "portfolio",
        "title.contact": "contact",

        "nav.home": "Accueil",
        "nav.about": "À propos",
        "nav.portfolio": "Portfolio",
        "nav.contact": "Contact",
        "nav.label": "Navigation principale",
        "menu.open": "Ouvrir le menu",
        "menu.close": "Fermer le menu",
        "brand.label": "{name} - accueil",
        "lang.label": "Langue",

        "footer.tagline": "Applications et sites web sur demande.",
        "footer.tagline.closed": "Portfolio de sites web et d'applications.",
        "footer.pages": "Pages",
        "footer.elsewhere": "Retrouvez-moi",
        "footer.legal": "Mentions légales",
        "footer.privacy": "Politique de confidentialité",
        "title.legal": "mentions légales",
        "title.privacy": "politique de confidentialité",

        "common.soon": "Contenu à venir.\n",

        "portfolio.title": "Portfolio",
        "contact.title": "Contact",
        "contact.intro": "Pour toute demande (site web, application, projet), vous pouvez m'écrire directement par e-mail :",
        "contact.soon": "Une page de contact dédiée, avec un formulaire, sera ajoutée prochainement.",
        "contact.closed": "Je ne prends pas de demandes pour le moment."
    },

    en: {
        "meta.description": "{name}, apps and websites on request.",
        "meta.description.closed": "{name}, portfolio of websites and apps.",

        "title.home": "landing page",
        "title.about": "about",
        "title.portfolio": "portfolio",
        "title.contact": "contact",

        "nav.home": "Home",
        "nav.about": "About",
        "nav.portfolio": "Portfolio",
        "nav.contact": "Contact",
        "nav.label": "Main navigation",
        "menu.open": "Open the menu",
        "menu.close": "Close the menu",
        "brand.label": "{name} - home",
        "lang.label": "Language",

        "footer.tagline": "Apps and websites on request.",
        "footer.tagline.closed": "Portfolio of websites and apps.",
        "footer.pages": "Pages",
        "footer.elsewhere": "Find me",
        "footer.legal": "Legal notice",
        "footer.privacy": "Privacy policy",
        "title.legal": "legal notice",
        "title.privacy": "privacy policy",

        "common.soon": "Content coming soon.\n",

        "portfolio.title": "Portfolio",
        "contact.title": "Contact",
        "contact.intro": "For any request (website, application, project), you can write to me directly by email:",
        "contact.soon": "A dedicated contact page, with a form, will be added soon.",
        "contact.closed": "I'm not taking requests at the moment."
    }
};

(function setupI18n() {
    const DEFAULT_LANG = "fr";
    const SUPPORTED = ["fr", "en"];
    const STORAGE_KEY = "zephyr-lang";

    let currentLang = DEFAULT_LANG;

    // Merge the texts of the current page (translations/xxx.js), if any
    if (window.PAGE_TRANSLATIONS) {
        for (const lang of SUPPORTED) {
            Object.assign(TRANSLATIONS[lang], window.PAGE_TRANSLATIONS[lang]);
        }
    }

    // Values of SITE (layout.js) used by {placeholders} and data-site
    const site = typeof SITE !== "undefined" ? SITE : {};

    function fillPlaceholders(text) {
        return text.replace(/\{(\w+)\}/g, (match, field) => site[field] ?? match);
    }

    // localStorage can throw (private browsing, blocked cookies...): never rely on it
    function loadSavedLang() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (SUPPORTED.includes(saved)) return saved;
        } catch (e) { /* ignore */ }
        return DEFAULT_LANG;
    }

    function saveLang(lang) {
        try {
            localStorage.setItem(STORAGE_KEY, lang);
        } catch (e) { /* ignore */ }
    }

    // Translate one key (English falls back to French, then to the key itself)
    // When SITE.openToRequests is false, "key.closed" (if it exists) wins over "key"
    function t(key, lang = currentLang) {
        if (site.openToRequests === false) {
            const closed = TRANSLATIONS[lang]?.[key + ".closed"] ?? TRANSLATIONS[DEFAULT_LANG][key + ".closed"];
            if (closed !== undefined) return closed;
        }
        return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS[DEFAULT_LANG][key] ?? key;
    }

    function applyLanguage(lang, { save = false } = {}) {
        if (!SUPPORTED.includes(lang)) lang = DEFAULT_LANG;
        currentLang = lang;

        document.documentElement.lang = lang;

        // Page text
        document.querySelectorAll("[data-i18n]").forEach(element => {
            element.textContent = fillPlaceholders(t(element.dataset.i18n));
        });

        // Values taken as is from SITE (same in every language)
        document.querySelectorAll("[data-site]").forEach(element => {
            element.textContent = site[element.dataset.site] ?? "";
        });

        // aria-labels
        document.querySelectorAll("[data-i18n-aria]").forEach(element => {
            element.setAttribute("aria-label", fillPlaceholders(t(element.dataset.i18nAria)));
        });

        // Tab title + meta description
        const page = document.body.dataset.page;
        document.title = `${site.name} - ${t("title." + page)}`;

        const description = document.querySelector('meta[name="description"]');
        if (description) description.setAttribute("content", fillPlaceholders(t("meta.description")));

        // Language buttons
        document.querySelectorAll("[data-lang]").forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
        });

        if (save) saveLang(lang);

        // Text changed: ask highlightingText.js to redraw its cutouts
        window.dispatchEvent(new Event("resize"));
    }

    // Language buttons (they live in the header built by layout.js)
    document.addEventListener("click", event => {
        const button = event.target.closest("[data-lang]");
        if (button) applyLanguage(button.dataset.lang, { save: true });
    });

    // Usable from other scripts: i18n.t("key"), i18n.getLang()
    window.i18n = { t, getLang: () => currentLang };

    applyLanguage(loadSavedLang());
})();
