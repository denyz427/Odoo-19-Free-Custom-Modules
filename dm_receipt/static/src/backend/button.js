import { Component } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { DmReceiptDialog } from "@dm_receipt/backend/dialog";

// Settings widget (kind="small" small / "large" large) opening the layout dialog for the chosen POS.
// The dialog saves straight to the POS, never through the Settings page record.
export class DmReceiptButton extends Component {
    static template = "dm_receipt.Button";
    static props = { ...standardWidgetProps, kind: { type: String, optional: true } };
    static defaultProps = { kind: "small" };

    setup() {
        this.dialog = useService("dialog");
        this.notification = useService("notification");
    }

    /** Odoo 19 gives {id, display_name}; older versions [id, name]. */
    get pos() {
        const v = this.props.record.data.pos_config_id;
        if (Array.isArray(v)) return { id: v[0], name: v[1] || "" };
        if (v && typeof v === "object") return { id: v.id, name: v.display_name || "" };
        return { id: typeof v === "number" ? v : false, name: "" };
    }

    get label() {
        return this.props.kind === "large" ? _t("Set up the large receipt layout") : _t("Set up the small receipt layout");
    }

    open() {
        const { id, name } = this.pos;
        if (!id) {
            this.notification.add(_t("Choose a Point of Sale first at the top of this page."), { type: "warning" });
            return;
        }
        const data = this.props.record.data;
        this.dialog.add(DmReceiptDialog, {
            kind: this.props.kind,
            configId: id,
            configName: name,
            // Header/Footer as shown on the page, possibly not saved yet.
            header: typeof data.pos_receipt_header === "string" ? data.pos_receipt_header : null,
            footer: typeof data.pos_receipt_footer === "string" ? data.pos_receipt_footer : null,
        });
    }
}

registry.category("view_widgets").add("dm_receipt_button", {
    component: DmReceiptButton,
    extractProps: ({ attrs }) => ({ kind: attrs.kind === "large" ? "large" : "small" }),
});
