/** Settings preview of the dot matrix printout (not used when printing; no Odoo imports). Mirrors DmPOS for the
 *  TM-U220B text and image modes, logos, and LX-310 pages from large/render.js. Exact: character positions,
 *  line and page breaks, bold, size, image dots. Imitated: character shapes. */
import * as textLayout from "@dm_receipt/settings/text_layout";

const MM_PER_INCH = 25.4;

/** Epson TM-U220B. Figures from the python-escpos TM-U220B profile and DmPOS. */
export const TM_U220 = Object.freeze({
    paperMm: 76,
    widthDot: 400,           // print_width_dots 0 = profile: media.width.pixels
    widthPrintoutMm: 63.4,        // profile: media.width.mm (used when not calibrated yet)
    boxDot: 200,           // CALIBRATION_HEIGHT_DOTS: height of the --calibrate box
    boxHeightMm: 70.6,       // 200 rows x 1/72 inch (9-pin pin spacing)
    lineText: 12,             // ESC 2: default line spacing 1/6 inch = 12 dot rows
    pins: 9,                  // character height in dots
    bandLine: 48,             // BAND_ROWS: image band height
    pass: 8,               // ESC * 8 dots (high_density_vertical false)
    diameterMm: 0.35,          // ESTIMATE: pin wire ~0.29 mm, ribbon ink spreads a little
});

/** Epson LX-310, ESC/P draft. */
export const LX_310 = Object.freeze({
    dotPerInchX: 120,        // draft character grid
    dotPerInchY: 72,         // pin spacing 1/72 inch
    pins: 9,
    formWidthInch: 9.5,        // continuous form 9.5 x 5.5 inch
    stripInch: 0.5,            // perforated strips left & right
    holeInch: 5 / 32,        // tractor hole diameter
    distanceHoleInch: 0.5,
    // ESTIMATE: printer's default top-of-form below the perforation; depends on how the paper sits in the tractor
    initialPageMm: 8.5,
    diameterMm: 0.35,          // ESTIMATE, same as the TM-U220
});

const CPI = { 10: 10.0, 12: 12.0, 17: 17.14 };

// width = maximum dots per character. half: TM-U220 half-dot grid (400 per line); a pin cannot
// fire two consecutive half-dot positions, so adjacent dots are dropped.
export const FONT = Object.freeze({
    preset: { name: "7x9", width: 7, half: true },     // printer's built-in font (40 columns)
    A: { name: "9x9", width: 9, half: true },          // ESC ! bit 0 = 0 (33 columns)
    B: { name: "7x9", width: 7, half: true },          // ESC ! bit 0 = 1
    draft: { name: "draft", width: 8, half: false },
});

const restrict = (n, min, max, preset) => (Number.isFinite(Number(n)) && Number(n) > 0
    ? Math.min(max, Math.max(min, Math.trunc(Number(n)))) : preset);

/** DmPOS's _mode_font. */
export function modeFont(font) {
    const f = String(font || "preset").trim().toUpperCase();
    return f === "A" || f === "B" ? f : "preset";
}

/** Python's round(): half to even. */
export function roundPy(x) {
    const b = Math.floor(x);
    const rest = x - b;
    if (rest > 0.5) return b + 1;
    if (rest < 0.5) return b;
    return b % 2 === 0 ? b : b + 1;
}

/** CSS length "63mm" / "180pt" -> mm. null when not an absolute length. */
export function toMm(text) {
    const m = String(text ?? "").trim().match(/^(-?\d+(?:[.,]\d+)?)\s*(mm|pt|cm|in)?$/i);
    if (!m) return null;
    const n = Number(m[1].replace(",", "."));
    const u = (m[2] || "mm").toLowerCase();
    return n * { mm: 1, cm: 10, pt: MM_PER_INCH / 72, in: MM_PER_INCH }[u];
}

/** TM-U220 mm per dot, same as DmPOS's dots_per_mm; uncalibrated (0) = printer profile figures. */
export function distanceDotSmall(cfg = {}) {
    const width = restrict(cfg.print_width_dots, 8, 4096, TM_U220.widthDot);
    const w = Number(cfg.calibration_width_mm) || 0;
    const h = Number(cfg.calibration_height_mm) || 0;
    const calibration = w > 0 && h > 0;
    return {
        widthDot: width,
        x: calibration ? w / width : TM_U220.widthPrintoutMm / TM_U220.widthDot,
        y: calibration ? h / TM_U220.boxDot : TM_U220.boxHeightMm / TM_U220.boxDot,
        calibration,
    };
}

/** Text mode ignores print_width_dots (characters always fill 400 half dots); calibration is only the mm scale. */
export function distanceDotText(cfg = {}) {
    return { ...distanceDotSmall(cfg), widthDot: TM_U220.widthDot };
}

/** Like DmPOS's execute_text: column_text_big applies only to the "preset" font; A/B use column_text for all lines. */
export function columnText(o = {}) {
    const font = modeFont(o.font);
    const column = restrict(o.column, 20, 80, 40);
    return { column, columnBig: font === "preset" ? restrict(o.columnBig, 10, 80, 33) : column, font };
}

// Small receipt text mode
const SIZE = ["normal", "height", "width", "large"];
const ALIGN = ["left", "center", "right"];

/** Text as printed (PC437 code page: other characters become "?"), when text_layout provides it. */
export function textImprinted(text) {
    const f = textLayout.textPrintout;
    return typeof f === "function" ? f(String(text)) : String(text);
}

/** composeReceiptText lines -> TM-U220 dot grid. Each line: y (top dot row), height (dot rows advanced),
 *  x (first dot), cell (character width in dots before x2). */
