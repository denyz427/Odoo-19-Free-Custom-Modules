/** Text mode line layout for the Settings preview: a copy of DmPOS's compose_receipt_text() (odoo_epos_bridge.py),
 *  including Python's textwrap.wrap(). Printing is still laid out by DmPOS: change both together. */
import { COLUMN_SMALL, roundEven } from "@dm_receipt/settings/schema";

const TEXT_MAX_ITEMS = 400;
const TEXT_MAX_FIELD = 300;
const TEXT_MAX_LINES = 3000;
const SIZE = ["normal", "height", "width", "large"];
const ALIGN = ["left", "center", "right"];
const SUBSTITUTE = {
    "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-",
    "…": "...", "•": "*", "×": "x", " ": " ", "−": "-", "\t": " ",
    "\r": " ", "\n": " ",
};
const RE_SUBSTITUTE = new RegExp(`[${Object.keys(SUBSTITUTE).join("")}]`, "g");

// Python's textwrap regexes
const WS = "[\\t\\n\\x0b\\x0c\\r ]";
const NWS = "[^\\t\\n\\x0b\\x0c\\r ]";
const W = "[\\p{L}\\p{N}_]";                       // \w Python (str)
const WP = "[\\p{L}\\p{N}_!\"'&.,?]";              // word_punct
const LT = "[\\p{L}\\p{Nl}\\p{No}_]";             // [^\d\W]
const RE_WORD = new RegExp(
    `(${WS}+|(?<=${WP})-{2,}(?=${W})|${NWS}+?(?:-(?:(?<=${LT}{2}-)|(?<=${LT}-${LT}-))(?=${LT}-?${LT})` +
    `|(?=${WS}|$)|(?<=${WP})(?=-{2,}${W})))`, "u");
const RE_SPACE = /[\t\n\x0b\x0c\r]/g;

/** textwrap.wrap(text, width, break_long_words=True, break_on_hyphens=True). */
export function wrap(text, width) {
    const chunks = text.replace(RE_SPACE, " ").split(RE_WORD).filter((c) => c);
    const line = [];
    chunks.reverse();
    while (chunks.length) {
        const cur = [];
        let len = 0;
        if (chunks[chunks.length - 1].trim() === "" && line.length) chunks.pop();
        while (chunks.length) {
            const l = chunks[chunks.length - 1].length;
            if (len + l <= width) {
                cur.push(chunks.pop());
                len += l;
            } else {
                break;
            }
        }
        if (chunks.length && chunks[chunks.length - 1].length > width) {
            const rest = width < 1 ? 1 : width - len;
            if (rest > 0) {
                let end = rest;
                const c = chunks[chunks.length - 1];
                if (c.length > rest) {
                    const h = c.lastIndexOf("-", rest - 1);
                    if (h > 0 && /[^-]/.test(c.slice(0, h))) end = h + 1;
                }
                cur.push(c.slice(0, end));
                chunks[chunks.length - 1] = c.slice(end);
            }
            len = cur.reduce((a, c) => a + c.length, 0);
        }
        if (cur.length && cur[cur.length - 1].trim() === "") cur.pop();
        if (cur.length) line.push(cur.join(""));
    }
    return line;
}

export function sanitizeText(value) {
    let text = value === null || value === undefined ? "" : (typeof value === "boolean"
        ? (value ? "True" : "False") : String(value));
    text = Array.from(text).slice(0, TEXT_MAX_FIELD).join("").replace(RE_SUBSTITUTE, (c) => SUBSTITUTE[c]);
    // Python counts code points, JavaScript UTF-16 units: one mark per non-BMP character keeps widths equal
    return Array.from(text).filter((ch) => ch >= " ").join("").trim().replace(RE_OUTSIDE_BMP, "\uFFFD");
}

const RE_OUTSIDE_BMP = /[\u{10000}-\u{10FFFF}]/gu;
// Characters 0x80-0xFF of the PC437 code page used by the printer (DmPOS: encode("cp437", errors="replace")).
const CP437_UPPER = new Set("\xc7\xfc\xe9\xe2\xe4\xe0\xe5\xe7\xea\xeb\xe8\xef\xee\xec\xc4\xc5\xc9\xe6\xc6\xf4\xf6\xf2\xfb\xf9" +
    "\xff\xd6\xdc\xa2\xa3\xa5\u20a7\u0192\xe1\xed\xf3\xfa\xf1\xd1\xaa\xba\xbf\u2310\xac\xbd\xbc\xa1\xab\xbb\u2591\u2592" +
    "\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500" +
    "\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b" +
    "\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\xdf\u0393\u03c0\u03a3\u03c3\xb5\u03c4\u03a6\u0398\u03a9\u03b4" +
    "\u221e\u03c6\u03b5\u2229\u2261\xb1\u2265\u2264\u2320\u2321\xf7\u2248\xb0\u2219\xb7\u221a\u207f\xb2\u25a0\xa0");

/** Text as it is really printed: characters outside PC437 become "?" (same as the bridge). */
export function textPrintout(text) {
    let out = "";
    for (const ch of String(text)) out += ch < "\x80" || CP437_UPPER.has(ch) ? ch : "?";
    return out;
}

