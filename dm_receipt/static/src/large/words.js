// Amount in words for the large receipt: English in Title Case like Odoo's amount_to_text ("One Thousand Two
// Hundred Fifty <unit> and Fifty <subunit>"), Indonesian for Indonesian users. Unit words come from res.currency
// (js/large.js reads them); without them the ISO code and the minor part as a fraction are printed.
import { toMinor } from "@dm_receipt/js/money";
import { inWords } from "@dm_receipt/large/render";

const ONES = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
    "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALE = [[1e12, "Trillion"], [1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"]];

function belowThousand(n) {
    const out = [];
    if (n >= 100) out.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    const rest = n % 100;
    if (rest >= 20) out.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${ONES[rest % 10]}` : ""));
    else if (rest || !out.length) out.push(ONES[rest]);
    return out.join(" ");
}

/** Whole number 0 to 999,999,999,999,999 -> "Twelve Thousand Three Hundred Forty-Five". */
export function wordsEnglish(n) {
    if (n < 1000) return belowThousand(n);
    const out = [];
    let rest = n;
    for (const [big, name] of SCALE) {
        if (rest >= big) {
            out.push(`${belowThousand(Math.floor(rest / big))} ${name}`);
            rest %= big;
        }
    }
    if (rest) out.push(belowThousand(rest));
    return out.join(" ");
}

/**
 * @param currency {name: ISO code, dp: decimal places}
 * @param labels {unit, subunit} from res.currency, or null
 * @param indonesian Indonesian number words in lower case, else English
 */
export function spelledAmount(value, currency, labels, indonesian) {
    const dp = currency.dp;
    const k = 10 ** dp;
    const minor = toMinor(Math.abs(value), dp);
    const major = Math.floor(minor / k);
    const part = minor - major * k;
    const words = indonesian ? inWords : wordsEnglish;
    const unit = String(labels?.unit || "").trim();
    const subunit = String(labels?.subunit || "").trim();
    const name = (label) => (indonesian ? label.toLowerCase() : label);
    let text = [words(major), unit ? name(unit) : currency.name].filter(Boolean).join(" ");
    if (part) {
        const and = indonesian ? " " : " and ";
        text += and + (subunit ? `${words(part)} ${name(subunit)}` : `${String(part).padStart(dp, "0")}/${k}`);
    }
    return (value < 0 && minor ? (indonesian ? "minus " : "Minus ") : "") + text;
}
