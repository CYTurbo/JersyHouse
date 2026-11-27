/* ==========================================================================
   Jersey House — 3D jersey viewer
   --------------------------------------------------------------------------
   Turns a store's flat product photo into a real 3D object:
   1. cut the shirt out of its plain background (region growing from the edges)
   2. build a height field from the distance to the shirt's outline, so the
      middle bulges like a filled shirt and the edges taper to a seam
   3. map the front photo onto the front surface, and the store's back photo
      onto the reverse — only when that photo really is the back of the same
      shirt (its outline matches the front). Otherwise the reverse is the
      shirt's fabric colour.
   Uses three.js (r128, loaded on demand from cdnjs). Falls back to a flat
   photo when WebGL is unavailable or the photo isn't a clean product shot.
   ========================================================================== */

const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const N = 200;          // mask / mesh resolution
const TEX = 1024;       // texture resolution

let threeP = null;
function loadThree() {
  if (globalThis.THREE) return Promise.resolve(globalThis.THREE);
  threeP ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = THREE_URL; s.async = true;
    s.onload = () => (globalThis.THREE ? resolve(globalThis.THREE) : reject(new Error('three.js missing')));
    s.onerror = () => { threeP = null; reject(new Error('three.js failed to load')); };
    document.head.appendChild(s);
  });
  return threeP;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

/* ---------- 1. cut-out ---------- */
function analyse(img) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  // letterbox onto a square using the photo's own corner colour
  const s = Math.min(N / img.naturalWidth, N / img.naturalHeight);
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  g.drawImage(img, 0, 0, 1, 1, 0, 0, N, N); // corner pixel stretched as backdrop
  g.drawImage(img, (N - w) / 2, (N - h) / 2, w, h);
  const px = g.getImageData(0, 0, N, N).data;
  const at = i => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // background colour = median of the border
  const border = [];
  for (let i = 0; i < N; i++) border.push(at(i), at((N - 1) * N + i), at(i * N), at(i * N + N - 1));
  const med = k => border.map(p => p[k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  // a busy border (lifestyle photo) means this isn't a clean product shot
  const busy = border.filter(p => dist(p, bg) > 40).length / border.length;

  // region-grow the background from the border: small steps, close to bg colour
  const isBg = new Uint8Array(N * N);
  const stack = [];
  for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) {
    if (!isBg[k] && dist(at(k), bg) < 34) { isBg[k] = 1; stack.push(k); }
  }
  while (stack.length) {
    const k = stack.pop(), x = k % N, y = (k / N) | 0, ck = at(k);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const n = ny * N + nx;
      if (isBg[n]) continue;
      const cn = at(n);
      if (dist(cn, bg) < 30 && dist(cn, ck) < 9) { isBg[n] = 1; stack.push(n); }
    }
  }
  // shirt = largest connected non-background component
  const label = new Int32Array(N * N).fill(-1);
  let best = -1, bestSize = 0;
  for (let k = 0, id = 0; k < N * N; k++) {
    if (isBg[k] || label[k] >= 0) continue;
    let size = 0; const st = [k]; label[k] = id;
    while (st.length) {
      const q = st.pop(); size++;
      const x = q % N, y = (q / N) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const n = ny * N + nx;
        if (!isBg[n] && label[n] < 0) { label[n] = id; st.push(n); }
      }
    }
    if (size > bestSize) { bestSize = size; best = id; }
    id++;
  }
  const mask = new Uint8Array(N * N);
  let x0 = N, y0 = N, x1 = 0, y1 = 0, r = 0, gg = 0, b = 0, touches = 0;
  for (let k = 0; k < N * N; k++) {
    if (label[k] !== best) continue;
    mask[k] = 1;
    const x = k % N, y = (k / N) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    r += px[k * 4]; gg += px[k * 4 + 1]; b += px[k * 4 + 2];
    if (x === 0 || y === 0 || x === N - 1 || y === N - 1) touches++;
  }
  const coverage = bestSize / (N * N);
  const ok = busy < 0.25 && coverage > 0.12 && coverage < 0.8 && touches < N * 0.6;
  return { ok, mask, coverage, box: { x0, y0, x1, y1 }, color: [r / bestSize, gg / bestSize, b / bestSize].map(v => v / 255), bg };
}

