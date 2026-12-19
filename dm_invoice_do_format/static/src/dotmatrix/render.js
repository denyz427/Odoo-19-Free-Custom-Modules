/** @odoo-module **/
/**
 * Dot-matrix renderer: QWeb text-report markup (see views/dotmatrix_invoice.xml) -> fixed-width pages for DmPOS.
 * Rule: no text is ever cut off silently; what cannot fit stops with a clear message. Only Odoo import: _t (texts follow the user's language).
 */
import { _t } from "@web/core/l10n/translation";

export const VERSION_PAYLOAD = 2;
// With a logo: sent only to a DmPOS that says it can print logos. A DmPOS that does not know this version
// rejects it before printing anything, so action.js reprints version 2 without a logo.
export const VERSION_PAYLOAD_LOGO = 3;
const CPI = { 10: 10.0, 12: 12.0, 17: 17.14 };
const QUALITY = ["draft", "nlq"];
const MIN_REMAINDER = 8;

export class ErrorArrangementLayout extends Error {}

function fail(message) {
    throw new ErrorArrangementLayout(message);
}

// Text and numbers
/** One printed ASCII line (accented letters become base letters, the rest is dropped). */
export function clean(text) {
    return String(text ?? "")
        .normalize("NFKD")
        .replace(/\s+/g, " ")
        .replace(/[^\x20-\x7e]/g, "")
        .replace(/ +/g, " ")
        .trim();
}

/** Characters not allowed in XML 1.0 (e.g. ESC in a product name) are replaced by spaces before parsing. */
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

/** Separators of <document> without decimal-point / thousands-sep / grouping (1,234,567.5). */
const NUMBER_PRESET = { point: ".", sep: ",", grouping: [3, 0] };

/** Decimal places from an attribute: an integer 0 to 6, otherwise preset. */
function places(text, preset) {
    const n = Number(text);
    return String(text).trim() !== "" && Number.isInteger(n) ? Math.min(6, Math.max(0, n)) : preset;
}

/** A separator from res.lang as printable ASCII (no-break spaces become spaces). */
function separator(text) {
    return String(text).replace(/\s/g, " ").replace(/[^\x20-\x7e]/g, "");
}

/** Digit groups from the right as Odoo's res.lang grouping: [3,0] every 3, [3,2,0] 3 then every 2. */
function group(digits, grouping, sep) {
    const part = [];
    let rest = digits;
    let saved = rest.length;
    for (const count of grouping) {
        if (!rest || count === -1) break;
        if (count === 0) {
            while (rest) {
                part.unshift(rest.slice(-saved));
                rest = rest.slice(0, -saved);
            }
            break;
        }
        part.unshift(rest.slice(-count));
        rest = rest.slice(0, -count);
        saved = count;
    }
    if (rest) part.unshift(rest);
    return part.join(sep);
}

export function thousands(n, decimal, format = NUMBER_PRESET) {
    const neg = n < 0 && Number(Math.abs(n).toFixed(decimal)) !== 0;
    const [round, fraction] = Math.abs(n).toFixed(decimal).split(".");
    return (neg ? "-" : "") + group(round, format.grouping, format.sep) + (fraction ? format.point + fraction : "");
}

