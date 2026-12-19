# Transaction Seal Guide (dm_transaction_seal)

This module makes sure **POS sales cannot disappear or be changed silently**. Every sale is "sealed" when it is
paid, and the Odoo server then matches that seal against the order that arrives. If something is missing or
different, Odoo shows it under **Point of Sale > Transaction Seal**.

The module **never blocks a sale**. Cashiers keep selling as usual, online or offline.

---

## 1. Before you start

- **dm_transaction_seal** is free and needs no other app: only Point of Sale and Automation Rules. If you also use
  **POS Smart Search & Backup** (dm_pos_ext), the order of import does not matter.
- With POS Smart Search & Backup installed as well, the seal also goes into that app's backup file of each sale,
  each device's last number is kept in the backup folder, backup files that were changed, have no seal or do not
  match wait under **Needs Review**, and opening the POS in a browser that is not allowed is logged.
- Without POS Smart Search & Backup, records that are not sent yet exist only in the browser. If all of the
  browser's data for the site is deleted before they are sent, those sales cannot be restored and are not listed as
  a number gap; only the old device going quiet and a new device for the same POS show it.
- Import while the store is quiet, then reopen the POS from the Point of Sale dashboard (Open / Continue Selling).
- The Transaction Seal menu is visible to **Role = Administrator** and **Point of Sale / Administrator**.
  Because the menu lives inside the Point of Sale app, an Administrator also needs Point of Sale access.
- The module is **multi-company**: every record gets the company of its POS, and each company sees only the rows of
  its own POS.

---

## 2. What happens on every sale

1. When the cashier presses **Validate** (pay), the POS creates a **sealed record**: the order contents (products,
   quantities, prices, discounts, payments, total, cashier, time), with a **sequence number** and a
   **digital signature**.
2. The record is first stored in the browser, then sent to the server **separately from the order**.
   Normally the record waits for its order to be sent first (at most 10 minutes), so it can be matched right away.
3. The server compares the record with the order:
   - identical → **Matches**;
   - order not there yet → **Order not on the server yet** (waiting);
   - contents differ → **Differs from the order on the server**, with what changed
     (old → new).
4. With POS Smart Search & Backup installed and its backup folder active, the same seal is also stored in the
   **backup file**.

This applies to **sales, refunds and inserted orders**.

**Offline?** No problem. Records wait in the browser and are sent automatically when the internet is back.

---

## 3. What a "device" is

One **device** = one browser (browser profile) on one POS. Example: Edge on Cashier PC 1 for the POS "Main Shop".
- Every device has **its own secret key** for signing. This key cannot be read or copied, not even by the POS
  code itself.
- Every device has **its own sequence**: 1, 2, 3, ... with no gaps. This number is **not the receipt number**.
- If the browser data is cleared, that browser becomes a **new device** (new key, numbering restarts at 1).
- If the server lost the data of a device (the module was reinstalled, or the database was replaced), the browser
  registers the device again. It sends a **baseline number**: the numbers up to it had already left the browser
  before the server lost its data, so they are **not counted as gaps**. A "New key" record named "Registered again
  (server data lost)" is made (see section 5).

While online, every device **reports every minute** (a "heartbeat"): the last number used and how many records
are still unsent.

---

## 4. The menus and what they mean

### Needs Review
Backup files that were **not restored automatically** because they could not be proven genuine. Each entry shows
the reason, the data in the file, and the record made at payment (the original version) if there is one. This list
is used only when POS Smart Search & Backup is installed: that app makes the backup files. Options:
- **Create Order from Original Version**: the order is created from the record made at
  payment. *(Administrator only)*
- **Create Order from File Version**: the order is created from the file contents.
  Afterwards the Differences menu shows exactly what was changed in the file. *(Administrator only)*
- **Reject**: not turned into an order. The POS deletes the backup file from the folder. The data stays
  stored in this entry. Other open entries for the same order are closed too. *(Administrator and POS
  Administrator)*

When an order is created from an entry:
- A draft order on the server is completed.
- An order that was **cancelled** on the server is refused: reject the entry. If the sale is genuine, enter it
  again in the POS.
- The result must be **paid**. If it is not, nothing is created.
- Other open entries for the same order are closed too.

Every decision records who made it and when. A POS Administrator can only reject an entry, and cannot reopen it.

