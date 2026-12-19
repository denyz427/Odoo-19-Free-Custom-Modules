// Insert Order (Role = Administrator): a replacement for a missing sale with a chosen date, receipt number
// and cashier. Hiding the menu is only for the screen: the server guard is in data/insertion.xml.
// Stock moves and payments count in the session open now; only the order date is the chosen one.
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { user } from "@web/core/user";
import { localization } from "@web/core/l10n/localization";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { PosOrder } from "@point_of_sale/app/models/pos_order";
import OrderPaymentValidation from "@point_of_sale/app/utils/order_payment_validation";
import { TicketScreen } from "@point_of_sale/app/screens/ticket_screen/ticket_screen";
import { InsertionDialog } from "./insertion_dialog";

const { DateTime } = luxon;

// PosStore: adds the menu entry and label; removeOrder gives back the order's own number
patch(PosStore.prototype, {
    // With pos_hr the person at the POS is the employee logged in there: the Administrator's own employee only
    get canInject() {
        return (
            user.isSystem &&
            (!this.config.module_pos_hr || this.getCashier()?.user_id?.id === user.userId) &&
            !this.priceCheckOnly &&
            !this.dmBrowserBlocked &&
            !this.data.network.offline
        );
    },

    startInsertion() {
        if (this.canInject) {
            this.dialog.add(InsertionDialog);
        }
    },

    get dmInsertionLabel() {
        const insertion = user.isSystem && this.getOrder()?.uiState?.dmInsertion;
        if (!insertion) {
            return "";
        }
        // the user's date and time format, without seconds
        const format = `${localization.dateFormat} ${localization.timeFormat.replace(/:ss/, "")}`;
        const date = DateTime.fromSQL(insertion.date, { zone: "utc" }).toLocal().toFormat(format);
        return _t("Inserted order %s", date);
    },

    removeOrder(order, removeFromServer = true) {
        const insertion = order?.uiState?.dmInsertion;
        if (insertion?.numberOwn && !order.finalized) {
            // Core gives a deleted order's number back: give back its own, not the missing one it was to fill
            order.pos_reference = insertion.numberOwn;
        }
        return super.removeOrder(order, removeFromServer);
    },

    // Core reuses an empty order for the next sale (after a receipt, Save order): never a pending inserted order
    getEmptyOrder() {
        const order = super.getEmptyOrder(...arguments);
        return order.uiState?.dmInsertion ? this.addNewOrder() : order;
    },
});

patch(TicketScreen.prototype, {
    // A refund goes into an empty order: never a pending inserted order
    _getEmptyOrder(partner) {
        const order = super._getEmptyOrder(...arguments);
        return order.uiState?.dmInsertion ? this.pos.addNewOrder({ partner_id: partner }) : order;
    },
});

// PosOrder.serializeForORM: sends the insertion fields with the order
patch(PosOrder.prototype, {
    serializeForORM(opts = {}) {
        const data = super.serializeForORM(opts);
        // The browser keeps the mark for any Odoo user; one the Administrator already paid stays an inserted order
        // (another user's upload of it is refused by the server, never sent as a normal back-dated order)
        const insertion = (user.isSystem || this.finalized) && this.uiState?.dmInsertion;
        if (insertion) {
            Object.assign(data, {
                date_order: insertion.date,
                x_dm_insertion: true,
                x_dm_insert_date: insertion.date,
                x_dm_insert_reason: insertion.reason,
                x_dm_insert_gap_id: insertion.gapId || false,
            });
        }
        return data;
    },
});

// OrderPaymentValidation.finalizeValidation: applies the chosen cashier and date
patch(OrderPaymentValidation.prototype, {
    async finalizeValidation() {
        const order = this.order;
        if (order?.uiState?.dmInsertion && !user.isSystem) {
            // Paid by a user who is not an Administrator: a normal sale, also for the seal and the receipt, with a
            // number of its own (the chosen missing number stays free for the Administrator)
            if (order.uiState.dmInsertion.numberOwn) {
                this.pos.setNextOrderRefs(order);
            }
            delete order.uiState.dmInsertion;
        }
        const insertion = order?.uiState?.dmInsertion;
        if (insertion?.cashierId) {
            // pos_hr sets the cashier who is logged in right before; the receipt shows the chosen one
            const employee = this.pos.models["hr.employee"]?.get(insertion.cashierId);
            if (employee) {
                order.employee_id = employee;
            }
        }
        const validation = super.finalizeValidation(...arguments);
        if (insertion && order.finalized) {
            order.date_order = insertion.date; // core has just set "now"; receipt and list show the chosen date
        }
        return validation;
    },
});
