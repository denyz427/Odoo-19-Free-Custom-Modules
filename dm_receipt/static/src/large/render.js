/** @odoo-module **/
// Dot matrix renderer: XML markup to pages of fixed-width text for DmPOS. Rule: no text is ever cut off
// silently; text wraps, long words split, and what cannot fit stops with a clear message.
// Copy of dm_invoice_do_format static/src/dotmatrix/render.js (markup: its views/dotmatrix_invoice.xml):
// change both. Only additions here: <foot> (compose()), <middle> in <block> (block()), <table rest-align="1">,
// the number format attributes of <document> (thousands()).

import { _t } from "@web/core/l10n/translation";

export const VERSION_PAYLOAD = 2;
// Logo payload, only for a DmPOS that says it can print logos; a DmPOS that does not know it refuses it before printing,
// so large.js resends version 2 without the logo.
export const VERSION_PAYLOAD_LOGO = 3;
const CPI = { 10: 10.0, 12: 12.0, 17: 17.14 };
const QUALITY = ["draft", "nlq"];
const MIN_REMAINDER = 8;

export class ErrorArrangementLayout extends Error {}

function fail(message) {
    throw new ErrorArrangementLayout(message);
}

// Text and numbers
/** Printable ASCII: accented letters become base letters, other characters are dropped. */
export function clean(text) {
    return String(text ?? "")
        .normalize("NFKD")
        .replace(/\s+/g, " ")
        .replace(/[^\x20-\x7e]/g, "")
        .replace(/ +/g, " ")
        .trim();
}

/** Replaces characters invalid in XML 1.0 (e.g. ESC in a product name) with spaces before parsing. */
export function cleanXml(text) {
    return String(text ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, " ");
}

function numeric(text, context) {
    const s = clean(text);
    if (s === "") return null;
    const n = Number(s);
    if (!Number.isFinite(n) || Math.abs(n) > 1e15) fail(_t('%s: "%s" is not a number', context, s));
    return n;
}

// dm_receipt addition: <document thousands-sep decimal-point grouping> (the user's language; when absent
// 1,234.50). Set by compose() for the document it lays out.
const NUMBER_PRESET = { thousands: ",", point: ".", grouping: [3, 0] };
let numberDoc = NUMBER_PRESET;

function numberSettings(el) {
    let grouping = NUMBER_PRESET.grouping;
    try {
        const g = JSON.parse(attr(el, "grouping", "null"));
        if (Array.isArray(g) && g.length && g.every((n) => Number.isInteger(n) && n >= -1 && n <= 9)) grouping = g;
    } catch {
        // preset grouping
    }
    return {
        thousands: attr(el, "thousands-sep", NUMBER_PRESET.thousands),
        point: attr(el, "decimal-point", NUMBER_PRESET.point),
        grouping,
    };
}

/** Digit groups from the right, as Odoo's intersperse(): 0 repeats the previous size, -1 stops. */
function grouped(digit, grouping, separator) {
    const part = [];
    let end = digit.length;
    for (let i = 0; i < grouping.length && end > 0; i++) {
        let size = grouping[i];
        if (size === -1 || (size === 0 && i === 0)) break;
        if (size === 0) size = grouping[--i];
        part.unshift(digit.slice(Math.max(0, end - size), end));
        end -= size;
    }
    if (end > 0) part.unshift(digit.slice(0, end));
    return part.join(separator);
}

export function thousands(n, decimal) {
    const neg = n < 0 && Number(Math.abs(n).toFixed(decimal)) !== 0;
    const [round, fraction] = Math.abs(n).toFixed(decimal).split(".");
    const dot = grouped(round, numberDoc.grouping, numberDoc.thousands);
    return (neg ? "-" : "") + dot + (fraction ? numberDoc.point + fraction : "");
}

export function quantity(n) {
    const s = n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    const d = s.includes(".") ? s.split(".")[1].length : 0;
    return thousands(Number(s), d);
}

const UOM = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan",
    "sepuluh", "sebelas"];

