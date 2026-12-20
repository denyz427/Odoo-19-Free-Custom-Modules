// Receipt layout settings dialog (small or large) for one POS, with a live preview built by the cashier-screen code.
import { Component, onWillStart, useState } from "@odoo/owl";
import { getCurrency } from "@web/core/currency";
import { Dialog } from "@web/core/dialog/dialog";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { getDataURLFromFile, imageUrl } from "@web/core/utils/urls";
import {
    FIELD_BIG, FIELD_SMALL, GROUP_BIG, GROUP_SMALL, COLUMN_BIG, COLUMN_SMALL, NAME_SIZE_TEXT, CHOICES,
    beingSizeLetter, loadBig, loadSmall, tidy, tidyColumn, saved, sourceLogo, appearanceSmall, sizeText,
    parseNameMethod, INDONESIAN,
} from "@dm_receipt/settings/schema";
import { buildReceipt, dataText, formatTime } from "@dm_receipt/js/receipt_data";
import { grayLogoBig, grayLogoSmall, imageLogoSmall, loadImage } from "@dm_receipt/js/logo";
import { linePreview, composeReceiptText } from "@dm_receipt/settings/text_layout";
import { distanceDotSmall, toMm, columnText } from "@dm_receipt/settings/dot";
import { dataBig, markupBig } from "@dm_receipt/large/data";
import { compose, sizeLogoInch } from "@dm_receipt/large/render";
import { MAX_GOODS_EXAMPLE, exampleOrder } from "@dm_receipt/backend/example";
import { PreviewDot } from "@dm_receipt/backend/preview_dot";
import { CutLogo, readFileLogo } from "@dm_receipt/backend/cut_logo";

/** Small receipt image mode preview: the same template as the POS receipt. */
class PreviewImage extends Component {
    static template = "dm_receipt.ReceiptDm";
    static props = { receipt: Object };
    get receipt() {
        return this.props.receipt;
    }
}

const parse = (text) => new DOMParser().parseFromString(text, "application/xml");
const lockImage = (src) => `${src.length}:${src.slice(-48)}`;

