"""Create, validate, test and package independent userscripts."""

import argparse
import re
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
DIST = ROOT / "dist"
SLUG = r"[a-z0-9]+(?:-[a-z0-9]+)*"
VERSION = r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)"


def directory(slug):
    if not re.fullmatch(SLUG, slug):
        raise ValueError(
            f"Invalid script ID: {slug!r}. Use lowercase words separated by hyphens."
        )
    path = SCRIPTS / slug
    if path.is_symlink():
        raise ValueError("Script directories must not be symlinks")
    return path


def update_url(slug):
    return f"https://raw.githubusercontent.com/ph433/userscripts/main/scripts/{slug}/{slug}.user.js"


def create(slug, name, match):
    path = directory(slug)
    if not name.strip() or name.splitlines() != [name]:
        raise ValueError("Provide a single-line display name")
    if not re.fullmatch(r"https?://[^/\s]+/\S*", match):
        raise ValueError("Provide a URL pattern, for example https://example.com/*")
    path.mkdir()
    source = f"""// ==UserScript==
// @name         {name}
// @namespace    https://github.com/ph433/userscripts/{slug}
// @version      0.1.0
// @updateURL    {update_url(slug)}
// @downloadURL  {update_url(slug)}
// @description  {name}
// @match        {match}
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {{
  'use strict';

  // TODO: Add script behavior here.
}})();
"""
    (path / f"{slug}.user.js").write_text(source, encoding="utf-8")
    (path / "README.md").write_text(
        f"# {name}\n\nPhạm vi chạy `{match}`\n\n[Mã nguồn](./{slug}.user.js)\n",
        encoding="utf-8",
    )
    (path / "CHANGELOG.md").write_text(
        "# Lịch sử thay đổi\n\n## 0.1.0\n\n- Khởi tạo script.\n", encoding="utf-8"
    )
    print(f"Created {path}")


def check(slug):
    path = directory(slug)
    source = path / f"{slug}.user.js"
    if list(path.glob("*.user.js")) != [source]:
        raise ValueError(f"Expected exactly one {source.name} in {path}")
    text = source.read_text(encoding="utf-8")
    header, end, _ = text.partition("// ==/UserScript==")
    if not text.startswith("// ==UserScript==") or not end:
        raise ValueError(f"{slug}: missing metadata block")
    fields = {}
    for key, value in re.findall(r"^//[ \t]+@(\S+)[ \t]+(.+)$", header, re.MULTILINE):
        fields.setdefault(key, []).append(value.strip())
    for key in ["name", "namespace", "version", "description"]:
        if len(fields.get(key, [])) != 1 or not fields[key][0]:
            raise ValueError(f"{slug}: expected one @{key}")
    if not fields.get("match") or not fields.get("grant"):
        raise ValueError(f"{slug}: missing @match or @grant")
    for key in ("updateURL", "downloadURL"):
        if fields.get(key) != [update_url(slug)]:
            raise ValueError(f"{slug}: expected one @{key} pointing to {update_url(slug)}")
    version = fields["version"][0]
    if not re.fullmatch(VERSION, version):
        raise ValueError(f"{slug}: expected @version X.Y.Z")
    for file in [source, path / "README.md", path / "CHANGELOG.md"]:
        if file.is_symlink() or not file.is_file() or not file.stat().st_size:
            raise ValueError(f"Missing or unsafe release file: {file}")
    if (
        f"## {version}"
        not in (path / "CHANGELOG.md").read_text(encoding="utf-8").splitlines()
    ):
        raise ValueError(f"{slug}: add a '## {version}' changelog section")
    subprocess.run(["node", "--check", str(source)], check=True)
    return version


def build(slug, tag=None):
    version = check(slug)
    expected = f"{slug}/v{version}"
    if tag is not None and tag != expected:
        raise ValueError(f"Tag mismatch: expected {expected}, got {tag}")
    path = directory(slug)
    dest = DIST / slug
    dest.mkdir(parents=True, exist_ok=True)
    script = dest / f"{slug}.user.js"
    script.write_bytes((path / script.name).read_bytes())
    package = dest / f"{slug}.zip"
    with ZipFile(package, "w") as archive:
        for file in [script, path / "README.md", path / "CHANGELOG.md"]:
            info = ZipInfo(file.name)
            info.external_attr = 0o100644 << 16
            archive.writestr(info, file.read_bytes(), compress_type=ZIP_DEFLATED)
    sums = "".join(
        f"{sha256(file.read_bytes()).hexdigest()}  {file.name}\n"
        for file in (script, package)
    )
    (dest / "SHA256SUMS").write_bytes(sums.encode("ascii"))
    print(f"Built {expected} in {dest}", flush=True)
    return version


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    new = commands.add_parser(
        "new", help="Create a new script without overwriting an existing one"
    )
    new.add_argument("id")
    new.add_argument("--name", required=True)
    new.add_argument("--match", required=True)
    for command in ["check", "test", "build"]:
        sub = commands.add_parser(command)
        sub.add_argument("id", nargs="?", help="Omit to select every script")
        if command == "build":
            sub.add_argument("--tag", help="Validate and package only ID/vX.Y.Z")
    args = parser.parse_args()
    if args.command == "new":
        create(args.id, args.name, args.match)
        return
    tag = getattr(args, "tag", None)
    if tag is not None:
        if not re.fullmatch(f"{SLUG}/v{VERSION}", tag):
            raise ValueError("Use ID/vX.Y.Z for release tags")
        args.id = args.id or tag.split("/")[0]
    selected = (
        [args.id]
        if args.id
        else sorted(
            p.name
            for p in SCRIPTS.iterdir()
            if p.is_dir() and not p.name.startswith(".")
        )
    )
    if not selected:
        raise ValueError("No scripts found")
    for slug in selected:
        if args.command == "check":
            print(f"OK {slug} v{check(slug)}")
        else:
            build(slug, tag)
        if args.command == "test":
            for case in sorted((directory(slug) / "tests").glob("test_*.py")):
                subprocess.run([sys.executable, str(case)], cwd=ROOT, check=True)


if __name__ == "__main__":
    try:
        run()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
