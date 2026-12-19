// Asks DmPOS on the cashier PC what it can print (logo, laser); same code in dm_invoice_do_format dmpos.js: change both.
// DmPOS answers {"ask": "capabilities"} without printing; a DmPOS that does not know the question, or one switched
// off, gives null (no logo).
// Never add "dmpos_text" to the ePOS question: a DmPOS that does not know it prints that as a blank text receipt.
export const LIMIT_ASK_MS = 1500;
const SAVE_CAPABLE_MS = 5 * 60 * 1000;
const SAVE_NO_MS = 30 * 1000;
const stash = new Map();

/** url: the print address of that path; ask: that path's request-kind marker. Returns capabilities or null. */
export async function capabilities(url, ask = {}, fetchFn = fetch, limitMs = LIMIT_ASK_MS) {
    const old = stash.get(url);
    if (old && Date.now() - old.time < (old.content ? SAVE_CAPABLE_MS : SAVE_NO_MS)) {
        return old.content;
    }
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), limitMs);
    let content = null;
    try {
        // text/plain = simple request: no CORS preflight, one round trip
        const resp = await fetchFn(url, {
            method: "POST",
            headers: { "Content-Type": "text/plain" },
            body: JSON.stringify({ ...ask, ask: "capabilities" }),
            signal: control.signal,
        });
        const j = resp.ok ? await resp.json() : null;
        content = j && j.success && j.capabilities && typeof j.capabilities === "object" ? j.capabilities : null;
    } catch {
        content = null;                 // DmPOS off, refused, answer not JSON, or timed out
    } finally {
        clearTimeout(timer);
    }
    stash.set(url, { time: Date.now(), content });
    return content;
}

/** Called when DmPOS refused data with a logo, so the next print asks again. */
export function forgetCapability(url) {
    stash.delete(url);
}
