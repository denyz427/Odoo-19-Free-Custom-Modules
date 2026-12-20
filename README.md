# Odoo 19 Free Modules

Four free modules for **Odoo 19** by **denyz427**: sharp POS receipts and invoices on dot-matrix printers, a seal
that catches missing or changed POS sales, and an easier way to pick product packagings. They are also listed, free,
on the **Odoo Apps store**.

All of them are **importable data modules**: they contain no Python code (only XML, CSV, JavaScript and SCSS; their
server logic is stored as Odoo server actions and automation rules). That is why they also run on **Odoo Online**
(SaaS), where custom Python modules are not allowed, as well as on Odoo.sh and self-hosted Odoo.

> **Test first.** Install and try a module on a **duplicate or test database** before using it on real data. Each
> module's chapter in [`docs/content/en/`](docs/content/en/) lists what the module adds and what an uninstall deletes.

The same author also publishes:

| Repository | What it holds |
|---|---|
| *DmPOS* (public) | A free Windows app that lets Odoo print to receipt, dot-matrix and laser printers on each PC that prints. Two modules here print through it |
| *Odoo 19 Paid Modules* | Twenty-one paid modules, sold on the Odoo Apps store (access control, restriction rules, discounts, reports per brand and more) |
| *Odoo 19 Test Database Tools* | Two free modules for **test databases only**: shrink and anonymize a copy, reset every password |

---

## Contents

