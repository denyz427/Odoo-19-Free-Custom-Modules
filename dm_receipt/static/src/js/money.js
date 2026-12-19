// Numbers on every receipt and in the Settings preview: amounts with the decimals of the order's currency (the POS
// currency), separators and dates in the user's language format, as Odoo shows them.
import { localization } from "@web/core/l10n/localization";
import { formatFloat } from "@web/core/utils/numbers";

const { DateTime } = luxon;

/** Decimal places of the order's currency (Odoo derives them from its Rounding Factor); 2 when unknown. */
export function decimalCurrency(order) {
    const n = order?.currency?.decimal_places;
    return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 2;
}

/** Amount -> whole minor units (cents). toPrecision drops the binary error of x * 10^dp (1.005 * 100 = 100.4999...). */
export function toMinor(x, dp) {
    const v = (Number(x) || 0) * 10 ** dp;
    return Math.round(dp ? Number(v.toPrecision(15)) : v);
}

// Text mode and the large receipt print ASCII only: a no-break or thin space separator becomes a plain space.
const ascii = (text) => text.replace(/\s/g, " ");

/** Minor units -> "1,490,000.00" in the user's language format. */
export function formatMoney(minor, dp) {
    return ascii(formatFloat(minor / 10 ** dp, { digits: [69, dp] }));
}

/** Product Unit precision, as the POS formats quantities (2, Odoo's default, when unknown). */
export function precisionQuantity(order) {
    try {
        const p = order?.models?.["decimal.precision"]?.find((d) => d.name === "Product Unit");
        return Number.isInteger(p?.digits) ? p.digits : 2;
    } catch {
        return 2;
    }
}

/** Line quantity as the POS receipt shows it: whole as is, otherwise with the user's decimal point. */
export function formatQuantity(q, precision) {
    return Number.isInteger(q) ? String(q) : ascii(formatFloat(q, { digits: [69, precision], trailingZeros: false }));
}

/** Sum of quantities, with thousands separators. */
export function formatQuantityTotal(q, precision) {
    return ascii(formatFloat(q, { digits: [69, precision], trailingZeros: false }));
}

export function formatPercent(p) {
    return ascii(formatFloat(p, { digits: [69, 2], trailingZeros: false })) + "%";
}

/** 12.5 -> "12,5" for a user whose decimal point is a comma (stacked discount labels). */
export function pointDecimal(text) {
    return String(text).replace(".", separatorAscii().point);
}

/** Separators of the user's language for markup printed as ASCII. */
export function separatorAscii() {
    return {
        thousands: ascii(localization.thousandsSep || ""),
        point: ascii(localization.decimalPoint || "."),
        grouping: localization.grouping || [3, 0],
    };
}

/** Date in the user's date format with Latin digits. */
export function formatDay(d) {
    return DateTime.fromJSDate(d).reconfigure({ numberingSystem: "latn" }).toFormat(localization.dateFormat);
}
