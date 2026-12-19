// Messages for receipts the DmPOS duplicate guard skipped: text.js and large.js get {"double": true},
// double_image.js gets code DMPOS_RECEIPT_DOUBLE_<n>. A DmPOS that sends neither skips small receipts silently.
// Imports nothing from Odoo but _t, so text.js and large.js can use it safely.
import { _t } from "@web/core/l10n/translation";

// Same as CODE_RECEIPT_DOUBLE in DmPOS (app/odoo_epos_bridge.py): change both.
export const CODE_RECEIPT_DOUBLE = /^DMPOS_RECEIPT_DOUBLE_(\d+)$/;
export const TITLE_DOUBLE = "Receipt not reprinted";
export const MESSAGE_RECEIPT_BIG_DOUBLE =
    "The same large receipt was just sent to the printer, so it is not printed twice (DmPOS double-click guard).";

/** seconds: time left until the same receipt may be printed again. */
export function messageReceiptDouble(seconds) {
    return _t("The same receipt was just printed, so it is not printed again (DmPOS duplicate receipt guard). " +
        "If a copy is really needed, print again after %s seconds.", seconds);
}

export function giveKnowDouble(pos, message) {
    try {
        const n = pos.notification || (pos.env && pos.env.services && pos.env.services.notification);
        if (n && typeof n.add === "function") n.add(message, { type: "warning", title: _t(TITLE_DOUBLE) });
    } catch {
        // the notice is only an extra
    }
}
