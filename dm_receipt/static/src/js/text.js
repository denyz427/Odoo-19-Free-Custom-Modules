import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { logoCompanySince, settingsSmallSince, sourceLogo } from "@dm_receipt/settings/schema";
import { buildReceipt, receiptEmergency, dataText } from "@dm_receipt/js/receipt_data";
import { capabilities, forgetCapability } from "@dm_receipt/js/capability";
import { logoReceiptSmall, loadImage, prepareLogoImage } from "@dm_receipt/js/logo";
import { giveKnowDouble, messageReceiptDouble } from "@dm_receipt/js/duplicate";

// Text mode: sends the small receipt as text to DmPOS, printed in the printer's own font (sharper, faster).
// On any failure Odoo prints the image receipt, so a receipt is never lost. A separate file so that a PosStore
// change in another Odoo version breaks only text mode.

export const TEXT_READY = true;          // load-order marker for large.js

function addressBridge(pos) {
    // Empty: this POS uses another printer (IoT Box).
    return ((pos.config && pos.config.epson_printer_ip) || "").trim();
}

function urlBridge(pos) {
    return `${window.location.protocol}//${addressBridge(pos)}/cgi-bin/epos/service.cgi?devid=local_printer`;
}

async function sendToBridge(pos, data) {
    const resp = await fetch(urlBridge(pos), {
        method: "POST",
        headers: { "Content-Type": "text/plain" },   // simple request: no CORS preflight
        body: JSON.stringify(data),
    });
    if (!resp.ok) {
        throw Object.assign(new Error(`bridge answering HTTP ${resp.status}`), { status: resp.status });
    }
    const result = await resp.json();
    if (!result.success) {
        throw new Error(`bridge: ${result.error || "printing failed"}`);
    }
    return result;
}

/** Null when no logo is chosen (DmPOS is then not asked), DmPOS cannot print it, or the image fails. */
async function logoText(pos, s) {
    const src = sourceLogo(s, logoCompanySince(pos.config));
    if (!src) return null;
    try {
        const capable = await capabilities(urlBridge(pos));
        return capable && capable.logo_small ? logoReceiptSmall(await loadImage(src), s.v) : null;
    } catch (err) {
        console.warn("[dm_receipt] Logo could not be prepared, receipt printed without logo:", err);
        return null;
    }
}

/** Prepares the outline logo that js/receipt.js draws; on failure the original logo prints. */
async function prepareImage(pos, s) {
    try {
        await prepareLogoImage(sourceLogo(s, logoCompanySince(pos.config)), s.v);
    } catch (err) {
        console.warn("[dm_receipt] Logo could not be processed, printed as it is:", err);
    }
}

/** Resends without the logo on 400 (e.g. printer just replaced). Returns {success, double?, remainder_seconds?}. */
async function sendText(pos, data, logo) {
    if (!logo) return sendToBridge(pos, data);
    try {
        return await sendToBridge(pos, { ...data, logo });
    } catch (err) {
        if (err.status !== 400) throw err;
        forgetCapability(urlBridge(pos));
        return sendToBridge(pos, data);
    }
}

// Copy of the end of Odoo 19 PosStore.printReceipt: nb_print stops a second auto print (canPrintReceipt)
// and locks the payment once the receipt is out (canEditPayment).
export async function logPrintout(pos, order, option) {
    try {
        if (option.printBillActionTriggered) {
            if (!order.nb_print) order.nb_print = 0;
            return;
        }
        const count = order.nb_print ? order.nb_print + 1 : 1;
        if (order.isSynced && pos.data && typeof pos.data.write === "function") {
            const alreadyDirty = typeof order.isDirty === "function" ? order.isDirty() : true;
            await pos.data.write("pos.order", [order.id], { nb_print: count });
            if (!alreadyDirty) order._dirty = false;
        } else {
            order.nb_print = count;
        }
    } catch (err) {
        console.warn("[dm_receipt] Receipt print count not recorded:", err);
    }
}

function takeOrder(pos, option) {
    if (option && option.order) return option.order;
    if (typeof pos.getOrder === "function") return pos.getOrder();          // Odoo 18/19
    if (typeof pos.get_order === "function") return pos.get_order();        // Odoo 17
    return null;
}

// Patches PosStore.printReceipt: text mode through DmPOS, falling back to Odoo's image printing.
patch(PosStore.prototype, {
    async printReceipt(...args) {
        const option = args[0] && typeof args[0] === "object" ? args[0] : {};
        // Basic Receipt always uses image mode, which prints no prices.
        const s = settingsSmallSince(this.config);
        if (s.v.mode === "text" && !option.basic && addressBridge(this)) {
            try {
                const order = takeOrder(this, option);
                if (order) {
                    const component = { order, props: { order } };
                    let receipt;
                    try {
                        receipt = buildReceipt(component, s);
                    } catch {
                        receipt = receiptEmergency(component, s);
                    }
                    const reply = await sendText(this, dataText(receipt, s), await logoText(this, s));
                    if (reply.double) {
                        giveKnowDouble(this, messageReceiptDouble(reply.remainder_seconds));
                        return false;
                    }
                    await logPrintout(this, order, option);
                    return true;
                }
            } catch (err) {
                console.error("[dm_receipt] Text mode failed, using image printing:", err);
            }
        }
        await prepareImage(this, s);
        return super.printReceipt(...args);
    },
});
