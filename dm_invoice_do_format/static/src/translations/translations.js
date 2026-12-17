// Loads this module's translated texts (i18n/<lang>.po) before the screen is drawn. Odoo 19 sends the browser only
// the JavaScript translations of modules loaded from Python (ir.http._get_web_translations_modules), never those of
// an imported module; the same address returns them when the module is named.
import { browser } from "@web/core/browser/browser";
import { translatedTerms } from "@web/core/l10n/translation";
import { jsToPyLocale } from "@web/core/l10n/utils";
import { registry } from "@web/core/registry";
import { user } from "@web/core/user";

const MODULE = "dm_invoice_do_format";
const LANGUAGES = ["id"]; // one per i18n/<language>.po; users of other languages make no request
const TIMEOUT_MS = 5000; // start-up waits for this request
const cacheKey = (lang) => `${MODULE}.translations.${lang}`;

async function fetchTerms(lang) {
    const controller = new AbortController();
    const timer = browser.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const query = new URLSearchParams({ mods: MODULE, lang });
        const response = await browser.fetch(`/web/webclient/translations?${query}`, {
            cache: "no-store",
            signal: controller.signal,
        });
        if (!response.ok) {
            return null;
        }
        const messages = (await response.json()).modules?.[MODULE]?.messages || [];
        return Object.fromEntries(messages.map((message) => [message.id, message.string]));
    } finally {
        browser.clearTimeout(timer);
    }
}

// A service: Odoo starts every service before it draws the screen, so the texts are ready for the first template.
// Never fails: without translations the texts are shown in English.
export const translationsService = {
    async start() {
        const lang = jsToPyLocale(user.lang || document.documentElement.getAttribute("lang"));
        if (!LANGUAGES.some((code) => lang === code || lang.startsWith(`${code}_`))) {
            return;
        }
        let terms = null;
        try {
            terms = await fetchTerms(lang);
            if (terms) {
                browser.localStorage.setItem(cacheKey(lang), JSON.stringify(terms));
            }
        } catch {
            // offline or too slow: the copy of the last successful load is used below
        }
        if (!terms) {
            try {
                terms = JSON.parse(browser.localStorage.getItem(cacheKey(lang)) || "null");
            } catch {
                terms = null;
            }
        }
        if (terms && Object.keys(terms).length) {
            translatedTerms[MODULE] = terms;
        }
    },
};

registry.category("services").add("dm_invoice_do_format.translations", translationsService);
