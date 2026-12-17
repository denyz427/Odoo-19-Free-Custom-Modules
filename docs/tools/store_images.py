"""Draws the store pictures of every module: static/description/icon.png (256 x 256) and cover.png (1120 x 560).

The icon is a white picture on a rounded tile in the colour of the module's area (from the manifest category). The
cover is the picture of the store's app list: a short headline and two to four points (COVER_TEXT, written from the
module's description: facts only, no prices or promotion), the icon and the Odoo edition. The text is large enough
to read at the store's card size (380 x 190). Change COVER_TEXT when what a module does changes, then redraw.

Usage (from the repository folder; needs the Python package playwright and Microsoft Edge):
    python docs/tools/store_images.py covers [module folder ...]   covers only
    python docs/tools/store_images.py icons [module folder ...]    icons and covers
Without folders: every module of this repository. Text uses the Segoe UI font of Windows. Every picture is drawn on
a page of its own, so the files are the same on every run.
"""
import ast
import html
import shutil
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
AREA = [("Point of Sale", (0, 160, 157)), ("Accounting", (135, 90, 123)), ("Sales", (230, 126, 34)),
        ("Supply Chain", (41, 128, 185)), ("Human Resources", (142, 68, 173)), ("Productivity", (39, 174, 96)),
        ("Administration", (52, 73, 94))]
TEAL, PLUM, ORANGE, BLUE, PURPLE, GREEN, SLATE = (rgb for _, rgb in AREA)
W = "#fff"


def colour(category):
    for key, rgb in AREA:
        if key in (category or ""):
            return rgb
    return SLATE


def hexc(rgb, f=1.0):
    return "#%02x%02x%02x" % tuple(max(0, min(255, int(c * f))) for c in rgb)


def tile(key, rgb, body):
    light, dark = hexc(rgb, 1.18), hexc(rgb, 0.86)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
<defs>
  <linearGradient id="bg_{key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{light}"/><stop offset="1" stop-color="{dark}"/></linearGradient>
  <filter id="sh_{key}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#000" flood-opacity="0.22"/></filter>
</defs>
<rect width="256" height="256" rx="44" fill="url(#bg_{key})"/>
<path d="M44 0 H212 A44 44 0 0 1 256 44 V70 C180 92 92 64 0 104 V44 A44 44 0 0 1 44 0 Z" fill="#fff" opacity="0.07"/>
<g filter="url(#sh_{key})">{body}</g>
</svg>"""


def lines(x, y, widths, c, gap=20, h=8, op=".4"):
    return "".join(f'<rect x="{x}" y="{y + i * gap}" width="{w}" height="{h}" rx="{h / 2}" fill="{c}" opacity="{op}"/>'
                   for i, w in enumerate(widths))


A, D = hexc, lambda rgb: hexc(rgb, .8)

# Icons: module -> (area colour, SVG drawing on the 256 x 256 tile)
ICONS = {
    # POS Receipt Layout: a receipt strip with a torn edge, item lines and a bold total
    "dm_receipt": (TEAL, f"""
<path d="M74 40 H182 V196 l-9 10 -9 -10 -9 10 -9 -10 -9 10 -9 -10 -9 10 -9 -10 -9 10 -9 -10 -9 10 -9 -10 -9 10 Z" fill="#fff"/>
<rect x="92" y="62" width="72" height="9" rx="4.5" fill="{hexc(TEAL)}"/>
<rect x="92" y="88" width="46" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/><rect x="146" y="88" width="18" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/>
<rect x="92" y="106" width="38" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/><rect x="146" y="106" width="18" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/>
<rect x="92" y="124" width="52" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/><rect x="146" y="124" width="18" height="7" rx="3.5" fill="{hexc(TEAL)}" opacity=".35"/>
<rect x="92" y="146" width="72" height="3" rx="1.5" fill="{hexc(TEAL)}" opacity=".5"/>
<rect x="92" y="158" width="34" height="10" rx="5" fill="{hexc(TEAL)}"/><rect x="138" y="158" width="26" height="10" rx="5" fill="{hexc(TEAL)}"/>"""),
    # Invoice Dot Matrix & PDF: continuous-form paper coming out of a dot-matrix printer
    "dm_invoice_do_format": (ORANGE, f"""
