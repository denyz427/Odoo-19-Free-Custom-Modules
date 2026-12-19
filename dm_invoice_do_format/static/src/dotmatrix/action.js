/** @odoo-module **/
/**
 * Client action dm_dotmatrix (dot-matrix print and preview buttons) and a report handler for the gear-menu dot-matrix
 * reports. Odoo renders views/dotmatrix_*.xml at /report/text, render.js composes the pages, and DmPOS only passes them
 * to the printer. The logo is used only if DmPOS reports logo_big; any logo problem prints without it. Only reads data.
 */
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { Dialog } from "@web/core/dialog/dialog";
import { Component, xml } from "@odoo/owl";
import { compose, toPayload, sizeLogoInch } from "@dm_invoice_do_format/dotmatrix/render";
import { bilevelPil, lanczosPil, handleLogo } from "@dm_invoice_do_format/dotmatrix/logo_style";
import {
    addressDmPOS, capabilities, forgetAddress, forgetCapability, postDmPOS,
} from "@dm_invoice_do_format/dmpos";

export const REPORT = {
    "account.move": "dm_invoice_do_format.dm_invoice",
    "stock.picking": "dm_invoice_do_format.dm_dispatch_slip",
    "sale.order": "dm_invoice_do_format.dm_quotation",
    "purchase.order": "dm_invoice_do_format.dm_purchase_po",
};
const LANE = "/dmpos/dotmatrix";
const LIMIT_TIME_MS = 60000;
const LIMIT_ASK_MS = 1500;
const TITLE = "Dot Matrix";
// The grayscale image of the logo box is sent at 240 dots per inch; DmPOS scales it to its printer dots (9-pin: 120 x 72
// dots per inch). The outline is made ±2 of those printer dots wide so it does not break.
const LOGO_DPI = 240;
const DOT = { x: LOGO_DPI / 120, y: LOGO_DPI / 72 };
const STYLE = ["original", "stroke"];

export class PreviewDotMatrix extends Component {
    static template = xml`
        <Dialog title="props.title" size="'xl'">
            <p class="text-muted small mb-2" t-esc="props.info"/>
            <t t-foreach="props.page" t-as="pg" t-key="pg_index">
                <div class="text-muted small mt-2" t-esc="labelPage(pg_index + 1, props.page.length)"/>
                <div style="font-family: 'Courier New', Courier, monospace; font-size: 12px; line-height: 1.25; border: 1px dashed #999; padding: 8px; overflow-x: auto;">
                    <div style="width: max-content; position: relative;">
                        <img t-if="props.logo" t-att-src="props.logo.src" alt="Logo"
                             t-attf-style="position: absolute; image-rendering: pixelated; left: {{ props.logo.column }}ch; top: {{ props.logo.line * 1.25 }}em; width: {{ props.logo.width }}ch; height: {{ props.logo.height * 1.25 }}em;"/>
                        <div t-foreach="pg" t-as="line" t-key="line_index" style="white-space: pre; min-height: 1.25em;"><t t-foreach="line" t-as="seg" t-key="seg_index"><b t-if="seg[1]" t-esc="seg[0]"/><span t-else="" t-esc="seg[0]"/></t></div>
                    </div>
                </div>
            </t>
        </Dialog>`;
    static components = { Dialog };
    static props = ["title", "info", "page", "logo?", "close"];

    labelPage(page, total) {
        return _t("Page %(page)s of %(total)s", { page, total });
    }
}

function concise(text) {
    // A separate document from DOMParser is inert: scripts / onerror in the response text do not run, images are not loaded
    // (innerHTML on a normal div still runs an image's onerror even if the div is not attached).
    const content = new DOMParser().parseFromString(String(text ?? ""), "text/html").body;
    return (content?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
}

// Report variants chosen by params.without_pay / params.without_price
export const REPORT_WITHOUT_PAY = "dm_invoice_do_format.dm_invoice_without_pay";
export const REPORT_WITHOUT_PRICE = "dm_invoice_do_format.dm_quotation_without_price";
// Reports that may be requested directly through params.report (gear menu, handler below)
const REPORT_LEGIT = new Set([
    ...Object.values(REPORT), REPORT_WITHOUT_PAY, REPORT_WITHOUT_PRICE,
    "dm_invoice_do_format.dm_offer_without_price",
    "dm_invoice_do_format.dm_bill", "dm_invoice_do_format.dm_bill_without_pay",
    "dm_invoice_do_format.dm_bill_preview", "dm_invoice_do_format.dm_bill_preview_without_pay",
    "dm_invoice_do_format.dm_purchase_rfq", "dm_invoice_do_format.dm_purchase_preview",
]);

async function takeMarkup(model, id, params) {
    const report = REPORT_LEGIT.has(params.report) ? params.report
        : params.without_pay && model === "account.move" ? REPORT_WITHOUT_PAY
        : params.without_price && model === "sale.order" ? REPORT_WITHOUT_PRICE : REPORT[model];
    const resp = await fetch(`/report/text/${report}/${id}`, { credentials: "same-origin" });
    const text = await resp.text();
    if (!resp.ok) {
        let message = text;
        try {
            const j = JSON.parse(text);
            message = (j.data && j.data.message) || j.message || text;
        } catch {
            // not JSON: HTML error page
        }
        throw new Error(concise(message) || `HTTP ${resp.status}`);
    }
    return text;
}

const parse = (s) => new DOMParser().parseFromString(s, "application/xml");

/** <logo data style> -> {img, style} or null. Only data: image URLs load, never an address; an unknown style = original. */
async function loadLogo(markup) {
    const el = parse(markup).getElementsByTagName("logo")[0];
    const src = el?.getAttribute("data") || "";
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(src)) {
        return null;
    }
    const img = new Image();
    img.src = src;
    await img.decode();
    const style = STYLE.includes(el.getAttribute("style")) ? el.getAttribute("style") : "original";
    return img.naturalWidth && img.naturalHeight ? { img, style } : null;
}

