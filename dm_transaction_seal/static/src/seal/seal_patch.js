// Hooks of the Transaction Seal (seal.js) into the POS and into dm_pos_ext's transaction backup.
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import OrderPaymentValidation from "@point_of_sale/app/utils/order_payment_validation";
import { OrderBackup } from "@dm_pos_ext/order_backup/order_backup";
import { Seal, keepOtherMarks } from "./seal";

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
    // dm_pos_ext reads the browser lock at start and at every cashier login: the seal records the browser then
    async dmReadBrowserSettings() {
        try {
            return await super.dmReadBrowserSettings?.(...arguments); // dm_pos_ext 1.10.3 and later
        } finally {
            this.seals?.checkBrowser(); // never throws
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

// OrderBackup: the file gets the seal; a file is re-sent only when Seal.checkBackups trusts it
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
        for (const [uuid, decision] of await this.pos.seals.checkBackups(items)) {
            if ((decisions.get(uuid) || "restore") === "restore") {
                decisions.set(uuid, decision); // a stricter decision of another module stays
            }
        }
        return decisions;
    },

    // Seals of files about to be deleted whose record never reached the server are recorded first
    // Called by dm_pos_ext 1.10.4 and later only; what it throws is logged there and does not stop the deletion
    async beforeDelete(items) {
        await super.beforeDelete?.(...arguments);
        await this.pos.seals?.recordLostSeals(items);
    },
});
