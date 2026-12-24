'use strict';
// Fries, the food: a red carton with a face, two long fries for arms,
// tips dipped in ketchup.
(function () {
  const { lerp, clamp, limb, limbPath, trace, ellipse, grad, rng, quad } = window.Kit;

  const LINE = '#6E2413';
  const RED = '#E8412F';
  const RED_DARK = '#B92A1E';
  const CREAM = '#FFF1D2';
  const FRY = '#FFD257';
  const FRY_LIGHT = '#FFE68F';
  const FRY_SIDE = '#EDA52B';
  const FRY_LINE = '#A8621A';
  const KETCHUP = '#D3221C';
  const INK = '#2C1712';

  // The bunch: fixed "random" sticks, back row first.
  const r = rng(11);
  const STICKS = [];
  for (let i = 0; i < 9; i++) STICKS.push({ x: -58 + i * 14.5, len: 104 + r() * 34 - Math.abs(i - 4) * 5, a: (i - 4) * 0.055 + (r() - 0.5) * 0.1, w: 14.5, back: true, k: 0.7 + r() * 0.6 });
  for (let i = 0; i < 8; i++) STICKS.push({ x: -52 + i * 15, len: 66 + r() * 40 - Math.abs(i - 3.5) * 4, a: (i - 3.5) * 0.07 + (r() - 0.5) * 0.14, w: 15.5, back: false, k: 0.7 + r() * 0.6 });
  STICKS[2].dip = true;
  STICKS[14].dip = true;

  function stick(ctx, f, S) {
    ctx.save();
    ctx.translate(f.x, -104);
    ctx.rotate(f.a + S.sway * 0.05 * f.k + S.look[0] * 0.012 * f.k + Math.sin(S.wagPhase + f.x) * 0.018 * S.wag);
    const h = f.len * (1 + S.squash * 0.012 * f.k);
    const w = f.w;
    const d = 4.6;
    ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = FRY_LINE;
    // side
    ctx.beginPath(); ctx.moveTo(w / 2, 10); ctx.lineTo(w / 2, -h); ctx.lineTo(w / 2 + d, -h - 4); ctx.lineTo(w / 2 + d, 10); ctx.closePath();
    ctx.fillStyle = FRY_SIDE; ctx.fill(); ctx.stroke();
    // front
    ctx.beginPath(); ctx.rect(-w / 2, -h, w, h + 10);
    ctx.fillStyle = grad(ctx, 0, -h, 0, 0, [0, FRY_LIGHT], [0.35, FRY], [1, '#F6BC3F']); ctx.fill(); ctx.stroke();
    // cut end
    ctx.beginPath(); ctx.moveTo(-w / 2, -h); ctx.lineTo(-w / 2 + d, -h - 4); ctx.lineTo(w / 2 + d, -h - 4); ctx.lineTo(w / 2, -h); ctx.closePath();
    ctx.fillStyle = '#FFF0B8'; ctx.fill(); ctx.stroke();
    if (f.dip) {
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h); ctx.lineTo(-w / 2 + d, -h - 4); ctx.lineTo(w / 2 + d, -h - 4); ctx.lineTo(w / 2 + d, -h + 15);
      ctx.quadraticCurveTo(w / 2, -h + 24, w * 0.24, -h + 15); ctx.quadraticCurveTo(0, -h + 10, -w * 0.18, -h + 19);
      ctx.quadraticCurveTo(-w * 0.36, -h + 25, -w / 2, -h + 15); ctx.closePath();
      ctx.fillStyle = KETCHUP; ctx.fill(); ctx.strokeStyle = '#7E120E'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w / 2 + 4, -h + 5); ctx.lineTo(-w / 2 + 4, -h + 11); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.stroke();
    }
    ctx.restore();
  }

  function frontPanel(ctx) {
    ctx.beginPath();
    ctx.moveTo(-82, -132);
    ctx.quadraticCurveTo(-44, -96, 0, -96);
    ctx.quadraticCurveTo(44, -96, 82, -132);
    ctx.lineTo(60, 2);
    ctx.quadraticCurveTo(0, 10, -60, 2);
    ctx.closePath();
  }

  function eye(ctx, x, y, S) {
    ctx.save();
    ctx.translate(x, y);
    const closed = Math.max(S.happy, S.sleep);
    ctx.lineCap = 'round';
    if (closed > 0.5) {
      ctx.beginPath();
      if (S.happy >= S.sleep) { ctx.moveTo(-11, 4); ctx.quadraticCurveTo(0, -11, 11, 4); } else { ctx.moveTo(-10, 0); ctx.quadraticCurveTo(0, 8, 10, 0); }
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.scale(1, clamp(1 - S.blink, 0.08, 1) * (1 - closed * 0.8));
    ellipse(ctx, 0, 0, 14, 15.5); ctx.fillStyle = '#FFFDF8'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.stroke();
    const lx = S.look[0] * 5.2;
    const ly = S.look[1] * 5.6;
    ellipse(ctx, lx, ly, 7.6, 8.6); ctx.fillStyle = INK; ctx.fill();
    ellipse(ctx, lx - 2.6, ly - 3.2, 2.7, 2.9); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }

  function face(ctx, S) {
    ctx.save();
    ctx.translate(S.look[0] * 4, S.look[1] * 3 + S.sleep * 3);
    for (const s of [1, -1]) { ellipse(ctx, s * 41, -42, 9, 5.6); ctx.fillStyle = 'rgba(255,170,140,0.6)'; ctx.fill(); }
    eye(ctx, -24, -62, S);
    eye(ctx, 24, -62, S);
    const open = clamp(0.3 + S.energy * 0.5 + S.happy * 0.7 - S.sleep, 0, 1);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (open < 0.05) {
      ellipse(ctx, 0, -38, 4, 3); ctx.fillStyle = '#6B1511'; ctx.fill(); ctx.stroke();
    } else {
      const d = 5 + open * 17;
      const mouth = new Path2D();
      mouth.moveTo(-12, -43); mouth.quadraticCurveTo(0, -40, 12, -43); mouth.quadraticCurveTo(11, -43 + d, 0, -43 + d); mouth.quadraticCurveTo(-11, -43 + d, -12, -43); mouth.closePath();
      ctx.fillStyle = '#6B1511'; ctx.fill(mouth);
      ctx.save(); ctx.clip(mouth); ellipse(ctx, 0, -40 + d, 8, d * 0.45); ctx.fillStyle = '#FF9A8D'; ctx.fill(); ctx.restore();
      ctx.stroke(mouth);
    }
    ctx.restore();
  }

  function carton(ctx, S) {
    // back wall
    ctx.beginPath();
    ctx.moveTo(-79, -128); ctx.quadraticCurveTo(0, -172, 79, -128); ctx.lineTo(58, 0); ctx.lineTo(-58, 0); ctx.closePath();
    ctx.fillStyle = RED_DARK; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
    for (const f of STICKS) stick(ctx, f, S);
    frontPanel(ctx);
    ctx.fillStyle = grad(ctx, -80, 0, 80, 0, [0, '#F2523C'], [0.55, RED], [1, '#D0341F']); ctx.fill();
    ctx.save(); ctx.clip();
    // cream stripes that follow the taper
    ctx.fillStyle = CREAM;
    for (const [a, b] of [[-0.93, -0.78], [0.78, 0.93]]) {
      ctx.beginPath(); ctx.moveTo(a * 84, -140); ctx.lineTo(b * 84, -140); ctx.lineTo(b * 60, 12); ctx.lineTo(a * 60, 12); ctx.closePath(); ctx.fill();
    }
    // rim
    ctx.beginPath(); ctx.moveTo(-86, -134); ctx.quadraticCurveTo(-46, -95, 0, -95); ctx.quadraticCurveTo(46, -95, 86, -134);
    ctx.strokeStyle = CREAM; ctx.lineWidth = 12; ctx.stroke();
    ctx.restore();
    frontPanel(ctx);
    ctx.strokeStyle = LINE; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
  }

  window.defineCharacter('fries-classic', {
    theme: {
      case: '#4A2A22', caseDark: '#2F1914', key: '#FFF6E2', keyDim: '#FFE2A6', keyDark: '#CFAE7E', accent: '#E8412F', lit: '#FFC21F', line: '#5A2A1C',
    },
    shoulders: { L: [-68, -84], R: [68, -84] },
    head: [0, -62],
    hit: [[0, -70, 82, 78], [0, -175, 78, 66]],
    hiddenKey: '🍟',
    say: ['刚出锅！', '别吃我！', '要番茄酱吗？', '趁热～'],

    drawBody(ctx, S) {
      S.apply(ctx);
      carton(ctx, S);
      face(ctx, S);
    },

    drawArm(ctx, side, sh, hand) {
      const s = side === 'L' ? -1 : 1;
      const tip = [hand[0], hand[1] + 1];
      const reach = Math.hypot(tip[0] - sh[0], tip[1] - sh[1]);
      const c = [lerp(sh[0], tip[0], 0.42) + s * clamp(64 - reach * 0.28, 10, 48), lerp(sh[1], tip[1], 0.3) - clamp(reach * 0.12, 8, 26)];
      const w = 19;
      const l = limb(sh, c, tip, w, w, 20);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      limbPath(ctx, l);
      ctx.fillStyle = grad(ctx, sh[0], sh[1], tip[0], tip[1], [0, '#F6BC3F'], [0.4, FRY], [1, FRY_LIGHT]); ctx.fill();
      // shaded face along the lower side, which makes it read as a square stick
      const inner = s < 0 ? l.left : l.right;
      const outer = s < 0 ? l.right : l.left;
      const low = inner[10][1] > outer[10][1] ? inner : outer;
      const high = low === inner ? outer : inner;
      const edge = low.map((p, i) => [lerp(p[0], high[i][0], 0.3), lerp(p[1], high[i][1], 0.3)]);
      ctx.beginPath(); trace(ctx, low); trace(ctx, edge.slice().reverse(), false); ctx.closePath(); ctx.fillStyle = FRY_SIDE; ctx.fill();
      ctx.beginPath(); trace(ctx, edge); ctx.strokeStyle = 'rgba(168,98,26,0.45)'; ctx.lineWidth = 1.3; ctx.stroke();
      limbPath(ctx, l); ctx.strokeStyle = FRY_LINE; ctx.lineWidth = 2.4; ctx.stroke();
      // ketchup
      const k = limb(sh, c, tip, w + 2.5, w + 3.5, 8, 0.74, 1);
      const a = k.left[0];
      const b = k.right[0];
      const m1 = quad(sh, c, tip, 0.71);
      const m2 = quad(sh, c, tip, 0.8);
      ctx.beginPath(); trace(ctx, k.left);
      const e1 = k.left[8];
      const e2 = k.right[8];
      ctx.quadraticCurveTo(lerp(e1[0], e2[0], 0.5) + (tip[0] - c[0]) * 0.05, lerp(e1[1], e2[1], 0.5) + (tip[1] - c[1]) * 0.05 + 3, e2[0], e2[1]);
      trace(ctx, k.right.slice().reverse(), false);
      ctx.quadraticCurveTo(lerp(b[0], m1[0], 0.6), lerp(b[1], m1[1], 1.2), m2[0], m2[1]);
      ctx.quadraticCurveTo(lerp(a[0], m1[0], 0.6), lerp(a[1], m1[1], 1.2), a[0], a[1]);
      ctx.closePath();
      ctx.fillStyle = KETCHUP; ctx.fill(); ctx.strokeStyle = '#7E120E'; ctx.lineWidth = 2.2; ctx.stroke();
      const h1 = lerp(k.left[3][0], k.right[3][0], 0.28);
      const h2 = lerp(k.left[3][1], k.right[3][1], 0.28);
      const h3 = lerp(k.left[6][0], k.right[6][0], 0.28);
      const h4 = lerp(k.left[6][1], k.right[6][1], 0.28);
      ctx.beginPath(); ctx.moveTo(h1, h2); ctx.lineTo(h3, h4); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3; ctx.stroke();
    },

    // A little salt jumps off the top on every key.
    onHit(S, add) {
      for (let i = 0; i < 2; i++) {
        const p = S.toScene([(Math.random() - 0.5) * 110, -212 - Math.random() * 14]);
        add({ kind: 'salt', life: 0.7, x: p[0], y: p[1], vx: (Math.random() - 0.5) * 60, vy: -70 - Math.random() * 50, g: 420, size: 2.4 + Math.random() * 1.6, a: Math.random() * 3 });
      }
    },
    drawBit(ctx, p) {
      ctx.rotate(p.a + p.age * 5);
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = 'rgba(120,80,40,0.55)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.rect(-p.size / 2, -p.size / 2, p.size, p.size); ctx.fill(); ctx.stroke();
    },

    drawIcon(ctx, size) {
      const S = { look: [0, 0], blink: 0, happy: 0, sleep: 0, energy: 0.2, sway: 0, wag: 0, wagPhase: 0, squash: 0 };
      ctx.save();
      ctx.translate(size / 2, size * 0.97);
      ctx.scale(size / 250, size / 250);
      carton(ctx, S);
      face(ctx, S);
      ctx.restore();
    },
  });
})();