- [Repository layout](#repository-layout)
- [The modules](#the-modules)
- [The problem each module solves](#the-problem-each-module-solves)
- [Requirements](#requirements)
- [Installing, updating and uninstalling](#installing-updating-and-uninstalling)
- [Printing through DmPOS](#printing-through-dmpos)
- [Modules that work together](#modules-that-work-together)
- [Language: English and Bahasa Indonesia](#language-english-and-bahasa-indonesia)
- [Documentation](#documentation)
- [Publishing on the Odoo Apps store](#publishing-on-the-odoo-apps-store)
- [License](#license)

---

## Repository layout

| Path | What it is |
|---|---|
| `dm_*/` | The 4 modules, one folder each. A folder is exactly what is zipped and imported. |
| `docs/content/en/` | The [overview](docs/content/en/overview.md) and one chapter per module: what it does, step by step, what it adds to the database and what an uninstall removes |
| `docs/guides/` | The [user guide of POS Transaction Seal](docs/guides/dm_transaction_seal_guide.md) |
| `docs/diagrams/` | Sources of the diagrams in the chapters |
| `docs/tools/` | Scripts that draw the diagrams, the store pictures and the guide page, and build a Word file of the chapters |
| `LICENSE`, `COPYRIGHT` | The licence (OPL-1) and the copyright notice |

---

## The modules

| Name in Apps | Folder | What it does | Needs DmPOS |
|---|---|---|---|
| POS Receipt Layout | `dm_receipt` | A classic POS receipt layout set up in Odoo Settings with a live preview; text mode for dot-matrix receipt printers, and a large invoice-style receipt | For text mode and the large receipt |
| Dot Matrix Invoice Print | `dm_invoice_do_format` | Layouts for quotations, invoices, delivery slips, vendor bills and purchase orders: sales documents as PDF on continuous-form paper (9.5 × 5.5 inch), purchase documents as A4 PDF, and all of them as dot-matrix text, with a letterhead per warehouse | For dot-matrix printing and direct laser printing |
| POS Transaction Seal | `dm_transaction_seal` | Seals every POS sale when it is paid and lists sales that never reached the server or were changed on the way, plus missing numbers per device. It never blocks a sale. Needs no other module | No |
| Packaging Search More | `dm_packaging_search_more` | For products with more than 5 packagings, the Unit field opens a search window instead of a long drop-down | No |

A short, plain-language summary of each module is in the [overview](docs/content/en/overview.md).

---

## The problem each module solves

Each module closes a gap in standard Odoo 19 (checked in the Odoo 19.0 source code). Its description page on the
store (`static/description/index.html`) explains the problem under *The problem it solves*.

| Module | The problem in standard Odoo 19 |
|---|---|
| `dm_receipt` | The POS receipt is a picture made for thermal printers: impact dot-matrix receipt printers print it slowly and coarsely, and only its header and footer can be changed without a developer. |
| `dm_invoice_do_format` | Odoo's layouts are made for A4 or Letter paper. On a dot-matrix printer with continuous-form paper a PDF prints as a slow, blurry picture, through the print dialog every time. |
| `dm_transaction_seal` | A POS sale that never reaches the server, or is changed on the way, goes unnoticed: Odoo has nothing to compare it with. |
| `dm_packaging_search_more` | Products with many packagings give a long Unit drop-down on every document line, where the right packaging is easy to miss. |

---

## Requirements

| | |
|---|---|
| Odoo version | **19.0**, on Odoo Online, Odoo.sh or self-hosted |
| Edition | **Community or Enterprise** |
| Other custom modules | None. All four work on their own. `dm_transaction_seal` does more when the paid module **POS Smart Search & Backup** (`dm_pos_ext`) is installed as well, imported before or after (see [Modules that work together](#modules-that-work-together)) |
| Printing | `dm_receipt` and `dm_invoice_do_format` print through the free Windows app **DmPOS** for text mode, dot matrix and direct printing (see [Printing through DmPOS](#printing-through-dmpos)). Their PDF layouts need no app |
| Self-hosted Odoo | The **Base Import Module** app (`base_import_module`, part of Community) and developer mode |

**How they were tested.** They have been used in daily work on Odoo 19 Online (Enterprise). They were also
imported, re-imported, upgraded and uninstalled in an Odoo 19.0 Community test database, and their store
screenshots were taken there, each with only that module installed (plus `dm_pos_ext` for the seal).

---

## Installing, updating and uninstalling

1. **Zip the module folder.** The zip must contain the folder itself (for example `dm_receipt/__manifest__.py`
   inside the zip). In PowerShell, from this repository's folder:

   ```powershell
   Compress-Archive -Path dm_receipt -DestinationPath dm_receipt.zip
   ```

   A module downloaded from the Odoo Apps store already is such a zip.

2. **Turn on developer mode** in Odoo: Settings > Developer Tools > *Activate the developer mode*.
3. Go to **Apps > Import Module**, choose the zip and press **Import**. If you use `dm_transaction_seal` together
   with `dm_pos_ext`, the order of import does not matter; reload the POS page after importing either one.
4. **Update:** import the new zip the same way. Before importing on a database people are working in, read the
   module's chapter: an update that changes database columns is best imported when nobody is working.
5. **Uninstall:** Apps > the module > *Uninstall*. An uninstall deletes the data stored in the module's own fields
   and models; the module's chapter says exactly what is removed.

---

## Printing through DmPOS

A browser cannot talk to most local printers. **DmPOS - Odoo Printer Bridge** is a free Windows app on
each PC that prints (the cashier's PC for POS receipts, and any PC that prints invoices, delivery slips or other
documents). It receives print jobs from Odoo over a local HTTPS connection and sends them to the printers (COM
port, USB, network or Windows printer). It acts as an Epson ePOS printer, so Odoo's standard Point of Sale prints
its own receipt through it even with no module installed. Its source code and user guides are in the
repository *DmPOS*; the installer is on its [Releases page](https://github.com/denyz427/Odoo-Printer-Bridge-DmPOS/releases/latest).

| Module | What it prints through DmPOS |
|---|---|
| none (standard Odoo Point of Sale) | Odoo's own receipt, as a picture; DmPOS also opens the cash drawer |
| `dm_receipt` | POS receipts in text mode or as a picture, and the large receipt on a dot-matrix printer |
| `dm_invoice_do_format` | Dot-matrix documents (invoices, delivery slips, quotations, purchase orders) and purchase PDFs on a laser printer, without the print dialog |

**Use the current DmPOS** with these modules: the modules send data that DmPOS reads by name.

**Connecting Odoo to DmPOS:**

- **POS receipts** (standard Odoo or `dm_receipt`): Settings > Point of Sale > *Connected Devices*: tick
  **ePos Printer** and enter `127.0.0.1` (add the port if DmPOS uses another one, for example `127.0.0.1:8443`).
- **Dot matrix and PDF** (`dm_invoice_do_format`): Settings > Sales > *DmPOS Address*, default `https://127.0.0.1`.
- **In DmPOS itself**, replace the placeholder Odoo addresses with your own (tab *Odoo & Security*): it only
  accepts requests from the addresses you allow.

---

## Modules that work together

These modules work with paid modules of the same author (repository *Odoo 19 Paid Modules*, sold on the Odoo Apps
store):

- `dm_transaction_seal` works on its own. With POS Smart Search & Backup (`dm_pos_ext`) installed as well, it
  also puts the seal into that module's backup file of each sale, lets a lost sale be sent again from its file
  only when the file is sealed and unchanged, holds changed or unsealed files under *Needs Review*, keeps each
  device's last number in the backup folder, and logs a POS opened in a browser that is not allowed. Without
  `dm_pos_ext`, records not sent yet exist only in the browser: if all of the browser's data for the site is
  deleted before they are sent, those sales cannot be restored and are not listed as a number gap.
- `dm_invoice_do_format` prints the stacked discount labels of Global & Fixed Discounts (`dm_discount`, such as
  10+2) when that module is installed, and Odoo's own discount percentage when it is not. With Lock Confirmed Documents
  (`dm_restriction_rules`) it adds three print rows to that module's rules dialog. Either can be installed or
  removed at any time.
- `dm_receipt` prints the stacked discounts of `dm_pos_ext` when that module is installed.

---

## Language: English and Bahasa Indonesia

The modules are written in English. A user whose language is Indonesian sees their texts in Bahasa Indonesia; every
other user sees English.

**Any country, any currency.** Nothing in the modules is tied to one country. Money is shown with the symbol and
the decimals of its currency (the document's currency; in the Point of Sale the POS currency), numbers and dates in
the format of the user's language, and amounts in words in English, or in Indonesian for Indonesian users.

| What | How it switches |
|---|---|
| Field labels and help texts, selection options, menus, actions, access groups, fixed texts of views and printed report templates | Odoo's own translation loading: each module carries `i18n/id.po`, loaded when the module is imported and when the language is activated |
| Texts drawn by JavaScript: Point of Sale screens, dialogs, notifications, receipts and printed pages | The JavaScript uses `_t(...)`. Odoo 19 does not send the browser the JavaScript translations of imported modules, so each module with such texts has a small loader (`static/src/translations/translations.js`) that asks for them when the screen starts. Only users whose language is Indonesian make that request |
| Errors, notifications and other messages of server actions; texts that the print templates of `dm_invoice_do_format` build in code (titles such as SALES INVOICE, totals, payment and bank lines) | The code picks the Indonesian text when the language starts with `id`: for server actions and dot-matrix pages the language of the user, for a PDF the language of the document (English when Odoo prints it without one). Odoo's translation system does not reach this code |

- To use it, activate Indonesian in Odoo (Settings > Languages) and choose it in the user's preferences.
- The default texts of the receipt layouts of `dm_receipt` follow the same rule, for example the column titles of the
  small receipt: ID, Name, Qty, Price @, Total, and KD_BRG, NM_BRG, KTS, HARGA @, JUMLAH for Indonesian users. A
  text changed in its settings prints as typed for every language.
- A few words printed by `dm_invoice_do_format`, such as the signature labels, are English in every language (its
  chapter lists them).
- Texts the modules store while running are written once, in the language of the user whose action writes them, and
  are not translated afterwards: the record names, summaries, differences and gap names of `dm_transaction_seal` (for
  differences found by its scheduled check: the language of the user whose POS made the record), and the default
  invoice footer that `dm_invoice_do_format` sets at its first import.
- DmPOS is in English only.

---

## Documentation

| Document | For whom |
|---|---|
| [Overview](docs/content/en/overview.md) | Everyone: every module in a few plain sentences |
| [Module chapters](docs/content/en/) | Administrators and developers: what each module does step by step, what it adds and what an uninstall removes |
| [POS Transaction Seal: user guide](docs/guides/dm_transaction_seal_guide.md) | Shop managers and administrators who review the seal's findings |
| DmPOS user guide | In the repository *DmPOS* (`docs/`) |

The seal's user guide is also inside the module as an HTML page, so the store's description page can link to it.

To rebuild the generated files:

| Command | What it does | Needs |
|---|---|---|
| `bash docs/tools/render_diagrams.sh` | Draws new or changed diagrams from `docs/diagrams/*.dot` into `docs/content/en/img/` | [Graphviz](https://graphviz.org/) |
| `node docs/tools/build_docx.js en docs/content/en <file>.docx` | Builds a Word file of the overview and all chapters | Node.js and the `docx` package |
| `python docs/tools/build_store_guides.py` | Copies the seal's guide into the module as an HTML page | Python package `markdown` |
| `python docs/tools/store_images.py covers` | Redraws every module's store cover (`icons` instead of `covers` also redraws the icons) | Python package `playwright` and Microsoft Edge |

---

## Publishing on the Odoo Apps store

Every module folder already holds what the store reads:

| What the store shows | Where it comes from |
|---|---|
| Name (25 characters at most), summary, category, support address; no price, so the store lists it as free | `__manifest__.py` |
| Icon and cover picture | `static/description/icon.png` and `cover.png` |
| Description page with screenshots (and, for the seal, a link to its guide) | `static/description/index.html`, `screenshot_*.png` and `guide.html` |

- **Repository:** register this repository in your vendor account on apps.odoo.com with the branch, for example
  `ssh://git@github.com/<owner>/<repository>.git#19.0`.
- **Branches:** the store reads the branch named after the Odoo version, so this repository's branch is **`19.0`**.
  For a later Odoo version, add a branch with that version's name (for example `20.0`) next to it.
- **Changes later:** push to the same branch; the store reads it again and updates the listing. Raise a module's
  `version` whenever its code changes. Never rename a module folder: the store would treat it as a new app.
- **Check before pushing:** an error in one manifest can unpublish every module of the repository.
- **Pictures:** the icon is a white pictogram on the colour of the module's area; the cover shows a short headline
  and two to four points, written in `COVER_TEXT` of `docs/tools/store_images.py`. Screenshots show real screens,
  taken in an Odoo 19.0 Community test database with Odoo's demo data.
- **Support address:** `denyz427support@gmail.com`, in every manifest.

---

## License

The modules are free of charge, but they are **not open source**. They are under the **Odoo Proprietary License
v1.0 (OPL-1)**: see [`LICENSE`](LICENSE) and [`COPYRIGHT`](COPYRIGHT). In short, you may use and change them for
your own Odoo databases; you may not publish, share, sublicense or sell them, changed or not. This summary is not
the licence: the `LICENSE` file is what counts. Every module's `__manifest__.py` says `OPL-1`.

Author: denyz427 · Support: denyz427support@gmail.com