export function inWords(n) {
    if (n < 0) return "minus " + inWords(-n);
    if (n < 12) return n ? UOM[n] : "nol";
    if (n < 20) return `${UOM[n - 10]} belas`;
    if (n < 100) return `${UOM[Math.floor(n / 10)]} puluh` + (n % 10 ? ` ${UOM[n % 10]}` : "");
    if (n < 200) return "seratus" + (n > 100 ? ` ${inWords(n - 100)}` : "");
    if (n < 1000) return `${UOM[Math.floor(n / 100)]} ratus` + (n % 100 ? ` ${inWords(n % 100)}` : "");
    if (n < 2000) return "seribu" + (n > 1000 ? ` ${inWords(n - 1000)}` : "");
    for (const [big, name] of [[1e12, "triliun"], [1e9, "miliar"], [1e6, "juta"], [1e3, "ribu"]]) {
        if (n >= big) {
            const front = Math.floor(n / big);
            const rest = n - front * big;
            return `${inWords(front)} ${name}` + (rest ? ` ${inWords(rest)}` : "");
        }
    }
    return String(n);
}

// Layout primitives
/** Never drops characters. width may be (k) => width of line k (text beside the letterhead logo). */
export function wrapText(text, width) {
    const widthTo = typeof width === "function" ? width : () => width;
    const result = [];
    let currently = "";
    const w = () => {
        const n = widthTo(result.length);
        if (n < 1) fail(_t("column 0 characters wide"));
        return n;
    };
    w();
    for (let word of text.split(" ").filter(Boolean)) {
        while (word.length > w()) {
            if (currently) {
                result.push(currently);
                currently = "";
            }
            const n = w();
            result.push(word.slice(0, n));
            word = word.slice(n);
        }
        if (!word) continue;
        if (currently && currently.length + 1 + word.length > w()) {
            result.push(currently);
            currently = word;
        } else {
            currently = currently ? `${currently} ${word}` : word;
        }
    }
    if (currently || !result.length) result.push(currently);
    return result;
}

function justify(text, width, align) {
    if (text.length > width) fail(_t('text "%s" is wider than its column (%s)', text, width)); // guard
    if (align === "right") return text.padStart(width);
    if (align === "middle") {
        const left = Math.floor((width - text.length) / 2);
        return " ".repeat(left) + text + " ".repeat(width - text.length - left);
    }
    return text.padEnd(width);
}

const line = (text = "", thick = false) => (text ? [[text, thick]] : []);
const long = (b) => b.reduce((n, [t]) => n + t.length, 0);

function child(el, name = null) {
    const out = [];
    for (const n of Array.from(el.childNodes || [])) {
        if (n.nodeType === 1 && (!name || n.tagName === name)) out.push(n);
    }
    return out;
}

const attr = (el, name, preset = "") => (el.hasAttribute(name) ? el.getAttribute(name) : preset);
const correct = (el, name) => ["1", "true", "ya"].includes(attr(el, name).toLowerCase());

