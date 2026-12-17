/** @odoo-module **/
/**
 * Dot-matrix logo styles (x_dm_logo_<doc>_style): original = dot shading, stroke = outline. Also a port of the Pillow
 * resize(LANCZOS) + convert("1") DmPOS uses, so the preview shows the exact 9-pin dots. Same code in dm_receipt:
 * handleLogo / maxAround = js/logo.js, lanczosPil / bilevelPil = settings/dot.js (match Pillow exactly): change both.
 */

const LIMIT_BORDER = 192;                 // stroke: Sobel gradient per channel (|gx| + |gy|), = diff ±48 between two sides

/**
 * Logo on white -> grayscale w*h (0 black - 255 white). dot: one printer dot in image pixels. original (or unknown) =
 * brightness; stroke = Sobel edges per channel, thickened to ±2 printer dots.
 */
export function handleLogo(rgba, w, h, style = "original", dot = { x: 1, y: 1 }) {
    const n = w * h;
    const gray = new Uint8Array(n);
    if (style !== "stroke") {
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            gray[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
        }
        return gray;
    }
    // Channels with a 1-pixel white frame: logo edges touching the image border still get an outline.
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
    // Thicken: the ±2-pixel Sobel line becomes ±2 printer dots (does not break after DmPOS scales it down).
    const thick = maxAround(border, w, h, Math.max(0, Math.ceil(dot.x - 1)), Math.max(0, Math.ceil(dot.y - 1)));
    for (let i = 0; i < n; i++) gray[i] = thick[i] ? 0 : 255;
    return gray;
}

/** Largest value around each pixel (±rx horizontal, ±ry vertical), two passes: O(w x h x (rx + ry)). */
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

// Pillow (DmPOS): Image.resize(LANCZOS) and convert("1") for mode "L"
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

/** Pillow resize LANCZOS, mode "L": horizontal then vertical pass, 22-bit integer coefficients, 8-bit rounding between. */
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

/** Pillow convert("1"), mode "L" (Convert.c tobilevel): integer Floyd-Steinberg in the same order. 1 = black. */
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
