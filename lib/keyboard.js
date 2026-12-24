'use strict';
// The keyboard and mouse the pet uses. The pet sits on the far side of the desk,
// so the board is turned towards it: space bar near the pet, Esc near the viewer.
(function () {
  const { lerp } = window.Kit;
  const L = (chars) => chars.split('').map((c) => ['Key' + c, 1]);
  const ROWS = [
    [['Escape', 1.5], ...Array.from({ length: 12 }, (_, i) => ['F' + (i + 1), 1]), ['Delete', 1.5]],
    [['Backquote', 1], ...'1234567890'.split('').map((c) => ['Digit' + c, 1]), ['Minus', 1], ['Equal', 1], ['Backspace', 2]],
    [['Tab', 1.5], ...L('QWERTYUIOP'), ['BracketLeft', 1], ['BracketRight', 1], ['Backslash', 1.5]],
    [['CapsLock', 1.75], ...L('ASDFGHJKL'), ['Semicolon', 1], ['Quote', 1], ['Enter', 2.25]],
    [['ShiftLeft', 2.25], ...L('ZXCVBNM'), ['Comma', 1], ['Period', 1], ['Slash', 1], ['ShiftRight', 2.75]],
    [['Fn', 1], ['ControlLeft', 1], ['AltLeft', 1], ['MetaLeft', 1.25], ['Space', 5], ['MetaRight', 1.25], ['AltRight', 1],
      ['ArrowLeft', 1.17], ['ArrowUp', 1.16, 'top'], ['ArrowDown', 0, 'bottom'], ['ArrowRight', 1.17]],
  ];
  const ALIAS = {
    ControlRight: 'AltRight', Home: 'ArrowLeft', End: 'ArrowRight', PageUp: 'ArrowUp', PageDown: 'ArrowDown',
    NumpadEnter: 'Enter', NumpadMultiply: 'Digit8', NumpadAdd: 'Equal', NumpadSubtract: 'Minus',
    NumpadDecimal: 'Period', NumpadDivide: 'Slash',
  };
  for (let i = 0; i < 10; i++) ALIAS['Numpad' + i] = 'Digit' + i;

  const LABEL = {
    Escape: 'Esc', Backquote: '`', Minus: '-', Equal: '=', Backspace: '退格', Tab: 'Tab', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', CapsLock: '大写', Semicolon: ';', Quote: "'", Enter: '回车', ShiftLeft: 'Shift', ShiftRight: 'Shift',
    Comma: ',', Period: '.', Slash: '/', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', Space: '空格',
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Delete: '删除', Home: 'Home', End: 'End',
    PageUp: '上页', PageDown: '下页', NumpadMultiply: '×', NumpadAdd: '+', NumpadSubtract: '-', NumpadDecimal: '.',
    NumpadDivide: '÷', NumpadEnter: '回车', MouseLeft: '左键', MouseRight: '右键',
  };
  function label(code, mac) {
    if (LABEL[code]) return LABEL[code];
    let m;
    if ((m = /^(?:Key|Digit|Numpad)(\w)$/.exec(code))) return m[1];
    if (/^F\d+$/.test(code)) return code;
    if (code.startsWith('Alt')) return mac ? 'Option' : 'Alt';
    if (code.startsWith('Meta')) return mac ? 'Cmd' : 'Win';
    return '';
  }

  // Desk geometry (scene coordinates).
  const G = { cx: 303, top: 343, bottom: 419, wTop: 300, wBottom: 324, units: 15, rows: 6 };
  const project = (u, v) => {
    const t = v / G.rows;
    // Rows nearer the viewer look a little taller.
    const y = lerp(G.top, G.bottom, t * (0.9 + 0.1 * t));
    return [G.cx + (u / G.units - 0.5) * lerp(G.wTop, G.wBottom, t), y];
  };

  const keys = new Map();
  ROWS.forEach((row, r) => {
    let u = 0;
    let last = null;
    row.forEach(([code, w, half]) => {
      const u0 = w ? u : last.u0;
      const u1 = w ? u + w : last.u1;
      let v0 = r;
      let v1 = r + 1;
      if (half === 'top') v1 -= 0.5;
      if (half === 'bottom') v0 += 0.5;
      last = { u0, u1 };
      u += w;
      // Turn the board half way round.
      const k = { code, u0: G.units - u1, u1: G.units - u0, v0: G.rows - v1, v1: G.rows - v0, accent: /^(Escape|Enter|Space)$/.test(code), dim: w !== 1 || r === 0 };
      const [x, y] = project((k.u0 + k.u1) / 2, (k.v0 + k.v1) / 2);
      k.x = x; k.y = y;
      keys.set(code, k);
    });
  });
  const list = [...keys.values()];
  const letters = list.filter((k) => /^Key/.test(k.code));

  function find(code) {
    if (code === 'Unknown') return letters[Math.floor(Math.random() * letters.length)];
    return keys.get(code) || keys.get(ALIAS[code]) || keys.get('Space');
  }

  function quadPath(ctx, k, inset, dy) {
    const a = project(k.u0 + inset, k.v0 + inset * 1.3);
    const b = project(k.u1 - inset, k.v0 + inset * 1.3);
    const c = project(k.u1 - inset, k.v1 - inset * 1.3);
    const d = project(k.u0 + inset, k.v1 - inset * 1.3);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1] + dy);
    ctx.lineTo(b[0], b[1] + dy);
    ctx.lineTo(c[0], c[1] + dy);
    ctx.lineTo(d[0], d[1] + dy);
    ctx.closePath();
  }

  // lit: Map(code -> 0..1), how strongly each key is pressed
  function draw(ctx, theme, lit) {
    const a = project(-0.35, -0.35);
    const b = project(15.35, -0.35);
    const c = project(15.35, 6.3);
    const d = project(-0.35, 6.3);
    const slab = (dy) => {
      ctx.beginPath();
      ctx.moveTo(a[0] + 5, a[1] + dy);
      ctx.lineTo(b[0] - 5, b[1] + dy);
      ctx.quadraticCurveTo(b[0], b[1] + dy, b[0] + 0.6, b[1] + 5 + dy);
      ctx.lineTo(c[0], c[1] - 5 + dy);
      ctx.quadraticCurveTo(c[0], c[1] + dy, c[0] - 5, c[1] + dy);
      ctx.lineTo(d[0] + 5, d[1] + dy);
      ctx.quadraticCurveTo(d[0], d[1] + dy, d[0], d[1] - 5 + dy);
      ctx.lineTo(a[0] - 0.6, a[1] + 5 + dy);
      ctx.quadraticCurveTo(a[0], a[1] + dy, a[0] + 5, a[1] + dy);
      ctx.closePath();
    };
    slab(7); ctx.fillStyle = theme.caseDark; ctx.fill();
    slab(0); ctx.fillStyle = theme.case; ctx.fill();
    for (const k of list) {
      const p = lit.get(k.code) || 0;
      quadPath(ctx, k, 0.06, 1.2);
      ctx.fillStyle = theme.keyDark; ctx.fill();
      quadPath(ctx, k, 0.1, -1.6 + p * 2.6);
      ctx.fillStyle = p > 0.02 ? theme.lit : k.accent ? theme.accent : k.dim ? theme.keyDim : theme.key;
      ctx.fill();
    }
  }

  function drawMouse(ctx, theme, m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(0.32);
    ctx.beginPath();
    ctx.ellipse(0, 4, 17, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.keyDark; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 22, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.key; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = theme.line; ctx.stroke();
    // The mouse also faces the pet: buttons at the bottom, left and right swapped.
    ctx.save();
    ctx.clip();
    if (m.left > 0.02) { ctx.fillStyle = theme.lit; ctx.fillRect(0, 2, 20, 24); }
    if (m.right > 0.02) { ctx.fillStyle = theme.lit; ctx.fillRect(-20, 2, 20, 24); }
    ctx.beginPath();
    ctx.moveTo(-20, 2); ctx.lineTo(20, 2);
    ctx.moveTo(0, 2); ctx.lineTo(0, 24);
    ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.roundRect(-2.4, 7, 4.8, 9, 2.4);
    ctx.fillStyle = theme.accent; ctx.fill();
    ctx.restore();
  }

  window.Board = { G, find, label, draw, drawMouse, project };
})();
