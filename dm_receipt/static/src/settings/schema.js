/** Receipt layout settings for the POS and the Settings dialog (Odoo imports: _t, user), stored as JSON in two pos.config
 *  fields (data/configuration.xml): the non-default entries and stored ones left unchanged (saved()). Reading never
 *  fails: a bad entry falls back to its default, so the cashier can always print. Only real PNG/JPEG data URLs pass as
 *  logo: no entry can load an outside file. */

import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";

export const FIELD_SMALL = "x_dm_receipt_small_settings";
export const FIELD_BIG = "x_dm_receipt_big_settings";
export const VERSION = 1;
// Default printed texts and month names follow the user's language: Indonesian users get the ones Indonesian shops print.
export const INDONESIAN = (user.lang || "").startsWith("id");
// [Indonesian, English] default -> the one of the user's language
const inLanguage = ([indonesian, english]) => (INDONESIAN ? indonesian : english);

export const CHOICES = {
    align: [["left", "left"], ["center", "center"], ["right", "right"]],
    weight: [["400", "normal"], ["700", "bold"]],
    display: [["inline", "one line"], ["block", "two lines"]],
};
const LEGIT = {
    align: CHOICES.align.map(([v]) => v),
    weight: CHOICES.weight.map(([v]) => v),
    display: CHOICES.display.map(([v]) => v),
};

export const NUMBER_RECEIPT = [
    ["both", "Receipt No., plus Invoice No. when there is an invoice"],
    ["ticket", "Receipt No. only"],
    ["mix", "Invoice No. when there is an invoice, otherwise Receipt No."],
    ["invoice", "Invoice No. only"],
];
// Matched against payment method names; Indonesian users get the names Indonesian shops use.
export const METHOD_DEFAULT = INDONESIAN
    ? "Kas\nTunai\nTransfer\nQRIS\nKartu Debit\nDebit\nAkun Pelanggan"
    : "Cash\nTransfer\nCard\nCredit Card\nDebit Card\nDebit\nCustomer Account";
// Always applied, even when missing from the saved settings: "Cash Store A" -> "Cash".
export const METHOD_STEADY = INDONESIAN
    ? ["Tunai", "Transfer", "QRIS", "Kartu Debit", "Debit", "Akun Pelanggan"]
    : ["Cash", "Transfer", "Card", "Credit Card", "Debit Card", "Debit", "Customer Account"];
export const CHOICE_LOGO = [
    ["none", "No logo"],
    ["company", "Company logo"],
    ["custom", "Custom logo (upload image)"],
];
// Used by js/logo.js; any other value reads as the default "original".
export const STYLE_LOGO = [
    ["original", "Original: colours become dot shading"],
    ["stroke", "Outline: only the edges of shapes (detected automatically)"],
];
// Characters of the data URL; the dialog already shrinks the image, this is only a guard.
export const MAX_IMAGE = 1000000;
const METHOD_MAX_LINE = 40;
const METHOD_MAX_LETTER = 40;

const F = (k, label, kind, preset, other = {}) => ({ k, label, kind, preset, ...other });
// condition: the dialog shows the entry only for these logo choices
const EXISTS_LOGO = { k: "logo", value: ["company", "custom"] };
const LOGO_CUSTOM = { k: "logo", value: ["custom"] };
const areaLogo = (hint) => [
    F("logo", "Logo", "select", "none", { choices: CHOICE_LOGO, hint }),
    F("logo_image", "Custom logo image", "image", "", { condition: LOGO_CUSTOM, hint:
        "PNG or JPEG. The part used can be chosen (crop); shrunk automatically." }),
    F("logo_style", "Logo print method", "select", "original", { choices: STYLE_LOGO, condition: EXISTS_LOGO, hint:
        "A dot matrix printer only prints black. Original: colours become dot shading, suits dark " +
        "logos (light colours print faintly). Outline: suits light-coloured logos. See the result in the Preview." }),
];

// Small receipt
// Keys of CSS kinds (len/num/fr/align/weight/display) = receipt.scss variable names without "--";
// their defaults must match receipt.scss (checked by tests).
export const COLUMN_SMALL = [
    // [key, default titles of both languages, name in the dialog]
    ["code", ["KD_BRG", "ID"], "Item code"],
    ["name", ["NM_BRG", "Name"], "Item name"],
    ["qty", ["KTS", "Qty"], "Quantity"],
    ["price", ["HARGA @", "Price @"], "Unit price"],
    ["amount", ["JUMLAH", "Total"], "Line amount"],
].map(([k, titles, name]) => [k, inLanguage(titles), name, titles]); // [key, default title, name, both titles]

