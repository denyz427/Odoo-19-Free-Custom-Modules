// Sample Odoo 19 POS order for the Settings preview, shaped just enough for receipt_data.js and large/data.js.
// It has a discount, VAT 11% included, an invoice and a full customer, so every configurable line shows.
import { _t } from "@web/core/l10n/translation";
import { INDONESIAN } from "@dm_receipt/settings/schema";

const GOODS = [
    // code, name, quantity, unit price (including VAT), discount %
    ["PN-SHELF2WIN", "SHELF PANEL 2020 BLACK WIDE", 1, 320000, 0],
    ["LMP-1001-N01", "DESK LAMP FRONT LED SLIM", 1, 975000, 10],
    ["INK-BLK-08", "PRINTER INK 0.8L", 2, 58000, 0],
];

export const MAX_GOODS_EXAMPLE = 60;

function listingGoods(count) {
    const n = Math.min(MAX_GOODS_EXAMPLE, Math.max(1, Math.trunc(Number(count)) || GOODS.length));
    return Array.from({ length: n }, (_, i) => {
        const [code, name, ...rest] = GOODS[i % GOODS.length];
        return i < GOODS.length ? GOODS[i] : [code, `${name} ${i + 1}`, ...rest];
    });
}

export function exampleOrder({ header = "", footer = "", company = "", amountGoods = GOODS.length,
                              logoCompany = "" } = {}) {
    const lines = listingGoods(amountGoods).map(([code, name, qty, price, disc]) => {
        const incl = qty * price * (1 - disc / 100);
        return {
            full_product_name: `[${code}] ${name}`,
            qty, price_unit: price, discount: disc,
            price_subtotal_incl: incl,
            price_subtotal: Math.round((incl / 1.11) * 100) / 100,
            product_id: { default_code: code, display_name: `[${code}] ${name}`, uom_id: { name: "Pcs" } },
        };
    });
    const incl = lines.reduce((a, l) => a + l.price_subtotal_incl, 0);
    const excl = lines.reduce((a, l) => a + l.price_subtotal, 0);
    return {
        config: { receipt_header: header || "", receipt_footer: footer || "", iface_tax_included: "total",
                  receiptLogoUrl: logoCompany || "" },
        company_id: { name: company },
        lines,
        priceExcl: excl,
        appliedRounding: 0,
        prices: { taxDetails: { has_tax_groups: true, subtotals: [
            { tax_groups: [{ group_name: INDONESIAN ? "PPN 11%" : "VAT 11%", tax_amount_currency: incl - excl }] }] } },
        // cash, rounded up to 100.000
        payment_ids: [{ payment_method_id: { name: INDONESIAN ? "Kas Toko" : "Cash Store 1", type: "cash" },
                        amount: Math.ceil(incl / 100000) * 100000, is_change: false }],
        date_order: new Date(2026, 8, 21, 10, 9, 45),
        pos_reference: "269-1-000025",
        account_move: [412, "INV/2026/00412"],
        employee_id: { name: _t("Cashier Name") },
        partner_id: {
            name: _t("Customer Name"), street: "12 Example Street", street2: "Block B",
            city: "Example City", state_id: { name: "Example State" }, zip: "99351", country_id: { name: "Indonesia" },
            phone: "0812-0000-0000", email: "customer@example.com", vat: "00.000.000.0-000.000",
        },
    };
}