export function quantity(n, format = NUMBER_PRESET) {
    const s = n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    const d = s.includes(".") ? s.split(".")[1].length : 0;
    return thousands(Number(s), d, format);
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

const EN_UNIT = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
    "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const EN_TEN = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

export function inWordsEn(n) {
    if (n < 0) return "Minus " + inWordsEn(-n);
    if (n < 20) return n ? EN_UNIT[n] : "Zero";
    if (n < 100) return EN_TEN[Math.floor(n / 10)] + (n % 10 ? `-${EN_UNIT[n % 10]}` : "");
    if (n < 1000) return `${EN_UNIT[Math.floor(n / 100)]} Hundred` + (n % 100 ? ` ${inWordsEn(n % 100)}` : "");
    for (const [big, name] of [[1e12, "Trillion"], [1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]]) {
        if (n >= big) {
            const front = Math.floor(n / big);
            const rest = n - front * big;
            return `${inWordsEn(front)} ${name}` + (rest ? ` ${inWordsEn(rest)}` : "");
        }
    }
    return String(n);
}

/**
 * Amount in words: lang "id" Indonesian in lower case, otherwise English in Title Case. unit / subunit: the currency's
 * labels; without a unit label the currency code (as given), without a subunit label the fraction as digits (50/100).
 */
export function spelledMoney(value, { lang = "en", unit = "", subunit = "", code = "", decimals = 2 } = {}) {
    const scale = 10 ** decimals;
    const total = Math.round(Math.abs(value) * scale);
    const whole = Math.floor(total / scale);
    const fraction = total % scale;
    const digits = `${String(fraction).padStart(decimals, "0")}/${scale}`;
    if (lang === "id") {
        const u = unit ? unit.toLowerCase() : code;
        const s = subunit.toLowerCase();
        const text = [inWords(whole), u].filter(Boolean).join(" ")
            + (fraction ? " " + (s ? `${inWords(fraction)} ${s}` : digits) : "");
        return (value < 0 && total ? "minus " : "") + text;
    }
    const text = [inWordsEn(whole), unit || code].filter(Boolean).join(" ")
        + (fraction ? " and " + (subunit ? `${inWordsEn(fraction)} ${subunit}` : digits) : "");
    return (value < 0 && total ? "Minus " : "") + text;
}

// Layout primitives
/** Word wrap that never drops a character; width may be a function (k) => width of line k. */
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
    if (text.length > width) fail(_t('text "%s" is wider than its column (%s)', text, width));
    if (align === "right") return text.padStart(width);
    if (align === "middle") {
        const left = Math.floor((width - text.length) / 2);
        return " ".repeat(left) + text + " ".repeat(width - text.length - left);
    }
    return text.padEnd(width);
}

const line = (text = "", bold = false) => (text ? [[text, bold]] : []);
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

// Paper settings (attributes of <document>)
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
    if (!(cpi in CPI)) fail(_t("cpi must be 10, 12 or 17"));
    if (![6, 8].includes(lpi)) fail(_t("lpi must be 6 or 8"));
    if (!(height >= 3 && height <= 22)) fail(_t("paper height must be 3 to 22 inches (7.6 to 55.8 cm)"));
    if (!(width >= 4 && width <= 13.6)) fail(_t("print area width must be 4 to 13.6 inches"));
    if (!(Number.isInteger(top) && top >= 0 && top <= 10)) fail(_t("margin-top must be 0 to 10 lines"));
    // At least 1: a completely filled page followed by a form feed skips one blank sheet.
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

// Letterhead / closing blocks
const ENTITY = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** HTML text (Odoo Html field, sent as text) -> list of plain lines. */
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

/** Lines of one item (format="html" can give several). */
function lineItem(el, num) {
    if (attr(el, "format") !== "html") {
        const v = valueItem(el, num);
        return v ? [v] : [];
    }
    const discard = clean(attr(el, "drop")).toLowerCase();
    const line = htmlToLine(el.textContent).filter((b) => !discard || b.toLowerCase() !== discard);
    const max = Number(attr(el, "max-line", "0"));          // e.g. 1 = first line only
    return max > 0 ? line.slice(0, max) : line;
}

/** num: number format of the document (decimal, point, sep, grouping, currency; see compose). */
function valueItem(el, num) {
    const f = attr(el, "format");
    const raw = el.textContent;
    let v = clean(raw);
    if (f === "money" || f === "qty" || f === "inWords") {
        const n = numeric(raw, `<${el.tagName} format="${f}">`);
        if (n === null) v = "";
        else if (f === "money") v = thousands(n, num.decimal, num);
        else if (f === "qty") v = quantity(n, num);
        // inWords: words-lang, unit, subunit and decimals of the document currency (decimals: those of <document>).
        // Empty labels: the currency code of <document> and the fraction as digits.
        else {
            v = spelledMoney(n, {
                lang: attr(el, "words-lang", "en"),
                unit: attr(el, "unit"),
                subunit: attr(el, "subunit"),
                code: num.currency,
                decimals: places(attr(el, "decimals"), num.decimal),
            });
        }
    } else if (f && f !== "html") {
        fail(_t('unknown format "%s" (use money, qty, inWords or html)', f));
    }
    if (v) v = clean(attr(el, "prefix") + v + attr(el, "suffix"));
    return v;
}

