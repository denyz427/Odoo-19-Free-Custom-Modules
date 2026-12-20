# Print Layouts for Sales, Delivery and Purchase Documents — PDF and Dot Matrix (`dm_invoice_do_format`)

| Item | Value |
|---|---|
| Technical name | `dm_invoice_do_format` |
| Title shown in Apps | Dot Matrix Invoice Print |
| Version | 3.82.0 |
| Depends on | `account`, `stock`, `sale`, `sale_stock`, `purchase`, `hr`, `base_automation` (no custom module is needed) |
| Works together with (optional) | `dm_discount` (prints its discount label and fixed discount amount; can be installed or uninstalled at any time, no new import of this module needed); `dm_restriction_rules` (adds 3 print rows to its "Extra Rules" dialog and can lock 2 fields); the **DmPOS** app on the user's PC (needed for dot-matrix printing and direct laser printing; see `docs/TECHNICAL-OVERVIEW.md` of the DmPOS repository) |
| Type | Mixed: XML (paper formats, report templates, fields, settings, 3 automation rules, 12 server actions) + backend JavaScript (dot-matrix layout engine, DmPOS calls, logo widget) |
| Author / License | denyz427 / Odoo Proprietary License v1.0 (OPL-1), file `LICENSE` |

## Purpose
Odoo's standard print layouts are made for A4 paper and laser printers. The company prints sales documents on **continuous-form paper 9.5 × 5.5 inch** (241 × 140 mm) with an **Epson LX-310-type dot-matrix printer**, and purchase documents on A4. This module:
- gives Quotations / Sales Orders, Invoices / Credit Notes and Delivery Orders a **compact PDF layout** that fits the small paper (header and footer never overlap the content, "Page x / y" is never cut off);
- adds **dot-matrix printing**: Odoo builds finished text pages and the **DmPOS** app on the user's PC sends them to the printer using the printer's own fonts (fast, sharp, no driver scaling);
- adds DM PDF layouts for **Purchase Orders / RFQs and Vendor Bills / Vendor Credit Notes** (A4 portrait) with a one-click print to a laser printer through DmPOS;
- lets the administrator set a **letterhead text, logo, footer and bold style per warehouse and per document type**;
- adds the fields **Sales (Employee)** and **Partially delivered?**, two Delivery Order print settings and the **DmPOS Address** setting;
- prints discounts the same way on every document: with `dm_discount` (optional) the stacked label such as `10+2` or the fixed discount amount in the document's currency; without it Odoo's own discount percentage.

The module adds **no new model**; everything is fields on existing models, templates, and settings.

## 1. Which document prints how
| Document | PDF (Odoo "Print" menu / button) | Paper of the PDF | Dot-matrix buttons in the form header | Big title printed |
|---|---|---|---|---|
| Quotation / Sales Order | standard "Quotation / Order" report, DM layout | Continuous form (with signatures) | **Print Quotation**, **Print Quotation without Prices** (status Draft/Sent); **Print SO**, **Print SO without Prices** (status Sales Order); **Dot Matrix Preview** (any status except Cancelled) | QUOTATION (draft/sent) or SALES ORDER (confirmed) — dot matrix only |
| Customer Invoice | "PDF Invoice" / "PDF without Payments", DM layout | Continuous form (with signatures) | **Print Invoice** and **Dot Matrix Preview** (posted invoice); **Print Invoice without Payments** (posted invoice that has a reversal credit note) | SALES INVOICE + number (posted invoice) |
| Customer Credit Note | same reports | Continuous form (with signatures) | **Print Invoice without Payments**, **Dot Matrix Preview** (posted). Printing **with** payments only from the gear menu: "Print Invoice with Payments" | CREDIT NOTE + number (dot matrix); the word **RETURN** in the top middle (PDF and dot matrix; **RETUR** on a PDF for a customer whose language is Indonesian, and on dot matrix for a user whose language is Indonesian) |
| Delivery Order (outgoing) | "Delivery Slip", DM layout | Continuous form (with signatures) | **Print Delivery Order**, **Dot Matrix Preview** | DELIVERY SLIP (PDF) / DELIV. SLIP (dot matrix) + number |
| Internal Transfer | — (PDF uses the Delivery Slip) | — | **Print Delivery Order**, **Dot Matrix Preview** | DELIV. SLIP, below it "Internal Transfer <number>" |
| Receipt (incoming) | — | — | **Print Goods Receipt**, **Dot Matrix Preview** | GOODS RECEIPT, below it "Receipt <number>" |
| Dropship | Delivery Slip with title DROPSHIP | Continuous form | **Print Dropship**, **Dot Matrix Preview** | DROPSHIP |
| Picking Operations | standard report | Continuous form (no signatures) | — | — |
| Purchase Order / RFQ | header buttons **Print RFQ** (draft/sent/to approve) / **Print PO** (purchase); the standard "Purchase Order" / "Request for Quotation" reports print the same DM document | **A4 portrait** | gear menu: "Print RFQ (Dot Matrix)", "Print PO (Dot Matrix)", "Dot Matrix Preview" | REQUEST FOR QUOTATION / PURCHASE ORDER (dot matrix: REQUEST FOR QUOTE / PURCHASE ORDER) |
| Vendor Bill / Vendor Credit Note | header buttons **Print Bill** (posted bill), **Print Bill without Payments** (posted vendor credit note, or posted bill that has a reversal) = A4; the standard "PDF Invoice" / "PDF without Payments" print the same content on continuous form | A4 portrait (buttons) / continuous form (gear menu) | gear menu: "Print Bill (Dot Matrix)", "Print Bill without Payments (Dot Matrix)", "Dot Matrix Preview" | VENDOR BILL / VENDOR CREDIT NOTE |

The titles are shown in English; a page printed in Indonesian prints them in Indonesian (for example FAKTUR PENJUALAN, SURAT JALAN, PESANAN PEMBELIAN), except DROPSHIP (section 13).

Rules for the stock buttons: the dot-matrix buttons of transfers appear when the transfer is **Done**; before that only when the company setting **"Print Delivery Order before validation"** is on (then also in Draft, never when Cancelled). "Dot Matrix Preview" appears exactly when the print button appears.

## 2. Paper formats (`report.paperformat`)
| Record (name) | Size | Orientation | Margin top / header spacing / bottom / left / right (mm) | DPI | Used by |
|---|---|---|---|---|---|
| `paperformat_dm_cf` "Continuous Form 9.5 x 5.5 in" | custom 241 × 140 mm | Portrait | 26 / 22 / 12 / 19 / 19 | 90 | `stock.action_report_picking` (Picking Operations) |
| `paperformat_dm_cf_sign` "Continuous Form 9.5 x 5.5 in (signatures)" | custom 241 × 140 mm | Portrait | 27 / 23 / 12 / 19 / 19 | 90 | `sale.action_report_saleorder`, `account.account_invoices`, `account.account_invoices_without_payment`, `stock.action_report_delivery` |
| `paperformat_dm_a4_upright` "A4 portrait (DM purchase documents)" | A4 | Portrait | 4 / 0 / 14 / 12 / 12 | 90 | the 4 DM purchase reports, `purchase.action_report_purchase_order`, `purchase.report_purchase_quotation` |
| `paperformat_dm_a4_horizontal` "A4 landscape (DM purchase documents)" | A4 | Landscape | 4 / 0 / 14 / 12 / 12 | 90 | not used by this module's reports (available for other reports set to it) |

"Header line" is off on all of them. Why these numbers: the 241 mm paper width includes the two punched strips (about 12.7 mm each); margins of 19 mm leave 203 mm (8 inch) = the maximum print width of an LX-310 and keep text about 6 mm away from the holes. The tallest letterhead is about 22 mm, so the header spacing of the signature format is at least 23 mm.