export function arrangementTextSmall(line, o = {}) {
    const W = restrict(o.widthDot, 8, 4096, TM_U220.widthDot);
    const { column, columnBig, font } = columnText(o);
    const result = [];
    let y = 0;
    for (const [gy, textOriginal] of line || []) {
        const g = gy && typeof gy === "object" ? gy : {};
        const size = SIZE.includes(g.size) ? g.size : "normal";
        const align = ALIGN.includes(g.align) ? g.align : "left";
        // _style_bytes: "preset" font + normal size = NO ESC ! (the printer's built-in font);
        // otherwise ESC ! n, which always selects font A (bit 0 = 0) or B (bit 0 = 1).
        const preset = font === "preset" && size === "normal";
        const letterFont = preset ? "preset" : font === "B" ? "B" : "A";
        const cell = Math.max(4, Math.floor(W / (preset ? column : columnBig)));
        const sx = size === "width" || size === "large" ? 2 : 1;
        const sy = size === "height" || size === "large" ? 2 : 1;
        const text = textImprinted(textOriginal ?? "");
        const n = Array.from(text).length;
        const width = n * cell * sx;
        const x = align === "center" ? Math.floor((W - width) / 2) : align === "right" ? W - width : 0;
        // ESTIMATE: double-height characters (18 dots) exceed the 1/6 inch spacing, so the paper advances by their height
        const height = Math.max(TM_U220.lineText, TM_U220.pins * sy);
        result.push({ y, height, x: Math.max(0, x), cell, sx, sy, bold: Boolean(g.bold), font: letterFont,
                     text, align, size });
        y += height;
    }
    return { widthDot: W, heightDot: y, line: result, column, columnBig, font };
}

// Large receipt
/** DmPOS's dotmatrix.clean: NFKD, control characters -> spaces, non-ASCII dropped. */
export function cleanEscp(text) {
    return String(text ?? "").normalize("NFKD").replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/[^\u0000-\u007f]/g, "");
}

/** compose() pages + settings -> text pieces on the continuous form, like DmPOS's to_escp. Page i starts at
 *  i x linePage / lpi inches: when that differs from the paper height the pages drift, as on the printer. */
export function arrangementBig(page, st = {}) {
    const cpi = CPI[st.cpi] ? Number(st.cpi) : 12;
    const lpi = Number(st.lpi) === 8 ? 8 : 6;
    const linePage = restrict(st.linePage, 10, 127, 33);
    const top = Math.max(0, Math.min(10, Math.trunc(Number(st.top) || 0)));
    const cut = [];
    (page || []).forEach((content, h) => {
        (content || []).forEach((bar, i) => {
            let column = 0;
            for (const seg of bar || []) {
                const text = cleanEscp(seg[0]);
                if (text.trim()) cut.push({ pg: h, line: top + i, column, text, bold: Boolean(seg[1]) });
                column += text.length;
            }
        });
    });
    return {
        cut, cpi, lpi, linePage, top,
        amountPage: (page || []).length,
        widthLetterInch: 1 / CPI[cpi],
        heightLineInch: 1 / lpi,
        longPageInch: linePage / lpi,               // ESC C n
        heightPaperInch: Number(st.heightPaper) > 0 ? Number(st.heightPaper) : 5.5,
    };
}

// Character -> dot pattern
/** ASCII as classic 5x7 dot shapes, 5 columns x 9 pin rows (7-8 = descenders, underline; missing = empty).
 *  Imitates the printer font, not a copy of its ROM; independent of installed fonts. */
