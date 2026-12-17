# Transaction Seal for the POS (`dm_transaction_seal`)

| Item | Value |
|---|---|
| Technical name | `dm_transaction_seal` |
| Title shown in Apps | POS Transaction Seal |
| Version | 1.2.0 |
| Depends on | `point_of_sale`, `base_automation`, `dm_pos_ext` (import it first). Needs dm_pos_ext 1.11.1 or later: recording the seals of backup files before they are deleted uses the `beforeDelete` hook of its order backup. With an older dm_pos_ext that one part does nothing. |
| Type | Mixed: XML (4 custom models, order fields, access rights and company rules, server rules, scheduled action, views, menus) + POS JavaScript (seal and "insert order") |
| Author / License | denyz427 / Odoo Proprietary License v1.0 (OPL-1), file `LICENSE` |
| User guide in the repository | `docs/guides/dm_transaction_seal_guide.md` (for users) |

## Purpose
Make sure **POS sales cannot disappear or be changed silently**. Every sale is "sealed" when it is paid; the Odoo server compares each seal with the order it receives and shows anything missing or different under **Point of Sale > Transaction Seal**. It **never holds a sale**: cashiers keep selling normally, online or offline. An Administrator can also **insert a replacement order** for a lost transaction at a chosen date/time. Every record has a company (the company of its POS); each company sees only the rows of its own POS.

![Figure: what happens to every sale|85](img/seal_flow.png)

