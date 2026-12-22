"""Build and verify the installable module package.

    python tools/build-release.py [--manifest-url URL --download-url URL] [--out dist]
    python tools/build-release.py --verify dist/sacred-obsidian-tarot-v0.1.0.zip

Writes dist/sacred-obsidian-tarot-v<version>.zip (module.json at the ZIP root, as Foundry's
installer expects) and dist/module.json (the release manifest to host next to it). The manifest
and download URLs are only added when given: the hosting location is an owner decision, and a
local install from the ZIP does not need them.

Only runtime files are packaged. The approved PNGs are copied byte for byte and checked against
the working copy. Verification re-opens the ZIP and checks every reference the module makes, the
deck manifest, that every image decodes at the approved size, that every audio file is Ogg, that
every script parses (node --check), and that nothing outside the allowlist slipped in.

Requires Pillow (for image decoding) and Node on PATH (for the syntax check).
"""
import argparse
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MODULE_ID = "sacred-obsidian-tarot"

# Everything the installed module needs, and nothing else.
INCLUDE_DIRS = ["scripts", "templates", "styles", "lang", "assets"]
INCLUDE_FILES = ["module.json", "CHANGELOG.md", "LICENSE", "README.md"]
PACKAGE_DOCS = {"docs/QUICK_GUIDE.md": "QUICK_GUIDE.md"}
ALLOWED = re.compile(r"^(module\.json|CHANGELOG\.md|LICENSE|README\.md|QUICK_GUIDE\.md|(scripts|templates|styles|lang|assets)/[A-Za-z0-9._\-/]+)$")
STORED = {".png", ".webp", ".ogg"}  # already compressed


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def package_files() -> dict[str, Path]:
    files: dict[str, Path] = {}
    for name in INCLUDE_FILES:
        files[name] = ROOT / name
    for src, dest in PACKAGE_DOCS.items():
        files[dest] = ROOT / src
    for folder in INCLUDE_DIRS:
        for path in sorted((ROOT / folder).rglob("*")):
            if path.is_file():
                files[path.relative_to(ROOT).as_posix()] = path
    # Owner decision 2026-12-22: Minor Arcana PNGs stay with the owner; their WebP copies ship.
    deck_dir = "assets/decks/sacred-obsidian"
    runtime = json.loads((ROOT / deck_dir / "runtime.json").read_text(encoding="utf-8"))
    for rel in runtime.get("originalsNotPackaged", []):
        files.pop(f"{deck_dir}/{rel}", None)
    missing = [name for name, path in files.items() if not path.is_file()]
    if missing:
        raise SystemExit(f"missing from the working copy: {missing}")
    return files


def release_manifest(manifest_url: str | None, download_url: str | None) -> dict:
    manifest = json.loads((ROOT / "module.json").read_text(encoding="utf-8"))
    if manifest_url:
        manifest["manifest"] = manifest_url
    if download_url:
        manifest["download"] = download_url
    return manifest


def build(out: Path, manifest_url: str | None, download_url: str | None) -> Path:
    manifest = release_manifest(manifest_url, download_url)
    out.mkdir(parents=True, exist_ok=True)
    target = out / f"{MODULE_ID}-v{manifest['version']}.zip"
    files = package_files()
    manifest_bytes = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    with zipfile.ZipFile(target, "w") as zf:
        for name, path in files.items():
            data = manifest_bytes if name == "module.json" else path.read_bytes()
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))  # repeatable builds
            info.compress_type = zipfile.ZIP_STORED if path.suffix in STORED else zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, data)
    (out / "module.json").write_bytes(manifest_bytes)
    return target