export const GROUP_SMALL = [
    { title: "General", fields: [
        F("mode", "Print mode", "select", "text", { choices: [
            ["text", "Text: printer's built-in font, sharpest and fastest"],
            ["image", "Image: exactly like the image preview"],
        ], hint: "Text mode only for a POS that prints through DmPOS (ePos Printer field " +
                     "filled). If it fails, the receipt is printed as an image automatically." }),
        F("number", "Number on the receipt", "select", "both", { choices: NUMBER_RECEIPT, hint:
            "The Receipt No. is always there. The Invoice No. is only there when the cashier makes an invoice; a transaction without " +
            "an invoice does not print the Invoice No. line at all." }),
        F("tax", "Show tax details", "bool", false, { hint:
            "Unchecked: all figures already include tax and the tax line is not printed." }),
        F("method", "Payment method names on the receipt", "method", METHOD_DEFAULT, { hint:
            "One per line. A method whose name STARTS WITH this name is printed with that name only " +
            "(\"Cash Store 1\" -> \"Cash\"; upper / lower case is ignored). Cash, Transfer, Card, Credit Card, " +
            "Debit Card, Debit and Customer Account always apply even when not written here. Write " +
            "\"Name in Odoo = Name on receipt\" for other names, e.g. \"Bank = Transfer\"." }),
    ] },
    { title: "Logo (top centre)", fields: [
        ...areaLogo("Company logo = the logo in Settings > Companies, the same as Odoo's default receipt. " +
            "Text mode: the logo is only printed when DmPOS on the cashier PC can print it (" +
            "ESC/POS printer); otherwise the receipt is printed without a logo."),
        F("logo-width", "Logo width", "len", "30mm", { minMm: 5, maxMm: 80, condition: EXISTS_LOGO }),
        F("logo-height", "Maximum logo height", "len", "15mm", { minMm: 3, maxMm: 80, condition: EXISTS_LOGO, hint:
            "A taller logo is shrunk to this height" }),
    ] },
    { title: "Item table columns", column: true, hint:
        "A hidden column gives its space to the code and name columns (by their share). " +
        "If both are hidden, the space is shared equally by the remaining columns. Empty title = default." },
    { title: "1. Paper and margins", fields: [
        F("width-paper", "Print area width", "len", "63mm", { hint: "Match the width calibration in DmPOS" }),
        F("length-receipt", "Minimum length", "len", "0mm", { hint: "0mm = follows the receipt contents" }),
        F("shift-right", "Shift the whole receipt right", "len", "0mm", { negative: true }),
        F("margin-top", "Top margin", "len", "0.5mm"),
        F("margin-bottom", "Bottom margin", "len", "0.5mm"),
        F("margin-left", "Left margin", "len", "0.5mm"),
        F("margin-right", "Right margin", "len", "0.5mm"),
    ] },
    { title: "2. Receipt letterhead (POS Header)", hint:
        "The letterhead and footer text come from the Header and Footer of this POS (Bills & Receipts). " +
        "The first Header line = store name.", fields: [
        F("font-title-store", "Store name size (line 1)", "len", "8pt"),
        F("bold-title-store", "Store name weight", "weight", "700"),
        F("font-normal", "Size of the following lines", "len", "8pt"),
        F("bold-address", "Weight of the following lines", "weight", "700"),
        F("align-header", "Letterhead alignment", "align", "center"),
        F("spacing-header", "Letterhead line spacing", "num", "1.25", { hint: "1.0 = tightest" }),
        F("space-after-header", "Space from letterhead to column titles", "len", "2.5mm"),
    ] },
    { title: "3. Column titles", fields: [
        F("font-table-title", "Column title size", "len", "8pt"),
        F("font-table-max", "Safe table font limit", "len", "8.5pt", { hint:
            "Image mode. Above 8.5pt, an 8-digit Total can be cut off" }),
    ] },
    { title: "4. Item table contents", fields: [
        F("font-small", "Table contents font size", "len", "8pt"),
        F("bold-table", "Table contents weight", "weight", "700"),
        F("spacing-table", "Table line spacing", "num", "1.20"),
        F("space-between-goods", "Space between item lines", "len", "1.25mm"),
        F("portion-code-item", "Code column share", "fr", "22fr"),
        F("portion-name-item", "Name column share", "fr", "30fr"),
        F("space-column", "Space between columns", "len", "1.5mm"),
        F("align-code-item", "Code column alignment", "align", "left", { hint: "title and contents together" }),
        F("align-name-item", "Name column alignment", "align", "left"),
        F("align-qty", "Quantity column alignment", "align", "left"),
        F("align-price", "Price column alignment", "align", "center"),
        F("align-amount", "Amount column alignment", "align", "right"),
        F("font-discount-line", "Size of \"Disc. 10%\" below the item", "len", "8pt"),
    ] },
    { title: "5. Space between items and the bottom block", fields: [
        F("space-minimum", "Space from the last item to the bottom block", "len", "2.5mm"),
        F("shift-block-bottom", "Shift the bottom block", "len", "0mm", { negative: true, hint: "+ up, - down" }),
    ] },
    { title: "6. Total items bought", fields: [
        F("font-large", "Font size", "len", "11.5pt"),
        F("spacing-block-bottom", "Bottom block line spacing", "num", "1.00"),
    ] },
    { title: "7. Payment details (Subtotal, Disc., TOTAL DUE, Change)", fields: [
        F("font-detail", "Details font size", "len", "9.5pt"),
        F("bold-detail", "Details weight", "weight", "400"),
        F("spacing-detail", "Details line spacing", "num", "1.20"),
        F("font-total-pay", "TOTAL DUE size", "len", "10pt"),
        F("space-total-pay", "Space around TOTAL DUE", "len", "0.8mm"),
        F("space-separator", "Space around the line before payment", "len", "1.2mm"),
        F("width-stroke", "Dashed line width", "len", "100%"),
    ] },
    { title: "8. Receipt No. / Invoice No. line", fields: [
        F("font-number", "Font size", "len", "11.5pt"),
        F("bold-number", "Weight", "weight", "400"),
        F("align-number", "Alignment", "align", "center"),
        F("space-number", "Space from the line above", "len", "2mm"),
    ] },
    { title: "9. Transaction date line", fields: [
        F("font-date", "Font size", "len", "9pt"),
        F("bold-date", "Weight", "weight", "700"),
        F("align-date", "Alignment", "align", "center"),
        F("label-date", "Label and time arrangement", "display", "block"),
        F("space-date", "Space from the number line", "len", "2mm"),
    ] },
    { title: "10. THANK YOU line", fields: [
        F("thanks", "Text", "text", inLanguage(["TERIMA KASIH", "THANK YOU"]), { max: 40, empty: true, hint:
            "Empty = this line is not printed" }),
        F("font-thanks", "Font size", "len", "11.5pt"),
        F("bold-thanks", "Weight", "weight", "400"),
        F("align-thanks", "Alignment", "align", "center"),
        F("space-thanks", "Space from the transaction date", "len", "2mm"),
    ] },
    { title: "11. Print date and cashier name", fields: [
        F("info-font", "Font size", "len", "9pt"),
        F("info-bold", "Weight", "weight", "700"),
        F("info-spacing", "Line spacing", "num", "1.15"),
        F("info-align", "Alignment", "align", "right"),
        F("info-space-top", "Space from THANK YOU", "len", "2mm"),
        F("label-info", "Print date arrangement", "display", "block"),
    ] },
    { title: "12. Footer (POS Footer)", fields: [
        F("footer-font", "Font size", "len", "9pt"),
        F("footer-bold", "Weight", "weight", "400"),
        F("footer-spacing", "Line spacing", "num", "1.15"),
        F("footer-align", "Alignment", "align", "left"),
        F("footer-width", "Box width", "len", "100%"),
        F("footer-space-top", "Space from the cashier name", "len", "2mm"),
    ] },
];

