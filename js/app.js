// Web fonts (Archivo, @font-face in style.css, non-blocking with
// display=swap) can finish loading AFTER the browser already jumped to a
// URL's #hash target on page load — the font swap reflows the page,
// leaving the "landed" scroll position stale relative to where the
// target actually is now. Once fonts are truly ready, jump again.
if (location.hash) {
    document.fonts.ready.then(() => {
        const target = document.querySelector(location.hash);
        if (target) target.scrollIntoView();
    });
}

// Footer year
document.getElementById("year").textContent = new Date().getFullYear();

// Language switcher — dropdown driven by data/i18n/languages.json (the list
// of available languages) plus one data/i18n/<code>.json dictionary per
// non-default language. English stays baked directly into the HTML (inside
// data=i18n="key" elements) as the always-available default — captured once
// below — so nothing needs a network fetch to show correctly in English.
// Almost all of the site's static text now lives here. The older data-lang
// mechanism (hide/show a pair of spans) still runs alongisde it purely for
// changelog.js's dunamically-injected changelog entries — those come from
// per-project JSON with their own separate en/pl arrays, not from a
// dictionary file, so they build actual data-lang spans on the fly.
const langToggle = document.getElementById("langToggle");
const langMenu = document.getElementById("langMenu");
const langCurrent = document.getElementById("langCurrent");


// innerHTML (not textContent) on purpose: a few keys (e.g. the About
// section paragraphs, Virtual Hell's credit line) carry inline <strong>/<a>
// markup, and dictionaries are our own trusted content, never user input.
document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.dataset.i18nDefault = el.innerHTML;
});

const i18nDicts = {}; // code -> { key: translatedText }, filled in lazily
let currentLang = document.body.getAttribute("data-lang") || "en";

// Persist the chosen language across page loads/navigations (localStorage
// is per-origin, so this carries over from index.html to changelog.html and
// back). Wrapped in try/catch — private browsing or disabled storage can
// make localStorage throw instead of just being unavailable.
const LANG_STORAGE_KEY = "lang";

function getStoredLang() {
    try {
        return localStorage.getItem(LANG_STORAGE_KEY);
    } catch (err) {
        return null;
    }
}

