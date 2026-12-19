// Hooks of the Transaction Seal (seal.js) into the POS and, when dm_pos_ext is installed too, into its
// transaction backup and browser lock.
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import OrderPaymentValidation from "@point_of_sale/app/utils/order_payment_validation";
import { Seal, hooks, keepOtherMarks } from "./seal";

const supported = () => window.isSecureContext && Boolean(window.crypto?.subtle && window.indexedDB);

// PosStore.setup: one Seal per POS, none in a price-check-only POS (it takes no sales)
patch(PosStore.prototype, {
    async setup() {
        await super.setup(...arguments);
        if (!this.priceCheckOnly && supported()) {
            this.seals = new Seal(this);
            this.seals.start(); // not awaited; never throws
        }
    },
    // Records held until their order was uploaded (Seal.waitsForOrder) can go now
    syncAllOrders() {
        const upload = super.syncAllOrders(...arguments);
        upload.then(
            () => this.seals?.send(),
            () => {}
        );
        return upload;
    },
    // Reload Data resets this POS only but clears all of localStorage: the other POS keep their mark
    async reloadData() {
        const putBack = keepOtherMarks(this.config.id);
        try {
            return await super.reloadData(...arguments);
        } finally {
            putBack(); // before the page goes: core only asks the browser to load it again
        }
    },
});

// OrderPaymentValidation.finalizeValidation: seals the sale when it is paid, before its upload
patch(OrderPaymentValidation.prototype, {
    async finalizeValidation() {
        const order = this.order;
        if (order) {
            this.pos.seals?.newPayment(order); // an earlier payment of it was refused: this one is sealed anew
        }
        const validation = super.finalizeValidation(...arguments);
        // Core marks the order paid before its first await (19.0 to saas-19.3): sealed as paid, not uploaded yet
        if (order?.finalized && this.pos.seals) {
            this.pos.seals.sealFor(order).catch((error) => console.warn("dm_transaction_seal: sale not sealed", error));
        }
        return validation;
    },
});

// dm_pos_ext is optional, and its files come before or after this one in the bundle (the order the two modules
// were imported in), so nothing is imported from it. `attach` gets a module of it as soon as that module has
// started; the POS itself starts after every module of the bundle.
function whenModuleStarted(name, attach) {
    const { bus, modules } = odoo.loader;
    const run = (module) => {
        try {
            attach(module);
        } catch (error) {
            console.error(`dm_transaction_seal: hooks into ${name} not attached`, error);
        }
    };
    if (modules.has(name)) {
        run(modules.get(name));
        return;
    }
    const onStarted = ({ detail }) => {
        if (detail.moduleName === name) {
            bus.removeEventListener("module-started", onStarted);
            run(detail.module);
        }
    };
    bus.addEventListener("module-started", onStarted);
}

// OrderBackup: the file gets the seal; a file is re-sent only when Seal.checkBackups trusts it
whenModuleStarted("@dm_pos_ext/order_backup/order_backup", ({ OrderBackup, RESTORE_DECISIONS }) => {
    patch(OrderBackup.prototype, {
        async prepareBackup(backup, order, options) {
            backup = await super.prepareBackup(backup, order, options);
            const seals = this.pos.seals;
            if (seals) {
                const seal = options.rebuilt ? await seals.storedSeal(order.uuid) : await seals.sealFor(order);
                if (seal) {
                    backup.order = JSON.parse(seal.data); // exactly the signed data: what a restore sends
                    backup.seals = seal;
                }
            }
            return backup;
        },

        async restoreDecisions(items) {
            const decisions = await super.restoreDecisions(items);
            if (!this.pos.seals) {
                throw new Error(_t("Transaction Seal is not active yet")); // nothing is re-sent unchecked
            }
            // RESTORE_DECISIONS: undefined when dm_pos_ext does not export it
            const canDrop = Boolean(RESTORE_DECISIONS?.has("drop"));
            for (const [uuid, decision] of await this.pos.seals.checkBackups(items, canDrop)) {
                if ((decisions.get(uuid) || "restore") === "restore") {
                    decisions.set(uuid, decision); // a stricter decision of another module stays
                }
            }
            return decisions;
        },

        // Seals of files about to be deleted whose record never reached the server are recorded first. Called by
        // dm_pos_ext before it deletes backup files; what it throws is logged there and does not stop the deletion.
        async beforeDelete(items) {
            await super.beforeDelete?.(...arguments);
            await this.pos.seals?.recordLostSeals(items);
        },
    });
    hooks.backup = true;
});

// dm_pos_ext reads its browser lock at start and at every cashier login: the seal records a wrong browser then
whenModuleStarted("@dm_pos_ext/browser_lock/browser_lock", () => {
    if (!PosStore.prototype.dmReadBrowserSettings) {
        return; // a dm_pos_ext without that read: Seal.tick checks every minute
    }
    patch(PosStore.prototype, {
        async dmReadBrowserSettings() {
            try {
                return await super.dmReadBrowserSettings(...arguments);
            } finally {
                this.seals?.checkBrowser(); // never throws
            }
        },
    });
});
