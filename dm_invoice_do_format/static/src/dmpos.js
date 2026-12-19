/** @odoo-module **/
/**
 * DmPOS calls for dot-matrix and laser PDF printing. DmPOS answers {"ask": "capabilities"} with {"success": true,
 * "capabilities": {logo_big, logo_small, laser}}. A DmPOS that does not know that question rejects it before printing
 * anything and one that is off does not answer: both give null, so the document prints without those capabilities.
 */
import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";

export const ADDRESS_DEFAULT = "https://127.0.0.1";
const SAVE_CAPABLE_MS = 5 * 60 * 1000;
const SAVE_NO_MS = 30 * 1000;
const stash = new Map();

export async function postDmPOS(address, lane, content, { kind = "application/json", limitMs = 60000 } = {}) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), limitMs);
    try {
        return await fetch(address.replace(/\/+$/, "") + lane, {
            method: "POST",
            headers: { "Content-Type": kind },
            body: content,
            signal: control.signal,
        });
    } finally {
        clearTimeout(timer);
    }
}

/** DmPOS capabilities at that address + path, or null. ask: the request-type marker of that path. */
export async function capabilities(address, lane, ask, limitMs) {
    const key = `${address}|${lane}`;
    const old = stash.get(key);
    if (old && Date.now() - old.time < (old.content ? SAVE_CAPABLE_MS : SAVE_NO_MS)) {
        return old.content;
    }
    let content = null;
    try {
        // text/plain = simple request: no CORS preflight, one round trip
        const resp = await postDmPOS(address, lane, JSON.stringify({ ...ask, ask: "capabilities" }),
            { kind: "text/plain", limitMs });
        const j = resp.ok ? await resp.json() : null;
        content = j && j.success && j.capabilities && typeof j.capabilities === "object" ? j.capabilities : null;
    } catch {
        content = null;             // DmPOS off, rejected, or timed out
    }
    stash.set(key, { time: Date.now(), content });
    return content;
}

/** Setting -> "scheme://host[:port]": empty = ADDRESS_DEFAULT, no scheme = https://, a path is dropped. Throws on non-http(s). */
export function tidyAddress(formfield) {
    const text = (formfield || "").trim();
    if (!text) {
        return ADDRESS_DEFAULT;
    }
    let url = null;
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
        // handled below
    }
    if (!url || !["http:", "https:"].includes(url.protocol)) {
        throw new Error(_t('DmPOS Address "%s" in Settings > Sales > Document Letterhead is not valid. ' +
                           "Example: https://127.0.0.1 or https://127.0.0.1:8443", text));
    }
    return url.origin;
}

const addressCompany = new Map();      // active company id -> Promise of the address

/** Read once per page; forgetAddress() after a failed call lets a just-changed address work without a reload. */
export function addressDmPOS(env) {
    const id = user.activeCompany.id;
    if (!addressCompany.has(id)) {
        const promise = env.services.orm.read("res.company", [id], ["x_dm_dmpos_address"])
            .then(([company]) => tidyAddress(company && company.x_dm_dmpos_address));
        promise.catch(() => addressCompany.delete(id));      // read failed: try again on the next print
        addressCompany.set(id, promise);
    }
    return addressCompany.get(id);
}

/** DmPOS cannot be reached: its address is read again from Settings on the next print. */
export function forgetAddress() {
    addressCompany.clear();
}

/** Forget the stored answer (print failed: ask again next time). */
export function forgetCapability(address, lane) {
    stash.delete(`${address}|${lane}`);
}
