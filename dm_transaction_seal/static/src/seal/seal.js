// Transaction Seal in the POS (server side: data/rules.xml). At payment each sale gets a record numbered per
// device without gaps, signed, kept in this browser (seal_store.js) and uploaded apart from the order.
// Nothing here may stop a sale: every step catches its own errors.
import { markRaw } from "@odoo/owl";
import { formatCurrency } from "@web/core/currency";
import { serializeDateTime } from "@web/core/l10n/dates";
import { storedText } from "../translations/translations";
import { newKeyPair, request, sha256, sign, transaction, verify, withLock } from "./seal_store";

const { DateTime } = luxon;

export const SALE_KINDS = ["sell", "refund", "insertion"];
const SEAL_FORMAT = "seal1";
const JOURNAL_FORMAT = "dm_transaction_seal.journal/1";
const TICK_MS = 60000; // upload, heartbeat, journal, replaced device
const NETWORK_WATCH_MS = 5000; // offline periods (also checked before every sale is numbered)
const OFFLINE_MIN_MS = 120000; // shorter interruptions are not recorded
const SEND_BATCH = 100; // records per upload call
const HOLD_FOR_ORDER_MS = 10 * 60000; // a sale's record waits at most this long for its order's upload
const SEAL_KEEP_MS = 2 * 86400000; // seals of uploaded sales are kept this long for rebuilt backups
const PRUNE_EVERY_MS = 3600000;
const CHECK_LOCK = "dm_seal_check"; // server checks of backup files and what is made from them, one tab at a time
// Texts the records store: Indonesian when the POS user's language is Indonesian, otherwise English (storedText)
const eventName = (kind) =>
    ({
        start: storedText("New key"),
        resume: storedText("Replaces an old device"),
        reset: storedText("Data reload"),
        offline: storedText("Offline period"),
        code_odoo: storedText("Odoo device code changed"),
        browser: storedText("Opened in a browser that is not allowed"),
    })[kind];

// What the signature covers; the order data through its hash
export const canonical = (seal) =>
    [SEAL_FORMAT, seal.key, seal.config_id, seal.number, seal.kind, seal.uuid, seal.ticket, seal.time_pc, seal.total, seal.hash]
        .join("|");

const now = () => serializeDateTime(DateTime.now());

