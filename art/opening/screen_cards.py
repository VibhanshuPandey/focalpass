"""The showcase's screen cards (spec 2026-12-06 showcase v2): pictures the cinema screen shows on the home page.

Host Python + Pillow: python art/opening/screen_cards.py -> public/pictures/{scroll,facts,yourturn}.webp.
Same look as title_card.py (Big Shoulders Display, SIL OFL 1.1; 2048x857 = 2.39:1; warm projected-light falloff;
a little grain), so the screen reads as projected film, not a UI slide. Text keeps to the middle 60% of the
width: a portrait phone sees less of the screen's sides.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from title_card import FONT, H, INK, W, font, tracked  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(REPO, "public", "pictures")
GOLD = (245, 197, 66)
QUIET = (196, 184, 164)


def base():
    img = Image.new("RGB", (W, H), (10, 9, 8))
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((W * 0.12, H * 0.05, W * 0.88, H * 0.95), fill=46)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    return Image.composite(Image.new("RGB", (W, H), (58, 48, 38)), img, glow)


def finish(img, name):
    grain = Image.effect_noise((W, H), 22).filter(ImageFilter.GaussianBlur(0.6))
    img = Image.blend(img, Image.merge("RGB", (grain, grain, grain)), 0.035)
    bbox = Image.eval(img.convert("L"), lambda v: 255 if v > 120 else 0).getbbox()
    assert bbox and bbox[0] >= W * 0.2 and bbox[2] <= W * 0.8, (name, "text wider than the middle 60%", bbox)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".webp")
    img.save(path, "WEBP", quality=82, method=6)
    print(path, os.path.getsize(path))


def centered(d, text, f, cx, cy, fill, spacing=0):
    widths = [d.textlength(ch, font=f) for ch in text]
    x = cx - (sum(widths) + spacing * (len(text) - 1)) / 2
    for ch, w in zip(text, widths):
        d.text((x, cy), ch, font=f, fill=fill, anchor="lm")
        x += w + spacing


def scroll():
    img = base()
    d = ImageDraw.Draw(img)
    tracked(d, "SCROLL TO TAKE A SEAT", font(122, 800), H * 0.42, 6, INK)
    tracked(d, "A SHORT TOUR: YOUR SEAT, A BAD ONE, THE BEST ONE", font(34, 500), H * 0.6, 6, QUIET)
    # a down chevron under the line
    cx, cy, s = W / 2, H * 0.76, 34
    d.line((cx - s, cy - s / 2, cx, cy + s / 2, cx + s, cy - s / 2), fill=GOLD, width=9, joint="curve")
    finish(img, "scroll")


def facts():
    img = base()
    d = ImageDraw.Draw(img)
    tracked(d, "MEASURED BY OTHER VIEW-FROM-SEAT PRODUCTS", font(30, 500), H * 0.2, 6, QUIET)
    cols = [("+7.6%", "MORE BOOKINGS"), ("1 TIER", "BETTER SEATS BOOKED"), ("~0", "REFUND REQUESTS")]
    for i, (fig, lab) in enumerate(cols):
        cx = W * (0.3 + 0.2 * i)
        centered(d, fig, font(150, 800), cx, H * 0.48, GOLD)
        centered(d, lab, font(34, 600), cx, H * 0.68, INK, spacing=3)
    finish(img, "facts")


def yourturn():
    img = base()
    d = ImageDraw.Draw(img)
    tracked(d, "YOUR TURN", font(220, 800), H * 0.45, 22, INK)
    rule_y = H * 0.64
    d.line((W * 0.45, rule_y, W * 0.55, rule_y), fill=(160, 140, 112), width=3)
    tracked(d, "PICK ANY SEAT ON THE MAP", font(40, 500), H * 0.73, 8, QUIET)
    finish(img, "yourturn")


def main():
    assert os.path.exists(FONT), FONT
    scroll()
    facts()
    yourturn()
    return 0


if __name__ == "__main__":
    sys.exit(main())
