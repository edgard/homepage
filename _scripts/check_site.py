"""Validate the static Pages entry points and local references offline."""
import base64
import hashlib
import json
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import html5lib

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://www.edgard.org/"


def local_file(source, reference):
    url = urlsplit(urljoin(ORIGIN + source, reference))
    if url.hostname != "www.edgard.org":
        return None
    target = ROOT / unquote(url.path).lstrip("/")
    if target.is_dir():
        target = target / "index.html"
    if not target.resolve().is_relative_to(ROOT) or not target.is_file():
        raise SystemExit(f"{source}: missing or invalid local resource {reference}")
    return target


def check_hls(doc):
    package = ROOT / "_scripts/node_modules/hls.js"
    version = json.loads((package / "package.json").read_bytes())["version"]
    script = (package / "dist/hls.min.js").read_bytes()
    vendor = ROOT / "krakow-webcam/vendor"
    if (vendor / "hls.min.js").read_bytes() != script:
        raise SystemExit("Vendored hls.js differs from the locked npm distribution")
    notice = (package / "LICENSE").read_bytes().rstrip()
    if not (vendor / "hls.LICENSE.txt").read_bytes().startswith(
        notice + b"\n\n                                 Apache License\n"
    ):
        raise SystemExit("Review the vendored hls.js notice and Apache license")
    sri = "sha384-" + base64.b64encode(hashlib.sha384(script).digest()).decode("ascii")
    sources = [
        (node.get("src"), node.get("integrity")) for node in doc.iter("script")
        if node.get("src", "").startswith("vendor/hls.min.js")
    ]
    if sources != [(f"vendor/hls.min.js?v={version}", sri)]:
        raise SystemExit("The hls.js cache key or integrity attribute is stale")


if (ROOT / "CNAME").read_text().strip() != "www.edgard.org":
    raise SystemExit("Expected www.edgard.org in CNAME")

for page in ("index.html", "krakow-webcam/index.html"):
    parser = html5lib.HTMLParser(strict=True, namespaceHTMLElements=False)
    doc = parser.parse((ROOT / page).read_text(encoding="utf-8"))
    if not doc.findtext("head/title", "").strip() or not len(doc.find("body")):
        raise SystemExit(f"{page}: missing title or body content")
    if page == "krakow-webcam/index.html":
        check_hls(doc)
    ids = {node.get("id") for node in doc.iter()}
    for node in doc.iter():
        for attr in ("src", "href"):
            ref = node.get(attr)
            if ref is None:
                continue
            target = local_file(page, ref)
            if ref.startswith("#") and ref[1:] and ref[1:] not in ids:
                raise SystemExit(f"{page}: missing fragment {ref}")
            if node.get("rel") == "manifest" and target:
                for icon in json.loads(target.read_text())["icons"]:
                    local_file(target.relative_to(ROOT).as_posix(), icon["src"])
