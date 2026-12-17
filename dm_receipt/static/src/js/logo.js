// Receipt logo as greyscale for DmPOS (1 byte per pixel, 0 black - 255 white), shared by the cashier screen and
// the Settings preview so both use the same image. DmPOS shrinks and dithers it and checks the data again.
import { mmSince } from "@dm_receipt/settings/schema";

const MAX_PIXEL = 1200;               // small receipt image side (LOGO_RECEIPT_MAX of DmPOS)
const PIXEL_PER_MM = 8;                // small receipt: 203 dpi, the finest receipt printer density
export const LOGO_DPI = 240;            // large receipt: payload version 3 (dotmatrix._read_logo of DmPOS)
// One printer dot in image pixels: TM-U220 0.16 x 0.35 mm (coarsest receipt printer); 9-pin dot matrix 120 x 72 dpi.
const DOT_SMALL = { x: PIXEL_PER_MM * 0.1585, y: PIXEL_PER_MM * 0.3528 };
const DOT_BIG = { x: LOGO_DPI / 120, y: LOGO_DPI / 72 };
const LIMIT_BORDER = 192;                 // outline: Sobel channel gradient (|gx| + |gy|), = difference of ±48 between the two sides

// Same code in dm_invoice_do_format static/src/dotmatrix/logo_style.js: change both.
// style "original" (and unknown): brightness; "stroke": per-channel Sobel outline. dot: one printer dot in image pixels.
export function handleLogo(rgba, w, h, style = "original", dot = { x: 1, y: 1 }) {
    const n = w * h;
    const gray = new Uint8Array(n);
    if (style !== "stroke") {
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            gray[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
        }
        return gray;
    }
    // Channels with a 1-pixel white frame: logo edges that touch the image border still get an outline.
    const W = w + 2;
    const channel = [0, 1, 2].map((c) => {
        const k = new Uint8Array(W * (h + 2)).fill(255);
        for (let y = 0; y < h; y++) {
            for (let x = 0, p = (y * w) * 4 + c, q = (y + 1) * W + 1; x < w; x++, p += 4, q++) k[q] = rgba[p];
        }
        return k;
    });
    const border = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
        for (let x = 0, q = (y + 1) * W + 1; x < w; x++, q++) {
            for (const k of channel) {
                const a = k[q - W - 1], b = k[q - W], c = k[q - W + 1];
                const d = k[q - 1], f = k[q + 1];
                const g = k[q + W - 1], hh = k[q + W], i = k[q + W + 1];
                const gx = c + 2 * f + i - a - 2 * d - g;
                const gy = g + 2 * hh + i - a - 2 * b - c;
                if (Math.abs(gx) + Math.abs(gy) > LIMIT_BORDER) {
                    border[y * w + x] = 1;
                    break;
                }
            }
        }
    }
    // Thicken to ±2 printer dots so the line does not break when DmPOS shrinks it.
    const thick = maxAround(border, w, h, Math.max(0, Math.ceil(dot.x - 1)), Math.max(0, Math.ceil(dot.y - 1)));
    for (let i = 0; i < n; i++) gray[i] = thick[i] ? 0 : 255;
    return gray;
}

/** Max within ±rx / ±ry, in two passes: O(w x h x (rx + ry)). */
function maxAround(a, w, h, rx, ry) {
    const flat = new Uint8Array(a.length);
    for (let y = 0; y < h; y++) {
        const o = y * w;
        for (let x = 0; x < w; x++) {
            let m = 0;
            for (let k = Math.max(0, x - rx), end = Math.min(w - 1, x + rx); k <= end; k++) if (a[o + k] > m) m = a[o + k];
            flat[o + x] = m;
        }
    }
    const result = new Uint8Array(a.length);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let m = 0;
            for (let k = Math.max(0, y - ry), end = Math.min(h - 1, y + ry); k <= end; k++) {
                if (flat[k * w + x] > m) m = flat[k * w + x];
            }
            result[y * w + x] = m;
        }
    }
    return result;
}

/** Rejects when the image is broken or empty. */
export async function loadImage(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("logo image is empty");
    return img;
}

/** Chunked so fromCharCode does not get too many arguments. */
function toBase64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
}

