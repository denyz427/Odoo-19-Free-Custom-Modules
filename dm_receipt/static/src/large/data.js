// Large receipt data from a POS order and its markup for render.js. No Odoo imports but _t and the number formats,
// so large.js and the Settings preview share the same code. The label="..." texts stay fixed here: render.js
// translates them.
import { _t } from "@web/core/l10n/translation";
import {
    COLUMN_BIG, COLUMN_SIGN, INDONESIAN, logoCompanySince, loadBig, loadSmall, sourceLogo,
} from "@dm_receipt/settings/schema";
import { toDate, numberTicket, invoiceLocal, buildReceipt, labelDiscount } from "@dm_receipt/js/receipt_data";
import { decimalCurrency, toMinor, pointDecimal, separatorAscii, formatDay } from "@dm_receipt/js/money";
import { compose } from "@dm_receipt/large/render";
import { spelledAmount } from "@dm_receipt/large/words";

// Same as <document> in dm_invoice_do_format views/dotmatrix_invoice.xml: change both. Only margin-bottom
// differs (2, invoice 1): keeps footer and signature lines one line away from the perforation.
export const PAPER = {
    cpi: "12", lpi: "6", height: "5.5", width: "8.0",
    "margin-top": "0", "margin-bottom": "2", "margin-left-mm": "0", quality: "draft", decimal: "2",
};

/** XML escape for text and attributes. */
export function x(text) {
    return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

// Money in the markup is rounded to the decimals of the currency (factor = 10 ** decimals); 2 when unknown.
const decimalData = (d) => (d.currency ? d.currency.dp : 2);
const numericXml = (n, factor = 100) => String(Math.round((Number(n) || 0) * factor) / factor);
// Odoo sends empty text fields as false: never print "false".
const text = (v) => (v === false || v === null || v === undefined ? "" : String(v)).trim();
const line = (t) => text(t).split("\n").map((b) => b.trim()).filter(Boolean);
const name = (v) => text(v && typeof v === "object" ? v.name || v.display_name : v);

export function existsPayable(order) {
    try {
        return (order.payment_ids || []).some((p) => !p.is_change && p.payment_method_id?.type === "pay_later");
    } catch {
        return false;
    }
}

/** Empty data gives no line (no bare label); null when nothing is left. */
export function identityCustomer(p, sb) {
    if (!p) return null;
    const v = sb.v;
    // Address contacts may have no name: use the parent's, like Odoo getPartnerName.
    const nameCust = v.cust_name ? text(p.name || p.parent_name) : "";
    const label = (prefix, content) => (text(content) ? `${prefix}${text(content)}` : "");
    const address = [
        ...(v.cust_address ? [text(p.street), text(p.street2)] : []),
        v.cust_city ? [text(p.city), name(p.state_id), text(p.zip)].filter(Boolean).join(" ") : "",
        v.cust_country ? name(p.country_id) : "",
        v.cust_phone ? label(_t("Tel: "), p.phone) : "",
        v.cust_email ? label("Email: ", p.email) : "",
        v.cust_tax_id ? label(_t("Tax ID: "), p.vat) : "",
    ].filter(Boolean);
    return nameCust || address.length ? { name: nameCust, address } : null;
}

/** @param sk small receipt settings: method name rules and tax for the total tally
 *  @param labels {unit, subunit} of the currency for the amount in words, or null */
export function dataBig(order, pos, info = null, sb = loadBig(""), sk = loadSmall(""), labels = null) {
    const config = order.config || pos.config || {};
    const dp = decimalCurrency(order);
    const factor = 10 ** dp;
    let header = line(config.receipt_header);
    const footer = line(config.receipt_footer);
    if (!header.length) {
        // Empty POS Header: use the company name, like the invoice.
        header = line(name(order.company_id) || name(pos.company));
    }

    let receipt = null;
    try {
        receipt = buildReceipt({ order, props: { order } }, sk);
    } catch {
        receipt = null;                                       // figures recomputed below
    }
    const p = order.partner_id || (typeof order.getPartner === "function" ? order.getPartner() : null) || null;

    const cashier = (receipt && receipt.cashier) || order.employee_id?.name || order.user_id?.name
        || (typeof pos.getCashier === "function" ? pos.getCashier()?.name : "") || "";

    const lines = order.lines || (typeof order.get_orderlines === "function" ? order.get_orderlines() : []) || [];
    let priceInitial = 0;
    let amountAll = 0;
    let exclAll = 0;
    const unit = (n) => toMinor(n, dp) / 10 ** dp;
    const goods = lines.map((l) => {
        const q = Number(l.qty) || 0;
        const pu = Number(l.price_unit) || 0;
        const disc = Number(l.discount) || 0;
        const d = disc / 100;
        const incl = Number(l.price_subtotal_incl ?? q * pu * (1 - d)) || 0;     // including VAT, after discount
        const gross = d < 1 ? incl / (1 - d) : q * pu;                          // before discount
        priceInitial += gross;
        amountAll += incl;
        exclAll += typeof l.price_subtotal === "number" ? l.price_subtotal : incl;
        const full = String(l.full_product_name || l.product_id?.display_name || l.product_id?.name || "");
        const m = full.match(/^\[([^\]]+)\]\s*(.*)$/);
        const code = l.product_id?.default_code || (m ? m[1] : "");
        const nameItem = code && full.startsWith(`[${code}] `) ? full.slice(code.length + 3) : (m ? m[2] : full);
        const sat = l.product_id?.uom_id?.name || l.product_id?.product_tmpl_id?.uom_id?.name || "";
        const discText = labelDiscount(l) || pointDecimal(Math.round(disc * 100) / 100);
        // Rounded to the currency like the small receipt.
        const price = q ? gross / q : pu;
        return { code, name: nameItem, qty: q, sat, price: unit(price), disc, discText, amount: incl };
    });
    const total = receipt && typeof receipt.totalNumeric === "number" ? receipt.totalNumeric : unit(amountAll);
    const taxbase = receipt ? receipt.taxbaseNumeric : unit(exclAll);
    const vat = receipt ? receipt.vatNumeric : unit(amountAll) - taxbase;

    return {
        header, footer, cashier, goods, settings: sb,
        logo: sourceLogo(sb, logoCompanySince(config)),
        customer: identityCustomer(p, sb),
        ticket: numberTicket(order),
        invoice: sb.v.invoice ? invoiceLocal(order) : "",
        date: formatDay(toDate(order.date_order)),
        // Only for credit sales (pay_later) whose invoice has a due date.
        dueDate: existsPayable(order) && info && info.dueDate ? info.dueDate : "",
        terms: existsPayable(order) && info && info.dueDate ? (info.terms || "") : "",
        priceInitial: Math.round(priceInitial * factor) / factor,
        total, taxbase, vat,
        currency: { name: String(order.currency?.name || ""), dp }, labels,
    };
}