/**
 * One side of a block; width may be a function (i) => width of line i (see left-widen).
 * alignRight: labelled lines end at the right edge, values right-aligned to the longest value;
 * wrapping is unchanged, so the line count stays the same.
 */
function side(items, width, num, alignRight = false) {
    const widthDi = typeof width === "function" ? width : () => width;
    // one html item can become several lines; the label only on its first line
    const content = items.flatMap((el) => lineItem(el, num).map((v, i) => ({ el, v, continued: i > 0 })));
    const labeled = content.filter((x) => x.el.hasAttribute("label"));
    const L = Math.max(0, ...labeled.map((x) => clean(attr(x.el, "label")).length));
    const numericW = Math.max(0, ...content.filter((x) => ["money", "qty"].includes(attr(x.el, "format")))
        .map((x) => x.v.length));
    const out = [];
    const postpone = [];          // alignRight: composed once the value column width is known
    for (const { el, v, continued } of content) {
        const bold = correct(el, "bold");
        const align = attr(el, "align", "left");
        if (el.hasAttribute("label")) {
            const label = continued ? "" : clean(attr(el, "label"));
            const initial = (label ? label.padEnd(L) + " : " : " ".repeat(L + 3));
            const start = out.length;
            const w = widthDi(start) - initial.length;
            if (w < 1) fail(_t('label "%s" is too long for its block', label));
            const numericFormat = ["money", "qty"].includes(attr(el, "format"));
            if (numericFormat && v.length > w) fail(_t("number %s does not fit in its block: widen the block or use a larger cpi", v));
            const slice = numericFormat ? [v.padStart(Math.min(numericW, w))]
                : wrapText(v, (k) => widthDi(start + k) - initial.length);
            slice.forEach((p, i) => {
                const front = i ? " ".repeat(initial.length) : initial;
                if (alignRight) postpone.push({ i: out.length, front, p, bold });
                out.push(alignRight ? null : line(front + p, bold));
            });
        } else {
            const start = out.length;
            if (["money", "qty"].includes(attr(el, "format")) && v.length > widthDi(start)) {
                fail(_t("number %s does not fit in its block", v));
            }
            wrapText(v, (k) => widthDi(start + k))
                .forEach((p, k) => out.push(line(justify(p, widthDi(start + k), align), bold)));
        }
    }
    const wValue = Math.max(0, ...postpone.map((x) => x.p.length));
    for (const { i, front, p, bold } of postpone) {
        const text = front + p.padStart(wValue);
        const space = widthDi(i) - text.length;
        out[i] = space > 0 ? [[" ".repeat(space), false], [text, bold]] : [[text, bold]];
    }
    return out;
}

/** Centres text on composed line b over spaces only (2 free on each side); null if it would touch text. */
function placeMiddle(b, text, bold, W) {
    const DISTANCE = 2;
    if (text.length + 2 * DISTANCE > W) return null;
    const start = Math.floor((W - text.length) / 2);
    const letter = [];
    for (const [t, tb] of b) for (const ch of t) letter.push([ch, tb]);
    while (letter.length < W) letter.push([" ", false]);
    for (let k = start - DISTANCE; k < start + text.length + DISTANCE; k++) {
        if (letter[k][0] !== " ") return null;
    }
    for (let k = 0; k < text.length; k++) letter[start + k] = [text[k], bold];
    const result = [];
    for (const [ch, tb] of letter) {
        const end = result[result.length - 1];
        if (end && end[1] === tb) end[0] += ch;
        else result.push([ch, tb]);
    }
    return result;
}

/**
 * <logo> box at the top left, unlabelled <left> lines beside it, labelled lines below. Sizes go from the
 * biggest down to 1 line x 2 characters; the first that does not make the block taller wins. First pass:
 * all letterhead lines beside the box; second pass: only the lines beside the box get narrower, the rest
 * goes below at normal width. null: nothing fits, the block prints as without <logo>.
 */
