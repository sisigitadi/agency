"""
Generate branded Open Graph (1200x630 PNG) preview cards and static HTML entry routes
for mode previews or individual client brands.

Usage:
  python scripts/generate-client-og.py "PT Nusantara Jaya"
  python scripts/generate-client-og.py "Kopi Senja Roastery" --slug kopi-senja-roastery
"""

import argparse
import html
import os
import re
import textwrap
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS_DIR = r"C:\Windows\Fonts"
W, H = 1200, 630


def slugify(text):
    clean = re.sub(r"[^a-z0-9]+", "-", str(text or "").strip().lower())
    return clean.strip("-")


def rounded_rect_mask(size, radius):
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle([0, 0, size[0], size[1]], radius=radius, fill=255)
    return mask


def render_client_og_png(brand_name, out_png_path):
    f_serif_bold = os.path.join(FONTS_DIR, "georgiab.ttf")
    f_sans = os.path.join(FONTS_DIR, "segoeui.ttf")
    f_sans_bold = os.path.join(FONTS_DIR, "segoeuib.ttf")
    semi_candidate = os.path.join(FONTS_DIR, "seguisb.ttf")
    f_sans_semi = semi_candidate if os.path.exists(semi_candidate) else f_sans_bold
    f_mono = os.path.join(FONTS_DIR, "consolab.ttf")

    logo_src = Image.open(os.path.join(ROOT_DIR, "assets", "img", "logo-512.png")).convert("RGBA")

    img = Image.new("RGB", (W, H), "#F4ECE0")
    draw = ImageDraw.Draw(img)

    for x in range(28, W, 32):
        for y in range(28, H, 32):
            draw.ellipse([x - 1, y - 1, x + 1, y + 1], fill="#E1D5C4")

    accent = "#9A6B32"
    cx0, cy0, cx1, cy1 = 56, 48, W - 64, H - 56
    draw.rounded_rectangle([cx0 + 12, cy0 + 12, cx1 + 12, cy1 + 12], radius=24, fill=accent)
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=24, fill="#FFFDF9", outline="#1B1712", width=4)
    draw.rounded_rectangle([cx0 + 36, cy0 + 28, cx0 + 148, cy0 + 36], radius=4, fill=accent)

    lx, ly, lsize = cx0 + 44, cy0 + 54, 116
    draw.rounded_rectangle([lx + 4, ly + 4, lx + lsize + 4, ly + lsize + 4], radius=22, fill="#E8DDD0")
    draw.rounded_rectangle([lx, ly, lx + lsize, ly + lsize], radius=22, fill="#FFFFFF", outline="#1B1712", width=3)
    logo_fit = logo_src.resize((lsize - 16, lsize - 16), Image.LANCZOS)
    mask = rounded_rect_mask((lsize - 16, lsize - 16), 16)
    img.paste(logo_fit.convert("RGB"), (lx + 8, ly + 8), mask)

    font_brand = ImageFont.truetype(f_sans_bold, 30)
    font_sub = ImageFont.truetype(f_mono, 20)
    bx = lx + lsize + 26
    draw.text((bx, ly + 20), brand_name, font=font_brand, fill="#1B1712")
    draw.text((bx, ly + 62), "sigitadi.id", font=font_sub, fill="#6B5E50")

    font_pill = ImageFont.truetype(f_mono, 21)
    pill_text = "PORTAL KLIEN"
    tb = draw.textbbox((0, 0), pill_text, font=font_pill)
    pw = (tb[2] - tb[0]) + 36
    ph = (tb[3] - tb[1]) + 22
    px = cx1 - 44 - pw
    py = ly + 22
    draw.rounded_rectangle([px, py, px + pw, py + ph], radius=999, fill="#F7EBD8", outline=accent, width=2)
    draw.text((px + 18, py + 9), pill_text, font=font_pill, fill="#6C4517")

    font_title = ImageFont.truetype(f_serif_bold, 44)
    ty = ly + lsize + 24
    title_str = f"{brand_name}\nPortal Proyek Klien"
    draw.multiline_text((lx, ty), title_str, font=font_title, fill="#1B1712", spacing=10)

    mtb = draw.multiline_textbbox((lx, ty), title_str, font=font_title, spacing=10)
    dy = mtb[3] + 16

    font_desc = ImageFont.truetype(f_sans, 23)
    desc_str = (
        f"Pantau progres pengerjaan proyek {brand_name}, tinjau proposal SOW, "
        "unduh invoice resmi, dan tandatangani BAST secara transparan."
    )
    wrapped = "\n".join(textwrap.wrap(desc_str, width=80)[:3])
    draw.multiline_text((lx, dy), wrapped, font=font_desc, fill="#4A4137", spacing=8)

    chip_y = cy1 - 68
    draw.line([(lx, chip_y - 16), (cx1 - 44, chip_y - 16)], fill="#E6DCD0", width=2)
    font_chip = ImageFont.truetype(f_sans_semi, 18)
    cur_x = lx
    for chip in ["Progres Real-Time", "Proposal & Invoice", "Serah Terima BAST"]:
        cb = draw.textbbox((0, 0), chip, font=font_chip)
        cw = (cb[2] - cb[0]) + 28
        ch = 36
        draw.rounded_rectangle([cur_x, chip_y, cur_x + cw, chip_y + ch], radius=999, fill="#F5EFE6", outline="#D6C9B8", width=2)
        draw.text((cur_x + 14, chip_y + 7), chip, font=font_chip, fill="#2E261E")
        cur_x += cw + 14

    os.makedirs(os.path.dirname(out_png_path), exist_ok=True)
    img.save(out_png_path, format="PNG", optimize=True)