### Number Gaps
**Sequence numbers that never reached** the server. This means a sale was probably deleted before it was sent.
Shown per device, with the number range and time range. Sources:
- **A later number has arrived**: for example #5 and #7 arrived, #6 did not.
- **POS report (last number)**: the POS reports it reached #9 with nothing pending, but the server only has up to #6.
- **Journal in the backup folder**: a browser whose data was cleared left a note of its last number in the backup
  folder (only with POS Smart Search & Backup).

Gap status:
- **Open**: needs follow-up.
- **Filled**: the number finally arrived, or a **paid** inserted order took one number of the gap (see section 7).
- **Explained**: a POS Administrator / Administrator wrote an explanation (required), with who and when.

A gap can be "Filled" only when its numbers have really arrived, or with a paid inserted order made for this gap.
A POS Administrator can only write an explanation and choose Explained or Open; the server fills in the rest. A POS
Administrator cannot change a filled gap. Every status change records who made it and when.

### Orders Not Received
Sale records **whose order is not on the server**. The record shows a summary of products, total, payments,
cashier and time. An Administrator can press **Create Order from This Record** to
create the order on its original date (needs an open POS session).

### Differences
Orders that **differ** from what was paid, for example the total, product lines or payments. Shown as
"x in the record, y on the server". Totals and payment amounts are written in the currency of the POS, with that
currency's decimals and symbol. Cash rounding and change lines are not counted as differences. Also records with **"Same number, different contents"**, which is a sign that something is wrong.

### Transaction Records
All records: sales, refunds, inserted orders and events (see section 5). The Total is shown in the currency of the
record's POS, with that currency's decimals and symbol.

### Devices
All browsers per POS: browser name, Odoo device code, last number, unsent records, **last online**, and when it was
first seen. The filter **Idle, with unsent records** shows devices that have unsent records and were not online for
more than a day. The column **Baseline Number** can be shown (see section 3).

---

## 5. Events that are also recorded (information, not alarms)

| Event | Meaning |
|---|---|
| New key | A new browser is used for this POS, or the old browser's data was cleared |
| Registered again (server data lost) | A "New key" record with this name: the server no longer knew this device (module reinstalled or database replaced), so the browser registered it again with a baseline number |
| Replaces an old device | Only with POS Smart Search & Backup. A new browser found the old browser's journal in the backup folder and reported its last number. If the old device was still online after the new one appeared, it is not treated as replaced and the entry says "Not processed" |
| Data reload | POS data in the browser was cleared (Reload Data) since the POS was last opened |
| Offline period | The POS was offline 2 minutes or more: from when to when, and how many sales |
| Odoo device code changed | Odoo gave this browser a new device code (common, harmless) |
| Opened in a browser that is not allowed | Only with POS Smart Search & Backup, whose browser lock sets the rule. The browser does not match the "POS Browser per Right" setting for the cashier who is logged in. It is checked at the start and after each cashier login, and recorded with the cashier's name (at most once a day per POS and right) |

---

## 6. Backup files

This section applies only when POS Smart Search & Backup is installed; that app makes the backup files.

- Every backup file contains a **seal**. When the POS restores a file (because its order is not on the server),
  the file is only resent if:
  - the seal exists and is intact,
  - the contents are exactly what was signed,
  - the signature matches a device key the server knows,
  - and it matches the record on the server (if there is one).
- Otherwise the file is **held** and goes to **Needs Review**. The cashier sees the notice "held for review by the
  Administrator". Possible reasons:
  - "File without a seal" (made before this module was active, or the seal was removed)
  - "The order contents in the file were changed after payment"
  - "The seal in the file was changed"
  - "The seal signature does not match"
  - "The seal in the file is not for this transaction"
  - "The file contents differ from the record made at payment on the server"
  - "The device that made the file is unknown to the server"
- If an intact file comes from an old browser whose data was cleared, its seal is also sent as a record of that old
  device, so **its number gap closes by itself**.
- Files rejected by the Administrator are **deleted** from the folder on the next restore.
- Before a backup file is deleted because its sale is complete on the server, a seal of another device in it is
  checked. If that device's record never reached the server, the seal is recorded as that record, so the number is
  not counted as missing.
- The backup folder holds one `_seal_....json` file per device: a **journal** with the last number. Do not delete it.

---

## 7. Insert Order (Role = Administrator only)