// Paper settings (<document> attributes)
function settings(el) {
    const num = (name, preset) => {
        const v = Number(attr(el, name, String(preset)));
        if (!Number.isFinite(v)) fail(_t("attribute %s must be a number", name));
        return v;
    };
    const cpi = num("cpi", 12);
    const lpi = num("lpi", 6);
    // height-cm takes precedence over height (inches)
    const height = el.hasAttribute("height-cm") ? num("height-cm", 0) / 2.54 : num("height", 5.5);
    const width = num("width", 8.0);
    const top = num("margin-top", 1);
    const bottom = num("margin-bottom", 1);
    const leftMm = num("margin-left-mm", 0);
    const quality = attr(el, "quality", "draft").toLowerCase();
    if (!(cpi in CPI)) fail(_t("cpi must be 10, 12, or 17"));
    if (![6, 8].includes(lpi)) fail(_t("lpi must be 6 or 8"));
    if (!(height >= 3 && height <= 22)) fail(_t("paper height must be 3 to 22 inches (7.6 to 55.8 cm)"));
    if (!(width >= 4 && width <= 13.6)) fail(_t("print area width must be 4 to 13.6 inches"));
    if (!(Number.isInteger(top) && top >= 0 && top <= 10)) fail(_t("margin-top must be 0 to 10 lines"));
    // At least 1: a page filled completely and then given a form feed skips a blank sheet.
    if (!(Number.isInteger(bottom) && bottom >= 1 && bottom <= 10)) fail(_t("margin-bottom must be 1 to 10 lines"));
    if (!(leftMm >= 0 && leftMm <= 40)) fail(_t("margin-left-mm must be 0 to 40"));
    if (!QUALITY.includes(quality)) fail(_t("quality must be draft or nlq"));
    const linePage = Math.round(height * lpi);
    if (linePage > 127) fail(_t("paper too tall for this lpi"));
    const left = Math.round((leftMm / 25.4) * CPI[cpi]);
    const column = Math.floor(width * CPI[cpi] + 1e-9) - left;
    if (column < 40) fail(_t("only %s characters per line: reduce the left margin or use a larger cpi", column));
    return { cpi, lpi, quality, linePage, top, bottom, left, column, body: linePage - top - bottom };
}

// Letterhead and closing blocks
const ENTITY = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Odoo Html field text to plain lines. */
export function htmlToLine(html) {
    return String(html ?? "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|h[1-6]|tr)\s*>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => {
            if (k[0] === "#") {
                const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
                return Number.isFinite(n) ? String.fromCodePoint(n) : " ";
            }
            return ENTITY[k.toLowerCase()] ?? " ";
        })
        .split("\n")
        .map(clean)
        .filter(Boolean);
}

/** format="html" can give several lines. */
function lineItem(el, decimal) {
    if (attr(el, "format") !== "html") {
        const v = valueItem(el, decimal);
        return v ? [v] : [];
    }
    const discard = clean(attr(el, "drop")).toLowerCase();
    return htmlToLine(el.textContent).filter((b) => !discard || b.toLowerCase() !== discard);
}

function valueItem(el, decimal) {
    const f = attr(el, "format");
    const raw = el.textContent;
    let v = clean(raw);
    if (f === "money" || f === "qty") {
        const n = numeric(raw, `<${el.tagName} format="${f}">`);
        if (n === null) v = "";
        else if (f === "money") v = thousands(n, decimal);
        else v = quantity(n);
    } else if (f && f !== "html") {
        fail(_t('format "%s" unknown (use money, qty, or html)', f));
    }
    if (v) v = clean(attr(el, "prefix") + v + attr(el, "suffix"));
    return v;
}

/** One side of a block: aligned labels, values with a hanging indent. width may be (i) => width of line i. */
function side(items, width, docDecimal) {
    const widthDi = typeof width === "function" ? width : () => width;
    // label only on the first line of a multi-line html item
    const content = items.flatMap((el) => lineItem(el, docDecimal).map((v, i) => ({ el, v, continued: i > 0 })));
    const labeled = content.filter((x) => x.el.hasAttribute("label"));
    // label texts stay fixed in the markup (large/data.js) and are translated here, where their width is measured
    const L = Math.max(0, ...labeled.map((x) => clean(_t(attr(x.el, "label"))).length));
    const numericW = Math.max(0, ...content.filter((x) => ["money", "qty"].includes(attr(x.el, "format")))
        .map((x) => x.v.length));
    const out = [];
    for (const { el, v, continued } of content) {
        const thick = correct(el, "bold");
        const align = attr(el, "align", "left");
        if (el.hasAttribute("label")) {
            const label = continued ? "" : clean(_t(attr(el, "label")));
            const initial = (label ? label.padEnd(L) + " : " : " ".repeat(L + 3));
            const start = out.length;
            const w = widthDi(start) - initial.length;
            if (w < 1) fail(_t('label "%s" too long for its block', label));
            const numericFormat = ["money", "qty"].includes(attr(el, "format"));
            if (numericFormat && v.length > w) fail(_t("number %s does not fit in its block: widen the block or use a larger cpi", v));
            const slice = numericFormat ? [v.padStart(Math.min(numericW, w))]
                : wrapText(v, (k) => widthDi(start + k) - initial.length);
            slice.forEach((p, i) => out.push(line((i ? " ".repeat(initial.length) : initial) + p, thick)));
        } else {
            const start = out.length;
            if (["money", "qty"].includes(attr(el, "format")) && v.length > widthDi(start)) {
                fail(_t("number %s does not fit in its block", v));
            }
            wrapText(v, (k) => widthDi(start + k))
                .forEach((p, k) => out.push(line(justify(p, widthDi(start + k), align), thick)));
        }
    }
    return out;
}

