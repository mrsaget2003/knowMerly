"""Découpe les deux photos du site en plans détourés, puis les met aux bleus de Merly.

python web/scripts/plans.py <montagnes.jpg> <fleurs.jpg> <dossier de sortie>
Sources et licence : CREDITS.md. Dépend de numpy et Pillow.
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

mont, fleurs, out = sys.argv[1:4]
W, H = 2400, 1602
rgb = np.asarray(Image.open(mont).convert("RGB").resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
K = W / 1300  # les repères sont relevés sur un aperçu de 1300 px
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
hexa = lambda c: np.array([int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)

RIDGES = {
    1: [(0, 193), (40, 176), (100, 167), (200, 170), (250, 183), (340, 195), (450, 203), (540, 195), (590, 188), (660, 194), (700, 205), (775, 228), (800, 220), (830, 200), (890, 180), (960, 180), (1000, 166), (1110, 155), (1200, 165), (1300, 193)],
    2: [(0, 292), (45, 290), (130, 289), (200, 296), (265, 314), (460, 307), (510, 298), (605, 304), (640, 283), (700, 284), (780, 299), (860, 321), (985, 316), (1060, 306), (1120, 313), (1200, 345), (1300, 388)],
    3: [(0, 270), (50, 296), (120, 328), (225, 341), (290, 298), (345, 284), (410, 294), (470, 325), (560, 358), (680, 391), (800, 390), (980, 389), (1055, 430), (1300, 520)],
    4: [(0, 537), (100, 562), (240, 602), (340, 594), (420, 580), (500, 558), (600, 523), (700, 498), (850, 467), (1000, 436), (1060, 427), (1200, 413), (1300, 410)],
}
# Portions cachées par le plan suivant : la photo n'en montre rien, on les reconstruit depuis leurs bords.
HIDDEN = {2: (258, 468), 3: (1040, 1300)}
yy = np.arange(H)[:, None]
lum = rgb @ LUM


def ridge(points, hidden=None):
    """Affine la ligne relevée à la main sur la plus forte marche de luminance."""
    x, y = np.array(points, np.float32).T * K
    guide = np.interp(np.arange(W), x, y)
    alpha = np.zeros((H, W), np.float32)
    line = guide.copy()
    for c in range(W):
        g = int(guide[c])
        a, b = max(0, g - 26), min(H, g + 26)
        col = lum[a:b, c]
        step = col[:-6] - col[6:]
        k = int(step.argmax())
        line[c] = a + k + 3 if step[k] > 0.025 else np.nan
    if hidden:
        a, b = (int(v * K) for v in hidden)
        line[a:b] = guide[a:b]
    known = ~np.isnan(line)
    line = np.interp(np.arange(W), np.arange(W)[known], line[known])
    # Un écart isolé est une erreur, pas un arbre.
    med = np.array([np.median(line[max(0, c - 40) : c + 41]) for c in range(W)])
    line = np.where(np.abs(line - med) > 14, med, line)
    for c in range(W):
        e = int(line[c])
        if hidden and hidden[0] * K <= c < hidden[1] * K:
            alpha[:, c] = np.clip(np.arange(H) - line[c] + 0.5, 0, 1)
            continue
        above = lum[max(0, e - 16) : max(1, e - 6), c].mean()
        below = lum[e + 4 : e + 14, c].mean() if e + 14 < H else lum[-1, c]
        span = max(above - below, 0.02)
        a = np.clip((above - lum[:, c]) / span * 1.25 - 0.12, 0, 1)
        a[: max(0, e - 14)] = 0
        a[e + 3 :] = 1
        alpha[:, c] = a
    return line, alpha


found = {k: ridge(v, HIDDEN.get(k)) for k, v in RIDGES.items()}


def fill(color, line):
    """Prolonge la brume d'un plan sous la crête suivante, là où la photo ne montre plus rien."""
    res = color.copy()
    # Ligne lissée par le haut : la brume démarre toujours au-dessus de la crête, sans marche visible.
    pad = np.pad(line, 60, "edge")
    line = np.array([pad[c : c + 121].min() for c in range(W)])
    line = np.convolve(np.pad(line, 60, "edge"), np.ones(121) / 121, "valid")
    e = np.clip(line.astype(int) - 14, 12, H - 1)
    base = np.stack([color[e[c] - 10 : e[c], c].mean(0) for c in range(W)])
    pad = np.pad(base, ((120, 120), (0, 0)), "edge")
    base = np.stack([np.convolve(pad[:, i], np.ones(241) / 241, "valid") for i in range(3)], 1)
    t = smooth((yy - (e[None, :] - 40)) / 40)[..., None]
    return res * (1 - t) + base[None] * t