const LETTER_5X9 = {
    " ": "",
    "!": "..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..",
    "\"": ".#.#. .#.#. .#.#.",
    "#": ".#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.",
    "$": "..#.. .#### #.#.. .###. ..#.# ####. ..#..",
    "%": "##... ##..# ...#. ..#.. .#... #..## ...##",
    "&": ".##.. #..#. #.#.. .#... #.#.# #..#. .##.#",
    "'": "..#.. ..#.. .#...",
    "(": "...#. ..#.. .#... .#... .#... ..#.. ...#.",
    ")": ".#... ..#.. ...#. ...#. ...#. ..#.. .#...",
    "*": "..... ..#.. #.#.# .###. #.#.# ..#..",
    "+": "..... ..#.. ..#.. ##### ..#.. ..#..",
    ",": "..... ..... ..... ..... ..... .##.. ..#.. .#...",
    "-": "..... ..... ..... #####",
    ".": "..... ..... ..... ..... ..... .##.. .##..",
    "/": "..... ....# ...#. ..#.. .#... #....",
    "0": ".###. #...# #...# #...# #...# #...# .###.",
    "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
    "2": ".###. #...# ....# ...#. ..#.. .#... #####",
    "3": "##### ...#. ..#.. ...#. ....# #...# .###.",
    "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
    "5": "##### #.... ####. ....# ....# #...# .###.",
    "6": "..##. .#... #.... ####. #...# #...# .###.",
    "7": "##### ....# ...#. ..#.. .#... .#... .#...",
    "8": ".###. #...# #...# .###. #...# #...# .###.",
    "9": ".###. #...# #...# .#### ....# ...#. .##..",
    ":": "..... .##.. .##.. ..... .##.. .##..",
    ";": "..... .##.. .##.. ..... .##.. ..#.. .#...",
    "<": "...#. ..#.. .#... #.... .#... ..#.. ...#.",
    "=": "..... ..... ##### ..... #####",
    ">": ".#... ..#.. ...#. ....# ...#. ..#.. .#...",
    "?": ".###. #...# ....# ...#. ..#.. ..... ..#..",
    "@": ".###. #...# ....# .##.# #.#.# #.#.# .###.",
    "A": ".###. #...# #...# #...# ##### #...# #...#",
    "B": "####. #...# #...# ####. #...# #...# ####.",
    "C": ".###. #...# #.... #.... #.... #...# .###.",
    "D": "###.. #..#. #...# #...# #...# #..#. ###..",
    "E": "##### #.... #.... ####. #.... #.... #####",
    "F": "##### #.... #.... ####. #.... #.... #....",
    "G": ".###. #...# #.... #.### #...# #...# .####",
    "H": "#...# #...# #...# ##### #...# #...# #...#",
    "I": ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
    "J": "..### ...#. ...#. ...#. ...#. #..#. .##..",
    "K": "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
    "L": "#.... #.... #.... #.... #.... #.... #####",
    "M": "#...# ##.## #.#.# #.#.# #...# #...# #...#",
    "N": "#...# #...# ##..# #.#.# #..## #...# #...#",
    "O": ".###. #...# #...# #...# #...# #...# .###.",
    "P": "####. #...# #...# ####. #.... #.... #....",
    "Q": ".###. #...# #...# #...# #.#.# #..#. .##.#",
    "R": "####. #...# #...# ####. #.#.. #..#. #...#",
    "S": ".#### #.... #.... .###. ....# ....# ####.",
    "T": "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    "U": "#...# #...# #...# #...# #...# #...# .###.",
    "V": "#...# #...# #...# #...# #...# .#.#. ..#..",
    "W": "#...# #...# #...# #.#.# #.#.# #.#.# .#.#.",
    "X": "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
    "Y": "#...# #...# #...# .#.#. ..#.. ..#.. ..#..",
    "Z": "##### ....# ...#. ..#.. .#... #.... #####",
    "[": ".###. .#... .#... .#... .#... .#... .###.",
    "\\": "..... #.... .#... ..#.. ...#. ....#",
    "]": ".###. ...#. ...#. ...#. ...#. ...#. .###.",
    "^": "..#.. .#.#. #...#",
    "_": "..... ..... ..... ..... ..... ..... ..... ..... #####",
    "`": ".#... ..#.. ...#.",
    "a": "..... ..... .###. ....# .#### #...# .####",
    "b": "#.... #.... #.##. ##..# #...# #...# ####.",
    "c": "..... ..... .###. #.... #.... #...# .###.",
    "d": "....# ....# .##.# #..## #...# #...# .####",
    "e": "..... ..... .###. #...# ##### #.... .###.",
    "f": "..##. .#..# .#... ###.. .#... .#... .#...",
    "g": "..... ..... .#### #...# #...# #...# .#### ....# .###.",
    "h": "#.... #.... #.##. ##..# #...# #...# #...#",
    "i": "..#.. ..... .##.. ..#.. ..#.. ..#.. .###.",
    "j": "...#. ..... ..##. ...#. ...#. ...#. ...#. #..#. .##..",
    "k": "#.... #.... #..#. #.#.. ##... #.#.. #..#.",
    "l": ".##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
    "m": "..... ..... ##.#. #.#.# #.#.# #.#.# #.#.#",
    "n": "..... ..... #.##. ##..# #...# #...# #...#",
    "o": "..... ..... .###. #...# #...# #...# .###.",
    "p": "..... ..... ####. #...# #...# #...# ####. #.... #....",
    "q": "..... ..... .#### #...# #...# #...# .#### ....# ....#",
    "r": "..... ..... #.##. ##..# #.... #.... #....",
    "s": "..... ..... .#### #.... .###. ....# ####.",
    "t": ".#... .#... ###.. .#... .#... .#..# ..##.",
    "u": "..... ..... #...# #...# #...# #..## .##.#",
    "v": "..... ..... #...# #...# #...# .#.#. ..#..",
    "w": "..... ..... #...# #...# #.#.# #.#.# .#.#.",
    "x": "..... ..... #...# .#.#. ..#.. .#.#. #...#",
    "y": "..... ..... #...# #...# #...# #...# .#### ....# .###.",
    "z": "..... ..... ##### ...#. ..#.. .#... #####",
    "{": "...## ..#.. ..#.. .#... ..#.. ..#.. ...##",
    "|": "..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    "}": "##... ..#.. ..#.. ...#. ..#.. ..#.. ##...",
    "~": "..... ..... .#... #.#.# ...#.",
};
const shapeCache = new Map();

/** Uint8Array 5 x 9 (1 = dot), or null when not in LETTER_5X9 (then drawn from the computer font). */
export function shapeLetter(letter) {
    if (shapeCache.has(letter)) return shapeCache.get(letter);
    const pattern = Object.prototype.hasOwnProperty.call(LETTER_5X9, letter) ? LETTER_5X9[letter] : null;
    let bit = null;
    if (pattern !== null) {
        bit = new Uint8Array(5 * TM_U220.pins);
        pattern.split(" ").filter(Boolean).forEach((line, r) => {
            for (let c = 0; c < 5; c++) if (line[c] === "#") bit[r * 5 + c] = 1;
        });
    }
    shapeCache.set(letter, bit);
    return bit;
}

/** 5 x 9 shape -> dots: column c falls at c x (width - 1) / 4, so 9x9 never has two adjacent dots
 *  (half-dot rule). x2 width adds a dot right of each so strokes stay solid. dot = [x, y, ...] in dots. */
export function patternShape(bit, width, sx = 1, sy = 1, bold = false) {
    const distance = (width - 1) / 4;
    const dot = [];
    for (let r = 0; r < TM_U220.pins; r++) {
        for (let c = 0; c < 5; c++) {
            if (!bit[r * 5 + c]) continue;
            for (let a = 0; a < sy; a++) {
                const y = r * sy + a;
                for (let b = 0; b < sx; b++) {
                    const x = c * distance * sx + b * distance;
                    dot.push(x, y);
                    if (bold) dot.push(x + 1, y);
                }
            }
        }
    }
    return { w: Math.ceil((width - 1) * sx + (sx > 1 ? distance : 0) + 1 + (bold ? 1 : 0)), h: TM_U220.pins * sy,
             dot: Float32Array.from(dot) };
}

