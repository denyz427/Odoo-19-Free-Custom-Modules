import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { EpsonPrinter } from "@point_of_sale/app/utils/printer/epson_printer";
import { TITLE_DOUBLE, CODE_RECEIPT_DOUBLE, messageReceiptDouble } from "@dm_receipt/js/duplicate";

// Friendly message when DmPOS skips a duplicate image receipt (code DMPOS_RECEIPT_DOUBLE_<seconds>, see duplicate.js).
// A file of its own on purpose: if Odoo moves EpsonPrinter, only this file fails to load and printing keeps
// working. Checked on Odoo 19.0 and saas-19.4.

// Patches EpsonPrinter.getResultsError: replaces only the title and text of the duplicate receipt error.
patch(EpsonPrinter.prototype, {
    getResultsError(printResult) {
        const match = CODE_RECEIPT_DOUBLE.exec((printResult && printResult.errorCode) || "");
        if (!match) {
            return super.getResultsError(printResult);
        }
        return {
            successful: false,
            errorCode: printResult.errorCode,
            status: printResult.status,
            message: { title: _t(TITLE_DOUBLE), body: messageReceiptDouble(match[1]) },
            canRetry: true,
        };
    },
});