/** Greyscale logo from js/logo.js as a PNG data URL, for previews with the outline print method. */
function pngGray(gray, w, h) {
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
const processed = (style) => style === "stroke";
const translateChoice = (choices) => choices.map(([v, label]) => [v, _t(label)]);
/** Copy of the schema groups with the shown texts translated; the schema tables stay fixed because their values are
 *  stored and compared. */
function translateGroups(group) {
    return group.map((g) => ({
        ...g,
        title: _t(g.title),
        hint: g.hint && _t(g.hint),
        signature: g.signature && g.signature.map((t) => ({ ...t, name: _t(t.name) })),
        fields: g.fields && g.fields.map((f) => ({
            ...f,
            label: _t(f.label),
            hint: f.hint && _t(f.hint),
            choices: f.choices && translateChoice(f.choices),
        })),
    }));
}
const limit = (n, min, max, preset) => (Number.isFinite(Number(n)) && Number(n) > 0
    ? Math.min(max, Math.max(min, Math.round(Number(n)))) : preset);

/** Nothing is saved before Apply, which writes to this POS or to all POS (and the default for new POS). */
export class DmReceiptDialog extends Component {
    static template = "dm_receipt.Dialog";
    static components = { Dialog, PreviewImage, PreviewDot };
    static props = {
        kind: String,
        configId: Number,
        configName: { type: String, optional: true },
        header: { optional: true },
        footer: { optional: true },
        close: Function,
    };

    setup() {
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.dialog = useService("dialog");
        this.large = this.props.kind === "large";
        this.group = translateGroups(this.large ? GROUP_BIG : GROUP_SMALL);
        this.columnDef = (this.large ? COLUMN_BIG.map((k) => [k.k, k.title, k.name]) : COLUMN_SMALL)
            .map(([k, title, name]) => [k, title, _t(name)]);
        this.field = this.large ? FIELD_BIG : FIELD_SMALL;
        this.settingsSmallPos = loadSmall("");
        this.stored = "";                   // this layout's field text as read; Apply keeps its unchanged entries
        this.state = useState({
            ready: false, errorLoad: "", saving: false,
            raw: {}, column: {},
            scope: "current", amountPos: 0,
            preview: false, modePreview: "", columnText: 40, columnTextBig: 33,
            // DmPOS text_font: built-in / A / B ("preset" here = built-in).
            fontText: "preset",
            header: "", footer: "", company: "",
            // "dot" = dot matrix printout; image mode shows the HTML design first.
            viewText: "dot", viewImage: "design", viewBig: "dot",
            // DmPOS config.json values; calibration width starts at the print area width, as DmPOS advises.
            widthDot: 400, thresholdBlack: 160, calibrationWidth: 63, calibrationHeight: 70.6,
            // More items show the large receipt moving to another sheet.
            goodsExample: 3,
            // versionLogo changes when a preview logo image finishes loading (imageLogo).
            logoCompany: "", versionLogo: 0,
            // POS currency {id, name, decimal_places, labels}: decimals and amount in words of the preview
            currency: null,
        });
        this.logoLoaded = new Map();        // data URL -> {img}, loaded once
        this.saveLogo = {};               // last logo greyscale per preview kind
        this.maxGoodsExample = MAX_GOODS_EXAMPLE;
        // Frozen print time: otherwise the preview changes every second and the dot preview is recomputed.
        this.timePrintoutExample = formatTime(new Date());
        this.contentForm(this.large ? loadBig("") : loadSmall(""));
        onWillStart(() => this.load());
    }

    get title() {
        return `${this.large ? _t("Large receipt layout") : _t("Small receipt layout")} - ${this.props.configName || "POS"}`;
    }

    get labelThisPos() {
        return this.props.configName || _t("selected POS");
    }

    get labelPreview() {
        return this.state.preview ? _t("Close preview") : _t("Preview");
    }

    get titleColumnBig() {
        return this.adjustText.font !== "preset" ? _t("Font A/B: DmPOS also uses Characters per line for the large size") : "";
    }

    labelShown(t) {
        return _t("%s: shown", t.name);
    }

    labelCashier(t) {
        return _t("%s: cashier name", t.name);
    }

    async load() {
        try {
            const [rec] = await this.orm.read("pos.config", [this.props.configId],
                [FIELD_SMALL, FIELD_BIG, "receipt_header", "receipt_footer", "company_id", "currency_id"]);
            this.settingsSmallPos = loadSmall((rec && rec[FIELD_SMALL]) || "");
            this.stored = (rec && rec[this.field]) || "";
            this.contentForm(this.large ? loadBig((rec && rec[FIELD_BIG]) || "") : this.settingsSmallPos);
            const widthMm = toMm(this.settingsSmallPos.v["width-paper"]);
            if (widthMm > 0) this.state.calibrationWidth = Math.round(widthMm * 100) / 100;
            this.state.header = this.props.header ?? (rec && rec.receipt_header) ?? "";
            this.state.footer = this.props.footer ?? (rec && rec.receipt_footer) ?? "";
            const c = rec && rec.company_id;
            this.state.company = Array.isArray(c) ? c[1] || "" : (c && c.display_name) || "";
            const [amountPos, logo, currency] = await Promise.all([
                this.orm.searchCount("pos.config", [], { context: { active_test: false } }),
                this.takeLogoCompany(Array.isArray(c) ? c[0] : c && c.id),
                this.takeCurrency(rec && rec.currency_id),
            ]);
            this.state.amountPos = amountPos;
            this.state.logoCompany = logo;
            this.state.currency = currency;
            this.state.ready = true;
        } catch (err) {
            console.error("[dm_receipt] POS settings unreadable:", err);
            this.state.errorLoad = _t("The settings of this POS cannot be read. Make sure the dm_receipt module is installed " +
                "completely (Apps > dm_receipt > Upgrade), then reload this page.");
        }
    }

    /** Same 256 x 256 company logo as Odoo's receiptCompanyLogoUrl on the cashier screen; "" on failure. */
    async takeLogoCompany(id) {
        if (!id) return "";
        try {
            const resp = await fetch(imageUrl("res.company", id, "logo", { width: 256, height: 256 }));
            return resp.ok ? await getDataURLFromFile(await resp.blob()) : "";
        } catch {
            return "";
        }
    }

    /** Same fields as the POS loads, plus the unit words (English ones for English words, as js/large.js). */
    async takeCurrency(value) {
        const id = Array.isArray(value) ? value[0] : value && value.id;
        if (!id) return null;
        try {
            const [c] = await this.orm.read("res.currency", [id],
                ["name", "decimal_places", "currency_unit_label", "currency_subunit_label"],
                INDONESIAN ? {} : { context: { lang: "en_US" } });
            return { id, name: c.name, decimal_places: c.decimal_places,
                     labels: { unit: c.currency_unit_label || "", subunit: c.currency_subunit_label || "" } };
        } catch {
            const known = getCurrency(id);
            return { id, name: (known && known.name) || "", decimal_places: known ? known.digits[1] : 2, labels: null };
        }
    }

    contentForm(s) {
        const raw = {};
        for (const g of this.group) {
            for (const f of g.fields || []) raw[f.k] = s.v[f.k];
        }
        this.state.raw = raw;
        this.state.column = JSON.parse(JSON.stringify(s.column));
    }

    // Entries
    choiceToward(f) {
        if (f.kind === "select") return f.choices;
        return CHOICES[f.kind] ? translateChoice(CHOICES[f.kind]) : null;
    }

    idArea(f) {
        return `dm_receipt_${this.props.kind}_${f.k}`;
    }

    narrow(f) {
        return ["len", "num", "fr", "align", "weight", "display"].includes(f.kind);
    }

    /** Hides entries whose condition (condition in schema.js) is not met. */
    show(f) {
        return !f.condition || f.condition.value.includes(this.state.raw[f.condition.k]);
    }

    // Custom logo
    async onFileLogo(ev, f) {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = "";
        if (!file) return;
        const result = await readFileLogo(file);
        if (typeof result === "string") {
            this.notification.add(result, { type: "danger", title: "Logo" });
            return;
        }
        this.cutLogo(f, result.src);
    }

    cutLogo(f, src) {
        this.dialog.add(CutLogo, { src, save: (dataUrl) => (this.state.raw[f.k] = dataUrl) });
    }

    removeLogo(f) {
        this.state.raw[f.k] = "";
    }

    hint(f, s) {
        const part = [];
        if (!["bool", "method", "image"].includes(f.kind)) {
            const p = this.choiceToward(f);
            const initial = p ? (p.find(([v]) => v === f.preset) || [f.preset, f.preset])[1] : f.preset;
            part.push(_t("default: %s", initial === "" ? _t("(empty)") : initial));
        }
        if (f.hint) part.push(f.hint);
        if (!this.large && beingSizeLetter(f)) {
            part.push(_t("text mode: %s", _t(NAME_SIZE_TEXT[sizeText(s.v[f.k])])));
        }
        return part.join(" · ");
    }

    /** Invalid entries fall back to the default so the preview still shows; their messages go into `error`. */
    get count() {
        const v = {};
        const error = {};
        for (const g of this.group) {
            for (const f of g.fields || []) {
                try {
                    v[f.k] = tidy(f, this.state.raw[f.k]);
                } catch (err) {
                    error[f.k] = err.message;
                    v[f.k] = f.preset;
                }
            }
        }
        const s = { v, column: tidyColumn(this.state.column, this.large ? COLUMN_BIG : COLUMN_SMALL) };
        if (!this.large) s.ruleMethod = parseNameMethod(v.method)[0];
        return { s, error, existsWrong: Object.keys(error).length > 0 };
    }

    // Preview
    get order() {
        return exampleOrder({ header: this.state.header, footer: this.state.footer, company: this.state.company,
                             amountGoods: limit(this.state.goodsExample, 1, MAX_GOODS_EXAMPLE, 3),
                             logoCompany: this.state.logoCompany, currency: this.state.currency });
    }

    /** Loaded logo image, or null while loading or when broken. */
    imageLogo(src) {
        void this.state.versionLogo;                    // re-rendered as soon as its image has loaded
        if (!src) return null;
        let content = this.logoLoaded.get(src);
        if (!content) {
            if (this.logoLoaded.size >= 4) this.logoLoaded.delete(this.logoLoaded.keys().next().value);
            content = { img: null };
            this.logoLoaded.set(src, content);
            loadImage(src).then((img) => {
                content.img = img;
                this.state.versionLogo++;
            }, () => {});                             // broken: preview without logo, as when printing
        }
        return content.img;
    }

    /** Reuses the logo computation while its key (image and size) is unchanged, not on every keystroke. */
    logoStored(kind, key, count) {
        const old = this.saveLogo[kind];
        if (old && old.key === key) return old;
        return (this.saveLogo[kind] = { key, ...count() });
    }

    /** Text mode logo as sent to DmPOS: {key, src, gray, w, h, widthMm} or null; src is the preview image. */
    logoText(s) {
        const src = this.sourceLogoSmall(s);
        const img = this.imageLogo(src);
        if (!img) return null;
        const key = `${lockImage(src)}|${s.v["logo-width"]}|${s.v["logo-height"]}|${s.v.logo_style}`;
        return this.logoStored("text", key, () => {
            const g = grayLogoSmall(img, s.v);
            return { ...g, src: processed(s.v.logo_style) ? pngGray(g.gray, g.w, g.h) : src };
        });
    }

    /** Image mode logo: outline gives the processed image (as in js/receipt.js), otherwise the original. */
    logoImage(s) {
        const src = this.sourceLogoSmall(s);
        const img = processed(s.v.logo_style) ? this.imageLogo(src) : null;
        if (!img) return src;
        const key = `${lockImage(src)}|${s.v["logo-width"]}|${s.v["logo-height"]}|${s.v.logo_style}`;
        return this.logoStored("image", key, () => ({ src: imageLogoSmall(img, s.v) })).src;
    }

    sourceLogoSmall(s) {
        return sourceLogo(s, this.state.logoCompany);
    }

    /** Text receipt logo width as a percentage of the print width (Plain text preview). */
    percentLogoText(logo) {
        const j = distanceDotSmall(this.printoutDmpos);
        return Math.min(100, (logo.widthMm / (j.widthDot * j.x)) * 100);
    }

    modeShow(s) {
        return this.state.modePreview || s.v.mode;
    }

    receiptExample(s) {
        const order = this.order;
        return { ...buildReceipt({ order, props: { order } }, s), timePrintout: this.timePrintoutExample };
    }

    receiptImage(s) {
        return { ...this.receiptExample(s), ...appearanceSmall(s, false), logo: this.logoImage(s) };
    }

    lineText(s) {
        return linePreview(dataText(this.receiptExample(s), s), this.widthText(), this.widthTextBig());
    }

    /** Columns as DmPOS execute_text uses them (Font A/B: large lines = Characters per line). */
    get adjustText() {
        return columnText({ column: limit(this.state.columnText, 20, 80, 40),
                           columnBig: limit(this.state.columnTextBig, 10, 80, 33), font: this.state.fontText });
    }

    widthText() {
        return this.adjustText.column;
    }

    widthTextBig() {
        return this.adjustText.columnBig;
    }

    /** Text mode lines exactly as DmPOS lays them out. */
    lineCompose(s) {
        return composeReceiptText(dataText(this.receiptExample(s), s), this.widthText(), this.widthTextBig());
    }

    /** Key names match DmPOS config.json. */
    get printoutDmpos() {
        const decimal = (n, min, max, preset) => (Number.isFinite(Number(n)) && Number(n) >= min && Number(n) <= max
            ? Number(n) : preset);
        return {
            print_width_dots: limit(this.state.widthDot, 8, 4096, 400),
            threshold_black: limit(this.state.thresholdBlack, 1, 254, 160),
            calibration_width_mm: decimal(this.state.calibrationWidth, 0, 400, 0),
            calibration_height_mm: decimal(this.state.calibrationHeight, 0, 400, 0),
            scale_percent: 100, content_full_width: true, trim_white: true, room_upper_mm: 1, room_lower_mm: 1,
            text_font: this.adjustText.font,
        };
    }

    /** A logo that does not fit beside the header without making the letterhead taller sets logoNoLoad (printed without). */
    pageBig(sb) {
        try {
            const order = this.order;
            const pos = { config: order.config, company: order.company_id };
            const d = dataBig(order, pos, null, sb, this.settingsSmallPos, this.state.currency && this.state.currency.labels);
            const markup = markupBig(d);
            const result = compose(markup, parse);
            const img = this.imageLogo(d.logo);
            if (img) {
                const hl = compose(markup, parse, { logo: { ratio: img.naturalWidth / img.naturalHeight } });
                if (hl.logo) {
                    const size = sizeLogoInch(hl);
                    const style = sb.v.logo_style;
                    const key = `${lockImage(d.logo)}|${JSON.stringify(hl.logo)}|${style}`;
                    const logo = this.logoStored("large", key, () => {
                        const g = grayLogoBig(img, size.width, size.height, style);
                        return { ...hl.logo, ...g, src: processed(style) ? pngGray(g.gray, g.w, g.h) : d.logo };
                    });
                    return { page: hl.page, settings: hl.settings, logo, fail: "" };
                }
            }
            return { page: result.page, settings: result.settings, logo: null, logoNoLoad: Boolean(img), fail: "" };
        } catch (err) {
            return { page: [], settings: null, logo: null, fail: err.message || String(err) };
        }
    }

    // Buttons
    togglePreview() {
        this.state.preview = !this.state.preview;
    }

    revertDefault() {
        this.stored = "";                   // nothing kept: the defaults follow each cashier's language again
        this.contentForm(this.large ? loadBig("") : loadSmall(""));
    }

    async apply() {
        const { s, existsWrong } = this.count;
        if (existsWrong) {
            this.notification.add(_t("Fix the entries marked in red first."), { type: "danger" });
            return;
        }
        if (this.large) {
            const { fail } = this.pageBig(s);
            if (fail) {
                this.state.preview = true;
                this.notification.add(_t("The large receipt layout does not fit: %s", fail), { type: "danger", sticky: true });
                return;
            }
        }
        this.state.saving = true;
        try {
            const value = saved(s, this.props.kind, this.stored);
            const all = this.state.scope === "all";
            const ids = all
                ? await this.orm.search("pos.config", [], { context: { active_test: false } })
                : [this.props.configId];
            await this.orm.write("pos.config", ids, { [this.field]: value });
            if (all) {
                // Optional: on failure new POS just get the default layout.
                try {
                    await this.orm.call("ir.default", "set", ["pos.config", this.field, value]);
                } catch (err) {
                    console.warn("[dm_receipt] Default for new POS not saved:", err);
                }
            }
            // Odoo 19 reloads POS settings only when opened from the backend (from_backend, data_service.js
            // loadInitialData); reloading the cashier page uses the local copy.
            this.notification.add(
                (this.large ? _t("Large receipt layout applied to %s POS. ", ids.length)
                    : _t("Small receipt layout applied to %s POS. ", ids.length)) +
                _t("Cashier screens that are open use the new settings after being opened again from the Point of Sale menu " +
                   '(the "Continue Selling" button on that POS card); just reloading the cashier page is not enough.'),
                { type: "success" });
            this.props.close();
        } catch (err) {
            this.state.saving = false;
            throw err;                      // Odoo shows the server error message as it is
        }
    }
}