// Large receipt (dot matrix, invoice format)
export const COLUMN_BIG = [
    // key, default titles of both languages, name in the dialog, <column> attributes of the renderer
    { k: "no", titles: ["No", "No"], name: "Line number", width: "auto", align: "right" },
    { k: "code", titles: ["Kode", "Code"], name: "Item code", width: "14" },
    { k: "name", titles: ["Nama Barang", "Product"], name: "Item name", width: "rest" },
    { k: "qty", titles: ["Qty", "Qty"], name: "Quantity", width: "auto", align: "right", format: "qty" },
    { k: "sat", titles: ["Sat", "UoM"], name: "Unit of Measure", width: "5" },
    { k: "price", titles: ["Harga", "Price"], name: "Unit price", width: "auto", align: "right", format: "money" },
    { k: "disc", titles: ["Disc%", "Disc%"], name: "Discount %", width: "auto", align: "right" },
    { k: "amount", titles: ["Jumlah", "Amount"], name: "Line amount", width: "auto", align: "right", format: "money" },
].map((c) => ({ ...c, title: inLanguage(c.titles) }));

// Each column has three entries: k = title (empty = not printed), show, cashier = cashier name on its signature line.
export const COLUMN_SIGN = [
    // title key, name in the dialog, default title, default cashier name
    ["sign1", "Column 1", "Prepared By", true],
    ["sign2", "Column 2", "Checked By", false],
    ["sign3", "Column 3", "Approved By", false],
    ["sign4", "Column 4", "Shipped By", false],
    ["sign5", "Column 5", "Received By", false],
].map(([k, name, title, cashier]) => ({ k, name, title, cashierDefault: cashier, show: `${k}_show`, cashier: `${k}_cashier` }));

