"""Build runtime WebP derivatives of the approved deck PNGs.

The approved PNGs are read only and never modified. Output goes to
assets/decks/sacred-obsidian/runtime/ together with runtime.json, which the module reads to
decide which file to display. Deleting the runtime folder and runtime.json returns the module
to the original PNGs.

    python tools/build-runtime-images.py [--quality 88] [--force]

Existing derivatives are kept unless --force is given, so adding cards does not re-encode (and
change the bytes of) images already released.

Owner decision 2026-12-22: the Minor Arcana ship as WebP only. Their PNGs are the owner's
originals, kept locally (git-ignored) and listed in runtime.json as originalsNotPackaged, which
tools/build-release.py leaves out of the package.

Requires Pillow with WebP support.
"""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DECK = ROOT / "assets" / "decks" / "sacred-obsidian"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quality", type=int, default=88)
    parser.add_argument("--force", action="store_true", help="re-encode derivatives that already exist")
    args = parser.parse_args()

    manifest = json.loads((DECK / "deck.json").read_text(encoding="utf-8"))
    sources = [manifest["cardBack"], *[card["image"] for card in manifest["cards"]]]
    out_dir = DECK / "runtime"
    out_dir.mkdir(exist_ok=True)

    before = {src: sha256(DECK / src) for src in sources}
    derivatives, total_src, total_out = {}, 0, 0
    for src in sources:
        source = DECK / src
        target_rel = f"runtime/{Path(src).stem}.webp"
        target = DECK / target_rel
        with Image.open(source) as image:
            if image.size != (manifest["imageWidth"], manifest["imageHeight"]):
                raise SystemExit(f"{src}: unexpected size {image.size}")
            if args.force or not target.exists():
                image.save(target, "WEBP", quality=args.quality, method=6)
        with Image.open(target) as check:
            check.load()
            if check.size != (manifest["imageWidth"], manifest["imageHeight"]):
                raise SystemExit(f"{target_rel}: derivative changed dimensions")
        derivatives[src] = target_rel
        total_src += source.stat().st_size
        total_out += target.stat().st_size

    for src, digest in before.items():
        if sha256(DECK / src) != digest:
            raise SystemExit(f"{src}: source PNG changed during build")

    (DECK / "runtime.json").write_text(json.dumps({
        "schemaVersion": 1,
        "note": "Runtime derivatives of the approved PNGs. Originals are unchanged; packaged ones remain the fallback.",
        "format": "webp",
        "quality": args.quality,
        "sourceBytes": total_src,
        "derivativeBytes": total_out,
        "derivatives": derivatives,
        "originalsNotPackaged": [card["image"] for card in manifest["cards"] if card.get("arcana") == "minor"],
    }, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(derivatives)} files: {total_src / 1e6:.1f} MB PNG -> {total_out / 1e6:.2f} MB WebP (quality {args.quality})")


if __name__ == "__main__":
    main()
