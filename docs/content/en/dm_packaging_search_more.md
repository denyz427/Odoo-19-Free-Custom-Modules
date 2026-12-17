# Choose Packaging through "Search More..." (`dm_packaging_search_more`)

| Item | Value |
|---|---|
| Technical name | `dm_packaging_search_more` |
| Title shown in Apps | Packaging Search More |
| Version | 1.1.2 |
| Depends on | `uom`, `web` |
| Type | JavaScript only (asset bundle `web.assets_backend`, file `static/src/packaging_search_more.js`) |
| Author / License | denyz427 / Odoo Proprietary License v1.0 (OPL-1), file `LICENSE` |

## Purpose
In Odoo 19 the **Unit** field on document lines lets the user pick a unit or a packaging (for example "Box of 12"). When a product has many packagings, the dropdown becomes a long, hard-to-read list. This module makes a **click** on the Unit field open the **"Search More..." dialog** directly (with a search box and the columns "Contains" and "Reference Unit") when the product has **more than 5 packagings**. Products with 5 packagings or fewer keep the normal dropdown.

## Where it works
Everywhere Odoo uses its product Unit picker (the widget `many2one_uom`): Sales Order lines, Purchase Order lines, Invoice/Bill lines, Delivery/Receipt (stock moves), scrap, returns, replenishment, vendor prices, Bill of Materials, Manufacturing, Repair, Expense, Purchase Agreements, and any other place using that widget.

## Exact behaviour
- **Counting packagings:** the module reads the product (`uom_id` and `uom_ids`, archived records included) and counts the units in `uom_ids` **other than the base unit**. More than 5 → dialog; 5 or fewer → normal dropdown. The limit is the constant `LIMIT_PACKAGING = 5` in the JavaScript file (change there and re-import to change it).
- **Field without a product** (for example a vendor price line without a variant): the module counts the units the field allows (its domain), up to 7. More than 6 (5 packagings + 1 base unit) → dialog. If the count is 0 while the field is limited by a domain, the product is probably still loading (status "empty") and the module waits.
- **Clicking:** a click does not open the dropdown at once. The click first waits for any record change being processed (for example the onchange after choosing a product) and for the latest packaging count, then opens either the dialog (many packagings) or the normal dropdown (few packagings), exactly as a standard click would.
- **Click right after choosing the product:** waits until the product has finished loading (a fraction of a second; at most **15 seconds**), then opens the right dialog/dropdown, but only if the cursor is still in that Unit field and the user has not typed anything. If the user typed or moved to another field, nothing pops up later.
- **Typing in the field or pressing the arrow keys** still shows the normal dropdown (quick search). If the user typed something and then clicks, the typed text is used as the quick search inside the dialog.
- **A dropdown already open:** the click closes it (standard behaviour).
- **Line not yet in edit mode:** the first click opens the line for editing (standard), the second click opens the dialog/dropdown.
- **Not changed:** the "Packagings" tag field on the product form (used to add packagings), the unit button in the sales Product Configurator, the "Multiple" field in Replenishment, and small screens (phones), where Odoo already always opens the dialog.
- **Performance:** packaging counts are cached in the browser per product for **60 seconds**, shared by all fields; the cache holds at most **500** products and is emptied when full.
- **Safety:** if the packaging count cannot be read, the normal dropdown is used. If an Odoo update removes or renames the patched component, the module switches itself off (console warning `dm_packaging_search_more inactive: Many2XUomTagsAutocomplete not found.`; when applying the patch itself fails, the warning is `dm_packaging_search_more inactive:` followed by the error) and Odoo works as standard.

## Data added to the database
None: no fields, data, or access rights. Nothing is written to the database. Uninstalling returns to standard behaviour.

## How to rebuild
- Patch the autocomplete component `Many2XUomTagsAutocomplete` from `@uom/components/many2x_uom_tags/many2x_uom_tags` (only when it exists and has `onSearchMore`). Skip the to-many tag version (`props.isToMany`).
- Make "open on input click" (`searchOnInputClick`) false so the click can decide; on click call `onSearchMore(typedText)` for many packagings, otherwise open the dropdown programmatically.

## Known limits
- Packaging counts are kept in the browser for 60 seconds. After packagings are added to or removed from a product, an open page can use the old count for up to 60 seconds; reloading the page uses the new count at once.
- Only a mouse click is changed. Typing and the arrow keys always show the normal dropdown, even for products with many packagings.
- When the packaging count cannot be read (for example without read access to the product), the normal dropdown is used.
- On phones Odoo's own behaviour stays (Odoo already always opens the dialog there).

## How to test after rebuilding
1. Give a product 6 packagings (units other than its base unit). On a new Sales Order line with this product, click the Unit field: the "Search More..." dialog opens.
2. Remove one packaging (5 left) and reload the page. Click the Unit field again: the normal dropdown opens.
3. With the 6-packaging product, type a letter in the Unit field: the normal dropdown appears.
4. Choose the product on a new line and click the Unit field at once: the dialog opens as soon as the product has loaded. Repeat, but move to another field right after the click: nothing opens later.
5. Click the Unit field of a line that is not in edit mode: the first click only opens the line, the second click opens the dialog.
6. Open the product form: the Packagings tag field behaves as standard. The browser console shows no warning starting with `dm_packaging_search_more inactive`.

## Notes for Odoo version updates
- Depends on internal names: `Many2XUomTagsAutocomplete`, `onSearchMore`, `autoCompleteProps`, `searchOnInputClick`, `autoCompleteContainer`, the CSS class `.o-autocomplete--dropdown-menu`, `env.isSmall`, `env.model.mutex`, and the product fields `uom_id`/`uom_ids`. If any changes, the module stays harmless (falls back to standard) but must be adapted to work again.