export const FONT_SCREEN ="Consolas, 'DejaVu Sans Mono', 'Lucida Console', 'Liberation Mono', 'Courier New', monospace";

/** A dot where the average alpha of its box >= threshold (0..1). alfa: RGBA (step 4) or plain alpha (step 1). */
export function sampleDot(alfa, wPx, hPx, column, line, threshold = 0.42, step = 4) {
    const result = new Uint8Array(column * line);
    const off = step === 4 ? 3 : 0;
    for (let r = 0; r < line; r++) {
        const y0 = Math.floor((r * hPx) / line);
        const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * hPx) / line));
        for (let c = 0; c < column; c++) {
            const x0 = Math.floor((c * wPx) / column);
            const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * wPx) / column));
            let s = 0;
            for (let y = y0; y < y1; y++) {
                let p = (y * wPx + x0) * step + off;
                for (let x = x0; x < x1; x++, p += step) s += alfa[p];
            }
            if (s / (255 * (x1 - x0) * (y1 - y0)) >= threshold) result[r * column + c] = 1;
        }
    }
    return result;
}

/** Half-dot rule: within one row, a dot right next to another dot on its right is dropped. */
export function ruleHalf(bit, column, line) {
    const out = bit.slice();
    for (let r = 0; r < line; r++) {
        for (let c = 1; c < column; c++) {
            if (out[r * column + c] && out[r * column + c - 1]) out[r * column + c] = 0;
        }
    }
    return out;
}

/** Base pattern -> printed pattern (x2 doubles columns/rows; bold adds 1 dot right). dot = [column, row, ...] */
export function patternLetter(bit, column, line, sx = 1, sy = 1, bold = false) {
    const w = column * sx + (bold ? 1 : 0);
    const h = line * sy;
    const map = new Uint8Array(w * h);
    for (let r = 0; r < line; r++) {
        for (let c = 0; c < column; c++) {
            if (!bit[r * column + c]) continue;
            for (let a = 0; a < sy; a++) {
                for (let b = 0; b < sx; b++) {
                    const x = c * sx + b;
                    const y = r * sy + a;
                    map[y * w + x] = 1;
                    if (bold) map[y * w + x + 1] = 1;
                }
            }
        }
    }
    const dot = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) if (map[y * w + x]) dot.push(x, y);
    }
    return { w, h, dot: Int16Array.from(dot) };
}

function canvasDefault(w, h) {
    if (typeof document !== "undefined") {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
    }
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
    throw new Error("canvas is required to draw characters");
}

/** Cached character drawer: ASCII from LETTER_5X9, others drawn with the screen font (capital = 7 dots)
 *  and sampled per dot box. o.createCanvas and o.rasterBase are test hooks. */
