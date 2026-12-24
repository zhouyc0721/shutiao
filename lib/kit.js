'use strict';
// Small drawing helpers shared by every character.
(function () {
  const TAU = Math.PI * 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Closed or open smooth curve through points (Catmull-Rom to Bezier).
  function smooth(ctx, pts, closed) {
    const n = pts.length;
    const at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      ctx.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
        p2[0], p2[1]);
    }
    if (closed) ctx.closePath();
  }

  // Fur outline. Points are [x, y] for a smooth join or [x, y, 1] for a pointed tuft.
  function fur(ctx, pts, open, join) {
    const n = pts.length;
    if (join) ctx.lineTo(pts[0][0], pts[0][1]); else ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (open ? n - 1 : n); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      // Tufts leave the body in an outward bow and come back in a hollow one.
      const bow = b[2] ? 0.2 : a[2] ? -0.12 : 0.1;
      ctx.quadraticCurveTo(
        a[0] + dx * 0.55 + (dy / len) * len * bow,
        a[1] + dy * 0.55 - (dx / len) * len * bow,
        b[0], b[1]);
    }
    if (!open) ctx.closePath();
  }

  // Left-right symmetric fur shape from its right half (first and last point on x = 0).
  function sym(ctx, pts, fill, stroke, width) {
    for (const side of [1, -1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(-1, pts[0][1]);
      fur(ctx, pts, true, true);
      ctx.lineTo(-1, pts[pts.length - 1][1]);
      ctx.lineTo(-1, pts[0][1]);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }
    if (!stroke) return;
    for (const side of [1, -1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      fur(ctx, pts, true);
      ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }
  const quad = (p0, c, p1, t) => {
    const u = 1 - t;
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]];
  };

  // A tapered limb along a quadratic curve. Returns its two edges.
  function limb(p0, c, p1, w0, w1, n = 16, t0 = 0, t1 = 1) {
    const left = [];
    const right = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(t0, t1, i / n);
      const [x, y] = quad(p0, c, p1, t);
      let dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0]);
      let dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1]);
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const w = lerp(w0, w1, t) / 2;
      left.push([x + dy * w, y - dx * w]);
      right.push([x - dy * w, y + dx * w]);
    }
    return { left, right };
  }
  function trace(ctx, pts, first = true) {
    pts.forEach((p, i) => (i === 0 && first ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  }
  function limbPath(ctx, l) {
    ctx.beginPath();
    trace(ctx, l.left);
    trace(ctx, l.right.slice().reverse(), false);
    ctx.closePath();
  }

  function ellipse(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  }
  function round(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }
  function grad(ctx, x0, y0, x1, y1, ...stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([t, c]) => g.addColorStop(t, c));
    return g;
  }
  // Repeatable pseudo random numbers, so a drawing looks the same each frame.
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  window.Kit = { TAU, lerp, clamp, smooth, fur, sym, quad, limb, limbPath, trace, ellipse, round, grad, rng };
  window.Characters = {};
  window.defineCharacter = (id, def) => { window.Characters[id] = def; };
})();
