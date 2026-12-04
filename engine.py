"""EMOJIFY mosaic engine: renders an emoji atlas and matches image regions by colour."""
import os
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

FONT_PATHS = [os.environ.get("EMOJI_FONT", ""),
              os.path.join(os.path.dirname(__file__), "fonts", "NotoColorEmoji.ttf"),
              "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf",
              "/System/Library/Fonts/Apple Color Emoji.ttc",
              "C:/Windows/Fonts/seguiemj.ttf"]
ATLAS_PX = 72
RANGES = {
    "faces": [(0x1F600, 0x1F64F), (0x1F910, 0x1F92F)],
    "animals": [(0x1F400, 0x1F43E), (0x1F980, 0x1F9AE)],
    "food": [(0x1F32D, 0x1F37F), (0x1F950, 0x1F96B)],
    "nature": [(0x1F300, 0x1F320), (0x1F330, 0x1F344), (0x1F3A0, 0x1F3C4)],
    "hearts": [(0x1F493, 0x1F49F), (0x1F7E0, 0x1F7EB), (0x1F534, 0x1F53D), (0x2B50, 0x2B50)],
}
RANGES["all"] = [r for k in ("faces", "animals", "food", "nature", "hearts") for r in RANGES[k]]
COLLECTIONS = list(RANGES)


class FontMissing(RuntimeError):
    pass


@lru_cache(maxsize=1)
def _font():
    for p in FONT_PATHS:
        if p and os.path.exists(p):
            for size in (109, 160, 136, 128, 96):
                try:
                    return ImageFont.truetype(p, size)
                except OSError:
                    continue
    raise FontMissing("No colour emoji font found. Put NotoColorEmoji.ttf in ./fonts or set EMOJI_FONT.")


@lru_cache(maxsize=None)
def atlas(collection):
    """List of RGBA ATLAS_PX x ATLAS_PX emoji glyph images for a collection."""
    font, out, seen = _font(), [], set()
    for lo, hi in RANGES[collection]:
        for cp in range(lo, hi + 1):
            if cp in seen:
                continue
            seen.add(cp)
            img = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
            ImageDraw.Draw(img).text((0, 0), chr(cp), font=font, embedded_color=True)
            bbox = img.getchannel("A").getbbox()
            if not bbox or (bbox[2] - bbox[0]) < 60:  # blank / missing glyph
                continue
            out.append(img.crop(bbox).resize((ATLAS_PX, ATLAS_PX), Image.LANCZOS))
    if len(out) < 8:
        raise FontMissing("Emoji font loaded but produced too few glyphs.")
    return out


def _signatures(glyphs, bg):
    """2x2 quadrant mean colours (12 dims) of each glyph composited on bg."""
    sigs = []
    for g in glyphs:
        base = Image.new("RGBA", g.size, bg + (255,))
        rgb = Image.alpha_composite(base, g).convert("RGB").resize((2, 2), Image.BOX)
        sigs.append(np.asarray(rgb, dtype=np.float32).reshape(-1))
    return np.stack(sigs)


def prepare(img, max_side=1600):
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(bg, img)
    img = img.convert("RGB")
    img.thumbnail((max_side, max_side), Image.LANCZOS)
    return img


def parse_color(s):
    s = (s or "").lstrip("#")
    if len(s) == 6:
        try:
            return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
        except ValueError:
            pass
    return (10, 8, 24)


def build(img, cols=60, collection="all", bg="#0a0818", boost=True):
    cols = max(12, min(160, int(cols)))
    glyphs = atlas(collection)
    w, h = img.size
    rows = max(1, round(cols * h / w))
    tile = max(12, min(64, 4096 // max(cols, rows)))
    if bg == "average":
        bgc = tuple(int(v) for v in img.resize((1, 1), Image.BOX).getpixel((0, 0)))
        bgc = tuple(v // 3 for v in bgc)
    else:
        bgc = parse_color(bg)
    src = img.resize((cols * 2, rows * 2), Image.BOX)
    if boost:  # slight contrast/saturation lift so emoji palette reads closer to photo
        src = ImageOps.autocontrast(src, cutoff=1)
    a = np.asarray(src, dtype=np.float32)  # (rows*2, cols*2, 3)
    cells = a.reshape(rows, 2, cols, 2, 3).transpose(0, 2, 1, 3, 4).reshape(rows * cols, 12)
    sigs = _signatures(glyphs, bgc)
    # squared distance via expansion: |c|^2 - 2c.s + |s|^2
    d = (cells ** 2).sum(1)[:, None] - 2 * cells @ sigs.T + (sigs ** 2).sum(1)[None, :]
    d += np.random.default_rng(7).uniform(0, 900, d.shape).astype(np.float32)  # variety among near-equal matches
    idx = d.argmin(1).reshape(rows, cols)
    tiles = [g.resize((tile, tile), Image.LANCZOS) for g in glyphs]
    canvas = Image.new("RGB", (cols * tile, rows * tile), bgc)
    for r in range(rows):
        for c in range(cols):
            t = tiles[idx[r, c]]
            canvas.paste(t, (c * tile, r * tile), t)
    return canvas, {"cols": cols, "rows": rows, "emojis": cols * rows, "unique": int(len(np.unique(idx)))}
