import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng = np.random.default_rng(7)
N = 1024

def pnoise(n, sigma, seed):
    """periodische (kachelbare) Rauschfläche, normiert auf -1..1"""
    r = np.random.default_rng(seed)
    w = r.standard_normal((n, n))
    f = np.fft.fftfreq(n)
    fx, fy = np.meshgrid(f, f)
    g = np.exp(-(fx**2 + fy**2) * (2 * np.pi**2) * sigma**2)
    out = np.real(np.fft.ifft2(np.fft.fft2(w) * g))
    out -= out.mean(); out /= np.abs(out).max()
    return out

def fbm(n, sigmas, weights, seed):
    return sum(w * pnoise(n, s, seed + i) for i, (s, w) in enumerate(zip(sigmas, weights)))

def fibers(n, count, length, width, seed, curl=0.15):
    r = np.random.default_rng(seed)
    img = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(img)
    for _ in range(count):
        x, y = r.uniform(0, n, 2); a = r.uniform(0, np.pi * 2)
        L = r.uniform(length * 0.4, length); steps = max(3, int(L / 4))
        pts = []
        for s in range(steps):
            a += r.normal(0, curl); x += np.cos(a) * L / steps; y += np.sin(a) * L / steps; pts.append((x, y))
        val = int(r.uniform(90, 255)); wd = max(1, int(round(r.uniform(width * 0.5, width))))
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                d.line([(px + ox, py + oy) for px, py in pts], fill=val, width=wd)
    return np.asarray(img.filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32) / 255

def specks(n, count, rmin, rmax, seed):
    r = np.random.default_rng(seed)
    img = Image.new('L', (n, n), 0); d = ImageDraw.Draw(img)
    for _ in range(count):
        x, y = r.uniform(0, n, 2); rad = r.uniform(rmin, rmax); val = int(r.uniform(120, 255))
        if r.random() < 0.6:  # kurze Härchen
            a = r.uniform(0, np.pi); L = r.uniform(3, 14)
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    d.line([(x + ox, y + oy), (x + ox + np.cos(a) * L, y + oy + np.sin(a) * L)], fill=val, width=1)
        else:
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    d.ellipse([x + ox - rad, y + oy - rad, x + ox + rad, y + oy + rad], fill=val)
    return np.asarray(img.filter(ImageFilter.GaussianBlur(0.4)), dtype=np.float32) / 255

def scratches(n, count, seed):
    r = np.random.default_rng(seed)
    img = Image.new('L', (n, n), 0); d = ImageDraw.Draw(img)
    for _ in range(count):
        x, y = r.uniform(0, n, 2); a = r.choice([0, np.pi / 2]) + r.normal(0, 0.25); L = r.uniform(10, 70)
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                d.line([(x + ox, y + oy), (x + ox + np.cos(a) * L, y + oy + np.sin(a) * L)], fill=int(r.uniform(60, 200)), width=1)
    return np.asarray(img.filter(ImageFilter.GaussianBlur(0.5)), dtype=np.float32) / 255

def brush(n, seed):
    return 0.6 * brush1(n, seed, 0.6) + 0.4 * brush1(n, seed + 5, 2.2)

def brush1(n, seed, a):
    # gestreckte Wolken wie Pinselstriche (periodisch, schräg)
    r = np.random.default_rng(seed)
    w = r.standard_normal((n, n))
    f = np.fft.fftfreq(n); fx, fy = np.meshgrid(f, f)
    u = fx * np.cos(a) + fy * np.sin(a); v = -fx * np.sin(a) + fy * np.cos(a)
    g = np.exp(-(u**2 * 26**2 + v**2 * 9**2) * 2 * np.pi**2)
    out = np.real(np.fft.ifft2(np.fft.fft2(w) * g)); out -= out.mean(); out /= np.abs(out).max()
    return out

def grain(n, seed, amt):
    return np.random.default_rng(seed).standard_normal((n, n)) * amt

def compose(base, layers):
    img = np.ones((N, N, 3), np.float32) * np.array(base, np.float32)
    for mask, color, strength in layers:
        m = np.clip(mask * strength, 0, 1)[..., None]
        img = img * (1 - m) + np.array(color, np.float32) * m
    return img

def tone(img, delta):  # delta: Fläche -1..1 → hell/dunkel
    return img * (1 + delta[..., None])

def save(img, name, q=78):
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    im.save(f'papers/{name}.webp', quality=q, method=6)
    print(name, np.clip(img, 0, 255).reshape(-1, 3).mean(0).round(), round(__import__('os').path.getsize(f'papers/{name}.webp') / 1024), 'KB')