// Draws img whole in a w x h box (left-aligned, vertically centred, white) and converts it by style.
// Outline gets a 1-dot margin: half the line lies outside the shape and would be cut off at the border.
function grayGray(img, w, h, style = "original", dot = { x: 1, y: 1 }) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.imageSmoothingQuality = "high";
    let mx = style === "stroke" ? Math.ceil(dot.x) : 0;
    let my = style === "stroke" ? Math.ceil(dot.y) : 0;
    if (w - 2 * mx < 2 || h - 2 * my < 2) mx = my = 0;
    const scale = Math.min((w - 2 * mx) / img.naturalWidth, (h - 2 * my) / img.naturalHeight);
    const dh = img.naturalHeight * scale;
    g.drawImage(img, mx, (h - dh) / 2, img.naturalWidth * scale, dh);
    return handleLogo(g.getImageData(0, 0, w, h).data, w, h, style, dot);
}

/** Print width in mm, fitted like .receipt-logo in receipt.scss; 5-80 mm is the DmPOS limit. */
export function widthLogoSmall(v, ratio) {
    const mm = Math.min(mmSince(v["logo-width"]), mmSince(v["logo-height"]) * ratio);
    return Math.round(Math.min(80, Math.max(5, mm)) * 100) / 100;
}

function sizeLogoSmall(img, v) {
    const ratio = img.naturalWidth / img.naturalHeight;
    const widthMm = widthLogoSmall(v, ratio);
    let w = Math.min(MAX_PIXEL, Math.max(8, Math.round(widthMm * PIXEL_PER_MM)));
    let h = Math.max(1, Math.round(w / ratio));
    if (h > MAX_PIXEL) {
        h = MAX_PIXEL;
        w = Math.max(1, Math.round(h * ratio));
    }
    return { w, h, widthMm };
}

/** Text mode logo, raw: {gray: Uint8Array, w, h, widthMm}. */
export function grayLogoSmall(img, v) {
    const { w, h, widthMm } = sizeLogoSmall(img, v);
    return { gray: grayGray(img, w, h, v.logo_style, DOT_SMALL), w, h, widthMm };
}

/** Outline method only: PNG data URL shown in the HTML receipt instead of the original logo; otherwise null. */
export function imageLogoSmall(img, v) {
    if (v.logo_style !== "stroke") return null;
    const { gray, w, h } = grayLogoSmall(img, v);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    const data = g.createImageData(w, h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        data.data[p] = data.data[p + 1] = data.data[p + 2] = gray[i];
        data.data[p + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    return canvas.toDataURL("image/png");
}

/** Payload for DmPOS read_logo_receipt: {gray: base64, w, h, width_mm}. */
export function logoReceiptSmall(img, v) {
    const g = grayLogoSmall(img, v);
    return { gray: toBase64(g.gray), w: g.w, h: g.h, width_mm: g.widthMm };
}

// Filled by prepareLogoImage before printing (js/text.js), because js/receipt.js draws synchronously.
const PROCESSED = new Map();
const processed = (v) => v.logo_style === "stroke";
const lockProcessed = (src, v) => `${v.logo_style}|${v["logo-width"]}|${v["logo-height"]}|${src.length}:${src.slice(-64)}`;

/** The processed outline logo when ready, otherwise the original src. */
export function logoImageReady(src, v) {
    return src && processed(v) ? PROCESSED.get(lockProcessed(src, v)) || src : src;
}

/** On failure the original logo is printed. */
export async function prepareLogoImage(src, v) {
    if (!src || !processed(v) || PROCESSED.has(lockProcessed(src, v))) return;
    const result = imageLogoSmall(await loadImage(src), v);
    if (PROCESSED.size >= 8) PROCESSED.delete(PROCESSED.keys().next().value);
    PROCESSED.set(lockProcessed(src, v), result);
}

/** Logo box in inches from sizeLogoInch; same result as imageLogo in dm_invoice_do_format dotmatrix/action.js. */
export function grayLogoBig(img, widthIn, heightIn, style = "original") {
    const w = Math.max(1, Math.round(widthIn * LOGO_DPI));
    const h = Math.max(1, Math.round(heightIn * LOGO_DPI));
    return { gray: grayGray(img, w, h, style, DOT_BIG), w, h };
}

export function logoReceiptBig(img, widthIn, heightIn, style = "original") {
    const g = grayLogoBig(img, widthIn, heightIn, style);
    return { w: g.w, h: g.h, gray: toBase64(g.gray) };
}
