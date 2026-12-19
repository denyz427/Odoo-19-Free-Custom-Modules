// Dot matrix printout preview for the layout dialog: ink dots on paper at real size, as DmPOS would print.
import { _t } from "@web/core/l10n/translation";
import { formatFloat } from "@web/core/utils/numbers";
import { Component, onMounted, onPatched, onWillUnmount, useRef, useState } from "@odoo/owl";
import {
    LX_310, PX_PER_MM, TM_U220, COLOR_FORM, COLOR_ROLL, createLetter, capDot, mergeDot, imageForm,
    imageRoll, distanceDotSmall, distanceDotText, snugToPrinter, rasterOdoo, arrangementBig, arrangementTextSmall, dotBig,
    dotImage, dotLogoSmall, dotTextSmall,
} from "@dm_receipt/settings/dot";
import { PAPER } from "@dm_receipt/large/data";

// Shared so each character's dot pattern is computed once per page.
let renderer = null;
const letter = () => (renderer ||= createLetter());

// Redraw cost grows with pixels: above this, long receipts get lower resolution instead of zoom/HiDPI sharpness.
const MAX_PIXEL = 6e6;
const ROOM_UPPER_MM = 3;
const ROOM_LOWER_MM = 5;
const numeric = (n, d = 1) => formatFloat(Number(n), { digits: [69, d] });

// HTML to canvas exactly as Odoo 19 htmlToCanvas (point_of_sale render_service.js, utils/html-to-image.js),
// down to px font sizes floored minus 0.1 px, so the image mode preview matches the real printout.
const CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g; // eslint-disable-line no-control-regex
let numberTier = 0;

function copyStyle(original, clone) {
    const style = window.getComputedStyle(original);
    const t = clone.style;
    if (!t) return;
    if (style.cssText) {
        t.cssText = style.cssText;
        t.transformOrigin = style.transformOrigin;
        return;
    }
    for (let i = 0; i < style.length; i++) {
        const name = style[i];
        let value = style.getPropertyValue(name);
        if (name === "font-size" && value.endsWith("px")) value = `${Math.floor(parseFloat(value)) - 0.1}px`;
        t.setProperty(name, value, style.getPropertyPriority(name));
    }
}

function copyPseudo(original, clone, pseudo) {
    const style = window.getComputedStyle(original, pseudo);
    const content = style.getPropertyValue("content");
    if (content === "" || content === "none") return;
    const tier = `dm-dot-${++numberTier}`;
    clone.className = `${clone.className} ${tier}`;
    const css = style.cssText
        ? `${style.cssText} content: '${content.replace(/'|"/g, "")}';`
        : Array.from(style).map((n) => `${n}: ${style.getPropertyValue(n)}${style.getPropertyPriority(n) ? " !important" : ""};`).join(" ");
    const st = document.createElement("style");
    st.appendChild(document.createTextNode(`.${tier}:${pseudo}{${css}}`));
    clone.appendChild(st);
}

function clone(node) {
    if (node.nodeType === Node.TEXT_NODE) {
        return document.createTextNode(node.textContent.replace(CONTROL, ""));
    }
    const k = node.cloneNode(false);
    for (const child of node.childNodes) k.appendChild(clone(child));
    if (node.nodeType === Node.ELEMENT_NODE) {
        copyStyle(node, k);
        copyPseudo(node, k, ":before");
        copyPseudo(node, k, ":after");
    }
    return k;
}

function loadImage(url) {
    return new Promise((ok, failed) => {
        const img = new Image();
        img.onload = () => img.decode().then(() => requestAnimationFrame(() => ok(img)), failed);
        img.onerror = () => failed(new Error(_t("the browser could not create the receipt image")));
        img.crossOrigin = "anonymous";
        img.decoding = "async";
        img.src = url;
    });
}

/** The element must already be in the DOM (computed styles are read). */
export async function htmlToCanvas(el) {
    const width = Math.ceil(el.clientWidth);
    const height = Math.ceil(el.clientHeight);
    const k = clone(el);
    k.style.backgroundColor = "#ffffff";
    k.style.width = `${width}px`;
    k.style.height = `${height}px`;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const fo = document.createElementNS(ns, "foreignObject");
    svg.setAttribute("width", `${width}`);
    svg.setAttribute("height", `${height}`);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    fo.setAttribute("width", "100%");
    fo.setAttribute("height", "100%");
    fo.setAttribute("x", "0");
    fo.setAttribute("y", "0");
    fo.setAttribute("externalResourcesRequired", "true");
    svg.appendChild(fo);
    fo.appendChild(k);
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
}

/** kind "text": small text mode (composeReceiptText lines); "image": small image mode, the default slot is the
 *  hidden HTML receipt; "large": large receipt pages from render.js compose(). 1 mm = 1 mm on a 96 dpi screen. */