function style(g, defaultAlign = "left") {
    g = g && typeof g === "object" && !Array.isArray(g) ? g : {};
    return {
        size: SIZE.includes(g.size) ? g.size : "normal",
        bold: Boolean(g.bold),
        align: ALIGN.includes(g.align) ? g.align : defaultAlign,
    };
}

const widthStyle = (g, column) => Math.max(1, g.size === "width" || g.size === "large" ? Math.floor(column / 2) : column);

function wrapText(text, width) {
    if (!text) return [];
    const result = wrap(text, Math.max(1, width));
    return result.length ? result : [text.slice(0, width)];
}

/** Python's str.center(): an odd remainder is placed like CPython does. */
function middle(text, width) {
    const marg = width - text.length;
    if (marg <= 0) return text;
    const left = Math.floor(marg / 2) + (marg & width & 1);
    return " ".repeat(left) + text + " ".repeat(marg - left);
}

function cell(text, width, align) {
    text = text.slice(0, Math.max(0, width));
    if (align === "right") return text.padStart(width);
    if (align === "center") return middle(text, width);
    return text.padEnd(width);
}

function leftRight(left, right, width) {
    if (!right) return wrapText(left, width);
    if (right.length >= width) return [...wrapText(left, width), right.slice(-width)];
    const load = width - right.length - 1;
    const line = wrapText(left, load);
    if (!line.length) line.push("");
    return [...line.slice(0, -1), line[line.length - 1].padEnd(width - right.length) + right];
}

function titleColumn(label, width) {
    if (label.length <= width || !label.includes("_")) return wrapText(label, width);
    const i = label.indexOf("_") + 1;
    return [...wrapText(label.slice(0, i), width), ...wrapText(label.slice(i), width)];
}

function intPython(v) {
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === "string" && /^\s*[-+]?\d+\s*$/.test(v)) return parseInt(v, 10);
    return null;
}

function floatPython(v, backup) {
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "number") return v;
    if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
    throw new Error(String(backup));
}