export function createLetter(o = {}) {
    const cache = new Map();
    const R = 24;                                      // pixels per mm while drawing
    const heavy = o.heavy || "normal";
    const threshold = o.threshold ?? 0.35;
    let ctx = null;
    let canvas = null;
    const sizeFont = new Map();

    function prepare(w, h) {
        if (!canvas) {
            canvas = (o.createCanvas || canvasDefault)(Math.max(w, 64), Math.max(h, 128));
            ctx = canvas.getContext("2d", { willReadFrequently: true });
        }
        if (canvas.width < w || canvas.height < h) {
            canvas.width = Math.max(canvas.width, w);
            canvas.height = Math.max(canvas.height, h);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function rasterCanvas(letter, sp) {
        const wPx = Math.max(4, Math.round(sp.width * sp.jx * R));
        const hPx = Math.max(9, Math.round(TM_U220.pins * sp.jy * R));
        prepare(wPx, hPx);
        const lockSize = `${sp.width}|${sp.jx}|${sp.jy}`;
        let m = sizeFont.get(lockSize);
        if (!m) {
            ctx.font = `${heavy} 100px ${FONT_SCREEN}`;
            const H = ctx.measureText("H");
            const M = ctx.measureText("M");
            const capital = H.actualBoundingBoxAscent || 72;
            const px = (7 * sp.jy * R * 100) / capital;            // capital = 7 dots
            const scale = px / 100;
            const leftM = (M.actualBoundingBoxLeft || 0) * scale;
            const rightM = (M.actualBoundingBoxRight || M.width) * scale;
            const sx = wPx / Math.max(1, leftM + rightM);           // "M" as wide as the grid
            m = { px, sx, tx: wPx / 2 - ((rightM - leftM) / 2) * sx };
            sizeFont.set(lockSize, m);
        }
        ctx.font = `${heavy} ${m.px}px ${FONT_SCREEN}`;
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#000";
        if (letter === "0") {
            // A dotted/slashed screen zero becomes a blob at 9 dots; the printer draws a narrow plain oval
            const sx = m.sx * 0.86;
            ctx.setTransform(sx, 0, 0, 1, wPx / 2 - (ctx.measureText("O").width * sx) / 2, 0);
            ctx.fillText("O", 0, 7 * sp.jy * R);
        } else {
            ctx.setTransform(m.sx, 0, 0, 1, m.tx, 0);
            ctx.fillText(letter, 0, 7 * sp.jy * R);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const data = ctx.getImageData(0, 0, wPx, hPx).data;
        return sampleDot(data, wPx, hPx, sp.width, TM_U220.pins, threshold, 4);
    }

    /** @param sp {font: "preset"|"A"|"B"|"draft", width (dots), jx, jy (mm per dot)} */
    return function pattern(letter, sp, sx = 1, sy = 1, bold = false) {
        const key = `${sp.font}|${sp.width}|${sp.jx.toFixed(4)}|${sp.jy.toFixed(4)}|${sx}${sy}${bold ? 1 : 0}|${letter}`;
        let p = cache.get(key);
        if (p) return p;
        const shape = o.rasterBase ? null : shapeLetter(letter);
        if (letter === " " || letter === "") {
            p = { w: 0, h: 0, dot: new Int16Array(0) };
        } else if (shape) {
            p = patternShape(shape, sp.width, sx, sy, bold);
        } else {
            let bit = (o.rasterBase || rasterCanvas)(letter, sp);
            if ((FONT[sp.font] || FONT.preset).half) bit = ruleHalf(bit, sp.width, TM_U220.pins);
            p = patternLetter(bit, sp.width, TM_U220.pins, sx, sy, bold);
        }
        cache.set(key, p);
        return p;
    };
}

// Ink dots (mm) per receipt kind
class ListingDot {
    constructor(n = 4096) {
        this.a = new Float32Array(n * 2);
        this.n = 0;
    }
    add(x, y) {
        if (this.n * 2 >= this.a.length) {
            const b = new Float32Array(this.a.length * 2);
            b.set(this.a);
            this.a = b;
        }
        this.a[this.n * 2] = x;
        this.a[this.n * 2 + 1] = y;
        this.n++;
    }
    result() {
        return { dot: this.a.subarray(0, this.n * 2), n: this.n };
    }
}

/** Width of a character pattern (dots) for one cell: the font width, but always a 2-dot gap. */
export const widthLetter = (font, cell) => Math.max(3, Math.min((FONT[font] || FONT.preset).width, cell - 2));

/** arrangementTextSmall -> ink dots in mm from the top left of the print area; pattern from createLetter. */
export function dotTextSmall(arrangement, pattern, distance) {
    const d = new ListingDot(16384);
    for (const b of arrangement.line) {
        const sp = { font: b.font, width: widthLetter(b.font, b.cell), jx: distance.x, jy: distance.y };
        let x = b.x;
        for (const ch of b.text) {
            const p = pattern(ch, sp, b.sx, b.sy, b.bold);
            for (let i = 0; i < p.dot.length; i += 2) {
                d.add((x + p.dot[i] + 0.5) * distance.x, (b.y + p.dot[i + 1] + 0.5) * distance.y);
            }
            x += b.cell * b.sx;
        }
    }
    return { ...d.result(), widthMm: arrangement.widthDot * distance.x, heightMm: arrangement.heightDot * distance.y };
}

/** Large receipt -> ink dots in mm: x from the print area's left edge, y from the top of the first sheet.
 *  o.logo: letterhead on every page like DmPOS's ribbon_logo (120 dots per inch across, 72 / lpi per text line). */
export function dotBig(arrangement, pattern, o = {}) {
    const d = new ListingDot(32768);
    const jx = MM_PER_INCH / LX_310.dotPerInchX;
    const jy = MM_PER_INCH / LX_310.dotPerInchY;
    const cellMm = arrangement.widthLetterInch * MM_PER_INCH;
    const lineMm = arrangement.heightLineInch * MM_PER_INCH;
    const pgMm = arrangement.longPageInch * MM_PER_INCH;
    const initial = o.initialPageMm ?? LX_310.initialPageMm;
    const sp = { font: "draft", width: Math.max(3, Math.min(FONT.draft.width, Math.round(cellMm / jx) - 2)), jx, jy };
    for (const slc of arrangement.cut) {
        const y0 = slc.pg * pgMm + initial + slc.line * lineMm;
        let k = slc.column;
        for (const ch of slc.text) {
            if (ch !== " ") {
                const p = pattern(ch, sp, 1, 1, slc.bold);
                const x0 = k * cellMm;
                for (let i = 0; i < p.dot.length; i += 2) {
                    d.add(x0 + (p.dot[i] + 0.5) * jx, y0 + (p.dot[i + 1] + 0.5) * jy);
                }
            }
            k++;
        }
    }
    const lg = o.logo;
    const perLine = 72 / arrangement.lpi;
    if (lg && Number.isInteger(perLine)) {
        const dotLetter = Math.round(120 / CPI[arrangement.cpi]);
        const w = lg.width * dotLetter;
        const h = lg.height * perLine;
        const bit = bilevelPil(lanczosPil(lg.gray, lg.w, lg.h, w, h), w, h);
        const gx = MM_PER_INCH / (dotLetter * CPI[arrangement.cpi]);
        const gy = lineMm / perLine;
        for (let pg = 0; pg < arrangement.amountPage; pg++) {
            const y0 = pg * pgMm + initial + (arrangement.top + lg.line) * lineMm;
            const x0 = lg.column * cellMm;
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) if (bit[y * w + x]) d.add(x0 + (x + 0.5) * gx, y0 + (y + 0.5) * gy);
            }
        }
    }
    return { ...d.result(), jx, jy };
}

// Image mode: Odoo's canvasToRaster + DmPOS's fit_to_printer
/** 19.0: copy of EpsonPrinter.canvasToRaster (point_of_sale epson_printer.js), same calculation order. 1 = black. */
export function rasterOdoo(rgba, w, h) {
    const error = new Float64Array(w * h);           // errors[x][y] -> error[x * h + y]
    const result = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            let old = rgba[idx] * 0.299 + rgba[idx + 1] * 0.587 + rgba[idx + 2] * 0.114;
            old += error[x * h + y];
            old = Math.min(255, Math.max(0, old));
            let fresh;
            if (old < 128) {
                fresh = 0;
                result[y * w + x] = 1;
            } else {
                fresh = 255;
            }
            const e = old - fresh;
            if (e) {
                if (x < w - 1) error[(x + 1) * h + y] += (7 / 16) * e;
                if (x > 0 && y < h - 1) error[(x - 1) * h + y + 1] += (3 / 16) * e;
                if (y < h - 1) error[x * h + y + 1] += (5 / 16) * e;
                if (x < w - 1 && y < h - 1) error[(x + 1) * h + y + 1] += (1 / 16) * e;
            }
        }
    }
    return result;
}

