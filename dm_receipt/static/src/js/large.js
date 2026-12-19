import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { INDONESIAN, valueConfig, settingsBigSince, settingsSmallSince } from "@dm_receipt/settings/schema";
import { formatDay } from "@dm_receipt/js/money";
import { toPayload, compose, sizeLogoInch } from "@dm_receipt/large/render";
import { existsPayable, dataBig, markupBig } from "@dm_receipt/large/data";
import { capabilities, forgetCapability } from "@dm_receipt/js/capability";
import { logoReceiptBig, loadImage } from "@dm_receipt/js/logo";
// Imported so this file loads after text.js: a large-receipt POS falls back to the small receipt only on failure.
import { TEXT_READY, logPrintout } from "@dm_receipt/js/text";
import { MESSAGE_RECEIPT_BIG_DOUBLE, giveKnowDouble } from "@dm_receipt/js/duplicate";

// Large dot matrix receipt (per POS, x_dm_receipt_big), laid out like the dot matrix invoice by large/render.js
// and sent to DmPOS /dmpos/dotmatrix at the "ePos Printer" address. On failure the small receipt prints, so a
// sale is never held up. Never send a cash drawer command to the dot matrix path: on ESC/P printers such as the
// LX-310 that code means another command and prints junk; Odoo still opens the drawer through the ePOS path.

void TEXT_READY;
export const LIMIT_SEND_MS = 15000;
export const LIMIT_INFO_MS = 2500;

export function selectedReceiptBig(pos) {
    return Boolean(valueConfig(pos && pos.config, "x_dm_receipt_big"));
}

export function receiptBigActive(pos) {
    try {
        return selectedReceiptBig(pos) && Boolean(addressBridge(pos));
    } catch {
        return false;
    }
}

function addressBridge(pos) {
    return ((pos.config && pos.config.epson_printer_ip) || "").trim();
}

// Server and DmPOS
function usingLimit(promise, ms) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms);
    })]).finally(() => clearTimeout(timer));
}

const ormSince = (pos) => (pos.data && pos.data.orm) || (pos.env && pos.env.services && pos.env.services.orm);

/** Due date and payment terms of a credit order's invoice; null when slow or failing (line not printed). */
export async function takeInfoPayable(pos, order, limitMs = LIMIT_INFO_MS) {
    if (!existsPayable(order) || !Number.isInteger(order.id)) return null;
    const orm = ormSince(pos);
    if (!orm) return null;
    try {
        return await usingLimit((async () => {
            const [o] = await orm.read("pos.order", [order.id], ["account_move"]);
            const inv = o && Array.isArray(o.account_move) ? o.account_move[0] : 0;
            if (!inv) return null;
            const [m] = await orm.read("account.move", [inv], ["invoice_date_due", "invoice_payment_term_id"]);
            const due = m && m.invoice_date_due ? String(m.invoice_date_due).slice(0, 10).split("-") : null;
            return due && due.length === 3 ? {
                dueDate: formatDay(new Date(Number(due[0]), Number(due[1]) - 1, Number(due[2]))),
                terms: Array.isArray(m.invoice_payment_term_id) ? String(m.invoice_payment_term_id[1] || "") : "",
            } : null;
        })(), limitMs);
    } catch (err) {
        console.warn("[dm_receipt] Due date unreadable, the Due Date line is not printed:", err);
        return null;
    }
}

// The POS loads no unit words of its currency; they do not change while the POS is open.
const CACHE_LABEL = new Map();

/** {unit, subunit} of the order's currency for the amount in words (English words get the English labels);
 *  null when slow or failing (the ISO code is printed instead). */
export async function takeLabelsCurrency(pos, order, limitMs = LIMIT_INFO_MS) {
    const currency = order.currency;
    const id = currency && currency.id;
    if (!Number.isInteger(id)) return null;
    if (CACHE_LABEL.has(id)) return CACHE_LABEL.get(id);
    const orm = ormSince(pos);
    if (!orm) return null;
    try {
        const [c] = await usingLimit(orm.read("res.currency", [id], ["currency_unit_label", "currency_subunit_label"],
            INDONESIAN ? {} : { context: { lang: "en_US" } }), limitMs);
        const labels = c ? { unit: c.currency_unit_label || "", subunit: c.currency_subunit_label || "" } : null;
        CACHE_LABEL.set(id, labels);
        return labels;
    } catch (err) {
        console.warn("[dm_receipt] Currency unit words unreadable, the amount in words uses the currency code:", err);
        return null;
    }
}

function urlDotMatrix(pos) {
    return `${window.location.protocol}//${addressBridge(pos)}/dmpos/dotmatrix`;
}

