// Tiny voxel engine: models are built in (u,v,z) with z up, rendered as sprite stacks at any
// heading with normal-based lighting, 4x supersampling resolved by majority vote (stays on palette),
// a dark contact edge and a soft cast shadow.
import { hex } from './config';

export type RGB = [number, number, number];
/** a material's three tones: shadow, mid, lit */
type Ramp = [RGB, RGB, RGB];
export type Vec3 = [number, number, number];

/** Material id -> its ramp. Id 0 means "empty", so slot 0 is a placeholder that is never drawn. */
export const RGB: Ramp[] = [[[0, 0, 0], [0, 0, 0], [0, 0, 0]]];
/** materials that ignore lighting (lamps, glass, photophores) */
export const EMISSIVE = new Set<number>();
export function mat(ramp: readonly [string, string, string], emissive = false): number {
  RGB.push([hex(ramp[0]), hex(ramp[1]), hex(ramp[2])]);
  const id = RGB.length - 1;
  if (emissive) EMISSIVE.add(id);
  return id;
}

/** A dense voxel grid over u in [u0, u1], v in [v0, v1], z in [0, nz). Out-of-range reads are empty and writes are dropped. */
export class Vox {
  readonly u0: number; readonly v0: number;
  readonly nu: number; readonly nv: number; readonly nz: number;
  /** material id per voxel (0 = empty) */
  readonly d: Uint16Array;
  /** per-voxel unit normals (3 floats each); filled by finalize() */
  n = new Float32Array(0);
  /** horizontal radius of the model; set by finalize() */
  rad = 0;
  constructor(u0: number, u1: number, v0: number, v1: number, nz: number) {
    this.u0 = u0; this.v0 = v0;
    this.nu = u1 - u0 + 1; this.nv = v1 - v0 + 1; this.nz = nz;
    this.d = new Uint16Array(this.nu * this.nv * nz);
  }
  idx(u: number, v: number, z: number): number { return (z * this.nv + (v - this.v0)) * this.nu + (u - this.u0); }
  inb(u: number, v: number, z: number): boolean {
    return u >= this.u0 && u < this.u0 + this.nu && v >= this.v0 && v < this.v0 + this.nv && z >= 0 && z < this.nz;
  }
  get(u: number, v: number, z: number): number { return this.inb(u, v, z) ? this.d[this.idx(u, v, z)] : 0; }
  set(u: number, v: number, z: number, m: number): void { if (this.inb(u, v, z)) this.d[this.idx(u, v, z)] = m; }
  box(u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, m: number): void {
    for (let z = z0; z <= z1; z++) for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) this.set(u, v, z, m);
  }
  line(a: readonly number[], b: readonly number[], m: number): void {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.set(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t), m);
    }
  }
  /** calls fn for every solid voxel */
  each(fn: (u: number, v: number, z: number, m: number) => void): void {
    for (let z = 0; z < this.nz; z++) for (let v = this.v0; v < this.v0 + this.nv; v++) for (let u = this.u0; u < this.u0 + this.nu; u++) {
      const m = this.d[this.idx(u, v, z)];
      if (m) fn(u, v, z, m);
    }
  }
  /**
   * Computes normals (pointing away from the solid mass within 2 voxels, biased up on exposed tops) and the radius.
   * The sums over each voxel's 5 x 5 x 5 neighbourhood are taken as box sums along one axis at a time on a grid padded
   * by 2 (the same integers as summing all 125 neighbours, a few dozen operations instead of 125 lookups).
   */
  finalize(): this {
    const { nu, nv, nz, d } = this, X = nu + 4, Y = nv + 4, N = X * Y * (nz + 4), XY = X * Y;
    const O = new Int32Array(N);
    for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) if (d[(z * nv + v) * nu + u]) O[((z + 2) * Y + v + 2) * X + u + 2] = 1;
    // the sum of five along stride s (entries within 2 of the array's ends stay 0; only the interior is read)
    const box = (a: Int32Array, s: number): Int32Array => {
      const o = new Int32Array(N);
      for (let i = 2 * s; i < N - 2 * s; i++) o[i] = a[i - 2 * s] + a[i - s] + a[i] + a[i + s] + a[i + 2 * s];
      return o;
    };
    const Bz = box(O, XY), Au = box(Bz, X), Av = box(Bz, 1), Az = box(box(O, 1), X);   // boxed across the two other axes
    const w = (a: Int32Array, i: number, s: number): number => 2 * a[i - 2 * s] + a[i - s] - a[i + s] - 2 * a[i + 2 * s];
    this.n = new Float32Array(d.length * 3);
    let rad = 0;
    for (let z = 0; z < nz; z++) for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
      const k = (z * nv + v) * nu + u;
      if (!d[k]) continue;
      const i = ((z + 2) * Y + v + 2) * X + u + 2, gu = w(Au, i, 1), gv = w(Av, i, X), gz = w(Az, i, XY) + (O[i + XY] ? 0 : 6);
      const l = Math.hypot(gu, gv, gz) || 1;
      this.n[k * 3] = gu / l; this.n[k * 3 + 1] = gv / l; this.n[k * 3 + 2] = gz / l;
      rad = Math.max(rad, Math.hypot(u + this.u0, v + this.v0));
    }
    this.rad = rad;
    return this;
  }
}

