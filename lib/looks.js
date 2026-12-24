'use strict';
// Loads a look. Looks made of pictures live in looks/art/<id>/ (rig.json and webp files),
// drawn looks bring a script. Picture looks can be thrown away with dispose().
(function () {
  const scripts = new Map();
  function script(src) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((ok, bad) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => ok();
        s.onerror = () => { scripts.delete(src); bad(new Error('cannot load ' + src)); };
        document.head.appendChild(s);
      }));
    }
    return scripts.get(src);
  }
  const rigs = new Map();
  const file = (id, name) => `looks/art/${id}/${name}`;
  async function load(look) {
    if (look.src) {
      await script(look.src);
      const c = window.Characters[look.id];
      if (!c) throw new Error('no look named ' + look.id);
      return c;
    }
    if (!rigs.has(look.id)) rigs.set(look.id, fetch(file(look.id, 'rig.json')).then((r) => { if (!r.ok) throw new Error('no rig for ' + look.id); return r.json(); }));
    const rig = await rigs.get(look.id).catch((e) => { rigs.delete(look.id); throw e; });
    const src = {};
    for (const n of ['rest', 'shut', 'happy', 'armL', 'armR', ...(rig.tail ? ['tail'] : [])]) src[n] = file(look.id, n + '.webp');
    return window.Puppet.make(rig, src);
  }
  window.Looks = { load, file };
})();