# Washi – warmes Creme mit hellen Fasern (Beispiel 2)
cloud = fbm(N, [120, 40, 12], [0.6, 0.3, 0.1], 10)
img = tone(np.ones((N, N, 3)) * [238, 226, 205], cloud * 0.07 + grain(N, 1, 0.014))
img = compose(img[0, 0] * 0 + img.mean((0, 1)), []) * 0 + img
f_light = fibers(N, 3200, 60, 1.6, 2, 0.22)
f_dark = fibers(N, 900, 40, 1.0, 3, 0.3)
img = img * (1 - (f_light * 0.6)[..., None]) + np.array([253, 249, 240]) * (f_light * 0.6)[..., None]
img = img * (1 - (f_dark * 0.25)[..., None]) + np.array([196, 172, 136]) * (f_dark * 0.25)[..., None]
save(img, 'washi')

# Altpapier – beige-grau, Fasern und Flecken (Beispiel 3)
cloud = fbm(N, [140, 30, 6], [0.5, 0.35, 0.15], 20)
img = tone(np.ones((N, N, 3)) * [233, 226, 214], cloud * 0.05 + grain(N, 4, 0.02))
sp = specks(N, 900, 0.6, 1.4, 5)
img = img * (1 - (sp * 0.5)[..., None]) + np.array([150, 120, 92]) * (sp * 0.5)[..., None]
fl = fibers(N, 300, 18, 1.0, 6, 0.4)
img = img * (1 - (fl * 0.35)[..., None]) + np.array([246, 242, 233]) * (fl * 0.35)[..., None]
save(img, 'altpapier')

# Reispapier – fast weiß, warm, wenige Pünktchen (Beispiel 8)
cloud = fbm(N, [160, 40], [0.7, 0.3], 30)
img = tone(np.ones((N, N, 3)) * [242, 236, 229], cloud * 0.012 + grain(N, 7, 0.01))
sp = specks(N, 160, 0.5, 1.0, 8)
img = img * (1 - (sp * 0.45)[..., None]) + np.array([140, 120, 105]) * (sp * 0.45)[..., None]
save(img, 'reispapier')

# Nebel – kühles Weiß mit feiner blauer Sprenkelung (Beispiel 4, Verlauf kommt per CSS)
cloud = fbm(N, [90, 25, 5], [0.55, 0.3, 0.15], 40)
img = tone(np.ones((N, N, 3)) * [236, 240, 240], cloud * 0.06 + grain(N, 9, 0.03))
sp = np.clip((pnoise(N, 0.7, 41) - 0.25) * 2.2, 0, 1) * 0.45
img = img * (1 - sp[..., None]) + np.array([150, 190, 200]) * sp[..., None]
save(img, 'nebel')

# Tuschberge – hellgraues Papier (Beispiel 1, Berge per SVG)
cloud = fbm(N, [110, 30, 7], [0.55, 0.3, 0.15], 50)
img = tone(np.ones((N, N, 3)) * [234, 234, 231], cloud * 0.06 + grain(N, 11, 0.02))
save(img, 'tuschberge')

# Denim – Mittelblau, wolkig mit hellen Kratzern (Beispiel 5)
cloud = fbm(N, [70, 22, 6], [0.55, 0.3, 0.15], 60)
img = tone(np.ones((N, N, 3)) * [60, 92, 142], cloud * 0.26 + grain(N, 12, 0.04))
sc = scratches(N, 420, 13)
img = img * (1 - (sc * 0.35)[..., None]) + np.array([150, 175, 215]) * (sc * 0.35)[..., None]
# feines Gewebe
yy, xx = np.mgrid[0:N, 0:N]
weave = (np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2)) * 0.02
img = img * (1 + weave[..., None])
save(img, 'denim')

# Rauchblau – graublau, ruhig (Beispiel 6)
cloud = fbm(N, [100, 30, 8], [0.6, 0.28, 0.12], 70)
img = tone(np.ones((N, N, 3)) * [62, 84, 98], (cloud + brush(N, 71) * 0.35) * 0.2 + grain(N, 14, 0.04))
sc = scratches(N, 120, 15)
img = img * (1 - (sc * 0.2)[..., None]) + np.array([130, 150, 160]) * (sc * 0.2)[..., None]
save(img, 'rauchblau')

# Schiefer – dunkles Schiefergrau mit Pinselwolken (Beispiel 7)
cloud = fbm(N, [60, 20, 5], [0.55, 0.3, 0.15], 80)
img = tone(np.ones((N, N, 3)) * [47, 61, 74], (cloud + brush(N, 81) * 0.45) * 0.24 + grain(N, 16, 0.045))
save(img, 'schiefer')