// Same space rule as the small receipt: Product takes the rest, else Code, else all columns share it equally.
export function columnBig(sb) {
    const shown = COLUMN_BIG.filter((k) => sb.column[k.k].show);
    const existsName = shown.some((k) => k.k === "name");
    const out = shown.map((k) => ({ ...k, title: sb.column[k.k].title }));
    if (!existsName) {
        const code = out.find((k) => k.k === "code");
        if (code) code.width = "rest";
    }
    return { column: out, align: !out.some((k) => k.width === "rest") };
}

function attributeColumn(k) {
    return [`title="${x(k.title)}"`, `width="${k.width}"`, k.align ? `align="${k.align}"` : "",
            k.format ? `format="${k.format}"` : ""].filter(Boolean).join(" ");
}

function cellGoods(b, i, k, factor) {
    switch (k) {
        case "no": return String(i + 1);
        case "code": return x(b.code);
        case "name": return x(b.name);
        case "qty": return numericXml(b.qty);
        case "sat": return x(b.sat);
        case "price": return numericXml(b.price, factor);
        case "disc": return x(b.discText);
        default: return numericXml(b.amount, factor);
    }
}

// Amount in words (words.js): Indonesian for Indonesian users, else English.
function lineWords(d) {
    const prefix = _t("In words: # ");
    const currency = d.currency || { name: "", dp: 2 };
    if (!(Math.abs(d.total) < 1e15)) return "";
    return `<text>${x(prefix + spelledAmount(d.total, currency, d.labels, INDONESIAN) + " #")}</text>`;
}

/** <document> attributes: paper, and the number format of the user's language (render.js). */
function attributeDocument(d) {
    const sep = separatorAscii();
    return {
        ...PAPER,
        decimal: String(decimalData(d)),
        "thousands-sep": sep.thousands, "decimal-point": sep.point, grouping: JSON.stringify(sep.grouping),
    };
}