/** Does `b` look like the back of the shirt in `a`? (same garment outline, mirrored, but a different photo) */
function isBackOf(a, b) {
  if (!b.ok) return false;
  const bw = a.box.x1 - a.box.x0 + 1, bh = a.box.y1 - a.box.y0 + 1;
  const cw = b.box.x1 - b.box.x0 + 1, ch = b.box.y1 - b.box.y0 + 1;
  if (Math.abs(bw / bh - cw / ch) > 0.18) return false;
  let inter = 0, uni = 0;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const ax = a.box.x0 + Math.round((x / 39) * (bw - 1)), ay = a.box.y0 + Math.round((y / 39) * (bh - 1));
    const bx = b.box.x0 + Math.round(((39 - x) / 39) * (cw - 1)), by = b.box.y0 + Math.round((y / 39) * (ch - 1));
    const p = a.mask[ay * N + ax], q = b.mask[by * N + bx];
    if (p && q) inter++; if (p || q) uni++;
  }
  return uni > 0 && inter / uni > 0.78;
}

/* ---------- 2. height field ---------- */
function heightField(mask) {
  const INF = 1e9, d = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) d[k] = mask[k] ? INF : 0;
  const get = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : d[y * N + x]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x; if (!d[k]) continue;
    d[k] = Math.min(d[k], get(x - 1, y) + 1, get(x, y - 1) + 1, get(x - 1, y - 1) + 1.414, get(x + 1, y - 1) + 1.414);
  }
  for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) {
    const k = y * N + x; if (!d[k]) continue;
    d[k] = Math.min(d[k], get(x + 1, y) + 1, get(x, y + 1) + 1, get(x + 1, y + 1) + 1.414, get(x - 1, y + 1) + 1.414);
  }
  let max = 0; for (const v of d) max = Math.max(max, v);
  // rounded profile, capped so the torso is a soft pillow rather than a cone
  const cap = max * 0.55;
  const h = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) { const t = Math.min(d[k], cap) / cap; h[k] = Math.sqrt(t * (2 - t)); }
  // smooth
  const tmp = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < N && yy < N) { s += h[yy * N + xx]; n++; } }
      tmp[y * N + x] = mask[y * N + x] ? s / n : 0;
    }
    h.set(tmp);
  }
  return h;
}

