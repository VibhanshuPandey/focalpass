import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import harness  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PIC = os.path.join(ROOT, "public", "pictures", "screen.webp")
W, H, FLAT_W = 2390, 1000, 1850


def _lum(img, x0=0, x1=None):
    """Mean Rec. 709 luminance of the sRGB-encoded pixels in columns x0..x1 (0..1)."""
    x1 = x1 or img.size[0]
    w, h = img.size
    px = img.pixels[:]  # linear floats in Blender; convert back to display-referred sRGB
    def enc(c):
        return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    total, n = 0.0, 0
    for y in range(0, h, 10):
        row = y * w * 4
        for x in range(x0, x1, 10):
            i = row + x * 4
            total += 0.2126 * enc(px[i]) + 0.7152 * enc(px[i + 1]) + 0.0722 * enc(px[i + 2])
            n += 1
    return total / n


def _img():
    assert os.path.isfile(PIC), PIC
    img = bpy.data.images.load(PIC, check_existing=True)
    img.colorspace_settings.name = "sRGB"
    return img


def test_size_and_weight():
    img = _img()
    assert tuple(img.size) == (W, H), tuple(img.size)
    assert os.path.getsize(PIC) <= 300 * 1024, os.path.getsize(PIC)


def test_bright_enough_to_read_not_washed_out():
    lum = _lum(_img())
    assert 0.35 <= lum <= 0.65, lum


def test_subject_inside_the_flat_crop():
    img = _img()
    full = _lum(img)
    x0 = (W - FLAT_W) // 2
    centre = _lum(img, x0, x0 + FLAT_W)
    assert abs(centre - full) <= 0.1, (centre, full)


harness.run(globals())