function setStoredLang(lang) {
    try{
        localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch (err) {
        // Private browsing / storage disabled — language just won't persist.
    }
}

async function loadI18nDict(code) {
    if (code === "en") return null;
    if (i18nDicts[code]) return i18nDicts[code];
    try {
        const res = await fetch(`data/i18n/${code}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        i18nDicts[code] = await res.json();
    } catch (err) {
        console.warn(`Failed to load i18n dictionary for "${code}":`, err);
        i18nDicts[code] = {};
    }
    return i18nDicts[code];
}

// Looks up `key` in the currently active language, falling back to
// `fallback` (normally the English copy) if there's no translation for it —
// used both for static markup below and for transient JS-driven text like
// the "Copied!" message. Named "translate", not "t", so it doesn't shadow
// the unrelated locat `t` (interpolation factor) used down in buildStars().
function translate(key, fallback) {
    const dict = currentLang === "en" ? null : i18nDicts[currentLang];
    if (dict && Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
    return fallback;
}

function applyI18nDict(dict) {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        const key = el.getAttribute("data-i18n");
        el.innerHTML =
            dict && Object.prototype.hasOwnProperty.call(dict, key)
                ? dict[key]
                : el.dataset.i18nDefault;
    });
}

async function setLanguage(lang) {
    currentLang = lang;
    setStoredLang(lang);
    document.documentElement.lang = lang;
    document.body.setAttribute("data-lang", lang);

    // Legacy data-lang spans — only changelog.js's dynamically-built
    // changelog entries use these now (see comment above).
    document.querySelectorAll("[data-lang]").forEach((el) => {
        el.hidden = el.getAttribute("data-lang") !== lang;
    });

    // Static site chrome, driven by the i18n dictionary.
    applyI18nDict(await loadI18nDict(lang));

    if (langCurrent) langCurrent.textContent = lang.toUpperCase();
    if (langMenu) {
        langMenu.querySelectorAll("button").forEach((btn) => {
            btn.setAttribute("aria-selected", btn.dataset.langCode === lang ? "true" : "false");
        });
    }

    // Same idea as the document.fonts.ready hooks: switching language can
    // change text length enough to reflow the page (Polish generally runs
    // longer than English), which leaves anything that measured element
    // positions beforehand — WebGL's canvas size and per-body ligh
    // direction, changelog.js's per-language project title — stale.
    // Broadcasting this lets each of them recompute on their own terms
    // instead of setLanguage() needing to know about either of them.
    document.dispatchEvent(new CustomEvent("languagechange", { detail: { lang } }));
}

async function buildLangMenu() {
    if (!langMenu) return {};
    let languages = { en: "English" };
    try {
        const res = await fetch("data/i18n/languages.json");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        languages = await res.json();
    } catch (err) {
        console.warn("Failed to load language list, defaulting to English only:", err);
    }

    Object.entries(languages).forEach(([code, label]) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.dataset.langCode = code;
        btn.textContent = label;
        li.appendChild(btn);
        langMenu.appendChild(li);
    });

    return languages;
}

// Fire these in parallel rather than chaining buildLangMenu().then(setLanguage)
// — the dropdown's option list and the page's actual translated text don't
// depend on each other, and chaining them meant a stored non-English
// language wated on TWO sequential fetches (languages.json, then its own
// dictionary) before showing, which is exactly the kind of visible
// English-then-Polish flash that used to happen with English-then-fonts.
const initialLang = getStoredLang() || document.body.getAttribute("data-lang") || "en";
setLanguage(initialLang);
buildLangMenu().then(() => {
    // setLanguage() above may already have run (or may still be waiting on
    // its own fetch) by the time the menu exists — either way, make sure
    // the right option is marked selected once the menu actually built.
    if (langMenu) {
        langMenu.querySelectorAll("button").forEach((btn) => {
            btn.setAttribute("aria-selected", btn.dataset.langCode === currentLang ? "true" : "false");
        });
    }
});

langToggle?.addEventListener("click", () => {
    const expanded = langToggle.getAttribute("aria-expanded") === "true";
    langToggle.setAttribute("aria-expanded", String(!expanded));
    if (langMenu) langMenu.hidden = expanded;
});

langMenu?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-lang-code]");
    if (!btn) return;
    setLanguage(btn.dataset.langCode);
    langMenu.hidden = true;
    langToggle?.setAttribute("aria-expanded", "false");
});

document.addEventListener("click", (event) => {
    if (!langMenu || langMenu.hidden) return;
    if (event.target.closest(".lang-switch")) return;
    langMenu.hidden = true;
    langToggle?.setAttribute("aria-expanded", "false");
});

// ---------------------------------------------------------------------------
// Hero status badge — phrasing is randomized once per page load from a small
// pool per state, driven entirely by data-* attributes set by hand on
// #heroStatus (data-status: "available" | "busy"; data-client / data-client-url
// only used when status is "busy"). The random PICK stays fixed across a
// language switch — only its translation changes — so toggling EN/PL doesn't
// re-roll the phrasing mid-visit.
// ---------------------------------------------------------------------------

const heroStatusEl = document.getElementById("heroStatus");

const HERO_STATUS_VARIANTS = {
    available: [
        { key: "hero.status.available.1", fallback: "Waiting for a client" },
        { key: "hero.status.available.2", fallback: "Available for work" },
    ],
    busy: [
        { key: "hero.status.busy.1", fallback: "Working for {client}" },
        { key: "hero.status.busy.2", fallback: "Building for {client}" },
        { key: "hero.status.busy.3", fallback: "On a project with {client}" },
    ],
};

let heroStatusVariantIndex = null;

function renderHeroStatus() {
    if (!heroStatusEl) return;

    const status = heroStatusEl.dataset.status === "busy" ? "busy" : "available";
    const variants = HERO_STATUS_VARIANTS[status];

    if (heroStatusVariantIndex === null) {
        heroStatusVariantIndex = Math.floor(Math.random() * variants.length);
    }

    const variant = variants[heroStatusVariantIndex % variants.length];
    const template = translate(variant.key, variant.fallback);

    heroStatusEl.textContent = "";

    if (status === "busy") {
        const client = heroStatusEl.dataset.client || "";
        const clientUrl = heroStatusEl.dataset.clientUrl || "";
        const [before, after] = template.split("{client}");

        heroStatusEl.appendChild(document.createTextNode(before));
        if (clientUrl) {
            const link = document.createElement("a");
            link.href = clientUrl;
            link.target = "_blank";
            link.rel = "noopener";
            link.textContent = client;
            heroStatusEl.appendChild(link);
        } else {
            heroStatusEl.appendChild(document.createTextNode(client));
        }
        heroStatusEl.appendChild(document.createTextNode(after || ""));
    } else {
        heroStatusEl.textContent = template;
    }
}

renderHeroStatus();
document.addEventListener("languagechange", renderHeroStatus);

// Copy-to-clipboard buttons (email, Discord)
document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
        const text = btn.getAttribute("data-copy");

        try {
            await navigator.clipboard.writeText(text);
        } catch (err) {
            console.warn("Clipboard copy failed:", err);
            return;
        }

        const label = btn.querySelector("[data-i18n]");
        if (!label) return;

        const original = label.textContent;
        label.textContent = translate("common.copied", "Copied");

        setTimeout(() => {
            label.textContent = original;
        }, 1500);
    });
});

// My time / your time comparison
const MY_TIMEZONE = "Europe/Warsaw";
const myTimeEl = document.getElementById("myTime");
const yourTimeEl = document.getElementById("yourTime");

function formatTime(timeZone, date) {
    return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
    }).format(date);
}

function updateClocks() {
    if (!myTimeEl || !yourTimeEl) return;

    const now = new Date();
    const visitorTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    myTimeEl.textContent = formatTime(MY_TIMEZONE, now);
    yourTimeEl.textContent = formatTime(visitorTimezone, now);
}

// Contact — phone availability, per day of the week. Independent of the
// manual available/busy badge in Hero (#heroStatus) — this always reflects
// the real calendar/clock in Warsaw, regardless of what data-status there
// says. Each day's window is configurable by hand via data-hours-<day> on
// #contactHours (format "start-end", e.g. "9-21"), no JS changes needed to
// adjust it later.
const contactHoursEl = document.getElementById("contactHours");
const contactHoursListEl = document.getElementById("contactHoursList");

const CONTACT_HOURS_DAYS = [
    { key: "mon", dataKey: "hoursMon", labelKey: "contact.hours.day.mon", labelFallback: "Mon" },
    { key: "tue", dataKey: "hoursTue", labelKey: "contact.hours.day.tue", labelFallback: "Tue" },
    { key: "wed", dataKey: "hoursWed", labelKey: "contact.hours.day.wed", labelFallback: "Wed" },
    { key: "thu", dataKey: "hoursThu", labelKey: "contact.hours.day.thu", labelFallback: "Thu" },
    { key: "fri", dataKey: "hoursFri", labelKey: "contact.hours.day.fri", labelFallback: "Fri" },
    { key: "sat", dataKey: "hoursSat", labelKey: "contact.hours.day.sat", labelFallback: "Sat" },
    { key: "sun", dataKey: "hoursSun", labelKey: "contact.hours.day.sun", labelFallback: "Sun" },
];

function parseHoursRange(raw) {
    const parts = (raw || "").split("-").map((n) => parseInt(n, 10));
    return {
        start: Number.isFinite(parts[0]) ? parts[0] : 0,
        end: Number.isFinite(parts[1]) ? parts[1] : 24,
    };
}

function formatHour(h) {
    return `${String(h).padStart(2, "0")}:00`;
}

function updateContactHours() {
    if (!contactHoursEl || !contactHoursListEl) return;

    const now = new Date();

    const todayKey = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        timeZone: MY_TIMEZONE,
    }).format(now).toLowerCase().slice(0, 3);

    const hourInWarsaw = parseInt(
        new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            hour12: false,
            timeZone: MY_TIMEZONE,
        }).format(now),
        10
    );

    contactHoursListEl.innerHTML = "";

    CONTACT_HOURS_DAYS.forEach((day) => {
        const { start, end } = parseHoursRange(contactHoursEl.dataset[day.dataKey]);
        const isToday = day.key === todayKey;

        const li = document.createElement("li");
        li.className = "contact-hours__row" + (isToday ? " contact-hours__row--today" : "");

        const dayLabel = document.createElement("span");
        dayLabel.className = "contact-hours__day";
        dayLabel.textContent = translate(day.labelKey, day.labelFallback);
        li.appendChild(dayLabel);

        const range = document.createElement("span");
        range.className = "contact-hours__range";
        range.textContent = `${formatHour(start)}–${formatHour(end)}`;
        li.appendChild(range);

        if (isToday) {
            const inWindow = hourInWarsaw >= start && hourInWarsaw < end;
            const dot = document.createElement("span");
            dot.className = "contact-hours__dot " + (inWindow ? "contact-hours__dot--in" : "contact-hours__dot--out");
            dot.setAttribute("aria-hidden", "true");
            li.appendChild(dot);
        }

        contactHoursListEl.appendChild(li);
    });
}

updateClocks();
updateContactHours();
document.addEventListener("languagechange", updateContactHours);

// Phase-lock the refresh to the real wall-clock minute boundary: a single
// setTimeout waits out whatever's left of the current minute, then a
// regular setInterval takes over from exactly that boundary — otherwise
// the display could lag up to 59s behind the real time (interval counted
// from page load, not from the actual minute actually changing).
const msUntilNextMinute = 60000 - (Date.now() % 60000);
setTimeout(() => {
    updateClocks();
    updateContactHours();
    setInterval(() => {
        updateClocks();
        updateContactHours();
    }, 60 * 1000);
}, msUntilNextMinute);

// ---------------------------------------------------------------------------
// Pricing — live currency conversion + "last updated" readout
// ---------------------------------------------------------------------------

const CURRENCY_SYMBOLS = { PLN: "zł", EUR: "€", USD: "$", GBP: "£", GEL: "₾" };

// Each entry's `fallback` is the English display name, shown via
// translate("currency.<code>", fallback) — same localized-name pattern as
// everything else on the site, just resolved in JS instead of baked into
// data-i18n markup, since the dropdown list is built dynamically.
const CURRENCY_LIST = [
    { code: "PLN", fallback: "Polish Złoty" },
    { code: "EUR", fallback: "Euro" },
    { code: "USD", fallback: "US Dollar" },
    { code: "GBP", fallback: "British Pound" },
    { code: "GEL", fallback: "Georgian Lari" },
];

const currencyToggle = document.getElementById("currencyToggle");
const currencyMenu = document.getElementById("currencyMenu");
const currencyCurrent = document.getElementById("currencyCurrent");
const currencySearch = document.getElementById("currencySearch");
const currencyList = document.getElementById("currencyList");
const currencySearchEmpty = document.getElementById("currencySearchEmpty");

const pricingUpdatedEl = document.getElementById("pricingUpdated");
const priceRangeEls = document.querySelectorAll(".pricing-card__range");

let pricingRates = null; // { PLN: 1, EUR: .., USD: .., GBP: .., GEL: .. } once loaded, else null
let pricingUpdatedAt = null; // Date parsed from rates.json's "updated" field
let currentCurrency = "PLN";

// Polish plural category for a whole number: "one" (1), "few" (2-4, except
// 12-14), "many" (everything else) — the three forms "minutę/minuty/minut"
// each need. English only ever needs singular vs. plural, handled inline
// in formatPricingUpdated() below instead of a second branching function.
function pluralFormPl(n) {
    if (n === 1) return "one";
    const lastDigit = n % 10;
    const lastTwo = n % 100;
    if (lastDigit >= 2 && lastDigit <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return "few";
    return "many";
}

function formatPricingUpdated(date) {
    if (!date) return "";

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();

    if (diffMs < 60 * 1000) {
        return translate("pricing.updatedMoments", "moments ago");
    }

    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 60) {
        const form = currentLang === "pl" ? pluralFormPl(diffMin) : diffMin === 1 ? "one" : "many";
        const key =
            form === "one" ? "pricing.updatedMinutesOne" : form === "few" ? "pricing.updatedMinutesFew" : "pricing.updatedMinutesMany";
        const fallback = diffMin === 1 ? "{n} minute ago" : "{n} minutes ago";
        return translate(key, fallback).replace("{n}", diffMin);
    }

    const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(date);

    // Past the 1-hour mark we show a clock time instead of running count —
    // but a bare clock time is ambiguous once the update isn't from today
    // anymore (visitor's own calendar day, not UTC — that's what "today"
    // means to them). In that case tack on the date too.
    const isSameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate();

    if (isSameDay) {
        return translate("pricing.updatedAt", "updated at {time}").replace("{time}", time);
    }

    const dateStr = new Intl.DateTimeFormat(currentLang === "pl" ? "pl-PL" : "en-GB", {
        day: "numeric",
        month: "short",
    }).format(date);
    return translate("pricing.updatedAtWithDate", "updated {date} at {time}")
        .replace("{date}", dateStr)
        .replace("{time}", time);
}

function refreshPricingUpdatedText() {
    if (!pricingUpdatedEl) return;
    pricingUpdatedEl.textContent = formatPricingUpdated(pricingUpdatedAt);
}

function applyCurrency(code) {
    currentCurrency = code;

    if (currencyCurrent) currencyCurrent.textContent = code;
    if (currencyList) {
        currencyList.querySelectorAll("button").forEach((btn) => {
            btn.setAttribute("aria-selected", btn.dataset.currencyCode === code ? "true" : "false");
        });
    }

    const rate = pricingRates ? pricingRates[code] : code === "PLN" ? 1 : null;
    if (rate == null) return; // rates.json hasn't loaded yet — HTML's baked-in PLN values stay as-is

    priceRangeEls.forEach((el) => {
        const min = Math.round(Number(el.dataset.priceMin) * rate);
        const max = Math.round(Number(el.dataset.priceMax) * rate);
        // Thousands separator follows the UI language: 12,000 / 12 000
        const locale = currentLang === "pl" ? "pl-PL" : "en-GB";
        el.querySelector(".price-min").textContent = min.toLocaleString(locale);
        el.querySelector(".price-max").textContent = max.toLocaleString(locale);
        el.querySelector(".price-currency").textContent = CURRENCY_SYMBOLS[code] || code;
    });
}

// Builds the dropdown's option list from CURRENCY_LIST, using the current
// language's translated currency names — same "name (code)" shape as the
// version switcher's "1.2.1 (2026-10-23)" entries. Rebuilt on every
// language change (see the languagechange listener below) since the
// translated names themselves change.
function buildCurrencyMenu() {
    if (!currencyList) return;
    currencyList.innerHTML = "";

    CURRENCY_LIST.forEach(({ code, fallback }) => {
        const name = translate(`currency.${code}`, fallback);

        const li = document.createElement("li");
        li.dataset.searchText = `${code} ${name}`.toLowerCase();

        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "option");
        btn.dataset.currencyCode = code;
        btn.setAttribute("aria-selected", code === currentCurrency ? "true" : "false");
        btn.textContent = `${name} (${code})`;

        li.appendChild(btn);
        currencyList.appendChild(li);
    });
}

// Live-filters the dropdown's <li> items by code / name against the search
// box's current value, and shows/hides the "no matches" note — mirrors
// changelog.js's filterVersionList().
function filterCurrencyList(query) {
    if (!currencyList) return;
    const normalized = query.trim().toLowerCase();
    let visibleCount = 0;

    currencyList.querySelectorAll("li").forEach((li) => {
        const match = !normalized || li.dataset.searchText.includes(normalized);
        li.hidden = !match;
        if (match) visibleCount++;
    });

    if (currencySearchEmpty) currencySearchEmpty.hidden = visibleCount !== 0;
}

function updateCurrencySearchPlaceholder() {
    if (!currencySearch || typeof translate !== "function") return;
    currencySearch.placeholder = translate("pricing.currencySearchPlaceholder", "Search currencies");
}

async function loadPricingRates() {
    try {
        const res = await fetch("data/rates.json");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        pricingRates = data.rates;
        pricingUpdatedAt = new Date(data.updated);
    } catch (err) {
        // rates.json ships as part of the site's own files and is refreshed
        // hourly by GitHub Actions, so this should be near-impossible in
        // practice — but if it ever does happen, the page just keeps the
        // PLN values already baked into the HTML instead of throwing.
        console.warn("Failed to load currency rates:", err);
    }

    applyCurrency(currentCurrency);
    refreshPricingUpdatedText();
}

buildCurrencyMenu();
updateCurrencySearchPlaceholder();

currencyToggle?.addEventListener("click", () => {
    const expanded = currencyToggle.getAttribute("aria-expanded") === "true";
    const opening = !expanded;
    currencyToggle.setAttribute("aria-expanded", String(opening));
    if (currencyMenu) currencyMenu.hidden = !opening;
    if (opening && currencySearch) {
        currencySearch.value = "";
        filterCurrencyList("");
        currencySearch.focus();
    }
});

currencyList?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-currency-code]");
    if (!btn) return;
    applyCurrency(btn.dataset.currencyCode);
    if (currencyMenu) currencyMenu.hidden = true;
    currencyToggle?.setAttribute("aria-expanded", "false");
});

currencySearch?.addEventListener("input", () => {
    filterCurrencyList(currencySearch.value);
});

document.addEventListener("click", (event) => {
    if (!currencyMenu || currencyMenu.hidden) return;
    if (event.target.closest(".currency-switch")) return;
    currencyMenu.hidden = true;
    currencyToggle?.setAttribute("aria-expanded", "false");
});

document.addEventListener("languagechange", () => {
    refreshPricingUpdatedText(); // "minutes ago" text is language-dependent
    buildCurrencyMenu(); // currency names are translated too
    applyCurrency(currentCurrency); // number formatting is per-language
    updateCurrencySearchPlaceholder();
});

loadPricingRates();
// "moments ago" → "X minutes ago" → a fixed time all age with real time
// passing even if the visitor never touches anything else on the page.
setInterval(refreshPricingUpdatedText, 30 * 1000);

// ---------------------------------------------------------------------------
// Cosmic background — star field (3 parallax depth layers)
// ---------------------------------------------------------------------------
//
// Canvases are sized to the VIEWPORT, not the full page, and redrawn as the
// page scrolls (throttled via requestAnimationFrame) — not driven by a
// native CSS scroll-linked animation on a page-tall canvas. That native-CSS
// approach looked like the lighter option on paper (zero JS per frame
// browsers that support it, Chrome included), but turned out to be the
// actual cause of severe mobile Chrome stutter: a composited layer as
// tall as the entire page is expensive for the browser to manage during
// scroll regardless of how little (or how efficiently) is drawn onto it —
// confirmed by direct testing on a real device: shrinking the canvas to
// viewport height alone, with none of the drawing logic changed, fixed it.
// Both browsers now share this one JS-driven mechanism instead of branching.

const STAR_LAYERS = [
    {
        canvas: document.querySelector(".cosmic-stars--far"),
        twinkleCanvas: document.querySelector(".cosmic-stars-twinkle--far"),
        density: 150, // stars per 1,000,000 px^2 of page area
        radius: [0.5, 1.2],
        alpha: [0.25, 0.55],
        twinkleShare: 0.06,
        parallaxDamp: 0.85, // higher = feels farther away (moves less on scroll)
    },
    {
        canvas: document.querySelector(".cosmic-stars--mid"),
        twinkleCanvas: document.querySelector(".cosmic-stars-twinkle--mid"),
        density: 70,
        radius: [0.9, 1.8],
        alpha: [0.4, 0.75],
        twinkleShare: 0.12,
        parallaxDamp: 0.5,
    },
    {
        canvas: document.querySelector(".cosmic-stars--near"),
        twinkleCanvas: document.querySelector(".cosmic-stars-twinkle--near"),
        density: 22,
        radius: [1.1, 1.7],
        alpha: [0.6, 1],
        twinkleShare: 0.2,
        parallaxDamp: 0.15,
    },
];

// Weighted star-color palette, roughly matching real stellar colour
// distribution as seen by eye (mostly white/blue-white, warmer tones rarer).
const STAR_COLORS = [
    { color: "255, 255, 255", weight: 45 }, // white
    { color: "205, 220, 255", weight: 30 }, // blue-white
    { color: "255, 244, 214", weight: 16 }, // warm white / pale yellow
    { color: "255, 210, 160", weight: 6 }, // pale orange
    { color: "255, 180, 160", weight: 3 }, // pale red
];
const STAR_COLOR_TOTAL = STAR_COLORS.reduce((sum, c) => sum + c.weight, 0);

function pickStarColor() {
    let roll = Math.random() * STAR_COLOR_TOTAL;
    for (const entry of STAR_COLORS) {
        roll -= entry.weight;
        if (roll <= 0) return entry.color;
    }
    return STAR_COLORS[0].color;
}

function pageHeight() {
    return Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight
    );
}

// Stars behind the 1120px text column are dimmed, so they don't fight with
// the copy. Outside the column (wide screens) they stay at full strength.
function columnDim(x, cssWidth) {
    const half = Math.min(cssWidth, 1120) / 2;
    const beyond = Math.abs(x - cssWidth / 2) - half;
    if (beyond <= 0) return 0.38;
    return Math.min(1, 0.38 + (beyond / 80) * 0.62);
}

function buildStars(layer, cssWidth, pageH) {
    const area = cssWidth * pageH;
    const count = Math.round((area / 1_000_000) * layer.density);
    const stars = [];

    for (let i = 0; i < count; i++) {
        // power-law skew: most stars small/dim, few large/bright — matches how
        // a real sky actually looks, not a flat random distribution
        const t = Math.pow(Math.random(), 2.2);
        const isTwinkle = Math.random() < layer.twinkleShare;

        const x = Math.random() * cssWidth;

        stars.push({
            x,
            y: Math.random() * pageH, // position is Page space, not viewport space
            r: layer.radius[0] + t * (layer.radius[1] - layer.radius[0]),
            baseAlpha:
                (layer.alpha[0] + t * (layer.alpha[1] - layer.alpha[0])) * columnDim(x, cssWidth),
            color: pickStarColor(),
            twinkle: isTwinkle,
            phase: Math.random() * Math.PI * 2,
            speed: 0.0006 + Math.random() * 0.0012,
        });
    }

    return stars;
}

// yOffset converts a star's page-space Y into this frame's on-screen Y —
// cssHeight here is the VIEWPORT height (see setupStarLayer), not the page
// height. A little slack beyond the edges so a star isn't abruptly clipped
// mid-circle right at the boundary.
function drawStars(ctx, cssWidth, cssHeight, stars, now, yOffset) {
    if (!ctx) return;

    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const EDGE_SLACK = 40;
    for (const star of stars) {
        const y = star.y - yOffset;
        if (y < -EDGE_SLACK || y > cssHeight + EDGE_SLACK) continue;

        let alpha = star.baseAlpha;
        if (star.twinkle) {
            alpha *= 0.55 + 0.45 * Math.sin(now * star.speed + star.phase);
        }
        alpha = Math.max(0, Math.min(1, alpha));

        ctx.beginPath();
        ctx.fillStyle = `rgba(${star.color}, ${alpha})`;
        ctx.arc(star.x, y, star.r, 0, Math.PI * 2);
        ctx.fill();
    }
}

function sizeCanvas(canvas, cssWidth, cssHeight, dpr) {
    if (!canvas) return null;
    canvas.width = cssWidth * dpr;
    canvas.height = cssHeight * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
}

// How far this layer's star field has scrolled past, in its own
// (parallax-damped) coordinate space — the amount by which a star's
// page-space Y needs to be shifted to land in the current viewport.
function layerShift(layer) {
    return window.scrollY * (1 - layer.parallaxDamp);
}

function redrawStarLayer(layer, now) {
    const shift = layerShift(layer);
    drawStars(layer.ctx, layer.cssWidth, layer.viewportHeight, layer.staticStars, now, shift);
    drawStars(layer.twinkleCtx, layer.cssWidth, layer.viewportHeight, layer.twinkleStars, now, shift);
}

// Extra padding added to each canvas's height on top of the current
// viewport — a mobile browser's address bar hiding/showing as you scroll
// changes window.innerHeight on practically every scroll direction change,
// and without this buffer that was forcing a full canvas resize (and with
// it, a visible redraw) every single time, 150px covers the typical mobile
// toolbar height with room to spare, so ordinary toolbar toggling now needs
// no resize at all — only a genuinely different viewport (real resize,
// orientation change) does.
const TOOLBAR_BUFFER = 150;

function setupStarLayer(layer) {
    if (!layer.canvas) return;

    // Capped the same way the WebGL canvases (cosmic-webgl.js, shark-logo.js)
    // already cap theirs.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = window.innerWidth;
    const pageH = pageHeight();
    const viewportHeight = window.innerHeight + TOOLBAR_BUFFER;

    layer.cssWidth = cssWidth;
    layer.viewportHeight = viewportHeight;

    const allStars = buildStars(layer, cssWidth, pageH);
    // split once here so the recurring twinkle redraw never has to touch (or
    // even iterate past) the static majority of stars
    layer.staticStars = allStars.filter((s) => !s.twinkle);
    layer.twinkleStars = allStars.filter((s) => s.twinkle);

    // Canvases are sized to the viewport, not the page — see the comment at
    // the top of this section.
    layer.ctx = sizeCanvas(layer.canvas, cssWidth, viewportHeight, dpr);
    layer.twinkleCtx = sizeCanvas(layer.twinkleCanvas, cssWidth, viewportHeight, dpr);

    redrawStarLayer(layer, performance.now());
}

function regenerateAllStars() {
    STAR_LAYERS.forEach(setupStarLayer);
}

if (STAR_LAYERS.some((layer) => layer.canvas)) {
    regenerateAllStars();

    // One rAF loop redraws whichever layers need it: on every scroll change
    // (position moved), and at least every ~120ms regardless (so twinkle
    // alpha keeps animating even while standing still).
    let lastScrollY = window.scrollY;
    let lastRedrawAt = 0;

    const MIN_SCROLL_REDRAW_INTERVAL = 16; // caps scroll-driven redraw at ~60/sec, even on 120Hz+ displays

    function frameLoop(now) {
        const scrolled = window.scrollY !== lastScrollY;
        const readyForScroll = now - lastRedrawAt >= MIN_SCROLL_REDRAW_INTERVAL;
        const dueForTwinkle = now - lastRedrawAt >= 120;
        if (scrolled && readyForScroll || dueForTwinkle) {
            lastScrollY = window.scrollY;
            lastRedrawAt = now;
            STAR_LAYERS.forEach((layer) => redrawStarLayer(layer, now));
        }
        requestAnimationFrame(frameLoop);
    }
    requestAnimationFrame(frameLoop);

    // Resize only triggers a full regenerate (new star layout, new canvas
    // size) when something actually changed beyoond the toolbar buffer above
    // — a real width change, or a height change bigger than what that
    // buffer absorbs. Ordinary mobile address-bar toggling no longer does
    // anything here at all.
    let starResizeTimer = null;
    window.addEventListener("resize", () => {
        clearTimeout(starResizeTimer);
        starResizeTimer = setTimeout(() => {
            const needsRegenerate = STAR_LAYERS.some(
                (layer) =>
                    layer.canvas &&
                    (window.innerWidth !== layer.cssWidth ||
                        window.innerHeight > layer.viewportHeight)
            );
            if (needsRegenerate) regenerateAllStars();
        }, 250);
    });

    // fonts/images finishing loading can change the page's final height —
    // regenerate once more once everything has settled
    window.addEventListener("load", regenerateAllStars);
}

/* ---------- Business card modal: assembly animation + PNG export ---------- */

const cardModal = document.getElementById("cardModal");
const bizCard = document.getElementById("bizCard");
const downloadCardBtn = document.getElementById("downloadCardBtn");

// Longest per-piece transition-delay (0.6s, on .biz-card__tags in style.css)
// plus that piece's own transition-duration (0.7s), plus a small margin —
// this is when the LAST piece has finished landing, so it's the right
// moment to reveal Download. Kept as one constant instead of listening for
// transitionend so it doesn't depend on which piece happens to finish last.
const CARD_ASSEMBLY_DONE_MS = 600 + 700 + 100;

let cardOpener = null; // focus goes back here when the modal closes

function openCardModal(event) {
    if (!cardModal || !bizCard) return;
    cardOpener = event?.currentTarget || null;
    cardModal.hidden = false;
    cardModal.querySelector(".card-modal__close")?.focus();
    bizCard.classList.remove("is-assembling");
    downloadCardBtn?.classList.remove("visible");

    // Force a reflow so the browser commits the "not assembling" (start)
    // state before we add the class that transitions away from it — without
    // this the two class changes can get batched into one style recalc and
    // the pieces would just appear already-assembled, no animation at all.
    void bizCard.offsetWidth;

    requestAnimationFrame(() => {
        bizCard.classList.add("is-assembling");
    });

    setTimeout(() => {
        downloadCardBtn?.classList.add("visible");
    }, CARD_ASSEMBLY_DONE_MS);
}

function closeCardModal() {
    if (!cardModal) return;
    cardModal.hidden = true;
    bizCard?.classList.remove("is-assembling");
    downloadCardBtn?.classList.remove("visible");
    // Opened from a project card that has closed since? Go back to its planet.
    const planet = document.querySelector(`.planet[aria-controls="${cardOpener?.closest(".project")?.id}"]`);
    (planet || cardOpener)?.focus({ preventScroll: true });
    cardOpener = null;
}

// Two triggers: the project tile and the button in Contact
document.querySelectorAll("[data-open-card]").forEach((btn) => {
    btn.addEventListener("click", openCardModal);
});
cardModal?.querySelectorAll("[data-card-close]").forEach((el) => {
    el.addEventListener("click", closeCardModal);
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && cardModal && !cardModal.hidden) closeCardModal();
});

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

// Draws the exportable PNG frm scratch on a plain <canvas> — the DOM/CSS
// card above is what plays the assembly animation, this is a separate,
// simpler renderer whose only job is producing a clean static image at real
// business-card proportions (1050x600 = 3,5"x2" @300dpi). Text content is
// read live from the DOM card's own elements rather than duplicated here,
// so it automatically follows the current language and can't drift our of
// sync with what's actually on screen.
async function renderCardToCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = 1050;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");

    // Same reasoning as the fonts.ready hooks elsewhere: draw text only
    // once the real webfonts are ready, or Archivo would silently
    // fall back to a system font in the exported image.
    if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
    }

    // Flat navy + gold edge, same look as .biz-card in style.css
    roundRectPath(ctx, 0, 0, canvas.width, canvas.height, 20);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#12225c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f3cb34";
    ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
    ctx.restore();

    try {
        const logo = await loadImage("icons/icon-512.png");
        ctx.save();
        roundRectPath(ctx, 48, 48, 120, 120, 14);
        ctx.clip();
        ctx.drawImage(logo, 48, 48, 120, 120);
        ctx.restore();
    } catch (err) {
        console.warn("Business card: logo failed to load, skipping it in the PNG:", err);
    }

    const fullName = bizCard.querySelector(".biz-card__fullname")?.textContent || "";
    const handle = bizCard.querySelector(".biz-card__handle")?.textContent || "";

    ctx.textAlign = "right";
    ctx.fillStyle = "#f3cb34";
    ctx.font = "800 expanded 46px Archivo, sans-serif";
    ctx.fillText(fullName, canvas.width - 48, 100);

    ctx.fillStyle = "#dfe5f5";
    ctx.font = "400 28px Archivo, sans-serif";
    ctx.fillText(handle, canvas.width - 48, 142);

    const contactLines = Array.from(bizCard.querySelectorAll(".biz-card__contact span")).map(
        (el) => el.textContent
    );
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 28px Archivo, sans-serif";
    contactLines.forEach((line, i) => {
        ctx.fillText(line, 48, 350 + i * 40);
    });

    const tags = Array.from(bizCard.querySelectorAll(".biz-card__tags li")).map(
        (el) => el.textContent
    );
    ctx.fillStyle = "#b9c4e6";
    ctx.font = "400 22px Archivo, sans-serif";
    let tagX = 48;
    tags.forEach((tag) => {
        ctx.fillText(tag, tagX, canvas.height - 52);
        tagX += ctx.measureText(tag).width + 32;
    });

    return canvas;
}

downloadCardBtn?.addEventListener("click", async () => {
    downloadCardBtn.disabled = true;
    try {
        const canvas = await renderCardToCanvas();
        canvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "andrzej-kaminski-business-card.png";
            a.click();
            URL.revokeObjectURL(url);
        }, "image/png");
    } catch (err) {
        console.warn("Business card: PNG export failed", err);
    } finally {
        downloadCardBtn.disabled = false;
    }
});

// ---------------------------------------------------------------------------
// Footer version — auto-derived from data/changelogs/site.json's highest
// version, so it never has to be bumped by hand across every page again.
// Shared with changelog.js (loaded after this file) instead of duplicated —
// same reasoning as translate()/setLanguage() already being shared.
// ---------------------------------------------------------------------------

// Compares two "x.y.z"-style version strings numerically, part by part —
// safer than a plain string sort, which would put "1.10.0" before "1.9.0"
// (string comparison on "10" vs "9").
function compareVersions(a, b) {
    const partsA = String(a).split(".").map(Number);
    const partsB = String(b).split(".").map(Number);
    const len = Math.max(partsA.length, partsB.length);
    for (let i = 0; i < len; i++) {
        const diff = (partsA[i] || 0) - (partsB[i] || 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

const footerVersionEls = document.querySelectorAll(".footer-version");

async function updateFooterVersion() {
    if (!footerVersionEls.length) return;
    try {
        const res = await fetch("data/changelogs/site.json");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const versions = Array.isArray(data.versions) ? data.versions : [];
        if (!versions.length) return;

        const highest = versions.reduce((best, v) =>
            compareVersions(v.version, best.version) > 0 ? v : best
        );
        footerVersionEls.forEach((el) => {
            el.textContent = `v${highest.version}`;
        });
    } catch (err) {
        // site.json ships as part of the site's own files, so this should be
        // near-impossible in practice — but if it ever does fail, the footer
        // just keeps its "v—" placeholder instead of showing a stale number.
        console.warn("Failed to load site version:", err);
    }
}

updateFooterVersion();

(function () {
    const header = document.querySelector('header');
    if (!header) return;

    const setHeaderHeightVar = () => {
        document.documentElement.style.setProperty('--header-height', `${header.offsetHeight}px`);
    };

    setHeaderHeightVar();

    if (window.ResizeObserver) {
        new ResizeObserver(setHeaderHeightVar).observe(header);
    } else {
        window.addEventListener('resize', setHeaderHeightVar);
    }
})();

// Header: the shark swims along the bottom edge as the page scrolls, and the
// link of the section you're in gets marked.
(function () {
    const swim = document.getElementById("swim");
    if (!swim) return;

    const links = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
    const targets = links.map((a) => document.querySelector(a.getAttribute("href")));
    let queued = false;

    function update() {
        queued = false;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const progress = max > 0 ? Math.min(1, window.scrollY / max) : 0;
        swim.style.setProperty("--p", progress.toFixed(4));

        const line = window.innerHeight * 0.4;
        let active = -1;
        targets.forEach((el, i) => {
            if (el && el.getBoundingClientRect().top <= line) active = i;
        });
        if (progress > 0.995) active = links.length - 1;
        links.forEach((a, i) => {
            if (i === active) a.setAttribute("aria-current", "true");
            else a.removeAttribute("aria-current");
        });
    }

    function queue() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(update);
    }

    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    update();
})();

// Project previews: a clock bouncing around a small screen, DVD-logo style.
// Runs only while the preview is on screen; with prefers-reduced-motion the
// clock just stays in the middle.
(function () {
    const screens = document.querySelectorAll("[data-bounce]");
    if (!screens.length) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const COLORS = ["#f3cb34", "#63b0ea", "#ff9b45", "#8fc46a", "#eef0f5"];

    screens.forEach((screen, n) => {
        const clock = screen.querySelector(".screen__clock");
        if (!clock) return;

        const tick = () => {
            clock.textContent = new Intl.DateTimeFormat("en-GB", {
                hour: "2-digit",
                minute: "2-digit",
            }).format(new Date());
        };
        tick();
        setInterval(tick, 1000);

        if (reduced) return;

        let x = 12 + n * 30;
        let y = 10 + n * 40;
        let vx = 42; // px per second
        let vy = 31;
        let color = 0;
        let last = 0;
        let raf = null;

        function frame(now) {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const maxX = screen.clientWidth - clock.offsetWidth;
            const maxY = screen.clientHeight - clock.offsetHeight;
            x += vx * dt;
            y += vy * dt;
            let hit = false;
            if (x <= 0 || x >= maxX) {
                vx = x <= 0 ? Math.abs(vx) : -Math.abs(vx);
                x = Math.max(0, Math.min(maxX, x));
                hit = true;
            }
            if (y <= 0 || y >= maxY) {
                vy = y <= 0 ? Math.abs(vy) : -Math.abs(vy);
                y = Math.max(0, Math.min(maxY, y));
                hit = true;
            }
            if (hit) {
                color = (color + 1) % COLORS.length;
                clock.style.color = COLORS[color];
            }
            clock.style.transform = `translate(${x}px, ${y}px)`;
        }

        screen.classList.add("is-live");
        new IntersectionObserver((entries) => {
            const visible = entries[entries.length - 1].isIntersecting;
            if (visible && raf === null) {
                last = performance.now();
                raf = requestAnimationFrame(frame);
            } else if (!visible && raf !== null) {
                cancelAnimationFrame(raf);
                raf = null;
            }
        }).observe(screen);
    });
})();