export const GROUP_BIG = [
    { title: "Logo (top left, next to the store name)", fields: areaLogo(
        "Its size is automatic: as large as possible without adding to the letterhead height (if it does not fit, it is not printed). " +
        "The logo is only printed when DmPOS on the cashier PC can print it (wide printer " +
        "ESC/P or through a driver); otherwise the receipt is printed without a logo.") },
    { title: "Customer details", hint:
        "Printed in the middle column of the letterhead. Data not filled in on the customer contact is not printed " +
        "at all (no empty labels). Without a customer, this column is not there.", fields: [
        F("cust_name", "Name", "bool", true),
        F("cust_address", "Address (street, lines 1 and 2)", "bool", true),
        F("cust_city", "City, state, ZIP", "bool", true),
        F("cust_country", "Country", "bool", false),
        F("cust_phone", "Phone", "bool", true),
        F("cust_email", "Email", "bool", false),
        F("cust_tax_id", "Tax ID", "bool", false),
    ] },
    { title: "Right letterhead", fields: [
        F("title", "Document title", "text", inLanguage(["NOMOR STRUK", "RECEIPT NO."]), { max: 30 }),
        F("invoice", "Print Invoice No. when there is an invoice", "bool", true),
        F("cashier", "Print cashier name", "bool", true),
    ] },
    { title: "Item table columns", column: true, hint:
        "A hidden column gives its space to Product (or Code when Product " +
        "is hidden). If both are hidden, the space is shared equally by the remaining columns." },
    { title: "Totals at bottom right", hint: "TOTAL is always printed. Default: TOTAL DISC. and TOTAL " +
        "(the Amount column is already after discount).", fields: [
        F("price_initial", "List Price (+Tax)", "bool", false),
        F("cut", "TOTAL DISC.", "bool", true),
        F("taxbase", "Tax base (total before tax)", "bool", false),
        F("vat", "Tax (calculated by Odoo)", "bool", false),
        F("inWords", "Amount in words", "bool", true),
    ] },
    // signature: the dialog shows this group as a table (one row per column), not as ordinary entry rows.
    { title: "Signature columns", signature: COLUMN_SIGN, hint:
        "A column that is not shown or has an empty title is not printed; its space is shared equally by the " +
        "remaining columns. Cashier name: the transaction's cashier name is printed in place of that column's signature line (a long " +
        "name wraps, it is not cut off); without a cashier name the line stays.", fields: COLUMN_SIGN.flatMap((t) => [
        F(t.k, t.name, "text", t.title, { max: 20, empty: true }),
        F(t.show, `${t.name}: shown`, "bool", true),
        F(t.cashier, `${t.name}: cashier name`, "bool", t.cashierDefault),
    ]) },
];

const listingArea = (group) => group.flatMap((g) => g.fields || []);
export const AREA_SMALL = listingArea(GROUP_SMALL);
export const AREA_BIG = listingArea(GROUP_BIG);
const KIND_CSS = new Set(["len", "num", "fr", "align", "weight", "display"]);
export const AREA_CSS = AREA_SMALL.filter((f) => KIND_CSS.has(f.kind));
// Font size entries (for the text mode size hint). font-table-max is only a limit, not a size.
export const beingSizeLetter = (f) => f.kind === "len" && /(^font-|-font$)/.test(f.k) && f.k !== "font-table-max";