/** Bytes -> base64, in chunks so fromCharCode does not get too many arguments. */
function toBase64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
        s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(s);
}

/**
 * Grayscale logo box (inches, at LOGO_DPI): logo scaled whole, left aligned, vertically centred, on white. Outline gets an
 * empty edge of ±1 printer dot so lines touching the box are not cut (same as dm_receipt js/logo.js). The preview is the
 * exact 9-pin dots DmPOS prints (ribbon_logo: Pillow LANCZOS then convert("1")).
 */
function imageLogo(img, widthIn, heightIn, style, box) {
    const w = Math.max(1, Math.round(widthIn * LOGO_DPI));
    const h = Math.max(1, Math.round(heightIn * LOGO_DPI));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    let mx = style === "stroke" ? Math.ceil(DOT.x) : 0;
    let my = style === "stroke" ? Math.ceil(DOT.y) : 0;
    if (w - 2 * mx < 2 || h - 2 * my < 2) {
        mx = my = 0;
    }
    const scale = Math.min((w - 2 * mx) / img.naturalWidth, (h - 2 * my) / img.naturalHeight);
    const dh = img.naturalHeight * scale;
    g.drawImage(img, mx, (h - dh) / 2, img.naturalWidth * scale, dh);
    const gray = handleLogo(g.getImageData(0, 0, w, h).data, w, h, style, DOT);
    const pw = box.width * box.dotLetter;
    const ph = box.height * box.dotLine;
    const bit = bilevelPil(lanczosPil(gray, w, h, pw, ph), pw, ph);
    const small = document.createElement("canvas");
    small.width = pw;
    small.height = ph;
    const k = small.getContext("2d");
    const dot = k.createImageData(pw, ph);
    for (let i = 0, p = 0; i < bit.length; i++, p += 4) {
        dot.data[p] = dot.data[p + 1] = dot.data[p + 2] = bit[i] ? 0 : 255;
        dot.data[p + 3] = 255;
    }
    k.putImageData(dot, 0, 0);
    return { w, h, gray: toBase64(gray), preview: small.toDataURL("image/png") };
}

/** Layout with the logo when DmPOS can print it and it fits; otherwise, or on any error, null (no logo). */
async function composeUsingLogo(markup, address) {
    if (!markup.includes("<logo")) {
        return null;
    }
    try {
        const capable = await capabilities(address, LANE, { dmpos_dotmatrix: 2 }, LIMIT_ASK_MS);
        if (!capable || !capable.logo_big) {
            return null;
        }
        const logo = await loadLogo(markup);
        if (!logo) {
            return null;
        }
        const { img, style } = logo;
        const result = compose(markup, parse, { logo: { ratio: img.naturalWidth / img.naturalHeight } });
        if (!result.logo) {
            return null;
        }
        const size = sizeLogoInch(result);
        // DmPOS ribbon_logo (9-pin printer): round(120 / cpi) dots per character, 72 / lpi dots per line
        const box = { ...result.logo, dotLetter: Math.round(120 / Number(result.settings.cpi)),
                        dotLine: Math.round(72 / Number(result.settings.lpi)) };
        return { result, image: imageLogo(img, size.width, size.height, style, box) };
    } catch {
        return null;
    }
}

async function send(address, payload) {
    return postDmPOS(address, LANE, JSON.stringify(payload), { limitMs: LIMIT_TIME_MS });
}