function installLogo(logoEl, leftEl, widthLeft, match, num, option) {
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
                if (widthLeft(0) - shift < 8) continue;          // letterhead text beside the logo too narrow
                const beside = (i) => !border || i < t;
                const top = side(letterhead, (i) => widthLeft(i) - (beside(i) ? shift : 0), num)
                    .map((b, i) => (beside(i) ? [[" ".repeat(shift), false], ...b] : b));
                while (top.length < t) top.push(line(" ".repeat(shift)));
                const left = [...top, ...side(rest, (i) => widthLeft(i + top.length), num)];
                if (match(left)) return { left, logo: { width: w, height: t } };
            }
        }
    }
    return null;
}

function block(el, W, num, ctx = null) {
    const percent = Number(attr(el, "right", "40"));
    if (!(percent >= 10 && percent <= 90)) fail(_t("<block right> must be 10 to 90 (percent)"));
    const wRight = Math.max(20, Math.round((W * percent) / 100));
    const distance = 2;
    const wLeft = W - wRight - distance;
    if (wLeft < 10) fail(_t("block too narrow"));
    const right = side(child(el, "right"), wRight, num, true);
    // left-widen="1": below the right content, left lines use the full paper width
    const widen = correct(el, "left-widen");
    const widthLeft = (i) => (widen && i >= right.length ? W : wLeft);
    const leftEl = child(el, "left");
    // <middle> (e.g. RETURN on credit notes): centred on the first line of the block, or on its own
    // line above the block when that line has no room; it never overwrites other text.
    const middleEl = child(el, "middle");
    if (middleEl.length > 1) fail(_t("<block> may contain only one <middle>"));
    const middle = middleEl.length ? clean(middleEl[0].textContent) : "";
    const thickMiddle = middle && correct(middleEl[0], "bold");
    // top = number of separate centre lines above the block
    const assemble = (left) => {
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
        let top = 0;
        if (middle) {
            const fresh = out.length ? placeMiddle(out[0], middle, thickMiddle, W) : null;
            if (fresh) {
                out[0] = fresh;
            } else {
                const upperMiddle = wrapText(middle, W).map((p) => line(justify(p, W, "middle"), thickMiddle));
                out.unshift(...upperMiddle);
                top = upperMiddle.length;
            }
        }
        return { out, top };
    };
    const regular = assemble(side(leftEl, widthLeft, num));
    // <logo>: only when compose() got option.logo (DmPOS can print it), and only the first one
    const logoEl = ctx && ctx.logoOption && !ctx.logo ? child(el, "logo")[0] : null;
    const logo = logoEl ? installLogo(logoEl, leftEl, widthLeft, (left) => assemble(left).out.length <= regular.out.length,
        num, ctx.logoOption) : null;
    if (!logo) return regular.out;
    const result = assemble(logo.left);
    ctx.logoBlock = { line: result.top, ...logo.logo };     // logo box below the separate centre lines, if any
    return result.out;
}

/** Signature columns: label, blank lines, signature line; name[i] (<column name>) replaces that line and wraps. */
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
    // signature line (no "Date:": in a narrow dot-matrix column it would only become "Date:___")
    const stroke = "_".repeat(Math.max(4, Math.min(22, w - 2)));
    return [
        ...linePerColumn(label.map((l) => wrapText(l, w - 1))),
        ...Array.from({ length: height }, () => []),
        ...linePerColumn(name.map((n) => (n ? wrapText(n, w - 1) : [stroke]))),
    ];
}

/**
 * <signature>: <column> signature columns, with optional <right> totals right-aligned at the paper edge
 * beside them. Numbers never wrap: when the columns would get too narrow, the totals go above them.
 */