/** Text receipt data -> [style, line] lines. Same code as DmPOS's compose_receipt_text() (reasons in its comments): change both. */
export function composeReceiptText(data, column, columnBig = null) {
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    const styleAll = obj(data.style);
    const space = obj(styleAll.space);
    const col = obj(styleAll.column);
    const out = [];
    columnBig = columnBig || column;

    const g = (name, align = "left") => style(styleAll[name], align);
    const L = (gy) => widthStyle(gy, gy.size === "normal" ? column : columnBig);
    const add = (gy, line) => {
        for (const b of line) out.push([gy, b.slice(0, L(gy))]);
    };
    const empty = (name) => {
        const n = Math.max(0, Math.min(5, intPython(space[name] ?? 0) ?? 0));
        for (let i = 0; i < n; i++) out.push([style({}), ""]);
    };
    const items = (v) => (Array.isArray(v) ? v : []);

    // -- letterhead
    const letterhead = items(data.letterhead).map(sanitizeText).filter(Boolean);
    if (letterhead.length) {
        const gj = g("letterhead_title", "center");
        add(gj, wrapText(letterhead[0], L(gj)));
        const ga = g("letterhead_address", "center");
        for (const b of letterhead.slice(1)) add(ga, wrapText(b, L(ga)));
    }
    empty("afterward_letterhead");
    const warning = sanitizeText(data.warning);
    if (warning) add(style({ bold: true, align: "center" }), wrapText("! " + warning, column));

    // -- item table
    const gi = g("table_content");
    const gh = g("table_title");
    const Wt = Math.min(L(gi), L(gh));
    const LOCK = ["code", "name", "qty", "price", "amount"];
    const TITLE_INITIAL = Object.fromEntries(COLUMN_SMALL.map(([k, title]) => [k, title]));
    const titleIn = obj(col.title);
    const showIn = obj(col.show);
    const title = Object.fromEntries(LOCK.map((k) => [k, sanitizeText(titleIn[k]).slice(0, 20) || TITLE_INITIAL[k]]));
    let shown = LOCK.filter((k) => showIn[k] !== false);
    if (!shown.length) shown = [...LOCK];
    const goods = items(data.line).slice(0, TEXT_MAX_ITEMS).filter((b) => b && typeof b === "object" && !Array.isArray(b));
    const rows = goods.map((b) => Object.fromEntries(
        ["code", "name", "qty", "price", "amount", "discount", "discountPercent"].map((k) => [k, sanitizeText(b[k])])));
    const alignColumn = Object.fromEntries([["code", "left"], ["name", "left"], ["qty", "center"],
        ["price", "right"], ["amount", "right"]].map(([k, d]) => [k, ALIGN.includes(col[k]) ? col[k] : d]));
    const numeric = shown.filter((k) => ["qty", "price", "amount"].includes(k));
    const lettering = shown.filter((k) => ["code", "name"].includes(k));
    const width = {};
    for (const k of numeric) {
        width[k] = Math.max(...rows.map((r) => r[k].length), Math.min(title[k].length, 8), 2);
    }
    const rest = Wt - Object.values(width).reduce((a, b) => a + b, 0) - (shown.length - 1);
    let load = false;
    if (lettering.length && rest >= 4 * lettering.length) {
        let portion;
        try {
            const take = (k, d) => (Object.prototype.hasOwnProperty.call(col, k) ? col[k] : d);
            portion = { code: Math.max(1, floatPython(take("portion_code", 22), "portion")),
                      name: Math.max(1, floatPython(take("portion_name", 30), "portion")) };
        } catch {
            portion = { code: 22, name: 30 };
        }
        const total = lettering.reduce((a, k) => a + portion[k], 0);
        let used = 0;
        lettering.forEach((k, i) => {
            if (i === lettering.length - 1) {
                width[k] = rest - used;
            } else {
                width[k] = Math.max(4, Math.min(rest - 4, roundEven(rest * portion[k] / total)));
                used += width[k];
            }
        });
        load = true;
    } else if (!lettering.length && numeric.length && rest >= 0) {
        const extra = Math.floor(rest / numeric.length);
        const more = rest % numeric.length;
        numeric.forEach((k, i) => (width[k] += extra + (i < more ? 1 : 0)));
        load = true;
    }

    if (load) {
        const lineTable = (s) => {
            const n = Math.max(...shown.map((k) => s[k].length), 1);
            const result = [];
            for (let j = 0; j < n; j++) {
                result.push(shown.map((k) => cell(j < s[k].length ? s[k][j] : "", width[k], alignColumn[k]))
                    .join(" ").trimEnd());
            }
            return result;
        };
        const header = Object.fromEntries(shown.map((k) => [k, titleColumn(title[k], width[k])]));
        const height = Math.max(...Object.values(header).map((v) => v.length));
        add(gh, lineTable(Object.fromEntries(Object.entries(header)
            .map(([k, v]) => [k, [...Array(height - v.length).fill(""), ...v]]))));
        for (const r of rows) {
            add(gi, lineTable(Object.fromEntries(shown.map((k) =>
                [k, k === "code" || k === "name" ? wrapText(r[k], width[k]) : [r[k]]]))));
            if (r.discount) {
                add(g("table_discount"), leftRight(`  Disc. ${r.discountPercent}`.trimEnd(), r.discount, Wt));
            }
        }
    } else {
        for (const r of rows) {
            add(gi, wrapText(["code", "name"].filter((k) => shown.includes(k) && r[k]).map((k) => r[k]).join(" "), Wt));
            add(gi, leftRight(`  ${r.qty} x ${r.price}`, r.amount, Wt));
            if (r.discount) add(gi, leftRight(`  Disc. ${r.discountPercent}`.trimEnd(), r.discount, Wt));
        }
    }
    empty("before_total");

    // -- total & details
    const gt = g("total_goods");
    if (sanitizeText(data.totalGoods)) {
        add(gt, leftRight("Total items bought", sanitizeText(data.totalGoods), L(gt)));
    }
    const stroke = style({});
    add(stroke, ["-".repeat(column)]);
    for (const item of items(data.detail).slice(0, 40)) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        if (item.kind === "separator") {
            add(stroke, ["-".repeat(column)]);
            continue;
        }
        const gr = g(item.kind === "total" ? "total_pay" : "detail");
        add(gr, leftRight(sanitizeText(item.label), sanitizeText(item.value), L(gr)));
    }
    add(stroke, ["-".repeat(column)]);

    // -- closing
    for (const name of ["number", "date", "thanks"]) {
        const content = Array.isArray(data[name]) ? data[name] : [data[name]];
        const line = content.slice(0, 5).map(sanitizeText).filter(Boolean);
        if (line.length) {
            empty(name);
            const gs = g(name, "center");
            for (const b of line) add(gs, wrapText(b, L(gs)));
        }
    }
    const info = items(data.info).map(sanitizeText).filter(Boolean);
    if (info.length) {
        empty("info");
        const gs = g("info", "center");
        for (const b of info) add(gs, wrapText(b, L(gs)));
    }
    const note = items(data.note).map(sanitizeText).filter(Boolean);
    if (note.length) {
        empty("note");
        const gs = g("note");
        for (const b of note) add(gs, wrapText(b, L(gs)));
    }
    return out.slice(0, TEXT_MAX_LINES);
}

/** Preview lines for a monospace font: alignment padding and double width/height flags per line. */
export function linePreview(data, column, columnBig) {
    return composeReceiptText(data, column, columnBig).map(([gy, text]) => {
        const widthDouble = gy.size === "width" || gy.size === "large";
        const heightDouble = gy.size === "height" || gy.size === "large";
        const used = text.length * (widthDouble ? 2 : 1);
        const pad = { left: 0, center: Math.floor((column - used) / 2), right: column - used }[gy.align];
        return { pad: " ".repeat(Math.max(0, pad)), text: textPrintout(text), bold: gy.bold, widthDouble, heightDouble };
    });
}
