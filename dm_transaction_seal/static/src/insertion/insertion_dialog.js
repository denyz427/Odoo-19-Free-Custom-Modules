// Insert Order dialog (see insertion_patch.js): checks date, receipt number, cashier and reason, and turns
// the current empty order (or a new one) into the inserted order.
import { Component, onWillStart, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { serializeDateTime } from "@web/core/l10n/dates";
import { _t } from "@web/core/l10n/translation";
import { usePos } from "@point_of_sale/app/hooks/pos_hook";

const { DateTime } = luxon;

// Odoo's receipt number: YY + device code, POS id, number. dm_pos_receipt_number's number has 7 digits: month *
// 100000 + a count that all devices of the POS share and that starts again every month
const REFERENCE = /^(\d{2})\d*-(\d+)-(\d+)$/;

// {year, config, period: YYYYMM, count}; period and count only for dm_pos_receipt_number's numbers
function parseReference(reference) {
    const match = REFERENCE.exec(reference || "");
    if (!match) {
        return null;
    }
    const [, year, config, number] = match;
    const month = Number(number.slice(0, 2));
    const monthly = number.length === 7 && month >= 1 && month <= 12;
    return {
        year: 2000 + Number(year),
        config: Number(config),
        period: monthly ? (2000 + Number(year)) * 100 + month : null,
        count: monthly ? Number(number.slice(2)) : null,
    };
}

export class InsertionDialog extends Component {
    static template = "dm_transaction_seal.InsertionDialog";
    static components = { Dialog };
    static props = { close: Function };

    setup() {
        this.pos = usePos();
        const cashier = this.pos.getCashier?.();
        this.state = useState({
            date: "",
            ticket: "",
            cashierId: this.hasEmployees && cashier?.id ? String(cashier.id) : "",
            gapId: "",
            reason: "",
            gaps: [],
            gapsError: "",
            error: "",
            saving: false,
        });
        onWillStart(() => this.loadGaps());
    }

    get dialogTitle() {
        return _t("Insert Order");
    }

    get hasEmployees() {
        return Boolean(this.pos.config.module_pos_hr && this.pos.models["hr.employee"]);
    }

    get employees() {
        return this.hasEmployees
            ? [...this.pos.models["hr.employee"].getAll()].sort((a, b) => (a.name || "").localeCompare(b.name || ""))
            : [];
    }

    // Select values are text; ids are numbers
    isChosen(id, chosen) {
        return String(id) === chosen;
    }

    get maxDate() {
        return DateTime.now().toFormat("yyyy-MM-dd'T'HH:mm");
    }

    async loadGaps() {
        try {
            this.state.gaps = await this.pos.data.orm.searchRead(
                "x_dm_seal_gap",
                [["x_config_id", "=", this.pos.config.id], ["x_status", "=", "open"]],
                ["x_name"],
                { order: "x_time_since desc", limit: 50 }
            );
        } catch {
            this.state.gapsError = _t("The list of number gaps could not be loaded.");
        }
    }

    get reusableOrder() {
        const order = this.pos.getOrder();
        return order && !order.finalized && order.isEmpty() && !order.uiState.dmInsertion ? order : null;
    }

    // The newest count this POS gave out in a month, on any device: its orders on the server (the newest ones)
    // and in this browser. Inserted orders are left out: their number is an old one.
    async newestCount(period) {
        const configId = this.pos.config.id;
        const year = String(Math.floor(period / 100)).slice(-2);
        const month = String(period % 100).padStart(2, "0");
        const rows = await this.pos.data.orm.searchRead(
            "pos.order",
            [
                ["config_id", "=", configId],
                ["pos_reference", "=like", `${year}%-${configId}-${month}_____`],
                ["x_dm_insertion", "=", false],
            ],
            ["pos_reference"],
            { order: "id desc", limit: 100 }
        );
        const local = this.pos.models["pos.order"].filter(
            (order) => !order.uiState?.dmInsertion && !order.raw.x_dm_insertion
        );
        let newest = 0;
        for (const { pos_reference } of [...rows, ...local]) {
            const reference = parseReference(pos_reference);
            if (reference?.config === configId && reference.period === period) {
                newest = Math.max(newest, reference.count);
            }
        }
        return newest;
    }

    // "" when the receipt number can be used: not on any order, not of a later year, and with
    // dm_pos_receipt_number's numbers not later than the newest one this month (an earlier month has ended: any
    // of its numbers)
    async receiptProblem(ticket, example) {
        const reference = parseReference(ticket);
        if (!reference) {
            return _t("Receipt number format not recognised. Example of a number in this POS: %s.", example || "2601-1-1100001");
        }
        if (reference.config !== this.pos.config.id) {
            return _t("That receipt number belongs to another POS.");
        }
        const now = DateTime.now();
        const period = now.year * 100 + now.month;
        if (
            reference.year > now.year ||
            reference.period > period ||
            (reference.period === period && reference.count > (await this.newestCount(period)))
        ) {
            return _t("That receipt number has never been used. Leave it empty to use the next number.");
        }
        if (this.pos.models["pos.order"].some((order) => order.pos_reference === ticket)) {
            return _t("That receipt number is already used.");
        }
        if (await this.pos.data.orm.searchCount("pos.order", [["pos_reference", "=", ticket]])) {
            return _t("That receipt number is already used.");
        }
        return "";
    }

    async confirm() {
        const state = this.state;
        state.error = "";
        const date = DateTime.fromISO(state.date); // local time
        const reason = state.reason.trim();
        if (!state.date || !date.isValid) {
            state.error = _t("Fill in the order date and time.");
        } else if (date > DateTime.now()) {
            state.error = _t("The date and time must be before now.");
        } else if (this.pos.data.network.offline) {
            state.error = _t("The POS is offline. Insert Order is only possible while online.");
        } else if (!this.pos.canInject) {
            state.error = _t(
                "Only an Administrator can insert orders; the employee logged in at the POS must be this user's employee."
            );
        }
        if (state.error) {
            return;
        }
        const reusable = this.reusableOrder;
        const ticket = state.ticket === reusable?.pos_reference ? "" : state.ticket;
        state.saving = true;
        try {
            const example = (reusable || this.pos.getOrder())?.pos_reference;
            state.error = ticket ? await this.receiptProblem(ticket, example) : "";
        } catch {
            state.error = _t("The receipt number could not be checked with the server. Try again.");
        } finally {
            state.saving = false;
        }
        if (state.error) {
            return;
        }
        const order = reusable || this.pos.addNewOrder();
        const ownNumber = order.pos_reference;
        if (ticket) {
            order.pos_reference = ticket;
            try {
                // The number the order got is given back for the next sale, as when an order is deleted
                this.pos.device?.saveUnusedNumber?.([{ isSynced: false, pos_reference: ownNumber }]);
            } catch (error) {
                console.warn("dm_transaction_seal: receipt number not given back", error);
            }
        }
        const employee = state.cashierId ? this.pos.models["hr.employee"]?.get(Number(state.cashierId)) : null;
        if (employee) {
            order.employee_id = employee;
        }
        const gap = state.gaps.find((row) => String(row.id) === state.gapId);
        order.uiState.dmInsertion = {
            date: serializeDateTime(date),
            reason,
            gapId: gap?.id || false,
            gapName: gap?.x_name || "",
            cashierId: employee?.id || false,
            numberOwn: ticket ? ownNumber : "", // given back above; restored if the order is deleted
        };
        this.pos.setOrder(order);
        // Saved with the order now, so the choice survives a page reload before the first product
        Promise.resolve()
            .then(() => this.pos.data.synchronizeLocalDataInIndexedDB())
            .catch(() => {});
        this.pos.notification.add(_t("Inserted order started: add its products, then pay as usual."), {
            type: "info",
        });
        this.props.close();
    }
}
