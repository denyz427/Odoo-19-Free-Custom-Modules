// Browser print of the small receipt: optionally sets the @page height to the receipt contents.

// true: paper length follows the receipt (roll paper); false: fixed @page from print.scss (pre-printed forms).
const LONG_AUTOMATIC = false;
const REMAINDER_LOWER_MM = 2;           // raise to 3 or 4 if the last line is still cut off

const PX_PER_MM = 96 / 25.4;

function adjustSizePaper() {
    if (!LONG_AUTOMATIC) {
        return;
    }

    // Tallest one: a hidden print copy may sit next to the one on screen.
    const all = document.querySelectorAll(".pos-receipt.receipt-dm");
    if (!all.length) {
        return;
    }
    let el = null;
    let heightPx = 0;
    for (const n of all) {
        const h = n.getBoundingClientRect().height;
        if (h > heightPx) {
            heightPx = h;
            el = n;
        }
    }
    // not rendered yet
    if (!el || heightPx < 50) {
        return;
    }

    const computed = getComputedStyle(el);
    const width = (computed.getPropertyValue("--width-paper") || "76mm").trim();
    const heightMm = Math.ceil(heightPx / PX_PER_MM) + REMAINDER_LOWER_MM;

    let style = document.getElementById("receipt-dm-size-paper");
    if (!style) {
        style = document.createElement("style");
        style.id = "receipt-dm-size-paper";
        // last in <head> so it beats the @page in print.scss
        document.head.appendChild(style);
    }
    style.textContent =
        "@media print { @page { size: " + width + " " + heightMm + "mm; margin: 0; } }";

    // Right size here but longer paper means the printer driver is at fault.
    console.log("[receipt dm] paper size sent to the printer:", width, "x", heightMm + "mm");
}

// beforeprint: the receipt height is final by then.
window.addEventListener("beforeprint", adjustSizePaper);
