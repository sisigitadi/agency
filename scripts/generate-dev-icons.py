#!/usr/bin/env python3
"""
Generate Developer Mode PWA icons aligned with Agency Hub Studio Kraft & Ink palette.
Outputs:
  assets/img/dev-icon-192.png
  assets/img/dev-icon-512.png
  assets/img/dev-icon-maskable-512.png
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
IMG_DIR = ROOT / 'assets' / 'img'

KRAFT = (196, 154, 108, 255)       # #C49A6C
KRAFT_DEEP = (166, 124, 82, 255)   # #A67C52
PAPER = (250, 246, 236, 255)       # #FAF6EC
INK = (27, 23, 18, 255)            # #1B1712
RUST = (154, 52, 18, 255)          # #9A3412
RULE_LINE = (212, 224, 235, 255)   # ruled notebook line


def load_font(size: int, bold: bool = True):
    candidates = [
        'C:/Windows/Fonts/georgiab.ttf' if bold else 'C:/Windows/Fonts/georgia.ttf',
        'C:/Windows/Fonts/arialbd.ttf' if bold else 'C:/Windows/Fonts/arial.ttf',
        'C:/Windows/Fonts/segoeuib.ttf' if bold else 'C:/Windows/Fonts/segoeui.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ]
    for path in candidates:
        p = Path(path)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size)
            except Exception:
                pass
    return ImageFont.load_default()


def render_icon(target_size: int, maskable: bool = False) -> Image.Image:
    # Oversample 4x for crisp geometric shapes
    scale = 4
    s = target_size * scale
    img = Image.new('RGBA', (s, s), KRAFT if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    margin = int(s * (0.14 if maskable else 0.05))
    inner_left = margin
    inner_top = margin
    inner_right = s - margin
    inner_bottom = s - margin

    # Outer Kraft cover
    border_w = max(4, int(s * 0.025))
    if not maskable:
        draw.rectangle([inner_left, inner_top, inner_right, inner_bottom], fill=KRAFT, outline=INK, width=border_w)
    else:
        draw.rectangle([0, 0, s, s], fill=KRAFT)
        draw.rectangle([inner_left, inner_top, inner_right, inner_bottom], fill=KRAFT_DEEP, outline=INK, width=border_w)

    # Inner ruled paper sheet
    pad = int(s * (0.045 if maskable else 0.06))
    p_left = inner_left + pad
    p_top = inner_top + pad
    p_right = inner_right - pad
    p_bottom = inner_bottom - pad
    draw.rectangle([p_left, p_top, p_right, p_bottom], fill=PAPER, outline=INK, width=border_w)

    # Ruled blue lines inside sheet
    line_step = max(12, (p_bottom - p_top) // 7)
    line_w = max(2, int(s * 0.005))
    y = p_top + line_step
    while y < p_bottom - int(line_step * 0.5):
        draw.line([(p_left + border_w, y), (p_right - border_w, y)], fill=RULE_LINE, width=line_w)
        y += line_step

    # Kraft top strip bar with staples feel
    bar_h = int((p_bottom - p_top) * 0.24)
    draw.rectangle([p_left, p_top, p_right, p_top + bar_h], fill=INK)

    # DEV badge text in top header bar
    font_top = load_font(int(bar_h * 0.62), bold=True)
    top_text = 'DEV'
    tb = draw.textbbox((0, 0), top_text, font=font_top)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    tx = (p_left + p_right - tw) // 2 - tb[0]
    ty = p_top + (bar_h - th) // 2 - tb[1]
    draw.text((tx, ty), top_text, font=font_top, fill=PAPER)

    # Central stamped "</>" terminal/studio mark
    center_top = p_top + bar_h
    center_h = p_bottom - center_top
    stamp_pad_x = int((p_right - p_left) * 0.14)
    stamp_pad_y = int(center_h * 0.18)
    s_left = p_left + stamp_pad_x
    s_right = p_right - stamp_pad_x
    s_top = center_top + stamp_pad_y
    s_bottom = p_bottom - stamp_pad_y
    draw.rectangle([s_left, s_top, s_right, s_bottom], fill=PAPER, outline=RUST, width=max(4, int(s * 0.02)))

    font_main = load_font(int((s_bottom - s_top) * 0.62), bold=True)
    sym = '</>'
    sb = draw.textbbox((0, 0), sym, font=font_main)
    sw, sh = sb[2] - sb[0], sb[3] - sb[1]
    sx = (s_left + s_right - sw) // 2 - sb[0]
    sy = (s_top + s_bottom - sh) // 2 - sb[1]
    draw.text((sx, sy), sym, font=font_main, fill=RUST)

    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def main():
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    render_icon(192, maskable=False).save(IMG_DIR / 'dev-icon-192.png', format='PNG', optimize=True)
    render_icon(512, maskable=False).save(IMG_DIR / 'dev-icon-512.png', format='PNG', optimize=True)
    render_icon(512, maskable=True).save(IMG_DIR / 'dev-icon-maskable-512.png', format='PNG', optimize=True)
    print('DEV_PWA_ICONS_GENERATED_OK')


if __name__ == '__main__':
    main()
