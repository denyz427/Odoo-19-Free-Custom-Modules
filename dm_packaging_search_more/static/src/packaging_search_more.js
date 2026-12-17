/** @odoo-module **/
// Patches Many2XUomTagsAutocomplete (many2one_uom widget): a click on a Unit field opens "Search More..." when the
// product has more than LIMIT_PACKAGING Packagings (base unit not counted), else the normal dropdown. Typing, phones
// and the product form's Packagings tags keep Odoo's behaviour. Display only: nothing is written.
import { onMounted, onPatched, onWillUpdateProps, status, useEffect, useState } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import * as uomTags from "@uom/components/many2x_uom_tags/many2x_uom_tags";

const LIMIT_PACKAGING = 5;
const WAIT_PRODUCT_MS = 15000;
const CACHE_PRODUCT_MS = 60000;
const CACHE_PRODUCT_MAX = 500; // cache size limit: a tab left open all day does not pile up old products

/** Number of Packagings per product, shared by all fields (valid for CACHE_PRODUCT_MS). */
const cachePackaging = new Map();

function readAmountPackaging(orm, model, id) {
    const key = `${model},${id}`;
    const found = cachePackaging.get(key);
    if (found && Date.now() - found.time < CACHE_PRODUCT_MS) {
        return found.pending;
    }
    const pending = orm
        .searchRead(model, [["id", "=", id]], ["uom_id", "uom_ids"], { context: { active_test: false } })
        .then(([product]) => {
            const base = product?.uom_id?.[0];
            return (product?.uom_ids || []).filter((uom) => uom !== base).length;
        });
    pending.catch(() => cachePackaging.delete(key));
    if (cachePackaging.size >= CACHE_PRODUCT_MAX) {
        cachePackaging.clear();
    }
    cachePackaging.set(key, { time: Date.now(), pending });
    return pending;
}