// Checking one entry
export class ErrorSettings extends Error {}
const fail = (message) => {
    throw new ErrorSettings(message);
};

const RE_LEN = /^(-?\d+(?:\.\d+)?)(mm|pt|%)?$/;
// INITIAL_IMAGE = base64 of the PNG / JPEG file signatures, so the content must really be that format
const RE_IMAGE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;
const INITIAL_IMAGE = { png: "iVBORw0KGgo", jpeg: "/9j/" };
const RE_NUM = /^\d+(?:\.\d+)?$/;
const RE_FR = /^(\d+(?:\.\d+)?)(fr)?$/;
const LIMIT_LONG = 500;          // mm/pt: far above any receipt paper

/** One entry -> valid value. ErrorSettings with a displayable message when invalid. */
export function tidy(f, raw) {
    switch (f.kind) {
        case "bool":
            if (typeof raw === "boolean") return raw;
            fail(_t("%s: must be yes or no", _t(f.label)));
            break;
        case "select": {
            const v = String(raw ?? "");
            if (f.choices.some(([p]) => p === v)) return v;
            fail(_t("%s: unknown choice", _t(f.label)));
            break;
        }
        case "text": {
            const v = String(raw ?? "").replace(/\s+/g, " ").trim();
            if (!v && !f.empty) fail(_t("%s: cannot be empty", _t(f.label)));
            if (v.length > f.max) fail(_t("%s: at most %s characters", _t(f.label), f.max));
            if (/[\u0000-\u001f\u007f]/.test(v)) fail(_t("%s: contains a character that cannot be printed", _t(f.label)));
            return v;
        }
        case "method": {
            const v = String(raw ?? "").replace(/\r/g, "").trim();
            const error = parseNameMethod(v)[1];
            if (error.length) fail(error.join("; "));
            return v;
        }
        case "image": {
            const v = typeof raw === "string" ? raw : "";
            if (!v) return "";
            const m = v.length <= MAX_IMAGE ? v.match(RE_IMAGE) : null;
            if (!m || !m[2].startsWith(INITIAL_IMAGE[m[1]])) fail(_t("%s: must be a PNG or JPEG image", _t(f.label)));
            return v;
        }
        default:
            return tidyCss(f, raw);
    }
}

function tidyCss(f, raw) {
    const v = String(raw ?? "").trim().replaceAll(",", ".").replaceAll(" ", "").toLowerCase();
    if (f.kind in LEGIT) {
        if (!LEGIT[f.kind].includes(v)) fail(_t("%s: choose one of %s", _t(f.label), LEGIT[f.kind].join(", ")));
        return v;
    }
    if (f.kind === "num") {
        if (!RE_NUM.test(v) || !(Number(v) >= 0.5 && Number(v) <= 4)) {
            fail(_t("%s: enter a number between 0.5 and 4, e.g. 1.2", _t(f.label)));
        }
        return v;
    }
    if (f.kind === "fr") {
        const m = v.match(RE_FR);
        if (!m || !(Number(m[1]) > 0) || Number(m[1]) > 1000) fail(_t("%s: enter a number above 0, e.g. 22", _t(f.label)));
        return m[1] + "fr";
    }
    const m = v.match(RE_LEN);
    if (!m) fail(_t("%s: enter a number with unit mm, pt, or %%, e.g. %s", _t(f.label), f.preset));
    const uomDefault = f.preset.match(RE_LEN)[2];
    const uom = m[2] || uomDefault;
    if ((uom === "%") !== (uomDefault === "%")) {
        fail(_t("%s: the unit must be %s", _t(f.label), uomDefault === "%" ? "%" : _t("mm or pt")));
    }
    if (m[1].startsWith("-") && !f.negative) fail(_t("%s: cannot be negative", _t(f.label)));
    if (Math.abs(Number(m[1])) > (uom === "%" ? 100 : LIMIT_LONG)) {
        fail(_t("%s: number too large", _t(f.label)));
    }
    if (f.minMm !== undefined || f.maxMm !== undefined) {
        const mm = uom === "pt" ? Number(m[1]) / PT_PER_MM : Number(m[1]);
        if (mm < (f.minMm ?? 0) || mm > (f.maxMm ?? LIMIT_LONG)) {
            fail(_t("%s: enter %s to %s mm", _t(f.label), f.minMm ?? 0, f.maxMm ?? LIMIT_LONG));
        }
    }
    return m[1] + uom;
}