def layer(k):
    if k == 4:
        return rgb
    color = fill(rgb, np.minimum.reduce([found[j][0] for j in range(k + 1, 5)]))
    if k in HIDDEN:
        a, b = (int(v * K) for v in HIDDEN[k])
        line = found[k][0]
        a, b = a - 6, min(b + 6, W)

        def profile(edge, c):
            """La colonne du bord, décalée pour partir de la crête de la colonne c."""
            strip = color[:, max(0, edge - 12) : edge + 12].mean(1)
            return strip[np.clip(np.arange(H) - int(line[c] - line[edge]), 0, H - 1)]

        for c in range(a, b):
            t = smooth((c - a) / (b - a)) if b < W else 0
            color[:, c] = profile(a, c) * (1 - t) + (profile(b, c) * t if b < W else 0)
    return color


# Teinte : la luminance de la photo garde le relief, la rampe donne les bleus de la charte.
RAMPS = {
    "jour": [(0, "#1B3D4F"), (0.22, "#2B5970"), (0.4, "#5590AD"), (0.58, "#94BDD2"), (0.75, "#B9D4E3"), (0.9, "#D5E6F0"), (1, "#E4F0F7")],
    "nuit": [(0, "#05090B"), (0.2, "#0B1A21"), (0.38, "#133140"), (0.56, "#1C465A"), (0.75, "#255A73"), (1, "#2A637D")],
}


def grade(color, name, lo=0.12, hi=0.86, keep=0.18):
    stops = RAMPS[name]
    l = np.clip((color @ LUM - lo) / (hi - lo), 0, 1)
    ramp = np.stack([np.interp(l, [s for s, _ in stops], [hexa(c)[i] for _, c in stops]) for i in range(3)], -1)
    if name == "nuit":
        keep = 0
    return np.clip(ramp * (1 - keep) + color * keep, 0, 1)


def save(color, alpha, name, sizes=((2400, ""), (1200, "-s")), q=82):
    im = np.dstack([color, alpha]) if alpha is not None else color
    im = Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8))
    for w, tag in sizes:
        im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(f"{out}/{name}{tag}.webp", quality=q, method=4, alpha_quality=90)


colors = {k: layer(k) for k in range(1, 5)}
for theme in RAMPS:
    for k in range(1, 5):
        line, alpha = found[k]
        color = grade(colors[k], theme)
        save(color, alpha, f"plan{k}-{theme}")
    # Le fond : crêtes lointaines, fondues vers le haut dans le ciel, qui est peint en CSS.
    back = grade(fill(rgb, found[1][0]), theme)
    save(back, np.broadcast_to(smooth(yy / (80 * K)), (H, W)).astype(np.float32), f"plan0-{theme}")

# Fleurs : le ciel est un dégradé bleu uni, on le retire par l'écart rouge-bleu.
f = np.asarray(Image.open(fleurs).convert("RGB").resize((W, 1600), Image.LANCZOS)).astype(np.float32) / 255
F = f.shape[0]
sky = np.median(f[: int(395 * K)], axis=1)
rows = np.arange(int(395 * K))
fit = np.stack([np.polyval(np.polyfit(rows, sky[:, i], 2), np.clip(np.arange(F), 0, 520 * K)) for i in range(3)], -1)[:, None, :]
blue = f[..., 2] - f[..., 0]
ref = (fit[..., 2] - fit[..., 0]) * 0.8
a = np.clip((1 - blue / ref) * 1.7, 0, 1)
yf = np.arange(F)[:, None] / K
a = np.maximum(a, smooth((yf - 535) / 60))
a *= smooth((yf - 392) / 8)
xx = np.arange(W)[None] / K
a[(xx > 770) & (xx < 875) & (yf < 415)] = 0
# À droite, une brume et une colline se mêlent aux tiges : on s'arrête avant.
right = int(925 * K)
safe = np.maximum(a, 0.08)[..., None]
c = np.clip((f - (1 - a[..., None]) * fit) / safe, 0, 1)
c[..., 2] = np.minimum(c[..., 2], np.maximum(c[..., 0], c[..., 1]) * 1.05 + 0.03)
l = np.clip((c @ LUM) * 1.12, 0, 1)
stops = [(0, "#04090C"), (0.18, "#0C2230"), (0.36, "#1D4A60"), (0.55, "#5590AD"), (0.75, "#B4D3E2"), (1, "#F6FBFE")]
ramp = np.stack([np.interp(l, [s for s, _ in stops], [hexa(h)[i] for _, h in stops]) for i in range(3)], -1)
c = ramp * 0.82 + c * 0.18
top = int(392 * K)
save(c[top:, :right], a[top:, :right], "fleurs", sizes=((1700, ""), (1000, "-s")), q=76)