/** DmPOS's trim_white_rows: the first & last rows that have black pixels. */
export function lineContent(bit, w, h) {
    let top = -1;
    let bottom = -1;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (bit[y * w + x]) {
                if (top < 0) top = y;
                bottom = y + 1;
                break;
            }
        }
    }
    return top < 0 ? { top: 0, bottom: h, empty: true } : { top, bottom, empty: false };
}

// Pillow's Image.resize(LANCZOS) for "L" mode images (libImaging/Resample.c)
const PRECISION = 22;                                  // PRECISION_BITS = 32 - 8 - 2

function sinc(x) {
    if (x === 0) return 1;
    x *= Math.PI;
    return Math.sin(x) / x;
}
const lanczos = (x) => (x >= -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0);

/** precompute_coeffs + normalize_coeffs_8bpc. */
export function coefficientLanczos(inSize, outSize) {
    const scale = inSize / outSize;
    const fs = Math.max(1, scale);
    const support = 3 * fs;
    const ksize = Math.ceil(support) * 2 + 1;
    const limit = new Int32Array(outSize * 2);
    const kk = new Int32Array(outSize * ksize);
    const k = new Float64Array(ksize);
    for (let xx = 0; xx < outSize; xx++) {
        const middle = (xx + 0.5) * scale;
        let ww = 0;
        const ss = 1 / fs;
        let xmin = Math.trunc(middle - support + 0.5);
        if (xmin < 0) xmin = 0;
        let xmax = Math.trunc(middle + support + 0.5);
        if (xmax > inSize) xmax = inSize;
        xmax -= xmin;
        for (let x = 0; x < xmax; x++) {
            const w = lanczos((x + xmin - middle + 0.5) * ss);
            k[x] = w;
            ww += w;
        }
        for (let x = 0; x < ksize; x++) {
            let v = x < xmax ? (ww !== 0 ? k[x] / ww : k[x]) : 0;
            v *= 1 << PRECISION;
            kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v) : Math.trunc(0.5 + v);
        }
        limit[xx * 2] = xmin;
        limit[xx * 2 + 1] = xmax;
    }
    return { ksize, limit, kk };
}

const clip8 = (s) => (s >= 2 ** (PRECISION + 8) ? 255 : s <= 0 ? 0 : Math.floor(s / 2 ** PRECISION));

/** Pillow LANCZOS resize: horizontal then vertical pass, 22-bit integer coefficients, 8-bit rounding between. */
export function lanczosPil(src, w, h, w2, h2) {
    const needX = w2 !== w;
    const needY = h2 !== h;
    const kx = coefficientLanczos(w, w2);
    const ky = coefficientLanczos(h, h2);
    const yFirst = ky.limit[0];
    const yLast = ky.limit[h2 * 2 - 2] + ky.limit[h2 * 2 - 1];
    let img = src;
    let iw = w;
    let ih = h;
    let bY = ky.limit;
    if (needX) {
        const height = needY ? yLast - yFirst : h;
        const initial = needY ? yFirst : 0;
        if (needY) {
            bY = ky.limit.slice();
            for (let i = 0; i < h2; i++) bY[i * 2] -= yFirst;
        }
        const out = new Uint8Array(w2 * height);
        const half = 2 ** (PRECISION - 1);
        for (let yy = 0; yy < height; yy++) {
            const line = (yy + initial) * w;
            for (let xx = 0; xx < w2; xx++) {
                const xmin = kx.limit[xx * 2];
                const xmax = kx.limit[xx * 2 + 1];
                const o = xx * kx.ksize;
                let s = half;
                for (let x = 0; x < xmax; x++) s += src[line + x + xmin] * kx.kk[o + x];
                out[yy * w2 + xx] = clip8(s);
            }
        }
        img = out;
        iw = w2;
        ih = height;
    }
    if (!needY) return img;
    const out = new Uint8Array(iw * h2);
    const half = 2 ** (PRECISION - 1);
    for (let yy = 0; yy < h2; yy++) {
        const ymin = bY[yy * 2];
        const ymax = bY[yy * 2 + 1];
        const o = yy * ky.ksize;
        for (let xx = 0; xx < iw; xx++) {
            let s = half;
            for (let y = 0; y < ymax; y++) s += img[(y + ymin) * iw + xx] * ky.kk[o + y];
            out[yy * iw + xx] = clip8(s);
        }
    }
    void ih;
    return out;
}

/** DmPOS's fit_to_printer (no dither): rasterOdoo output -> printer dots; cfg = DmPOS config.json keys. */
export function snugToPrinter(bit, w, h, cfg = {}) {
    const widthPrintout = Number(cfg.print_width_dots) > 0 ? Math.trunc(Number(cfg.print_width_dots)) : TM_U220.widthDot;
    const scalePercent = Math.trunc(Number(cfg.scale_percent ?? 100));
    const target = Math.max(8, Math.trunc((widthPrintout * scalePercent) / 100));
    const wMm = Number(cfg.calibration_width_mm) || 0;
    const hMm = Number(cfg.calibration_height_mm) || 0;
    const density = wMm > 0 && hMm > 0 ? [widthPrintout / wMm, TM_U220.boxDot / hMm] : null;
    const trim = cfg.trim_white ?? true;
    let top = 0;
    let bottom = h;
    if (trim) {
        const t = lineContent(bit, w, h);
        if (!t.empty) ({ top, bottom } = t);
    }
    const ih = bottom - top;
    let sx;
    if (density && (cfg.content_full_width ?? true)) sx = target / w;
    else if (w > target) sx = target / w;
    else sx = 1.0;
    const sy = sx * (density ? density[1] / density[0] : 1.0);
    const w2 = Math.max(1, roundPy(w * sx));
    const h2 = Math.max(1, roundPy(ih * sy));
    // decode_odoo_image: bit 1 = black -> 0, white -> 255
    let gray = new Uint8Array(w * ih);
    for (let i = 0; i < w * ih; i++) gray[i] = bit[top * w + i] ? 0 : 255;
    if (w2 !== w || h2 !== ih) gray = lanczosPil(gray, w, ih, w2, h2);
    let upperR = 0;
    let lowerR = 0;
    if (trim && density) {
        const line = (mm) => {
            const n = Number(mm);
            return Number.isFinite(n) ? Math.max(0, roundPy(n * density[1])) : 0;
        };
        upperR = line(cfg.room_upper_mm ?? 1);
        lowerR = line(cfg.room_lower_mm ?? 1);
    }
    const demand = Math.trunc(Number(cfg.threshold_black ?? 160));
    const threshold = Math.max(1, Math.min(240, Number.isFinite(demand) ? demand : 160));
    const H = h2 + upperR + lowerR;
    const outbound = new Uint8Array(w2 * H);
    for (let i = 0; i < w2 * h2; i++) if (gray[i] < threshold) outbound[upperR * w2 + i] = 1;
    return { bit: outbound, w: w2, h: H, sx, sy, density, dropped: { top, bottom: h - bottom }, threshold };
}