const LIGHT = (() => { const l = [-0.62, -0.15, 0.77], n = Math.hypot(...l); return l.map(x => x / n); })();
/** the four sub-sample offsets in a pixel, as x, y pairs */
const SUB = [0.25, 0.25, 0.75, 0.25, 0.25, 0.75, 0.75, 0.75];
const INK = hex('#292345');

/** thin parts drawn over the voxels (oar shafts); `wide` doubles them vertically */
export interface VoxLine { a: Vec3; b: Vec3; col: RGB; wide?: boolean }
export interface VoxPoint { p: Vec3; col: RGB }
export interface VoxRenderOpts {
  lines?: VoxLine[];
  points?: VoxPoint[];
  /** minimum radius of the canvas (room for parts that stick out) */
  rad?: number;
  /** only voxels below this height get the dark contact edge underneath */
  outlineZ?: number;
  /** Joined exterior keyline for a boat portrait, never around individual cubes. */
  silhouette?: boolean;
  shadow?: boolean;
}
/** A rendered sprite; (cx, cy) is where the model origin lands on `img`. */
export interface VoxFrame { img: HTMLCanvasElement; shadow: HTMLCanvasElement | null; cx: number; cy: number }

/**
 * Narrows r to the integer z where p + q*z lies in [L, U) (the ray's u or v stays on the grid), padded by one step
 * so float rounding never cuts a valid height; the caller still checks each z exactly. Empty when r.lo > r.hi.
 */
function narrow(r: { lo: number; hi: number }, p: number, q: number, L: number, U: number): void {
  if (Math.abs(q) < 1e-9) { if (p < L - 1 || p >= U + 1) r.hi = -1; return; }
  const a = (L - p) / q, b = (U - p) / q;
  r.lo = Math.max(r.lo, Math.floor(Math.min(a, b)) - 1);
  r.hi = Math.min(r.hi, Math.ceil(Math.max(a, b)) + 1);
}

