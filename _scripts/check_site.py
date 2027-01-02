"""Validate the static Pages entry points and local references offline."""
import argparse
import base64
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import html5lib

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://www.edgard.org/"
WEBCAM = ROOT / "krakow-webcam"
APACHE_HEADER = b"\n\n                                 Apache License\n"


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


def hls_assets():
    package = ROOT / "_scripts/node_modules/hls.js"
    metadata = json.loads((package / "package.json").read_bytes())
    version = metadata["version"]
    if metadata["license"] != "Apache-2.0" or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise SystemExit("Review the hls.js version and license")
    script = (package / "dist/hls.min.js").read_bytes()
    notice = (package / "LICENSE").read_bytes().rstrip()
    sri = "sha384-" + base64.b64encode(hashlib.sha384(script).digest()).decode("ascii")
    return script, notice, f"vendor/hls.min.js?v={version}", sri


def update_hls():
    script, notice, src, sri = hls_assets()
    bundle = WEBCAM / "vendor/hls.min.js"
    license_path = WEBCAM / "vendor/hls.LICENSE.txt"
    page = WEBCAM / "index.html"
    for path in (bundle, license_path, page):
        if path.resolve() != path or not path.is_file():
            raise SystemExit(f"Expected a regular checkout file at {path}")
    _, header, terms = license_path.read_bytes().partition(APACHE_HEADER)
    html, count = re.subn(
        r'<script src="vendor/hls\.min\.js\?v=[0-9.]+" integrity="sha384-[A-Za-z0-9+/=]+"',
        f'<script src="{src}" integrity="{sri}"',
        page.read_text(encoding="utf-8"),
    )
    if not header or not terms.strip() or count != 1:
        raise SystemExit("Review the webcam script tag and Apache license before updating")
    bundle.write_bytes(script)
    license_path.write_bytes(notice + header + terms)
    page.write_text(html, encoding="utf-8")


def check_hls(doc):
    script, notice, src, sri = hls_assets()
    vendor = WEBCAM / "vendor"
    if (vendor / "hls.min.js").read_bytes() != script:
        raise SystemExit("Vendored hls.js differs from the locked package. Run task update-hls.")
    if not (vendor / "hls.LICENSE.txt").read_bytes().startswith(notice + APACHE_HEADER):
        raise SystemExit("Review the vendored hls.js notice and Apache license")
    sources = [
        (node.get("src"), node.get("integrity")) for node in doc.iter("script")
        if node.get("src", "").startswith("vendor/hls.min.js")
    ]
    if sources != [(src, sri)]:
        raise SystemExit("The hls.js cache key or integrity attribute is stale")


cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("--update-hls", action="store_true", help="Refresh the player before checking the site")
if cli.parse_args().update_hls:
    update_hls()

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
