"""The opening's title card: the picture the screen lights up with at 8 s (public/pictures/title.webp).

Host Python + Pillow: python art/opening/title_card.py. Font: Big Shoulders Display (SIL OFL 1.1, see
CREDITS.md), downloaded to art/opening/raw/font/; it is only used here, never shipped to the browser.
2.39:1 like the Scope picture it replaces: a warm, dim projected-light falloff, the wordmark with wide
tracking, one quiet line under it, a little grain so it reads as projected film, not a UI slide.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
FONT = os.path.join(HERE, "raw", "font", "BigShouldersDisplay[wght].ttf")
OUT = os.path.join(REPO, "public", "pictures", "title.webp")
W, H = 2048, 857                     # 2.39:1
WORD, LINE = "FOCALPASS", "SEE THE VIEW FROM YOUR SEAT BEFORE YOU BOOK"
INK = (244, 236, 222)


def font(size, weight):
    f = ImageFont.truetype(FONT, size)
    f.set_variation_by_axes([weight])
    return f


def tracked(draw, text, f, cy, spacing, fill):
    widths = [draw.textlength(ch, font=f) for ch in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x = (W - total) / 2
    for ch, w in zip(text, widths):
        draw.text((x, cy), ch, font=f, fill=fill, anchor="lm")
        x += w + spacing


def main():
    img = Image.new("RGB", (W, H), (10, 9, 8))
    # projected-light falloff: a soft warm ellipse, brighter in the middle
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((W * 0.12, H * 0.05, W * 0.88, H * 0.95), fill=46)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    img = Image.composite(Image.new("RGB", (W, H), (58, 48, 38)), img, glow)
    d = ImageDraw.Draw(img)
    # the wordmark keeps to the middle ~45% of the picture: from Row F a portrait phone sees only the
    # middle ~60% of the screen's width, and the title is the peak of the opening
    tracked(d, WORD, font(200, 800), H * 0.47, 24, INK)
    rule_y = H * 0.64
    d.line((W * 0.45, rule_y, W * 0.55, rule_y), fill=(160, 140, 112), width=3)
    tracked(d, LINE, font(34, 500), H * 0.72, 7, (196, 184, 164))
    # film grain
    grain = Image.effect_noise((W, H), 22).filter(ImageFilter.GaussianBlur(0.6))
    img = Image.blend(img, Image.merge("RGB", (grain, grain, grain)), 0.035)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bbox = Image.eval(img.convert("L"), lambda v: 255 if v > 120 else 0).getbbox()
    assert bbox and bbox[0] >= W * 0.25 and bbox[2] <= W * 0.75, ("title wider than the middle half", bbox)
    img.save(OUT, "WEBP", quality=82, method=6)
    print(OUT, os.path.getsize(OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