To **replace a missing transaction**, for example after checking CCTV footage.

- In the POS, menu **☰ > Insert Order**. Only shown to Role = Administrator, while online (with employee login, see
  below).
  POS Administrators and cashiers **cannot** use it, and the server refuses it even if tried another way.
- Fields:
  - **Date and time** (required, must be in the past)
  - **Receipt number** (may be empty = the next number). If filled: it must belong to this POS, must not be used by
    another order, and must not be from a later year. With the monthly receipt numbers of dm_pos_receipt_number it
    also must not be from a later month, and in the current month it must not be higher than the newest number
    already given out this month. In an earlier month any number that was not used is accepted.
    The number this order would have received goes to the next sale. The server also refuses a receipt number that
    another order of this POS already uses.
  - **Cashier** (when employee login is active)
  - **Fill a number gap** (optional): choose an open gap of this POS
  - **Reason** (optional)
- With employee login, the employee logged in at the POS must be the Administrator user's own employee. Otherwise
  the menu is not shown, and an open Insert Order dialog shows "Only an Administrator can insert orders; the
  employee logged in at the POS must be this user's employee."
- Then add products and pay as usual. The screen shows an orange label "Inserted order ...".
- The gap is filled **only when the inserted order is paid**. The order takes **one number** of the gap (the gap is
  split if it had more numbers). If the inserted order is cancelled, the gap is open again. If the gap was no longer
  open when the order was paid, the order does not fill it, and a note is written in the order's chatter.
- If a normal order later arrives with the same receipt number as an inserted order, a warning is written in the
  chatter of both orders: the same sale may be recorded twice. Check both.
- **Receipt**: date, receipt number and cashier follow the fields. In dm_receipt, "Print date" also
  uses the chosen date (inserted orders only).
- On the server, the order is marked **Inserted Order**: who inserted it and when, plus a note in
  the order's chatter.
- The order goes into the **currently open session**. Stock and money are counted in that session. If it was paid in
  cash, put the money in the drawer right away so the cash count matches at closing.

---

## 8. Access rights

| Role | Can |
|---|---|
| Cashier (Point of Sale / User) | Their POS creates records and reports automatically. Cannot change or delete records, cannot see gaps |
| POS Administrator | See all menus, explain gaps (only the status and the explanation), reject Needs Review entries (only Reject) |
| Role = Administrator | Everything above, plus Create Order (original version / file / from record) and Insert Order |

**Nobody can delete** records, gaps or Needs Review entries, Administrator included.

These limits are checked by the server, not only by the screens. Each company sees only the rows of its own POS.
The company of a device follows its POS and cannot be changed.

---

## 9. Limits (what cannot be detected)

- Sales that were **never entered** in the POS.
- Changes to an order **on the server** after its record was already matched (not checked again).
- Someone who can open **DevTools / the console** on the POS page can forge data. That is why DevTools and browser
  extensions must stay blocked on cashier PCs.
- If **the browser data** is deleted while records are unsent (with POS Smart Search & Backup: the browser data
  **and the whole backup folder**): only *that* it happened, when, and on which device is known, not how many sales
  were lost. Compare with CCTV, cash and stock.
- The seal reports a lost sale; it does not prevent the loss. Refusing Reload Data while paid sales are unsent and
  keeping them when Odoo resets the POS data are features of POS Smart Search & Backup.
- The backup folder of POS Smart Search & Backup needs Google Chrome or Microsoft Edge (or another Chromium-based
  browser such as Opera) on a computer. Firefox, Safari, phones and tablets cannot use it (seal records still work).

---

## 10. Important: uninstall

**Uninstalling this module deletes ALL records, gaps, Needs Review entries, the device list, and the Inserted Order
marks on orders.** The orders themselves stay.

---

## 11. Suggested routine (SOP)

- **Daily**: open **Number Gaps** (status Open) and **Orders Not Received**. A record that has been "not on server
  yet" for a few minutes is normal; wait up to 10 minutes.
- **Daily**, with POS Smart Search & Backup: open **Needs Review** and decide on new entries.
- **Weekly**: check **Devices**: any unknown new device? Any device that has not been online for a long time even
  though its POS is in use? Use the filter **Idle, with unsent records**: such a device may hold sales that never
  reached the server.
- For a gap that turns out to be legitimate (for example a test), write an explanation and set the status to
  **Explained**.
