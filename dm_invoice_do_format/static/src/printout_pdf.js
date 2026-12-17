/** @odoo-module **/
/**
 * Client action "dm_printout_pdf" behind the PDF button on purchase orders and vendor bills (views/dotmatrix_button.xml):
 * DmPOS laser printer if it answers within 1.5 s, else the browser print dialog, else a download.
 * The PDF is made while DmPOS is asked, so neither adds waiting time.
 */
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import {
    addressDmPOS, capabilities, forgetAddress, forgetCapability, postDmPOS,
} from "@dm_invoice_do_format/dmpos";

const REPORT_PDF = new Set([
    "dm_invoice_do_format.report_bill", "dm_invoice_do_format.report_bill_without_pay",
    "dm_invoice_do_format.report_po", "dm_invoice_do_format.report_rfq",
]);
const LANE_LASER = "/dmpos/laser";
const LIMIT_ASK_MS = 1500;
const LIMIT_PRINTOUT_MS = 120000;
const TITLE = "Print PDF";

function concise(text) {
    // Security: a DOMParser document is inert; innerHTML on a detached div would still run an image's onerror.
    const content = new DOMParser().parseFromString(String(text ?? ""), "text/html").body;
    return (content?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300);
}

async function takePdf(report, id) {
    const resp = await fetch(`/report/pdf/${report}/${id}`, { credentials: "same-origin" });
    if (!resp.ok || !(resp.headers.get("Content-Type") || "").includes("pdf")) {
        throw new Error(concise(await resp.text()) || `HTTP ${resp.status}`);
    }
    return resp.blob();
}

const ID_FRAME = "dm_printout_pdf_frame";
const LIMIT_LOAD_MS = 10000;

/**
 * Print dialog for a PDF in an iframe: Firefox prints only from a "visible" (transparent) iframe, others from a hidden one.
 * Trap: the iframe is discarded only when this page gets focus again (or on the next print). Earlier breaks it:
 * Chrome's print() returns before the dialog opens, and removing the frame then cancels printing silently or breaks
 * the preview. Do not use mouseover: Chrome fires it without mouse movement when the "Loading" screen is released.
 */
function printoutViaDialog(blob, beforePrintout) {
    document.getElementById(ID_FRAME)?.remove();
    return new Promise((done, failed) => {
        const url = URL.createObjectURL(blob);
        const frame = document.createElement("iframe");
        frame.id = ID_FRAME;
        frame.style.cssText = navigator.userAgent.includes("Firefox")
            ? "position: fixed; left: 0; top: 0; width: 1px; height: 100px; opacity: 0; border: 0; margin: 0; padding: 0;"
            : "position: absolute; width: 0; height: 0; border: 0; visibility: hidden;";
        let discarded = false;
        const discard = () => {
            if (discarded) {
                return;
            }
            discarded = true;
            window.removeEventListener("focus", discard);
            frame.remove();
            URL.revokeObjectURL(url);
        };
        const limit = setTimeout(() => {
            discard();
            failed(new Error("The PDF did not load"));
        }, LIMIT_LOAD_MS);
        frame.onload = () => {
            clearTimeout(limit);
            // the browser's PDF viewer needs a moment after load before it can print
            setTimeout(() => {
                try {
                    beforePrintout();
                    frame.contentWindow.focus();
                    frame.contentWindow.print();
                } catch (e) {
                    discard();
                    failed(e);
                    return;
                }
                window.addEventListener("focus", discard);
                done();
            }, 300);
        };
        frame.src = url;
        document.body.appendChild(frame);
    });
}

function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || "document").replace(/[\\/:*?"<>|]+/g, "-")}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function actionPrintoutPdf(env, action) {
    const notif = env.services.notification;
    const ctx = action.context || {};
    const params = action.params || {};
    const report = ctx.dm_report;
    const id = ctx.active_id;
    if (!id || !REPORT_PDF.has(report)) {
        notif.add(_t("Open the document to print first."), { type: "warning", title: _t(TITLE) });
        return;
    }
    const ui = env.services.ui;
    let blocked = true;
    const detach = () => {
        if (blocked) {
            blocked = false;
            ui.unblock();
        }
    };
    ui.block();
    try {
        await send(env, ctx, report, id, detach);
    } finally {
        detach();
    }
}

/** Runs inside the "Loading" screen; detach releases it once: just before the print dialog, or at the end. */
async function send(env, ctx, report, id, detach) {
    const notif = env.services.notification;
    const [pdf, { address, laser }] = await Promise.all([
        takePdf(report, id).catch((e) => e),
        addressDmPOS(env).then(
            async (address) => ({
                address, laser: await capabilities(address, LANE_LASER, { dmpos_laser: 1 }, LIMIT_ASK_MS),
            }),
            (error) => {
                notif.add(_t("%s The print dialog is opened.", error.message || error), { type: "warning", title: _t(TITLE) });
                return { address: null, laser: null };
            }),
    ]);
    if (pdf instanceof Error) {
        notif.add(_t("The PDF could not be made: %s", pdf.message || pdf), { type: "danger", sticky: true, title: _t(TITLE) });
        return;
    }
    if (laser && laser.laser) {
        try {
            const resp = await postDmPOS(address, `${LANE_LASER}?title=${encodeURIComponent(ctx.dm_name || "")}`, pdf,
                { kind: "application/pdf", limitMs: LIMIT_PRINTOUT_MS });
            const reply = await resp.json().catch(() => ({}));
            if (resp.ok && reply.success) {
                notif.add(reply.double ? _t("Already sent a few seconds ago; double click ignored.")
                    : _t("Sent to laser printer%s (%s pages).", reply.printer ? ` "${reply.printer}"` : "", reply.page),
                    { type: reply.double ? "info" : "success", title: _t(TITLE) });
                return;
            }
            notif.add(_t("The DmPOS laser printer failed to print (%s). The print dialog is opened.", reply.error || "HTTP " + resp.status),
                { type: "warning", title: _t(TITLE) });
        } catch {
            forgetAddress();       // DmPOS unreachable: read its address again next time
        }
        forgetCapability(address, LANE_LASER);
    }
    if (navigator.pdfViewerEnabled !== false) {
        try {
            await printoutViaDialog(pdf, detach);
            return;
        } catch {
            // fall through to download
        }
    }
    download(pdf, ctx.dm_name);
    notif.add(_t("This browser cannot open the PDF print dialog, so the PDF is downloaded."), { type: "info", title: _t(TITLE) });
}

registry.category("actions").add("dm_printout_pdf", actionPrintoutPdf);
