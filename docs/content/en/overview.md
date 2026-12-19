#! Overview: What Each Module Does

This chapter explains every free module and the DmPOS app in a few plain sentences: what it is for, who notices it in daily work, and what it needs. It contains no technical details. The full description for rebuilding each one is in the chapter with the same number.

> Words used in this document: **POS** = Point of Sale, the cashier screen. **Backend** = the normal Odoo screens (Sales, Purchase, Inventory, Accounting, Settings). **SO** = Sales Order, **PO** = Purchase Order, **DO** = Delivery Order. **Chatter** = the area under a record for messages, notes and its change history. **Importing a module** = uploading its zip file in Apps > Import Module.

> The same author's paid modules are sold on the Odoo Apps store and documented in their own repository; two of them are named here because a free module works with them: POS Smart Search & Backup (`dm_pos_ext`) and Global & Fixed Discounts (`dm_discount`).

## Chapter 1 — Choose Packaging through "Search More..." (`dm_packaging_search_more`)
- **What it does:** when a product has more than 5 packagings (for example "Box of 12"), clicking the Unit field on a document line opens a search window instead of a long drop-down list. Products with 5 packagings or fewer keep the normal list.
- **Who notices it:** everybody who types lines on sales, purchase and other documents.

## Chapter 2 — Transaction Seal for the POS (`dm_transaction_seal`)
- **What it does:** makes sure POS sales cannot disappear or be changed without anybody noticing. Every paid sale is "sealed" by the cashier's browser; the Odoo server compares each seal with the order it receives and lists anything missing or different under Point of Sale > Transaction Seal.
- **Good to know:** it never stops or delays a sale, online or offline. An administrator can insert a replacement order for a lost sale. It needs no other module of this author. With the paid module POS Smart Search & Backup (`dm_pos_ext`) installed as well, imported before or after, it also seals that app's backup files, holds changed backup files for review, keeps each device's last number in the backup folder and logs a POS opened in a browser that is not allowed. Without it, sales whose records were not sent yet are lost without a number gap if the browser's data is deleted.

## Chapter 3 — POS Receipt Layout (`dm_receipt`)
- **What it does:** prints POS receipts in a classic business style (letterhead, item table, payment details); every part of the layout is set in Settings with a live preview:
  - the small receipt on the receipt printer (Epson TM-U220B), in sharp and fast text mode or in image mode; if text mode fails, the image is printed automatically;
  - for chosen POS, a large receipt in invoice format on the dot-matrix printer (Epson LX-310, 9.5 × 5.5 inch paper); if it fails, the small receipt is printed instead.
- **Good to know:** text mode and the large receipt need the DmPOS app (see the end of this overview) on the cashier PC.

## Chapter 4 — Print Layouts for Sales, Delivery and Purchase Documents — PDF and Dot Matrix (`dm_invoice_do_format`)
- **What it does:**
  - compact PDF layouts for quotations / SO, invoices / credit notes and DO on continuous paper of 9.5 × 5.5 inch;
  - direct, sharp and fast printing of these documents on the dot-matrix printer;
  - A4 layouts for PO / RFQ and vendor bills, printed on a laser printer with one click;
  - letterhead, logo and footer per warehouse and per document type;
  - the fields **Sales (Employee)** (the salesperson employee shown on the print) and **Partially delivered?** (partly delivered: the DO then prints ordered, delivered and remaining quantities), plus DO print settings.
- **Good to know:** with the paid module Global & Fixed Discounts (`dm_discount`) installed it prints the stacked discount labels (such as 10+2); without it, Odoo's own discount percentage. Direct printing needs the DmPOS app (see the end of this overview).

## DmPOS Desktop App: the Printer Bridge between Odoo and the PC's Printers (separate repository)
- **What it is:** a Windows program on each PC that prints from Odoo (a cashier PC or an office PC), not an Odoo module. A web page cannot send data to a printer port by itself, so DmPOS acts as an Epson network receipt printer on the PC itself, receives the print jobs from Odoo in the browser, and sends them to the real printers (COM port, USB, network or Windows printer).
- **What it prints:**
  - POS receipts, and it opens the cash drawer;
  - text-mode receipts and large POS receipts (Chapter 3);
  - invoices, delivery slips, quotations, sales orders and purchase documents on the dot-matrix printer, and PDF purchase documents on a laser printer without the print dialog (Chapter 4);
  - payment-detail slips from the POS (the paid module `dm_sales_report_per_brand`).
- **Good to know:** DmPOS never decides how a document looks; all layouts are made in Odoo. Its source code and guides are kept in their own repository, *DmPOS*; this documentation has no chapter for it.
