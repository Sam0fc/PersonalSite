// Draws and animates a HardDisks.Sim (sim.js, load it first) in a <canvas>: the hot wall on the left, the
// cold wall on the right (plain with a background bath), insulating walls top and bottom. Used by the post's
// figures and the blog-page card.
//   HardDiskBox.animate(container, simOpts, { steps, premix, settle, bars })
// container holds the canvas; simOpts go to HardDisks.Sim; steps per frame (default 25).
// premix (default 0): steps run straight away, so the box starts mixed (the card).
// settle (default 0): if set, fast-forward and reset buttons go just below the container's bottom-right
//   corner, on the page background.
//   Fast-forward runs `settle` steps, enough to reach the steady state, in ~6 ms slices a frame (the page
//   doesn't stall), drawn as it goes. Reset puts the box back on its starting grid.
// With simOpts.background, the box is shaded by the background T(x).
// bars (default true): behind the disks, a bar per half of the box for the mean mass of one disk in that half
// (total mass / number of disks; smoothed over the same sim time whether playing or fast-forwarding;
// bottom = the light mass, top = the heavy mass), a dashed line at the evenly mixed value and one dividing
// the halves. Hovering over the box (or tapping it, on touch screens) shows the bars' y axis and a key to the
// disk masses, in strips kept either side of the box. With bars the canvas draws the box's dark panel itself,
// so the axis and key sit on the page background: give the container no background or padding.
(function (root) {
  'use strict';
  const C = { bg: '#181825', heavy: '#a7c7f2', light: '#f2a7a7', hot: '#f38ba8', cold: '#89b4fa', side: '#45475a' };
  const WALL = 6;                                    // px
  const CSS = `
.hdb-controls { display: flex; justify-content: flex-end; gap: 0.2rem; margin: -1.3rem 0 1.5rem; }
.hdb-controls button { font: inherit; font-size: 1.15rem; line-height: 1; color: #7f849c; background: none;
  border: none; padding: 0.15rem 0.3rem; cursor: pointer; }
.hdb-controls button:hover, .hdb-controls button:focus-visible { color: #cdd6f4; }
.hdb-controls button:disabled { color: #45475a; cursor: default; }`;

  function button(label, title) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', title);
    return b;
  }

  function animate(container, simOpts, opts) {
    opts = opts || {};
    const steps = opts.steps ?? 25, settleSteps = opts.settle || 0, bars = opts.bars ?? true;
    const cv = container.querySelector('canvas');
    const seed = (simOpts && simOpts.seed) ?? 1;
    const sim = new HardDisks.Sim(Object.assign({ seed }, simOpts));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (let k = 0; k < (opts.premix || 0); k++) sim.step();
    let B, visible = false, toSettle = 0, looping = false, hover = false;

    const avg = [0, 0];                              // smoothed mean mass of a disk in the left and right halves
    const RATE = 0.003 / 25;                         // smoothing per step: 0.003 per 25-step frame
    function smooth(nSteps) { const a = RATE * nSteps; halfMeans().forEach((v, k) => { avg[k] += a * (v - avg[k]); }); }
    function halfMeans() {                           // mean mass per disk in each half
      const m = [0, 0], n = [0, 0];
      for (let i = 0; i < sim.N; i++) { const k = sim.x[i] < sim.Lx / 2 ? 0 : 1; m[k] += sim.m[i]; n[k]++; }
      return [0, 1].map(k => n[k] ? m[k] / n[k] : avg[k]);
    }
    function snapBars() { halfMeans().forEach((v, k) => { avg[k] = v; }); }
    snapBars();

    // With bars, the canvas draws its own dark panel round the box (PAD px of it), and keeps a strip of page
    // background either side of that for the hover axis (AX px, left) and key (KY px, right).
    const PAD = bars ? 13 : 0, AX = bars ? 44 : 0, KY = bars ? 40 : 0, INK = '#cdd6f4';  // INK: the page's text colour
    const ML = AX + PAD;                             // canvas x of the box's left edge

    // the walls act on disk centres, so the drawn box is one diameter bigger than the sim's Lx x Ly
    function fit() {
      const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, W = w - AX - KY - 2 * PAD;
      const s = (W - 2 * WALL) / (sim.Lx + 1), h = 2 * WALL + (sim.Ly + 1) * s, H = h + 2 * PAD;
      cv.style.height = H + 'px';
      cv.width = Math.round(w * dpr); cv.height = Math.round(H * dpr);
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      B = { ctx, w, W, h, H, s };
      draw();
    }

    // bar heights: the bottom of the box is the light mass (1), the top the heavy mass, so evenly mixed is half way
    const barY = v => B.h - WALL - (v - 1) / Math.max(sim.M - 1, 1e-9) * (B.h - 2 * WALL);

    function draw() {
      const { ctx, w, W, h, H, s } = B, r = 0.5 * s;
      ctx.clearRect(0, 0, w, H);
      if (PAD) {                                     // the dark panel round the box
        ctx.fillStyle = C.bg; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(AX, 0, W + 2 * PAD, H, 10); else ctx.rect(AX, 0, W + 2 * PAD, H);
        ctx.fill();
      }
      ctx.save(); ctx.translate(ML, PAD);            // the box, in its own coordinates: 0..W, 0..h
      ctx.fillStyle = C.side; ctx.fillRect(0, 0, W, h);
      if (!sim.background) {                         // coloured thermal walls; with a bath they're plain
        ctx.fillStyle = C.hot; ctx.fillRect(0, 0, WALL, h);
        ctx.fillStyle = C.cold; ctx.fillRect(W - WALL, 0, WALL, h);
      }
      ctx.fillStyle = C.bg; ctx.fillRect(WALL, WALL, W - 2 * WALL, h - 2 * WALL);
      if (sim.background) {                          // faint hot-to-cold shading: the background T(x)
        const g = ctx.createLinearGradient(WALL, 0, W - WALL, 0);
        g.addColorStop(0, 'rgba(243,139,168,0.16)'); g.addColorStop(1, 'rgba(137,180,250,0.16)');
        ctx.fillStyle = g; ctx.fillRect(WALL, WALL, W - 2 * WALL, h - 2 * WALL);
      }
      if (bars) {
        const x0 = WALL, iw = W - 2 * WALL, gap = 0.04 * iw, bw = iw / 2 - 1.5 * gap;
        ctx.fillStyle = 'rgba(205,214,244,0.07)';
        for (const k of [0, 1]) ctx.fillRect(x0 + gap + k * (bw + gap), barY(avg[k]), bw, h - WALL - barY(avg[k]));
        ctx.strokeStyle = 'rgba(205,214,244,0.25)'; ctx.lineWidth = 1; ctx.setLineDash([6, 5]);
        const ym = Math.round(barY((sim.M + 1) / 2)) + 0.5;               // the evenly mixed value
        ctx.beginPath(); ctx.moveTo(x0, ym); ctx.lineTo(x0 + iw, ym); ctx.stroke();
        const xm = Math.round(WALL + 0.5 * s + 0.5 * sim.Lx * s) + 0.5;   // x = Lx / 2: where the halves divide
        ctx.beginPath(); ctx.moveTo(xm, WALL); ctx.lineTo(xm, h - WALL); ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const pass of [0, 1]) {                   // light first, heavy on top
        ctx.fillStyle = pass ? C.heavy : C.light;
        for (let i = 0; i < sim.N; i++) {
          if (sim.heavy[i] !== pass) continue;
          ctx.beginPath();
          ctx.arc(WALL + r + sim.x[i] * s, h - WALL - r - sim.y[i] * s, r - 0.5, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      ctx.restore();
      if (bars && hover) overlay(r);
    }

    // on hover, outside the box: the bars' y axis on the left (lightest, evenly mixed, heaviest), and a key to
    // the disk masses on the right, stacked
    function overlay(r) {
      const { ctx, W, h } = B;
      ctx.save(); ctx.translate(0, PAD);             // y as in the box
      ctx.font = '12px "Source Sans Pro", sans-serif'; ctx.textBaseline = 'middle';
      ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = 1;
      const ax = AX - 4.5;                           // the axis line, just left of the panel
      ctx.beginPath(); ctx.moveTo(ax, barY(1)); ctx.lineTo(ax, barY(sim.M)); ctx.stroke();
      ctx.textAlign = 'right';
      for (const v of [1, (sim.M + 1) / 2, sim.M]) {
        const y = Math.round(barY(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(ax - 4, y); ctx.lineTo(ax, y); ctx.stroke();
        ctx.fillText(Number.isInteger(v) ? String(v) : v.toFixed(1), ax - 6, Math.min(h - 7, Math.max(7, y)));
      }
      ctx.save(); ctx.translate(9, h / 2); ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center'; ctx.fillText('mean mass', 0, 0);
      ctx.restore();

      const dr = Math.min(r, 6), kx = ML + W + PAD + 8;
      [[C.light, '1'], [C.heavy, String(sim.M)]].forEach(([col, t], k) => {
        const y = WALL + dr + 2 + k * (2 * dr + 8);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(kx + dr, y, dr, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.fillText(t, kx + 2 * dr + 5, y);
      });
      ctx.restore();
    }

    // ---- fast-forward and reset
    let ffBtn = null;
    function fastForward() {
      toSettle = settleSteps;
      if (ffBtn) ffBtn.disabled = true;
      kick();
    }
    function settleSlice() {                         // one ~6 ms slice of a fast-forward
      const t0 = performance.now();
      while (toSettle > 0 && performance.now() - t0 < 6) {
        for (let k = 0; k < 200 && toSettle > 0; k++, toSettle--) {
          sim.step();
          if (bars && toSettle % 50 === 0) smooth(50);
        }
      }
      if (toSettle === 0 && ffBtn) ffBtn.disabled = false;
    }
    function reset() {
      toSettle = 0;
      if (ffBtn) ffBtn.disabled = false;
      sim.reset(seed);
      snapBars();
      draw();
    }
    if (settleSteps) {
      if (!document.getElementById('hdb-css')) {
        const st = document.createElement('style'); st.id = 'hdb-css'; st.textContent = CSS;
        document.head.appendChild(st);
      }
      const row = document.createElement('div'); row.className = 'hdb-controls';
      row.style.paddingRight = KY + 'px';            // line up with the panel's right edge
      ffBtn = button('\u23E9\uFE0E', 'Fast-forward to the steady state');
      const rs = button('\u21BA', 'Reset to the start');
      ffBtn.addEventListener('click', fastForward);
      rs.addEventListener('click', reset);
      row.append(ffBtn, rs);
      container.insertAdjacentElement('afterend', row);
    }

    // ---- run loop: plays at `steps` a frame while on screen; a fast-forward runs on screen or off.
    // With reduced motion, nothing plays: a fast-forward runs, then the settled box is drawn once.
    function frame() {
      if (toSettle > 0) {
        settleSlice();
        if (visible || toSettle === 0) draw();
      } else if (visible && !still) {
        for (let k = 0; k < steps; k++) sim.step();
        if (bars) smooth(steps);
        draw();
      }
      if (still && toSettle === 0) { looping = false; return; }
      requestAnimationFrame(frame);
    }
    function kick() { if (!looping) { looping = true; requestAnimationFrame(frame); } }

    if (bars) {
      cv.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hover = true; draw(); } });
      cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = false; draw(); } });
      cv.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') { hover = !hover; draw(); } });
    }

    fit();
    window.addEventListener('resize', fit);
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(cv);
    if (!still) kick();
    return sim;
  }

  root.HardDiskBox = { animate };
})(window);
