'use strict';
// Brings a finished picture to life. A look made of pictures has:
//   rest, shut, happy    the same picture with open eyes, closed eyes, laughing
//   armL, armR           one straight front leg / arm each, shoulder on top, hand at the bottom
// and a rig that says where things are (all in picture pixels). The graphics chip
// bends the picture a little: the head turns, the pupils follow the cursor, the
// lids come down, ears and tail swing. Nothing is redrawn while nothing moves.
//
// rig: { w, h, k (stage units per pixel), seat: [x, y] (this pixel sits on the edge of the keyboard),
//        neck: [x, y, band], face: [x, y, rx, ry], eyes: [[x, y, rx, ry], [..]], mouth: [x, y, rx, ry],
//        ears: [[x, y, r], ..], tail: { at, w, h, pivot } (own picture, swings behind the body),
//        shoulders: { L: [x, y], R: [x, y] }, hand (share of the arm that must not stretch), theme, say, turn }
(function () {
  const { clamp, lerp } = window.Kit;

  const VS = 'attribute vec2 a; varying vec2 uv; void main(){ uv = a; gl_Position = vec4(a.x*2.-1., 1.-a.y*2., 0., 1.); }';
  const FS = `
precision highp float;
varying vec2 uv;
uniform sampler2D tRest, tShut, tHappy;
uniform vec2 size;
uniform vec3 neck; uniform vec4 face; uniform vec4 eye0, eye1; uniform vec4 mouth;
uniform vec3 ear0, ear1;
uniform vec2 look; uniform float tilt, nod, lid, laugh, talk, earSwing, turn, iris;
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x + s*p.y, -s*p.x + c*p.y); }
vec2 swing(vec2 q, vec3 e, float a){ float d = length(q - e.xy) / max(e.z, 1.); float w = max(0., 1. - d*d); return q - vec2(a * e.z * .16 * w * w, 0.); }
vec2 pupil(vec2 q, vec4 e){ float d = length((q - e.xy) / (e.zw * 1.12)); float w = 1. - smoothstep(.3, 1., d); return q - look * e.zw * vec2(.30, .24) * w * iris; }
float closing(vec2 q, vec4 e){
  float inside = 1. - smoothstep(1.35, 1.9, length((q - e.xy) / e.zw));
  float line = e.y - e.w * 1.5 + lid * e.w * 3.;
  return inside * (1. - smoothstep(line - e.w * .22, line + e.w * .22, q.y)) * step(.001, lid);
}
void main(){
  vec2 q = uv * size;
  float hw = 1. - smoothstep(neck.y - neck.z, neck.y + neck.z, q.y);
  q = neck.xy + rot(q - neck.xy, tilt * hw) - vec2(look.x * face.z * .035, look.y * face.w * .02 + nod) * hw;
  q = swing(q, ear0, earSwing); q = swing(q, ear1, earSwing);
  vec2 f = (q - face.xy) / face.zw;
  float fw = max(0., 1. - dot(f, f)); fw = fw * fw;
  q -= look * face.zw * vec2(.085, .06) * fw * turn;
  vec2 p = pupil(pupil(q, eye0), eye1);
  vec4 c = texture2D(tRest, p / size);
  vec4 h = texture2D(tHappy, q / size);
  float m = 1. - smoothstep(.75, 1.15, length((q - mouth.xy) / mouth.zw));
  c = mix(c, h, talk * m);
  vec4 s = texture2D(tShut, q / size);
  c = mix(c, s, max(closing(q, eye0), closing(q, eye1)));
  c = mix(c, h, laugh);
  if (q.x < 0. || q.y < 0. || q.x > size.x || q.y > size.y) c = vec4(0.);
  gl_FragColor = c;
}`;
  const AV = 'attribute vec4 a; varying vec2 uv; uniform vec2 view; void main(){ uv = a.zw; gl_Position = vec4(a.x/view.x*2.-1., 1.-a.y/view.y*2., 0., 1.); }';
  const AF = 'precision mediump float; varying vec2 uv; uniform sampler2D t; uniform float fade; void main(){ gl_FragColor = texture2D(t, uv) * smoothstep(0., fade, uv.y); }';

  const picture = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('picture cannot be read')); i.src = src; });

  class Painter {
    constructor(rig, pics) {
      this.rig = rig;
      this.pics = pics;
      this.canvas = document.createElement('canvas');
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
      this.canvas.addEventListener('webglcontextrestored', () => this.setup());
      this.setup();
    }
    setup() {
      const gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power' });
      this.gl = null;
      if (!gl) return;
      const program = (vs, fs) => {
        const p = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
          const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
          gl.attachShader(p, s);
        }
        gl.bindAttribLocation(p, 0, 'a');
        gl.linkProgram(p);
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
        return { p, u };
      };
      this.body = program(VS, FS);
      this.arm = program(AV, AF);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      this.tex = {};
      for (const [name, img] of Object.entries(this.pics)) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        this.tex[name] = t;
      }
      this.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      this.strip = gl.createBuffer();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enableVertexAttribArray(0);
      this.gl = gl;
    }
    size(w, h) {
      const c = this.canvas;
      if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
      this.gl.viewport(0, c.height - h, w, h); // top left corner of the canvas
      this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }
    // Paints the body at w x h real pixels. Returns the canvas to copy from.
    paintBody(w, h, S) {
      const { gl, rig, body: { p, u } } = this;
      this.size(w, h);
      gl.useProgram(p);
      ['rest', 'shut', 'happy'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[n]); });
      gl.uniform1i(u.tRest, 0); gl.uniform1i(u.tShut, 1); gl.uniform1i(u.tHappy, 2);
      gl.uniform2f(u.size, rig.w, rig.h);
      gl.uniform3fv(u.neck, rig.neck); gl.uniform4fv(u.face, rig.face);
      gl.uniform4fv(u.eye0, rig.eyes[0]); gl.uniform4fv(u.eye1, rig.eyes[1]); gl.uniform4fv(u.mouth, rig.mouth);
      const ears = rig.ears || [];
      gl.uniform3fv(u.ear0, ears[0] || [-999, -999, 1]); gl.uniform3fv(u.ear1, ears[1] || [-999, -999, 1]);
      const calm = 1 - Math.max(S.happy, S.sleep);
      gl.uniform2f(u.look, S.look[0] * (0.35 + 0.65 * calm), S.look[1] * calm);
      gl.uniform1f(u.tilt, S.lean * 0.3 + S.look[0] * 0.035 + S.sway * 0.03 + S.sleep * 0.05);
      gl.uniform1f(u.nod, (S.squash * 1.3 + S.sleep * 9 - S.happy * 2) / rig.k);
      gl.uniform1f(u.lid, Math.max(S.blink, S.sleep));
      gl.uniform1f(u.laugh, S.happy);
      gl.uniform1f(u.talk, clamp((S.energy - 0.35) * 2.2, 0, 1) * (1 - S.sleep));
      gl.uniform1f(u.earSwing, S.sway * 0.9 + Math.sin(S.twitch * 18) * S.twitch * 0.8);
      gl.uniform1f(u.iris, rig.iris == null ? 1 : rig.iris);
      gl.uniform1f(u.turn, rig.turn == null ? 1 : rig.turn);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return this.canvas;
    }
    // Paints one arm along a curve; pts: [[x, y, nx, ny, width on the -n side, width on the +n side, v], ...] in stage units.
    paintArm(name, pts, W, H, dpr) {
      const { gl, arm: { p, u } } = this;
      this.size(Math.ceil(W * dpr), Math.ceil(H * dpr));
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[name]);
      gl.uniform1i(u.t, 0); gl.uniform2f(u.view, W, H); gl.uniform1f(u.fade, this.rig.fade || 0.16);
      const v = new Float32Array(pts.length * 8);
      pts.forEach(([x, y, nx, ny, a, b, t], i) => v.set([x - nx * a, y - ny * a, 0, t, x + nx * b, y + ny * b, 1, t], i * 8));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.strip);
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length * 2);
      return this.canvas;
    }
  }

  // Curve from shoulder to hand. The hand itself keeps its size, the part above it stretches.
  function armPoints(rig, img, side, sh, hand) {
    const s = side === 'L' ? -1 : 1;
    const half = (img.width * rig.k) / 2;
    const natural = img.height * rig.k;
    const paw = rig.hand || 0.3;
    const end = [hand[0], hand[1] + 9];
    // Reaching to the middle: the shoulder comes along, so the arm stays round and does not fold.
    if ((end[0] - sh[0]) * s < 0) sh = [sh[0] + (end[0] - sh[0]) * (rig.stiff ? 0.5 : 0.4), sh[1]];
    if (rig.stiff) return [[sh[0], sh[1], 1, 0, half * 0.72, half * 0.72, 0], [end[0], end[1], 1, 0, half * 0.72, half * 0.72, 1]]; // block looks: all edges stay level
    const reach = Math.hypot(end[0] - sh[0], end[1] - sh[1]);
    const bend = clamp((natural - reach) * 0.5, 0, 34) + clamp(30 - reach * 0.1, 2, 16);
    const c = [lerp(sh[0], end[0], 0.5) + s * bend, lerp(sh[1], end[1], 0.42) - clamp((reach - 130) * 0.16, 0, 26)];
    const thin = clamp(Math.sqrt(natural / Math.max(reach, 1)), 0.78, 1.08);
    const share = clamp((paw * natural) / Math.max(reach, 1), 0.12, 0.6); // share of the path taken by the hand
    const N = 26;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const u = 1 - t;
      const x = u * u * sh[0] + 2 * u * t * c[0] + t * t * end[0];
      const y = u * u * sh[1] + 2 * u * t * c[1] + t * t * end[1];
      let dx = 2 * u * (c[0] - sh[0]) + 2 * t * (end[0] - c[0]);
      let dy = 2 * u * (c[1] - sh[1]) + 2 * t * (end[1] - c[1]);
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      // On the inner side of the elbow the arm must not be wider than the curve, or it folds over itself.
      const side2 = 2 * ((sh[0] - 2 * c[0] + end[0]) * dy - (sh[1] - 2 * c[1] + end[1]) * dx);
      const room = Math.max(5, (l * l / Math.max(Math.abs(side2), 1e-3)) * 0.94);
      const v = t < 1 - share ? (t / (1 - share)) * (1 - paw) : 1 - paw + ((t - 1 + share) / share) * paw;
      const k = t < 1 - share ? lerp(1, thin, Math.min(1, t * 2)) : lerp(thin, 1, clamp((t - 1 + share) / share * 1.6, 0, 1));
      pts.push([x, y, dy, -dx, side2 < 0 ? Math.min(half * k, room) : half * k, side2 > 0 ? Math.min(half * k, room) : half * k, v]);
    }
    return pts;
  }

  const STILL = { look: [0, 0], blink: 0, happy: 0, sleep: 0, energy: 0, lean: 0, sway: 0, twitch: 0, wag: 0, wagPhase: 0, squash: 0 };

  async function make(rig, src) {
    const names = Object.keys(src);
    const imgs = await Promise.all(names.map((n) => picture(src[n])));
    const pics = {};
    names.forEach((n, i) => { pics[n] = imgs[i]; });
    let painter = null;
    const P = () => { if (!painter) painter = new Painter(rig, pics); return painter; };
    const k = rig.k;
    const at = (p) => [(p[0] - rig.seat[0]) * k, (p[1] - rig.seat[1]) * k];
    const { W, H } = window.Stage;
    const f = at(rig.face);
    const boxes = (rig.hit || []).map(([x, y, rx, ry]) => [...at([x, y]), rx * k, ry * k]);
    return {
      theme: rig.theme,
      shoulders: { L: at(rig.shoulders.L), R: at(rig.shoulders.R) },
      head: f,
      hit: [[f[0], f[1], rig.face[2] * k * 1.05, rig.face[3] * k * 1.1], ...boxes],
      k,
      hiddenKey: rig.hiddenKey || '🐾',
      say: rig.say,
      onHit: null,
      dispose() { if (painter && painter.gl) { const e = painter.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } painter = null; },
      drawBody(ctx, S) {
        const m = ctx.getTransform();
        const dpr = Math.hypot(m.a, m.b);
        const w = Math.round(rig.w * k * dpr);
        const h = Math.round(rig.h * k * dpr);
        S.apply(ctx);
        ctx.beginPath(); ctx.rect(-600, -900, 1200, 900 + (rig.below == null ? 40 : rig.below)); ctx.clip(); // nothing shows under the keyboard
        const o = at([0, 0]);
        if (pics.tail && rig.tail) {
          const t = rig.tail;
          const v = at(t.pivot);
          const g = at(t.at);
          ctx.save();
          ctx.translate(v[0], v[1]);
          ctx.rotate(Math.sin(S.wagPhase) * 0.22 * S.wag + S.sway * 0.05);
          ctx.drawImage(pics.tail, g[0] - v[0], g[1] - v[1], t.w * k, t.h * k);
          ctx.restore();
        }
        const p = P();
        if (p.gl) ctx.drawImage(p.paintBody(w, h, S), 0, 0, w, h, o[0], o[1], rig.w * k, rig.h * k);
        else ctx.drawImage(pics[S.happy > 0.5 ? 'happy' : Math.max(S.blink, S.sleep) > 0.5 ? 'shut' : 'rest'], o[0], o[1], rig.w * k, rig.h * k);
      },
      drawArm(ctx, side, sh, hand) {
        const img = pics['arm' + side];
        const p = P();
        if (!p.gl) return;
        const dpr = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
        ctx.drawImage(p.paintArm('arm' + side, armPoints(rig, img, side, sh, hand), W, H, dpr), 0, 0, Math.ceil(W * dpr), Math.ceil(H * dpr), 0, 0, Math.ceil(W * dpr) / dpr, Math.ceil(H * dpr) / dpr);
      },
      drawIcon(ctx, size) {
        const r = Math.max(rig.face[2], rig.face[3]) * 1.18;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(pics.rest, rig.face[0] - r, rig.face[1] - r * 1.05, r * 2, r * 2, 0, 0, size, size);
      },
    };
  }

  window.Puppet = { make, STILL };
})();
