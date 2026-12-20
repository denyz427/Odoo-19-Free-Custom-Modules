# POS Receipt Layout (`dm_receipt`)

| Item | Value |
|---|---|
| Technical name | `dm_receipt` |
| Title shown in Apps | POS Receipt Layout |
| Version | 21.11.0 |
| Depends on | `point_of_sale` |
| Prints through | the **DmPOS** desktop app on the cashier PC (kept in its own repository, *DmPOS*); address in the POS field **ePos Printer** |
| Works with | `dm_pos_ext` (stacked-discount label), `dm_transaction_seal` (inserted-order date), `dm_invoice_do_format` (same dot-matrix paper and renderer) |
| Type | Mostly JavaScript (POS bundle and backend bundle) + 3 fields on the POS + one settings block |
| Author / License | denyz427 / Odoo Proprietary License v1.0 (OPL-1), file `LICENSE` |

## Purpose
Print POS receipts in a classic business style (letterhead, item table, payment details), with every detail of the layout set in Odoo's Settings (with a live preview), for:
- the **small receipt** on the receipt printer **Epson TM-U220B** through DmPOS — **text mode** (default: the printer's own font, sharpest and fastest, ESC/POS) or **image mode** (Odoo draws the receipt as an image); if text mode fails, the receipt is printed as an image automatically;
- the **large receipt** (per POS option) in invoice format on the dot-matrix printer **Epson LX-310**, continuous form **9.5 × 5.5 inch**; if it fails the cashier is told and the small receipt is printed instead.

![Figure: parts of the small receipt from top to bottom|70](img/receipt_small.png)

## General behaviour
- **Invoice number:** when the cashier makes an invoice, its number (e.g. `INV/2026/00412`) is read from the server before printing — only for invoiced sales and only if the receipt prints the invoice number, at most **2.5 seconds**; if slow or failing, the receipt prints with the receipt number.
- Text mode and the large receipt use the **ePos Printer** address of the POS (DmPOS). If empty, Odoo prints the image receipt through its own route (e.g. IoT box).
- **Print Basic Receipt** prints the small receipt **without prices** (price and amount columns, discount lines and payment details omitted), always in image mode.
- Every successfully printed receipt (image, text or large) counts as printed for Odoo, so Odoo stops offering **Edit Payment** for that sale (as with Odoo's own receipt).
- The cash drawer is opened through the receipt printer; the drawer command is never sent to the dot-matrix printer.
- Fields that are empty are not printed, together with their label (both receipts; never the word `false`).
- **Duplicate guard:** DmPOS does not reprint a receipt identical to one just printed (small: 60 s; large: a few seconds). The cashier gets a notice **"Receipt not reprinted"**, e.g. "The same receipt was just printed, so it is not printed again (DmPOS duplicate receipt guard). If a copy is really needed, print again after N seconds." (image route: DmPOS answers with code `DMPOS_RECEIPT_DOUBLE_<n>`).
- **Inserted orders:** for an order inserted with `dm_transaction_seal`, "Print date" is the date chosen by the Administrator.

## Where the settings are
Settings > Point of Sale > choose the POS > section **Bills & Receipts** (`pos_bills_and_receipts_section`):
| Setting | Purpose |
|---|---|
| Custom Header & Footer (standard Odoo) | Header (line 1 = store name, printed bold) and Footer text of both receipts. |
| Basic Receipt (standard Odoo) | Shows the "Print Basic Receipt" button. |
| **Large receipt (dot matrix)** (`pos.config.x_dm_receipt_big`, settings twin `x_pos_dm_receipt_big`) | This POS prints the large receipt. Save, then reopen the POS session. Requires DmPOS on that PC with the large-receipt printer set up. |
| **Small receipt layout** → button **Set up the small receipt layout** | Dialog for the small receipt. |
| **Large receipt layout** → button **Set up the large receipt layout** | Dialog for the large receipt. |

The two dialogs write directly to the POS when **Apply** is pressed, for **this POS only** or **all POS** (archived included; then also the default for new POS). The page's Save button never overwrites them. Only values changed from the defaults are stored, as JSON (`{"v": 1, ...}`) in `pos.config.x_dm_receipt_small_settings` and `x_dm_receipt_big_settings`; empty = all defaults. A stored entry that is left unchanged stays stored when Apply is pressed, also when it equals the default of the language of the user who applies, so a text typed by one user still prints as typed after a user with another language applies the layout; a hidden column whose title is a default of either language follows each cashier's language. After "Restore defaults", Apply keeps none of the earlier entries. Reading never fails: broken JSON or invalid values fall back to defaults. Duplicating a POS copies its settings. Each field is validated while typing (red message; Apply disabled until correct); "Restore defaults" restores defaults. Value rules: sizes with `mm` or `pt` (comma allowed, no unit = unit of the default, no negatives except the "Shift…" entries; `%` only where the default uses %, max 100); line spacing 0.5–4; column shares `22fr` or `22`; alignment left/centre/right; weight normal/bold; layout one line / two lines; texts one line (column titles max 20 characters).

## Small receipt settings (defaults)
**General:** Print mode = text (or image); **Number on the receipt** = receipt number plus invoice number when there is an invoice (other choices: receipt number only; invoice number if any else receipt number; invoice number only); **Show tax details** = off (all amounts tax-included, no tax line; on: follows the POS price setting — tax-excluded adds a tax line, tax-included prints "Incl. <tax group> …"); **Payment method names on the receipt** = `Cash`, `Transfer`, `Card`, `Credit Card`, `Debit Card`, `Debit`, `Customer Account`; for users whose language is Indonesian `Kas`, `Tunai`, `Transfer`, `QRIS`, `Kartu Debit`, `Debit`, `Akun Pelanggan` (a method whose name starts with one of these prints with that short name; `Name in Odoo = Name on receipt` lines rename others; max 40 lines × 40 characters).

**Logo:** Logo = none (default) / company logo (same as Odoo's receipt) / custom image (PNG/JPEG, cropped and redrawn in the dialog, stored as a data URL in the settings); width `30mm` (5–80), max height `15mm` (3–80); **Logo print method** = original (colours become dot shading, good for dark logos) or outline (good for light logos). In text mode the logo prints only if DmPOS on the PC can print it (ESC/POS printer).

**Item table columns:** Item code `ID`, Item name `Name`, Quantity `Qty`, Unit price `Price @`, Line amount `Total`; for users whose language is Indonesian `KD_BRG`, `NM_BRG`, `KTS`, `HARGA @`, `JUMLAH`. A title left empty prints this default of the cashier's language; a typed title is printed as typed. Each column has a title (max 20) and "show". Hidden columns give their space to code and name by their shares; at least one column always shows.

| Group | Settings (default) |
|---|---|
| 1. Paper and margins | print width `63mm` (match DmPOS calibration, button "Copy width for Odoo"); minimum length `0mm` (= follows content); shift right `0mm`; margins top/bottom/left/right `0.5mm` |
| 2. Header | store name size `8pt` bold; next lines `8pt` bold; alignment centre; line spacing `1.25`; gap to column titles `2.5mm` |
| 3. Column titles | size `8pt`; safe table font limit `8.5pt` (image mode) |
| 4. Item table | size `8pt` bold; line spacing `1.20`; gap between items `1.25mm`; shares code `22fr`, name `30fr`; column gap `1.5mm`; alignment code left, name left, qty left, price centre, amount right; "Disc. 10%" line size `8pt` |
| 5. Space before bottom block | gap `2.5mm`; shift bottom block `0mm` (+ up, − down) |
| 6. Total items bought | size `11.5pt`; bottom-block line spacing `1.00` |
| 7. Payment details | size `9.5pt` normal; spacing `1.20`; TOTAL DUE `10pt`; space around TOTAL DUE `0.8mm`; around the line before payments `1.2mm`; dashed line width `100%` |
| 8. Receipt/invoice number | `11.5pt` normal, centre, gap `2mm` |
| 9. Transaction date | `9pt` bold, centre, label and time on two lines, gap `2mm` |
| 10. Thank-you | text `THANK YOU` (`TERIMA KASIH` for users whose language is Indonesian; max 40; empty = not printed), `11.5pt` normal, centre, gap `2mm` |
| 11. Print date and cashier | `9pt` bold, spacing `1.15`, right, gap `2mm`, two lines |
| 12. Footer | `9pt` normal, spacing `1.15`, left, box width `100%`, gap `2mm` |

**Text mode specifics:** width = "characters per line" set in DmPOS (TM-U220: 40; large size 33), not the print width; font sizes are rounded to the printer's sizes (< 13.5pt normal, 13.5–22pt double height, ≥ 22pt double height and width); gaps become blank lines (1 line ≈ 4.23 mm, max 5: `2.5mm` = 1 blank line, `2mm` = none). Not used in text mode: group 1, all line spacings, table font limit, item gap, column gap, bottom-block shift, spaces around TOTAL DUE and the line, dashed-line width, footer box width.

## Large receipt (dot matrix) settings
Fixed paper and printer (same as the dot-matrix invoices of `dm_invoice_do_format`): continuous form 9.5 × 5.5 inch, 12 characters per inch, 6 lines per inch, print area 8 inch (**96 characters per line**), bottom margin 2 lines. Every price, amount and total is printed with the decimal places of the POS currency, also when all values in a column are whole; the unit price is rounded to the same decimal places. Separators follow the user's language, and dates the user's date format.
- **Header left** = POS Header (line 1 bold; empty = company name). **Middle: customer identity** — Name (bold, label "Customer") on, address lines on, city/state/ZIP on, country off, phone `Tel:` on, email off, Tax ID off; unfilled data not printed; no customer = no middle column; address contacts without name use the parent's name.
- **Header right:** document title `RECEIPT NO.` (`NOMOR STRUK` for users whose language is Indonesian; max 30, required) with `No. <receipt number>` under it; print invoice number (`Inv. INV/…`) on; print cashier (label `Clerk`) on; always **Date**; **Due Date** and **Terms** only when paid on credit (Customer Account method) and the invoice has a due date.
- **Table columns:** No (`No`, fit), Code (`Code`, 14 characters), Name (`Product`, remaining space), Qty (`Qty`), Unit (`UoM`, 5), Price (`Price`), Discount % (`Disc%`), Amount (`Amount`); for users whose language is Indonesian `Kode`, `Nama Barang`, `Sat`, `Harga` and `Jumlah` (No, Qty and Disc% are the same in both languages). A title left at its default prints the default of the cashier's language; a changed title is printed as typed. Titles max 20; hidden columns give space to Name (or Code). The discount column shows the stacked label (e.g. `10+2`) when the line has one.
- **Totals bottom right:** TOTAL always; List Price (+Tax) off; **TOTAL DISC.** on (sum of all discounts, negative, only if any); Tax base (total before tax) off; Tax (calculated by Odoo) off; **Amount in words** on, full width above the signatures. The amount in words is printed as "In words: # One Hundred Twenty-Five Dollars and Fifty Cents #": in English, and for users whose language is Indonesian as "Terbilang: # … #" in Indonesian. It uses the unit and subunit names of the POS currency (fields **Currency Unit** and **Currency Subunit** of the currency); without a unit name the currency code is printed instead, and without a subunit name the fraction is written as digits (`50/100`).
- **Signature columns** (each has title, show, and "cashier name here"): Column 1 `Prepared By` (shown, cashier name printed on its line by default), Column 2 `Checked By`, Column 3 `Approved By`, Column 4 `Shipped By`, Column 5 `Received By`.
- **Several sheets:** each sheet repeats header, table titles and the POS Footer on the last line with `Pg. 1/3` at the right; amount in words, signatures and totals only on the last sheet. If header + closing + footer cannot fit one sheet, the preview says "The layout does not fit …" and Apply is refused.

## Preview
The **Preview** button computes the receipt with the same code as the real one, from the values being typed, on a fixed sample sale (full customer, item with 10 % discount, 11 % tax included, invoice, cash payment) in the currency of the POS, with its decimals and amount in words, with the Header/Footer currently shown on the settings page. Small receipt: text mode as **dot matrix** (dots on the roll, characters per line and large size settable) or plain text; image mode as **design** (1 mm = 1 mm) or **dot matrix** simulation (print width in dots 400, black threshold 160, calibration box width = the Print area width of the layout (63 mm by default) and height 70.6 mm). Large receipt: dot-matrix view with tractor holes and perforations, or plain text per page; "Sample items" 3 (max 60) items to test several sheets. Zoom 100 % / 150 % / 200 %. Preview values are not saved.

## What happens when the cashier prints
The module adds three steps in front of Odoo's own `printReceipt`. Each step falls back to the next one, so a receipt is never lost. The DmPOS side of these requests is described in `docs/TECHNICAL-OVERVIEW.md` of the DmPOS repository (text receipt, large printer, capability question).
1. **Invoice number** (only when the receipt will print it: small receipt with "Number on the receipt" other than receipt number only, or large receipt with "Print Invoice No. when there is an invoice" on). If the order is invoiced, already saved on the server and its invoice number is not known yet, the field `account_move` of the POS order is read from the server, waiting at most **2.5 s**. A name `/` (not numbered yet) or a draft name `(* …)` is not printed. Numbers already read are kept for at most 200 orders.
2. **Large receipt** (POS option "Large receipt" ticked, ePos Printer filled, not "Print Basic Receipt"):
   1. If the sale was paid on Customer Account, the invoice's due date and payment terms are read (at most 2.5 s; the date is printed in the date format of the user's language; on failure the two lines are left out).
   2. The pages are built. If a logo is chosen, DmPOS is first asked whether it can print a large logo: `{"dmpos_dotmatrix": 2, "ask": "capabilities"}`.
   3. The JSON is sent with `POST` to `https://<ePos Printer>/dmpos/dotmatrix`, with header `Content-Type: text/plain` (a "simple" request, so the browser does not send a CORS preflight), waiting at most **15 s**.
   4. If DmPOS answers 400 to data with a logo, the same receipt is sent again without the logo.
   5. Results: success → the receipt counts as printed; `"double": true` → the warning "Receipt not reprinted" and the receipt does not count as printed; any error → a red notice that stays until closed, and the small receipt is printed instead (steps 3–4).
   - If "Large receipt" is ticked but ePos Printer is empty, a red notice says so and the small receipt is printed.
3. **Small receipt in text mode** (mode "text", ePos Printer filled, not "Print Basic Receipt"):
   1. The receipt data is built. If that fails (for example after an Odoo update changed the order data), a simplified emergency receipt is built with items and totals and the warning line "Simplified receipt: some data could not be read. Module dm_receipt needs checking."
   2. If a logo is chosen, DmPOS is asked `{"ask": "capabilities"}` and the logo is added only when the answer says `logo_small`.
   3. The JSON is sent with `POST` to `https://<ePos Printer>/cgi-bin/epos/service.cgi?devid=local_printer` (same header). A 400 answer to data with a logo → sent again without the logo.
   4. Answer `"double": true` → the warning, not counted as printed. Any error → step 4.
4. **Image mode** (Odoo's own route): Odoo draws the receipt from the module's template and sends it as Epson ePOS-Print to the ePos Printer address (or to its other printer route when the address is empty). If DmPOS answers with the error code `DMPOS_RECEIPT_DOUBLE_<n>`, the module replaces Odoo's printer error with the title "Receipt not reprinted" and the message with *n* seconds, and offers Retry.

Capability answers are remembered in the page for 5 minutes (30 seconds when the answer was "cannot"); a question waits at most 1.5 s. "Counted as printed" means the same as in standard Odoo: `nb_print` + 1, written to the server when the order is already saved (the "Print Bill" action before payment does not count).

## How the small receipt's numbers and texts are made
- **Header:** line 1 of the POS Header = store name; following lines = address.
- **Item name and code:** the full product name; a name that starts with `[CODE] ` is split into code and name. Code = the product's Internal Reference, otherwise the code in the brackets.
- **Price @ and Total** (HARGA @ and JUMLAH) are amounts **before discount**, on the same tax basis (both tax-included or both tax-excluded), so Qty × Price @ = Total and the Total column adds up to the Subtotal.
- **Dates** use English month abbreviations (`14 Dec 2026`), Indonesian ones (`14 Des 2026`) for users whose language is Indonesian.
- A line with a negative unit price and a positive quantity (a discount or promotion line) is not counted as an item; its amount is added to the discount (Disc.).
- **Discount line under an item:** "Disc. 10%" with the line's discount (in text mode DmPOS prints this line itself, with the same label). When the line has a stacked discount from `dm_pos_ext`, each step gets a % sign, for example "Disc. 10%+2%"; a step with a fraction uses the decimal sign of the user's language ("Disc. 10.5%+2%", for Indonesian users "Disc. 10,5%+2%"). The label is used only while the line's discount still equals the result of those steps. For orders loaded from the server it comes from the order-line field `x_discount_label`.
- **Total items bought** (printed with the same label by DmPOS in text mode) = sum of the quantities of the normal item lines.
- **Rounding:** every amount is rounded to the smallest unit of the POS currency (cents for a currency with 2 decimals and whole units for a currency without decimals). The rounding difference (at most one such unit) is put into the tax line (tax-excluded prices) or into the discount (or subtotal), so the printed numbers always add up exactly.
- **Bottom block, in this order** (each only when it has a value):
  1. "Subtotal before disc." ("Subtotal before disc. & tax" when prices are tax-excluded and there is tax); printed only if it differs from TOTAL DUE.
  2. "Disc." (negative).
  3. Tax lines, one per tax group, only for tax-excluded prices.
  4. "Incl. <tax group> …" lines, only when tax details are switched on and prices include tax.
  5. "Rounding" (cash rounding, with "+" when positive).
  6. "TOTAL DUE".
  7. One line per payment.
  8. "Total received", when there is more than one payment.
  9. "Change", when above 0. It is computed from the printed amounts, not from Odoo's change value, which was found to be 0 after validation in Odoo 19.
- **Payment names:** first an exact `Odoo name = receipt name` pair from the setting (capital letters ignored). Otherwise the longest name from the setting's list, or from the fixed names `Cash`, `Transfer`, `Card`, `Credit Card`, `Debit Card`, `Debit`, `Customer Account` (for Indonesian users `Tunai`, `Transfer`, `QRIS`, `Kartu Debit`, `Debit`, `Akun Pelanggan`), that starts the method name and is followed by a space, `-`, `(`, `/`, `.` or `:` ("Debit Card BCA" → "Debit Card"). Otherwise the full name. A payment without a name prints "Payment".
- **Numbers and dates:** amounts are printed with the decimal places of the POS currency, always shown (for example `1,490,000.00` for USD or EUR, 3 decimals for KWD, none for JPY), with the thousands separator and decimal sign of the logged-in user's language (`1.490.000,00` for an Indonesian user). When the POS currency cannot be read, 2 decimal places are used. Odoo derives the decimal places from the currency's **Rounding Factor** (Accounting > Configuration > Currencies) and does not allow a coarser Rounding Factor once the currency has accounting entries, so it is set before the first sale. No currency symbol is printed. Quantities with a fraction use the user's decimal sign, as the POS shows them (`1.5`, Indonesian `1,5`). Dates as `28 Aug 2026 10:09:45` (Indonesian users: `28 Agu 2026 10:09:45`) in the time zone of the cashier PC. Times from Odoo without a time zone are read as UTC.
- **Transaction date** = the time the order was created. **Print date** = the moment of printing, so a reprint shows the reprint time; for an order inserted with `dm_transaction_seal` it is the date and time chosen by the Administrator (taken from the order's insert data in the POS, or from the fields `x_dm_insertion` and `x_dm_insert_date` of an order loaded from the server).
- **Clerk** (cashier) = the POS employee (when employee login is used), otherwise the Odoo user.
- **Receipt / invoice numbers** are printed as "Receipt <number>" and "Invoice <number>"; a number that does not exist is not printed at all (no empty line, no "-").

## Messages
| Where | Exact text |
|---|---|
| Cashier, duplicate small receipt (title "Receipt not reprinted") | `The same receipt was just printed, so it is not printed again (DmPOS duplicate receipt guard). If a copy is really needed, print again after <n> seconds.` |
| Cashier, duplicate large receipt (same title) | `The same large receipt was just sent to the printer, so it is not printed twice (DmPOS double-click guard).` |
| Cashier, large receipt failed (title "Large receipt", red, stays) | `The large receipt could not be printed (<reason>). The receipt is printed in the small format.` Reasons from the module: `DmPOS cannot be reached`, `DmPOS refused this Odoo address (Odoo & Security tab)`, or the error text from DmPOS / `HTTP <code>` |
| Cashier, "Large receipt" without ePos Printer | `The "ePos Printer" field of this POS is empty, the large receipt cannot be sent to DmPOS. The receipt is printed in the small format.` |
| Printed on an emergency receipt | `Simplified receipt: some data could not be read. Module dm_receipt needs checking.` (when the order lines cannot be read at all: `Item details unreadable. Module dm_receipt needs checking.`) |
| Settings, button pressed with no POS chosen | `Choose a Point of Sale first at the top of this page.` |
| Settings dialog, Apply with errors | `Fix the entries marked in red first.` |
| Settings dialog, large layout too big | `The large receipt layout does not fit: <details>` |
| Settings dialog, after Apply | `Small receipt layout applied to <n> POS. Cashier screens that are open use the new settings after being opened again from the Point of Sale menu (the "Continue Selling" button on that POS card); just reloading the cashier page is not enough.` ("Large" for the large receipt) |
| Logo upload | `The logo must be a PNG or JPEG image.` · `The logo file is larger than 10 MB.` · `The logo file cannot be read.` · `The image cannot be opened (broken or not an image).` · `The logo is too large even after shrinking. Choose a smaller part.` |

## Known limits
- Text mode and the large receipt need DmPOS on the cashier PC and the ePos Printer address; without them the receipt is the image receipt.
- New settings reach an open cashier screen only after the POS is opened again from the Point of Sale menu ("Continue Selling"); reloading the cashier page is not enough.
- The invoice number and the due date are read with a short time limit; on a slow connection the receipt prints the receipt number and no due date.
- A receipt refused as a duplicate does not count as printed, so Odoo still allows editing the payment of that order until a receipt is printed.
- The small receipt always carries the print time to the second, so a reprint by the cashier is a different receipt and is printed. The duplicate guard catches identical resends (Odoo sending again after a timeout, or the USB layer sending again after a reconnect). The large receipt prints the order date, so a quick double click is caught.

## How to test after rebuilding
1. With DmPOS running and ePos Printer filled, sell one item with 10 % discount and pay in cash with more than the total: the text receipt shows the item with "Disc. 10%" (printed by DmPOS), Subtotal, Disc., TOTAL DUE, the payment as "Cash" (or as set) and Change. The printed amounts add up.
2. Print the same receipt again from the receipt screen: it prints, and "Print date" shows the new time. Click "Print" twice quickly on a large receipt: the second click shows "Receipt not reprinted".
3. Make an invoiced sale: the receipt shows "Receipt …" and "Invoice INV/…". Set "Number on the receipt" to receipt number only: only "Receipt …".
4. Stop DmPOS and print: text mode fails, Odoo tries its image route to the same address and shows its own printer error; the sale itself is not affected. Start DmPOS again and switch "Print mode" to image: the image receipt prints.
5. Tick "Large receipt", reopen the session and sell on Customer Account: the dot-matrix receipt prints with Date, Due Date and Terms. Empty the ePos Printer field: the red notice appears and the small receipt is used.
6. With `dm_pos_ext`, give a line a stacked discount 10+2: the receipt shows "Disc. 10%+2%" (image mode and DmPOS text mode).
7. Use a payment method named "Debit Card BCA": the receipt prints "Debit Card". Add the pair `Debit Card BCA = BCA Debit`: it prints "BCA Debit".
8. Open Settings > Point of Sale, choose a POS, open "Set up the small receipt layout", type `abc` in a size field: a red message appears and Apply is disabled. Correct it, press Preview, then Apply for this POS: the notice "Small receipt layout applied to 1 POS…" appears.

## Data added to the database
`pos.config`: `x_dm_receipt_big` (boolean, "Large receipt (dot matrix)", help: "Print an invoice-format receipt (9.5 x 5.5 inch continuous form) on a dot matrix printer through DmPOS."), `x_dm_receipt_small_settings`, `x_dm_receipt_big_settings` (text, JSON). `res.config.settings`: `x_pos_dm_receipt_big` (related). One inherited settings view. Re-importing keeps the settings. Uninstalling removes the three fields (and the settings).

## Language: English and Bahasa Indonesia
A user whose language is Indonesian sees this module's texts in Bahasa Indonesia (`i18n/id.po`); every other user sees the English texts. Its JavaScript texts are loaded by `static/src/translations/translations.js` when the screen starts, and the messages of its server actions pick the Indonesian text themselves. The default texts of both layouts (column titles, THANK YOU, the large receipt's title, month names) follow the cashier's language as described above, except the signature titles, which are the same in both languages; texts changed in the layout are stored and print as typed for everyone. How this works and its limits: README, section "Language: English and Bahasa Indonesia".

## Notes for rebuilding / Odoo updates
- The same pure JavaScript files (`settings/schema.js`, `js/receipt_data.js`, `large/render.js`, `large/data.js`, `js/logo.js`) are used by the cashier screen and the settings preview, so the preview equals the print.
- The communication format with DmPOS (text receipt payload, large receipt payload, duplicate codes) must match DmPOS (`app/odoo_epos_bridge.py`, `app/dotmatrix.py`); change both together.
- Import: no "Force init"; then Regenerate Assets if needed and reopen all POS tabs.
