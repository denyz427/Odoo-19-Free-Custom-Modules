/** @odoo-module **/
/**
 * Field widget "dm_logo_letterhead": upload or take the company logo, crop it, store it.
 * Security: the crop is redrawn on a canvas as a new PNG, so hidden contents of the original file
 * are never stored; the server checks again (automation rule in data/logo_letterhead.xml).
 */
import { Component, useState } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { Dialog } from "@web/core/dialog/dialog";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { imageUrl } from "@web/core/utils/urls";
import { isBinarySize } from "@web/core/utils/binary";
import { standardFieldProps } from "@web/views/fields/standard_field_props";

const MAX_SIDE = 600;                       // pixels of the longest side of the stored logo
const MAX_FILE = 10 * 1024 * 1024;        // uploaded file before it is scaled down
const KIND = ["image/png", "image/jpeg"];
// first base64 character -> image type (same as Odoo's image widget)
const KIND_BASE64 = { "/": "jpeg", i: "png", R: "gif", U: "webp" };

/** Crop dialog; box is in screen pixels, the base64 PNG goes to props.save. */
export class CutLogo extends Component {
    static template = "dm_invoice_do_format.CutLogo";
    static components = { Dialog };
    static props = ["src", "save", "close"];

    setup() {
        this.state = useState({ ready: false, width: 0, height: 0, box: { x: 0, y: 0, w: 0, h: 0 } });
        this.drag = null;
        this.onMove = (ev) => this.move(ev);
        this.onRelease = () => this.release();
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

    whole() {
        Object.assign(this.state.box, { x: 0, y: 0, w: this.state.width, h: this.state.height });
    }

    get dialogTitle() {
        return _t("Crop logo");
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
        if (!this.drag) {
            return;
        }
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
            if (mode.includes("e")) {
                k.w = Math.min(Math.max(MIN, initial.w + dx), W - initial.x);
            }
            if (mode.includes("n")) {
                k.y = Math.min(Math.max(0, initial.y + dy), initial.y + initial.h - MIN);
                k.h = initial.y + initial.h - k.y;
            }
            if (mode.includes("s")) {
                k.h = Math.min(Math.max(MIN, initial.h + dy), H - initial.y);
            }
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
        g.imageSmoothingQuality = "high";
        g.drawImage(this.img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        this.props.save(canvas.toDataURL("image/png").split(",")[1]);
        this.props.close();
    }
}

export class LogoLetterhead extends Component {
    static template = "dm_invoice_do_format.LogoLetterhead";
    static props = { ...standardFieldProps };

    setup() {
        this.dialog = useService("dialog");
        this.notification = useService("notification");
        this.orm = useService("orm");
        this.state = useState({ error: false });
    }

    get value() {
        return this.props.record.data[this.props.name];
    }

    get urlImage() {
        const v = this.value;
        if (!v) {
            return "";
        }
        if (isBinarySize(v)) {
            return imageUrl(this.props.record.resModel, this.props.record.resId, this.props.name,
                { unique: this.props.record.data.write_date });
        }
        return `data:image/${KIND_BASE64[v[0]] || "png"};base64,${v}`;
    }

    giveKnow(message) {
        this.notification.add(message, { type: "danger", title: _t("Logo letterhead") });
    }

    cut(src) {
        this.dialog.add(CutLogo, {
            src,
            save: (base64) => this.props.record.update({ [this.props.name]: base64 }),
        });
    }

    onFile(ev) {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = "";
        if (!file) {
            return;
        }
        if (!KIND.includes(file.type)) {
            this.giveKnow(_t("The logo must be a PNG or JPEG image."));
            return;
        }
        if (file.size > MAX_FILE) {
            this.giveKnow(_t("The logo file is larger than 10 MB."));
            return;
        }
        const read = new FileReader();
        read.onload = () => this.cut(read.result);
        read.onerror = () => this.giveKnow(_t("The logo file cannot be read."));
        read.readAsDataURL(file);
    }

    async takeCompany() {
        const company = this.props.record.data.company_id;
        const id = company && (company.id || company[0]);
        if (!id) {
            this.giveKnow(_t("The company of this warehouse is unknown."));
            return;
        }
        const [result] = await this.orm.read("res.company", [id], ["logo"]);
        const logo = result && result.logo;
        if (!logo) {
            this.giveKnow(_t("This company has no logo yet (Settings > Companies)."));
            return;
        }
        this.cut(`data:image/${KIND_BASE64[logo[0]] || "png"};base64,${logo}`);
    }

    cutRepeat() {
        if (this.urlImage) {
            this.cut(this.urlImage);
        }
    }

    remove() {
        this.props.record.update({ [this.props.name]: false });
    }

    /** Broken stored image: show a message instead of a broken-image icon. */
    onWrong() {
        this.state.error = true;
    }
}

registry.category("fields").add("dm_logo_letterhead", {
    component: LogoLetterhead,
    displayName: "Logo letterhead (DM)",
    supportedTypes: ["binary"],
});