## 3. The PDF layout ("DM layout")
The documents above use their own layout (`dm_layout`) **whatever Document Layout is chosen** in the company settings (Odoo's Folder/Wave/Bubble/Striped layouts are made for A4 and overlap on 14 cm paper). The font, colours and table style of the chosen Document Layout are still used. A document switches to the DM layout by setting the variable `dm_layout = True` inside its page; the template `dm_external_layout_select` (inherits `web.external_layout`) then calls `dm_layout` instead of the company layout. Other documents are not affected.

### 3.1 Parts of every page
- **Header (letterhead, fixed height, at most about 22 mm):** left: [logo] + letterhead text (company name, then address line, then tagline; each at most 2 lines); centre of the first line: **RETURN** for all credit notes (customer and vendor), in its own cell exactly at the middle of the paper; right: the big title and "No. <number>" (Posted customer invoice: **SALES INVOICE**; outgoing delivery: **DELIVERY SLIP**). Letterhead font 9 pt. The logo is never allowed to make the header taller (see 6.4).
- **Footer (one line):** company footer text (at most 2 lines) | "Page x / y". It always fits in the bottom margin, so the page number is never cut.
- **Closing block (`dm_closing`), only at the end of the content = only on the last page:** remarks across the full width (bank, amount in words, return reason), then **signatures on the left** and the **totals table on the right** (right-aligned with the Amount column, never wrapping), then the per-warehouse **document footer** (section 6.5). Other pages have no empty signature space: all room goes to the item table.
- **Signatures (`dm_sign`):** small letters, "label / empty space / line" per column, columns share the width equally. Under **Prepared By** the **name of the user who prints** is written instead of a line — except when the printing user is a portal/public user or OdooBot (superuser), and except on all transfers (always a line).

### 3.2 Customer Invoice / Credit Note (inherits `account.report_invoice_document`)
- Signatures: **Prepared By**, **Received By** (vendor bills: Prepared By, Paid By).
- Letterhead: per-warehouse text of **Invoice** (`inv`) or **Credit Note** (`rinv`) of the warehouse of the invoice's Sales Order — only when exactly one warehouse is found; otherwise the company letterhead.
- **Recipient block:** name, short address, Tax ID if filled; no phone. Short address = Street (address line 1) only; if empty: city, state, country that are filled; if all empty: no address line. The separate invoice/delivery address blocks of Odoo are not printed.
- **Sales** in the information row: Sales (Employee) if filled, otherwise Odoo's Salesperson.
- **Unit** column: the unit typed on the line (PCS, BOX, CARTON, …), always printed, **without the "-number" ending** (`BOX-24` → `BOX`), without the small conversion line to the product unit.
- **Taxes column is not rendered** (prices and Amount include tax). The discount column is chosen per document by `x_dm_column_discount` (section 7.5): "Disc.%" shows the stacked label of `dm_discount` (`x_discount_label`, e.g. `10+2`) when that module is installed; lines without a label, and all lines when `dm_discount` is not installed, show Odoo's own discount percentage (at most 2 decimals, with the decimal sign of the document language). "Disc <currency symbol>" (e.g. "Disc $") shows the total fixed discount amount of the line (`x_discount_rp_printout`, with the currency's decimal places), or no discount column at all when the document has no discount (the description uses the space). Without `dm_discount` there is never a "Disc <currency symbol>" column. When printed, the column is filled for every product line (also 0).
- **Totals:** "Total Discount" (= sum over lines of qty × price × Disc. Total % / 100, rounded to the currency; with prices including tax this includes tax) and "Total". "PDF Invoice" also keeps Odoo's payment rows ("Paid on …", "Reversed on …", "Amount Due"); "PDF without Payments" does not.
- Payment communication and the recipient bank are printed by the module's own lines (bank = bank name, account number, "account holder <holder>", without Odoo's "(untrusted)" remark; labels "Payment Communication:" and "Recipient Bank:"). The payment-term row is printed only when it has content.
- **Credit notes:** "Return reason: <reason>" above the amount in words (dot matrix: "Reason: <reason>"). Odoo stores the wizard reason in the Reference as `Reversal of: <invoice no.>, <reason>`; the text after `<invoice no.>, ` is used.
- Paper (`dm_invoice_paper`, inherits `account.report_invoice`): when **all** printed documents are vendor bills/credit notes (letterhead inside the content), the content starts at a 4 mm top margin without header space; otherwise the normal margin.