def verify(zip_path: Path) -> list[str]:
    problems: list[str] = []
    with zipfile.ZipFile(zip_path) as zf:
        names = set(zf.namelist())
        read = lambda n: zf.read(n)  # noqa: E731

        if zf.testzip() is not None:
            problems.append("ZIP CRC check failed")
        for name in names:
            if not ALLOWED.match(name) or ".." in name.split("/"):
                problems.append(f"unexpected file in package: {name}")

        if "module.json" not in names:
            return problems + ["module.json is not at the ZIP root"]
        manifest = json.loads(read("module.json"))
        for key in ("id", "title", "description", "version", "compatibility", "esmodules", "styles", "languages"):
            if key not in manifest:
                problems.append(f"module.json has no {key}")
        if manifest.get("id") != MODULE_ID:
            problems.append(f"module.json id is {manifest.get('id')!r}")
        for key in ("manifest", "download"):
            if key in manifest and not str(manifest[key]).startswith("https://") and not str(manifest[key]).startswith("http://localhost"):
                problems.append(f"module.json {key} is not an https URL: {manifest[key]}")
        referenced = [*manifest.get("esmodules", []), *manifest.get("styles", []), *[lang["path"] for lang in manifest.get("languages", [])]]
        for ref in referenced:
            if ref not in names:
                problems.append(f"module.json references a missing file: {ref}")

        # Every import between scripts resolves inside the package.
        for name in sorted(n for n in names if n.endswith(".mjs")):
            for spec in re.findall(r"^\s*(?:import|export)[^;]*?from\s+[\"']([^\"']+)[\"']", read(name).decode("utf-8"), re.M):
                if spec.startswith("."):
                    resolved = (Path(name).parent / spec).as_posix()
                    parts: list[str] = []
                    for part in resolved.split("/"):
                        if part == "..":
                            parts.pop()
                        elif part != ".":
                            parts.append(part)
                    if "/".join(parts) not in names:
                        problems.append(f"{name}: import {spec} does not resolve")
                else:
                    problems.append(f"{name}: non-relative import {spec} (no external dependencies allowed)")

        # Templates and audio paths named in code exist.
        for name in sorted(n for n in names if n.endswith(".mjs")):
            text = read(name).decode("utf-8")
            for tpl in re.findall(rf"modules/{MODULE_ID}/(templates/[A-Za-z0-9._\-/]+\.hbs)", text):
                if tpl not in names:
                    problems.append(f"{name}: template {tpl} missing")
            if re.search(r"https?://(?!localhost)", text):
                problems.append(f"{name}: contains an external URL")

        # Deck manifest, approved originals and runtime derivatives.
        deck_dir = "assets/decks/sacred-obsidian"
        deck = json.loads(read(f"{deck_dir}/deck.json"))
        size = (deck["imageWidth"], deck["imageHeight"])
        ids = [card["id"] for card in deck["cards"]]
        minors = [card for card in deck["cards"] if card.get("arcana") == "minor"]
        if len(ids) != 78 or len(set(ids)) != 78 or len(minors) != 56:
            problems.append(f"deck has {len(ids)} cards / {len(set(ids))} unique ids / {len(minors)} minor")
        runtime = json.loads(read(f"{deck_dir}/runtime.json")) if f"{deck_dir}/runtime.json" in names else {"derivatives": {}}
        kept_back = set(runtime.get("originalsNotPackaged", []))
        if kept_back != {card["image"] for card in minors}:
            problems.append("runtime.json originalsNotPackaged is not exactly the Minor Arcana PNGs")
        originals = [rel for rel in [deck["cardBack"], *[card["image"] for card in deck["cards"]]] if rel not in kept_back]
        for rel in kept_back:
            if f"{deck_dir}/{rel}" in names:
                problems.append(f"{rel}: owner-kept original was packaged")
            if rel not in runtime["derivatives"]:
                problems.append(f"{rel}: no runtime derivative, so the card has no image")
        images = [*originals, *runtime["derivatives"].values()]
        for rel in images:
            name = f"{deck_dir}/{rel}"
            if name not in names:
                problems.append(f"image missing: {name}")
                continue
            data = read(name)
            try:
                with Image.open(io.BytesIO(data)) as im:
                    im.load()
                    if im.size != size:
                        problems.append(f"{name}: {im.size} instead of {size}")
            except Exception as err:  # noqa: BLE001
                problems.append(f"{name}: does not decode ({err})")
        for rel in originals:
            if sha256(read(f"{deck_dir}/{rel}")) != sha256((ROOT / deck_dir / rel).read_bytes()):
                problems.append(f"{rel}: packaged PNG differs from the approved original")

        catalog = json.loads(read("assets/audio/catalog.json"))
        for cue in catalog["cues"]:
            name = f"assets/audio/{cue['file']}"
            if name not in names:
                problems.append(f"audio missing: {name}")
            elif read(name)[:4] != b"OggS":
                problems.append(f"{name}: not an Ogg file")

        # Every script parses.
        with tempfile.TemporaryDirectory() as tmp:
            zf.extractall(tmp)
            for name in sorted(n for n in names if n.endswith(".mjs")):
                result = subprocess.run(["node", "--check", str(Path(tmp) / name)], capture_output=True, text=True)
                if result.returncode != 0:
                    problems.append(f"{name}: node --check failed: {result.stderr.strip()[:300]}")
    return problems


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "dist"))
    parser.add_argument("--manifest-url")
    parser.add_argument("--download-url")
    parser.add_argument("--verify", help="verify an existing ZIP instead of building")
    args = parser.parse_args()
    if shutil.which("node") is None:
        raise SystemExit("node is required for the syntax check")

    zip_path = Path(args.verify) if args.verify else build(Path(args.out), args.manifest_url, args.download_url)
    problems = verify(zip_path)
    with zipfile.ZipFile(zip_path) as zf:
        count = len(zf.namelist())
    print(f"{zip_path}: {count} files, {zip_path.stat().st_size / 1e6:.1f} MB, sha256 {sha256(zip_path.read_bytes())}")
    if problems:
        print("\n".join(f"PROBLEM  {p}" for p in problems))
        sys.exit(1)
    print("verified: references, imports, deck, images, audio and script syntax all OK")


if __name__ == "__main__":
    main()
