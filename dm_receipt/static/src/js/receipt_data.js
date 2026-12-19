// Receipt data from a POS order. No Odoo imports but _t and the number formats, so the cashier screen and the
// Settings preview share exactly the same figures.
import { _t } from "@web/core/l10n/translation";
import { INDONESIAN, styleText, loadSmall, METHOD_STEADY } from "@dm_receipt/settings/schema";
import {
    decimalCurrency, toMinor, formatMoney, precisionQuantity, formatQuantity, formatQuantityTotal, formatPercent,
    pointDecimal,
} from "@dm_receipt/js/money";

// "19 Sep 2026": Indonesian month names for Indonesian users, English for everyone else
const MONTH = INDONESIAN
    ? ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
    : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Shortens per-POS method names ("Cash Store 1" -> "Cash"), case-insensitive. replace: exact name -> receipt name.
// prefix (plus METHOD_STEADY): a prefix followed by space, "-", "(", "/", "." or ":"; the longest prefix wins.
export function nameMethod(original, rule = loadSmall("").ruleMethod) {
    const name = String(original ?? "").replace(/\s+/g, " ").trim();
    if (!name) return "";
    try {
        const small = name.toLowerCase();
        for (const [since, to] of Object.entries(rule?.replace || {})) {
            if (String(since).trim().toLowerCase() === small && String(to).trim()) return String(to).trim();
        }
        let best = "";
        for (const a of [...(rule?.prefix || []), ...METHOD_STEADY]) {
            const aw = String(a).trim();
            const k = aw.toLowerCase();
            if (!k || k.length <= best.length) continue;
            if (small === k || (small.startsWith(k) && /[\s\-(/.:]/.test(small.charAt(k.length)))) best = aw;
        }
        return best || name;
    } catch {
        return name;
    }
}

export const LABEL_TICKET = "Receipt";
export const LABEL_INVOICE = "Invoice";

// Invoice numbers fetched by number.js; capped because the POS may stay open for days.
export const CACHE_INVOICE = new Map();
const LIMIT_CACHE = 200;

export function lockOrder(order) {
    try {
        return String(order?.uuid || order?.id || order?.pos_reference || "");
    } catch {
        return "";
    }
}

export function saveInvoice(order, name) {
    const key = lockOrder(order);
    if (!key || !name) return;
    CACHE_INVOICE.delete(key);
    CACHE_INVOICE.set(key, name);
    while (CACHE_INVOICE.size > LIMIT_CACHE) {
        CACHE_INVOICE.delete(CACHE_INVOICE.keys().next().value);
    }
}

// "/" = not numbered yet; "(* 12)" = draft.
export function nameInvoiceLegit(name) {
    const n = String(name ?? "").trim();
    return n && n !== "/" && !/\(\*\s*\d+\)/.test(n) && !/^\d+$/.test(n) ? n : "";
}

// Without asking the server. Odoo versions differ: {name}, [id, name], or only the id.
export function invoiceLocal(order) {
    const sinceValue = (v) => {
        if (Array.isArray(v)) return v[1];
        if (v && typeof v === "object") return v.name || v.display_name;
        if (typeof v === "string") return v;
        return "";
    };
    let name = "";
    try {
        name = nameInvoiceLegit(sinceValue(order?.account_move)) || nameInvoiceLegit(sinceValue(order?.raw?.account_move));
    } catch {
        name = "";
    }
    return name || nameInvoiceLegit(CACHE_INVOICE.get(lockOrder(order)));
}

export function numberTicket(order) {
    let n = "";
    try {
        n = String(order?.pos_reference || order?.name || "").trim();
    } catch {
        n = "";
    }
    return n === "/" ? "" : n;
}

// A missing number is left out, not printed empty. "ticket": Receipt No. only; "invoice": Invoice No. only;
// "mix": Invoice No. when invoiced, else Receipt No.; anything else: both.
export function composeNumber(order, mode = "both") {
    const ticket = numberTicket(order);
    const invoice = invoiceLocal(order);
    const S = ticket ? [{ label: _t(LABEL_TICKET), value: ticket }] : [];
    const F = invoice ? [{ label: _t(LABEL_INVOICE), value: invoice }] : [];
    switch (mode) {
        case "ticket": return S;
        case "invoice": return F;
        case "mix": return F.length ? F : S;
        default: return [...S, ...F];
    }
}

const two = (n) => String(n).padStart(2, "0");
const qty = (arr) => arr.reduce((a, b) => a + b, 0);

// Tax groups ("VAT 11%") give only the label, and the split when there is more than one group.
function groupTax(order) {
    try {
        const t = order.prices?.taxDetails;
        if (!t?.has_tax_groups) {
            return [];
        }
        const out = [];
        for (const sub of t.subtotals || []) {
            for (const g of sub.tax_groups || []) {
                out.push({ name: g.group_name || _t("Tax"), value: Number(g.tax_amount_currency) || 0 });
            }
        }
        return out;
    } catch {
        return [];
    }
}

// Odoo text dates "YYYY-MM-DD HH:MM:SS" have no zone but are UTC: read as local time they would be off by
// the zone offset.
export function toDate(v) {
    if (!v) {
        return new Date();
    }
    if (typeof v.toJSDate === "function") {
        return v.toJSDate();                          // Luxon date object
    }
    if (v instanceof Date) {
        return v;
    }
    if (typeof v === "string") {
        const iso = v.includes("T") ? v : v.replace(" ", "T");
        return new Date(/([zZ]|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + "Z");
    }
    return new Date(v);
}

// Date chosen for an order inserted with dm_transaction_seal (uiState in the POS that made it, x_dm_insert_date
// when loaded from the server; both UTC text); null otherwise or without that module.
export function timeInsertion(order) {
    const date = order?.uiState?.dmInsertion?.date || (order?.raw?.x_dm_insertion && order.raw.x_dm_insert_date);
    return date ? toDate(date) : null;
}

// "28 Aug 2026 10:09:45" in the cashier computer's time zone.
export function formatTime(d) {
    return `${d.getDate()} ${MONTH[d.getMonth()]} ${d.getFullYear()} ` +
        `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

// Stacked discount label from dm_pos_ext (10+2 = 11.8%), only while the line discount still equals those
// stages; empty means the receipt prints the plain figure.
export function labelDiscount(l) {
    const st = l?.uiState?.dmDiscStages;
    if (!(st?.length > 1)) return l?.x_discount_label || "";
    let rest = 1;
    for (const p of st) rest *= 1 - p / 100;
    const disc = Number(typeof l.getDiscount === "function" ? l.getDiscount() : l.discount) || 0;
    if (Math.abs((1 - rest) * 100 - disc) > 1e-4) return "";
    return st.map((p) => pointDecimal(Math.round(p * 100) / 100)).join("+");
}

/** @param component {order} or {props: {order}}, optional paymentLines */
export function buildReceipt(component, s = loadSmall("")) {
    const order = component.order || component.props.order;
    // Figures are in minor units of the currency (cents; whole units for a currency without decimals).
    const dp = decimalCurrency(order);
    const k = 10 ** dp;
    const round = (x) => toMinor(x, dp);
    const money = (v) => formatMoney(v, dp);
    const precision = precisionQuantity(order);

    // POS Header: first line is the title, the rest the address.
    const textHeader = (order.config?.receipt_header || "").trim();
    const textFooter = (order.config?.receipt_footer || "").trim();
    const lineHeader = textHeader ? textHeader.split("\n") : [];
    const header = {
        title: lineHeader.length ? lineHeader[0].trim() : "",
        rest: lineHeader.slice(1).join("\n").trim(),
    };

    const lines = order.lines || [];
    const incl = lines.map((l) => Number(l.price_subtotal_incl ?? (l.qty ?? 0) * (l.price_unit ?? 0)));
    const totalIncl = qty(incl);
    const totalExcl = typeof order.priceExcl === "number" ? order.priceExcl
        : lines.every((l) => typeof l.price_subtotal === "number")
            ? qty(lines.map((l) => l.price_subtotal)) : totalIncl;
    const ratio = totalIncl ? totalExcl / totalIncl : 1;
    const excl = lines.map((l, i) =>
        typeof l.price_subtotal === "number" ? l.price_subtotal : incl[i] * ratio);
    const existsTax = Math.abs(totalIncl - totalExcl) >= 0.5 / k;

    // Prices incl. or excl. tax: the POS setting, else inferred from the unit prices.
    const settings = order.config?.iface_tax_included;
    let including = settings === "total";
    if (settings !== "total" && settings !== "subtotal") {
        let voiceIncl = 0, voiceExcl = 0;
        lines.forEach((l, i) => {
            const q = Number(l.qty) || 0;
            const d = (Number(l.discount) || 0) / 100;
            if (!q || d >= 1) return;
            if (Math.abs(incl[i] - excl[i]) < 0.5 / k) return;                 // line without tax
            const uI = incl[i] / q / (1 - d), uE = excl[i] / q / (1 - d);
            const p = Number(l.price_unit) || 0;
            if (Math.abs(p - uI) <= Math.abs(p - uE)) voiceIncl++; else voiceExcl++;
        });
        including = voiceIncl > voiceExcl;
    }

    // Without tax details every figure is incl. tax, so Subtotal - Disc. + Rounding = TOTAL DUE still holds.
    const revealTax = s.v.tax === true;
    if (!revealTax) {
        including = true;
    }

    // Price and amount share one tax basis, before discount, so qty x price = amount and the amounts sum to Subtotal.
    let subtotal = 0, discount = 0, totalGoods = 0;
    const line = lines.map((l, i) => {
        const full = l.full_product_name
            || l.product_id?.display_name
            || l.product_id?.name
            || "";
        const m = full.match(/^\[(.+?)\]\s*(.*)$/);
        const q = Number(l.qty) || 0;
        const pu = Number(l.price_unit) || 0;
        const d = Math.min(Math.max((Number(l.discount) || 0) / 100, 0), 1);
        const value = including ? incl[i] : excl[i];            // after discount
        const gross = d < 1 ? value / (1 - d) : q * pu;        // before discount
        const J = round(gross);
        const gift = pu < 0 && q > 0;                        // discount/promo line
        const cut = gift ? 0 : J - round(value);
        if (gift) {
            discount += -J;
        } else {
            subtotal += J;
            discount += cut;
            totalGoods += q;
        }
        return {
            code: l.product_id?.default_code || (m ? m[1] : ""),
            name: m ? m[2] : full,
            qty: formatQuantity(q, precision),
            price: money(round(q ? gross / q : 0)),
            amount: money(J),
            discount: cut > 0 ? money(-cut) : "",
            // "Disc. 3%+5%": each stage gets a % sign
            discountPercent: cut > 0
                ? (labelDiscount(l) ? labelDiscount(l).split("+").map((p) => p + "%").join("+")
                    : formatPercent(d * 100))
                : "",
        };
    });

    // Figures are whole minor units; the rounding difference goes into the tax or discount line so the tally adds up.
    const T0 = round(totalIncl);
    let sub = subtotal, disk = discount;
    const group = groupTax(order);
    const taxAdd = [], taxIncluding = [];

    if (existsTax && !including) {
        let rest = T0 - (sub - disk);                          // = VAT shown
        const line_tax = (group.length > 1 ? group : [{ name: group[0]?.name || _t("Tax"), value: rest }])
            .map((g) => ({ label: g.name, v: round(g.value) }));
        if (group.length <= 1) {
            line_tax[0].v = rest;
        } else {
            const delta = rest - qty(line_tax.map((r) => r.v));
            let iMax = 0;
            line_tax.forEach((r, k) => { if (Math.abs(r.v) > Math.abs(line_tax[iMax].v)) iMax = k; });
            line_tax[iMax].v += delta;
        }
        line_tax.forEach((r) => taxAdd.push({ label: r.label, amount: money(r.v) }));
    } else {
        const delta = (sub - disk) - T0;
        if (delta !== 0) {
            if (disk > 0) disk += delta; else sub -= delta;
        }
        if (existsTax && revealTax) {
            (group.length ? group : [{ name: _t("Tax"), value: totalIncl - totalExcl }])
                .forEach((g) => taxIncluding.push({ label: _t("Incl. ") + g.name, amount: money(round(g.value)) }));
        }
    }

    const existsRound = Number(order.appliedRounding) || 0;
    const TOTAL = existsRound
        ? round(order.roundedPriceIncl ?? totalIncl + existsRound) : T0;
    const ROUNDING = TOTAL - T0;

    let pl = component.paymentLines;
    if (!Array.isArray(pl)) pl = order.payment_ids || [];
    const pay = pl.filter((p) => !p.is_change).map((p) => ({
        label: nameMethod(p.payment_method_id?.name, s.ruleMethod) || _t("Payment"),
        v: round(typeof p.getAmount === "function" ? p.getAmount() : p.amount),
    }));
    const received = qty(pay.map((b) => b.v));
    // Not order.change: in Odoo 19 it is 0 after the payment is validated.
    const back = received - TOTAL;

    const detail = {
        labelSubtotal: existsTax && !including
            ? _t("Subtotal before disc. & tax") : _t("Subtotal before disc."),
        subtotal: money(sub),
        subtotalNeed: money(sub) !== money(TOTAL),
        discount: disk ? money(-disk) : "",
        taxAdd: taxAdd,
        rounding: ROUNDING ? (ROUNDING > 0 ? "+" : "") + money(ROUNDING) : "",
        total: money(TOTAL),
        taxIncluding: taxIncluding,
        pay: pay.map((b) => ({ label: b.label, amount: money(b.v) })),
        received: money(received),
        cashback: pay.length && back > 0 ? money(back) : "",
    };

    const date = formatTime(toDate(order.date_order));

    // Render time, so a reprint shows the reprint time; inserted orders show their chosen date.
    const timePrintout = formatTime(timeInsertion(order) || new Date());

    // POS employee (employee login), then the Odoo user.
    const cashier = order.employee_id?.name
        || order.user_id?.name
        || (order.getCashierName && order.getCashierName())
        || "";

    // Tax base and tax for the large receipt: tax base + tax = total before cash rounding.
    const taxbase = round(totalExcl);

    return {
        header: header,
        footer: textFooter,
        warning: Array.isArray(order.lines) ? "" :
            _t("Item details unreadable. Module dm_receipt needs checking."),
        line: line,
        totalGoods: formatQuantityTotal(totalGoods, precision),
        detail: detail,
        number: composeNumber(order, s.v.number),
        date: date,
        timePrintout: timePrintout,
        cashier: cashier,
        // in currency units, for the large receipt
        totalNumeric: TOTAL / k,             // TOTAL DUE
        taxbaseNumeric: taxbase / k,
        vatNumeric: (T0 - taxbase) / k,
    };
}

// Emergency receipt when buildReceipt fails (Odoo data changed): every value is read on its own in try,
// so items and total still print, with a warning for the admin.
function safe(take, backup) {
    try {
        const value = take();
        return value === undefined || value === null ? backup : value;
    } catch {
        return backup;
    }
}

export function receiptEmergency(component, s = loadSmall("")) {
    const order = safe(() => component.order || component.props.order, {});
    const letterhead = String(safe(() => order.config.receipt_header || "", "")).trim();
    const lineLetterhead = letterhead ? letterhead.split("\n") : [];
    const lines = safe(() => Array.from(order.lines), []);
    const dp = safe(() => decimalCurrency(order), 2);
    const money = (v) => safe(() => formatMoney(toMinor(v, dp), dp), String(v));
    let total = 0;
    const line = lines.map((l) => {
        const amount = Number(safe(() => l.price_subtotal_incl, 0)) || 0;
        total += amount;
        return {
            code: "",
            name: String(safe(() => l.full_product_name || l.product_id.display_name, "?")),
            qty: safe(() => formatQuantity(Number(l.qty) || 0, precisionQuantity(order)), ""),
            price: "",
            amount: money(amount),
            discount: "",
            discountPercent: "",
        };
    });
    return {
        header: { title: (lineLetterhead[0] || "").trim(), rest: lineLetterhead.slice(1).join("\n").trim() },
        footer: String(safe(() => order.config.receipt_footer || "", "")).trim(),
        warning: _t("Simplified receipt: some data could not be read. Module dm_receipt needs checking."),
        line: line,
        totalGoods: "",
        detail: {
            labelSubtotal: _t("Total"), subtotal: money(total), subtotalNeed: false,
            discount: "",
            taxAdd: [], rounding: "", total: money(total),
            taxIncluding: [], pay: [], received: "", cashback: "",
        },
        number: safe(() => composeNumber(order, s.v.number), []),
        date: safe(() => formatTime(toDate(order.date_order)), ""),
        timePrintout: formatTime(safe(() => timeInsertion(order), null) || new Date()),
        cashier: "",
    };
}

// Same lines, order and conditions as the receipt.xml template: change both.
export function composeDetail(r) {
    const out = [];
    if (r.subtotalNeed) out.push({ label: r.labelSubtotal, value: r.subtotal });
    if (r.discount) out.push({ label: _t("Disc."), value: r.discount });
    for (const p of r.taxAdd || []) out.push({ label: p.label, value: p.amount });
    for (const p of r.taxIncluding || []) out.push({ label: p.label, value: p.amount, kind: "info" });
    if (r.rounding) out.push({ label: _t("Rounding"), value: r.rounding });
    out.push({ label: _t("TOTAL DUE"), value: r.total, kind: "total" });
    const pay = r.pay || [];
    if (pay.length) {
        out.push({ kind: "separator" });
        for (const b of pay) out.push({ label: b.label, value: b.amount });
        if (pay.length > 1) out.push({ label: _t("Total received"), value: r.received });
        if (r.cashback) out.push({ label: _t("Change"), value: r.cashback });
    }
    return out;
}

function labeled(label, value, twoLine) {
    if (!value) return [];
    return twoLine ? [label, value] : [`${label} ${value}`];
}

/** Text mode payload, POSTed as JSON to DmPOS /cgi-bin/epos/service.cgi. */
export function dataText(receipt, s = loadSmall("")) {
    const g = styleText(s);
    const rest = receipt.header.rest ? receipt.header.rest.split("\n") : [];
    return {
        dmpos_text: 2,
        style: g,
        letterhead: [receipt.header.title, ...rest].filter((x) => x),
        warning: receipt.warning || "",
        line: receipt.line,
        totalGoods: receipt.totalGoods,
        detail: composeDetail(receipt.detail),
        number: (Array.isArray(receipt.number) ? receipt.number : []).map((n) => `${n.label} ${n.value}`),
        date: labeled(_t("Transaction date:"), receipt.date, g.label_date_two_line),
        thanks: s.v.thanks ? [s.v.thanks] : [],
        info: [
            ...labeled(_t("Print date:"), receipt.timePrintout, g.label_info_two_line),
            ...(receipt.cashier ? [_t("Clerk: %s", receipt.cashier)] : []),
        ],
        note: receipt.footer ? receipt.footer.split("\n") : [],
    };
}