/** Column i starts at position initial[i]. */
function mergeColumn(column, initial) {
    const out = [];
    const height = Math.max(0, ...column.map((k) => k.length));
    for (let i = 0; i < height; i++) {
        const b = [];
        let pos = 0;
        column.forEach((k, j) => {
            const seg = k[i] || [];
            if (!seg.length) return;
            if (initial[j] > pos) b.push([" ".repeat(initial[j] - pos), false]);
            b.push(...seg);
            pos = initial[j] + long(seg);
        });
        out.push(b);
    }
    return out;
}

// Same code in dm_invoice_do_format dotmatrix/render.js: change both.
// Logo box at the top left, unlabelled <left> lines beside it. Sizes are tried from height-max lines down to
// 1 x 2 characters; the first that keeps the block no taller (match) wins. First pass indents all letterhead
// lines; second pass narrows only the lines beside the box. Nothing fits: null, printed without the logo.
function installLogo(logoEl, leftEl, widthLeft, match, docDecimal, option) {
    const limit = (name, preset, min, max) => {
        const v = Math.round(Number(attr(logoEl, name, String(preset))));
        return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : preset;
    };
    const tMax = limit("height-max", 3, 1, 6);
    const wMax = limit("width-max", 20, 2, 40);
    const n = leftEl.findIndex((k) => k.hasAttribute("label"));
    const letterhead = n < 0 ? leftEl : leftEl.slice(0, n);
    const rest = n < 0 ? [] : leftEl.slice(n);
    for (const border of [false, true]) {
        for (let t = tMax; t >= 1; t--) {
            const ideal = Math.max(2, Math.min(wMax, Math.round(option.ratio * (t / option.lpi) * option.cpiColumn)));
            for (let w = ideal; w >= 2; w--) {
                const shift = w + 1;
                if (widthLeft(0) - shift < 8) continue;          // letterhead text next to the logo too narrow
                const beside = (i) => !border || i < t;
                const top = side(letterhead, (i) => widthLeft(i) - (beside(i) ? shift : 0), docDecimal)
                    .map((b, i) => (beside(i) ? [[" ".repeat(shift), false], ...b] : b));
                while (top.length < t) top.push(line(" ".repeat(shift)));
                const left = [...top, ...side(rest, (i) => widthLeft(i + top.length), docDecimal)];
                if (match(left)) return { left, logo: { width: w, height: t } };
            }
        }
    }
    return null;
}