/* ---------- textures ---------- */
function cutTexture(THREE, img, mask) {
  const c = document.createElement('canvas'); c.width = c.height = TEX;
  const g = c.getContext('2d');
  const s = Math.min(TEX / img.naturalWidth, TEX / img.naturalHeight);
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  g.drawImage(img, (TEX - w) / 2, (TEX - h) / 2, w, h);
  // smooth, slightly eroded alpha: upscale the mask with filtering, then threshold softly
  const m = document.createElement('canvas'); m.width = m.height = N;
  const mg = m.getContext('2d'); const id = mg.createImageData(N, N);
  for (let k = 0; k < N * N; k++) { const v = mask[k] ? 255 : 0; id.data[k * 4] = id.data[k * 4 + 1] = id.data[k * 4 + 2] = v; id.data[k * 4 + 3] = 255; }
  mg.putImageData(id, 0, 0);
  const big = document.createElement('canvas'); big.width = big.height = TEX;
  const bgc = big.getContext('2d', { willReadFrequently: true });
  bgc.imageSmoothingEnabled = true; bgc.imageSmoothingQuality = 'high';
  bgc.filter = `blur(${TEX / N * 0.9}px)`;
  bgc.drawImage(m, 0, 0, TEX, TEX);
  const md = bgc.getImageData(0, 0, TEX, TEX).data;
  const img2 = g.getImageData(0, 0, TEX, TEX), d = img2.data;
  for (let i = 0; i < TEX * TEX; i++) {
    const v = md[i * 4] / 255;                       // 0..1 coverage
    const a = Math.min(1, Math.max(0, (v - 0.68) / 0.14)); // erode slightly, soft edge
    d[i * 4 + 3] = Math.round(a * 255);
  }
  g.putImageData(img2, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}
/** Back photo cut out and laid over the shirt's fabric colour, so no studio background shows at the seams. */
function backTexture(THREE, img, mask, color) {
  const cut = cutTexture(THREE, img, mask);
  const c = document.createElement('canvas'); c.width = c.height = TEX;
  const g = c.getContext('2d');
  g.fillStyle = `rgb(${color.map(v => Math.round(v * 255)).join(',')})`;
  g.fillRect(0, 0, TEX, TEX);
  g.drawImage(cut.image, 0, 0);
  cut.dispose();
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}
function plainTexture(THREE, img) {
  const c = document.createElement('canvas'); c.width = c.height = TEX;
  const g = c.getContext('2d');
  const s = Math.min(TEX / img.naturalWidth, TEX / img.naturalHeight);
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  g.drawImage(img, (TEX - w) / 2, (TEX - h) / 2, w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}

/* ---------- 3. mesh ---------- */
function buildJersey(THREE, front, back, backImg, frontImg) {
  const { mask, box } = front;
  const h = heightField(mask);
  const depth = 0.11 * Math.max(box.x1 - box.x0, box.y1 - box.y0) / N;
  const make = sign => {
    const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = y * N + x;
      pos[k * 3] = x / (N - 1) - 0.5;
      pos[k * 3 + 1] = 0.5 - y / (N - 1);
      pos[k * 3 + 2] = sign * h[k] * depth;
      if (sign > 0 || !back) { uv[k * 2] = x / (N - 1); uv[k * 2 + 1] = 1 - y / (N - 1); }
      else {
        // map onto the back photo: same garment, mirrored left-right, fitted to its bounding box
        const fx = (x - box.x0) / Math.max(1, box.x1 - box.x0), fy = (y - box.y0) / Math.max(1, box.y1 - box.y0);
        const bx = back.box.x0 + (1 - fx) * (back.box.x1 - back.box.x0), by = back.box.y0 + fy * (back.box.y1 - back.box.y0);
        uv[k * 2] = bx / (N - 1); uv[k * 2 + 1] = 1 - by / (N - 1);
      }
    }
    const idx = [];
    const inside = k => mask[k];
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
      const a = y * N + x, b = a + 1, c = a + N, d = c + 1;
      // only cells fully inside the outline; edges taper to the seam via the height field
      if (!(inside(a) && inside(b) && inside(c) && inside(d))) continue;
      if (sign > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const frontMat = new THREE.MeshStandardMaterial({ map: backTexture(THREE, frontImg, mask, front.color), roughness: 0.82, metalness: 0 });
  const backMat = back
    ? new THREE.MeshStandardMaterial({ map: backTexture(THREE, backImg, back.mask, back.color), roughness: 0.82, metalness: 0 })
    : new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...front.color).convertSRGBToLinear(), roughness: 0.85, metalness: 0 });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(make(1), frontMat), new THREE.Mesh(make(-1), backMat));
  // centre on the shirt, not the photo
  const cx = ((box.x0 + box.x1) / 2) / (N - 1) - 0.5, cy = 0.5 - ((box.y0 + box.y1) / 2) / (N - 1);
  group.children.forEach(m => m.position.set(-cx, -cy, 0));
  const scale = 1 / Math.max((box.x1 - box.x0) / N, (box.y1 - box.y0) / N);
  group.scale.setScalar(scale * 0.92);
  return group;
}

/* ---------- viewer ---------- */
const live = new WeakMap();

/**
 * Mount a 3D viewer in `host`. Resolves to { mode: '3d', hasBack } or { mode: 'flat', reason }.
 * `images`: the jersey's photo URLs (already sized), front first.
 */