// Payment method name rules
const tight = (t) => String(t).split(/\s+/).filter(Boolean).join(" ");
const cleanTitle = (raw) => tight(String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, " ")).slice(0, 20);

/** Rule text -> [{prefix: [...], replace: {...}}, list of errors]. */
export function parseNameMethod(text) {
    const prefix = [];
    const replace = {};
    const error = [];
    const line = String(text ?? "").replace(/\r/g, "").split("\n").map((b) => b.trim()).filter(Boolean);
    if (line.length > METHOD_MAX_LINE) error.push(_t("Method names: at most %s lines", METHOD_MAX_LINE));
    line.slice(0, METHOD_MAX_LINE).forEach((b, i) => {
        const n = i + 1;
        if (/[\u0000-\u001f\u007f-\u009f]/.test(b)) {
            error.push(_t("Method names line %s: contains a character that cannot be printed", n));
            return;
        }
        if (b.includes("=")) {
            const p = b.indexOf("=");
            const since = tight(b.slice(0, p));
            const to = tight(b.slice(p + 1));
            if (!since || !to) {
                error.push(_t('Method names line %s: write "Name in Odoo = Name on receipt"', n));
            } else if (Math.max(since.length, to.length) > METHOD_MAX_LETTER) {
                error.push(_t("Method names line %s: at most %s characters per name", n, METHOD_MAX_LETTER));
            } else {
                replace[since] = to;
            }
            return;
        }
        const name = tight(b);
        if (name.length > METHOD_MAX_LETTER) {
            error.push(_t("Method names line %s: at most %s characters", n, METHOD_MAX_LETTER));
        } else if (!prefix.some((a) => a.toLowerCase() === name.toLowerCase())) {
            prefix.push(name);
        }
    });
    return [{ prefix, replace }, error];
}

/** An empty title falls back to the default (max. 20 characters); at least one column shown. */
export function tidyColumn(value, column) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const result = {};
    for (const k of column) {
        const [key, preset, titles] = Array.isArray(k) ? [k[0], k[1], k[3]] : [k.k, k.title, k.titles];
        const content = source[key] && typeof source[key] === "object" ? source[key] : {};
        const show = content.show !== false;
        const typed = cleanTitle(content.title);
        // A hidden column is saved with the title its dialog showed: a default of either language follows the user's language.
        const title = !show && titles.includes(typed) ? preset : typed || preset;
        result[key] = { title, show };
    }
    if (!Object.values(result).some((v) => v.show)) {
        for (const v of Object.values(result)) v.show = true;
    }
    return result;
}

