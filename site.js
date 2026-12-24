'use strict';
/* global SITE, Pet, Stage, Looks, Board */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = { laptop: icon('<rect x="4.500" y="4.500" width="15" height="10.500" rx="1.800"/><path d="M2.500 18.500h19"/>'), win: icon('<rect x="3" y="4" width="18" height="12.500" rx="1.800"/><path d="M12 16.500v3.500M8 20h8"/>'), phone: icon('<rect x="6.500" y="2.500" width="11" height="19" rx="2.600"/><path d="M10.500 5h3"/>'), link: icon('<path d="M10 14a4.500 4.500 0 0 0 6.600.3l3-3a4.500 4.500 0 0 0-6.400-6.400l-1.300 1.300M14 10a4.500 4.500 0 0 0-6.600-.3l-3 3a4.500 4.500 0 0 0 6.400 6.400l1.300-1.300"/>'), down: icon('<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>') };

  let toastTimer = 0;
  function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 2600); }

  // ---------- which computer ----------
  const F = SITE.files;
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // an iPad says it is a Mac
  const ios = /iPhone|iPad|iPod/.test(ua) || touchMac;
  const phone = ios || /Android|Mobile/.test(ua);
  const kind = phone ? 'phone' : /Mac/.test(ua) ? 'mac' : 'win';
  const mb = (f) => Math.round(f.size / 1e6) + ' MB';

  const INFO = {
    mac: { title: '下载 Mac 版', name: 'Mac 版', note: 'Apple 芯片（M1 及更新）', need: 'macOS 13 或更高', i: I.laptop },
    macIntel: { title: '下载 Mac 版', name: 'Mac 版（Intel）', note: '2020 年以前的 Mac', need: 'macOS 13 或更高', i: I.laptop },
    win: { title: '下载 Windows 版', name: 'Windows 版', note: 'Windows 10 和 11', need: '64 位', i: I.win },
  };
  function button(k) {
    const d = el('div', { className: 'dl' });
    if (k === 'phone') {
      const b = el('button', { className: 'btn', innerHTML: I.link + '把链接发到电脑' });
      b.onclick = async () => {
        const url = location.href.split('#')[0];
        try {
          if (navigator.share) await navigator.share({ title: '薯条桌宠', url }); else { await navigator.clipboard.writeText(url); toast('链接已复制，发到你的电脑上打开'); }
        } catch (e) { if (e.name !== 'AbortError') toast(url); }
      };
      d.append(b, el('small', { textContent: '薯条桌宠住在电脑上。请用 Mac 或 Windows 打开这个网页。' }));
      return d;
    }
    const a = el('a', { className: 'btn', href: F[k].url, innerHTML: I.down + INFO[k].title });
    a.setAttribute('download', '');
    a.onclick = () => { toast('开始下载了，约 ' + mb(F[k]) + '。装法在下面。'); showOs(k === 'win' ? 'win' : 'mac'); };
    d.append(a, el('small', { textContent: `${INFO[k].note} · ${INFO[k].need} · ${mb(F[k])}` }));
    return d;
  }
  function other(k) {
    const a = el('a', { className: 'other', href: F[k].url, innerHTML: `${INFO[k].i}<span>${INFO[k].name}<small>${INFO[k].note} · ${mb(F[k])}</small></span>` });
    a.setAttribute('download', '');
    a.onclick = () => showOs(k === 'win' ? 'win' : 'mac');
    return a;
  }
  $('#main').append(button(kind));
  $('#main2').append(button(kind));
  const soon = el('div', { className: 'other off', innerHTML: `${I.phone}<span>iPhone 版<small>正在制作中</small></span><span class="pill">即将推出</span>` });
  if (phone) $('#alt').append(soon); else $('#alt').append(...['mac', 'macIntel', 'win'].filter((k) => k !== kind).map(other), soon);
  // Newer browsers can say which processor a Mac has.
  if (kind === 'mac' && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
    navigator.userAgentData.getHighEntropyValues(['architecture']).then((v) => {
      if (v.architecture !== 'x86') return;
      $('#main').replaceChildren(button('macIntel')); $('#main2').replaceChildren(button('macIntel'));
      $('#alt').replaceChildren(other('mac'), other('win'), soon);
    }).catch(() => {});
  }

  // ---------- how to install ----------
  function showOs(os) {
    document.querySelectorAll('#osTabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.os === os)));
    document.querySelectorAll('.steps').forEach((s) => { s.hidden = s.dataset.for !== os; });
  }
  $('#osTabs').onclick = (e) => { if (e.target.dataset.os) showOs(e.target.dataset.os); };
  showOs(kind === 'win' ? 'win' : 'mac');

  // ---------- live pets ----------
  const looks = SITE.looks;
  const isMac = /Mac|iPhone|iPad/.test(ua);
  class Live {
    constructor(canvas, id) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.id = id; this.seen = false; this.raf = 0; this.nap = 0; this.last = 0; this.pet = null;
      this.ready = Looks.load(looks.find((l) => l.id === id)).then((c) => { this.pet = new Pet(c, { mac: isMac, labels: true }); this.size(); this.run(); });
      new ResizeObserver(() => { this.size(); this.run(); }).observe(canvas);
      new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) this.run(); }, { rootMargin: '60px' }).observe(canvas);
      canvas.addEventListener('pointerdown', (e) => this.tap(e));
    }
    size() { const r = this.canvas.getBoundingClientRect(); const d = Math.min(window.devicePixelRatio || 1, 2.5); this.k = r.width / Stage.W || 1; this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.width * d * Stage.H / Stage.W); }
    async change(id) {
      this.id = id;
      const c = await Looks.load(looks.find((l) => l.id === id));
      if (this.id !== id || !this.pet) { if (c.dispose) c.dispose(); return; }
      const old = this.pet.c; this.pet.setCharacter(c); if (old.dispose) old.dispose(); this.run();
    }
    frame(now) {
      this.raf = 0;
      if (!this.seen || !this.pet) { this.last = 0; return; }
      this.pet.step(this.last ? (now - this.last) / 1000 : 1 / 60); this.last = now;
      const k = this.canvas.width / Stage.W; const c = this.ctx;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height); c.setTransform(k, 0, 0, k, 0, 0);
      this.pet.draw(c);
      if (this.pet.busy()) this.run(); else { const t0 = performance.now(); this.from = t0; this.nap = setTimeout(() => { this.nap = 0; this.pet.t += (performance.now() - t0) / 1000; this.last = 0; this.run(); }, this.pet.nextEvent() * 1000); }
    }
    run() {
      if (this.nap) { clearTimeout(this.nap); this.nap = 0; this.pet.t += (performance.now() - this.from) / 1000; this.last = 0; }
      if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
    }
    key(code, down) { if (this.pet && this.seen) { this.pet.key(code, down); this.run(); } }
    // A finger or a click: on the head it is a pat, on the keyboard the nearest key goes down.
    tap(e) {
      if (!this.pet) return;
      const x = e.offsetX / this.k; const y = e.offsetY / this.k; const G = Board.G;
      if (y > G.top - 10 && x > 130 && x < 476) {
        let best = null; let d = 1e9;
        for (const k of KEYS) { const n = Math.hypot(k.x - x, (k.y - y) * 1.3); if (n < d) { d = n; best = k; } }
        press(best.code, true); setTimeout(() => press(best.code, false), 90);
      } else if (this.pet.hitBody(x, y)) { this.pet.pet(); this.run(); real = true; }
    }
    cursor(e) {
      if (!this.pet || !this.seen) return;
      const r = this.canvas.getBoundingClientRect();
      this.pet.cursor((e.clientX - r.left) / this.k, (e.clientY - r.top) / this.k, e.clientX / innerWidth, e.clientY / innerHeight, false); this.run();
    }
  }
  const CODES = ['Escape', 'Tab', 'CapsLock', 'Enter', 'Space', 'Backspace', 'ShiftLeft', 'ShiftRight', 'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => 'Key' + c), ...'1234567890'.split('').map((c) => 'Digit' + c)];
  const KEYS = CODES.map((c) => Board.find(c));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let real = false;
  let count = 0;
  const pets = [new Live($('#pet1'), 'shutiao-pixar'), new Live($('#pet2'), 'shutiao-pixar')];
  const cap = document.querySelector('.cap');
  function show(code) { const t = Board.label(code, isMac); if (t) cap.textContent = t; cap.classList.remove('hit'); void cap.offsetWidth; cap.classList.add('hit'); }
  function press(code, down) {
    pets.forEach((p) => p.key(code, down));
    if (!down) return;
    real = true; count++; show(code);
    $('#tryText').textContent = count < 6 ? '就是这样，继续' : `你敲了 ${count} 下，它一下都没落下`;
  }
  const inPage = (e) => e.target === document.body || e.target === document.documentElement;
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && inPage(e) && ['Space', 'Slash', 'Quote'].includes(e.code) && pets.some((p) => p.seen)) e.preventDefault(); // or the page would jump
    press(e.code || 'Unknown', true);
  });
  addEventListener('keyup', (e) => press(e.code || 'Unknown', false));
  addEventListener('blur', () => pets.forEach((p) => p.pet && p.pet.held.clear()));
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pets.forEach((p) => p.cursor(e)); }, { passive: true });
  if (phone) $('#tryText').textContent = '点它面前的键盘，或者摸摸它的头';
  // Until somebody types, it types a little by itself.
  if (!calm) {
    const words = 'HELLO SHUTIAO '.split('').map((c) => (c === ' ' ? 'Space' : 'Key' + c));
    let n = 0;
    const demo = () => {
      if (real) return;
      if (!document.hidden) { const c = words[n++ % words.length]; pets.forEach((p) => p.key(c, true)); show(c); setTimeout(() => pets.forEach((p) => p.key(c, false)), 80); }
      setTimeout(demo, n % words.length === 0 ? 3800 : 150 + Math.random() * 170);
    };
    setTimeout(demo, 1600);
  }

  // ---------- choose a look ----------
  const groups = SITE.groups;
  let who = groups[0].id;
  function faces() {
    $('#who').replaceChildren(...groups.map((g) => { const b = el('button', { textContent: g.name, onclick: () => { who = g.id; faces(); pick(looks.find((l) => l.pet === who).id); } }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(g.id === who)); return b; }));
    $('#faces').replaceChildren(...looks.filter((l) => l.pet === who).map((l) => {
      const b = el('button', { title: l.style, onclick: () => pick(l.id) }, el('img', { src: l.face, alt: l.style, loading: 'lazy', width: 72, height: 72 }));
      b.dataset.id = l.id; return b;
    }));
    mark();
  }
  function mark() {
    const l = looks.find((x) => x.id === pets[1].id);
    document.querySelectorAll('#faces button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === l.id)));
    $('#now').replaceChildren(el('b', { textContent: `${groups.find((g) => g.id === l.pet).name} · ${l.style}` }), '　' + l.about);
  }
  function pick(id) { real = true; pets.forEach((p) => p.change(id).catch(() => toast('这个形象没有加载出来，再点一次试试'))); mark(); }
  faces();

  // ---------- clips ----------
  const watch = new IntersectionObserver((es) => es.forEach(({ target: v, isIntersecting }) => {
    if (!isIntersecting) { v.pause(); return; }
    if (!v.src) v.src = v.dataset.src;
    if (!calm) v.play().catch(() => {});
  }), { threshold: 0.35 });
  if (!SITE.clips.length) document.querySelector('.clips').remove();
  for (const c of SITE.clips) {
    const v = el('video', { muted: true, loop: true, playsInline: true, preload: 'none', poster: c.poster });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-label', c.text); v.dataset.src = c.src;
    v.onclick = () => (v.paused ? v.play() : v.pause());
    $('#rail').append(el('figure', {}, v, el('figcaption', {}, el('b', { textContent: c.name }), c.text)));
    watch.observe(v);
  }

  const clock = () => { const d = new Date(); $('#clock').textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  clock(); setInterval(clock, 20000);
})();