export function renderVox(M: Vox, angle: number, { lines = [], points = [], rad = 0, outlineZ = 3, shadow = true, silhouette = false }: VoxRenderOpts = {}): VoxFrame {
  const c = Math.cos(angle), s = Math.sin(angle);
  const R = Math.ceil(Math.max(M.rad, rad)) + 2, w = R * 2, h = R * 2 + M.nz, cx = R, cy = R + M.nz;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  // a CPU-backed canvas: icons read their sprite back to crop it, which would otherwise stall on a GPU readback
  const g = cv.getContext('2d', { willReadFrequently: true })!, id = g.createImageData(w, h), d = id.data, zb = new Float32Array(w * h).fill(-9);
  const put = (px: number, py: number, col: RGB, z: number) => {
    if (px < 0 || py < 0 || px >= w || py >= h) return;
    const k = py * w + px;
    if (z < zb[k] - 0.5) return;
    zb[k] = z;
    const o = k * 4;
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
  };
  // ray down through the stack at a sub-pixel position: the first voxel hit, packed as material*3 + tone + z*4096
  const { u0, v0, nu, nv, nz, d: vox, n: normals } = M, lit = new Uint8Array(RGB.length);
  for (let m = 1; m < RGB.length; m++) lit[m] = EMISSIVE.has(m) ? 0 : 1;
  const span = { lo: 0, hi: 0 };
  const cast = (fx: number, fy: number) => {
    const dx = fx - cx, dxc = dx * c, dxs = dx * s, oy = fy - cy;
    span.lo = 0; span.hi = nz - 1;                          // only the heights where the ray is over the grid
    narrow(span, dxc + oy * s, s, u0 - 0.5, u0 + nu - 0.5);
    narrow(span, -dxs + oy * c, c, v0 - 0.5, v0 + nv - 0.5);
    for (let z = span.hi; z >= span.lo; z--) {
      const dy = fy - cy + z, a = Math.round(dxc + dy * s) - u0, b = Math.round(-dxs + dy * c) - v0;
      if (a < 0 || a >= nu || b < 0 || b >= nv) continue;
      const ix = (z * nv + b) * nu + a, m = vox[ix];
      if (!m) continue;
      let tone = 2;
      if (lit[m]) {
        const nu3 = normals[ix * 3], nv3 = normals[ix * 3 + 1], nz3 = normals[ix * 3 + 2];
        const lam = (nu3 * c - nv3 * s) * LIGHT[0] + (nu3 * s + nv3 * c) * LIGHT[1] + nz3 * LIGHT[2];
        tone = lam > (silhouette ? 0.8 : 0.62) ? 2 : lam > 0.05 ? 1 : 0;
      }
      return m * 3 + tone + z * 4096;
    }
    return -1;
  };
  // each pixel takes the most common colour among its sub-samples (ties go to the higher voxel)
  const hits = [0, 0, 0, 0];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    let n = 0;
    for (let q = 0; q < 8; q += 2) {
      const r = cast(px + SUB[q] - 0.5, py + SUB[q + 1] - 0.5);
      if (r >= 0) hits[n++] = r;
    }
    if (n < 2) continue;
    let best = -1, bc = 0;
    for (let a = 0; a < n; a++) {
      const ka = hits[a] % 4096;
      let cnt = 0;
      for (let b = 0; b < n; b++) if (hits[b] % 4096 === ka) cnt++;
      if (cnt > bc || (cnt === bc && hits[a] > best)) { bc = cnt; best = hits[a]; }
    }
    const k = best % 4096, m = Math.floor(k / 3), tone = k % 3;
    put(px, py, RGB[m][tone], Math.floor(best / 4096));
  }
  const proj = (p: Vec3) => [cx + p[0] * c - p[1] * s, cy + p[0] * s + p[1] * c - p[2]];
  for (const L of lines) {
    const A = proj(L.a), B = proj(L.b), n = Math.ceil(Math.max(Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1])) * 1.5) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = L.a[2] + (L.b[2] - L.a[2]) * t;
      const px = Math.round(A[0] + (B[0] - A[0]) * t), py = Math.round(A[1] + (B[1] - A[1]) * t);
      put(px, py, L.col, z + 0.6);
      if (L.wide) put(px, py + 1, L.col, z + 0.5);
    }
  }
  for (const pt of points) {
    const q = proj(pt.p);
    put(Math.round(q[0]), Math.round(q[1]), pt.col, pt.p[2] + 1);
  }
  // Read only the original depth buffer, so ink cannot grow another edge.
  for (let py = h - 1; py > 0; py--) for (let px = 0; px < w; px++) {
    const i = py * w + px, o = i * 4;
    if (zb[i] >= 0) continue;
    const edge = silhouette && (zb[i - 1] >= 0 || zb[i + 1] >= 0 || zb[i + w] >= 0 || zb[i - w] >= 0);
    if (edge || (zb[i - w] >= 0 && zb[i - w] < outlineZ)) {
      d[o] = INK[0]; d[o + 1] = INK[1]; d[o + 2] = INK[2]; d[o + 3] = 255;
    }
  }
  g.putImageData(id, 0, 0);
  return { img: cv, shadow: shadow ? castShadow(M, c, s, w, h, cx, cy) : null, cx, cy };
}

// light comes from the upper left, so shadows fall down-right and lengthen with height
function castShadow(M: Vox, c: number, s: number, w: number, h: number, cx: number, cy: number): HTMLCanvasElement {
  const sw = w + Math.ceil(M.nz * 0.6) + 2, shh = h + Math.ceil(M.nz * 0.3) + 2;
  const sh = document.createElement('canvas');
  sh.width = sw; sh.height = shh;
  const sg = sh.getContext('2d')!, sd = sg.createImageData(sw, shh), sdd = sd.data;
  const mark = (x: number, y: number) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= sw || y >= shh) return;
    const o = (y * sw + x) * 4;
    sdd[o] = 66; sdd[o + 1] = 54; sdd[o + 2] = 120; sdd[o + 3] = 80;
  };
  M.each((u, v, z) => {
    const x = cx + u * c - v * s + z * 0.55, y = cy + u * s + v * c + z * 0.28;
    mark(x, y); mark(x + 1, y); mark(x, y + 1); mark(x + 1, y + 1);
  });
  sg.putImageData(sd, 0, 0);
  return sh;
}
