#!/usr/bin/env python3
"""Generate root favicon/logo files from the canonical SA logo assets.

Usage: python3 scripts/generate-root-icons.py [output-dir]
Defaults to the repository root. The Pages workflow passes _site so the
binary icons are published at the site root without committing duplicates.
Uses Pillow when available (CI installs it) for a proper multi-size ICO;
falls back to embedding the 192px PNG in an ICO container.
"""
import base64
import io
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT
LOGO_192 = ROOT / "assets" / "img" / "logo-192.png"
LOGO_512 = ROOT / "assets" / "img" / "logo-512.png"


def ico_bytes(png_by_size):
    sizes = sorted(png_by_size)
    header = struct.pack("<HHH", 0, 1, len(sizes))
    offset = len(header) + 16 * len(sizes)
    entries = b""
    for size in sizes:
        data = png_by_size[size]
        entries += struct.pack(
            "<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset
        )
        offset += len(data)
    return header + entries + b"".join(png_by_size[s] for s in sizes)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    png192 = LOGO_192.read_bytes()
    if not png192.startswith(b"\x89PNG\r\n\x1a\n"):
        raise SystemExit("logo-192.png is not a PNG")

    shutil.copyfile(LOGO_512, OUT / "logo.png")

    try:
        from PIL import Image

        source = Image.open(LOGO_512).convert("RGBA")
        for name, size in (("favicon.png", 192), ("apple-touch-icon.png", 180)):
            source.resize((size, size), Image.LANCZOS).save(
                OUT / name, optimize=True
            )
        png_by_size = {}
        for size in (16, 32, 48, 64):
            buf = io.BytesIO()
            source.resize((size, size), Image.LANCZOS).save(buf, "PNG", optimize=True)
            png_by_size[size] = buf.getvalue()
        (OUT / "favicon.ico").write_bytes(ico_bytes(png_by_size))
    except ImportError:
        (OUT / "favicon.png").write_bytes(png192)
        (OUT / "apple-touch-icon.png").write_bytes(png192)
        (OUT / "favicon.ico").write_bytes(ico_bytes({192: png192}))

    # Self-contained SVG wrappers embedding the same SA logo.
    encoded = base64.b64encode(png192).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" '
        'role="img" aria-label="Agency Hub Studio">'
        "<title>Agency Hub Studio</title>"
        f'<image width="192" height="192" href="data:image/png;base64,{encoded}"/>'
        "</svg>\n"
    )
    (OUT / "favicon.svg").write_text(svg, encoding="utf-8")
    (OUT / "logo.svg").write_text(svg, encoding="utf-8")
    print(f"root icons written to {OUT}")


if __name__ == "__main__":
    main()