function block(el, W, docDecimal, ctx = null) {
    const percent = Number(attr(el, "right", "40"));
    if (!(percent >= 10 && percent <= 90)) fail(_t("<block right> must be 10 to 90 (percent)"));
    const wRight = Math.max(20, Math.round((W * percent) / 100));
    const distance = 2;
    const leftEl = child(el, "left");
    // only when compose() got {logo} (DmPOS can print it) and no logo is placed yet
    const logoEl = ctx && ctx.logoOption && !ctx.logo ? child(el, "logo")[0] : null;
    /** Uses the logo only at a size that does not make the block taller. */
    const usingLogo = (assemble, widthLeft) => {
        const regular = assemble(side(leftEl, widthLeft, docDecimal));
        const logo = logoEl ? installLogo(logoEl, leftEl, typeof widthLeft === "function" ? widthLeft : () => widthLeft,
            (left) => assemble(left).length <= regular.length, docDecimal, ctx.logoOption) : null;
        if (!logo) return regular;
        ctx.logoBlock = { line: 0, ...logo.logo };
        return assemble(logo.left);
    };
    // dm_receipt addition: <middle> third column (<block middle="36"> = width percent); absent, same as the invoice.
    const middleEl = child(el, "middle");
    if (middleEl.length) {
        const pMiddle = Number(attr(el, "middle", "35"));
        if (!(pMiddle >= 10 && pMiddle <= 80)) fail(_t("<block middle> must be 10 to 80 (percent)"));
        const wMiddle = Math.round((W * pMiddle) / 100);
        const wLeft3 = W - wRight - wMiddle - 2 * distance;
        if (wLeft3 < 10) fail(_t("three-column block too narrow"));
        const middle = side(middleEl, wMiddle, docDecimal);
        const right3 = side(child(el, "right"), wRight, docDecimal);
        return usingLogo((left) => mergeColumn([left, middle, right3],
            [0, wLeft3 + distance, wLeft3 + distance + wMiddle + distance]), wLeft3);
    }
    const wLeft = W - wRight - distance;
    if (wLeft < 10) fail(_t("block too narrow"));
    const right = side(child(el, "right"), wRight, docDecimal);
    return usingLogo((left) => {
        const out = [];
        for (let i = 0; i < Math.max(left.length, right.length); i++) {
            const k = left[i] || [];
            const n = right[i] || [];
            const b = [...k];
            if (n.length) {
                b.push([" ".repeat(wLeft - long(k) + distance), false]);
                b.push(...n);
            }
            out.push(b);
        }
        return out;
    }, wLeft);
}

// Same code as columnSign in dm_invoice_do_format dotmatrix/render.js: change both.
// name[i] (<column name>) replaces that column's signature line, centred; a long name wraps, never cut.
function columnSign(label, name, W, height) {
    const w = Math.floor(W / label.length);
    if (w < 6) return null;
    const linePerColumn = (cut) => {
        const h = Math.max(...cut.map((p) => p.length));
        const out = [];
        for (let i = 0; i < h; i++) {
            out.push(line(cut.map((p) => justify(p[i] || "", w, "middle")).join("").trimEnd()));
        }
        return out;
    };
    // no "Date:" label: in a narrow column it would only become "Date:___"
    const stroke = "_".repeat(Math.max(4, Math.min(22, w - 2)));
    return [
        ...linePerColumn(label.map((l) => wrapText(l, w - 1))),
        ...Array.from({ length: height }, () => []),
        ...linePerColumn(name.map((n) => (n ? wrapText(n, w - 1) : [stroke]))),
    ];
}

// <signature>: <column> signatures, <right> totals right-aligned at the paper edge beside them.
// Numbers never wrap: when the signature columns get too narrow, the totals go above them.
function markHand(el, W, docDecimal) {
    const column = child(el, "column");
    const label = column.map((k) => clean(k.textContent));
    const name = column.map((k) => clean(attr(k, "name")));
    const height = Number(attr(el, "height", "3"));
    if (!(Number.isInteger(height) && height >= 1 && height <= 10)) fail(_t("<signature height> 1 to 10"));
    // natural width of the totals, not wrapped
    const total = side(child(el, "right"), W, docDecimal).map((b) => [[b.map(([t]) => t).join("").trimEnd(), b.some(([, tb]) => tb)]]);
    const wTotal = Math.max(0, ...total.map(long));
    const alignRight = (b, w) => [[b[0][0].padStart(w), b[0][1]]];
    if (!label.length) return total.map((b) => alignRight(b, W));
    const DISTANCE = 2;
    const MIN_COLUMN = 9;                       // short label + signature line
    const wSign = wTotal ? W - wTotal - DISTANCE : W;
    if (wTotal && Math.floor(wSign / label.length) >= MIN_COLUMN) {
        const sign = columnSign(label, name, wSign, height);
        const out = [];
        for (let i = 0; i < Math.max(sign.length, total.length); i++) {
            const k = sign[i] || [];
            const b = [...k];
            if (total[i]) {
                b.push([" ".repeat(W - wTotal - long(k)), false]);
                b.push(...alignRight(total[i], wTotal));
            }
            out.push(b);
        }
        return out;
    }
    const sign = columnSign(label, name, W, height);
    if (!sign) fail(_t("too many signature columns for the paper width"));
    return [...total.map((b) => alignRight(b, W)), ...sign];
}

