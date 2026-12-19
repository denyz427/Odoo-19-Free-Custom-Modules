// Transaction Seal storage in this browser, and its cryptography. Its own storage bucket (Chrome/Edge 122+)
// survives Odoo's "Reload data" and "Delete all indexed DB", which clear only the default bucket. Clearing
// site data deletes it too: detected on the server (new key, missing numbers), not prevented.
// A device row may hold lockOld, the device this browser had before it; queue rows carry the key of
// their device, and a row without one belongs to the POS's current device.
const BUCKET = "dm_seal"; // storage bucket names: a-z, 0-9, "_" and "-" only
const DATABASE = "dm_seal";
const STORES = ["device", "queue", "seals", "status"]; // device per pos.config id, upload queue, seal per order uuid, small values
const SIGNING = { name: "ECDSA", hash: "SHA-256" };
const KEY_TYPE = { name: "ECDSA", namedCurve: "P-256" };

let opening = null; // Promise of the open database, once per page (again after it was closed)

function request(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function factory() {
    if (!navigator.storageBuckets) {
        return indexedDB;
    }
    try {
        // persisted: not cleared under disk pressure once the browser grants persistent storage
        return (await navigator.storageBuckets.open(BUCKET, { persisted: true })).indexedDB;
    } catch (error) {
        console.warn("dm_transaction_seal: storage bucket unavailable, using the default storage", error);
        return indexedDB;
    }
}

async function open() {
    const req = (await factory()).open(DATABASE, 1);
    req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("device");
        db.createObjectStore("queue", { autoIncrement: true }).createIndex("config", "config_id");
        db.createObjectStore("seals").createIndex("created", "created");
        db.createObjectStore("status");
    };
    const db = await request(req);
    db.onversionchange = () => {
        db.close(); // another tab opened this database with a higher schema version
        opening = null;
    };
    // Closed by the browser (site data cleared while the POS is open, storage failure): opened again by the next
    // caller, which then finds the device gone and makes a new one
    db.onclose = () => (opening = null);
    return db;
}

function database() {
    if (!opening) {
        opening = open();
        opening.catch(() => (opening = null)); // tried again by the next caller
    }
    return opening;
}

// Runs `work(stores)` in one transaction: all of it is saved, or nothing. Resolves with its result once
// saved. `work` may await only the stores' requests (request()), any other await ends the transaction.
export async function transaction(mode, work, retried = false) {
    const connection = database();
    const db = await connection;
    let tx;
    try {
        tx = db.transaction(STORES, mode);
    } catch (error) {
        // Closed before its close event arrived: opened again, once
        if (error?.name !== "InvalidStateError" || retried) {
            throw error;
        }
        if (opening === connection) {
            opening = null;
        }
        return transaction(mode, work, true);
    }
    const stores = Object.fromEntries(STORES.map((name) => [name, tx.objectStore(name)]));
    const done = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = tx.onabort = () => reject(tx.error);
    });
    let result;
    try {
        result = await work(stores);
    } catch (error) {
        done.catch(() => {});
        try {
            tx.abort();
        } catch {
            // already finished
        }
        throw error;
    }
    await done;
    return result;
}
export { request };

// One holder at a time across the tabs of this browser (Web Locks); in this tab only without them
const localLocks = new Map();
export function withLock(name, work) {
    if (navigator.locks) {
        return navigator.locks.request(name, work);
    }
    const run = (localLocks.get(name) || Promise.resolve()).then(work);
    localLocks.set(name, run.catch(() => {}));
    return run;
}

// Cryptography
const encoder = new TextEncoder();

function toBase64(buffer) {
    let text = "";
    for (const byte of new Uint8Array(buffer)) {
        text += String.fromCharCode(byte);
    }
    return btoa(text);
}

function fromBase64(text) {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

export async function sha256(text) {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function newKeyPair() {
    const pair = await crypto.subtle.generateKey(KEY_TYPE, false, ["sign", "verify"]);
    // Private key non-extractable: the browser signs with it but never hands it out, not even to this code
    return { privateKey: pair.privateKey, publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey) };
}

export async function sign(privateKey, text) {
    return toBase64(await crypto.subtle.sign(SIGNING, privateKey, encoder.encode(text)));
}

// False for a wrong signature or a key that is not a valid P-256 public key
export async function verify(publicJwk, signature, text) {
    try {
        const key = await crypto.subtle.importKey("jwk", publicJwk, KEY_TYPE, false, ["verify"]);
        return await crypto.subtle.verify(SIGNING, key, fromBase64(signature), encoder.encode(text));
    } catch {
        return false;
    }
}