## 1. In the POS: the seal of every sale
- **Device** = one browser profile on one POS. At first use the browser creates a random device ID (`crypto.randomUUID()`) and an **ECDSA P-256 key pair** whose private key is **non-extractable** (the browser signs with it but never reveals it, not even to the POS code). The device is registered on the server with its public key (event "New key"). Each device numbers its records **1, 2, 3 … without gaps** (not the receipt number). If the browser data is deleted, the browser becomes a new device (new key, numbering from 1 again). If the Seal storage is wiped while the POS is open, the next sale or upload loads the device again or makes a new one. Such a new device remembers the ID of the device the page had before (`lockOld`, see "Replaces an old device"). A new device made when the POS starts remembers the device of the localStorage mark instead, when that mark is still there (only the Seal storage was wiped).
- **Registered again:** when the server no longer knows a device (module reinstalled, database replaced) and its first "New key" record has already left the browser, the POS creates the device row again with **Baseline Number** = the highest number that already left the browser (just below the oldest sale record still waiting, otherwise the last number used). It also queues a "New key" record named "Registered again (server data lost)" with its public key again (info: `reason`, `number_base`). Numbers up to the baseline are not counted as a gap.
- **At payment** (sale, refund, inserted order) a record is made: device ID, POS, number, kind, order uuid, receipt number, PC time, total, cashier, browser, Odoo device code, a readable summary, the whole order data (as `sync_from_ui` takes it; lines and payments already synced are added as new ones with their uuid) and its **SHA-256 hash**. The signature covers `seal1|device|POS|number|kind|uuid|receipt|PC time|total|hash`.
- Records are stored in the browser (IndexedDB) and inside the **backup file** of `dm_pos_ext` (the seal is added through its `prepareBackup` hook), then uploaded **separately from the order**, in batches of 100, every minute. Each queue row carries the ID of its device; the upload stops at the first row of another device (it is never sent under this device's row). A sale's record waits up to **10 minutes** for its order to be uploaded first so it can be compared at once. Seals of uploaded sales are kept 2 days (for rebuilt backups).
- **Heartbeat** every minute while online: last number used, records not yet sent, Odoo device code, browser, PC time.
- **Events** recorded (information, not alarms): "New key" (new key), "Replaces an old device" (a new device found the journal of the device it replaces in the backup folder and reports its last number; that is the known previous device (`lockOld`) when there is one, otherwise the earlier devices of this POS in the same browser), "Data reload" (POS storage was reset; Reload Data of one POS keeps the localStorage marks of the other POS of the browser), "Offline period" (offline ≥ 2 minutes: from/to and number of sales; network checked every 5 s; the period ends only when the server answers, not when the POS only shows online), "Odoo device code changed", "Opened in a browser that is not allowed" (browser lock of `dm_pos_ext`: checked at start and after every cashier login, at most once a day per POS and per cashier right, with the cashier's name).
- **Journal file** `<backup folder>/<database>/_seal_<device id>.json` (format `dm_transaction_seal.journal/1`) keeps the last number used by the device — do not delete it.
- Every step catches its own errors: nothing can stop a sale.

## 2. Restoring backup files (decision through `restoreDecisions` of dm_pos_ext)
A backup file whose order the server lacks is re-sent only if: the seal exists and is intact, the order content equals what was signed, the signature matches a device key known to the server, and it equals the server's record (if any). Otherwise it is **held** (not restored) and reported as **Needs Review** with one of the reasons: "File without a seal", "The order contents in the file were changed after payment", "The seal in the file was changed", "The seal signature does not match", "The seal in the file is not for this transaction", "The file contents differ from the record made at payment on the server", "The device that made the file is unknown to the server". The cashier sees "held for review by the Administrator". An intact file from an old (deleted) browser is also sent as a record of that old device, so its number gap closes by itself (once per device and number: copies of one file make one record). The server check and what is made from it run under one browser lock, so two POS pages on one backup folder report a file once. Files rejected by an Administrator are deleted from the folder at the next restore.

**Before backup files are deleted** (their sale is complete on the server), the seal of a file made by another device whose record never reached the server is recorded first, the same way. This uses the `beforeDelete` hook of the dm_pos_ext order backup (dm_pos_ext 1.11.1 or later; with an older dm_pos_ext this part does nothing). The hook cannot stop the deletion: if recording fails, the error is only logged and the files are deleted all the same.

## 3. On the server
**Rule "process new record"** (on creation of a record; the result fields sent by the POS are cleared first). Before it works on a device's numbers it writes the device's "Last Processed by Server", so two uploads for one device wait for each other:
- Event records get status **Information**. A "resume" record names the old device and the last number in its journal. It is used when that number is higher than the old device's last reported number, or when the old device still has unsent records. If the old device was last online after the new device appeared, the old device's numbers are left as they are and Differences says `Not processed: old device <device> was still online after this device appeared (last <time> UTC), so it is not treated as replaced.` Otherwise the old device's last number becomes the higher of the journal number and its reported number, its unsent records become 0, and a gap at the end is opened for missing numbers (source "Journal in the backup folder" only when the journal number is higher than the reported number).
- A sale record whose number already exists for the device: when an identical copy (same hash and uuid) arrived earlier → **Sent twice (identical)** (`double`, full copy dropped; the first copy counts); otherwise, when another record with that number has different contents → **Same number, different contents** (`conflict`).
- Otherwise status **Order not on the server yet** (`waiting`) and the comparison runs. If the number falls inside an open gap, the gap shrinks, splits or becomes **Filled** (who and when are written). If numbers before it are missing, a gap is created (source **A later number has arrived**, time range = previous record's time to this one). Numbers up to the device's Baseline Number are never counted as missing.

**Comparison** (also when an order becomes paid/done/invoiced, and by the scheduled action **every 10 minutes** for waiting records): if the order with that uuid is paid on the server → compare total (currency rounding; when the POS uses cash rounding for all payment methods, a server total equal to the cash-rounded record total is not a difference), lines (product, qty, price, discount, as multisets) and payments per method (change lines are left out on both sides). Equal → **Matches** (the full order copy is deleted to save space). Different → **Differs from the order on the server** with lines like `Total: x in the record, y on the server`, `Line 2 x <product> @ 15000 discount 10%: 1 times in the record, 0 times on the server`, `Payment Tunai: …`; if a newer record exists for the same order (payment retried after a refusal) this is mentioned.

**Heartbeat rule** updates "Last Online (Server Clock)" and "Last Processed by Server" and, when the POS reports a last number higher than what arrived (and higher than the Baseline Number) with nothing pending, creates a gap with source **POS report (last number)**.

**Gap status rule:** "Filled" is allowed only when all numbers really arrived or the gap is linked to a **paid inserted order made for this gap**; "Explained" requires an explanation text; every status change records who and when. A user without Role = Administrator (for example a Point of Sale / Administrator) may only change a gap's status to Open or Explained and write the explanation; such a user cannot change the status of a Filled gap.

**Server writes:** the server's own writes to gaps and Needs Review entries (rules and buttons) are made as `base.user_root`, so the guards can tell them from a user's change. They write who and when themselves.

## 4. Menus (Point of Sale > Transaction Seal; Settings group and POS Administrator)
| Menu | Content / actions |
|---|---|
| Needs Review | Held backup files (default filter: new). Buttons: **Create Order from Original Version** and **Create Order from File Version** (Settings/Administrator only), **Reject** (Administrator and POS Administrator; it also closes other open entries for the same order). Decisions record who/when and cannot be reopened by a POS Administrator, who can only reject. |
| Number Gaps | Missing numbers per device: from–to, count, time range, source, status **Open / Filled / Explained** (default filter: open). |
| Orders Not Received | Sale records still waiting for their order. Administrator button **Create Order from This Record** creates the order at its original date, or completes its draft on the server (needs an open POS session). |
| Differences | Records "different" or "conflict". |
| Transaction Records | All records. |
| Devices | Every browser per POS: name, browser, Odoo device code, last number, unsent records, Baseline Number (column hidden by default; in the form only when set), last online, first seen. Filter **Idle, with unsent records**. |

## 5. "Insert Order" (insert a replacement order) — Administrator only
- In the POS menu **☰ > Insert Order**, visible only to users with Role = Administrator, only online. With employee login (`pos_hr`) the employee logged in at the POS must be that user's own employee. Dialog fields: **date and time** (required, in the past), **receipt number** (optional = next number; if given: must belong to this POS and be unused, and must not be of a later year. For the 7-digit numbers of `dm_pos_receipt_number` (month × 100000 + count): not of a later month, and in the current month not higher than the newest count this POS gave out this month, on any device (its newest orders on the server, not inserted ones, and the orders in this browser). Any unused number of an earlier month is allowed. The number originally drawn is handed to the next sale), **cashier** (when employee login is on), **gap to fill** (an open gap of this POS), **reason**.
- The cashier then adds products and pays as usual; an orange label "Inserted order …" is shown (only to users with Role = Administrator). The receipt shows the chosen date, number and cashier (`dm_receipt` also uses the chosen date as print date).
- A pending inserted order is never reused by Odoo for the next sale or for a refund: a new order is started instead. If a user without Role = Administrator pays it, it becomes a normal sale (also for the seal and the receipt) with a receipt number of its own; the chosen missing number stays free.
- Server rule **"inserted orders only by the Administrator"** on `pos.order` (on creation and on changes of the date, the state or the insertion fields; the checks below run when the order is created or its date or insertion fields change, not when only its state changes): an order carrying insertion data from a non-Administrator is refused (`Only users with the Administrator Role can insert orders or change their data.`); with employee login, the employee logged in at the POS must have a user with Role = Administrator; date required and not in the future (5 minutes tolerance); the gap must belong to the same POS; the receipt number must not be used by another order of the POS that is not cancelled; `date_order` is set to the chosen date; "Inserted by/on" stamped by the server; a chatter note records who, date (UTC) and reason.
- **The gap is filled only once the order is paid.** It takes one number of the gap: a gap of several numbers is split, the first number becomes its own gap, which is set to Filled with this order. If the gap is no longer open at payment, the order does not fill it. When the order is cancelled, its filled gap is opened again. Each step is noted in the chatter.
- When a normal order arrives later with the same receipt number as an inserted order of the same POS (the lost original), both orders get a chatter warning.
- The order goes into the **currently open session** (stock and money are counted there; put cash into the drawer at once).

## 6. Data model
| Model | Fields (label) |
|---|---|
| `x_dm_seal_device` POS Seal Device | `x_name` Name, `x_lock` Device ID, `x_config_id` POS, `x_browser`, `x_code_odoo` Odoo Device Code, `x_number_reporting` Last Number (POS Report), `x_pending_sent` Unsent Records, `x_number_base` Baseline Number, `x_heartbeat_pc` Last Heartbeat (PC Clock), `x_last_online` Last Online (Server Clock), `x_last_memo` Last Processed by Server, `x_company_id` Company |
| `x_dm_seal_memo` Transaction Seal Record | `x_name`, `x_device_id`, `x_kind` (sell, refund, insertion, start, resume, reset, offline, code_odoo, browser), `x_number`, `x_order_uuid`, `x_ticket`, `x_config_id`, `x_cashier`, `x_browser`, `x_code_odoo`, `x_time_pc`, `x_time_done`, `x_total`, `x_summary`, `x_data` (full order data), `x_hash` (SHA-256), `x_mark_hand`, `x_lock_public`, `x_info`, `x_order_id`, `x_status` (waiting, match, different, double, conflict, info), `x_difference`, `x_company_id` Company |
| `x_dm_seal_gap` Seal Number Gap | `x_name`, `x_device_id`, `x_config_id`, `x_since`, `x_until`, `x_amount`, `x_time_since`, `x_time_until`, `x_source` (sequence, edge, journal), `x_status` (open, populated, explained), `x_memo` Explanation, `x_order_id`, `x_decided_by`, `x_decided_at`, `x_company_id` Company |
| `x_dm_seal_check` Needs Review (Seal) | `x_name`, `x_device_id`, `x_config_id`, `x_order_uuid`, `x_ticket`, `x_reason`, `x_data_file`, `x_memo_id`, `x_status` (new, original, file, found, reject), `x_decided_by`, `x_decided_at`, `x_order_id`, `x_company_id` Company |
| `pos.order` (new fields) | `x_dm_insertion` Inserted Order, `x_dm_insert_date`, `x_dm_insert_reason`, `x_dm_insert_gap_id`, `x_dm_insert_by`, `x_dm_insert_at` |

## 7. Access rights (created at import by a server action, works on 19.0 to saas-19.x)
| Model | POS User (cashier) | POS Administrator | Settings (Administrator) |
|---|---|---|---|
| Devices | create, read, write | create, read, write | read, write |
| Records | create, read | create, read | read |
| Gaps | — | read, write | read, write |
| Needs Review | create, read | create, read, write | read, write |

**Nobody can delete** records, gaps or "Needs Review" entries, not even the Administrator.

A POS Administrator without Role = Administrator may write on a gap only its status (Open or Explained) and its explanation, and on a Needs Review entry only the rejection. Server rules enforce this, also through the API (section 10).

**Company rules:** one rule per model, so each company sees only the rows of its own POS: domain `['|', ('x_company_id', '=', False), ('x_company_id', 'in', company_ids)]`, without a group (it applies to everyone). Name `<model>: POS company`, External ID `rule_<model>_company`. On 19.0 to saas-19.3 it is an `ir.rule`; on saas-19.4 and later an `ir.access` with operation `crud`. The server's own work runs as superuser and is not limited.

## 8. Limits
Not detected: sales never entered in the POS; changes to an order on the server after its record is "Matches"; forgery by someone who can open DevTools/console on the POS page (keep DevTools and extensions blocked on cashier PCs); if browser data **and** the whole backup folder are deleted while offline, only *that* it happened, when and on which device is known. Firefox and Safari cannot use the backup folder (sealing still works).

!> **Uninstalling deletes ALL records, gaps, "Needs Review" entries, the device list and the insertion marks on orders** (the orders themselves stay).

## 9. Field types and choices
The four models are custom models (`ir.model` records) with these descriptions: POS Seal Device "One browser (profile) on one POS that records transaction seals", Transaction Seal Record "Record of every paid transaction and POS event, made by the POS on the spot", Seal Number Gap "Transaction numbers missing on one POS device, logged by the server", Needs Review (Seal) "Backup files the POS did not restore because they did not pass the seal check".

| Model | Field | Type | Label |
|---|---|---|---|
| Devices | `x_name` / `x_lock` / `x_browser` / `x_code_odoo` | char | Name / Device ID / Browser / Odoo Device Code |
| Devices | `x_config_id` | many2one `pos.config` | POS |
| Devices | `x_number_reporting` / `x_pending_sent` | integer | Last Number (POS Report) / Unsent Records |
| Devices | `x_number_base` | integer | Baseline Number. Help: "Numbers up to this one were used before the server lost this device's data (module reinstalled or database replaced); they are not counted as a gap. Filled in by the POS when the device registers again." |
| Devices | `x_heartbeat_pc` / `x_last_online` | datetime | Last Heartbeat (PC Clock) / Last Online (Server Clock) |
| Devices | `x_last_memo` | datetime | Last Processed by Server. Written by the server whenever it works on the device's numbers (process new record, heartbeat), so two uploads for one device wait for each other. Never a trigger field of a rule. |
| Devices / Gap / Needs Review | `x_company_id` | many2one `res.company` | Company. Related `x_config_id.company_id`, stored, read-only, indexed, on delete set null. |
| Record | `x_company_id` | many2one `res.company` | Company. Computed and stored: the company of `x_config_id`, otherwise of the device's POS (depends `x_config_id.company_id, x_device_id.x_config_id.company_id`); read-only, indexed, on delete set null. |
| Record | `x_name` / `x_order_uuid` / `x_ticket` / `x_cashier` / `x_browser` / `x_code_odoo` / `x_hash` | char | Record / UUID Order / Receipt Number / Cashier / Browser / Odoo Device Code / Data Fingerprint (SHA-256) |
| Record | `x_device_id` / `x_config_id` / `x_order_id` | many2one | Device / POS / Order on Server |
| Record | `x_number` | integer | Number |
| Record | `x_time_pc` / `x_time_done` | datetime | Time (PC Clock) / Finished (PC Clock) |
| Record | `x_total` | float | Total |
| Record | `x_summary` / `x_data` / `x_mark_hand` / `x_lock_public` / `x_info` / `x_difference` | text | Summary / Full Order Data / Signature / Public Key / Info / Differences |
| Record | `x_kind` / `x_status` | selection | Kind / Status |
| Gap | `x_name` | char | Gap |
| Gap | `x_device_id` / `x_config_id` / `x_order_id` / `x_decided_by` | many2one | Device / POS / Filled with Order / Status Changed by (`res.users`) |
| Gap | `x_since` / `x_until` / `x_amount` | integer | From Number / To Number / Missing Count |
| Gap | `x_time_since` / `x_time_until` / `x_decided_at` | datetime | Between (Start) / Between (End) / Status Changed on |
| Gap | `x_source` / `x_status` | selection | Detected from / Status |
| Gap | `x_memo` | text | Explanation |
| Needs Review | `x_name` / `x_order_uuid` / `x_ticket` | char | Name / UUID Order / Receipt Number |
| Needs Review | `x_device_id` / `x_config_id` / `x_memo_id` / `x_decided_by` / `x_order_id` | many2one | Reported by Device / POS / Record at Payment / Decided by / Order |
| Needs Review | `x_reason` / `x_data_file` | text | Reason / Order Data in File |
| Needs Review | `x_status` | selection | Status |
| Needs Review | `x_decided_at` | datetime | Decided on |
| `pos.order` | `x_dm_insertion` | boolean | Inserted Order |
| `pos.order` | `x_dm_insert_date` / `x_dm_insert_at` | datetime | Insertion Date / Inserted on |
| `pos.order` | `x_dm_insert_reason` | text | Insertion Reason |
| `pos.order` | `x_dm_insert_gap_id` / `x_dm_insert_by` | many2one | Fills Gap (`x_dm_seal_gap`) / Inserted by (`res.users`) |

The six `pos.order` fields are not copied when an order is duplicated.

| Selection | Values (key = label) |
|---|---|
| Record `x_kind` | `sell` = Sale, `refund` = Refund, `insertion` = Inserted order (Administrator), `start` = New key, `resume` = Replaces an old device, `reset` = Data reload, `offline` = Offline period, `code_odoo` = Odoo device code changed, `browser` = Opened in a browser that is not allowed |
| Record `x_status` | `waiting` = Order not on the server yet, `match` = Matches, `different` = Differs from the order on the server, `double` = Sent twice (identical), `conflict` = Same number, different contents, `info` = Information |
| Gap `x_source` | `sequence` = A later number has arrived, `edge` = POS report (last number), `journal` = Journal in the backup folder |
| Gap `x_status` | `open` = Open, `populated` = Filled, `explained` = Explained |
| Needs Review `x_status` | `new` = To review, `original` = Order created from the original version, `file` = Order created from the file version, `found` = Order already on the server, `reject` = Rejected |

## 10. Server rules, scheduled action and buttons in detail
| Rule / action | Model, trigger | What it does |
|---|---|---|
| DM POS: seal, process new record | `x_dm_seal_memo`, on create | Section 3. |
| DM POS: seal, compare when the order is paid | `pos.order`, on create or write of `state`; before: not paid / done / invoiced; after: paid, done or invoiced | Runs the comparison for the records of kind Sale / Refund / Inserted order with status "Order not on the server yet" and the same order uuid. |
| DM POS: seal, device heartbeat | `x_dm_seal_device`, on create or write of `x_heartbeat_pc` | Writes the server time into Last Online (Server Clock) and Last Processed by Server. When Unsent Records is 0 and Last Number (POS Report) is above 0, runs "gap at the end of the numbers". |
| DM POS: seal, gap at the end of the numbers (server action) | `x_dm_seal_device` | top = the higher of the highest number of the device's sale records that are not "conflict" and the device's Baseline Number. When the reported number is higher: start = the higher of top and the highest "To Number" of the device's gaps above top, plus 1; creates a gap (as `base.user_root`) from start to the reported number, named `<device>: #<start>` or `<device>: #<start> to #<end>`, time range = creation time of the last record (or of the device) to now, source `edge`, status Open. |
| DM POS: seal, device baseline number | `x_dm_seal_device`, on create or write of `x_number_base` | A change after creation by a user without Role = Administrator is refused (message 14). A negative value is refused (message 15). |
| DM POS: seal, device company | `x_dm_seal_device`, on create or write of `x_company_id` | The company must be the company of the device's POS (message 16). |
| DM POS: seal, gap status | `x_dm_seal_gap`, on create or write of `x_status` or `x_order_id` | Filled with an order: the order must be an inserted order made for this gap (its "Fills Gap" is this gap), paid / done / invoiced, of the gap's POS (message 5). Filled without an order: From must not be above To and every number from From to To must exist among the device's sale records (not "double" / "conflict"), otherwise message 6. A change to Explained needs an Explanation (message 7). Every status change by a user (not by the server itself) writes Status Changed by / on. |
| DM POS: seal, Needs Review status | `x_dm_seal_check`, on create or write of `x_status` or `x_order_id` | Refused when not run by the rule as superuser (message 17). On create (by the POS): status forced to "To review", order and decider cleared, Record at Payment linked to the newest sale record (not "double" / "conflict") with the same order uuid; the link sent by the POS is ignored. On change: an entry already decided can be changed only by an Administrator (message 8); statuses original / file / found or linking an order need an Administrator (message 9); a status change by a user writes Decided by / on (the buttons write it themselves). |
| DM POS: seal, gap change by Point of Sale / Administrator | `x_dm_seal_gap`, on create or write (no trigger fields: every change) | For a change by a user without Role = Administrator (not by the server): only Status and Explanation may be written (message 18; a recomputed Company equal to the POS company is allowed); a Filled gap cannot change status (message 19); the status can only become Open or Explained (message 20); Explained needs an Explanation (message 7). |
| DM POS: seal, Needs Review change by Point of Sale / Administrator | `x_dm_seal_check`, on create or write (no trigger fields: every change) | For a change by a user without Role = Administrator (not by the server): only Status may be written, and only to Rejected (message 21; a recomputed Company equal to the POS company is allowed). |
| DM POS: seal, order from POS data (server action, Settings group) | `x_dm_seal_check`; run by the buttons below | Context `dm_seal_data` (JSON), `dm_seal_uuid`, `dm_seal_insertion`. The data must be JSON for the same uuid (message 12). Without `dm_seal_insertion`: keys that start with `x_dm_insert` are removed, and `date_order` too when the data marks an inserted order (data from a POS never makes an order an inserted order). Only what makes this one order passes: no `id` or parent link, only new lines and payments (a line or payment update with its uuid becomes a create that keeps the uuid) and their lots and custom attribute values, removal commands only for lines and payments of this order's own draft, many2many fields only as links to existing records, and `relations_uuid_mapping` only between records this data makes. Then `pos.order.sync_from_ui` as superuser: it creates the order, or completes and pays its draft on the server. The order must end paid / done / invoiced (message 22). |
| DM POS: seal, match waiting records (scheduled action) | `x_dm_seal_memo`, every **10 minutes** | Takes at most 5,000 sale records with status "Order not on the server yet" and an order uuid, finds which of those orders are paid / done / invoiced, and runs the comparison for them. |
| DM POS: inserted orders only by the Administrator | `pos.order`, on create or write of `date_order`, `state` or any of the six insertion fields | A normal order (no insertion value before or after): on creation with a receipt number, if an inserted order of the same POS that is not cancelled has the same receipt number, both get the chatter warning `Warning: receipt number <number> is also used by order <order> (<inserted order / normal order that arrived later>). The same sale may be recorded twice; check both.` Otherwise, when the order is created or its insertion fields or date change: Administrator only (message 1); with employee login on the POS, the employee in the context key `current_cashier_id` must have a user with Role = Administrator (message 25); an Administrator clearing the flag passes; date required (message 2) and not more than 5 minutes ahead of the server time (message 3); the gap must belong to the same POS (message 4); the receipt number must not be used by another order of the POS that is not cancelled (message 26); `date_order` = Insertion Date; on creation (or when empty) "Inserted by / on" = current user and server time, whatever the POS sent. Gap (as `base.user_root`): when the order is cancelled, the gaps it filled become Open again (note `Order cancelled: gap <gap> is open again.`); when it is paid / done / invoiced and its gap is open, a gap of several numbers is split (its first number becomes a new gap, the order's "Fills Gap" points to it) and that gap becomes Filled with this order (note `Fills gap: <gap>`); when the gap is no longer open, the link is cleared (note `Gap <gap> was no longer open when the order was paid; this order does not fill it.`). Chatter: at stamping `Inserted order by <user>. Order date: <date> (UTC). Reason: <reason or ->` plus `. <note>` when there is a note; otherwise the note alone. |
| DM POS: Transaction Seal access rights | runs at every import | Creates the access rights and the company rules of section 7 when missing: through `ir.access` when that model exists (saas-19.4 and later), otherwise `ir.model.access` and `ir.rule`; each gets an external ID of this module (noupdate), so uninstalling removes it. |

**Buttons and editing.** No screen of these models can create or delete records. Needs Review and Transaction Records cannot be edited at all. On a gap only the status (clickable status bar) and Explanation can be changed, both read-only once the gap is Filled. On a device only the name can be changed, in its form ("First Seen" = creation date). For users without Role = Administrator the server enforces the gap and Needs Review limits too, also through the API (rules "gap change" and "Needs Review change" above).
- Needs Review, while the status is "To review". Only a paid order counts as already on the server: a draft is completed, a cancelled one cannot be used again. The buttons write as `base.user_root` and stamp Decided by / on themselves:
  - **Create Order from Original Version** (Settings group), confirmation "The order is created from the record made at payment, with its original date, in the POS session that is open now. Continue?". If the order with that uuid is cancelled: message 23. If it is paid / done / invoiced: status "Order already on the server" and the order is linked. Otherwise the order data of the linked Record at Payment is needed (message 10); the order is created (or its draft completed) by "order from POS data"; status "Order created from the original version". Other open entries for the same order get status "Order already on the server" with the same order and decider.
  - **Create Order from File Version** (Settings group), confirmation "The order is created from the contents of the BACKUP FILE (which did not pass the check), with the date in the file, in the POS session that is open now. Continue?". Same, with Order Data in File (message 11); status "Order created from the file version".
  - **Reject** (Settings group or POS Administrator), confirmation "No order will be created from this entry. Continue?": status Rejected, with Decided by / on; other open entries for the same order are rejected with it.
- Transaction Records, for a sale record with status "Order not on the server yet": **Create Order from This Record** (Settings group), confirmation "This order never reached the server. Create it now from the record made at payment, with its original date, in the POS session that is open now?". Does nothing when the order is already paid / done / invoiced; a cancelled order is refused (message 24); needs the full order data (message 13); creates the order (or completes its draft) by "order from POS data". The record of an inserted order keeps the insertion fields (`dm_seal_insertion`). The comparison then runs when the order becomes paid.
- POS order form: tab **Insertion** after the tab "extra", visible only for inserted orders, all fields read-only.

**Menus and lists:** Point of Sale > **Transaction Seal** (sequence 95, groups Settings and POS Administrator): Needs Review (10, default filter "To review"; other filter "Decided", group by POS), Number Gaps (20, default filter "Open"; "Filled / explained", group by POS or device), Orders Not Received (30, sale records with status "Order not on the server yet"), Differences (40, status different or conflict), Transaction Records (50, filters "Transactions", "Events", "Order not received yet", "Different / conflict", group by POS, device, kind, status), Devices (60, search by name or POS; filter "Idle, with unsent records" = Unsent Records above 0 and Last Online more than 1 day ago; group by POS).

## 11. Messages
| No. | Message (shown as is) | When |
|---|---|---|
| 1 | `Only users with the Administrator Role can insert orders or change their data.` | A non-Administrator creates or changes an order that has insertion data. |
| 2 | `An inserted order must have a date.` | Inserted order without a date. |
| 3 | `The date of an inserted order cannot be in the future.` | Date more than 5 minutes after the server time. |
| 4 | `Gap <gap> belongs to another POS.` | The chosen gap belongs to another POS. |
| 5 | `Gap <gap> can only be filled with a paid inserted order made for this gap (Insert Order in the POS).` | Gap set to Filled with an order that is not a paid inserted order of this gap and its POS. |
| 6 | `Gap <gap> is not filled yet: its records have not arrived. Explain this gap, or fill it with Insert Order.` | Gap set to Filled while numbers are still missing. |
| 7 | `Write the explanation of gap <gap> first.` | Gap set to Explained without an Explanation. |
| 8 | `This entry has already been decided; only an Administrator can change it.` | A POS Administrator changes a decided Needs Review entry. |
| 9 | `Only users with the Administrator Role can create an order from a Needs Review entry.` | A non-Administrator sets original / file / found or links an order. |
| 10 | `The original version (record at payment) is not available for <entry>. Use the file version, or reject.` | Create Order from Original Version without saved order data. |
| 11 | `File data is not available for <entry>.` | Create Order from File Version without file data. |
| 12 | `The order data is invalid or not for this order.` | The stored data is not JSON or has another uuid ("order from POS data"). |
| 13 | `Full order data is not available for <record>.` | Create Order from This Record without full order data. |
| 14 | `The baseline number of a device is set only when the device is registered.` | A user without Role = Administrator changes Baseline Number after the device was created. |
| 15 | `The baseline number of a device cannot be negative.` | Baseline Number below 0. |
| 16 | `The company of a device follows its POS and cannot be changed.` | The device's company differs from its POS's company. |
| 17 | `This rule is run only by the server.` | The Needs Review status action is run by hand (not as superuser by its rule). |
| 18 | `Gap <gap> can only be explained: write the explanation, then choose Explained (or Open). The other fields are filled in by the server.` | A user without Role = Administrator writes a gap field other than Status and Explanation. |
| 19 | `Gap <gap> is already filled; its status cannot be changed any more.` | A user without Role = Administrator changes the status of a Filled gap. |
| 20 | `A gap's status can only be changed to Open or Explained. Filled is set by the server when its numbers arrive, or by Insert Order.` | A user without Role = Administrator sets a gap to Filled. |
| 21 | `A Needs Review entry can only be rejected (Reject button); orders are created by users with the Administrator Role.` | A user without Role = Administrator writes anything on a Needs Review entry other than status Rejected. |
| 22 | `Order <order> is not fully paid from this data (status on the server: <state>); nothing was created.` | "Order from POS data" did not end with a paid order. |
| 23 | `Order <order> was cancelled on the server and cannot be created again. Reject this entry; if the sale is genuine, enter it again in the POS.` | Create Order from Original / File Version for an order cancelled on the server. |
| 24 | `Order <order> was cancelled on the server and cannot be created again; if the sale is genuine, enter it again in the POS.` | Create Order from This Record for an order cancelled on the server. |
| 25 | `An inserted order can only be created or paid while the employee logged in at the POS has a user with the Administrator Role (now: <employee>).` | Employee login is on and the employee sent with the upload has no user with Role = Administrator. |
| 26 | `Receipt number <number> is already used by another order of this POS; an inserted order cannot use it again.` | An inserted order uses the receipt number of another order of the POS that is not cancelled. |

Chatter notes on orders (not errors): `Warning: receipt number <number> is also used by order <order> (<kind>). The same sale may be recorded twice; check both.` (kind `inserted order` on the normal order, `normal order that arrived later` on the inserted order); `Order cancelled: gap <gap> is open again.`; `Fills gap: <gap>`; `Gap <gap> was no longer open when the order was paid; this order does not fill it.` Stored texts: `Not processed: old device <device> was still online after this device appeared (last <time> UTC), so it is not treated as replaced.` (Differences of a "resume" record) and the record name `Registered again (server data lost)`.

**In the POS, dialog "Insert Order":** intro "To replace a transaction that went missing, after it was checked (e.g. CCTV). The order is created and paid as usual; its date, receipt number and cashier follow this form, also on its receipt."; fields "Order date and time", "Receipt number (optional)" with the hint "Fill in the missing receipt number if it is known.", "Cashier", "Fills number gap (optional)", "Reason (optional)"; buttons **Start Inserted Order** and **Cancel**. The current order is reused when it is empty; otherwise a new order is started. Messages:
- `Fill in the order date and time.` / `The date and time must be before now.` / `The POS is offline. Insert Order is only possible while online.` / `Only an Administrator can insert orders; the employee logged in at the POS must be this user's employee.`
- Receipt number: `Receipt number format not recognised. Example of a number in this POS: <number of the current order, or 2601-1-1100001>.`, `That receipt number belongs to another POS.`, `That receipt number has never been used. Leave it empty to use the next number.` (a later year; or a later month, or in the current month a count above the newest one this POS gave out), `That receipt number is already used.` (found in the POS memory or on the server), `The receipt number could not be checked with the server. Try again.`
- `The list of number gaps could not be loaded.` when the open gaps cannot be read.
- After the start: notice `Inserted order started: add its products, then pay as usual.` and the order label `Inserted order <date>`.
- When the seal part of the POS is not running, restoring backup files stops with the error `Transaction Seal is not active yet` (nothing is re-sent unchecked).

## 12. How to test after rebuilding
1. Import `dm_pos_ext`, then this module. Open a POS session: Transaction Seal > Devices shows the browser; Transaction Records shows the event "New key".
2. Make and pay a sale: within a few minutes the record "Sale" with number 1 has status Matches.
3. Disconnect the network for more than 2 minutes, make two sales, reconnect: both records become Matches and an event "Offline period" shows the period and the number of sales.
4. Missing number: while offline, make two sales, delete the seal record of the first one from the browser storage (developer tools, IndexedDB), reconnect: a gap with source "A later number has arrived" appears in Number Gaps.
5. On that gap: status Filled → message 6; status Explained without text → message 7; with a text → accepted, "Status Changed by / on" filled.
6. As a user with Role = Administrator: ☰ > Insert Order, a past date, that gap, a reason; add a product and pay. The order date is the chosen date, the tab Insertion is filled, the chatter has the note with `Fills gap: …`, and the gap (or its first number, split off as its own gap) is Filled with this order. Cancel that order on the server: the gap is Open again. A cashier without the Administrator role does not see the menu item; with employee login, the Administrator does not see it while another employee is logged in.
7. Change the content of a backup file of an order the server does not have, then let the POS restore it: an entry appears in Needs Review ("The order contents in the file were changed after payment") and the cashier sees "held for review by the Administrator".
8. As POS Administrator: the menu Transaction Seal is visible; Reject works; the two "Create Order" buttons are not shown; changing another field of a gap (for example To Number) through the API gives message 18. As a cashier: the menu is not visible. Nobody can delete records, gaps or Needs Review entries.
9. Two companies, each with a POS: a user of one company sees only the devices, records, gaps and Needs Review entries of its own POS.
10. Server data lost: after some sales are uploaded, uninstall and import this module again (all seal data is deleted), then open the POS: the device is created again with Baseline Number = the last number sent, a record "Registered again (server data lost)" arrives, and no gap is opened for the earlier numbers.

## 13. Notes for Odoo version updates
- Depends on `dm_pos_ext` internals (`currentBrowser`, `isUnsyncedPaidOrder`, `RESTORE_DECISIONS`, `prepareBackup`, `dmReadBrowserSettings`, `dmBrowserField`, and `OrderBackup.beforeDelete`, which needs dm_pos_ext 1.11.1 or later) and POS payment validation; the asset order matters (`insertion_patch.js` after `seal_patch.js`).
- Patches of core POS: `PosStore.reloadData` (keeps the localStorage marks of the other POS), `PosStore.getEmptyOrder` and `TicketScreen._getEmptyOrder` (a pending inserted order is not reused), `PosOrder.serializeForORM` (insertion fields only for an Administrator or a paid order), `OrderPaymentValidation.finalizeValidation` (seal; a non-Administrator's payment of a pending inserted order gets a new number with `setNextOrderRefs`).
- Server side relies on `pos.order.sync_from_ui` (with `relations_uuid_mapping`), `pos.payment.is_change`, the cash rounding fields of `pos.config` (`cash_rounding`, `only_round_cash_method`, `rounding_method`), `module_pos_hr` and the context key `current_cashier_id`.
- Uses the browser Web Crypto API (ECDSA P-256 / SHA-256), IndexedDB and `crypto.randomUUID()`.

## 14. Language: English and Bahasa Indonesia
A user whose language is Indonesian sees this module's texts in Bahasa Indonesia (`i18n/id.po`); every other user sees the English texts. Its JavaScript texts are loaded by `static/src/translations/translations.js` when the screen starts, and the messages of its server actions pick the Indonesian text themselves. Texts that are stored or compared stay as they are. How this works and its limits: README, section "Language: English and Bahasa Indonesia".