function part(el, W, docDecimal, ctx = null) {
    const out = [];
    for (const item of child(el)) {
        const t = item.tagName;
        if (t === "empty") {
            const n = Number(attr(item, "amount", "1"));
            for (let i = 0; i < n; i++) out.push([]);
        } else if (t === "stroke") {
            out.push(line((clean(attr(item, "character", "-")) || "-").slice(0, 1).repeat(W)));
        } else if (t === "text") {
            for (const v of lineItem(item, docDecimal)) {
                for (const p of wrapText(v, W)) {
                    out.push(line(justify(p, W, attr(item, "align", "left")), correct(item, "bold")));
                }
            }
        } else if (t === "block") {
            const initial = out.length;
            out.push(...block(item, W, docDecimal, ctx));
            if (ctx && ctx.logoBlock && !ctx.logo) ctx.logo = { ...ctx.logoBlock, line: initial + ctx.logoBlock.line };
        } else if (t === "signature") {
            out.push(...markHand(item, W, docDecimal));
        } else {
            fail(_t("element <%s> unknown in <%s>", t, el.tagName));
        }
    }
    return out;
}

// Table
function table(el, W, docDecimal) {
    let column = child(el, "column").map((k) => ({
        title: clean(attr(k, "title")),
        width: attr(k, "width", "auto"),
        align: attr(k, "align", "left"),
        format: attr(k, "format", "text"),
        zeroEmpty: correct(k, "empty-provided-zero"),
        hide: correct(k, "hide-provided-empty"),
    }));
    if (!column.length) fail(_t("<table> without <column>"));
    const lineEl = child(el, "line");
    let cell = lineEl.map((b, i) => {
        const s = child(b, "cell");
        if (s.length !== column.length) fail(_t("line %s has %s cells, there are %s columns", i + 1, s.length, column.length));
        return s;
    });
    // money with the document decimals (those of the currency)
    const text = column.map((k, j) => {
        const col = cell.map((s) => s[j]);
        if (k.format === "money" || k.format === "qty") {
            const value = col.map((c, i) => numeric(c.textContent, _t("line %s column %s", i + 1, k.title)));
            return value.map((n) => (n === null || (k.zeroEmpty && n === 0) ? ""
                : k.format === "money" ? thousands(n, docDecimal) : quantity(n)));
        }
        if (k.format !== "text") fail(_t('column format "%s" unknown', k.format));
        return col.map((c) => clean(c.textContent));
    });
    const show = column.map((k, j) => !(k.hide && text[j].every((t) => !t)));
    column = column.filter((_, j) => show[j]);
    const content = text.filter((_, j) => show[j]);
    let kept = 0;
    const remainderIdx = [];
    column.forEach((k, j) => {
        if (k.width === "rest") {
            remainderIdx.push(j);
        } else if (k.width === "auto") {
            k.w = Math.max(k.title.length, ...content[j].map((t) => t.length), 1);
            kept += k.w;
        } else {
            const n = Number(k.width);
            if (!(Number.isInteger(n) && n >= 1)) fail(_t('column width "%s" invalid (a number, auto, or rest)', k.width));
            const numericColumn = k.format === "money" || k.format === "qty";
            k.w = Math.max(n, k.title.length, ...(numericColumn ? content[j].map((t) => t.length) : []));
            kept += k.w;
        }
    });
    const gap = column.length - 1;
    const rest = W - kept - gap;
    if (remainderIdx.length) {
        const per = Math.floor(rest / remainderIdx.length);
        const requires = Math.max(MIN_REMAINDER, ...remainderIdx.map((j) => column[j].title.length));
        if (per < requires) {
            fail(_t("table does not fit in %s characters per line (remaining column width %s). " +
                     "Use a larger cpi (e.g. 17), reduce the left margin, or narrow other columns.", W, per));
        }
        remainderIdx.forEach((j, i) => (column[j].w = per + (i === 0 ? rest - per * remainderIdx.length : 0)));
    } else if (rest < 0) {
        fail(_t("table %s characters wide, paper only %s. Use a larger cpi.", kept + gap, W));
    } else if (rest > 0 && correct(el, "rest-align")) {
        // dm_receipt addition: rest-align="1" without a "rest" column shares the rest equally, extra to the left.
        const per = Math.floor(rest / column.length);
        const more = rest - per * column.length;
        column.forEach((k, j) => (k.w += per + (j < more ? 1 : 0)));
    }
    const title = [
        line("-".repeat(W)),
        line(column.map((k) => justify(k.title, k.w, k.align)).join(" ").trimEnd(), true),
        line("-".repeat(W)),
    ];
    const blockLine = content[0].map((_, i) => {
        const cut = column.map((k, j) => wrapText(content[j][i], k.w));
        const h = Math.max(...cut.map((p) => p.length));
        const out = [];
        for (let r = 0; r < h; r++) {
            out.push(line(column.map((k, j) => justify(cut[j][r] || "", k.w, k.align)).join(" ").trimEnd()));
        }
        return out;
    });
    return { title, blockLine };
}

