import { patch } from "@web/core/utils/patch";
import { OrderReceipt } from "@point_of_sale/app/screens/receipt_screen/receipt/order_receipt";
import { logoCompanySince, settingsSmallSince, sourceLogo, appearanceSmall } from "@dm_receipt/settings/schema";
import { logoImageReady } from "@dm_receipt/js/logo";
import { buildReceipt, receiptEmergency } from "@dm_receipt/js/receipt_data";

// Re-exported so other modules importing them from this file keep working.
export {
    nameMethod, LABEL_TICKET, LABEL_INVOICE, CACHE_INVOICE, lockOrder, saveInvoice, nameInvoiceLegit,
    invoiceLocal, numberTicket, composeNumber, toDate, labelDiscount, buildReceipt, receiptEmergency,
} from "@dm_receipt/js/receipt_data";

// Connects receipt_data.js to Odoo's receipt component. Broken settings fall back to the default layout,
// so a receipt never fails because of them.

export function receiptToward(component, order, basic) {
    let s;
    try {
        s = settingsSmallSince(order?.config);
    } catch (err) {
        console.error("[dm_receipt] POS settings unreadable, using the default layout:", err);
        s = settingsSmallSince(null);
    }
    let data;
    try {
        data = buildReceipt(component, s);
    } catch (err) {
        console.error("[dm_receipt] Receipt data could not be built, using the emergency receipt:", err);
        data = receiptEmergency(component, s);
    }
    // outline logo prepared by js/text.js before printing
    const logo = logoImageReady(sourceLogo(s, logoCompanySince(order?.config)), s.v);
    return { ...data, ...appearanceSmall(s, basic), logo };
}

// Patches OrderReceipt: adds the receipt getter used by the dm_receipt.ReceiptDm template.
patch(OrderReceipt.prototype, {
    get receipt() {
        return receiptToward(this, this.props.order, Boolean(this.props.basic_receipt));
    },
});

// Swaps the whole template instead of xpath, so Odoo template changes cannot break it; on failure Odoo's
// default receipt prints.
try {
    patch(OrderReceipt, { template: "dm_receipt.ReceiptDm" });
} catch (err) {
    console.error("[dm_receipt] Template could not be installed, using Odoo's default receipt:", err);
}
