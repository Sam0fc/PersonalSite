// Hard disks between a hot and a cold wall: a port of hard_disks.py.
// Units: disk diameter = 1, light mass = 1, k_B = 1.
// Works in the browser (window.HardDisks) and in Node (module.exports).
(function (root) {
  'use strict';

  function makeRng(seed) {                       // mulberry32: small, seedable
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Sim(opts) {
    opts = opts || {};
    this.Lx = 24; this.Ly = 16; this.N = 120;
    this.dt = 0.003;
    this.nbins = 12;
    this.M = opts.M ?? 10;                       // heavy mass (light = 1)
    this.Thot = opts.Thot ?? 3.0;                // left wall
    this.Tcold = opts.Tcold ?? 0.6;              // right wall
    this.collisions = opts.collisions ?? true;
    // background temperature: a fixed T(x), linear from the hot wall to the cold wall. Each disk has its
    // velocity redrawn at the local T(x) at rate nu, as if it were kicked about by the surrounding ice.
    this.background = opts.background ?? false;
    this.nu = opts.nu ?? 1;
    this.periodic = opts.periodic ?? false;      // y: wrap round, or (default) bounce off top and bottom walls
    this.reset(opts.seed ?? 1);
  }

  Sim.prototype.reset = function (seed) {
    const { N, Lx, Ly } = this;
    this.rng = makeRng(seed);
    this.x = new Float64Array(N); this.y = new Float64Array(N);
    this.vx = new Float64Array(N); this.vy = new Float64Array(N);
    this.heavy = new Uint8Array(N);
    this.m = new Float64Array(N);
    // start on a 12 x 10 grid, half the disks heavy (shuffled), random velocities at T = 1.8
    const order = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let k = 0; k < N; k++) {
      const i = order[k];
      this.heavy[i] = k < N / 2 ? 1 : 0;
    }
    for (let i = 0; i < N; i++) {
      const gx = i % 12, gy = Math.floor(i / 12);
      this.x[i] = 1 + gx * (Lx - 2) / 11;
      this.y[i] = 1 + gy * (Ly - 2) / 9;
    }
    this.setMass(this.M, true);
    for (let i = 0; i < N; i++) {
      const s = Math.sqrt(1.8 / this.m[i]);
      this.vx[i] = s * this.gauss(); this.vy[i] = s * this.gauss();
    }
    this.t = 0;
    this.clearStats();
  };

  // change the heavy mass, keeping each heavy disk's kinetic energy
  Sim.prototype.setMass = function (M, fresh) {
    for (let i = 0; i < this.N; i++) {
      const old = this.m[i];
      const m = this.heavy[i] ? M : 1;
      if (!fresh && old > 0 && old !== m) {
        const f = Math.sqrt(old / m);
        this.vx[i] *= f; this.vy[i] *= f;
      }
      this.m[i] = m;
    }
    this.M = M;
  };

  Sim.prototype.gauss = function () {
    let u = 0;
    while (u === 0) u = this.rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rng());
  };

  Sim.prototype.clearStats = function () {
    const n = this.nbins;
    this.nHeavy = new Float64Array(n);
    this.nAll = new Float64Array(n);
    this.ke = new Float64Array(n);              // sum of m v^2 / 2 (= T per disk in 2D)
    this.samples = 0;
    this.tStats = this.t;
  };

  Sim.prototype.sample = function () {
    const { N, Lx, nbins } = this;
    for (let i = 0; i < N; i++) {
      const b = Math.min(nbins - 1, Math.max(0, Math.floor(this.x[i] / Lx * nbins)));
      this.nAll[b] += 1;
      if (this.heavy[i]) this.nHeavy[b] += 1;
      this.ke[b] += 0.5 * this.m[i] * (this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]);
    }
    this.samples++;
  };

  Sim.prototype.step = function () {
    const { N, Lx, Ly, dt, x, y, vx, vy, m } = this;

    // 1. free flight; in y either periodic or specular (insulating) walls on the disk centres
    for (let i = 0; i < N; i++) {
      x[i] += dt * vx[i];
      y[i] += dt * vy[i];
      if (this.periodic) y[i] -= Ly * Math.floor(y[i] / Ly);
      else if (y[i] < 0) { y[i] = -y[i]; vy[i] = -vy[i]; }
      else if (y[i] > Ly) { y[i] = 2 * Ly - y[i]; vy[i] = -vy[i]; }
    }

    // 2. thermal walls: a disk that crosses a wall leaves with a new velocity drawn at that
    //    wall's temperature (normal component flux-weighted, tangential Gaussian). With a background
    //    temperature, the bath is the only heat source and the end walls just bounce disks back.
    for (let i = 0; i < N; i++) {
      if (this.background) {
        if (x[i] < 0) { x[i] = -x[i]; vx[i] = -vx[i]; }
        else if (x[i] > Lx) { x[i] = 2 * Lx - x[i]; vx[i] = -vx[i]; }
        continue;
      }
      let T, sign;
      if (x[i] < 0) { T = this.Thot; sign = 1; x[i] = -x[i]; }
      else if (x[i] > Lx) { T = this.Tcold; sign = -1; x[i] = 2 * Lx - x[i]; }
      else continue;
      const s = Math.sqrt(T / m[i]);
      let u = 0;
      while (u === 0) u = this.rng();
      vx[i] = sign * s * Math.sqrt(-2 * Math.log(u));
      vy[i] = s * this.gauss();
    }

    // 2b. background temperature: with probability nu dt, a new velocity drawn at T(x)
    if (this.background) {
      const p = this.nu * dt;
      for (let i = 0; i < N; i++) {
        if (this.rng() >= p) continue;
        const s = Math.sqrt(this.T(x[i]) / m[i]);
        vx[i] = s * this.gauss(); vy[i] = s * this.gauss();
      }
    }

    // 3. elastic collisions between touching, approaching disks (cell list, cell side >= 1)
    if (this.collisions) this.collide();
    this.t += dt;
  };

  Sim.prototype.T = function (x) {               // the background temperature: linear across the box
    return this.Thot + (this.Tcold - this.Thot) * x / this.Lx;
  };

  Sim.prototype.collide = function () {
    const { N, Lx, Ly, x, y, vx, vy, m } = this;
    const nx = Math.floor(Lx), ny = Math.floor(Ly);   // 24 x 16 cells of side 1
    const cw = Lx / nx, ch = Ly / ny;
    if (!this.head || this.head.length !== nx * ny) {
      this.head = new Int32Array(nx * ny);
      this.next = new Int32Array(N);
    }
    const head = this.head, next = this.next;
    head.fill(-1);
    for (let i = 0; i < N; i++) {
      const cx = Math.min(nx - 1, Math.max(0, Math.floor(x[i] / cw)));
      const cy = Math.min(ny - 1, Math.max(0, Math.floor(y[i] / ch)));
      const c = cx + nx * cy;
      next[i] = head[c]; head[c] = i;
    }
    // each cell against itself and 4 forward neighbours (half shell), y periodic if this.periodic
    const nb = [[1, 0], [-1, 1], [0, 1], [1, 1]];
    for (let cy = 0; cy < ny; cy++) {
      for (let cx = 0; cx < nx; cx++) {
        const c = cx + nx * cy;
        for (let i = head[c]; i !== -1; i = next[i]) {
          for (let j = next[i]; j !== -1; j = next[j]) this.pair(i, j);
          for (let k = 0; k < 4; k++) {
            const ox = cx + nb[k][0];
            if (ox < 0 || ox >= nx) continue;
            let oy = cy + nb[k][1];
            if (oy >= ny) { if (!this.periodic) continue; oy -= ny; }
            for (let j = head[ox + nx * oy]; j !== -1; j = next[j]) this.pair(i, j);
          }
        }
      }
    }
  };

  Sim.prototype.pair = function (i, j) {
    const { Ly, x, y, vx, vy, m } = this;
    const dx = x[i] - x[j];
    let dy = y[i] - y[j];
    if (this.periodic) dy -= Ly * Math.round(dy / Ly);
    const d2 = dx * dx + dy * dy;
    if (d2 >= 1 || d2 === 0) return;
    const u = ((vx[i] - vx[j]) * dx + (vy[i] - vy[j]) * dy) / d2;
    if (u >= 0) return;                          // already moving apart
    const mi = m[i], mj = m[j], s = mi + mj;
    vx[i] -= 2 * mj / s * u * dx; vy[i] -= 2 * mj / s * u * dy;
    vx[j] += 2 * mi / s * u * dx; vy[j] += 2 * mi / s * u * dy;
  };

  const api = { Sim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HardDisks = api;
})(typeof window !== 'undefined' ? window : this);
