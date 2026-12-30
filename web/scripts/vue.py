"""Prépare la pièce du haut de page : le paysage vu par la fenêtre, et les rendus de fenetre.blender.py en WebP.

python web/scripts/vue.py <dossier des rendus> <public/images/webapp/hero>
Rendus attendus : large-jour.png, large-nuit.png, haut-jour.png, haut-nuit.png. Dépend de Pillow.
"""
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

rendus, hero = sys.argv[1:3]
P = 700  # hauteur du téléphone, en px
N = round(1.8 * P)
hexa = lambda c: tuple(int(c[i : i + 2], 16) for i in (1, 3, 5))
CIEL = {"jour": ("#f4fafd", "#c9e0ec"), "nuit": ("#0b1f2a", "#2a637d")}
LUNE = {"jour": (255, 255, 255, 255), "nuit": (234, 246, 252, 255)}
# La lumière reste dans le creux de la crête, à droite du téléphone.
LX, LY = N / 2 + 0.41 * P, N / 2 - 0.2 * P
W = 2.15 * P
K = W / 2400


def fondu(size, color, power):
    """Halo : du centre plein au bord transparent."""
    small = Image.new("L", (128, 128))
    small.putdata([round(255 * power * max(0, 1 - ((x - 63.5) ** 2 + (y - 63.5) ** 2) ** 0.5 / 63.5) ** 2) for y in range(128) for x in range(128)])
    halo = Image.new("RGBA", (size, size), color)
    halo.putalpha(small.resize((size, size), Image.BICUBIC))
    return halo


for mode in ("jour", "nuit"):
    haut, bas = (hexa(c) for c in CIEL[mode])
    im = Image.new("RGBA", (N, N))
    for y in range(N):
        t = min(1, y / LY)
        im.paste((*(round(a + (b - a) * t) for a, b in zip(haut, bas)), 255), (0, y, N, y + 1))
    at = (round(LX - 0.604 * W), round(LY - 0.195 * 1602 * K))
    plan = lambda i: Image.open(f"{hero}/plan{i}-{mode}.webp").convert("RGBA").resize((round(W), round(1602 * K)), Image.LANCZOS)

    def pose(layer, x, y):
        full = Image.new("RGBA", im.size)
        full.paste(layer, (x, y))
        im.alpha_composite(full)

    # Le haut de la photo se fond dans le ciel, pour ne pas laisser de bande.
    loin = plan(0)
    voile = Image.new("L", loin.size, 255)
    fin = round(0.19 * loin.height)
    for y in range(fin):
        voile.paste(round(255 * (y / fin) ** 2), (0, y, loin.width, y + 1))
    loin.putalpha(ImageChops.multiply(loin.getchannel("A"), voile))
    pose(loin, *at)
    r = 58
    size = r * 6
    pose(fondu(size, LUNE[mode], 0.7 if mode == "jour" else 0.4), round(LX - size / 2), round(LY - size / 2))
    disc = Image.new("L", (r * 8, r * 8))
    ImageDraw.Draw(disc).ellipse([0, 0, r * 8 - 1, r * 8 - 1], fill=255)
    disc = disc.resize((r * 2, r * 2), Image.LANCZOS)
    moon = Image.new("RGBA", disc.size, LUNE[mode])
    moon.putalpha(disc)
    pose(moon, round(LX - r), round(LY - r))
    for i in (1, 2, 3, 4):
        pose(plan(i), *at)
    im.convert("RGB").filter(ImageFilter.GaussianBlur(0.8)).save(f"{hero}/vue-{mode}.webp", quality=82, method=6)
    for forme in ("large", "haut"):
        src = f"{rendus}/{forme}-{mode}.png"
        if os.path.exists(src):
            Image.open(src).save(f"{hero}/piece-{forme}-{mode}.webp", quality=80, alpha_quality=90, method=6)
