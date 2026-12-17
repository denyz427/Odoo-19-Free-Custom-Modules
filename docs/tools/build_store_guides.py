"""Copies the user guides into their modules, as HTML pages the store description can link to.

The Odoo Apps store only allows links to files of a module's own static/description folder, so each guide of
docs/guides/*.md listed below is written there as a plain HTML page. Run it again after changing a guide.
Needs the Python package "markdown".  Usage: python docs/tools/build_store_guides.py
"""
import os
import re
import shutil

import markdown

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# guide file -> (module, file name in static/description)
GUIDES = {
    "dm_transaction_seal_guide.md": ("dm_transaction_seal", "guide.html"),
}
# Files a guide links to that are not put in a module: the link becomes plain text.
NOT_BUNDLED = r"(?:(?:\.\./)+README\.md|dm_access_control_technical_guide\.md)"
PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<style>
body {{ font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; max-width: 62rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.55; color: #212529; }}
table {{ border-collapse: collapse; margin: 1rem 0; }}
th, td {{ border: 1px solid #ced4da; padding: .3rem .6rem; vertical-align: top; }}
th {{ background: #f1f3f5; }}
code {{ background: #f1f3f5; padding: 0 .2rem; }}
pre {{ background: #f1f3f5; padding: .7rem; overflow: auto; }}
pre code {{ padding: 0; }}
img {{ max-width: 100%; border: 1px solid #ced4da; }}
blockquote {{ border-left: 4px solid #ced4da; margin-left: 0; padding-left: 1rem; color: #495057; }}
</style>
</head>
<body>
{body}
</body>
</html>
"""


def heading_id(value, separator):
    """Heading id the way GitHub makes it (every space becomes a hyphen), so the guides' own links work."""
    return re.sub(r"[^\w\- ]", "", value.strip().lower()).replace(" ", separator)


def main():
    for source, (module, target) in GUIDES.items():
        with open(os.path.join(REPO, "docs", "guides", source), encoding="utf-8") as f:
            text = f.read()
        folder = os.path.join(REPO, module, "static", "description")
        for other, (_module, other_target) in GUIDES.items():
            text = re.sub(r"\]\(<?" + re.escape(other) + r"(#[^)>]*)?>?\)",
                          lambda m, t=other_target: f"]({t}{m.group(1) or ''})", text)
        text = re.sub(r"\[([^\]]+)\]\(<?" + NOT_BUNDLED + r"[^)]*\)", r"\1", text)
        for picture in sorted(set(re.findall(r"\]\(img/([^)]+)\)", text))):
            copy = "guide_" + picture
            shutil.copyfile(os.path.join(REPO, "docs", "guides", "img", picture), os.path.join(folder, copy))
            text = text.replace(f"](img/{picture})", f"]({copy})")
        body = markdown.markdown(text, extensions=["tables", "fenced_code", "toc", "sane_lists"],
                                 extension_configs={"toc": {"slugify": heading_id}})
        # A pipe inside a table cell is written \| in Markdown; inside code the backslash would be shown.
        body = re.sub(r"<code>[^<]*</code>", lambda m: m.group(0).replace("\\|", "|"), body)
        title = re.sub(r"[`*]", "", re.search(r"^# (.+)$", text, re.M).group(1).strip())
        with open(os.path.join(folder, target), "w", encoding="utf-8", newline="\n") as f:
            f.write(PAGE.format(title=title, body=body))
        print(f"{module}/static/description/{target}")


if __name__ == "__main__":
    main()