// navigator.userAgentData brands. "Google Chrome" last: Vivaldi can be set to present itself as Chrome.
const BROWSER_BRANDS = [
    "Microsoft Edge",
    "Opera GX",
    "Opera",
    "Brave",
    "YaBrowser",
    "Yandex",
    "Samsung Internet",
    "Vivaldi",
    "Google Chrome",
];
// Words in the user agent text, for browsers that send no brands or only "Chromium"
const BROWSER_AGENT_WORDS = [
    [/\bEdg(A|iOS)?\//, "Microsoft Edge"],
    [/\b(OPR|OPiOS)\//, "Opera"],
    [/\bYaBrowser\//, "Yandex Browser"],
    [/\bSamsungBrowser\//, "Samsung Internet"],
    [/\bVivaldi\//, "Vivaldi"],
    [/\b(Firefox|FxiOS)\//, "Mozilla Firefox"],
    [/\bCriOS\//, "Google Chrome"],
];

// This browser's name on devices, records and journals. The same name as dm_pos_ext's browser lock gives
// (currentBrowser.label), so one browser has one name with and without that module.
// Set by seal_patch.js once the hooks into dm_pos_ext's backup are attached
export const hooks = { backup: false };

export function browserName() {
    const brands = (navigator.userAgentData?.brands || []).map((entry) => entry.brand);
    const agent = navigator.userAgent;
    if (navigator.brave) {
        return "Brave"; // Brave marks itself here, also when it reports like Chrome
    }
    const brand = BROWSER_BRANDS.find((name) => brands.includes(name));
    if (brand) {
        return brand;
    }
    const word = BROWSER_AGENT_WORDS.find(([pattern]) => pattern.test(agent));
    if (word) {
        return word[1];
    }
    const named = brands.find((name) => name !== "Chromium" && !/not.*brand/i.test(name));
    if (named) {
        return named; // e.g. HeadlessChrome
    }
    if (brands.includes("Chromium") || /\bChromium\//.test(agent)) {
        return "Chromium";
    }
    if (/\bChrome\//.test(agent)) {
        return "Google Chrome"; // no client hints: an old version, or plain http
    }
    if (/\bVersion\/[\d.]+.*\bSafari\//.test(agent)) {
        return "Safari";
    }
    return "another browser";
}

// A paid sale that is not completely on the server yet: the order itself, or a payment made after the order was
// saved there as a draft. The same rule as dm_pos_ext's upload count.
export function isUnsyncedPaidOrder(order) {
    return (
        order.finalized &&
        order.state !== "cancel" &&
        (!order.isSynced || order.payment_ids.some((payment) => !payment.isSynced))
    );
}

// localStorage mark of the device that last started this POS in this browser (Seal.noteStart)
const MARK_PREFIX = "dm_seal_active_";
const markKey = (configId) => `${MARK_PREFIX}${configId}`;

// Core's Reload Data resets one POS but clears every localStorage key, also the marks of the other POS of this
// browser. Returns a function that puts those marks back.
export function keepOtherMarks(configId) {
    let marks = [];
    try {
        marks = Object.keys(localStorage)
            .filter((key) => key.startsWith(MARK_PREFIX) && key !== markKey(configId))
            .map((key) => [key, localStorage.getItem(key)]);
    } catch {
        // localStorage unavailable: no mark to keep
    }
    return () => {
        try {
            for (const [key, value] of marks) {
                if (localStorage.getItem(key) === null) {
                    localStorage.setItem(key, value);
                }
            }
        } catch {
            // localStorage unavailable
        }
    };
}

// A queue row of this device: a row without a key counts as this device's
const ownRow = (row, key) => (row.key || key) === key;

// Records of one POS in the upload queue, oldest first
function readQueue(queue, configId, limit) {
    return new Promise((resolve, reject) => {
        const rows = [];
        const cursor = queue.index("config").openCursor(IDBKeyRange.only(configId));
        cursor.onsuccess = () => {
            const position = cursor.result;
            if (!position || rows.length >= limit) {
                resolve(rows);
                return;
            }
            rows.push({ key: position.primaryKey, value: position.value });
            position.continue();
        };
        cursor.onerror = () => reject(cursor.error);
    });
}

export class Seal {
    constructor(pos) {
        this.pos = pos;
        this.configId = pos.config.id;
        this.browser = browserName(); // cannot change while the page is open
        this.lockName = `dm_seal_${this.configId}`; // the device row and its counter
        this.identity = null; // this browser's device for this POS (key, keys)
        this.createdNow = false; // the device was made by this page
        this.ready = null; // Promise of this.identity, see whenReady
        this.started = false; // noteStart done
        this.sealing = new Map(); // order uuid -> seal of the payment running now
        this.serverDevices = new Map(); // key -> id of the device's row on the server
        this.sending = null;
        this.sendAgain = false; // asked while an upload ran: one more round after it
        this.ticking = false;
        this.networkWatch = Promise.resolve(); // watchNetwork checks, one after the other
        this.offlineStored = false; // an offline period is stored (seen by this page)
        this.browserNoted = ""; // last "browser" record made by this page (key and day)
        this.journalNumber = null; // last number written to the journal by this page
        this.journalWriting = null;
        this.journalAgain = false;
        this.prunedAt = 0;
        markRaw(this); // not wrapped by the reactive POS store: keys are native objects
        this.whenReady().catch(() => {}); // loaded now; after a failure, by the next caller
    }

    // Never throws. What fails now (e.g. storage not answering yet) is tried again by every tick.
    async start() {
        window.addEventListener("pos-network-online", () => {
            this.watchNetwork(true); // the server answered: an offline period ends
            this.tick();
        });
        setInterval(() => this.tick(), TICK_MS);
        setInterval(() => this.watchNetwork(), NETWORK_WATCH_MS);
        await this.watchNetwork();
        this.tick();
    }

    // This browser's device for this POS; a failed load (storage not answering yet) is retried by the next caller
    whenReady() {
        if (!this.ready) {
            const ready = this.loadIdentity(this.identity?.key);
            this.ready = ready;
            ready.catch(() => this.ready === ready && (this.ready = null));
        }
        return this.ready;
    }

    // The storage was wiped while the POS was open: the next caller loads the current device or makes a new one
    renew(identity) {
        if (this.identity === identity) {
            this.ready = null;
        }
    }

    // This browser's device for this POS; made the first time (new key pair, record "start"). previous: the device
    // this page had before its storage was wiped
    loadIdentity(previous = null) {
        return withLock(this.lockName, async () => {
            const existing = await transaction("readonly", ({ device }) => request(device.get(this.configId)));
            if (existing) {
                return existing;
            }
            const { privateKey, publicJwk } = await newKeyPair();
            const identity = {
                key: crypto.randomUUID(),
                config_id: this.configId,
                privateKey,
                publicJwk,
                number: 0,
                browser: this.browser,
                codeOdoo: this.odooDeviceCode(),
                created: new Date().toISOString(),
                new: true, // until the backup folder was searched for the journal of a replaced device
                lockOld: previous, // the device it replaces, when known (findReplacedDevice)
            };
            const start = this.event("start", { browser: this.browser, code_odoo: identity.codeOdoo });
            start.vals.x_lock_public = JSON.stringify(publicJwk);
            start.key = identity.key;
            await transaction("readwrite", ({ device, queue }) => {
                device.put(identity, this.configId);
                queue.add(start);
            });
            this.createdNow = true;
            return identity;
        }).then((identity) => (this.identity = identity));
    }

    odooDeviceCode() {
        try {
            return String(this.pos.device?.identifier ?? ""); // throws while Odoo has no device code yet
        } catch {
            return "";
        }
    }

    deviceName(identity) {
        return `${this.pos.config.name} - ${this.browser} - ${identity.key.slice(0, 8)}`;
    }

    // A record that is not a sale, for the upload queue
    event(kind, info, fields = {}) {
        return {
            config_id: this.configId,
            created: Date.now(),
            vals: {
                x_name: eventName(kind),
                x_kind: kind,
                x_config_id: this.configId,
                x_browser: this.browser,
                x_code_odoo: this.odooDeviceCode(),
                x_time_pc: now(),
                x_info: JSON.stringify(info),
                ...fields,
            },
        };
    }

    // Queued for the device this browser has now; a record naming another device could never be sent, so it is dropped
    async queueEvents(events, identityUpdate = null) {
        if (!events.length && !identityUpdate) {
            return;
        }
        await withLock(this.lockName, () =>
            transaction("readwrite", async ({ device, queue }) => {
                const row = await request(device.get(this.configId));
                if (identityUpdate && row && row.key === this.identity?.key) {
                    device.put({ ...row, ...identityUpdate }, this.configId);
                }
                for (const event of events) {
                    if (!event.key || event.key === row?.key) {
                        queue.add({ ...event, key: row?.key });
                    }
                }
            })
        );
    }

    // Odoo device code changed, POS storage reset, the device a new one replaces. Run by every tick until it
    // succeeded once.
    async noteStart() {
        const identity = await this.whenReady();
        const events = [];
        const identityUpdate = {};
        const code = this.odooDeviceCode();
        if (code && code !== identity.codeOdoo) {
            if (identity.codeOdoo) {
                events.push(this.event("code_odoo", { old: identity.codeOdoo, new: code }));
            }
            identityUpdate.codeOdoo = code;
        }
        // Odoo's Reload Data (and the error screens' reset) clear localStorage; this browser's
        // Seal storage survives it, so a missing mark means a reset since the POS was last opened
        const key = markKey(this.configId);
        let mark = identity.key; // localStorage unavailable: nothing to compare
        try {
            mark = localStorage.getItem(key);
        } catch {
            // see above
        }
        if (!this.createdNow && mark !== identity.key) {
            events.push(
                this.event("reset", {
                    note: storedText("POS data in this browser was removed since the POS was last opened (Reload Data or site data removed)."),
                })
            );
        }
        // A new device while the mark of the one before stayed (only Seal's storage was wiped): it replaces that one
        if (identity.new && !identity.lockOld && mark && mark !== identity.key) {
            identityUpdate.lockOld = mark;
        }
        await this.queueEvents(events, Object.keys(identityUpdate).length ? identityUpdate : null);
        Object.assign(identity, identityUpdate);
        try {
            localStorage.setItem(key, identity.key); // only now: a start that failed is noted again
        } catch {
            // localStorage unavailable
        }
        this.started = true;
    }

    // Opened in a browser the logged-in cashier's right does not allow (dm_pos_ext's browser lock; without that
    // module no browser is required and nothing is recorded): once a day per POS and right.
    // Also checked after every cashier login (seal_patch.js): with employee login nobody is logged in at start.
    // Never throws.
    async checkBrowser() {
        const pos = this.pos;
        if (!pos.dmBrowserBlocked) {
            return;
        }
        const key = `browser:${this.configId}:${pos.dmBrowserField || ""}`;
        const day = new Date().toDateString();
        if (this.browserNoted === `${key} ${day}`) {
            return;
        }
        try {
            const record = this.event(
                "browser",
                { required: pos.dmBrowserRequiredName, detected: this.browser, user_agent: navigator.userAgent },
                { x_cashier: pos.getCashier()?.name || "" }
            );
            await withLock(this.lockName, () =>
                transaction("readwrite", async ({ device, status, queue }) => {
                    if ((await request(status.get(key))) === day) {
                        return; // recorded today by another tab
                    }
                    const row = await request(device.get(this.configId));
                    status.put(day, key);
                    queue.add({ ...record, key: row?.key });
                })
            );
            this.browserNoted = `${key} ${day}`;
        } catch (error) {
            console.warn("dm_transaction_seal: browser not recorded", error);
        }
    }

    // Sealing a sale

    // Called by the payment hooks; one seal per payment even when asked twice (backup and validation)
    sealFor(order) {
        let sealing = this.sealing.get(order.uuid);
        if (!sealing) {
            let facts;
            try {
                facts = this.saleFacts(order); // now, as paid: the order changes after the upload
            } catch (error) {
                return Promise.reject(error);
            }
            sealing = this.seal(facts);
            this.sealing.set(order.uuid, sealing);
            const forget = () =>
                setTimeout(() => this.sealing.get(order.uuid) === sealing && this.sealing.delete(order.uuid), 60000);
            sealing.then(forget, forget);
        }
        return sealing;
    }

    // A new payment of this order (the previous one was refused by the server) gets a new seal
    newPayment(order) {
        this.sealing.delete(order.uuid);
    }

    saleFacts(order) {
        order.setOrderPrices?.(); // totals as uploaded: core does the same before every upload
        return {
            uuid: order.uuid,
            kind: order.uiState?.dmInsertion ? "insertion" : order.isRefund ? "refund" : "sell",
            ticket: order.pos_reference || order.name || "",
            total: order.amount_total,
            cashier: order.employee_id?.name || order.user_id?.name || "",
            summary: this.summary(order),
            data: JSON.stringify(this.orderData(order)),
            timePc: now(),
        };
    }

    // The whole order as sync_from_ui takes it (a backup file re-sends exactly this). Odoo's data holds only lines and
    // payments not sent yet or changed; the synced ones are added as new with their uuid, which the server turns into
    // an update. keepCommands: no side effect on the upload.
    orderData(order) {
        const data = order.serializeForORM({ keepCommands: true });
        for (const [field, parent] of [
            ["lines", "order_id"],
            ["payment_ids", "pos_order_id"],
        ]) {
            const commands = data[field] || [];
            const present = new Set(commands.filter((command) => command[0] === 0 || command[0] === 1).map((command) => command[2]?.uuid));
            for (const child of order[field]) {
                if (child.isSynced && !present.has(child.uuid)) {
                    const vals = child.serializeForORM({ keepCommands: true });
                    delete vals.id;
                    delete vals[parent];
                    delete vals.relations_uuid_mapping; // read by the server for the order only
                    commands.push([0, 0, vals]);
                }
            }
            data[field] = commands;
        }
        return data;
    }

    summary(order) {
        const money = (amount) => formatCurrency(amount, this.pos.currency.id);
        const lines = order.lines.map(
            (line) =>
                `${line.qty} x ${line.getFullProductName?.() || line.full_product_name || line.product_id?.display_name || ""} ` +
                `@ ${money(line.price_unit)}${line.discount ? ` ${storedText("discount %s%%", line.discount)}` : ""}`
        );
        const payments = order.payment_ids.map((payment) => `${payment.payment_method_id?.name || ""} ${money(payment.amount)}`);
        return [
            ...lines,
            storedText("Total: %s", money(order.amount_total)),
            storedText("Paid: %s", payments.join("; ")),
            ...(order.partner_id ? [storedText("Customer: %s", order.partner_id.name)] : []),
        ].join("\n");
    }

    // Next number, signature, then counter + record + seal saved together; one tab at a time
    async seal(facts, retried = false) {
        const identity = await this.whenReady();
        await this.watchNetwork(); // an offline period starts before the first sale made in it
        const hash = await sha256(facts.data);
        const seal = await withLock(this.lockName, async () => {
            const row = await transaction("readonly", ({ device }) => request(device.get(this.configId)));
            if (row?.key !== identity.key) {
                return null; // this browser's storage was wiped while the POS was open
            }
            const seal = {
                format: SEAL_FORMAT,
                key: row.key,
                config_id: this.configId,
                number: row.number + 1,
                kind: facts.kind,
                uuid: facts.uuid,
                ticket: facts.ticket,
                time_pc: facts.timePc,
                total: facts.total,
                hash,
            };
            seal.mark_hand = await sign(identity.privateKey, canonical(seal));
            seal.data = facts.data;
            await transaction("readwrite", ({ device, queue, seals }) => {
                device.put({ ...row, number: seal.number }, this.configId);
                queue.add(this.saleRecord(seal, facts));
                seals.put({ seal, config_id: this.configId, created: Date.now() }, seal.uuid);
            });
            return seal;
        });
        if (!seal) {
            if (retried) {
                throw new Error("Transaction Seal: the device cannot be created in this browser");
            }
            this.renew(identity); // new device ("start")
            return this.seal(facts, true);
        }
        this.writeJournal();
        this.send();
        return seal;
    }

    saleRecord(seal, facts) {
        return {
            config_id: this.configId,
            key: seal.key,
            created: Date.now(),
            vals: {
                x_name: `${seal.ticket || storedText("Transaction")} (#${seal.number})`,
                x_kind: seal.kind,
                x_number: seal.number,
                x_order_uuid: seal.uuid,
                x_ticket: seal.ticket,
                x_config_id: this.configId,
                x_cashier: facts.cashier,
                x_browser: this.browser,
                x_code_odoo: this.odooDeviceCode(),
                x_time_pc: seal.time_pc,
                x_total: seal.total,
                x_summary: facts.summary,
                x_data: seal.data,
                x_hash: seal.hash,
                x_mark_hand: seal.mark_hand,
            },
        };
    }

    // The saved seal of an order, for a backup file rebuilt after a page reload
    async storedSeal(uuid) {
        const entry = await transaction("readonly", ({ seals }) => request(seals.get(uuid)));
        return entry?.seal || null;
    }

    // Upload

    // Uploads the waiting records, oldest first, then the device status. One upload per POS across the
    // tabs of this browser. Never throws: what is not sent waits for the next try.
    send() {
        if (this.pos.data.network.offline) {
            return Promise.resolve();
        }
        if (this.sending) {
            this.sendAgain = true; // e.g. a sale sealed while the last batch was on its way
            return this.sending;
        }
        this.sending = (async () => {
            do {
                this.sendAgain = false;
                if (await this.withSender(() => this.sendNow())) {
                    await this.watchNetwork(true); // the server answered: an offline period ends
                }
            } while (this.sendAgain && !this.pos.data.network.offline);
        })()
            .catch((error) => {
                this.serverDevices.clear(); // looked up again next time (a row may have been removed)
                console.warn("dm_transaction_seal: records wait for the next upload", error);
            })
            .finally(() => (this.sending = null));
        return this.sending;
    }

    // The upload and the device row on the server: one tab at a time, so the row is created once
    withSender(work) {
        return withLock(`dm_seal_send_${this.configId}`, work);
    }

    // True when the server answered (the device status was written)
    async sendNow() {
        const identity = await this.whenReady();
        const deviceId = await this.serverDevice(identity);
        const orm = this.pos.data.orm;
        for (;;) {
            const queued = await transaction("readonly", ({ queue }) => readQueue(queue, this.configId, SEND_BATCH));
            // Stop at the first sale whose order is still uploading: a record and its order arriving together
            // are saved by two transactions that do not see each other (cron_seal_waiting re-matches later).
            // Also at the first record of another device (storage wiped meanwhile): it goes under that device's row.
            const waitFrom = queued.findIndex(({ value }) => !ownRow(value, identity.key) || this.waitsForOrder(value));
            const batch = waitFrom < 0 ? queued : queued.slice(0, waitFrom);
            if (!batch.length) {
                break;
            }
            await orm.create(
                "x_dm_seal_memo",
                batch.map(({ value }) => ({ ...value.vals, x_device_id: deviceId }))
            );
            // Only the rows sent: after a wipe, a new device's rows may have the same keys
            await transaction("readwrite", async ({ queue }) => {
                for (const { key, value } of batch) {
                    const row = await request(queue.get(key));
                    if (row && row.key === value.key && row.created === value.created) {
                        queue.delete(key);
                    }
                }
            });
            if (waitFrom >= 0) {
                break;
            }
        }
        // Number and waiting count read together: with nothing waiting, every number up to it was sent
        const status = await transaction("readonly", async ({ device, queue }) => ({
            row: await request(device.get(this.configId)),
            waiting: await request(queue.index("config").count(IDBKeyRange.only(this.configId))),
        }));
        if (status.row?.key !== identity.key) {
            this.renew(identity); // replaced: the next round sends for the device this browser has now
            this.sendAgain = true;
            return false;
        }
        await orm.write("x_dm_seal_device", [deviceId], {
            x_heartbeat_pc: now(),
            x_number_reporting: status.row.number || 0,
            x_pending_sent: status.waiting,
            x_code_odoo: this.odooDeviceCode(),
            x_browser: this.browser,
        });
        return true;
    }

    waitsForOrder(row) {
        const uuid = row.vals.x_order_uuid;
        if (!uuid || Date.now() - (row.created || 0) > HOLD_FOR_ORDER_MS) {
            return false;
        }
        const order = this.pos.models["pos.order"].getBy("uuid", uuid);
        return Boolean(order && isUnsyncedPaidOrder(order));
    }

    // The device row on the server, created at the first upload. Missing although its "start" already left the queue:
    // the server lost the device's data (module reinstalled, database replaced). It registers again with the numbers
    // already sent as its baseline (not counted as missing) and with its public key again.
    async serverDevice(identity) {
        if (!this.serverDevices.has(identity.key)) {
            const orm = this.pos.data.orm;
            const [found] = await orm.searchRead("x_dm_seal_device", [["x_lock", "=", identity.key]], ["id"], {
                limit: 1,
            });
            if (found) {
                this.serverDevices.set(identity.key, found.id);
            } else {
                const baseline = await this.lostBaseline(identity);
                const [deviceId] = await orm.create("x_dm_seal_device", [
                    {
                        x_name: this.deviceName(identity),
                        x_lock: identity.key,
                        x_config_id: this.configId,
                        x_browser: this.browser,
                        x_code_odoo: this.odooDeviceCode(),
                        x_number_base: baseline || 0,
                    },
                ]);
                this.serverDevices.set(identity.key, deviceId);
                if (baseline !== null) {
                    const again = this.event(
                        "start",
                        { reason: storedText("The server no longer knows this device (module reinstalled or database replaced)."), number_base: baseline },
                        { x_lock_public: JSON.stringify(identity.publicJwk) }
                    );
                    again.vals.x_name = storedText("Registered again (server data lost)");
                    again.key = identity.key;
                    await this.queueEvents([again]);
                }
            }
        }
        return this.serverDevices.get(identity.key);
    }

    // null while this device's first "start" still waits; otherwise the highest number that already left this
    // browser: just below the oldest sale record still waiting, else the last number used
    async lostBaseline(identity) {
        return transaction("readonly", async ({ device, queue }) => {
            const row = await request(device.get(this.configId));
            const waiting = (await readQueue(queue, this.configId, Infinity)).filter(({ value }) => ownRow(value, identity.key));
            if (waiting.some(({ value }) => value.vals.x_kind === "start")) {
                return null;
            }
            const numbers = waiting.map(({ value }) => value.vals.x_number).filter((n) => Number.isInteger(n) && n > 0);
            return numbers.length ? Math.min(...numbers) - 1 : (row?.key === identity.key && row.number) || 0;
        });
    }

    // Every minute

    // Each step on its own: one that fails does not hold up the others
    async tick() {
        if (this.ticking) {
            return;
        }
        this.ticking = true;
        const steps = [
            () => this.started || this.noteStart(),
            () => this.started && this.findReplacedDevice(), // after noteStart: it knows the device replaced
            () => this.checkBrowser(),
            async () => this.journalNumber !== (await this.currentNumber()) && this.writeJournal(),
            () => this.send(),
            () => this.prune(),
        ];
        for (const step of steps) {
            try {
                await step();
            } catch (error) {
                console.warn("dm_transaction_seal:", error);
            }
        }
        this.ticking = false;
    }

    async currentNumber() {
        return (await transaction("readonly", ({ device }) => request(device.get(this.configId))))?.number || 0;
    }

    // Offline periods of at least OFFLINE_MIN_MS, with the number of sales made meanwhile. The start is
    // stored, so a page reload during the period does not lose it. A period ends only when the server answered
    // (online), not when the POS shows online: during an outage core marks it online for each retry ping.
    // One check at a time; never throws.
    watchNetwork(online = false) {
        this.networkWatch = this.networkWatch.then(() => this.checkNetwork(online));
        return this.networkWatch;
    }

    async checkNetwork(online) {
        const key = `offline:${this.configId}`;
        try {
            if (!online) {
                if (this.offlineStored || !this.pos.data.network.offline) {
                    return;
                }
                await transaction("readwrite", async ({ device, status }) => {
                    if (!(await request(status.get(key)))) {
                        const number = (await request(device.get(this.configId)))?.number || 0;
                        status.put({ start: Date.now(), number }, key);
                    }
                });
                this.offlineStored = true; // by this check or another tab of this POS
                return;
            }
            this.offlineStored = false;
            if (!(await transaction("readonly", ({ status }) => request(status.get(key))))) {
                return;
            }
            const recorded = await withLock(this.lockName, () =>
                transaction("readwrite", async ({ device, status, queue }) => {
                    const period = await request(status.get(key));
                    if (!period) {
                        return false; // ended by another tab
                    }
                    status.delete(key);
                    if (Date.now() - period.start < OFFLINE_MIN_MS) {
                        return false;
                    }
                    const row = await request(device.get(this.configId));
                    const record = this.event("offline", { sale: Math.max(0, (row?.number || 0) - period.number) });
                    record.vals.x_time_pc = serializeDateTime(DateTime.fromMillis(period.start));
                    record.vals.x_time_done = now();
                    queue.add({ ...record, key: row?.key });
                    return true;
                })
            );
            if (recorded) {
                this.send(); // not awaited: also called from within send()
            }
        } catch (error) {
            console.warn("dm_transaction_seal: offline period not recorded", error);
        }
    }

    // Journal in dm_pos_ext's backup folder (pos.orderBackup; none without that module): the last number this
    // device used

    // Coalesced: one write at a time, the latest number wins. Never throws.
    writeJournal() {
        if (this.journalWriting) {
            this.journalAgain = true;
            return;
        }
        this.journalWriting = (async () => {
            do {
                this.journalAgain = false;
                await this.writeJournalNow();
            } while (this.journalAgain);
        })()
            .catch((error) => console.warn("dm_transaction_seal: journal not written", error))
            .finally(() => (this.journalWriting = null));
    }

    async writeJournalNow() {
        const backup = this.pos.orderBackup;
        if (backup && !hooks.backup && !this.hooksMissingLogged) {
            this.hooksMissingLogged = true; // dm_pos_ext is there, yet its backup files get no seal: say it once
            console.error("dm_transaction_seal: the backup files of dm_pos_ext are not sealed (hooks not attached)");
        }
        if (backup?.state.status !== "active") {
            return; // written at the next tick once the folder works
        }
        const identity = await this.whenReady();
        const number = await this.currentNumber();
        const folder = await backup.databaseFolder();
        const file = await folder.getFileHandle(`_seal_${identity.key}.json`, { create: true });
        const writable = await file.createWritable();
        await writable.write(
            JSON.stringify(
                {
                    format: JOURNAL_FORMAT,
                    database: backup.database,
                    config_id: this.configId,
                    key: identity.key,
                    browser: this.browser,
                    number,
                    updated: new Date().toISOString(),
                },
                null,
                2
            )
        );
        await writable.close();
        this.journalNumber = number;
    }

    // A new device of this browser: the journal of the device it replaces is sent once ("resume"), so numbers it
    // used and never sent are counted as missing. That device is known when only Seal's storage was wiped
    // (lockOld); otherwise the journals of this POS's earlier devices in the same browser are sent.
    async findReplacedDevice() {
        const identity = this.identity;
        const backup = this.pos.orderBackup;
        if (!identity?.new || backup?.state.status !== "active") {
            return;
        }
        const folder = await backup.databaseFolder();
        const events = [];
        for await (const entry of folder.values()) {
            if (entry.kind !== "file" || !entry.name.startsWith("_seal_") || !entry.name.endsWith(".json")) {
                continue;
            }
            try {
                const journal = JSON.parse(await (await entry.getFile()).text());
                if (
                    journal.format === JOURNAL_FORMAT &&
                    journal.database === backup.database &&
                    journal.config_id === this.configId &&
                    journal.key !== identity.key &&
                    (identity.lockOld ? journal.key === identity.lockOld : journal.browser === this.browser) &&
                    Number.isInteger(journal.number) &&
                    journal.number > 0
                ) {
                    events.push(
                        this.event("resume", {
                            lock_old: journal.key,
                            number_last: journal.number,
                            updated: journal.updated,
                        })
                    );
                }
            } catch {
                // unreadable: not a journal
            }
        }
        await withLock(this.lockName, () =>
            transaction("readwrite", async ({ device, queue }) => {
                const row = await request(device.get(this.configId));
                if (row?.key === identity.key && row.new) {
                    device.put({ ...row, new: false }, this.configId);
                    for (const event of events) {
                        queue.add({ ...event, key: row.key });
                    }
                }
            })
        );
        identity.new = false;
    }

    // Seals kept for rebuilt backups: older than SEAL_KEEP_MS and no longer waiting for upload
    async prune() {
        if (Date.now() - this.prunedAt < PRUNE_EVERY_MS) {
            return;
        }
        this.prunedAt = Date.now();
        const waiting = new Set(this.pos.models["pos.order"].filter(isUnsyncedPaidOrder).map((order) => order.uuid));
        await transaction(
            "readwrite",
            ({ seals }) =>
                new Promise((resolve, reject) => {
                    const cursor = seals.index("created").openCursor(IDBKeyRange.upperBound(Date.now() - SEAL_KEEP_MS));
                    cursor.onsuccess = () => {
                        const position = cursor.result;
                        if (!position) {
                            resolve();
                            return;
                        }
                        if (position.value.config_id === this.configId && !waiting.has(position.primaryKey)) {
                            position.delete();
                        }
                        position.continue();
                    };
                    cursor.onerror = () => reject(cursor.error);
                })
        );
    }

    // Backup files (dm_pos_ext, patched in seal_patch.js when that module is installed)

    // For backup files whose sale the server lacks: Map uuid -> "restore" when the file is intact and
    // authentic, "hold" when it is reported now (Needs Review), "skip" when reported before and undecided,
    // "drop" when an Administrator rejected it and the backup knows that answer (canDrop). Throws when the server
    // cannot answer: nothing is restored then.
    async checkBackups(items, canDrop) {
        const identity = await this.whenReady();
        await this.send(); // this device's records and key first, so the server can vouch for them
        const orm = this.pos.data.orm;
        const decisions = new Map();
        const problems = new Map(); // uuid -> { item, reason }
        const sealed = [];
        for (const item of items) {
            const reason = await this.fileProblem(item.backup);
            if (reason) {
                problems.set(item.backup.uuid, { item, reason });
            } else {
                sealed.push(item);
            }
        }
        // Under one lock from the server's answer to what is made from it: two POS pages on one backup folder
        // report a file and record a lost seal once
        await withLock(CHECK_LOCK, async () => {
            if (sealed.length) {
                const reasons = await this.checkSeals(sealed, identity);
                for (const item of sealed) {
                    if (reasons.has(item)) {
                        problems.set(item.backup.uuid, { item, reason: reasons.get(item) });
                    } else {
                        decisions.set(item.backup.uuid, "restore");
                    }
                }
            }
            if (!problems.size) {
                return;
            }
            const entries = await orm.searchRead("x_dm_seal_check", [["x_order_uuid", "in", [...problems.keys()]]], ["x_order_uuid", "x_status"]);
            const reported = new Set(entries.map((row) => row.x_order_uuid));
            // Rejected and nothing left to decide: the file goes (its data stays in the Needs Review entry)
            const open = new Set(entries.filter((row) => row.x_status === "new").map((row) => row.x_order_uuid));
            const rejected = new Set(
                entries.filter((row) => row.x_status === "reject" && !open.has(row.x_order_uuid) && canDrop).map((row) => row.x_order_uuid)
            );
            const fresh = [...problems.values()].filter(({ item }) => !reported.has(item.backup.uuid));
            if (fresh.length) {
                const deviceId = await this.withSender(() => this.serverDevice(identity));
                await orm.create(
                    "x_dm_seal_check",
                    fresh.map(({ item, reason }) => ({
                        x_name: storedText("Receipt %s", item.backup.pos_reference || item.backup.uuid.slice(0, 8)),
                        x_device_id: deviceId,
                        x_config_id: Number.isInteger(item.backup.config_id) ? item.backup.config_id : this.configId,
                        x_order_uuid: item.backup.uuid,
                        x_ticket: item.backup.pos_reference || "",
                        x_reason: `${reason}\n${storedText("File: %s", item.name)}`,
                        x_data_file: JSON.stringify(item.backup.order),
                    }))
                );
            }
            for (const uuid of problems.keys()) {
                decisions.set(uuid, rejected.has(uuid) ? "drop" : reported.has(uuid) ? "skip" : "hold");
            }
        });
        return decisions;
    }

    // Backup files about to be deleted because their sale is complete on the server (dm_pos_ext
    // OrderBackup.beforeDelete, seal_patch.js): a lost seal of another device is recorded before its file goes
    async recordLostSeals(items) {
        const identity = await this.whenReady();
        const sealed = [];
        for (const item of items) {
            // This device's own records are in its upload queue
            if (item.backup.seals?.key !== identity.key && !(await this.fileProblem(item.backup))) {
                sealed.push(item);
            }
        }
        if (sealed.length) {
            await withLock(CHECK_LOCK, () => this.checkSeals(sealed, identity));
        }
    }

    // Sealed files (no fileProblem) against the server: Map item -> why it cannot be trusted; a sound file is
    // not in it. Run under CHECK_LOCK.
    async checkSeals(sealed, identity) {
        const orm = this.pos.data.orm;
        const locks = new Set(sealed.map((item) => item.backup.seals.key));
        const others = [...locks].filter((key) => key !== identity.key); // own key: from this browser
        const [records, devices] = await Promise.all([
            orm.searchRead(
                "x_dm_seal_memo",
                [
                    ["x_order_uuid", "in", sealed.map((item) => item.backup.uuid)],
                    ["x_kind", "in", SALE_KINDS],
                    ["x_status", "not in", ["double", "conflict"]],
                ],
                ["x_order_uuid", "x_hash"],
                { order: "id desc" }
            ),
            others.length ? orm.searchRead("x_dm_seal_device", [["x_lock", "in", others]], ["x_lock"]) : [],
        ]);
        const keys = new Map([[identity.key, identity.publicJwk]]);
        if (devices.length) {
            const lockOf = new Map(devices.map((device) => [device.id, device.x_lock]));
            const starts = await orm.searchRead(
                "x_dm_seal_memo",
                [["x_kind", "=", "start"], ["x_device_id", "in", [...lockOf.keys()]]],
                ["x_device_id", "x_lock_public"]
            );
            for (const start of starts) {
                try {
                    keys.set(lockOf.get(start.x_device_id[0]), JSON.parse(start.x_lock_public));
                } catch {
                    // not a key: the file stays unverified
                }
            }
        }
        const latestHash = new Map(); // newest record per order (records are sorted newest first)
        for (const record of records) {
            if (!latestHash.has(record.x_order_uuid)) {
                latestHash.set(record.x_order_uuid, record.x_hash);
            }
        }
        const reasons = new Map();
        for (const item of sealed) {
            const seal = item.backup.seals;
            const key = keys.get(seal.key);
            if (!key) {
                reasons.set(item, storedText("The device that made the file is unknown to the server (its key was never sent)."));
            } else if (!(await verify(key, seal.mark_hand, canonical(seal)))) {
                reasons.set(item, storedText("The seal signature does not match: the seal in the file was changed."));
            } else if (latestHash.has(seal.uuid) && latestHash.get(seal.uuid) !== seal.hash) {
                reasons.set(item, storedText("The file contents differ from the record made at payment on the server."));
            }
        }
        // A sound file of another device (e.g. this browser before its data was wiped) whose record never
        // reached the server: its seal is that record, so the device's missing number is accounted for. Once per
        // device and number: copies of one file make one record.
        const deviceOf = new Map(devices.map((device) => [device.x_lock, device.id]));
        const lost = new Map();
        for (const item of sealed) {
            const seal = item.backup.seals;
            const number = `${seal.key} ${seal.number}`;
            if (!reasons.has(item) && !latestHash.has(seal.uuid) && deviceOf.has(seal.key) && !lost.has(number)) {
                lost.set(number, item);
            }
        }
        if (lost.size) {
            await orm.create(
                "x_dm_seal_memo",
                [...lost.values()].map(({ name, backup: { seals: seal } }) => ({
                    x_name: `${seal.ticket || storedText("Transaction")} (#${seal.number})`,
                    x_device_id: deviceOf.get(seal.key),
                    x_kind: seal.kind,
                    x_number: seal.number,
                    x_order_uuid: seal.uuid,
                    x_ticket: seal.ticket,
                    x_config_id: seal.config_id,
                    x_time_pc: seal.time_pc,
                    x_total: seal.total,
                    x_data: seal.data,
                    x_hash: seal.hash,
                    x_mark_hand: seal.mark_hand,
                    x_info: JSON.stringify({ since_file_backup: name, delivered_by: identity.key }),
                }))
            );
        }
        return reasons;
    }

    // What makes this file untrustworthy without asking the server, or ""
    async fileProblem(backup) {
        const seal = backup.seals;
        if (!seal || seal.format !== SEAL_FORMAT || typeof seal.data !== "string") {
            return storedText("File without a seal (made before the Transaction Seal was active, or its seal was removed).");
        }
        if (seal.uuid !== backup.uuid || seal.config_id !== backup.config_id) {
            return storedText("The seal in the file is not for this transaction.");
        }
        if (JSON.stringify(backup.order) !== seal.data) {
            return storedText("The order contents in the file were changed after payment.");
        }
        if ((await sha256(seal.data)) !== seal.hash) {
            return storedText("The seal in the file was changed (data fingerprint does not match).");
        }
        return "";
    }
}
