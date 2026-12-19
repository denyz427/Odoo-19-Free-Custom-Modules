{
    'name': 'Packaging Search More',
    'version': '1.1.3',
    'category': 'Sales',
    'images': ['static/description/cover.png'],
    'summary': 'Product packaging: when a product has more than 5 packagings, a click on the Unit field opens the Search More dialog instead of a long drop-down list',
    'description': """
When the Unit field on a document line is CLICKED (Sales Order, Purchase Order, Invoice/Bill, Delivery/Receipt,
stock move, scrap, return, replenish, vendor price, BoM, Manufacturing, Repair, Expense, Purchase
Agreement, and every other place that uses Odoo's product Unit picker / the many2one_uom widget), and the
product has MORE THAN 5 Packagings (the Packagings field on the product, not counting its base
unit), the "Search More..." dialog opens directly (search box, Contains, Reference
Unit) instead of a long dropdown. Products with 5 Packagings or fewer keep the normal dropdown.
A Unit field that does not know its product (e.g. a vendor price without a variant) uses the number of units
that can be chosen: more than 6 = dialog.

* Typing in the Unit field or pressing an arrow key still shows the normal dropdown (quick search).
  If you typed and then click, the typed text is used as the quick search in the dialog.
* A click right after choosing a product waits until the product has loaded (a fraction of a second), then
  opens the right dialog/dropdown. If you typed or moved to another field meanwhile, nothing pops up
  later.
* A line that is not in edit mode yet: the first click opens the line (same as standard Odoo), the second
  click opens the dialog/dropdown.
* The "Packagings" field on the product form (to add packagings) is not changed. Also unchanged: the
  unit buttons of the sales Product Configurator and the "Multiple" field in Replenishment.
* On small screens (phones) Odoo already always opens the dialog; unchanged.
* Display only (JavaScript). No new fields, data or access rights; nothing is written
  to the database. If the number of Packagings cannot be read, the normal dropdown is used. If an Odoo
  Online update changes the patched component, this module switches itself off and Odoo runs as standard.
  Uninstalling the module = back to standard behaviour.

The limit of 5 is in static/src/packaging_search_more.js (LIMIT_PACKAGING); change it there and re-import.
No Python code.
""",
    'depends': ['uom', 'web'],
    'assets': {
        'web.assets_backend': [
            'dm_packaging_search_more/static/src/packaging_search_more.js',
        ],
    },
    'author': 'denyz427',
    'license': 'OPL-1',
    'support': 'denyz427support@gmail.com',
    'installable': True,
}