export class PreviewDot extends Component {
    static template = "dm_receipt.PreviewDot";
    static props = {
        kind: String,
        line: { type: Array, optional: true },
        column: { type: Number, optional: true },
        columnBig: { type: Number, optional: true },
        print: { type: Object, optional: true },
        page: { type: Array, optional: true },
        settings: { type: Object, optional: true },
        logo: { optional: true },           // logo object, or null without a logo
        slots: { type: Object, optional: true },
    };

    setup() {
        this.canvas = useRef("canvas");
        this.source = useRef("source");
        this.state = useState({ zoom: 1, info: "", fail: "" });
        this.raf = 0;
        this.trace = "";
        this.off = false;
        this.busy = false;
        this.again = false;
        this.delay = 0;
        this.resultImage = null;         // last image mode dots, so a zoom change needs no recompute
        onMounted(() => this.schedule());
        onPatched(() => this.schedule());
        onWillUnmount(() => {
            this.off = true;
            if (this.raf) cancelAnimationFrame(this.raf);
            if (this.delay) clearTimeout(this.delay);
            this.raf = 0;
            this.delay = 0;
        });
    }

    schedule() {
        if (this.off) return;
        if (this.props.kind === "image") {
            // HTML to dots takes 0.2-0.5 s: wait for a typing pause; a zoom-only change runs at once.
            const content = this.contentImage();
            const immediate = !this.resultImage || this.resultImage.content === content;
            if (this.delay) clearTimeout(this.delay);
            this.delay = setTimeout(() => {
                this.delay = 0;
                if (!this.off) this.imageSinceHtml();
            }, immediate ? 0 : 180);
            return;
        }
        if (this.raf) return;
        this.raf = requestAnimationFrame(() => {
            this.raf = 0;
            if (!this.off) this.image();
        });
    }

    get ariaLabelCanvas() {
        return this.props.kind === "large" ? _t("Large receipt dot matrix preview") : _t("Small receipt dot matrix preview");
    }

    get choiceZoom() {
        return [1, 1.5, 2];
    }

    setZoom(z) {
        this.state.zoom = z;
    }

    notify(info, fail = "") {
        if (this.state.info !== info) this.state.info = info;
        if (this.state.fail !== fail) this.state.fail = fail;
    }

    /** CSS size = physical size x zoom; pixels also x devicePixelRatio, capped by MAX_PIXEL. */
    prepareCanvas(widthMm, heightMm) {
        const el = this.canvas.el;
        const css = PX_PER_MM * this.state.zoom;
        let s = css * (window.devicePixelRatio || 1);
        if (widthMm * heightMm * s * s > MAX_PIXEL) s = Math.sqrt(MAX_PIXEL / (widthMm * heightMm));
        el.width = Math.max(1, Math.round(widthMm * s));
        el.height = Math.max(1, Math.round(heightMm * s));
        el.style.width = `${widthMm * css}px`;
        el.style.height = `${heightMm * css}px`;
        return { s, ctx: el.getContext("2d", { willReadFrequently: true }) };
    }

    image() {
        if (!this.canvas.el) return;
        const p = this.props;
        const trace = JSON.stringify([p.kind, p.line, p.column, p.columnBig, p.print, p.page, p.settings, this.state.zoom,
                                      p.logo ? p.logo.key : ""]);
        if (trace === this.trace) return;
        this.trace = trace;
        const t0 = performance.now();
        try {
            if (p.kind === "large") this.imageBig();
            else this.imageText();
        } catch (err) {
            console.error("[dm_receipt] Dot matrix preview failed:", err);
            this.notify("", _t("Dot matrix preview failed: %s", err.message || err));
        }
        this.canvas.el.dataset.ms = (performance.now() - t0).toFixed(1);
    }

    paintRoll(tt, space) {
        const widthMm = TM_U220.paperMm;
        const heightMm = ROOM_UPPER_MM + tt.heightMm + ROOM_LOWER_MM;
        const { s, ctx } = this.prepareCanvas(widthMm, heightMm);
        // print area centred on the 76 mm roll
        const left = Math.max(0, (widthMm - space.widthDot * space.x) / 2);
        capDot(ctx, tt.dot, tt.n, { scale: s, x0: left * s, y0: ROOM_UPPER_MM * s, diameterMm: TM_U220.diameterMm,
                                       paper: COLOR_ROLL });
        imageRoll(ctx, { s, widthMm, heightMm, withoutPaper: true });
    }

    imageText() {
        const p = this.props;
        const cfg = p.print || {};
        // Text mode always uses 400 dots; Print width (dots) applies to image mode only.
        const space = distanceDotText(cfg);
        const arrangement = arrangementTextSmall(p.line || [], {
            column: p.column, columnBig: p.columnBig, font: cfg.text_font, widthDot: space.widthDot,
        });
        let tt = dotTextSmall(arrangement, letter(), space);
        if (p.logo) {
            // logo band first, text below it
            const lg = dotLogoSmall(p.logo, cfg);
            tt = { ...mergeDot(lg, tt, lg.heightMm), heightMm: lg.heightMm + tt.heightMm };
        }
        this.paintRoll(tt, space);
        this.notify(_t("%s lines · %s characters per line (large: %s) · " + "font %s · length %s mm",
            arrangement.line.length, arrangement.column, arrangement.columnBig, arrangement.font, numeric(tt.heightMm, 0)));
    }