/** Dot rows really advanced: bands of 48 rows (print_image_in_bands), each rounded up to 8-row passes. */
export function linePrintoutImage(h, band = TM_U220.bandLine, pass = TM_U220.pass) {
    let n = 0;
    for (let top = 0; top < h; top += band) n += Math.ceil(Math.min(band, h - top) / pass) * pass;
    return n;
}

/** Pillow's Image.convert("1") (Convert.c tobilevel), same integer calculation order. 1 = black. */
export function bilevelPil(gray, w, h) {
    const result = new Uint8Array(w * h);
    const error = new Int32Array(w + 1);
    for (let y = 0; y < h; y++) {
        const o = y * w;
        let l = 0;
        let l0 = 0;
        let l1 = 0;
        let x = 0;
        for (; x < w; x++) {
            l = gray[o + x] + Math.trunc((l + error[x + 1]) / 16);          // C division: towards zero
            l = l <= 0 ? 0 : l < 256 ? l : 255;                             // CLIP8
            const white = l > 128 ? 255 : 0;
            if (!white) result[o + x] = 1;
            l -= white;
            const l2 = l;
            const d2 = l + l;
            l += d2;
            error[x] = l + l0;
            l += d2;
            l0 = l + l1;
            l1 = l2;
            l += d2;
        }
        error[x] = l0;
    }
    return result;
}

/** Text mode logo (DmPOS's image_logo_receipt; input from js/logo.js grayLogoSmall) -> centred ink dots.
 *  heightMm = paper advanced (bands of 48 rows, passes of 8). */
export function dotLogoSmall(logo, cfg = {}) {
    const j = distanceDotSmall(cfg);
    const width = j.widthDot;
    const perMm = j.calibration ? 1 / j.x : width / TM_U220.widthPrintoutMm;
    const ratio = j.calibration ? j.x / j.y : 1.0;
    const w = Math.max(8, Math.min(width, roundPy(logo.widthMm * perMm)));
    const h = Math.max(1, roundPy((logo.h / logo.w) * w * ratio));
    const bit = bilevelPil(lanczosPil(logo.gray, logo.w, logo.h, w, h), w, h);
    const x0 = Math.floor((width - w) / 2);
    const d = new ListingDot(Math.max(4096, w * 16));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) if (bit[y * w + x]) d.add((x0 + x + 0.5) * j.x, (y + 0.5) * j.y);
    }
    return { ...d.result(), heightMm: linePrintoutImage(h) * j.y };
}

/** Dots a then dots b shifted dyMm down (logo + small receipt text). */
export function mergeDot(a, b, dyMm) {
    const dot = new Float32Array((a.n + b.n) * 2);
    dot.set(a.dot.subarray(0, a.n * 2));
    for (let i = 0; i < b.n * 2; i += 2) {
        dot[a.n * 2 + i] = b.dot[i];
        dot[a.n * 2 + i + 1] = b.dot[i + 1] + dyMm;
    }
    return { dot, n: a.n + b.n };
}

/** Printer image (snugToPrinter) -> ink dots (mm, from the top left of the print area). */
export function dotImage(img, distance) {
    const d = new ListingDot(Math.max(4096, img.w * 64));
    for (let y = 0; y < img.h; y++) {
        const o = y * img.w;
        for (let x = 0; x < img.w; x++) if (img.bit[o + x]) d.add((x + 0.5) * distance.x, (y + 0.5) * distance.y);
    }
    return { ...d.result(), widthMm: img.w * distance.x, heightMm: linePrintoutImage(img.h) * distance.y };
}

// Drawing: paper + ink dots
export const PX_PER_MM = 96 / MM_PER_INCH;          // CSS: 96 pixels per inch
const INK = [24, 26, 40];                          // bluish black ribbon

const kernelCache = new Map();
/** Alpha pattern of one dot (16 sub-pixel positions), with a soft edge and a denser core. */
function kernelDot(rPx) {
    const key = rPx.toFixed(3);
    let k = kernelCache.get(key);
    if (k) return k;
    const S = 4;
    const n = Math.ceil(2 * rPx) + 2;
    const pattern = [];
    for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
            const a = new Uint8Array(n * n);
            const cx = n / 2 - 0.5 + sx / S;
            const cy = n / 2 - 0.5 + sy / S;
            for (let y = 0; y < n; y++) {
                for (let x = 0; x < n; x++) {
                    let count = 0;
                    for (let u = 0; u < 4; u++) {
                        for (let v = 0; v < 4; v++) {
                            const dx = x + (u + 0.5) / 4 - 0.5 - cx;
                            const dy = y + (v + 0.5) / 4 - 0.5 - cy;
                            const r = Math.sqrt(dx * dx + dy * dy) / Math.max(rPx, 0.35);
                            if (r <= 1) count += 0.62 + 0.38 * (1 - r * r);   // denser core
                        }
                    }
                    a[y * n + x] = Math.round((count / 16) * 246);
                }
            }
            pattern.push(a);
        }
    }
    k = { n, pattern, S };
    kernelCache.set(key, k);
    return k;
}