### 3.3 Delivery Slip / Surat Jalan (inherits `stock.report_delivery_document`)
- **Five signatures:** Prepared By, Checked By, Approved By, Shipped By, Received By (all with lines).
- Letterhead: **Delivery Order** (`do`) text of the warehouse of the transfer's operation type.
- **Outgoing delivery not yet validated** and setting "Print Delivery Order before validation" off: the page content is replaced by the notice "**Delivery Order <number> is not validated yet** — A Delivery Order can only be printed after the delivery is validated. To allow printing before validation: Settings > Sales > Shipping > Print Delivery Order before validation." Receipts and internal transfers are not affected.
- **Quantity columns of an outgoing delivery:**
  - "Partially delivered?" **ticked**: **Ordered** (original order quantity, as computed by Odoo, including backorders after validation), **Delivered**, **Remaining** (= what this delivery moved to a backorder = Ordered − the ordered quantity of this delivery's lines; "No Backorder", cancelled lines and over-delivery give 0; before validation Remaining = Ordered − Delivered);
  - not ticked: company setting **Delivery Order Columns**: "Delivered only" (default), "Ordered only" or "Ordered and Delivered" (never Remaining);
  - Odoo's label "Ordered" (Indonesian translation "Memerintahkan") is printed as **Ordered**;
  - when lot/serial numbers are printed, Odoo has no Ordered column; the quantity per lot is then always printed and there is no Remaining.
- **Unit:** the unit typed on the sales order (Odoo 19 keeps it in `packaging_uom_id`), quantities converted to it; the small packaging line is not printed.
- **Delivery address:** full address on one line separated by commas. **Dropship** (title DROPSHIP, like a receipt): left "Vendor Address" = vendor(s) of the purchase order with address; right "Delivery Address" = the PO's **Dropship Address** (read directly from the PO), if empty the Sales Order's delivery address (customer if empty); several = each one; read with superuser rights so users without Sales/Purchase rights can print.

### 3.4 Quotation / Sales Order (inherits `sale.report_saleorder_document`, also PRO-FORMA)
Same paper, letterhead (`so` of the Sales Order's warehouse), footer and signature style as invoices. Signatures **Prepared By** and **Customer**. Recipient, Sales, discount column, units and totals ("Total Discount", "Total") exactly as on invoices. The separate billing/shipping address blocks are not printed. Notes and payment terms stay above the closing block, full width.

### 3.5 Picking Operations (`stock.report_picking`)
Continuous form without signatures. The "Warehouse:" label is printed only when the operation type has a warehouse.

### 3.6 Purchase documents (A4 portrait)
Reports `report_po`, `report_rfq`, `report_bill`, `report_bill_without_pay` (file names "Purchase Order - <no.>" / "Request for Quotation - <no.>" / "Vendor Bill - <no.>" / "Vendor Credit Note - <no.>"; for users whose language is Indonesian "Pesanan Pembelian - <no.>" / "Permintaan Penawaran - <no.>" / "Tagihan Vendor - <no.>" / "Nota Kredit Vendor - <no.>"):
- Letterhead **inside the content** (no empty header space): left the per-warehouse text of `po` / `bill` / `rbill` + logo, right the big title and number.
- Information row on the left (labels above values) and **vendor** on the right above the Disc.% / Amount columns: vendor company name, address if any, Tax ID if any.
- Vendor bills: columns Description | **Account** (code + name; Odoo 19 hides the code for users without accounting read rights, so it is built from both) | Quantity | Unit Price | Disc.% or Disc <currency symbol> | Amount. The vendor bill's warehouse = warehouse of the PO's receipt operation type (only one; otherwise company name).
- RFQ (not confirmed): only description and quantity — no prices, discounts or totals.
- Discounts printed exactly like customer invoices (one column, `x_dm_column_discount`); Amount after all discounts; "Total Discount" in the totals.
- Signatures **Prepared By** and **Paid By**.
- Odoo's own gear-menu reports "Purchase Order" / "Request for Quotation" (and the PO header "Print" button) print the same DM documents; their layout changes: letterhead in place of the shipping address, title written in full ("Purchase Order #", "Cancelled Purchase Order #"), quantity column "Quantity", "Payment Terms:" only when filled. Texts written by this module are printed in English, or in Indonesian when the document is printed in Indonesian (section 13).

## 4. Dot-matrix printing

![Figure: how a dot-matrix print travels from Odoo to the printer|80](img/printout_flow.png)

### 4.1 How it works
1. A button (client action tag `dm_dotmatrix`, params `mode` = `print` or `preview`, plus `without_pay` / `without_price` / `report`) asks Odoo for a **QWeb text report**: `GET /report/text/<report>/<id>`. The template does not produce finished text but a small **layout markup** (section 4.2).
2. The JavaScript engine `static/src/dotmatrix/render.js` (pure code, no Odoo imports) turns the markup into **finished fixed-width text pages**.
3. **Preview:** shown in a dialog ("Dot Matrix Preview"), Courier font, page by page; the logo is shown as the exact printer dots. **Print:** the pages are sent with `POST <DmPOS Address>/dmpos/dotmatrix` (JSON, time limit 60 s). DmPOS only forwards them; changing the layout never needs a new DmPOS.
4. Result: green notification "Sent to the dot matrix printer (N pages)." or, when DmPOS reports a double click within a few seconds, "Already sent a few seconds ago; double click ignored."; errors are shown red and sticky: "Printing failed: <error>".
- The JavaScript only **reads**; nothing is written to Odoo.
- Reports allowed through `params.report` are a fixed list (the 13 dot-matrix text reports of this module); anything else falls back to the default report of the model: `account.move` → `dm_invoice`, `stock.picking` → `dm_dispatch_slip`, `sale.order` → `dm_quotation`, `purchase.order` → `dm_purchase_po`.

**Client actions** (`ir.actions.client`, all in `views/dotmatrix_button.xml`):

| XML ID | Name | Tag | Params |
|---|---|---|---|
| `action_dm_printout` | Print Dot Matrix | `dm_dotmatrix` | `{'mode': 'print'}` |
| `action_dm_printout_without_pay` | Print Invoice without Payments | `dm_dotmatrix` | `{'mode': 'print', 'without_pay': True}` |
| `action_dm_preview` | Dot Matrix Preview | `dm_dotmatrix` | `{'mode': 'preview'}` |
| `action_dm_preview_without_pay` | Dot Matrix Preview without Payments | `dm_dotmatrix` | `{'mode': 'preview', 'without_pay': True}` |
| `action_dm_printout_without_price` | Print without Prices | `dm_dotmatrix` | `{'mode': 'print', 'without_price': True}` |
| `action_dm_preview_without_price` | Preview without Prices | `dm_dotmatrix` | `{'mode': 'preview', 'without_price': True}` |
| `action_pdf_printout` | Print PDF | `dm_printout_pdf` | `{}` (report and file name come from the button context, section 5) |

**Gear-menu (Print) items.** These are text reports (`ir.actions.report`, `report_type = qweb-text`, `binding_type = report`, `binding_view_types = form`, with a `domain` so they appear only on the right documents). Normally Odoo would download them as a text file; the module registers a browser handler (`ir.actions.report handlers` → `dm_dotmatrix_menu_print`) that catches them and runs the dot-matrix action instead (print to DmPOS, or preview on screen). The three "Dot Matrix Preview" reports of purchase documents only exist so the menu can tell "print" and "preview" apart; their content is the same as the print version.

| Record | Name in the menu | Model | Shown when (domain) | What happens |
|---|---|---|---|---|
| `dm_report_invoice` | Print Invoice with Payments | `account.move` | `move_type = out_refund` and `state = posted` | print (`action_dm_printout`, report `dm_invoice`) |
| `dm_report_quotation_without_price` | Preview SO without Prices | `sale.order` | `state = sale` | preview without prices |
| `dm_report_offer_without_price` | Preview Quotation without Prices | `sale.order` | `state in (draft, sent)` | preview without prices |
| `dm_report_bill` | Print Bill (Dot Matrix) | `account.move` | `move_type in (in_invoice, in_refund)` and posted | print `dm_bill` |
| `dm_report_bill_without_pay` | Print Bill without Payments (Dot Matrix) | `account.move` | posted and (`in_refund`, or `in_invoice` that has `reversal_move_ids`) | print `dm_bill_without_pay` |
| `dm_report_bill_preview` | Dot Matrix Preview | `account.move` | `in_invoice`, posted | preview `dm_bill` |
| `dm_report_bill_preview_without_pay` | Dot Matrix Preview | `account.move` | `in_refund`, posted | preview `dm_bill_without_pay` |
| `dm_report_purchase_rfq` | Print RFQ (Dot Matrix) | `purchase.order` | `state in (draft, sent, to approve)` | print `dm_purchase_rfq` |
| `dm_report_purchase_po` | Print PO (Dot Matrix) | `purchase.order` | `state = purchase` | print `dm_purchase_po` |
| `dm_report_purchase_preview` | Dot Matrix Preview | `purchase.order` | `state != cancel` | preview `dm_purchase_preview` |

The other three text reports have no menu entry and are used only by the buttons: `dm_report_invoice_without_pay` ("Dot Matrix Invoice without Payments"), `dm_report_quotation` ("Dot Matrix Quotation"), `dm_report_dispatch_slip` ("Dot Matrix Delivery Slip").

### 4.2 The layout markup (written by the templates `views/dotmatrix_*.xml`)
| Element / attribute | Meaning |
|---|---|
| `<document>` | Root. `cpi` characters per inch: 10 (80 characters per 8-inch line), 12 (96) or 17 (137); `lpi` lines per inch 6 or 8; `height` paper height in inch from perforation to perforation (or `height-cm`), must equal the paper (continuous paper is pulled per 1/2-inch hole; 11 holes = 5.5 inch); `width` print width in inch (LX-310 max 8); `margin-top` / `margin-bottom` empty lines at the start/end of each sheet (bottom at least 1; **3** keeps the last line ~4 mm above the perforation because Epson LX printers start about 8.5 mm = 2 lines below it); `margin-left-mm` shift to the right; `quality` `draft` or `nlq`; `decimal` decimals for money (the templates pass the decimal places of the document currency); `currency` the ISO code of the document currency (printed as the unit of the amount in words when the unit label is empty); `decimal-point`, `thousands-sep` and `grouping` the number format of the printing user's language (from Settings > Languages; `grouping` as Odoo writes it, e.g. `[3,0]`); `number` document number printed on every page's last line. Allowed values: cpi 10, 12 or 17 (17 is calculated as 17.14); lpi 6 or 8; height 3 to 22 inch; width 4 to 13.6 inch; top margin 0–10 lines; bottom margin 1–10 lines (at least 1: a full page followed by a form feed would skip a blank sheet); left margin 0–40 mm; at least 40 characters per line must remain. Defaults when an attribute is missing: cpi 12, lpi 6, height 5.5, width 8.0, margins 1 / 1 / 0 mm, draft, 2 decimals (also for an empty or invalid `decimal`; a value above 6 counts as 6), decimal point, thousands comma, groups of 3 (`1,234.50`). |
| `<letterhead>` | Repeated at the top of **every** page. |
| `<block right="40">` with `<left>` / `<right>` | Two columns (right = percent of the width). `label="Date"` prints "Date : value" with labels aligned; `label=""` = continuation line; `format="money\|qty\|inWords"`, `prefix`, `suffix` (with `inWords` also `words-lang` `en` or `id`, `unit` and `subunit` the currency's unit names, `decimals` the currency's decimal places; see section 4.3), `bold="1"` (bold), `align="right"`. Values in `<right>` are right-aligned like totals (labels and " : " stay aligned, every line ends at the right edge). `left-widen="1"`: left lines may use the full width once the right column has ended. `<middle bold="1">RETURN</middle>`: text centred on the first line of the block, only in free space; if there is no room it gets its own line above. `format="html"`: the value is HTML (e.g. Odoo's Company Details) and is turned into plain lines (`<br/>` in any form, `</p>`, `</div>`, `</li>`, `</h1-6>`, `</tr>` = new line; tags removed; entities decoded); with `max-line="N"` only the first N lines are kept and `drop="text"` drops a line equal to that text (not case-sensitive; used to skip the company name). Unknown `format` values stop printing with an error. |
| `<logo data="data:image/…" height-max="3" width-max="20" style="original\|stroke">` | Letterhead logo inside the block (used only if DmPOS says it can print images, section 4.6). |
| `<table space-line="1">` | Item table; `space-line` = empty lines between items (0 = tight). `<column title width align format space-left/>`: `width` = number, `auto` (widest content) or `rest` (the rest); `align` left/right/middle; `format` text/money/qty; `space-left` spaces before the column (default 1); `empty-provided-zero="1"`; `hide-provided-empty="1"`; `flex="1"` (a text column such as Code may borrow width from the `rest` column only when no row gets taller and at least one row gets shorter). Then one `<line>` per item with one `<cell>` per column; optional `<note>` = a small line under the item starting at the `rest` column. |
| `<closing>` | Closing block at the bottom of the **last** page only (`repeat="1"`: every page). Contains `<text>`, `<empty amount="1"/>`, `<stroke character="-"/>`, `<block>`, and `<signature height="2">` with `<column>` labels (equal widths; `name="…"` prints a name instead of the line) and `<right label format>` totals printed to the right of the signatures (if they do not fit: above them; numbers are never wrapped). |
| `<closing-end>` | Like `<closing>`, last page only, directly above `<closing>`. |
| `<foot>` | Document footer (section 6.5): last page only, directly above the page-number line; the closing block moves up by its number of lines. |

### 4.3 Rules of the layout engine (`render.js`)
- **No text is ever cut silently:** words wrap inside their column without a line limit; a word longer than the column is split, never dropped; number columns grow to fit; an item taller than the rest of the page continues on the next page. If something really cannot fit (e.g. the table is wider than the paper: "the table does not fit in N characters per line …", or the header + table title + closing block + footer + 1 page-number line is taller than the page: "page too short: …"), printing stops with that message.
- Lines per page = round(height × lpi) (5.5 × 6 = **33**), usable lines = 33 − top − bottom margin (= 30). More than 127 lines: "paper too tall for this lpi". More than **60 pages**: refused.
- Characters per line = floor(width × cpi) − the left margin converted to characters (8.0 × 10 = **80**). A `rest` column must keep at least 8 characters (or the length of its title, if longer). `space-line` allows 0–3; the logo `height-max` 1–6 lines and `width-max` 2–40 characters. A `<line>` with a different number of `<cell>` than there are `<column>` stops printing with an error.
- The **last line of every page**: document number on the left and **"Page x/y"** on the right (the number is left out if it does not fit).
- Text is reduced to printable ASCII (accents become the base letter; other characters removed; repeated spaces collapsed). Characters not allowed in XML are replaced by spaces before parsing.
- Numbers: thousands separator, decimal sign and digit grouping from the `<document>` attributes (the printing user's language). Money (unit prices, amounts and totals): always `decimal` decimals (the document currency's decimal places, e.g. 2 for USD or EUR, 3 for KWD, 0 for JPY), also for whole amounts. Odoo derives these decimal places from the currency's **Rounding Factor** (Accounting > Configuration > Currencies) and does not allow a coarser Rounding Factor once the currency has accounting entries, so it is set before the first document. Quantities: up to 3 decimals, trailing zeros removed. A value that is not a number (or larger than 10^15) stops printing with an error naming the row and column.
- **Amount in words** (`format="inWords"`): in English (`words-lang="en"`, Title Case, e.g. `1250.50` → "One Thousand Two Hundred Fifty Dollars and Fifty Cents"; hyphen for 21–99, "Minus" for negative) or in Indonesian (`words-lang="id"`, lower case, e.g. `1946500` → "satu juta sembilan ratus empat puluh enam ribu lima ratus rupiah"; "minus" for negative; uses "seratus", "seribu", "sebelas", "… belas", "… puluh", "ribu", "juta", "miliar", "triliun"). The templates choose Indonesian for users whose language is Indonesian and English for everyone else. The unit words are the currency's **Currency Unit** and **Currency Subunit** labels, used as they are stored (in Indonesian in lower case). An empty unit label prints the currency code from the `currency` attribute of `<document>` (e.g. "Twelve EUR and 50/100"); an empty subunit label writes the fraction as digits (e.g. `50/100`). No currency is treated differently. The fraction has the number of decimals given by the `decimals` attribute (the templates pass the currency's decimal places); without it, the `decimal` of `<document>`. Without any of these attributes the words are English with no currency word.
- Empty values are skipped together with their label.

### 4.4 Content of each dot-matrix document
Common to all: `<document>` with `height="5.5" width="8.0" lpi="6" margin-top="0" margin-bottom="3" margin-left-mm="0" quality="draft"`, the number format of the printing user's language (`decimal-point`, `thousands-sep`, `grouping`) and, on documents with money, `currency` = the document currency's code and `decimal` = its decimal places (delivery documents: `decimal="2"`, no currency); dates in the date format of the printing user's language; letterhead left = per-warehouse text (max 3 lines; first line bold by default) or, when that text is empty, the company letterhead: invoices and quotations = company name + "Street, Tel: <phone>" ("Telp:" for users whose language is Indonesian) (if Street is empty: the first line of the Document Layout "Company Details" that is not the company name, then "Tel: <phone>" on its own line); Delivery Order = company name + Street (same Company Details fallback, no phone); internal transfer, receipt, dropship and all purchase documents = company name only; logo; columns **No** (auto, right) | **Code** (14, flexible; the product's Internal Reference) | **Description** (rest; the line label without the leading "[code] "; delivery documents: the product name) | …

| Document | cpi | Right block | Other columns | Closing block |
|---|---|---|---|---|
| Invoice / Credit Note (`dm_invoice`, `dm_invoice_without_pay`) | 10 | "SALES INVOICE" or "CREDIT NOTE" (bold, right), "No. <no.>", Date, Payment Due (not on credit notes), Sales (Sales (Employee) or Salesperson), Reference (credit note: number(s) of the original invoice — the reversed invoice, or the posted invoices of the same SO product lines, skipping fully reversed ones; max 2 then "+N more"; otherwise Source/Reference). Left: "Client" (bold) customer name, short address, Tax ID. RETURN centred on credit notes. | Qty (qty) \| UoM (5; unit without "-number") \| Price (money) \| Disc% or Disc <currency> (as PDF; the currency symbol, or the currency code when the symbol is not plain ASCII) \| Amount (money, 3 spaces before; = price incl. tax `price_total`) | line; "Reason: …" (credit notes); "In words: …" (English, or Indonesian for Indonesian users, in the invoice currency); "Bank: <bank>, <account>, name <holder>"; signatures Prepared By (printing user's name) and Received By, height 2 (1 when there is a return reason); totals Disc. Amount, **TOTAL**; with payments: "Paid on <date>" / "Reversed on …" rows and **Amount Due** |
| Delivery / Internal / Receipt / Dropship (`dm_dispatch_slip`) | 10 | "DELIV. SLIP" / "GOODS RECEIPT" / "DROPSHIP", then on its own line "No. <no.>" (internal: "Internal Transfer <no.>", receipt: "Receipt <no.>"), Date (Effective Date; not validated: Scheduled Date; in the user's time zone), then for Delivery Orders "Order" (= Source Document) or, for internal/receipt/dropship, **Validator** (author of the last status-change message = who validated; not validated: the printing user) and "Source Doc No." if filled (placed on the left under "Ships to" when that does not make the header taller than placing it on the right under Validator; otherwise on the right). Left: Delivery Order = "Ships to" (bold) customer name + full address on one line separated by commas (street, street 2, "city state zip", "Tel: <phone>", "Telp:" for Indonesian users), using the full paper width once the right column has ended; internal/receipt/dropship = "Ships from" above "Ships to" (bold) as "Warehouse (full location name)", without address or phone, following transit locations to the real source/destination (see below); receipts from outside: Ships from = supplier/contact; dropship: Ships from = vendor(s) of the PO, Ships to = the PO's Dropship Address (empty: the SO delivery address; none: the destination location, e.g. "Customers"), one line per vendor/address. | Delivery Order: Ordered \| Shipped \| Left by the same rules and numbers as the PDF (section 3.3; cancelled moves left out); internal/receipt/dropship: always **Demand** and Shipped, never Left. Then UoM (5; the unit typed on the order — Odoo 19 keeps it in `packaging_uom_id` — else the product unit; without "-number") | line; left "Total items: N lines", right "Printed by: <user>"; 5 signatures with lines |
| Quotation / Sales Order (`dm_quotation`, `dm_quotation_without_price`, `dm_offer_without_price`) | **12** | one line "QUOTATION No. <no.>" (draft/sent) or "SALES ORDER No. <no.>"; Date (order date, user time zone); "Valid Until" (validity, quotations only); Terms; Sales (Sales (Employee) or Salesperson); Reference (customer reference). Left: "Client" (bold) customer name, short address, Tax ID — as invoices | with prices: Qty \| UoM (5) \| Price \| Disc% or Disc <currency> \| Amount. **Without prices:** Qty \| UoM (full unit name, e.g. `BOX-2`) only | with prices: line, In words, signatures **Prepared By** + **Customer**, Disc. Amount, TOTAL. Without prices: line + signatures only |
| Vendor Bill / Vendor Credit Note (`dm_bill…`) | 10 | "VENDOR BILL" / "VENDOR CREDIT NOTE", "No. <no.>", Date (bill date), Payment Due (bills only), No. PO, Reference (credit note: original bill; otherwise the bill reference). RETURN centred on vendor credit notes (RETUR for users whose language is Indonesian). Left: letterhead + "Vendor" (bold) name, address (street, street 2, city), Tax ID | the third column is titled **Item Desc** instead of Description; then **Acct** (10: account code and name) \| Qty \| UoM (auto width, full unit name) \| Price \| Disc% / Disc <currency> \| Amount | signatures Prepared By + **Paid By**; totals; payments as invoices |
| Purchase Order / RFQ (`dm_purchase_…`) | 10 | "PURCHASE ORDER" (confirmed) or "REQUEST FOR QUOTE"; "No. <no.>"; Date (confirmation date, else order date) or "Order Deadline" (RFQ); Expected Date (expected arrival); Terms; Buyer (purchase representative); Vendor Ref. Left: letterhead + Vendor as on bills | Qty \| UoM (auto width, full unit name) \| Price \| Disc% / Disc <currency> \| Amount (RFQ: Qty and UoM only — no prices, discounts or totals) | signatures Prepared By + Paid By; Disc. Amount; TOTAL |

Transit rule for internal transfers and receipts: when the source or destination is a transit location (or an internal location outside the warehouse), the template follows the previous/next transfer until a warehouse location is found (used only if the result is exactly one location). Before validation, the destination is the "Push To" rule of the route that applies to the products (route of the transfer, packaging, product + category, warehouse — the same search Odoo does at validation). If still not found: the location name without the prefix "Transit ke ". Receipts from outside: the supplier/contact ("Receive From").

**Sample page** (an invoice in Indonesian rupiah (IDR) of a company in Indonesia, printed by a user whose language is Indonesian, rendered by the module's own engine with example data; cpi 10 = 80 characters per line, 30 usable lines; the title, labels, column titles and fixed texts shown in English: for a user whose language is Indonesian they print in Indonesian, e.g. FAKTUR PENJUALAN, Kepada, Tanggal, Jatuh Tempo, Referensi, Terbilang and "a.n." before the account holder, while Sales, Qty, Disc%, TOTAL and the signature labels stay English (section 13); the footer is the default footer as set by an importing user whose language is not Indonesian). For a user with English (US) the same invoice prints dates as `12/03/2026`, amounts as `1,946,500.00` and "In words: One Million Nine Hundred Forty-Six Thousand Five Hundred Rupiah"; an invoice in US dollars prints every amount with 2 decimals (`25.00`):

```
EXAMPLE CO.                                                        SALES INVOICE
1 Example Road, Telp: 0812-0000-0000                          No. INV/2026/00123
Client : EXAMPLE WORKSHOP                               Date        : 03/12/2026
         2 Customer Street                              Payment Due : 02/01/2027
                                                        Sales       :      Admin
                                                        Reference   :     S00045
--------------------------------------------------------------------------------
No Code           Description              Qty UoM      Price Disc%       Amount
--------------------------------------------------------------------------------
 1 BRK-0001       FRONT BRAKE PAD EXAMPLE   10 PCS  25.000,00  10+2   220.500,00

 2 OIL-0002       ENGINE OIL EXAMPLE 1 LTR   2 BOX 540.000,00     5 1.026.000,00
                  PLASTIC BOTTLE PACKED
 3 TIR-0003       TIRE EXAMPLE 80/90-17      4 PCS 175.000,00     0   700.000,00






--------------------------------------------------------------------------------
In words: satu juta sembilan ratus empat puluh enam ribu lima ratus rupiah
Bank: Example Bank, 1234567890, name Example Co.
        Prepared By                Received By       Disc. Amount :    83.500,00
                                                     TOTAL        : 1.946.500,00

           Admin             ______________________
Goods cannot be returned (non-returnable) after 14 (fourteen) calendar days from
the date the goods were received.
INV/2026/00123                                                          Page 1/1
```

### 4.5 Data sent to DmPOS
`POST <DmPOS Address>/dmpos/dotmatrix`, `Content-Type: application/json`:

| Key | Value |
|---|---|
| `dmpos_dotmatrix` | `2` (text pages) or `3` (text pages + logo) |
| `title` | document number |
| `cpi`, `lpi`, `quality` | from `<document>` |
| `line_page` | lines per sheet (33) |
| `margin_upper` | empty lines at the top |
| `page` | list of pages; a page = list of lines; a line = list of segments `[text, bold]` |
| `logo` (v3 only) | box position/size from the engine + `w`, `h` and `gray` (grey image, 240 dots per inch, base64) |

DmPOS answers JSON `{"success": true, "page": N}` (optionally `"double": true` for a repeated click) or `{"success": false, "error": "…"}`.

### 4.6 Logo on dot matrix and the "capability" question
- Before printing a document that has a logo, the browser asks DmPOS: `POST …/dmpos/dotmatrix` with body `{"ask": "capabilities"}` sent as `text/plain` (a "simple" request: no CORS pre-flight), limit **1.5 s**. DmPOS answers `{"success": true, "capabilities": {"logo_big": bool, "logo_small": bool, "laser": bool}}`. A refused question, or no answer from a stopped DmPOS, means "not capable". The answer is cached in the page memory for **5 minutes** ("not capable": **30 seconds**).
- Only if `logo_big` is true is the logo version (v3) sent; if DmPOS still refuses it, the version without logo (v2) is sent at once. Without logo the page is exactly the same as with the logo choice "No logo".
- The logo box is at the top left, the letterhead text beside it; height at most 3 lines, width follows the picture ratio (at most 20 characters); it is shrunk until the letterhead does not get taller; if it cannot fit at all, the page is printed without it.
- Print style per warehouse/document (`x_dm_logo_<doc>_style`, values `original` / `stroke`): **Original** (default: brightness 0.299 R + 0.587 G + 0.114 B, DmPOS turns it into dot shading) or **Outline** (outline only: Sobel edge detection per colour channel, threshold 192, lines thickened to about ±2 printer dots). The picture is drawn at 240 dpi; the 9-pin printer resolution is 120 × 72 dots per inch. The preview reproduces DmPOS's own Pillow processing (LANCZOS resize + 1-bit conversion) dot for dot. The same code is used by `dm_receipt` — change both together.

## 5. PDF purchase documents to a laser printer
Client action `dm_printout_pdf` (buttons Print PO / Print RFQ / Print Bill / Print Bill without Payments; context `dm_report` = one of the 4 DM purchase reports, `dm_name` = file name):
1. At the same time: the PDF is generated (`GET /report/pdf/<report>/<id>`) **and** DmPOS is asked `{"dmpos_laser": 1, "ask": "capabilities"}` on `/dmpos/laser` (limit 1.5 s). Odoo's grey "Loading" screen is shown meanwhile.
2. If DmPOS has an active laser printer (`laser: true`): `POST /dmpos/laser?title=<name>` with the PDF (`application/pdf`, limit 120 s). Success: "Sent to laser printer "<printer>" (N pages)."; failure: warning and step 3.
3. Otherwise the **browser print dialog** opens with the PDF already loaded (hidden iframe; Firefox: a 1-pixel transparent iframe). The iframe and the PDF address are removed when the page gets focus again (after the dialog closes) or at the next print.
4. If the browser cannot show PDFs or the dialog fails: the PDF is **downloaded** ("This browser cannot open the PDF print dialog, so the PDF is downloaded.").
- When DmPOS cannot be reached the saved address is forgotten and read again from the settings at the next print; after a failed laser print the capability is asked again next time.

## 6. Letterhead, logo, footer and bold per warehouse and per document
Settings → **Sales** → block "Document Letterhead" → "Document Letterhead and Footer per Warehouse" → **Set Letterhead and Footer per Warehouse** (sales documents), and Settings → **Purchase** → block "Document Letterhead" (after the Invoicing block) → same button (purchase documents). Each opens a list of warehouses (no create/delete); clicking a warehouse opens a form with one group per document. Changing a warehouse needs **Inventory: Administrator** rights (as in Odoo).

### 6.1 Document codes and which warehouse a document uses
| Code | Document | Warehouse used | Default letterhead text (follows the company until changed) |
|---|---|---|---|
| `so` | Sales Order / Quotation | Warehouse on the SO | company name ⏎ address + ", Tel: <phone>" (", Telp: <phone>" when the company's country is Indonesia or its contact's language is Indonesian) |
| `do` | Delivery Order (dot matrix; the PDF Delivery Slip of **all** transfers of the warehouse) | warehouse of the operation type | company name ⏎ address (no phone) |
| `inv` | Invoice (customer invoice) | warehouse of the invoice's SO (exactly one) | as `so` |
| `rinv` | Credit Note (customer credit note) | as `inv` | as `so` |
| `int` | Internal Transfer / Receipt (dot matrix only) | warehouse of the operation type | company name only |
| `po` | Purchase Order / RFQ | warehouse of the PO's receipt operation type ("Deliver To") | company name only |
| `bill` | Vendor Bill | warehouse of the bill's PO (exactly one) | company name only |
| `rbill` | Vendor Credit Note | as `bill` | company name only |

"Address" = company Street; if empty: city, state, country that are filled. Documents without exactly one warehouse use the company letterhead (text) and the settings (logo, footer, bold) of the **first warehouse of the company**.

### 6.2 Letterhead text
- Fields `x_dm_letterhead_<code>` (Text, stored, computed with `readonly=False`, copied) on `stock.warehouse`; the compute returns the default text unless the marker `x_dm_letterhead_<code>_change` ("… Letterhead Changed", Boolean, stored, read-only) is set, in which case the typed text is kept. Depends on the company and its name, street, city, state, country, phone and the language of its contact.
- The text **replaces the whole left letterhead** (name, address, phone): max **3 lines**, empty lines skipped, first line bold by default. Logo, tagline, title and RETURN/RETUR do not change.
- Automation **"DM: mark changed warehouse letterheads"** (on create/write of any of the 8 texts) compares each text — per line, trimmed, without empty lines — with the default text of that moment (with either phone label, "Tel:" or "Telp:") and sets/clears the marker. So: a changed text stays fixed; text emptied = stays empty and the current company letterhead is printed; text typed back exactly as the default = follows the company again.
- Buttons per document (server action `action_letterhead_apply`, context `dm_letterhead_source` = code, `dm_letterhead_mode`): **Apply to all documents of this warehouse** (all documents of the same group in this warehouse), **Apply to the <document> of all warehouses** (this document in all warehouses of the same company), **Apply to all warehouses and all documents** (purchase: "... purchase documents"). Groups: sales `so, do, inv, rinv, int`; purchase `po, bill, rbill`. Each asks for confirmation. The two bold settings of the letterhead are copied with the text. Runs with the user's rights.

### 6.3 Preview buttons
"Preview PDF" and "Preview Dot Matrix" per document (purchase documents: two PDFs, the header button version and the gear-menu version; `int` has no PDF preview). Server action `action_letterhead_preview` takes the **50 newest** documents of that warehouse (searched with superuser rights, then only those the user may read), prefers printable ones (invoice Posted, delivery Done), and opens the PDF in a new tab (`/report/pdf/<report>/<id>`) or the dot-matrix preview dialog. None found: warning "There is no <document> in warehouse <warehouse> to preview yet." Unsaved changes are saved first (form button).

### 6.4 Logo
- Per document three fields on the warehouse: `x_dm_logo_<code>_source` (Selection: **No logo** (`none`) = default, **Company logo** (`company`), **Custom logo** (`custom`)), `x_dm_logo_<code>` (Binary, custom picture), `x_dm_logo_<code>_style` (Selection: **Original (dot shading)** (`original`) = default, **Outline** (`stroke`); shown only when a logo is used; dot matrix only).
- Defaults: `ir.default` for new warehouses + server action "fill default letterhead logo choices" at every import for warehouses with empty values.
- **Upload widget `dm_logo_letterhead`:** "Upload image..." (PNG or JPEG, file up to 10 MB), "Take from company logo", "Crop again", "Remove logo"; a crop dialog ("Crop logo": move the box or drag its corners; buttons Save, Whole image, Cancel). The result is **redrawn on a canvas as a new PNG, longest side at most 600 pixels** — hidden content of the original file is never stored and PDFs stay small.
- **Server check** (automation "DM: check warehouse letterhead logo", on create/write; also blocks import/API): picture at most **1 MB** ("… is larger than 1 MB. Upload it again through Set Letterhead and Footer per Warehouse: the image is scaled down automatically."); must be a real **PNG** (signature bytes, size at most **2000 × 2000** px: "… is too large (W x H pixels, max. 2000 x 2000).") or **JPEG** (starts with FF D8 FF); anything else (also SVG): "… must be a PNG or JPEG image."
- Apply buttons (`action_logo_apply`, context `dm_logo_source`, `dm_logo_mode`): this warehouse all documents (sales **and** purchase), this document all warehouses, or **whole company** (all documents of all warehouses). Source choice, picture and print style are copied together.
- **PDF size:** logo beside name and address; height = the height the letterhead has when every line is one text line (9 pt × 1.3 = 4.12 mm per line; the name line is as tall as RETURN 13 pt × 1.3 = 5.96 mm or the title 15 pt × 1.2 = 6.35 mm when present; tagline +1 mm), width at most 40 mm, ratio kept: the letterhead never gets taller.

### 6.5 Footer
- `x_dm_footer_<code>` (Text, stored, copied): plain text, several lines allowed (empty lines skipped), printed on the **last page only**. Dot matrix: directly above the page-number line (signatures and totals move up by the footer's lines). PDF: directly below the signatures, in the same block (never separated onto another page). Empty = nothing printed, layout exactly as without the feature.
- Default empty, **except Invoice (`inv`) of companies in Indonesia** (company country code `ID`): "Goods cannot be returned (non-returnable) after 14 (fourteen) calendar days from the date the goods were received." (in Indonesian, "Barang tidak dapat dikembalikan (non-retur) setelah melewati 14 (empat belas) hari kalender sejak tanggal penerimaan barang.", when the language of the user who first imports the module is Indonesian; the text is stored as written and is not translated later) — set **once**, at the first import (marker XML ID `dm_invoice_do_format.footer_inv_default_done`), for the existing warehouses of those companies with an empty footer and as a per-company `ir.default` for their new warehouses. Other companies get an empty footer. Later re-imports never overwrite a changed or emptied footer.

### 6.6 Bold
- `x_dm_letterhead_<code>_bold_first` (first letterhead line bold; default **yes**), `x_dm_letterhead_<code>_bold_other` (other letterhead lines bold; default no), `x_dm_footer_<code>_bold` (footer bold; default **yes**). Booleans, stored, copied. Also apply to the company letterhead printed when the text is empty (first line = company name, other lines = address/phone). Without a warehouse: first line bold, others not.
- Defaults set **once** (marker `bold_default_done`) for all existing warehouses and as `ir.default`; a bold switched off later is never switched on again by an import. Writing these fields does not trigger the "changed" marker.

## 7. Fields and settings
### 7.1 Sales (Employee)
- `sale.order.x_sales_employee_id` "Sales (Employee)": Many2one `hr.employee`, stored, copied, on delete set null; on the SO form after Payment Terms (no create, no open).
- The drop-down list of this field (typing a name, on a computer) offers the employees of every company in the user's Companies (Settings > Users), also companies not ticked in the company switcher, so a salesperson of another company can be chosen. "Search More..." and the phone layout list only the ticked companies. On Odoo 19.0, employees of companies the user is not allowed in stay hidden (Odoo's own employee rules; this module adds no rule). The name is printed whatever company the employee belongs to (PDF and dot matrix). To export or filter by Sales (Employee), also tick the employee's company in the company switcher.
- `account.move.x_sales_employee_id`: same type, stored, computed with `readonly=False`: takes the first employee of the SO(s) of the invoice lines (`invoice_line_ids.sale_line_ids.order_id`), otherwise keeps the manual value. Shown in the invoice header (right group) only for customer invoices/credit notes.
- Read-only on the form while `x_dm_employee_locked` (non-stored Boolean) is true = while the field `x_dm_custom_locked` of `dm_restriction_rules` says custom fields of that document are locked for this user. If that module is missing, the field is never locked. This is only the screen; the refusal is done on the server by that module.

### 7.2 "Partially delivered?"
- `stock.picking.x_delivered_partial` (Boolean, stored, **not copied**, no default): shown under Source Document on **outgoing** transfers only. Help text explains: ticked = Delivery Order prints Ordered, Delivered and Remaining (dot matrix: Ordered, Shipped, Left).
- Read-only when the transfer is done/cancelled and locked (`is_locked`; unlock through the gear menu "Lock/Unlock", which Odoo limits to Inventory Administrators), or while `x_dm_partial_locked` (mirror of `x_dm_custom_locked` of `dm_restriction_rules`) is true.
- Automation **"DM: tick "Partially delivered?" when validation creates a backorder"**: model `stock.picking`, on create/write of `date_done`; before-filter `date_done = False`, filter `date_done != False`, outgoing, not yet ticked. Code: ticks the box for the records that have `backorder_ids`, if the company switch `x_dm_rule_tick_partial` (from `dm_restriction_rules`) is on — or always when that field does not exist. Odoo 19 writes `date_done` after the backorder is created, so the backorders are known when the rule runs.

### 7.3 Delivery Order print settings (per company)
Settings → Sales → Shipping block (also mirrored on the transfer as read-only related fields):
- `res.company.x_dm_do_printout_draft` "Print Delivery Order before validation" (Boolean, default off): allows printing Delivery Orders (dot matrix and PDF Delivery Slip), internal transfers and receipts (dot matrix) before validation, also in Draft.
- `res.company.x_dm_do_column` "Delivery Order Columns (not partially delivered)" (Selection, radio): `delivered` "Delivered only" (default), `ordered` "Ordered only", `both` "Ordered and Delivered".
- `res.config.settings` fields are related and writable; `stock.picking.x_dm_do_printout_draft` is related **read-only** (otherwise saving a transfer would write the company setting, refused for non-admins).
- Default "delivered": `ir.default` + server action at every import for companies with an empty value (an admin's choice is never overwritten).

### 7.4 DmPOS Address
- `res.company.x_dm_dmpos_address` "DmPOS Address" (Char), default **`https://127.0.0.1`** (DmPOS on the user's PC, port 443) through `ir.default` + a server action at every import for empty companies. Settings → Sales → Document Letterhead → "DmPOS Address" (placeholder `https://127.0.0.1`).
- The browser reads it once per page per active company. Rules: empty = default; without `http(s)://` → `https://` is added; any path is ignored (only scheme://host[:port]); not http/https → error "DmPOS Address "<text>" in Settings > Sales > Document Letterhead is not valid. Example: https://127.0.0.1 or https://127.0.0.1:8443".
- POS receipts (`dm_receipt`) do not use this setting: they use the "ePos Printer" field of each POS.

### 7.5 Printed discount column `x_dm_column_discount`
Non-stored Char on `sale.order`, `purchase.order`, `account.move` (same code except the line field name). `dm_discount` is optional: its fields (`x_discount_input`, `x_discount_rp`, `x_discount_rp_total`, `x_discount_global_*`) are read only when they exist and are not named in the field's "depends" (Odoo would delete this field together with a field it depends on). Without `dm_discount` every discount counts as a percentage (`percent`) and the column prints Odoo's own discount. `dm_discount` can be installed or uninstalled later without importing this module again. For the product lines (not sections/notes, not down payments; invoices: `display_type = 'product'`):
- `percent` if there is any percent discount: the document's global % (`x_discount_global_input` contains a digit 1–9, or `x_discount_global_pct` ≠ 0), or a line's Disc.% text contains a digit 1–9, or a line has a discount but no Disc.%, no fixed discount and the document has no global discount (a discount typed in Odoo's own field, or a pricelist discount);
- `rp` if there are only fixed-amount discounts (`dm_discount` Fixed Disc./Unit, Fixed Disc./Line or Global Fixed Discount) and no percent;
- empty when no line has a discount (`discount` all 0).

## 8. Link with `dm_restriction_rules` (optional)
- Neither module depends on the other; the import order is free.
- When that module is installed, server action **"DM: install the Print DO rows in the Extra Rules"** (run at import of this module, and called by that module at its own import) creates/updates the view `res.company.form.dm.rule.printout` (XML ID `dm_invoice_do_format.view_company_form_dm_rule_printout`) that adds a section **"Print DO"** at the end of the `div name="dm_rule_extra"` of the view `dm_restriction_rules.view_company_form_dm_rule` with three rows numbered after that module's last rule (largest "N. " prefix found in the labels of `res.company` fields named `x_dm_rule_%`):
  - N+1 toggle `x_dm_rule_tick_partial`: "Automatic: tick "Partially delivered?" when the DO creates a backorder" (ON by default);
  - N+2 radio `x_dm_do_column`: "Quantity columns printed on the DO (when "Partially delivered?" is not ticked)";
  - N+3 toggle `x_dm_do_printout_draft`: "DO can be printed before validation".
- If the other module is no longer installed, the stale view and XML ID are removed.

## 9. Server actions run at import, and clean-up
Six server actions are run by `<function model="ir.actions.server" name="run">` at every import (the "once" ones check a marker record in `ir.model.data` and do nothing the second time; the default-filling ones are limited to Settings administrators, `base.group_system`):

| Server action | When it does something | What it does |
|---|---|---|
| `action_content_address_dmpos` "DM Format: fill default DmPOS Address" | every import | fills `https://127.0.0.1` in companies (also archived) whose DmPOS Address is empty; new companies get it from the `ir.default` record `default_res_company_x_dm_dmpos_address` |
| `action_content_column_do` "DM Format: fill default Delivery Order Columns" | every import | fills `delivered` in companies (also archived) whose Delivery Order Columns setting is empty; new companies get it from an `ir.default` record |
| `action_content_logo_source` "DM Format: fill default letterhead logo choices" | every import | fills `none` / `original` in empty logo source / style fields of all warehouses, also archived |
| `action_footer_default` "DM: default Invoice footer" | once (marker `footer_inv_default_done`) | for companies in Indonesia only: sets the default Invoice footer (per-company `ir.default` + their warehouses with an empty Invoice footer) |
| `action_bold_default` "DM: default bold letterhead and footer" | once (marker `bold_default_done`) | sets "first letterhead line bold" and "footer bold" to True for all warehouses (also archived) and as `ir.default` |
| `action_install_rule_printout` "DM: install the Print DO rows in the Extra Rules (dm_restriction_rules)" | every import | section 8 |

The other six are used by automation rules (`action_letterhead_change`, `action_logo_inspect`, `action_delivered_partial_automatic`) or by form buttons (`action_letterhead_apply`, `action_logo_apply`, `action_letterhead_preview`).

## 10. Data added to the database
| Model | Fields |
|---|---|
| `stock.warehouse` | `x_dm_letterhead_<code>`, `x_dm_letterhead_<code>_change`, `x_dm_letterhead_<code>_bold_first`, `x_dm_letterhead_<code>_bold_other`, `x_dm_logo_<code>_source`, `x_dm_logo_<code>`, `x_dm_logo_<code>_style`, `x_dm_footer_<code>`, `x_dm_footer_<code>_bold` for the 8 codes `so, do, inv, rinv, int, po, bill, rbill` (72 fields) |
| `res.company` | `x_dm_do_printout_draft`, `x_dm_do_column`, `x_dm_dmpos_address` |
| `res.config.settings` | related: `x_dm_do_printout_draft`, `x_dm_do_column`, `x_dm_dmpos_address` |
| `sale.order` | `x_sales_employee_id`, `x_dm_employee_locked` (not stored), `x_dm_column_discount` (not stored) |
| `account.move` | `x_sales_employee_id`, `x_dm_employee_locked` (not stored), `x_dm_column_discount` (not stored) |
| `purchase.order` | `x_dm_column_discount` (not stored) |
| `stock.picking` | `x_delivered_partial`, `x_dm_partial_locked` (not stored), `x_dm_do_printout_draft` (related, read-only) |

Also: 4 paper formats, the report actions listed in sections 1 and 4, 3 automation rules (letterhead changed, logo check, partly delivered), 12 server actions (section 9), the 7 client actions (`dm_dotmatrix` ×6 variants, `dm_printout_pdf`), the settings blocks and the 2 warehouse list/form view pairs.

!> **Uninstalling deletes all fields above with their content** (letterhead texts, logos, footers, Sales (Employee) on orders and invoices, "Partially delivered?"). All print layouts return to Odoo's standard. Documents themselves are not changed.

## 11. How to test after a rebuild
1. Print a posted invoice with **Dot Matrix Preview** and compare with the sample page above (80 columns, title right, Page 1/1 at the bottom, footer text of the warehouse).
2. Print the same invoice as PDF: one 241 × 140 mm page, signatures and totals only on the last page, letterhead not overlapping the content.
3. Validate a delivery with a backorder: "Partially delivered?" is ticked automatically; Delivery Slip shows Ordered / Delivered / Remaining (dot matrix: Ordered / Shipped / Left).
4. Change the letterhead text of one warehouse, then the company address: the changed warehouse keeps its text, the others follow the company.
5. Upload an SVG renamed to .png through import: refused by the server.
6. With DmPOS running: "Print Invoice" prints; with DmPOS stopped: a red error appears; "Print PO" opens the browser print dialog.

## 12. Notes for Odoo version updates
- Inherited QWeb templates: `web.external_layout`, `account.report_invoice_document`, `account.report_invoice`, `stock.report_delivery_document`, `stock.stock_report_delivery_aggregated_move_lines`, `stock.stock_report_delivery_has_serial_move_line`, `stock.report_picking`, `sale.report_saleorder_document`, `purchase.report_purchaseorder_document`, `purchase.report_purchasequotation_document`, `purchase.report_purchaseorder`, `purchase.report_purchasequotation`. Many xpaths use Odoo element names (`td_quantity`, `payment_communication`, `#right-elements`, `so_total_summary`): check them on every upgrade.
- Inherited forms/settings: `account.view_move_form` (`//header`, `header_right_group`), `sale.view_order_form` (`order_details` / `payment_term_id`), `stock.view_picking_form` (`origin`, `//header`), `purchase.purchase_order_form`, `sale.res_config_settings_view_form` (block `sale_shipping_setting_container`), `purchase.res_config_settings_view_form_purchase` (block `invoicing_settings_container`).
- Depends on Odoo 19 details: the unit typed on SO lines is in `packaging_uom_id`; `date_done` written after backorders; the credit-note reason stored in Reference as "Reversal of: <no.>, <reason>"; `invoice_payments_widget` content keys (`is_exchange`, `is_refund`, `date`, `amount`); report URLs `/report/text/…` and `/report/pdf/…`.
- The browser code uses `@web/core/user`, `@web/core/registry`, `@web/core/dialog/dialog`, `@odoo/owl`, `ui` / `notification` / `orm` services.

## 13. Language: English and Bahasa Indonesia
A user whose language is Indonesian sees this module's screens in Bahasa Indonesia (`i18n/id.po`); every other user sees the English texts. Its JavaScript texts are loaded by `static/src/translations/translations.js` when the screen starts, and the messages of its server actions pick the Indonesian text themselves.

**Printed texts** follow the language of the page: on dot matrix the language of the user who prints, on a PDF the language of the document (the language Odoo prints its own labels in; a PDF that Odoo prints without a language, for example an invoice to a contact without one, is English). Indonesian prints the Indonesian texts, every other language the English ones. Fixed labels of the templates come from `i18n/id.po`; the texts the templates build in code switch with the template variable `idn`: the titles (SALES INVOICE / FAKTUR PENJUALAN, DELIV. SLIP / SURAT JALAN, …), "In words:" / "Terbilang:", the return reason, bank, payment and total lines, "Total items" / "Jumlah barang", "Printed by" / "Dicetak oleh", and on dot-matrix transfers "Ships from" / "Ships to" and the Ordered / Demand column. English in every language: the signature labels (Prepared By, Received By, …), Sales, Vendor, No. PO, Validator, Order, Qty, Disc%, TOTAL, DROPSHIP and the "Internal Transfer <number>" / "Receipt <number>" line of dot-matrix transfers.

The default invoice footer (section 6.5) is stored in the language of the user who first imports the module and is not translated later; other stored texts stay as they are. How this works and its limits: README, section "Language: English and Bahasa Indonesia".