    imageBig() {
        const p = this.props;
        const heightPaper = Number(PAPER.height) || 5.5;
        const arrangement = arrangementBig(p.page || [], { ...(p.settings || {}), heightPaper });
        const tb = dotBig(arrangement, letter(), { logo: p.logo });
        const sheetMm = heightPaper * 25.4;
        let sheet = Math.max(1, arrangement.amountPage);
        for (let i = 1; i < tb.n * 2; i += 2) sheet = Math.max(sheet, Math.ceil((tb.dot[i] + 0.5) / sheetMm));
        const widthMm = LX_310.formWidthInch * 25.4;
        const { s, ctx } = this.prepareCanvas(widthMm, sheet * sheetMm);
        // print area centred on the 9.5 inch sheet; holes and perforations drawn after the dots
        const leftMm = ((LX_310.formWidthInch - (Number(PAPER.width) || 8)) / 2) * 25.4;
        capDot(ctx, tb.dot, tb.n, { scale: s, x0: leftMm * s, y0: 0, diameterMm: LX_310.diameterMm, paper: COLOR_FORM });
        imageForm(ctx, { s, sheet, widthInch: LX_310.formWidthInch, heightInch: heightPaper, withoutPaper: true });
        const st = p.settings || {};
        this.notify(_t("%s pages · %s characters x %s lines per page · " + "%s cpi, %s lpi",
            arrangement.amountPage, st.column || "?", st.body || "?", arrangement.cpi, arrangement.lpi));
    }

    /** Key of the image mode result: HTML receipt plus DmPOS settings. */
    contentImage() {
        const receipt = this.source.el && this.source.el.querySelector(".pos-receipt");
        return receipt ? `${receipt.outerHTML}|${JSON.stringify(this.props.print || {})}` : "";
    }

    /** Separate method so Node tests can replace it. */
    toCanvas(receipt) {
        return htmlToCanvas(receipt);
    }

    async imageSinceHtml() {
        const receipt = this.source.el && this.source.el.querySelector(".pos-receipt");
        if (!receipt || !this.canvas.el) return;
        const cfg = this.props.print || {};
        const content = this.contentImage();
        const trace = `${content}|${this.state.zoom}`;
        if (trace === this.trace) return;
        if (this.resultImage && this.resultImage.content === content) {
            // only the display size changed
            this.trace = trace;
            const t0 = performance.now();
            this.paintRoll(this.resultImage.tg, this.resultImage.space);
            this.canvas.el.dataset.ms = (performance.now() - t0).toFixed(1);
            return;
        }
        if (this.busy) {
            this.again = true;
            return;
        }
        this.busy = true;
        this.trace = trace;
        const t0 = performance.now();
        try {
            const canvas = await this.toCanvas(receipt);
            if (this.off) return;
            if (this.contentImage() !== content) {
                // Receipt changed meanwhile: drop this stale result and recompute. The trace is cleared because
                // the contents may have gone back to ones already shown.
                if (this.trace === trace) this.trace = "";
                this.again = true;
                return;
            }
            const t1 = performance.now();
            const w = canvas.width;
            const h = canvas.height;
            const rgba = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
            const img = snugToPrinter(rasterOdoo(rgba, w, h), w, h, cfg);
            const space = distanceDotSmall(cfg);
            const tg = dotImage(img, space);
            const t2 = performance.now();
            this.paintRoll(tg, space);
            this.resultImage = { content, tg, space };
            const el = this.canvas.el;
            el.dataset.ms = (performance.now() - t0).toFixed(1);
            el.dataset.stage = `html:${(t1 - t0).toFixed(0)} dot:${(t2 - t1).toFixed(0)} draw:${(performance.now() - t2).toFixed(0)}`;
            el.dataset.image = `${w}x${h}>${img.w}x${img.h}`;
            this.notify(_t("Receipt image %s x %s pixels → %s x %s dots " + "(%s x %s mm)",
                w, h, img.w, img.h, numeric(img.w * space.x), numeric(tg.heightMm)) +
                (img.density ? "" : _t(" · NOT calibrated yet: size not corrected by DmPOS")));
        } catch (err) {
            if (!this.off) {
                console.error("[dm_receipt] Dot matrix image preview failed:", err);
                this.notify("", _t("Dot matrix preview failed: %s", err.message || err));
            }
        } finally {
            this.busy = false;
            if (this.again && !this.off) {
                this.again = false;
                this.schedule();
            }
        }
    }
}
