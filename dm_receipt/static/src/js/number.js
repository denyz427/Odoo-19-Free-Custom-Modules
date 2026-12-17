import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { settingsBigSince, settingsSmallSince } from "@dm_receipt/settings/schema";
import { invoiceLocal, saveInvoice, nameInvoiceLegit } from "@dm_receipt/js/receipt_data";
// Imported so this file loads after text.js and large.js: this patch is the outermost layer, so the invoice
// number is ready before any receipt path builds the receipt.
import { receiptBigActive } from "@dm_receipt/js/large";

// Reads the invoice number before printing: the server names the invoice only after the order is saved.
// Asked only for invoiced orders; when slow (LIMIT_MS) or failing, the receipt prints with the Receipt No.
// A file of its own: if its hook point changes in another Odoo version, only the invoice number stops working.

export const LIMIT_MS = 2500;

function existsId(v) {
    return (typeof v === "number" && v > 0) || (Array.isArray(v) && v.length > 0)
        || Boolean(v && typeof v === "object" && v.id);
}

export function printingInvoice(pos) {
    try {
        return receiptBigActive(pos)
            ? settingsBigSince(pos.config).v.invoice
            : settingsSmallSince(pos.config).v.number !== "ticket";
    } catch {
        return false;
    }
}

// Only for an invoiced order already saved (numeric id) whose number is not known yet.
export function needTakeInvoice(order) {
    try {
        if (!order || invoiceLocal(order)) return false;
        const billed = (typeof order.isToInvoice === "function" && order.isToInvoice())
            || (typeof order.is_to_invoice === "function" && order.is_to_invoice())
            || order.to_invoice === true
            || existsId(order.account_move) || existsId(order.raw?.account_move);
        return Boolean(billed) && Number.isInteger(order.id) && order.id > 0;
    } catch {
        return false;
    }
}

export async function takeNoInvoice(orm, order, limitMs = LIMIT_MS) {
    let timer;
    const timeExpired = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`server did not answer within ${limitMs} ms`)), limitMs);
    });
    try {
        const result = await Promise.race([orm.read("pos.order", [order.id], ["account_move"]), timeExpired]);
        const am = Array.isArray(result) && result[0] ? result[0].account_move : false;
        const name = nameInvoiceLegit(Array.isArray(am) ? am[1] : "");
        if (name) saveInvoice(order, name);
        return name;
    } finally {
        clearTimeout(timer);
    }
}

function takeOrder(pos, option) {
    if (option && option.order) return option.order;
    if (typeof pos.getOrder === "function") return pos.getOrder();          // Odoo 18/19
    if (typeof pos.get_order === "function") return pos.get_order();        // Odoo 17
    return null;
}

function ormSince(pos) {
    return (pos.data && pos.data.orm) || (pos.env && pos.env.services && pos.env.services.orm) || null;
}

// Patches PosStore.printReceipt: fetches the invoice number before any receipt path runs.
patch(PosStore.prototype, {
    async printReceipt(...args) {
        if (printingInvoice(this)) {
            try {
                const option = args[0] && typeof args[0] === "object" ? args[0] : {};
                const order = takeOrder(this, option);
                const orm = ormSince(this);
                if (orm && needTakeInvoice(order)) {
                    await takeNoInvoice(orm, order);
                }
            } catch (err) {
                console.warn("[dm_receipt] Invoice number unreadable, receipt uses the Receipt No.:", err);
            }
        }
        return super.printReceipt(...args);
    },
});