/** backup: payload without a logo, sent when DmPOS answers 400 (DmPOS or printer changed since it was asked). */
export async function sendDotMatrix(pos, payload, fetchFn = fetch, backup = null) {
    const url = urlDotMatrix(pos);
    const send = async (content) => {
        const control = new AbortController();
        const timer = setTimeout(() => control.abort(), LIMIT_SEND_MS);
        try {
            return await fetchFn(url, {
                method: "POST",
                headers: { "Content-Type": "text/plain" },   // simple request: no CORS preflight (same as text.js)
                body: JSON.stringify(content),
                signal: control.signal,
            });
        } catch {
            throw new Error(_t("DmPOS cannot be reached"));
        } finally {
            clearTimeout(timer);
        }
    };
    let resp = await send(payload);
    if (backup && resp.status === 400) {
        forgetCapability(url);
        resp = await send(backup);
    }
    if (resp.status === 403) throw new Error(_t("DmPOS refused this Odoo address (Odoo & Security tab)"));
    let reply = {};
    try {
        reply = await resp.json();
    } catch {
        // handled below
    }
    if (!resp.ok || !reply.success) throw new Error(reply.error || `HTTP ${resp.status}`);
    return reply;
}

/** {result, image} when DmPOS can print a logo and it fits the letterhead; any error means no logo (null). */
async function composeUsingLogo(pos, markup, src, style, parse, fetchFn) {
    try {
        const capable = await capabilities(urlDotMatrix(pos), { dmpos_dotmatrix: 2 }, fetchFn);
        if (!capable || !capable.logo_big) return null;
        const img = await loadImage(src);
        const result = compose(markup, parse, { logo: { ratio: img.naturalWidth / img.naturalHeight } });
        if (!result.logo) return null;
        const size = sizeLogoInch(result);
        return { result, image: logoReceiptBig(img, size.width, size.height, style) };
    } catch (err) {
        console.warn("[dm_receipt] Large receipt logo could not be prepared, printed without logo:", err);
        return null;
    }
}

export async function printoutBig(pos, order, parse = (s) => new DOMParser().parseFromString(s, "application/xml"),
                                 fetchFn = fetch) {
    const sb = settingsBigSince(pos.config);
    const [info, labels] = await Promise.all([
        takeInfoPayable(pos, order),
        sb.v.inWords ? takeLabelsCurrency(pos, order) : null,
    ]);
    const d = dataBig(order, pos, info, sb, settingsSmallSince(pos.config), labels);
    const markup = markupBig(d);
    const withoutLogo = toPayload(compose(markup, parse));
    const logo = d.logo ? await composeUsingLogo(pos, markup, d.logo, d.settings.v.logo_style, parse, fetchFn) : null;
    return logo ? await sendDotMatrix(pos, toPayload(logo.result, logo.image), fetchFn, withoutLogo)
        : await sendDotMatrix(pos, withoutLogo, fetchFn);
}

function takeOrder(pos, option) {
    if (option && option.order) return option.order;
    if (typeof pos.getOrder === "function") return pos.getOrder();
    if (typeof pos.get_order === "function") return pos.get_order();
    return null;
}

function giveKnow(pos, message) {
    try {
        const n = pos.notification || (pos.env && pos.env.services && pos.env.services.notification);
        if (n && typeof n.add === "function") n.add(message, { type: "danger", sticky: true, title: _t("Large receipt") });
    } catch {
        // the notice is only an extra
    }
}

// Patches PosStore.printReceipt: sends the large receipt first, falling back to the small receipt.
patch(PosStore.prototype, {
    async printReceipt(...args) {
        const option = args[0] && typeof args[0] === "object" ? args[0] : {};
        if (!option.basic && selectedReceiptBig(this) && !addressBridge(this)) {
            giveKnow(this, _t('The "ePos Printer" field of this POS is empty, the large receipt cannot be sent to DmPOS. ' +
                              "The receipt is printed in the small format."));
        }
        if (!option.basic && receiptBigActive(this)) {
            const order = takeOrder(this, option);
            if (order) {
                let reply = null;
                try {
                    reply = await printoutBig(this, order);
                } catch (err) {
                    console.error("[dm_receipt] Large receipt failed, using the small receipt:", err);
                    giveKnow(this, _t("The large receipt could not be printed (%s). " +
                                      "The receipt is printed in the small format.", err.message || err));
                }
                if (reply && reply.double) {
                    giveKnowDouble(this, _t(MESSAGE_RECEIPT_BIG_DOUBLE));
                    return false;
                }
                if (reply) {
                    await logPrintout(this, order, option);
                    return true;
                }
            }
        }
        return super.printReceipt(...args);
    },
});