export async function actionDotMatrix(env, action) {
    const notif = env.services.notification;
    const ctx = action.context || {};
    const params = action.params || {};
    const model = ctx.active_model;
    const id = ctx.active_id;
    const mode = params.mode === "preview" ? "preview" : "print";
    const failed = (message) => notif.add(message, { type: "danger", sticky: true, title: TITLE });

    if (!id || !(model in REPORT)) {
        notif.add(_t("Open an invoice, delivery, quotation or purchase document first."), { type: "warning", title: TITLE });
        return;
    }
    const promiseAddress = addressDmPOS(env).catch((e) => e);     // at the same time as the layout from Odoo
    let markup;
    let result;
    try {
        markup = await takeMarkup(model, id, params);
        result = compose(markup, parse);
    } catch (e) {
        failed(_t("The dot-matrix layout could not be composed: %s", e.message || e));
        return;
    }
    const address = await promiseAddress;                           // Error: invalid DmPOS Address
    const logo = address instanceof Error ? null : await composeUsingLogo(markup, address);
    const show = logo ? logo.result : result;
    const st = show.settings;
    if (mode === "preview") {
        env.services.dialog.add(PreviewDotMatrix, {
            title: _t("Dot matrix preview %s", show.number),
            info: _t("%s characters per line (%s cpi), %s lines per sheet " +
                     "(%s lpi), %s pages. The printer's characters look different, " +
                     "but the arrangement of characters and lines is exactly the same.",
                     st.column, st.cpi, st.linePage, st.lpi, show.page.length) +
                  (logo ? _t(" Logo: 9-pin printer dots as DmPOS prints them.") : ""),
            page: show.page,
            ...(logo ? { logo: { ...logo.result.logo, src: logo.image.preview } } : {}),
        });
        return;
    }
    if (address instanceof Error) {
        failed(address.message);
        return;
    }
    let resp;
    try {
        resp = await send(address, logo ? toPayload(logo.result, logo.image) : toPayload(result));
        if (logo && resp.status === 400) {
            // DmPOS rejects data with a logo (the DmPOS now running cannot print logos): print without a logo
            forgetCapability(address, LANE);
            resp = await send(address, toPayload(result));
        }
    } catch {
        forgetAddress();
        failed(_t("DmPOS cannot be reached at %s. Make sure DmPOS is installed and running, then if the " +
                  "browser asks about local network access, choose Allow. The DmPOS address and port " +
                  "are set in Settings > Sales > Document Letterhead > DmPOS Address.", address));
        return;
    }
    if (resp.status === 403) {
        failed(_t("DmPOS rejected the request from %s. In DmPOS: on the Odoo & Security tab, type " +
                  "or paste this address in the Odoo addresses allowed to print, then Save.", window.location.origin));
        return;
    }
    let reply = {};
    try {
        reply = await resp.json();
    } catch {
        // handled below
    }
    if (resp.ok && reply.success) {
        notif.add(reply.double ? _t("Already sent a few seconds ago; double click ignored.")
            : _t("Sent to the dot matrix printer (%s pages).", reply.page),
            { type: reply.double ? "info" : "success", title: TITLE });
    } else {
        failed(_t("Printing failed: %s", reply.error || "HTTP " + resp.status));
    }
}

registry.category("actions").add("dm_dotmatrix", actionDotMatrix);

// Gear-menu text reports that Odoo would download, run as the dot-matrix action: [client action, report or null = default]
const PRINTOUT = "dm_invoice_do_format.action_dm_printout";
const PREVIEW = "dm_invoice_do_format.action_dm_preview";
const ACTION_MENU_PRINT = {
    [REPORT["account.move"]]: [PRINTOUT, null],
    [REPORT_WITHOUT_PRICE]: ["dm_invoice_do_format.action_dm_preview_without_price", null],
    "dm_invoice_do_format.dm_offer_without_price": ["dm_invoice_do_format.action_dm_preview_without_price", null],
    "dm_invoice_do_format.dm_bill": [PRINTOUT, "dm_invoice_do_format.dm_bill"],
    "dm_invoice_do_format.dm_bill_without_pay": [PRINTOUT, "dm_invoice_do_format.dm_bill_without_pay"],
    "dm_invoice_do_format.dm_bill_preview": [PREVIEW, "dm_invoice_do_format.dm_bill"],
    "dm_invoice_do_format.dm_bill_preview_without_pay": [PREVIEW, "dm_invoice_do_format.dm_bill_without_pay"],
    "dm_invoice_do_format.dm_purchase_rfq": [PRINTOUT, "dm_invoice_do_format.dm_purchase_rfq"],
    "dm_invoice_do_format.dm_purchase_po": [PRINTOUT, "dm_invoice_do_format.dm_purchase_po"],
    "dm_invoice_do_format.dm_purchase_preview": [PREVIEW, "dm_invoice_do_format.dm_purchase_preview"],
};

export async function printoutSinceMenuPrint(action, options, env) {
    const choice = ACTION_MENU_PRINT[action.report_name];
    if (!choice) {
        return false;
    }
    const [xmlid, report] = choice;
    const ctx = action.context || {};
    const loadedAction = report ? await env.services.action.loadAction(xmlid) : null;
    await env.services.action.doAction(loadedAction ? { ...loadedAction, params: { ...(loadedAction.params || {}), report } } : xmlid, {
        additionalContext: {
            active_id: ctx.active_id,
            active_ids: ctx.active_ids,
            active_model: ctx.active_model,
        },
    });
    return true;
}

registry.category("ir.actions.report handlers").add("dm_dotmatrix_menu_print", printoutSinceMenuPrint);