// Document
/**
 * @param {(s: string) => Document} parse  DOMParser in the browser, xmldom in tests
 * @param {{logo?: {ratio: number}}} option  ratio = image width / height; without logo, <logo> is ignored
 * @returns {{settings, number, page, logo: ?{line, column, width, height}}} logo: box position on every page
 */
export function compose(xmlText, parse, option = {}) {
    const doc = parse(cleanXml(xmlText).trim());
    const error = doc.getElementsByTagName("parsererror");
    if (error.length) fail(_t("markup is not valid XML: %s", clean(error[0].textContent).slice(0, 200)));
    const root = doc.documentElement;
    if (!root || root.tagName !== "document") fail(_t("markup must have <document> as its root"));
    const st = settings(root);
    const W = st.column;
    const docDecimal = Number(attr(root, "decimal", "2"));
    numberDoc = numberSettings(root);
    const number = clean(attr(root, "number"));

    const letterheadEl = child(root, "letterhead")[0];
    const tabEl = child(root, "table")[0];
    const closeEl = child(root, "closing")[0];
    const ctx = option.logo ? { logoOption: { ratio: option.logo.ratio, cpiColumn: CPI[st.cpi], lpi: st.lpi }, logo: null } : null;
    const letterhead = letterheadEl ? part(letterheadEl, W, docDecimal, ctx) : [];
    const { title, blockLine } = tabEl ? table(tabEl, W, docDecimal) : { title: [], blockLine: [] };
    const closing = closeEl ? part(closeEl, W, docDecimal) : [];
    // dm_receipt addition: <foot> replaces the "number  Page x/y" line; with several pages "Pg. x/y" goes at the
    // right of its first line when it fits.
    const footerEl = child(root, "foot")[0];
    const footer = footerEl ? part(footerEl, W, docDecimal) : null;
    const nFooter = footer ? Math.max(1, footer.length) : 1;

    // <closing repeat="1"> prints the closing on every page; otherwise only on the last.
    const repeat = closeEl ? correct(closeEl, "repeat") : false;
    const capacity = st.body - letterhead.length - title.length - nFooter - (repeat ? closing.length : 0);
    if (capacity < 1 || capacity < (repeat ? 1 : closing.length)) {
        fail(_t("page too short: letterhead %s + table title %s + closing " +
                 "%s + %s lines of %s > %s lines available. " +
                 "Reduce the letterhead/closing contents, use lpi 8, or check the paper height.",
                 letterhead.length, title.length, closing.length, nFooter, footer ? _t("footer") : _t("page number"), st.body));
    }
    const page = [[]];
    let occupied = 0;
    // the last item moves with the closing, so the last page never holds totals alone
    const requiresEnd = repeat ? 0 : closing.length;
    for (const [j, b] of blockLine.entries()) {
        const enough = j === blockLine.length - 1 ? requiresEnd : 0;
        for (let i = 0; i < b.length;) {
            if (occupied === capacity || (i === 0 && b.length + enough <= capacity && occupied + b.length + enough > capacity && occupied > 0)) {
                page.push([]);          // the item moves whole; one taller than a page continues
                occupied = 0;
            }
            const load = Math.min(b.length - i, capacity - occupied);
            page[page.length - 1].push(...b.slice(i, i + load));
            occupied += load;
            i += load;
        }
    }
    if (!repeat && occupied + closing.length > capacity) {
        page.push([]);
        occupied = 0;
    }
    if (page.length > 60) fail(_t("document longer than 60 pages"));

    const result = page.map((content, i) => {
        const end = repeat || i === page.length - 1 ? closing : [];
        const h = [...letterhead, ...title, ...content];
        while (h.length < st.body - nFooter - end.length) h.push([]);
        h.push(...end);
        if (footer) {
            const k = footer.length ? footer.map((b) => [...b]) : [[]];
            if (page.length > 1) k[0] = pastePage(k[0], _t("Pg. %s/%s", i + 1, page.length), W);
            h.push(...k);
        } else {
            const pg = _t("Page %s/%s", i + 1, page.length);
            const leftText = number.length + pg.length + 1 <= W ? number : "";
            h.push(line(leftText.padEnd(W - pg.length) + pg));
        }
        if (h.length !== st.body || h.some((b) => long(b) > W)) fail(_t("internal layout error"));
        // left margin keeps text off the perforated strip; trailing spaces are not sent
        return h.map((b) => (b.length && long(b) ? [[" ".repeat(st.left) + b[0][0], b[0][1]], ...b.slice(1)] : []))
            .map((b) => {
                if (!b.length) return b;
                const endSeg = b[b.length - 1];
                return [...b.slice(0, -1), [endSeg[0].trimEnd(), endSeg[1]]].filter(([t]) => t);
            });
    });
    const logo = ctx && ctx.logo ? { ...ctx.logo, column: st.left } : null;
    return { settings: st, number, page: result, logo };
}