<rect x="74" y="36" width="108" height="130" rx="4" fill="{W}"/>
{''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="{A(ORANGE)}" opacity=".5"/>' for x in (85, 171) for y in range(50, 150, 20))}
{lines(98, 56, [60, 44, 52, 36], A(ORANGE), gap=20, h=7)}
<rect x="46" y="136" width="164" height="72" rx="14" fill="{D(ORANGE)}" stroke="{W}" stroke-width="6"/>
<rect x="70" y="152" width="116" height="8" rx="4" fill="{W}"/>
<circle cx="184" cy="188" r="6" fill="{W}"/><circle cx="164" cy="188" r="6" fill="{W}" opacity=".6"/>"""),
    # Packaging Search More: stacked packages and a magnifying glass
    "dm_packaging_search_more": (ORANGE, f"""
<rect x="92" y="54" width="84" height="74" rx="6" fill="{W}" opacity=".85"/><rect x="126" y="54" width="16" height="30" fill="{A(ORANGE)}" opacity=".4"/>
<rect x="44" y="112" width="104" height="92" rx="6" fill="{W}"/><rect x="86" y="112" width="20" height="36" fill="{A(ORANGE)}" opacity=".4"/>
<circle cx="176" cy="160" r="26" fill="{W}" stroke="{D(ORANGE)}" stroke-width="11"/>
<line x1="196" y1="180" x2="214" y2="198" stroke="{D(ORANGE)}" stroke-width="14" stroke-linecap="round"/>"""),
    # POS Transaction Seal: a receipt with a round seal
    "dm_transaction_seal": (TEAL, f"""
<path d="M56 40 H152 V186 l-8 9 -8 -9 -8 9 -8 -9 -8 9 -8 -9 -8 9 -8 -9 -8 9 -8 -9 -8 9 Z" fill="{W}"/>
{lines(74, 62, [60, 44, 52, 38], A(TEAL), gap=20, h=7)}
<circle cx="172" cy="164" r="40" fill="{D(TEAL)}" stroke="{W}" stroke-width="6"/>
<circle cx="172" cy="164" r="29" fill="none" stroke="{W}" stroke-width="3" stroke-dasharray="5 5"/>
<path d="M158 164 l10 10 l18 -20" fill="none" stroke="{W}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>"""),
}


# Cover text: module -> (headline, points). Keep the headline under about 40 characters and each point short.
COVER_TEXT = {
    "dm_invoice_do_format": ("Dot-matrix invoices and delivery slips",
                             ["9.5 \u00d7 5.5 inch paper", "Text mode through DmPOS", "Letterhead per warehouse"]),
    "dm_packaging_search_more": ("Pick packagings from a search window",
                                 ["For products with 6 or more", "On every document line"]),
    "dm_receipt": ("Sharp POS receipts on dot-matrix printers",
                   ["Text mode with DmPOS", "Layout with live preview", "Large invoice receipt"]),
    "dm_transaction_seal": ("Catch missing or changed POS sales",
                            ["Every sale sealed", "Number gaps listed", "Never blocks a sale"]),
}

CSS = """
body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; }
.cover { position: relative; width: 1120px; height: 560px; overflow: hidden; }
.ring { position: absolute; border-radius: 50%; border: 60px solid rgba(255,255,255,.07); }
.r1 { width: 520px; height: 520px; right: -120px; top: -160px; }
.r2 { width: 300px; height: 300px; left: -120px; bottom: -150px; }
.text { position: absolute; left: 64px; top: 64px; width: 640px; }
.head { color: #fff; font-weight: 700; font-size: 62px; line-height: 1.08; letter-spacing: -0.5px;
        text-shadow: 0 2px 8px rgba(0,0,0,.18); }
.chips { margin-top: 34px; display: flex; flex-wrap: wrap; gap: 14px; }
.chip { background: #fff; border-radius: 999px; padding: 8px 24px; font-size: 30px; font-weight: 600;
        box-shadow: 0 4px 12px rgba(0,0,0,.15); }
.icon { position: absolute; right: 70px; top: 120px; filter: drop-shadow(0 14px 24px rgba(0,0,0,.28)); }
.foot { position: absolute; left: 64px; bottom: 34px; color: rgba(255,255,255,.88); font-size: 24px; font-weight: 600; }
"""
# Reads the drawn layout: headline lines, and whether the text block stays above the footer and left of the icon.
FIT = """() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    const head = box('.head'), text = box('.text'), foot = box('.foot'), icon = box('.icon');
    const right = Math.max(...[...document.querySelectorAll('.chip')].map((c) => c.getBoundingClientRect().right));
    return {lines: Math.round(head.height / (62 * 1.08)), gap: foot.top - text.bottom, right, iconLeft: icon.left};
}"""


