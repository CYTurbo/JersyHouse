#!/usr/bin/env python3
"""
AI-upscale small jersey photos (Real-ESRGAN General x4v3, ONNX, CPU).

Photos under 800px (short side) that the gallery uses are upscaled 4x, resized to
at most 1200px and saved as WebP in img/up/<hash>.webp. The catalogue then points
at the local copy, so the site serves the sharp version. Already-upscaled photos
are reused (cache by URL hash), so daily runs only process new photos.

Usage: python3 scripts/upscale-images.py [--model path/to/model.onnx] [--max N]
"""
import argparse, hashlib, io, json, os, pathlib, sys, time, urllib.parse, urllib.request

import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
CATALOG = ROOT / 'data' / 'catalog.json'
OUT = ROOT / 'img' / 'up'
MODEL_URL = 'https://huggingface.co/EasyImageSharp/EasyImageSharp-models/resolve/main/realesrgan_general_x4v3.onnx'
UA = 'JerseyHouseBot/1.0 (image upscaling)'
SMALL = 800      # upscale photos whose short side is below this
TARGET = 1200    # long side of the saved image
TILE = 256       # process in tiles to bound memory

ap = argparse.ArgumentParser()
ap.add_argument('--model', default=str(ROOT / '.cache' / 'realesrgan_general_x4v3.onnx'))
ap.add_argument('--max', type=int, default=4000, help='max new images to upscale this run')
args = ap.parse_args()

proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
opener = urllib.request.build_opener(urllib.request.ProxyHandler({'https': proxy} if proxy else {}))

def fetch(url):
    req = urllib.request.Request(urllib.parse.quote(url, safe=":/?=&,%+'"), headers={'User-Agent': UA})
    return opener.open(req, timeout=60).read()

model = pathlib.Path(args.model)
if not model.exists():
    model.parent.mkdir(parents=True, exist_ok=True)
    print('downloading model…'); model.write_bytes(fetch(MODEL_URL))
sess = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])

def upscale(im):
    """4x super-resolution, tiled with overlap to keep memory bounded."""
    x = np.asarray(im, dtype=np.float32).transpose(2, 0, 1) / 255.0
    _, h, w = x.shape
    out = np.zeros((3, h * 4, w * 4), dtype=np.float32)
    pad = 16
    for ty in range(0, h, TILE):
        for tx in range(0, w, TILE):
            y0, x0 = max(ty - pad, 0), max(tx - pad, 0)
            y1, x1 = min(ty + TILE + pad, h), min(tx + TILE + pad, w)
            y = sess.run(None, {'input': x[None, :, y0:y1, x0:x1]})[0][0]
            cy0, cx0 = (ty - y0) * 4, (tx - x0) * 4
            th, tw = min(TILE, h - ty) * 4, min(TILE, w - tx) * 4
            out[:, ty * 4:ty * 4 + th, tx * 4:tx * 4 + tw] = y[:, cy0:cy0 + th, cx0:cx0 + tw]
    return Image.fromarray((np.clip(out.transpose(1, 2, 0), 0, 1) * 255).round().astype(np.uint8))

catalog = json.loads(CATALOG.read_text())
OUT.mkdir(parents=True, exist_ok=True)
done = new = failed = 0
t0 = time.time()
for j in catalog['jerseys']:
    srcs = j.get('imageSources') or []
    for i, url in enumerate(list(j.get('images') or [])):
        src = srcs[i] if i < len(srcs) else {}
        px = src.get('px')
        if not url.startswith('http'):
            continue                                  # already local
        if px is None or px >= SMALL:
            continue                                  # big enough (or official with known size)
        name = hashlib.sha1(url.encode()).hexdigest()[:20] + '.webp'
        local = OUT / name
        if not local.exists():
            if new >= args.max:
                continue
            try:
                im = Image.open(io.BytesIO(fetch(url))).convert('RGB')
                up = upscale(im)
                up.thumbnail((TARGET, TARGET), Image.LANCZOS)
                up.save(local, 'WEBP', quality=82, method=5)
                new += 1
                if new % 25 == 0:
                    print(f'  upscaled {new} ({time.time() - t0:.0f}s)', flush=True)
            except Exception as e:
                failed += 1
                print('  ! ', url, e, file=sys.stderr)
                continue
        j['images'][i] = f'img/up/{name}'
        src['original'] = url
        src['upscaled'] = True
        done += 1
    if j.get('images'):
        j['image'] = j['images'][0]

CATALOG.write_text(json.dumps(catalog, separators=(',', ':')))
print(f'✓ {done} photos served upscaled ({new} new, {failed} failed) in {time.time() - t0:.0f}s')
