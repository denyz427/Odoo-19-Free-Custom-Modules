{
    'name': 'Invoice Dot Matrix & PDF',
    'version': '3.80.2',
    'category': 'Sales',
    'images': ['static/description/cover.png'],
    'summary': 'Continuous-form PDF and dot-matrix layouts for quotations, invoices, delivery slips and purchase documents; dot matrix prints through the free DmPOS Windows program',
    'description': """
Importable module (no Python code) for Odoo 19.0. Every section names its files; the detailed explanation is in the comments
of those files.

LAYOUT
* PDF (Odoo's Print button): 9.5 x 5.5 inch continuous-form paper, tight type and spacing, signatures at the bottom of the
  last page. Invoices, delivery slips and quotations use the same paper format and their own layout: the letterhead and footer
  have a fixed height, so no text overlaps and "Page x / y" is never cut off, whatever
  Document Layout is chosen.  -> data/paperformat.xml, views/report_style.xml
* Dot matrix (buttons "Print Invoice" / "Print Delivery Order" / "Print Goods Receipt" / "Print Dropship" /
  "Print Quotation" / "Print Quotation without Prices" / "Print SO" / "Print SO without Prices" / "Dot Matrix Preview"):
  fixed-width text template,
  printed with the printer's own fonts through the DmPOS app on the user's PC (DmPOS only passes on finished
  pages, so layout changes only need a re-import of this module). Same paper and printer for all documents.
  -> views/dotmatrix_*.xml, static/src/dotmatrix/
* Dot-matrix Quotation / Sales Order without prices ("Print Quotation without Prices" button since 3.47, "Print SO without Prices"
  since 3.45): same as "Print Quotation" / "Print SO" without the Price, Disc% and Amount columns, the amount in words, Disc. Amount and
  TOTAL; only the ordered quantities; units written in full (e.g. DUS-2, since 3.46), Qty and UoM at the right edge of the table.
  Its preview is in the gear menu (Print): "Preview Quotation without Prices" (quotations, since 3.47) / "Preview SO without
  Prices" (Sales Orders, since 3.46).  -> views/dotmatrix_quotation.xml
* Dot-matrix delivery slip for outgoing deliveries, Internal Transfers (since 3.35) and Receipts (since 3.36, title
  GOODS RECEIPT): same layout; Internal Transfers and Receipts print "Ships from" / "Ships to", "Internal
  Transfer <number>" / "Receipt <number>" below the title, Validator (name of the user who validated; not validated yet: the
  user printing), and the Demand / Shipped columns. Through a transit location, the real source and destination are found from the
  transfers before / after it or its route.  -> views/dotmatrix_dispatch_slip.xml, views/dotmatrix_button.xml
* Credit notes: the RETURN mark at the top centre; the return reason above the amount in words; dot matrix without Payment Due, Reference only
  the original invoice number; dot-matrix printing with payments only in the gear menu (Print).
* Signatures only on the LAST page: invoice / credit note Prepared By and Received By, quotation / Sales Order
  Prepared By and Customer (both since 3.72; before also Checked By, Approved By, and on invoices Shipped By), delivery
  slip Prepared By, Checked By, Approved By, Shipped By, Received By, purchase documents Prepared By and Paid By; columns
  divided evenly over the room. Under Prepared By the name of the user printing, not a line (since 3.72, PDF and dot matrix;
  portal / public users and OdooBot keep the line). Transfers (Receipt, Delivery, Internal, Dropship) keep the line (since
  3.73); their dot matrix prints "Printed by: <name of the user printing>" right-aligned on the "Total items" line. Totals
  (Disc. Amount, TOTAL, payments) right of the signatures; amount in words and bank as wide as the paper above them.
* Right side content right-aligned (since 3.73): dot-matrix Date, Payment Due, Sales, Reference and all other labelled fields
  right of the letterhead, like the totals (label and " : " stay aligned, every line ends at the right edge of the paper); PDF address block
  on the right (customer, delivery address, vendor), aligned with the document title and number above it.
* Empty fields are not printed, nor their labels (PDF and dot matrix, since 3.51 also the PO "Payment Terms:", the invoice
  payment terms row, and "Warehouse:" of Picking Operations).
* Discount column of invoices / credit notes and quotations / Sales Orders (PDF and dot matrix, since 3.74): "Disc%" holds the
  nested discount label from the dm_discount module (Disc. Printed, percentages and Rp combined, e.g. 10+2) when there is a percentage discount
  (line or global); "Disc Rp" holds the line's total Rp reduction (dm_discount Disc. Rp Total) when there are only Rp discounts
  (per pcs, per line or global); no discount column when there is no discount at all, the product name / description uses
  its room. The real numbers are still used for all calculations. dm_discount is optional (3.7.0 or later): without it
  the column is "Disc%" with Odoo's own discount percentage of the line.
  -> data/column_discount_fields.xml
* Letterhead per warehouse and per document: free text at the top left of Sales Orders, Delivery Orders, Invoices, Credit Notes and Internal
  Transfers / Receipts (default: the letterhead of the company owning the warehouse; Internal Transfer / Receipt only the company name),
  set in Settings > Sales > Document Letterhead; Purchase Order / RFQ, Vendor Bill and Vendor Credit Note (since 3.48,
  default: company name only) in Settings > Purchase > Document Letterhead. The letterhead text Apply buttons copy within
  their group (sales / purchase). Preview buttons per document (since 3.51): PDF (new tab; purchase documents: the PDF of the
  Print button and the gear-menu PDF) and dot matrix of the latest document of that warehouse, with the stored letterhead and logo.
  -> data/letterhead_warehouse.xml, views/letterhead_warehouse_views.xml
* Footer per warehouse and per document (since 3.76), in the same form ("Set Letterhead and Footer per Warehouse" button): free text
  on the last page, PDF directly below the signatures, dot matrix between the signatures and the number / Page line;
  the signature lines up to the ____ line move up by the number of footer lines. Default empty (layout exactly as in 3.75),
  except Invoice: "Goods cannot be returned (non-returnable) after 14 (fourteen) calendar days from the date the
  goods were received." for new warehouses and for warehouses that existed when 3.76 was imported (once only; a footer that
  was changed or cleared is not overwritten).  -> data/footer_warehouse.xml, views/letterhead_warehouse_views.xml
* Bold letterhead and footer per warehouse and per document (since 3.77), in the same form: "First line bold" (default: yes),
  "Other lines bold" (default: no), and "Footer bold" (default: yes; before 3.77 the footer was not bold), PDF and dot matrix.
  The default letterhead stays as in 3.76; the footer becomes bold for all warehouses existing when 3.77 is imported and new warehouses (once
  only; ones switched off afterwards are not switched on again). Also applies to the company letterhead when the letterhead text is empty. The
  letterhead text Apply buttons also copy both letterhead bold settings.  -> data/bold_warehouse.xml, views/letterhead_warehouse_views.xml
* Letterhead logo (since 3.48), per warehouse and per document in the same Document Letterhead form: no logo (default), company logo,
  or custom logo (upload PNG / JPEG, choose the part to use, stored as a new PNG of max. 600 pixels; the server only
  accepts genuine PNG / JPEG of max. 1 MB). Logo Apply buttons: all documents of this warehouse, this document in all warehouses, or
  the whole company. Printed beside the company name and scaled down to fit its room: the PDF and dot-matrix letterhead NEVER
  gets taller. Dot matrix only with a logo when DmPOS on that PC says it can print it (DmPOS 1.9);
  an old DmPOS, no answer, or a refusal: printed without a logo, exactly as before 3.48. Before 3.48 the company
  logo (if set) was printed automatically above the company name on sales PDFs; since 3.48 only when
  "Company logo" is chosen. The dot-matrix logo print style (since 3.49), per warehouse and per document, copied by the logo Apply buttons:
  Original (default: colours become dot shading, same as 3.48) or Outline (only the shape edges, detected automatically);
  the dot-matrix preview shows the exact printer dots. The PDF is not affected. The Silhouette choice (3.49) was removed in 3.50:
  warehouses using it went back to Original.
  -> data/logo_letterhead.xml, static/src/logo_letterhead/, views/report_style.xml, static/src/dotmatrix/
* Purchase documents (since 3.48): Vendor Bill / Vendor Credit Note and Purchase Order / RFQ, A4 portrait PDF (bills
  since 3.72, A4 landscape before; RFQ without prices). Header buttons "Print Bill" / "Print Bill without
  Payments" / "Print PO" / "Print RFQ":
  straight to the laser printer through DmPOS 1.9 if DmPOS answers within 1.5 seconds, otherwise the browser print dialog
  with the PDF already loaded, otherwise the PDF is downloaded; Odoo's "Loading" screen shows while the PDF is processed (since 3.51). Dot matrix
  (customer invoice format) and its preview in the gear menu (Print). Content: warehouse letterhead + logo and a large title at the start of the content
  (since 3.51, without empty header room), vendor (name, address if any, Tax ID if any) above the Disc.% / Amount columns,
  PO No., Account column (bills; dot matrix: the account name below its code), Quantity column, units in full, signatures Prepared
  By and Paid By. Since 3.75 discounts on POs and vendor bills / credit notes (PDF and dot matrix) are printed
  exactly like customer invoices: one column, Disc.% = the nested dm_discount label (percentages, Rp and global discounts
  combined, e.g. 5+10+2), or Disc Rp = the line's total Rp reduction when there are only Rp discounts, or no column when
  the document has no discount (the description uses its room); Amount = after all discounts; Total Discount in the totals
  (before: separate Disc.% and Disc. Rp, Amount before the global discount, Subtotal and Global Discount rows).
  Purchase Order gear menu (since 3.53): "Purchase Order" and the header Print button = Print PO, "Request for Quotation"
  and the RFQ header Print button = Print RFQ (same content and paper). "PDF Invoice" / "PDF without Payments" of vendor bills / credit
  notes (since 3.54): same content as Print Bill / Print Bill without Payments, on that Odoo report's paper
  (continuous form 241 x 140 mm landscape, same as customer invoices; A4 only through the Print Bill button). All of it is only
  template inheritance: it disappears by itself on uninstall. PDF totals box of bills, POs and Quotations / Sales Orders: text 3 mm
  from its border (since 3.53).
  -> views/report_purchase.xml, views/report_style.xml, views/dotmatrix_purchase.xml, static/src/printout_pdf.js,
  static/src/dmpos.js

FIELDS AND SETTINGS
* "Sales (Employee)" on quotations, carried to the invoice and printed on the Sales line. Since 3.76 locked in the form while
  the dm_restriction_rules Extra Rules (1.6.2 or later) lock the document's custom fields for that user (SO
  confirmed, invoice / credit note posted; which rule locks is decided by that module); the server-side refusal comes from
  that rule. Without that module it can still be changed as in 3.75.
  Since 3.78.0 the drop-down list (typing a name, on a computer) offers the employees of every company in the user's
  Companies (Settings > Users), also companies not ticked in the company switcher, so a salesperson of another company can
  be chosen. "Search More..." and the phone layout still list only the ticked companies. On Odoo 19.0, employees of
  companies the user is not allowed in stay hidden (Odoo's own employee rules; this module adds no rule). The name is
  printed whatever company the employee belongs to (PDF and dot matrix). To export or filter by Sales (Employee), also tick
  the employee's company in the company switcher.
  -> data/sales_employee_fields.xml, views/sales_employee_views.xml
* "Partially delivered?" on outgoing deliveries (ticked automatically when validation creates a backorder): Ordered, Delivered, Remaining.
  Not ticked: Settings > Sales > Shipping > Delivery Order Columns. Since 3.76.1 also locked in the form while
  the dm_restriction_rules Extra Rules lock that transfer's custom fields (validated transfer), like Sales (Employee).  -> data/delivered_partial_*.xml
* Settings > Sales > Shipping: "Print Delivery Order before validation" (also dot-matrix Internal Transfers and Goods
  Receipts; since 3.57 also those still in Draft) and "Delivery Order Columns".  -> data/configuration_do.xml
* Settings > Sales > Document Letterhead: "DmPOS Address" (since 3.60, per company, default https://127.0.0.1): the address
  called by the dot-matrix print buttons and by PDF printing to the laser printer. Change it if DmPOS uses another port, e.g.
  https://127.0.0.1:8443. POS receipts still use the POS ePos Printer field. Needs DmPOS 1.12 or later (since 3.80: the
  messages to DmPOS use English names).
  -> data/address_dmpos.xml, views/address_dmpos_views.xml, static/src/dmpos.js
* Automatic Return from Credit Notes ("Return Goods to Stock?", formerly the retur_automatic module, in this module 3.29 - 3.70):
  since 3.71 owned by dm_restriction_rules (19.0.1.2.0 or later), because it is not about printing. That module takes over
  its records when imported, so the ticks and return -> credit note links stay; the two modules can be imported in any order. This module
  no longer loads it but does not delete it either: until that module is imported, the old records keep working.

EXTRA RULES
Since 3.56 in the separate module dm_restriction_rules. The two modules do not depend on each other (since 3.71) and each
works on its own; any installation order. This module does not refer to rule numbers (since 3.70). When that module is installed:
* three "Print DO" rows are added at the end of that module's Extra Rules dialog, numbered after its last rule: the automatic
  "Partially delivered?" tick (toggle x_dm_rule_tick_partial owned by that module), and two settings of this module
  (x_dm_do_column, x_dm_do_printout_draft; the same fields as in Settings > Sales > Shipping). Installed when
  this module or that module is imported.  -> data/rule_extra_printout.xml
* the automatic "Partially delivered?" tick follows that toggle (data/delivered_partial_automatic.xml).
Without that module: no extra rows, "Partially delivered?" is always ticked automatically when validation creates a backorder,
and all documents are as in standard Odoo.

DATA
No new models. Custom fields: x_sales_employee_id, x_delivered_partial; warehouse letterhead x_dm_letterhead_so / _do / _inv / _rinv / _int / _po / _bill / _rbill (+ marker _change), warehouse letterhead
logo x_dm_logo_<document>_source and x_dm_logo_<document> (8 documents, since 3.48); warehouse footer
x_dm_footer_<document> (8 documents, since 3.76); bold letterhead and footer x_dm_letterhead_<document>_bold_first / _bold_other and
x_dm_footer_<document>_bold (8 documents, since 3.77); company settings
x_dm_do_printout_draft, x_dm_do_column, x_dm_dmpos_address (3.60); the rest is computed without being stored (e.g. the printed discount
column x_dm_column_discount, 3.74; the rule toggles
x_dm_rule_* since 3.56 and the automatic return fields since 3.71 belong to dm_restriction_rules). What is no longer used is removed on import (data/remove_old.xml):
the Swap Return tick x_retur_swap (3.42), the Silhouette logo choice (3.50), the old asset lock_duplicate.js (3.56).
Uninstalling the module also deletes all fields and their contents.
""",
    'depends': ['account', 'stock', 'sale', 'sale_stock', 'purchase', 'hr', 'base_automation'],
    'data': [
        'data/paperformat.xml',
        'data/sales_employee_fields.xml',
        'views/sales_employee_views.xml',
        'data/delivered_partial_fields.xml',
        'data/delivered_partial_automatic.xml',
        'views/delivered_partial_views.xml',
        'data/configuration_do.xml',
        'views/configuration_do_views.xml',
        'data/letterhead_warehouse.xml',
        # after letterhead_warehouse.xml (letterhead text) and before its views (logo fields and logo Apply buttons)
        'data/logo_letterhead.xml',
        # before the letterhead view (footer fields on the same form) and the print views that read them
        'data/footer_warehouse.xml',
        # after the letterhead and footer (their bold fields) and before the form and print views that read them
        'data/bold_warehouse.xml',
        'views/letterhead_warehouse_views.xml',
        # after letterhead_warehouse_views.xml: its setting is in the Document Letterhead block
        'data/address_dmpos.xml',
        'views/address_dmpos_views.xml',
        # before the print views that use it (discount column x_dm_column_discount)
        'data/column_discount_fields.xml',
        'views/report_style.xml',
        'views/dotmatrix_invoice.xml',
        'views/dotmatrix_dispatch_slip.xml',
        'views/dotmatrix_quotation.xml',
        'views/report_purchase.xml',
        'views/dotmatrix_purchase.xml',
        'views/dotmatrix_button.xml',
        # old data removed after all views use the new one
        'data/remove_old.xml',
        # last: the Print DO rows in the Extra Rules dialog if dm_restriction_rules is installed (the fields above already exist)
        'data/rule_extra_printout.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'dm_invoice_do_format/static/src/translations/translations.js',
            'dm_invoice_do_format/static/src/dmpos.js',
            'dm_invoice_do_format/static/src/dotmatrix/render.js',
            'dm_invoice_do_format/static/src/dotmatrix/logo_style.js',
            'dm_invoice_do_format/static/src/dotmatrix/action.js',
            'dm_invoice_do_format/static/src/printout_pdf.js',
            'dm_invoice_do_format/static/src/logo_letterhead/logo_letterhead.js',
            'dm_invoice_do_format/static/src/logo_letterhead/logo_letterhead.xml',
            'dm_invoice_do_format/static/src/logo_letterhead/logo_letterhead.scss',
        ],
    },
    'author': 'denyz427',
    'license': 'OPL-1',
    'support': 'denyz427support@gmail.com',
    'installable': True,
}
