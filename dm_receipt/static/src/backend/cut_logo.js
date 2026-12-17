// Custom receipt logo upload and crop dialog for dialog.js. The crop is redrawn on a white canvas as a new
// image, so hidden contents of the uploaded file (metadata, scripts) are never stored; schema.js (tidy,
// kind "image") checks the image again on every read.
import { Component, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { _t } from "@web/core/l10n/translation";
import { MAX_IMAGE } from "@dm_receipt/settings/schema";

export const KIND_LOGO = ["image/png", "image/jpeg"];
export const MAX_FILE_LOGO = 10 * 1024 * 1024;
const MAX_SIDE = 600;
const PNG_ENOUGH = 150 * 1024;           // a PNG this small is used as it is (sharp, no JPEG artefacts)

/** Resolves to {src: data URL}, or to an error message string. */
export function readFileLogo(file) {
    if (!KIND_LOGO.includes(file.type)) return Promise.resolve(_t("The logo must be a PNG or JPEG image."));
    if (file.size > MAX_FILE_LOGO) return Promise.resolve(_t("The logo file is larger than 10 MB."));
    return new Promise((done) => {
        const read = new FileReader();
        read.onload = () => done({ src: read.result });
        read.onerror = () => done(_t("The logo file cannot be read."));
        read.readAsDataURL(file);
    });
}

/** Crop box in screen coordinates; the result goes as a data URL to props.save. */
export class CutLogo extends Component {
    static template = "dm_receipt.CutLogo";
    static components = { Dialog };
    static props = ["src", "save", "close"];

    setup() {
        this.state = useState({ ready: false, fail: "", width: 0, height: 0, box: { x: 0, y: 0, w: 0, h: 0 } });
        this.drag = null;
        this.onMove = (ev) => this.move(ev);
        this.onRelease = () => this.release();
    }

    get titleDialog() {
        return _t("Crop logo");
    }

    onLoad(ev) {
        const img = ev.target;
        this.img = img;
        const scale = Math.min(1, 560 / img.naturalWidth, 360 / img.naturalHeight);
        this.scale = scale;
        this.state.width = Math.max(1, Math.round(img.naturalWidth * scale));
        this.state.height = Math.max(1, Math.round(img.naturalHeight * scale));
        this.whole();
        this.state.ready = true;
    }

    onWrong() {
        this.state.fail = _t("The image cannot be opened (broken or not an image).");
    }

    whole() {
        Object.assign(this.state.box, { x: 0, y: 0, w: this.state.width, h: this.state.height });
    }

    get styleBox() {
        const k = this.state.box;
        return `left: ${k.x}px; top: ${k.y}px; width: ${k.w}px; height: ${k.h}px;`;
    }

    start(ev, mode) {
        ev.preventDefault();
        this.drag = { mode, x: ev.clientX, y: ev.clientY, initial: { ...this.state.box } };
        window.addEventListener("pointermove", this.onMove);
        window.addEventListener("pointerup", this.onRelease);
    }

    move(ev) {
        if (!this.drag) return;
        const { mode, initial } = this.drag;
        const dx = ev.clientX - this.drag.x;
        const dy = ev.clientY - this.drag.y;
        const W = this.state.width;
        const H = this.state.height;
        const MIN = 10;
        const k = { ...initial };
        if (mode === "shift") {
            k.x = Math.min(Math.max(0, initial.x + dx), W - initial.w);
            k.y = Math.min(Math.max(0, initial.y + dy), H - initial.h);
        } else {
            if (mode.includes("w")) {
                k.x = Math.min(Math.max(0, initial.x + dx), initial.x + initial.w - MIN);
                k.w = initial.x + initial.w - k.x;
            }
            if (mode.includes("e")) k.w = Math.min(Math.max(MIN, initial.w + dx), W - initial.x);
            if (mode.includes("n")) {
                k.y = Math.min(Math.max(0, initial.y + dy), initial.y + initial.h - MIN);
                k.h = initial.y + initial.h - k.y;
            }
            if (mode.includes("s")) k.h = Math.min(Math.max(MIN, initial.h + dy), H - initial.y);
        }
        Object.assign(this.state.box, k);
    }

    release() {
        this.drag = null;
        window.removeEventListener("pointermove", this.onMove);
        window.removeEventListener("pointerup", this.onRelease);
    }

    save() {
        const k = this.state.box;
        const sx = k.x / this.scale;
        const sy = k.y / this.scale;
        const sw = Math.max(1, k.w / this.scale);
        const sh = Math.max(1, k.h / this.scale);
        const small = Math.min(1, MAX_SIDE / Math.max(sw, sh));     // never enlarged
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sw * small));
        canvas.height = Math.max(1, Math.round(sh * small));
        const g = canvas.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.imageSmoothingQuality = "high";
        g.drawImage(this.img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        let result = canvas.toDataURL("image/png");
        if (result.length > PNG_ENOUGH) {
            const jpeg = canvas.toDataURL("image/jpeg", 0.92);
            if (jpeg.length < result.length) result = jpeg;
        }
        if (result.length > MAX_IMAGE) {
            this.state.fail = _t("The logo is too large even after shrinking. Choose a smaller part.");
            return;
        }
        this.props.save(result);
        this.props.close();
    }
}