/** Returns the line unchanged when the text does not fit. */
function pastePage(b, text, W) {
    const segs = b.map(([t, tb]) => [t, tb]);
    while (segs.length && !segs[segs.length - 1][0].trim()) segs.pop();
    if (segs.length) segs[segs.length - 1] = [segs[segs.length - 1][0].trimEnd(), segs[segs.length - 1][1]];
    const len = long(segs);
    if (len + 1 + text.length > W) return b;
    return [...segs, [" ".repeat(W - len - text.length) + text, false]];
}

/** Payload for DmPOS /dmpos/dotmatrix; image {w, h, gray} of the logo box gives version 3, else version 2. */
export function toPayload(result, image = null) {
    const st = result.settings;
    const logo = result.logo && image ? { ...result.logo, w: image.w, h: image.h, gray: image.gray } : null;
    return {
        dmpos_dotmatrix: logo ? VERSION_PAYLOAD_LOGO : VERSION_PAYLOAD,
        title: result.number,
        cpi: st.cpi,
        lpi: st.lpi,
        quality: st.quality,
        line_page: st.linePage,
        margin_upper: st.top,
        page: result.page,
        ...(logo ? { logo } : {}),
    };
}

/** Logo box from compose() in inches. */
export function sizeLogoInch(result) {
    const st = result.settings;
    return { width: result.logo.width / CPI[st.cpi], height: result.logo.height / st.lpi };
}

/** For tests and messages. */
export function toText(result) {
    return result.page
        .map((h) => h.map((b) => b.map(([t]) => t).join("")).join("\n"))
        .join("\n" + "=".repeat(20) + "\n");
}