function waitRender() {
    // Owl redraws the component on the next animation frame.
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

const extra = {
    setup() {
        const result = super.setup(...arguments);
        if (this.props.isToMany || !this.autoCompleteContainer) {
            return result; // Packagings field (tags) on the product form: not changed
        }
        // status: "waiting" (waiting) | "empty" (no unit yet, product not loaded) | "few" (few) | "many" (many)
        this.dmPackaging = useState({ status: "waiting", openDropdown: false });
        this.dmNumber = 0;
        this.dmPromise = null;
        this.dmOngoingClick = false;
        this.dmUnclosedUponClick = false;
        this.dmActivity = 0; // increases every time the user types / presses a key in the field
        this.dmWaitChoice = null; // click waiting for the product to load
        this.dmAfterwardPatch = null;
        onMounted(() => this.dmInspectPackaging(this.props));
        onWillUpdateProps((nextProps) => {
            this.dmInspectPackaging(nextProps);
        });
        onPatched(() => {
            const done = this.dmAfterwardPatch;
            this.dmAfterwardPatch = null;
            done?.();
        });
        useEffect(
            (container) => {
                if (!container) {
                    return;
                }
                const beforeClick = () => {
                    this.dmUnclosedUponClick = Boolean(container.querySelector(".o-autocomplete--dropdown-menu"));
                };
                const onClick = (ev) => this.dmOnClick(ev);
                const activity = () => {
                    this.dmActivity++;
                };
                const out = (ev) => {
                    if (!container.contains(ev.relatedTarget)) {
                        this.dmWaitChoice = null;
                    }
                };
                container.addEventListener("click", beforeClick, true);
                container.addEventListener("click", onClick);
                container.addEventListener("input", activity);
                container.addEventListener("keydown", activity);
                container.addEventListener("focusout", out);
                return () => {
                    container.removeEventListener("click", beforeClick, true);
                    container.removeEventListener("click", onClick);
                    container.removeEventListener("input", activity);
                    container.removeEventListener("keydown", activity);
                    container.removeEventListener("focusout", out);
                };
            },
            () => [this.autoCompleteContainer?.el]
        );
        return result;
    },

    get autoCompleteProps() {
        const props = super.autoCompleteProps;
        if (this.dmPackaging && !this.dmPackaging.openDropdown && !this.env.isSmall) {
            // A click does not open the dropdown; dmOnClick decides (dialog or dropdown).
            return { ...props, searchOnInputClick: false };
        }
        return props;
    },

    /** Determine the status from the product's number of Packagings (or, without a product, whether there are units). */
    dmInspectPackaging(props) {
        const number = ++this.dmNumber;
        if (this.env.isSmall) {
            this.dmPromise = Promise.resolve("few"); // phone: the result is not used
            return this.dmPromise;
        }
        this.dmPromise = (async () => {
            let result = "few";
            try {
                if (props.productModel && props.productId) {
                    const packaging = await readAmountPackaging(
                        this.env.services.orm, props.productModel, props.productId
                    );
                    result = packaging > LIMIT_PACKAGING ? "many" : "few";
                } else {
                    // No product (e.g. a vendor price without a variant): count the units that can be chosen, base
                    // unit included. No unit at all in a per-product domain: the product may still be loading.
                    const domain = [...props.getDomain()];
                    const count = await this.orm.searchCount(props.resModel, domain, {
                        context: props.context,
                        limit: LIMIT_PACKAGING + 2,
                    });
                    if (!count && domain.length) {
                        result = "empty";
                    } else {
                        result = count > LIMIT_PACKAGING + 1 ? "many" : "few";
                    }
                }
            } catch {
                result = "few"; // read failed: normal dropdown
            }
            if (number === this.dmNumber && status(this) !== "destroyed") {
                this.dmPackaging.status = result;
                this.dmResumeClickDeferred();
            }
            return result;
        })();
        return this.dmPromise;
    },

    /** Click waiting for the product to load: continue as soon as its unit exists. */
    dmResumeClickDeferred() {
        const postpone = this.dmWaitChoice;
        if (!postpone || ["empty", "waiting"].includes(this.dmPackaging.status)) {
            return;
        }
        this.dmWaitChoice = null;
        if (Date.now() > postpone.until) {
            return;
        }
        this.dmOpen(postpone.input, postpone.request, postpone.activity);
    },

    /** Wait for the record changes being processed and the latest Packagings status. */
    async dmWaitResult() {
        await this.env.model?.mutex?.getUnlockedDef?.();
        await waitRender(); // new props (onchange result) start reaching this component
        if (!this.dmPromise) {
            this.dmInspectPackaging(this.props);
        }
        let pending;
        do {
            pending = this.dmPromise;
            await pending;
        } while (pending !== this.dmPromise);
    },

    /** Still safe to open something: cursor in the field, not typing, no dropdown open. */
    dmMayOpen(input, activity) {
        return (
            status(this) !== "destroyed" &&
            input.isConnected &&
            document.activeElement === input &&
            this.dmActivity === activity &&
            !this.autoCompleteContainer.el?.querySelector(".o-autocomplete--dropdown-menu")
        );
    },

    // A click first waits for pending record changes (e.g. the product onchange) and the Packagings count. If the
    // product is still loading, it waits for the unit while the cursor stays in the field and nothing is typed.
    async dmOnClick(ev) {
        if (this.env.isSmall || this.dmOngoingClick || this.dmUnclosedUponClick) {
            return; // phone: Odoo standard; a dropdown already open: the click closes it (standard)
        }
        const input = this.autoCompleteContainer.el?.querySelector("input");
        if (!input || ev.target !== input) {
            return;
        }
        const activity = this.dmActivity;
        // Text typed but not chosen (if any) is used as the quick search in the dialog.
        const typed = input.value.trim();
        const request = typed !== (this.props.value || "").trim() ? typed : "";
        this.dmOngoingClick = true;
        try {
            await this.dmWaitResult();
        } finally {
            this.dmOngoingClick = false;
        }
        if (!this.dmMayOpen(input, activity)) {
            return; // the user has moved away, is typing, or a dropdown is already open
        }
        if (this.dmPackaging.status === "empty") {
            // The line's product is still loading: open as soon as its unit is available.
            this.dmWaitChoice = {
                input, request, activity, until: Date.now() + WAIT_PRODUCT_MS,
            };
            return;
        }
        await this.dmOpen(input, request, activity);
    },

    async dmOpen(input, request, activity) {
        if (this.dmOngoingClick || !this.dmMayOpen(input, activity)) {
            return;
        }
        if (this.dmPackaging.status === "many") {
            this.onSearchMore(request);
            return;
        }
        // Few Packagings: open the normal dropdown, exactly like a standard Odoo click.
        this.dmOngoingClick = true;
        try {
            await new Promise((done) => {
                this.dmAfterwardPatch = done; // the component has been redrawn with the new props
                setTimeout(done, 5000);
                this.dmPackaging.openDropdown = true;
            });
            await waitRender();
            if (this.dmMayOpen(input, activity)) {
                input.click();
            }
        } finally {
            this.dmOngoingClick = false;
            if (status(this) !== "destroyed") {
                this.dmPackaging.openDropdown = false;
            }
        }
    },
};

// When an Odoo update removes or changes the component, the module switches itself off with a console warning.
const Target = uomTags.Many2XUomTagsAutocomplete;
if (Target?.prototype && typeof Target.prototype.onSearchMore === "function") {
    try {
        patch(Target.prototype, extra);
    } catch (error) {
        console.warn("dm_packaging_search_more inactive:", error);
    }
} else {
    console.warn("dm_packaging_search_more inactive: Many2XUomTagsAutocomplete not found.");
}