// Markup in the layout language of the invoice renderer.
export function markupBig(d) {
    const sb = d.settings || loadBig("");
    const v = sb.v;
    const out = [];
    const factor = 10 ** decimalData(d);
    const attr = Object.entries(attributeDocument(d)).map(([k, val]) => `${k}="${x(val)}"`).join(" ");
    out.push(`<document number="${x(d.ticket)}" ${attr}>`);
    // One three-column block keeps the letterhead short so the item table gets more lines.
    // render.js ignores <logo> unless DmPOS can print it (js/large.js), giving the same layout as without.
    out.push("<letterhead>", '<block right="30" middle="36">');
    if (d.logo) out.push(`<logo data="${x(d.logo)}" height-max="3" width-max="20"/>`);
    d.header.forEach((h, i) => out.push(i === 0 ? `<left bold="1">${x(h)}</left>` : `<left>${x(h)}</left>`));
    if (d.customer) {
        // details use the full column width (no label indent) so they do not wrap early
        const rest = [...d.customer.address];
        if (d.customer.name) {
            out.push(`<middle label="Customer" bold="1">${x(d.customer.name)}</middle>`);
        } else {
            out.push(`<middle label="Customer">${x(rest.shift())}</middle>`);
        }
        rest.forEach((a) => out.push(`<middle>${x(a)}</middle>`));
    }
    out.push(`<right bold="1" align="right">${x(v.title)}</right>`);
    if (d.ticket) out.push(`<right bold="1" align="right">${x("No. " + d.ticket)}</right>`);
    if (d.invoice) out.push(`<right align="right">${x(_t("Inv. ") + d.invoice)}</right>`);
    out.push(`<right label="Date">${x(d.date)}</right>`);
    if (d.dueDate) out.push(`<right label="Due Date">${x(d.dueDate)}</right>`);
    if (d.terms) out.push(`<right label="Terms">${x(d.terms)}</right>`);
    if (v.cashier && d.cashier) out.push(`<right label="Clerk">${x(d.cashier)}</right>`);
    out.push("</block>", "</letterhead>");

    const { column, align } = columnBig(sb);
    out.push(align ? '<table rest-align="1">' : "<table>");
    column.forEach((k) => out.push(`<column ${attributeColumn(k)}/>`));
    d.goods.forEach((b, i) => {
        out.push("<line>", ...column.map((k) => `<cell>${cellGoods(b, i, k.k, factor)}</cell>`), "</line>");
    });
    out.push("</table>");

    // Closing only on the last page (no repeat="1"), so other pages are all item table.
    out.push("<closing>", "<stroke/>");
    if (v.inWords) {
        const words = lineWords(d);
        if (words) out.push(words);
    }
    // Hidden or untitled columns are skipped; the cashier name replaces the chosen column's signature line.
    out.push('<signature height="3">');
    for (const t of COLUMN_SIGN) {
        if (!v[t.show] || !v[t.k]) continue;
        const name = v[t.cashier] && d.cashier ? ` name="${x(d.cashier)}"` : "";
        out.push(`<column${name}>${x(v[t.k])}</column>`);
    }
    if (v.price_initial) out.push(`<right label="List Price (+Tax)" format="money">${numericXml(d.priceInitial, factor)}</right>`);
    // rounded like numericXml, so a printed 0 is never shown
    const discount = Math.round((d.total - d.priceInitial) * factor) / factor;
    if (v.cut && discount !== 0) out.push(`<right label="TOTAL DISC." format="money">${numericXml(discount, factor)}</right>`);
    if (v.taxbase) out.push(`<right label="Tax base" format="money">${numericXml(d.taxbase, factor)}</right>`);
    if (v.vat) out.push(`<right label="Tax" format="money">${numericXml(d.vat, factor)}</right>`);
    out.push(`<right label="TOTAL" format="money" bold="1">${numericXml(d.total, factor)}</right>`,
        "</signature>", "</closing>");
    // POS footer on every page, in place of the invoice's "number  Page x/y" line.
    out.push("<foot>", ...d.footer.map((f) => `<text>${x(f)}</text>`), "</foot>");
    out.push("</document>");
    return out.join("\n");
}

export function composeBig(d, parse) {
    return compose(markupBig(d), parse);
}
