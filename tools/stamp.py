#!/usr/bin/env python3
"""stamp.py — gives every file of the site one shared version tag, written into index.html.

Browsers keep copies of files. After an update, a browser can pair a new file with an old copy of another, and the
page breaks. With the tag in each file's address (app.js?v=1a2b3c), a changed site is fetched fresh as a whole.
Run it after editing any file of the site:   python3 tools/stamp.py      (the local launcher runs it for you)
"""
import hashlib
import json
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
BEGIN, END = "<!-- stamp:begin (written by tools/stamp.py) -->", "<!-- stamp:end -->"


def main():
    files = sorted([SITE / "hero.html", *SITE.glob("css/*.css"), *SITE.glob("js/*.js"), *SITE.glob("js/pages/*.js")])
    h = hashlib.sha1()
    for f in files:
        h.update(f.relative_to(SITE).as_posix().encode()); h.update(f.read_bytes())
    v = h.hexdigest()[:10]
    mods = [f.relative_to(SITE).as_posix() for f in files if f.suffix == ".js" and f.name != "loader.js"]
    block = (f'{BEGIN}\n<link rel="stylesheet" href="css/app.css?v={v}">\n'
             f'<script type="importmap">{json.dumps({"imports": {"./" + m: "./" + m + "?v=" + v for m in mods}})}</script>\n{END}')
    p = SITE / "index.html"
    s = p.read_text(encoding="utf-8")
    a, b = s.index(BEGIN), s.index(END) + len(END)
    new = re.sub(r"\?v=[0-9a-f]+", "?v=" + v, s[:a] + block + s[b:])
    if new != s:
        p.write_text(new, encoding="utf-8")
    print(f"site version {v}" + ("" if new != s else " (unchanged)"))


if __name__ == "__main__":
    main()
