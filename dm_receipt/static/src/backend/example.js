// Sample Odoo 19 POS order for the Settings preview, shaped just enough for receipt_data.js and large/data.js.
// It has a discount, tax 11% included, an invoice and a full customer, so every configurable line shows.
import { _t } from "@web/core/l10n/translation";
import { INDONESIAN } from "@dm_receipt/settings/schema";
import { decimalCurrency } from "@dm_receipt/js/money";

const GOODS = [
    // code, name, quantity, unit price (including tax), discount %
    ["PN-SHELF2WIN", "SHELF PANEL 2020 BLACK WIDE", 1, 320000, 0],
    ["LMP-1001-N01", "DESK LAMP FRONT LED SLIM", 1, 975000, 10],
    ["INK-BLK-08", "PRINTER INK 0.8L", 2, 58000, 0],
];
// Prices of the same goods for a currency with decimals, so the preview shows realistic widths.
const PRICE_CENT = [32, 97.5, 5.8];

export const MAX_GOODS_EXAMPLE = 60;

function listingGoods(count, cent) {
    const n = Math.min(MAX_GOODS_EXAMPLE, Math.max(1, Math.trunc(Number(count)) || GOODS.length));
    return Array.from({ length: n }, (_, i) => {
        const [code, name, qty, price, disc] = GOODS[i % GOODS.length];
        return [code, i < GOODS.length ? name : `${name} ${i + 1}`, qty, cent ? PRICE_CENT[i % GOODS.length] : price, disc];
    });
}

/** @param currency {id, name, decimal_places} of the POS, as order.currency in the POS */
export function exampleOrder({ header = "", footer = "", company = "", amountGoods = GOODS.length,
                              logoCompany = "", currency = null } = {}) {
    const dp = decimalCurrency({ currency });
    // line amounts rounded to the currency, as Odoo rounds order lines
    const f = 10 ** dp;
    const lines = listingGoods(amountGoods, dp > 0).map(([code, name, qty, price, disc]) => {
        const incl = Math.round(qty * price * (1 - disc / 100) * f) / f;
        return {
            full_product_name: `[${code}] ${name}`,
            qty, price_unit: price, discount: disc,
            price_subtotal_incl: incl,
            price_subtotal: Math.round((incl / 1.11) * f) / f,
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
        currency: currency || undefined,
        priceExcl: excl,
        appliedRounding: 0,
        prices: { taxDetails: { has_tax_groups: true, subtotals: [
            { tax_groups: [{ group_name: INDONESIAN ? "PPN 11%" : "Tax 11%", tax_amount_currency: incl - excl }] }] } },
        // cash, rounded up to 100,000 (10 for a currency with decimals)
        payment_ids: [{ payment_method_id: { name: INDONESIAN ? "Kas Toko" : "Cash Store 1", type: "cash" },
                        amount: Math.ceil(incl / (dp > 0 ? 10 : 100000)) * (dp > 0 ? 10 : 100000), is_change: false }],
        date_order: new Date(2026, 8, 21, 10, 9, 45),
        pos_reference: "269-1-000025",
        account_move: [412, "INV/2026/00412"],
        employee_id: { name: _t("Cashier Name") },
        partner_id: {
            name: _t("Customer Name"), street: "12 Example Street", street2: "Block B",
            city: "Example City", state_id: { name: "Example State" }, zip: "99351",
            country_id: { name: INDONESIAN ? "Indonesia" : "Example Country" },
            phone: INDONESIAN ? "0812-0000-0000" : "+00 000 000 000", email: "customer@example.com",
            vat: INDONESIAN ? "00.000.000.0-000.000" : "XX0000000",
        },
    };
}