const holder = new WeakMap();      // canvas -> last ImageData (released together with its canvas)

/** Fill all pixels with one colour [r, g, b] (alpha 255). */
function contentColor(d, [r, g, b]) {
    const u = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2);
    const le = new Uint8Array(Uint32Array.of(0x01020304).buffer)[0] === 0x04;
    u.fill(le ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0);
}

/** Stamps all dots with one putImageData: much faster than thousands of arc() calls. o.scale = pixels per mm.
 *  o.paper [r, g, b] fills the paper and skips getImageData (tens of ms on a large canvas), so paper
 *  decorations must be drawn afterwards; without it the dots go over the canvas contents. */
export function capDot(ctx, dot, n, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    if (!W || !H) return;
    if (!n && !o.paper) return;
    const rPx = (o.diameterMm * o.scale) / 2;
    const K = kernelDot(rPx);
    let img;
    if (o.paper) {
        // reuse this canvas's pixel holder when its size is the same (saves allocating tens of MB)
        img = holder.get(ctx.canvas);
        if (!img || img.width !== W || img.height !== H) {
            img = ctx.createImageData(W, H);
            holder.set(ctx.canvas, img);
        }
        contentColor(img.data, o.paper);
    } else {
        img = ctx.getImageData(0, 0, W, H);
    }
    const d = img.data;
    const [ir, ig, ib] = o.ink || INK;
    const half = K.n / 2 - 0.5;
    for (let i = 0; i < n; i++) {
        const fx = o.x0 + dot[2 * i] * o.scale - half;
        const fy = o.y0 + dot[2 * i + 1] * o.scale - half;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        if (x0 < 0 || y0 < 0 || x0 + K.n > W || y0 + K.n > H) continue;
        const pattern = K.pattern[Math.min(K.S - 1, Math.floor((fy - y0) * K.S)) * K.S + Math.min(K.S - 1, Math.floor((fx - x0) * K.S))];
        // uneven ink: each dot is a little different in density (the same every time it is drawn)
        const rand = 214 + (((i * 2654435761) >>> 24) % 42);
        for (let yy = 0; yy < K.n; yy++) {
            let p = ((y0 + yy) * W + x0) * 4;
            const line = yy * K.n;
            for (let xx = 0; xx < K.n; xx++, p += 4) {
                const a0 = pattern[line + xx];
                if (!a0) continue;
                const a = (a0 * rand) >> 8;
                d[p] += ((ir - d[p]) * a) >> 8;
                d[p + 1] += ((ig - d[p + 1]) * a) >> 8;
                d[p + 2] += ((ib - d[p + 2]) * a) >> 8;
            }
        }
    }
    ctx.putImageData(img, 0, 0);
}

export const COLOR_ROLL = Object.freeze([253, 253, 251]);
export const COLOR_FORM = Object.freeze([252, 251, 246]);
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;

/** Roll paper; sizes in mm, s = pixels per mm. o.withoutPaper: capDot already filled the paper colour. */
export function imageRoll(ctx, o) {
    const { s, widthMm, heightMm } = o;
    if (!o.withoutPaper) {
        ctx.fillStyle = css(COLOR_ROLL);
        ctx.fillRect(0, 0, widthMm * s, heightMm * s);
    }
    // cutter marks at the top and bottom
    ctx.fillStyle = "rgba(0,0,0,.06)";
    ctx.fillRect(0, 0, widthMm * s, Math.max(1, 0.3 * s));
    ctx.fillRect(0, heightMm * s - Math.max(1, 0.3 * s), widthMm * s, Math.max(1, 0.3 * s));
}

/** Continuous form: side strips, tear lines, sheet perforations and tractor holes. */
export function imageForm(ctx, o) {
    const { s, sheet, widthInch, heightInch } = o;
    const inch = MM_PER_INCH * s;
    const W = widthInch * inch;
    const H = sheet * heightInch * inch;
    if (!o.withoutPaper) {
        ctx.fillStyle = css(COLOR_FORM);
        ctx.fillRect(0, 0, W, H);
    }
    const strip = LX_310.stripInch * inch;
    ctx.fillStyle = "rgba(120,110,80,.05)";
    ctx.fillRect(0, 0, strip, H);
    ctx.fillRect(W - strip, 0, strip, H);
    ctx.strokeStyle = "rgba(0,0,0,.22)";
    ctx.lineWidth = Math.max(1, 0.15 * s);
    ctx.setLineDash([Math.max(2, 0.8 * s), Math.max(2, 0.8 * s)]);
    ctx.beginPath();
    for (const x of [strip, W - strip]) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, H);
    }
    for (let i = 1; i < sheet; i++) {
        const y = Math.round(i * heightInch * inch) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // tractor holes: every 1/2 inch, 1/4 inch from the edge
    const r = (LX_310.holeInch / 2) * inch;
    ctx.fillStyle = o.background || "#e9e9e6";
    ctx.strokeStyle = "rgba(0,0,0,.18)";
    ctx.lineWidth = Math.max(1, 0.12 * s);
    ctx.beginPath();
    const count = Math.round((sheet * heightInch) / LX_310.distanceHoleInch);
    for (let i = 0; i < count; i++) {
        const y = (i + 0.5) * LX_310.distanceHoleInch * inch;
        for (const x of [0.25 * inch, W - 0.25 * inch]) {
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, Math.PI * 2);
        }
    }
    ctx.fill();
    ctx.stroke();
}