function markHand(el, W, num) {
    const column = child(el, "column");
    const label = column.map((k) => clean(k.textContent));
    const name = column.map((k) => clean(attr(k, "name")));
    const height = Number(attr(el, "height", "3"));
    if (!(Number.isInteger(height) && height >= 1 && height <= 10)) fail(_t("<signature height> 1 to 10"));
    const total = side(child(el, "right"), W, num).map((b) => [[b.map(([t]) => t).join("").trimEnd(), b.some(([, tb]) => tb)]]);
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

function part(el, W, num, ctx = null) {
    const out = [];
    for (const item of child(el)) {
        const t = item.tagName;
        if (t === "empty") {
            const n = Number(attr(item, "amount", "1"));
            for (let i = 0; i < n; i++) out.push([]);
        } else if (t === "stroke") {
            out.push(line((clean(attr(item, "character", "-")) || "-").slice(0, 1).repeat(W)));
        } else if (t === "text") {
            for (const v of lineItem(item, num)) {
                for (const p of wrapText(v, W)) {
                    out.push(line(justify(p, W, attr(item, "align", "left")), correct(item, "bold")));
                }
            }
        } else if (t === "block") {
            const initial = out.length;
            out.push(...block(item, W, num, ctx));
            if (ctx && ctx.logoBlock && !ctx.logo) ctx.logo = { ...ctx.logoBlock, line: initial + ctx.logoBlock.line };
        } else if (t === "signature") {
            out.push(...markHand(item, W, num));
        } else {
            fail(_t("unknown element <%s> in <%s>", t, el.tagName));
        }
    }
    return out;
}

// Table
/** Lexicographic comparison: [a0, a1, ...] < [b0, b1, ...] */
function moreSmall(a, b) {
    for (let x = 0; x < a.length; x++) {
        if (a[x] !== b[x]) return a[x] < b[x];
    }
    return false;
}

/**
 * Moves the boundary between a flex="1" text column and the width="rest" column (same total width)
 * only if no row of either column gains lines and at least one row gets shorter.
 * Best: shortest table, then fewest wrapped lines, then closest to the original width.
 */
function balanceFlex(column, content) {
    const j = column.findIndex((k) => k.flex && k.format === "text" && k.width !== "rest");
    const s = column.findIndex((k) => k.width === "rest");
    if (j < 0 || s < 0 || !content[0].length) return;
    const L = column[j];
    const N = column[s];
    const T = L.w + N.w;
    const minL = Math.max(1, L.title.length);
    const minN = Math.max(MIN_REMAINDER, N.title.length);
    const compute = (k) => content[j].map((t, i) => [wrapText(t, k).length, wrapText(content[s][i], T - k).length]);
    const base = compute(L.w);
    let best = null;
    for (let k = minL; k <= T - minN; k++) {
        if (k === L.w) continue;
        const h = compute(k);
        let moreGood = false;
        let allowed = true;
        for (let i = 0; i < h.length && allowed; i++) {
            if (h[i][0] > base[i][0] || h[i][1] > base[i][1]) allowed = false;
            else if (h[i][0] < base[i][0] || h[i][1] < base[i][1]) moreGood = true;
        }
        if (!allowed || !moreGood) continue;
        const score = [
            h.reduce((n, [a, b]) => n + Math.max(a, b), 0),
            h.reduce((n, [a, b]) => n + a + b, 0),
            Math.abs(k - L.w),
        ];
        if (!best || moreSmall(score, best.score)) best = { k, score };
    }
    if (best) {
        L.w = best.k;
        N.w = T - best.k;
    }
}

function table(el, W, num) {
    let column = child(el, "column").map((k) => ({
        title: clean(attr(k, "title")),
        width: attr(k, "width", "auto"),
        align: attr(k, "align", "left"),
        format: attr(k, "format", "text"),
        zeroEmpty: correct(k, "empty-provided-zero"),
        distanceLeft: Number(attr(k, "space-left", "1")),       // spaces before this column
        hide: correct(k, "hide-provided-empty"),
        flex: correct(k, "flex"),                         // shares its width with the "rest" column
    }));
    if (!column.length) fail(_t("<table> without <column>"));
    const lineEl = child(el, "line");
    const memo = lineEl.map((b) => clean((child(b, "note")[0] || {}).textContent || ""));
    let cell = lineEl.map((b, i) => {
        const s = child(b, "cell");
        if (s.length !== column.length) fail(_t("row %s has %s cells, there are %s columns", i + 1, s.length, column.length));
        return s;
    });
    // money with the document's decimals (those of its currency)
    const text = column.map((k, j) => {
        const col = cell.map((s) => s[j]);
        if (k.format === "money" || k.format === "qty") {
            const value = col.map((c, i) => numeric(c.textContent, _t("row %s column %s", i + 1, k.title)));
            return value.map((n) => (n === null || (k.zeroEmpty && n === 0) ? ""
                : k.format === "money" ? thousands(n, num.decimal, num) : quantity(n, num)));
        }
        if (k.format !== "text") fail(_t('unknown column format "%s"', k.format));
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
            if (!(Number.isInteger(n) && n >= 1)) fail(_t('invalid column width "%s" (a number, auto or rest)', k.width));
            const numericColumn = k.format === "money" || k.format === "qty";
            k.w = Math.max(n, k.title.length, ...(numericColumn ? content[j].map((t) => t.length) : []));
            kept += k.w;
        }
    });
    column.forEach((k, j) => {
        if (!(Number.isInteger(k.distanceLeft) && k.distanceLeft >= 1 && k.distanceLeft <= 5)) {
            fail(_t('space-left of column "%s" must be 1 to 5', k.title));
        }
        k.gap = j === 0 ? "" : " ".repeat(k.distanceLeft);
    });
    const gap = column.reduce((n, k) => n + k.gap.length, 0);
    const rest = W - kept - gap;
    if (remainderIdx.length) {
        const per = Math.floor(rest / remainderIdx.length);
        const requires = Math.max(MIN_REMAINDER, ...remainderIdx.map((j) => column[j].title.length));
        if (per < requires) {
            fail(_t("the table does not fit in %s characters per line (remaining column width %s). " +
                     "Use a larger cpi (e.g. 17), reduce the left margin, or narrow other columns.", W, per));
        }
        remainderIdx.forEach((j, i) => (column[j].w = per + (i === 0 ? rest - per * remainderIdx.length : 0)));
    } else if (rest < 0) {
        fail(_t("the table is %s characters wide, the paper only %s. Use a larger cpi.", kept + gap, W));
    }
    balanceFlex(column, content);
    // <note> starts at the width="rest" column and runs to the right edge of the table
    let position = 0;
    const start = column.map((k) => {
        const m = position + k.gap.length;
        position = m + k.w;
        return m;
    });
    const startMemo = remainderIdx.length ? start[remainderIdx[0]] : 0;
    const title = [
        line("-".repeat(W)),
        line(column.map((k) => k.gap + justify(k.title, k.w, k.align)).join("").trimEnd(), true),
        line("-".repeat(W)),
    ];
    const blockLine = content[0].map((_, i) => {
        const cut = column.map((k, j) => wrapText(content[j][i], k.w));
        const h = Math.max(...cut.map((p) => p.length));
        const out = [];
        for (let r = 0; r < h; r++) {
            out.push(line(column.map((k, j) => k.gap + justify(cut[j][r] || "", k.w, k.align)).join("").trimEnd()));
        }
        if (memo[i]) {
            for (const p of wrapText(memo[i], W - startMemo)) out.push(line(" ".repeat(startMemo) + p));
        }
        return out;
    });
    // space-line: blank lines after each one-line item except the last, kept in the item's block
    // so a new page never starts blank; wrapped items are already separated and get none.
    const distanceLine = Number(attr(el, "space-line", "0"));
    if (!(Number.isInteger(distanceLine) && distanceLine >= 0 && distanceLine <= 3)) fail(_t("space-line must be 0 to 3"));
    if (distanceLine) {
        blockLine.slice(0, -1).forEach((b) => {
            if (b.length === 1) b.push(...Array.from({ length: distanceLine }, () => []));
        });
    }
    return { title, blockLine };
}