export async function mountJersey3D(host, images, { onState } = {}) {
  unmount(host);
  const state = { disposed: false };
  live.set(host, state);
  try {
    const [THREE, frontImg] = await Promise.all([loadThree(), loadImage(images[0])]);
    if (state.disposed) return { mode: 'gone' };
    const front = analyse(frontImg);
    if (!front.ok) return { mode: 'flat', reason: 'photo' };

    // find a real back photo among the others
    let back = null, backImg = null, backIndex = -1;
    for (const [i, src] of images.slice(1, 4).entries()) {
      try {
        const im = await loadImage(src);
        const a = analyse(im);
        if (isBackOf(front, a)) { back = a; backImg = im; backIndex = i + 1; break; }
      } catch { /* ignore */ }
      if (state.disposed) return { mode: 'gone' };
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'j3d__canvas';
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    camera.position.set(0, 0.02, 2.55);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8170, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 0.85); key.position.set(1.2, 1.6, 2.4); scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff3e0, 0.45); rim.position.set(-2, 0.8, -2); scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(-1.5, -0.5, 2); scene.add(fill);

    const jersey = buildJersey(THREE, front, back, backImg, frontImg);
    const pivot = new THREE.Group(); pivot.add(jersey); scene.add(pivot);
    host.appendChild(canvas);

    // interaction: drag to spin (inertia), auto-spin until touched
    let ry = -0.6, rx = 0.06, vy = 0, target = null, dragging = false, last = null, idleSince = 0, auto = true;
    const size = () => {
      const r = host.getBoundingClientRect();
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(host);
    const down = e => { if (e.target.closest('button')) return; dragging = true; auto = false; target = null; last = { x: e.clientX, y: e.clientY, t: performance.now() }; host.setPointerCapture?.(e.pointerId); host.classList.add('is-dragging'); };
    const move = e => {
      if (!dragging) return;
      const now = performance.now(), dx = e.clientX - last.x, dy = e.clientY - last.y;
      ry += dx * 0.011; rx = Math.max(-0.45, Math.min(0.45, rx + dy * 0.006));
      vy = dx * 0.011 / Math.max(8, now - last.t) * 16;
      last = { x: e.clientX, y: e.clientY, t: now };
    };
    const up = () => { if (!dragging) return; dragging = false; idleSince = performance.now(); host.classList.remove('is-dragging'); };
    host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    let raf, prevFace = null;
    const tick = now => {
      if (!dragging) {
        if (target != null) { ry += (target - ry) * 0.09; if (Math.abs(target - ry) < 0.002) target = null; }
        else if (auto && !reduce) ry += 0.006;
        else { ry += vy; vy *= 0.94; if (Math.abs(vy) < 0.0005 && now - idleSince > 5000 && !reduce) auto = true; }
        rx += (0.06 - rx) * 0.04;
      }
      pivot.rotation.set(rx, ry, 0);
      const facingFront = Math.cos(ry) > 0;
      if (facingFront !== prevFace) { prevFace = facingFront; onState?.({ face: facingFront ? 'front' : 'back' }); }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    state.api = {
      face(which) { auto = false; const base = Math.round(ry / (2 * Math.PI)) * 2 * Math.PI; target = base + (which === 'back' ? Math.PI : 0); if (Math.abs(target - ry) > Math.PI) target -= Math.sign(target - ry) * 2 * Math.PI; },
      spin() { auto = true; target = null; },
      nudge(d) { auto = false; target = (target ?? ry) + d; },
    };
    state.dispose = () => {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up);
      scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
      renderer.dispose(); canvas.remove();
    };
    if (state.disposed) { state.dispose(); return { mode: 'gone' }; }
    return { mode: '3d', hasBack: !!back, backIndex };
  } catch (e) {
    return { mode: 'flat', reason: 'webgl', error: e };
  }
}

export function control(host, action, arg) { live.get(host)?.api?.[action]?.(arg); }

export function unmount(host) {
  const s = live.get(host);
  if (!s) return;
  s.disposed = true;
  s.dispose?.();
  live.delete(host);
}
