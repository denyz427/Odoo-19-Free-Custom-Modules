{
    "name": "POS Transaction Seal",
    "summary": "Detects POS sales that went missing or were changed after payment: a sealed record of every sale, number gaps, comparison with the server",
    "description": """
Transaction Seal for Point of Sale (imported module, no Python code).

Every sale and refund paid in the POS gets a sequence number per device (browser) and is recorded on the spot,
signed with a key that cannot be read from the browser. Records are stored in the browser and in the dm_pos_ext
backup file, then sent to the server once online; the cashier cannot change or delete them. Sales are never
blocked.

On the server (Point of Sale > Transaction Seal, for Point of Sale / Administrator and Role = Administrator):
* Number Gaps: numbers that never arrived (sales deleted before they were sent), with their time range.
* Orders Not Received / Differences: records without an order on the server, and orders that differ from the record
  made at payment (products, quantities, prices, discounts, payments: old -> new).
* Needs Review: backup files whose contents changed, have no seal, or do not match are held by the POS (not
  restored automatically). Only the Administrator can create an order from them (original or file version).
* Devices: every browser per POS, when it was last online, how many records are unsent; also logged: data
  reloads, offline periods, Odoo device code changes, opening in a browser that is not allowed.
* Insert Order (POS, ☰ menu, Role = Administrator only): a replacement order for a missing transaction, with a
  chosen date and time between older orders, a chosen receipt number and cashier; its receipt prints like a normal
  order on that date. The server refuses it from other users and records who did it and when.

Limits: transactions never entered in the POS are not detected; if all browser data and the backup folder are
deleted while offline, only that it happened, when, and on which device is known.

Requires dm_pos_ext 1.11.1 or later (import that first). Data: models x_dm_seal_device, x_dm_seal_memo,
x_dm_seal_gap, x_dm_seal_check, and fields x_dm_insert_* on POS orders. UNINSTALLING DELETES ALL RECORDS.
""",
    "version": "1.2.0",
    "images": ["static/description/cover.png"],
    "category": "Sales/Point of Sale",
    "depends": ["point_of_sale", "base_automation", "dm_pos_ext"],
    "data": [
        "data/models.xml",
        # the insertion fields point to the gap model above
        "data/insertion.xml",
        "data/security.xml",
        "data/rules.xml",
        "views/seal_views.xml",
    ],
    "assets": {
        # No glob wildcards: Odoo Online's module importer rejects them. insertion_patch.js after seal_patch.js:
        # its payment hook must run around the Seal's (chosen cashier before, chosen date after the seal).
        "point_of_sale._assets_pos": [
            "dm_transaction_seal/static/src/translations/translations.js",
            "dm_transaction_seal/static/src/seal/seal_store.js",
            "dm_transaction_seal/static/src/seal/seal.js",
            "dm_transaction_seal/static/src/seal/seal_patch.js",
            "dm_transaction_seal/static/src/insertion/insertion_dialog.js",
            "dm_transaction_seal/static/src/insertion/insertion_dialog.xml",
            "dm_transaction_seal/static/src/insertion/insertion_patch.js",
            "dm_transaction_seal/static/src/insertion/insertion.xml",
        ],
    },
    "author": "denyz427",
    "license": "OPL-1",
    "support": "denyz427support@gmail.com",
    "installable": True,
}