def cover_page(module, rgb, edition):
    headline, points = COVER_TEXT[module]
    light, base, dark = hexc(rgb, 1.2), hexc(rgb), hexc(rgb, .72)
    icon = tile(f"c_{module}", *ICONS[module]).replace('width="256" height="256"', 'width="300" height="300"', 1)
    chips = "".join(f'<span class="chip">{html.escape(p)}</span>' for p in points)
    return (f"<!doctype html><html><head><style>{CSS}</style></head><body>"
            f'<div class="cover" style="background: linear-gradient(135deg, {light} 0%, {base} 45%, {dark} 100%)">'
            '<div class="ring r1"></div><div class="ring r2"></div>'
            f'<div class="text"><div class="head">{html.escape(headline)}</div>'
            f'<div class="chips" style="color:{dark}">{chips}</div></div>'
            f'<div class="icon">{icon}</div><div class="foot">{html.escape(edition)}</div></div></body></html>')


def draw(folders, with_icons, out):
    """Icons (optional) and covers through Edge, each on a page of its own. Returns the covers that do not fit."""
    from playwright.sync_api import sync_playwright
    bad = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1120, "height": 560})
        for folder, rgb, edition in folders:
            k = folder.name
            if with_icons:
                page.set_content("<!doctype html><html><body style='margin:0;background:transparent'>"
                                 f'<div id="icon" style="width:256px;height:256px">{tile(k, *ICONS[k])}</div></body></html>')
                page.wait_for_timeout(200)
                page.locator("#icon").screenshot(path=str(out / f"{k}.png"), omit_background=True)
            page.set_content(cover_page(k, rgb, edition))
            page.wait_for_timeout(200)
            fit = page.evaluate(FIT)
            if fit["lines"] > 3 or fit["gap"] < 24 or fit["right"] > fit["iconLeft"] - 20:
                bad.append(f"{k}: {fit}")
            page.locator(".cover").screenshot(path=str(out / f"{k}_cover.png"))
        browser.close()
    return bad


def main(argv):
    if not argv or argv[0] not in ("covers", "icons"):
        sys.exit(__doc__)
    folders = [Path(a).resolve() for a in argv[1:]] or [
        d for d in sorted(REPO.glob("dm_*")) if (d / "__manifest__.py").is_file()]
    missing = [f.name for f in folders if f.name not in ICONS or f.name not in COVER_TEXT]
    if missing:
        sys.exit(f"no icon or cover text yet for: {', '.join(missing)} (add it to ICONS and COVER_TEXT)")
    jobs = []
    for folder in folders:
        t = ast.literal_eval((folder / "__manifest__.py").read_text(encoding="utf-8"))
        rgb = colour(t.get("category"))
        if rgb != ICONS[folder.name][0]:
            sys.exit(f"{folder.name}: its category {t.get('category')!r} has another colour than its icon")
        edition = "Enterprise" if "account_reports" in t["depends"] else "Community and Enterprise"
        jobs.append((folder, rgb, f"Odoo 19  \u00b7  {edition}  \u00b7  Odoo Online"))
    with tempfile.TemporaryDirectory() as tmp:
        bad = draw(jobs, argv[0] == "icons", Path(tmp))
        if bad:
            sys.exit("text does not fit, nothing written:\n" + "\n".join(bad))
        for folder, _, _ in jobs:
            desc = folder / "static" / "description"
            if argv[0] == "icons":
                shutil.copyfile(Path(tmp) / f"{folder.name}.png", desc / "icon.png")
            shutil.copyfile(Path(tmp) / f"{folder.name}_cover.png", desc / "cover.png")
    print(f"{argv[0]} drawn for {len(folders)} modules")


if __name__ == "__main__":
    main(sys.argv[1:])
