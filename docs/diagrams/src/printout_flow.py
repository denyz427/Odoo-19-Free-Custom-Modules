{
 'rankdir': 'TB',
 'fontsize': 11,
 'nodes': [
  ('btn', 'start', {'en': 'User clicks a dot-matrix button\n(Print Invoice, Print Delivery Order, Print SO, ...)\nor "Dot Matrix Preview"'}),
  ('qweb', 'box', {'en': 'Odoo renders the QWeb text report\nGET /report/text/<report>/<id>\n= layout MARKUP (<document>, <letterhead>, <table>, ...)'}),
  ('susun', 'box', {'en': 'render.js in the browser builds the pages:\nword wrap, page split, closing block on the last page,\n"<number>  Page x/y" on every page'}),
  ('mode', 'dec', {'en': 'Preview\nor print?'}),
  ('dlg', 'end', {'en': 'Dialog on screen\n(nothing is printed)'}),
  ('tanya', 'box', {'en': 'Logo in the letterhead? Ask DmPOS\n{"ask": "capabilities"} (max 1.5 s)'}),
  ('post', 'box', {'en': 'POST <DmPOS Address>/dmpos/dotmatrix\nJSON payload v2 (v3 = with logo)\ntimeout 60 s'}),
  ('dp', 'ext', {'en': 'DmPOS app on the user PC\nsends the finished pages to the printer\n(the printer fonts; ESC/P by default)'}),
  ('ok', 'end', {'en': 'Notification "Sent to the dot matrix printer\n(N pages)." or a red error'}),
 ],
 'edges': [
  ('btn', 'qweb'), ('qweb', 'susun'), ('susun', 'mode'),
  ('mode', 'dlg', {'en': 'preview'}),
  ('mode', 'tanya', {'en': 'print'}),
  ('tanya', 'post'), ('post', 'dp'), ('dp', 'ok'),
 ],
}