def write_client_og_html(brand_name, slug, img_filename, out_html_path):
    esc_brand = html.escape(brand_name, quote=True)
    title = f"{esc_brand} | Portal Proyek Klien"
    desc = (
        f"Pantau progres pengerjaan proyek {esc_brand}, tinjau proposal SOW, "
        "unduh invoice resmi, dan tandatangani BAST. Portal by sigitadi.id"
    )
    img_url = f"https://agency.sigitadi.id/assets/img/{img_filename}"
    portal_url = f"https://agency.sigitadi.id/?{slug}"

    content = f"""<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#C49A6C">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <link rel="canonical" href="{portal_url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{esc_brand} | Agency Hub Studio">
  <meta property="og:locale" content="id_ID">
  <meta property="og:url" content="{portal_url}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:image" content="{img_url}">
  <meta property="og:image:secure_url" content="{img_url}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Logo Agency Hub Studio untuk portal proyek klien {esc_brand}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{desc}">
  <meta name="twitter:image" content="{img_url}">
  <meta name="twitter:image:alt" content="Logo Agency Hub Studio untuk portal proyek klien {esc_brand}">
  <link rel="icon" type="image/png" sizes="192x192" href="../../assets/img/logo-192.png?v=20261218r147">
  <link rel="apple-touch-icon" href="../../assets/img/logo-192.png?v=20261218r147">
  <meta http-equiv="refresh" content="0;url=../../?{slug}">
  <script>
    (function () {{
      var dest = new URL('../../?{slug}', window.location.href);
      if (window.location.hash) dest.hash = window.location.hash;
      window.location.replace(dest.toString());
    }})();
  </script>
  <style>
    body {{ margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #FAF6F0; color: #1B1712; display: grid; place-items: center; min-height: 100vh; padding: 24px; }}
    .card {{ max-width: 480px; background: #FFFDF9; border: 2px solid #1B1712; border-radius: 16px; padding: 24px; box-shadow: 6px 6px 0 #9A6B32; text-align: center; }}
    .card img {{ width: 72px; height: 72px; border-radius: 14px; border: 2px solid #1B1712; }}
    .card h1 {{ font-size: 20px; margin: 14px 0 8px; }}
    .card p {{ font-size: 14px; line-height: 1.5; color: #4A4137; margin: 0 0 18px; }}
    .btn {{ display: inline-block; padding: 10px 18px; border-radius: 10px; background: #1B1712; color: #FFFDF9; text-decoration: none; font-weight: 600; font-size: 14px; }}
  </style>
</head>
<body>
  <main class="card">
    <img src="../../assets/img/logo-192.png" alt="Logo Agency Hub Studio" width="72" height="72">
    <h1>{esc_brand} - Portal Proyek Klien</h1>
    <p>{desc}</p>
    <a class="btn" href="../../?{slug}">Buka Portal {esc_brand}</a>
  </main>
</body>
</html>
"""
    os.makedirs(os.path.dirname(out_html_path), exist_ok=True)
    with open(out_html_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)


def main():
    parser = argparse.ArgumentParser(description="Generate static client OG card and entry page.")
    parser.add_argument("brand", help="Client brand or business name")
    parser.add_argument("--slug", default="", help="Optional URL slug override")
    args = parser.parse_args()

    slug = slugify(args.slug or args.brand)
    if not slug:
        raise SystemExit("Invalid brand or slug.")
    img_filename = f"og-client-{slug}.png"
    out_png = os.path.join(ROOT_DIR, "assets", "img", img_filename)
    out_html = os.path.join(ROOT_DIR, "client", slug, "index.html")

    render_client_og_png(args.brand.strip(), out_png)
    write_client_og_html(args.brand.strip(), slug, img_filename, out_html)
    print(f"Generated OG card: {out_png}")
    print(f"Generated OG page: {out_html}")
    print(f"Share URL: https://agency.sigitadi.id/client/{slug}/")


if __name__ == "__main__":
    main()
