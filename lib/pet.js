'use strict';
// The stage: turns key, button and cursor events into motion and asks the chosen
// character to draw itself. Knows nothing about what the character looks like.
//
// A character is an object with:
//   theme               colours of keyboard and mouse
//   shoulders           {L:[x,y], R:[x,y]} in body coordinates (0,0 = middle of the seat, y up is negative)
//   head                [x, y] in body coordinates, used for the eye direction
//   drawBody(ctx, S)    everything behind the keyboard
//   drawArm(ctx, side, shoulder, hand, S)
//   drawIcon(ctx, size) head for the menu bar / tray
//   hit                 [[x, y, rx, ry], ...] ellipses that react to the mouse (body coordinates)
//   hiddenKey           text on the floating key when the name is hidden
//   say                 lines for when it is petted (optional)
//   onHit(S, add)       optional: throw particles
(function () {
  const { clamp, lerp } = window.Kit;
  const Board = window.Board;
  const W = 480;
  const H = 440;
  const SEAT = { x: 303, y: 349 };
  const REST = { L: [256, 351], R: [350, 351] };
  const PAD = { x: 74, y: 380, rx: 30, ry: 24 };
  const SLEEP_AFTER = 180;
  const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

  class Pet {
    constructor(character, opts = {}) {
      this.c = character;
      this.mac = !!opts.mac;
      this.labels = opts.labels !== false; // floating key names
      this.skin = opts.skin || null; // colours of keyboard and mouse, instead of the look's own
      this.focus = null; // { phase, endsAt, len, left, paused }
      this.t = 0;
      this.lit = new Map();
      this.held = new Map();
      this.caps = [];
      this.bits = [];
      this.S = {
        t: 0, look: [0, 0], lookTo: [0, 0], blink: 0, happy: 0, happyUntil: 0, sleep: 0, energy: 0,
        lean: 0, leanTo: 0, squash: 0, squashV: 0, wag: 0, wagPhase: 0, twitch: 0, sway: 0, swayV: 0,
        say: null, sayUntil: 0, dragging: false,
        toScene: (p) => this.toScene(p),
        apply: (ctx) => ctx.transform(...this.matrix()),
      };
      this.arms = {};
      for (const s of ['L', 'R']) {
        this.arms[s] = { x: REST[s][0], y: REST[s][1], tx: REST[s][0], ty: REST[s][1], lift: 0, mode: 'rest', until: 0, downUntil: 0, key: null };
      }
      this.mouse = { x: PAD.x, y: PAD.y, tx: PAD.x, ty: PAD.y, left: 0, right: 0, downL: false, downR: false, movedAt: -99 };
      this.nextBlink = 2;
      this.blinkAt = -9;
      this.nextFidget = 7;
      this.lastInput = 0;
    }

    get theme() { return this.skin ? { ...this.c.theme, ...this.skin } : this.c.theme; }
    setCharacter(c) { this.c = c; this.bits = []; this.hop(5); }
    say(text, ms = 3000) { this.wake(); this.S.say = text; this.S.sayUntil = this.t + ms / 1000; this.hop(3); }
    // Whole minutes left (0..), or null when no timer runs.
    timer() {
      const f = this.focus;
      if (!f || f.phase === 'idle') return null;
      const left = f.paused ? f.left : Math.max(0, f.endsAt - Date.now());
      return { left, share: left / (f.len * 60000), work: f.phase === 'work', paused: f.paused };
    }

    // ---- events ----
    wake() {
      this.lastInput = this.t;
    }
    key(code, down) {
      if (!down) {
        const h = this.held.get(code);
        if (h) { this.held.delete(code); }
        return;
      }
      this.wake();
      const k = Board.find(code);
      const L = this.arms.L;
      const R = this.arms.R;
      const mousing = L.mode === 'mouse' && this.t - this.mouse.movedAt < 0.35;
      let side = k.x < Board.G.cx ? 'L' : 'R';
      const busy = (a) => a.mode === 'key' && this.t < a.downUntil && Math.hypot(a.tx - k.x, a.ty - k.y) > 14;
      if (side === 'L' && mousing) side = 'R';
      else if (busy(this.arms[side]) && Math.abs(k.x - Board.G.cx) < 70) side = side === 'L' ? 'R' : 'L';
      const a = this.arms[side];
      a.mode = 'key';
      a.key = code;
      a.tx = k.x; a.ty = k.y - 1;
      // Land in the very frame the key goes down; the rest of the motion is follow-through.
      a.x = lerp(a.x, a.tx, 0.85); a.y = lerp(a.y, a.ty, 0.85);
      a.lift = 0;
      a.downUntil = this.t + 0.07;
      a.until = this.t + 0.9;
      if (code !== 'Unknown') this.held.set(code, k.code);
      this.lit.set(k.code, 1);
      this.pop(code === 'Unknown' ? this.c.hiddenKey : Board.label(code, this.mac), k.x, k.y - 16);
      const S = this.S;
      S.energy = Math.min(1, S.energy + 0.09);
      S.squashV += 2.4;
      S.swayV += (side === 'L' ? -1 : 1) * 1.6;
      S.leanTo = clamp((k.x - Board.G.cx) / 150, -1, 1) * 0.035;
      if (this.c.onHit) this.c.onHit(S, (b) => { if (this.bits.length < 60) this.bits.push({ age: 0, ...b }); }, { x: k.x, y: k.y, side });
    }
    button(i, down) {
      const m = this.mouse;
      if (i === 0) m.downL = down; else m.downR = down;
      if (!down) return;
      this.wake();
      if (i === 0) m.left = 1; else m.right = 1;
      this.grabMouse();
      this.pop(Board.label(i === 0 ? 'MouseLeft' : 'MouseRight'), m.tx, m.ty - 40);
      this.S.squashV += 1.2;
    }
    // px, py: cursor relative to the scene; nx, ny: position on the screen, 0..1
    cursor(px, py, nx, ny, dragging) {
      const S = this.S;
      this.wake();
      S.dragging = !!dragging;
      const h = this.toScene(this.c.head);
      const dx = px - h[0];
      const dy = py - h[1];
      const d = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, d / 130);
      S.lookTo = [(dx / d) * m, (dy / d) * m];
      if (dragging) return;
      this.mouse.tx = PAD.x + (clamp(nx, 0, 1) - 0.5) * 2 * PAD.rx;
      this.mouse.ty = PAD.y + (clamp(ny, 0, 1) - 0.5) * 2 * PAD.ry;
      const typing = this.arms.L.mode === 'key' && this.t < this.arms.L.downUntil + 0.25;
      if (!typing) this.grabMouse();
    }
    grabMouse() {
      this.mouse.movedAt = this.t;
      const a = this.arms.L;
      a.mode = 'mouse';
      a.until = this.t + 6;
      this.S.leanTo = -0.2;
    }
    pet() {
      const S = this.S;
      this.wake();
      S.happyUntil = this.t + 1.8;
      this.hop(6);
      const lines = this.c.say || [];
      if (lines.length) { S.say = lines[Math.floor(Math.random() * lines.length)]; S.sayUntil = this.t + 2; }
      const h = this.toScene(this.c.head);
      for (let i = 0; i < 4; i++) {
        this.bits.push({ kind: 'heart', age: -i * 0.09, life: 1.2, x: h[0] - 50 + i * 33, y: h[1] - 40, vx: (i - 1.5) * 9, vy: -46, g: 0, size: 7 + (i % 2) * 3 });
      }
    }
    hop(v) { this.S.squashV += v; this.S.swayV += (Math.random() - 0.5) * 6; }
    pop(text, x, y) {
      if (!text || !this.labels) return;
      for (const c of this.caps) if (Math.abs(c.x - x) < 30 && c.age < 0.5) c.push += 15;
      this.caps.push({ text, x: clamp(x + (Math.random() - 0.5) * 6, 26, W - 26), y, age: 0, push: 0, off: 0 });
      if (this.caps.length > 14) this.caps.shift();
    }

    // ---- motion ----
    toScene(p) {
      const [a, b, c, d, e, f] = this.matrix();
      return [a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f];
    }
    // Squash and a sideways shear around the seat: the higher up, the further it leans.
    matrix() {
      const S = this.S;
      return [1 + S.squash * 0.02, 0, -S.lean, 1 - S.squash * 0.03, SEAT.x, SEAT.y];
    }

    step(dt) {
      dt = Math.min(dt, 0.05);
      this.t += dt;
      const t = this.t;
      const S = this.S;
      S.t = t;

      // look and blink
      const kl = ease(dt, 0.05);
      S.look[0] = lerp(S.look[0], S.lookTo[0], kl);
      S.look[1] = lerp(S.look[1], S.lookTo[1], kl);
      if (t > this.nextBlink) { this.blinkAt = t; this.nextBlink = t + 2.4 + Math.random() * 3.6; }
      const b = (t - this.blinkAt) / 0.16;
      S.blink = b >= 0 && b < 1 ? Math.sin(b * Math.PI) : 0;

      const asleep = t - this.lastInput > SLEEP_AFTER;
      S.sleep = lerp(S.sleep, asleep ? 1 : 0, ease(dt, asleep ? 0.8 : 0.06));
      if (S.sleep < 0.002) S.sleep = 0;
      S.happy = lerp(S.happy, t < S.happyUntil ? 1 : 0, ease(dt, 0.06));
      if (S.happy < 0.002) S.happy = 0;
      if (S.say && t > S.sayUntil) S.say = null;

      // small idle gesture now and then
      if (t > this.nextFidget) {
        this.nextFidget = t + 6 + Math.random() * 9;
        if (!asleep) { S.twitch = 1; S.wag = Math.max(S.wag, 0.55); }
        else this.bits.push({ kind: 'z', age: 0, life: 2.4, x: this.toScene(this.c.head)[0] + 52, y: this.toScene(this.c.head)[1] - 40, vx: 9, vy: -20, g: 0, size: 15 });
      }
      S.twitch = Math.max(0, S.twitch - dt * 1.6);

      // springs
      S.energy = Math.max(0, S.energy - dt * 0.35);
      S.squashV += (-S.squash * 420 - S.squashV * 22) * dt;
      S.squash += S.squashV * dt * 6;
      S.swayV += (-S.sway * 190 - S.swayV * 7) * dt;
      S.sway += S.swayV * dt;
      S.wag = Math.max(S.wag - dt * 0.4, S.energy, S.happy);
      S.wagPhase += dt * (5 + S.wag * 13) * (S.wag > 0.01 ? 1 : 0);

      // arms
      const m = this.mouse;
      for (const s of ['L', 'R']) {
        const a = this.arms[s];
        if (a.mode === 'mouse') {
          if (t > a.until) { a.mode = 'rest'; S.leanTo = 0; }
        } else if (a.mode === 'key') {
          const down = this.held.has(a.key) || t < a.downUntil;
          if (down) { a.until = Math.max(a.until, t + 0.6); a.lift = 0; }
          else a.lift = lerp(a.lift, 1, ease(dt, 0.035));
          if (t > a.until) { a.mode = 'rest'; if (this.arms.L.mode !== 'mouse') S.leanTo = 0; }
        }
        if (a.mode === 'rest') { a.tx = REST[s][0]; a.ty = REST[s][1]; a.lift = lerp(a.lift, 0, ease(dt, 0.09)); }
      }
      const km = ease(dt, 0.018);
      m.x = lerp(m.x, m.tx, km); m.y = lerp(m.y, m.ty, km);
      m.left = m.downL ? 1 : Math.max(0, m.left - dt * 9);
      m.right = m.downR ? 1 : Math.max(0, m.right - dt * 9);
      if (this.arms.L.mode === 'mouse') { this.arms.L.tx = m.x + 3; this.arms.L.ty = m.y - 6; this.arms.L.lift = 0; }
      for (const s of ['L', 'R']) {
        const a = this.arms[s];
        const k = ease(dt, a.mode === 'key' ? 0.012 : a.mode === 'mouse' ? 0.03 : 0.09);
        a.x = lerp(a.x, a.tx, k); a.y = lerp(a.y, a.ty, k);
      }
      S.lean = lerp(S.lean, S.leanTo, ease(dt, 0.09));

      // keys
      const holding = new Set(this.held.values());
      for (const [code, v] of this.lit) {
        const n = holding.has(code) ? 1 : v - dt * 8;
        if (n <= 0) this.lit.delete(code); else this.lit.set(code, n);
      }
      for (const c of this.caps) { c.age += dt; c.off = lerp(c.off, c.push, ease(dt, 0.05)); }
      this.caps = this.caps.filter((c) => c.age < 1.1);
      for (const p of this.bits) {
        p.age += dt;
        if (p.age < 0) continue;
        p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      }
      this.bits = this.bits.filter((p) => p.age < p.life);
    }

    // True while something on stage is moving. When false the caller may stop drawing.
    busy() {
      const S = this.S;
      const armMoving = ['L', 'R'].some((s) => {
        const a = this.arms[s];
        return a.mode === 'key' || Math.hypot(a.x - a.tx, a.y - a.ty) > 0.15 || (a.mode === 'rest' && a.lift > 0.01);
      });
      return armMoving || this.caps.length > 0 || this.bits.length > 0 || this.lit.size > 0 ||
        S.wag > 0.01 || S.twitch > 0 || S.happy > 0 || S.say !== null || S.dragging ||
        (S.sleep > 0 && S.sleep < 0.98) || (this.t - this.lastInput > SLEEP_AFTER && S.sleep < 0.98) ||
        Math.abs(S.squash) > 0.01 || Math.abs(S.squashV) > 0.05 || Math.abs(S.sway) > 0.004 || Math.abs(S.swayV) > 0.02 ||
        Math.abs(S.lean - S.leanTo) > 0.0008 || Math.abs(this.mouse.x - this.mouse.tx) > 0.1 || Math.abs(this.mouse.y - this.mouse.ty) > 0.1 ||
        Math.hypot(S.look[0] - S.lookTo[0], S.look[1] - S.lookTo[1]) > 0.004 || (this.t - this.blinkAt) < 0.2;
    }
    // Seconds until something happens by itself (blink, fidget, falling asleep, letting go of the mouse).
    nextEvent() {
      const wait = [this.nextFidget - this.t];
      if (this.timer()) wait.push(5);
      if (this.S.sleep < 0.5) {
        wait.push(this.nextBlink - this.t, this.lastInput + SLEEP_AFTER - this.t);
        if (this.arms.L.mode === 'mouse') wait.push(this.arms.L.until - this.t);
      }
      return Math.max(0.02, Math.min(...wait) + 0.005);
    }

    hit(x, y) {
      if (y > Board.G.top - 6 && y < Board.G.bottom + 10 && x > 138 && x < 468) return true;
      if (Math.hypot((x - this.mouse.x) / 19, (y - this.mouse.y) / 25) < 1) return true;
      return this.hitBody(x, y);
    }
    hitBody(x, y) {
      return this.c.hit.some(([hx, hy, rx, ry]) => {
        const p = this.toScene([hx, hy]);
        return Math.hypot((x - p[0]) / rx, (y - p[1]) / ry) < 1;
      });
    }

    // ---- drawing ----
    draw(ctx) {
      const S = this.S;
      const c = this.c;
      const theme = this.theme;
      // desk shadow
      ctx.save();
      ctx.fillStyle = 'rgba(40,20,5,0.13)';
      ctx.beginPath(); ctx.ellipse(303, 425, 176, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(this.mouse.x + 1, this.mouse.y + 20, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      ctx.save();
      c.drawBody(ctx, S);
      ctx.restore();
      Board.draw(ctx, theme, this.lit);
      Board.drawMouse(ctx, theme, this.mouse);
      // The arm that reaches further forward is drawn last.
      const order = this.arms.L.y - this.arms.L.lift * 14 > this.arms.R.y - this.arms.R.lift * 14 ? ['R', 'L'] : ['L', 'R'];
      for (const s of order) {
        const a = this.arms[s];
        ctx.save();
        c.drawArm(ctx, s, this.toScene(c.shoulders[s]), [a.x, a.y - a.lift * 15], S);
        ctx.restore();
      }
      for (const p of this.bits) if (p.age >= 0) drawBit(ctx, p, c);
      const tm = this.timer();
      if (tm) drawTimer(ctx, tm, c.theme);
      for (const k of this.caps) drawCap(ctx, k, c.theme);
      if (S.say) drawSay(ctx, S, c.theme);
    }
  }

  function drawCap(ctx, k, theme) {
    const inn = clamp(k.age / 0.07, 0, 1);
    const out = clamp((k.age - 0.65) / 0.45, 0, 1);
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.font = '600 14px "PingFang SC","Microsoft YaHei UI","Segoe UI",sans-serif';
    const w = Math.max(24, ctx.measureText(k.text).width + 15);
    ctx.translate(k.x, k.y - 20 - k.off - k.age * 16);
    const s = 0.75 + 0.25 * inn + 0.12 * Math.sin(inn * Math.PI);
    ctx.scale(s, s);
    ctx.beginPath(); ctx.roundRect(-w / 2, -9, w, 24, 6.5); ctx.fillStyle = theme.line; ctx.fill();
    ctx.beginPath(); ctx.roundRect(-w / 2 + 1.3, -11, w - 2.6, 22, 5.5); ctx.fillStyle = '#FFFDF8'; ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = theme.line; ctx.stroke();
    ctx.fillStyle = '#33241A';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.text, 0, 0.8);
    ctx.restore();
  }

  // Speech balloon in the free space on the left, tail towards the head.
  function drawSay(ctx, S, theme) {
    ctx.save();
    ctx.font = '600 16px "PingFang SC","Microsoft YaHei UI","Segoe UI",sans-serif';
    const max = 142;
    const lines = [''];
    for (const word of String(S.say).match(/[A-Za-z0-9,.'%]+|\s+|[^\sA-Za-z0-9]/gu) || []) {
      const last = lines.length - 1;
      const punct = /^[，。！？、～」）…：]$/u.test(word);
      if (lines[last] && !punct && ctx.measureText(lines[last] + word).width > max) lines.push(word.trim() ? word : ''); else lines[last] += word;
    }
    const w = Math.max(44, ...lines.map((l) => ctx.measureText(l).width)) + 24;
    const h = lines.length * 22 + 16;
    const x = Math.max(4, 158 - w);
    const y = Math.max(6, 128 - h);
    const inn = clamp((S.sayUntil - S.t) / 0.15, 0, 1);
    ctx.globalAlpha = inn;
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = theme.line; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
    const tx = x + w - 30;
    ctx.beginPath(); ctx.moveTo(tx, y + h - 1.2); ctx.lineTo(tx + 24, y + h + 13); ctx.lineTo(tx + 17, y + h - 1.2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx, y + h); ctx.lineTo(tx + 24, y + h + 13); ctx.lineTo(tx + 17, y + h); ctx.stroke();
    ctx.fillStyle = '#262626'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x + 12, y + 8 + 22 * i + 11.5));
    ctx.restore();
  }

  function drawTimer(ctx, f, theme) {
    const x = 74;
    const y = 300;
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, 27, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = theme.line; ctx.stroke();
    ctx.lineCap = 'round'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(x, y, 21, 0, Math.PI * 2); ctx.strokeStyle = '#EFEFEF'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(f.share, 0.001, 1));
    ctx.strokeStyle = f.work ? '#E1306C' : '#2FA66A'; ctx.stroke();
    ctx.fillStyle = '#262626'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (f.paused) { ctx.fillRect(x - 6, y - 7, 4, 14); ctx.fillRect(x + 2, y - 7, 4, 14); } else {
      ctx.font = '700 17px "Segoe UI","Helvetica Neue",sans-serif'; ctx.fillText(String(Math.ceil(f.left / 60000)), x, y + 0.5);
    }
    ctx.restore();
  }
  function drawBit(ctx, p, c) {
    const f = p.age / p.life;
    ctx.save();
    ctx.globalAlpha = 1 - f * f;
    ctx.translate(p.x, p.y);
    if (p.kind === 'heart') {
      const s = p.size * (0.6 + 0.4 * Math.min(1, p.age * 6));
      ctx.beginPath();
      ctx.moveTo(0, s * 0.9);
      ctx.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.8, -s * 1.2, 0, -s * 0.4);
      ctx.bezierCurveTo(s * 0.8, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9);
      ctx.fillStyle = '#FF6B7A'; ctx.fill();
    } else if (p.kind === 'z') {
      ctx.font = `800 ${p.size * (0.7 + f * 0.6)}px "Segoe UI",sans-serif`;
      ctx.lineWidth = 3; ctx.strokeStyle = '#FFFDF8'; ctx.strokeText('Z', 0, 0);
      ctx.fillStyle = c.theme.line; ctx.fillText('Z', 0, 0);
    } else if (c.drawBit) c.drawBit(ctx, p);
    ctx.restore();
  }

  window.Pet = Pet;
  window.Stage = { W, H, SEAT };
})();