// Document
/**
 * @param {(s: string) => Document} parse  DOMParser in the browser, xmldom in tests
 * @param {{logo?: {ratio: number}}} option  ratio = logo width / height; without logo, <logo> is ignored
 * @returns logo: box position on every page (line from the top of the content, column in characters)
 */
export function compose(xmlText, parse, option = {}) {
    const doc = parse(cleanXml(xmlText).trim());
    const error = doc.getElementsByTagName("parsererror");
    if (error.length) fail(_t("markup is not valid XML: %s", clean(error[0].textContent).slice(0, 200)));
    const root = doc.documentElement;
    if (!root || root.tagName !== "document") fail(_t("the markup root must be <document>"));
    const st = settings(root);
    const W = st.column;
    // decimal = the currency's decimal places (2 without a valid value); separators and grouping from res.lang
    // of the printing user; currency = code printed in words when the currency has no unit label
    const num = {
        decimal: places(attr(root, "decimal"), 2),
        point: separator(attr(root, "decimal-point", NUMBER_PRESET.point)) || ".",
        sep: separator(attr(root, "thousands-sep", NUMBER_PRESET.sep)),
        grouping: (attr(root, "grouping", "[3,0]").match(/-?\d+/g) || []).map(Number),
        currency: clean(attr(root, "currency")),
    };
    const number = clean(attr(root, "number"));

    const letterheadEl = child(root, "letterhead")[0];
    const tabEl = child(root, "table")[0];
    const closeEl = child(root, "closing")[0];
    const ctx = option.logo ? { logoOption: { ratio: option.logo.ratio, cpiColumn: CPI[st.cpi], lpi: st.lpi }, logo: null } : null;
    const letterhead = letterheadEl ? part(letterheadEl, W, num, ctx) : [];
    const { title, blockLine } = tabEl ? table(tabEl, W, num) : { title: [], blockLine: [] };
    const closing = closeEl ? part(closeEl, W, num) : [];
    // <closing-end> (totals, amount in words): last page only, above <closing>; elsewhere the table uses its room
    const endEl = child(root, "closing-end")[0];
    const closingEnd = endEl ? part(endEl, W, num) : [];
    // <foot> (footer per warehouse): last page only, below <closing>, above the page number line
    const footerEl = child(root, "foot")[0];
    const footer = footerEl ? part(footerEl, W, num) : [];

    // <closing repeat="1">: closing on every page; without it, last page only
    const repeat = closeEl ? correct(closeEl, "repeat") : false;
    const capacity = st.body - letterhead.length - title.length - 1 - (repeat ? closing.length : 0); // 1 = page number
    const requiresEnd = closingEnd.length + (repeat ? 0 : closing.length) + footer.length;
    if (capacity < 1 || capacity < requiresEnd) {
        fail(_t("page too short: letterhead %s + table header %s + closing " +
                 "%s + footer %s + 1 page number line > %s lines " +
                 "available. Reduce the letterhead/closing/footer content, use lpi 8, or check the paper height.",
                 letterhead.length, title.length, closing.length + closingEnd.length, footer.length, st.body));
    }
    const page = [[]];
    let occupied = 0;
    blockLine.forEach((b, j) => {
        // the last item moves on with the totals, so the last page never holds totals alone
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
    });
    if (occupied + requiresEnd > capacity) {
        page.push([]);
        occupied = 0;
    }
    if (page.length > 60) fail(_t("document longer than 60 pages"));

    const result = page.map((content, i) => {
        const last = i === page.length - 1;
        const end = [...(last ? closingEnd : []), ...(repeat || last ? closing : []), ...(last ? footer : [])];
        const h = [...letterhead, ...title, ...content];
        while (h.length < st.body - 1 - end.length) h.push([]);
        h.push(...end);
        const pg = _t("Page %s/%s", i + 1, page.length);
        const leftText = number.length + pg.length + 1 <= W ? number : "";
        h.push(line(leftText.padEnd(W - pg.length) + pg));
        if (h.length !== st.body || h.some((b) => long(b) > W)) fail(_t("internal layout error"));
        // left margin: spaces at the start of non-empty lines, away from the perforated strip
        return h.map((b) => (b.length && long(b) ? [[" ".repeat(st.left) + b[0][0], b[0][1]], ...b.slice(1)] : []))
            .map((b) => {                   // trailing spaces need not be sent
                if (!b.length) return b;
                const endSeg = b[b.length - 1];
                return [...b.slice(0, -1), [endSeg[0].trimEnd(), endSeg[1]]].filter(([t]) => t);
            });
    });
    const logo = ctx && ctx.logo ? { ...ctx.logo, column: st.left } : null;
    return { settings: st, number, page: result, logo };
}

/** Body for POST /dmpos/dotmatrix; image {w, h, gray} (grayscale logo box) selects version 3. */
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

/** Logo box size in inches. */
export function sizeLogoInch(result) {
    const st = result.settings;
    return { width: result.logo.width / CPI[st.cpi], height: result.logo.height / st.lpi };
}

/** Plain text of all pages, for tests and messages. */
export function toText(result) {
    return result.page
        .map((h) => h.map((b) => b.map(([t]) => t).join("")).join("\n"))
        .join("\n" + "=".repeat(20) + "\n");
}