// Reading, comparing and saving
function readJson(text) {
    if (text && typeof text === "object") return text;
    if (typeof text !== "string" || !text.trim()) return {};
    try {
        const v = JSON.parse(text);
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
}

/** Full settings from the stored entries (JSON text or object). Never throws. */
function load(text, fields, column) {
    const keep = readJson(text);
    const v = {};
    for (const f of fields) {
        v[f.k] = f.preset;
        if (Object.prototype.hasOwnProperty.call(keep, f.k)) {
            try {
                v[f.k] = tidy(f, keep[f.k]);
            } catch {
                // broken entry: stays default
            }
        }
    }
    return { v, column: tidyColumn(keep.column, column) };
}

const CACHE = new Map();
function sinceCache(key, create) {
    let result = CACHE.get(key);
    if (!result) {
        result = create();
        if (CACHE.size >= 16) CACHE.delete(CACHE.keys().next().value);
        CACHE.set(key, result);
    }
    return result;
}

export function loadSmall(text) {
    const create = () => {
        const s = load(text, AREA_SMALL, COLUMN_SMALL);
        s.ruleMethod = parseNameMethod(s.v.method)[0];
        return s;
    };
    return typeof text === "string" || !text ? sinceCache("k" + (text || ""), create) : create();
}

export function loadBig(text) {
    const create = () => load(text, AREA_BIG, COLUMN_BIG);
    return typeof text === "string" || !text ? sinceCache("b" + (text || ""), create) : create();
}

const columnSame = (a, b) => a.title === b.title && a.show === b.show;

/** Text saved to the field: the non-default entries, plus the unchanged entries of `stored` (the field's text before),
 *  since a typed text can equal the default of this user's language. False when nothing is left (field emptied). */
export function saved(s, kind, stored = "") {
    const fields = kind === "large" ? AREA_BIG : AREA_SMALL;
    const column = kind === "large" ? COLUMN_BIG : COLUMN_SMALL;
    const preset = tidyColumn({}, column);
    const before = readJson(stored);
    const columnBefore = before.column && typeof before.column === "object" ? before.column : {};
    const unchanged = (f) => {
        if (!Object.prototype.hasOwnProperty.call(before, f.k)) return false;
        try {
            return tidy(f, before[f.k]) === s.v[f.k];
        } catch {
            return false;
        }
    };
    const out = {};
    for (const f of fields) {
        if (s.v[f.k] !== f.preset || unchanged(f)) out[f.k] = s.v[f.k];
    }
    const col = {};
    for (const [k, content] of Object.entries(s.column)) {
        const old = columnBefore[k];
        const keptShown = Boolean(old && typeof old === "object") && old.show !== false && cleanTitle(old.title) === content.title;
        if (!columnSame(content, preset[k]) || keptShown) col[k] = { title: content.title, show: content.show };
    }
    if (Object.keys(col).length) out.column = col;
    return Object.keys(out).length ? JSON.stringify({ v: VERSION, ...out }) : false;
}

/** 19.0: the POS creates no property for manual x_ fields of pos.config; their value is only in config.raw. */
export function valueConfig(config, name) {
    if (!config) return undefined;
    try {
        const v = config[name];
        if (v !== undefined) return v;
    } catch {
        // continue with the raw data
    }
    try {
        return config.raw ? config.raw[name] : undefined;
    } catch {
        return undefined;
    }
}

export const settingsSmallSince = (config) => loadSmall(valueConfig(config, FIELD_SMALL) || "");
export const settingsBigSince = (config) => loadBig(valueConfig(config, FIELD_BIG) || "");

/** Company logo of Odoo's default receipt (a data URL the POS stores when it opens); "" when unreadable. */
export function logoCompanySince(config) {
    try {
        return (config && config.receiptLogoUrl) || "";
    } catch {
        return "";
    }
}

/** Logo to print, or "". Only image data URLs: an image from another address cannot be drawn into an
 *  image-mode receipt, so the receipt prints without a logo. */
export function sourceLogo(s, logoCompany) {
    const v = s.v.logo === "custom" ? s.v.logo_image : s.v.logo === "company" ? logoCompany : "";
    return typeof v === "string" && /^data:image\/[a-z+.-]+;base64,/.test(v) ? v : "";
}

// Text mode: pt/mm size -> printer character size
// TM-U220 built-in font: 9 dots high, about 3.2 mm = 9pt. Double height: 18pt.
const PT_PER_MM = 1 / 0.3528;
const LIMIT_HEIGHT_PT = 13.5;
const LIMIT_BIG_PT = 22.0;
const MM_PER_LINE_TEXT = 4.23;

/** Python's round(): half to even. */
export function roundEven(x) {
    const b = Math.floor(x);
    const rest = x - b;
    if (rest > 0.5) return b + 1;
    if (rest < 0.5) return b;
    return b % 2 === 0 ? b : b + 1;
}

function toPt(value) {
    const m = String(value).match(RE_LEN);
    const numeric = Number(m[1]);
    return (m[2] || "pt") === "mm" ? numeric * PT_PER_MM : numeric;
}

/** Settings length ("30mm" / "85pt") -> mm. */
export const mmSince = (value) => toPt(value) / PT_PER_MM;

export function sizeText(value) {
    const pt = toPt(value);
    if (pt >= LIMIT_BIG_PT) return "large";
    if (pt >= LIMIT_HEIGHT_PT) return "height";
    return "normal";
}

export const NAME_SIZE_TEXT = {
    normal: "normal", height: "double height", width: "double width", large: "double height & width",
};

function lineEmpty(value) {
    const mm = toPt(value) / PT_PER_MM;
    return Math.max(0, Math.min(5, roundEven(mm / MM_PER_LINE_TEXT)));
}

/** Text mode style sent to DmPOS (key "style" in the text receipt data). */
export function styleText(s) {
    const v = s.v;
    const bold = (k) => v[k] === "700";
    const u = (k) => sizeText(v[k]);
    const kt = s.column;
    return {
        mode: v.mode,
        letterhead_title: { size: u("font-title-store"), bold: bold("bold-title-store"), align: v["align-header"] },
        letterhead_address: { size: u("font-normal"), bold: bold("bold-address"), align: v["align-header"] },
        table_title: { size: u("font-table-title"), bold: true },
        table_content: { size: u("font-small"), bold: bold("bold-table") },
        table_discount: { size: u("font-discount-line"), bold: bold("bold-table") },
        total_goods: { size: u("font-large") },
        detail: { size: u("font-detail"), bold: bold("bold-detail") },
        total_pay: { size: u("font-total-pay"), bold: true },
        number: { size: u("font-number"), bold: bold("bold-number"), align: v["align-number"] },
        date: { size: u("font-date"), bold: bold("bold-date"), align: v["align-date"] },
        thanks: { size: u("font-thanks"), bold: bold("bold-thanks"), align: v["align-thanks"] },
        info: { size: u("info-font"), bold: bold("info-bold"), align: v["info-align"] },
        note: { size: u("footer-font"), bold: bold("footer-bold"), align: v["footer-align"] },
        column: {
            code: v["align-code-item"], name: v["align-name-item"], qty: v["align-qty"],
            price: v["align-price"], amount: v["align-amount"],
            portion_code: Number(v["portion-code-item"].slice(0, -2)), portion_name: Number(v["portion-name-item"].slice(0, -2)),
            title: Object.fromEntries(Object.entries(kt).map(([k, x]) => [k, x.title])),
            show: Object.fromEntries(Object.entries(kt).map(([k, x]) => [k, x.show])),
        },
        space: {
            afterward_letterhead: lineEmpty(v["space-after-header"]),
            before_total: lineEmpty(v["space-minimum"]),
            number: lineEmpty(v["space-number"]), date: lineEmpty(v["space-date"]),
            thanks: lineEmpty(v["space-thanks"]),
            info: lineEmpty(v["info-space-top"]), note: lineEmpty(v["footer-space-top"]),
        },
        label_date_two_line: v["label-date"] === "block",
        label_info_two_line: v["label-info"] === "block",
    };
}

// Image mode: CSS variables and table columns
const TIER_COLUMN = { code: "k-code", name: "k-name", qty: "k-qty", price: "k-price", amount: "k-amount" };
const TRACK = { code: "minmax(min-content, var(--portion-code-item))", name: "minmax(min-content, var(--portion-name-item))" };
const BACKUP = { code: "22fr", name: "30fr", qty: "10fr", price: "18fr", amount: "20fr" };

/** Image mode layout for receipt.xml: style = style attribute (variables that differ from receipt.scss),
 *  column = columns shown. basic = Odoo's "Basic Receipt": no price, amount, discount or payment details. */
export function appearanceSmall(s, basic = false) {
    const key = `${basic ? 1 : 0}`;
    s._appearance = s._appearance || {};
    if (s._appearance[key]) return s._appearance[key];

    const part = [];
    for (const f of AREA_CSS) {
        if (s.v[f.k] !== f.preset) part.push(`--${f.k}:${s.v[f.k]}`);
    }
    let shown = COLUMN_SMALL.map(([k]) => k)
        .filter((k) => s.column[k].show && !(basic && (k === "price" || k === "amount")));
    if (!shown.length) shown = ["name"];
    const all = shown.length === COLUMN_SMALL.length;
    if (!all) {
        const existsText = shown.some((k) => k in TRACK);
        // Without a code/name column: the space is shared equally by the remaining columns.
        const track = shown.map((k) => TRACK[k] || (existsText ? "auto" : "minmax(min-content, 1fr)"));
        const n = shown.length;
        const colValue = shown.includes("amount") ? shown.indexOf("amount") + 1 : n;
        const initial = shown[0] === "code" && n > 2 ? 2 : 1;
        const label = colValue > initial ? `${initial} / ${colValue}` : "1 / -1";
        part.push(`--column-table:${track.join(" ")}`,
                    `--column-fallback:${shown.map((k) => BACKUP[k]).join(" ")}`,
                    `--discount-label:${label}`, `--discount-value:${colValue > initial ? colValue : "1 / -1"}`);
    }
    const result = {
        style: part.join(";"),
        column: shown.map((k) => ({
            key: k,
            tier: TIER_COLUMN[k],
            // A title wraps only after a "_" (KD_ / BRG), never mid-word
            titlePart: s.column[k].title.split(/(?<=_)/),
        })),
        basic: Boolean(basic),
        thanks: s.v.thanks,
    };
    s._appearance[key] = result;
    return result;
}
